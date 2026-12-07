/*
 * Supabase Edge Function: image search for "My closet".
 *
 *   POST { action: "search", q: "Atomic Hawx Ultra 130 ski boots" }
 *        → { results: [{ thumb, url, title, source, width, height }] }
 *   POST { action: "fetch", url: "https://…/photo.jpg" }
 *        → the image bytes (so the browser can remove the background and
 *          store a private copy; it cannot read other sites' images itself)
 *
 * Only for logged-in users, with a daily limit per user (use_gear_search() in
 * supabase/schema.sql). The API key lives here as a secret, never in the website.
 *
 * Secrets (supabase secrets set NAME=value):
 *   IMAGE_SEARCH_PROVIDER   brave (default) | serper | google
 *   IMAGE_SEARCH_API_KEY    the provider's key
 *   IMAGE_SEARCH_CX         only for google: the Programmable Search Engine id
 *   ALLOWED_ORIGINS         optional, comma separated (e.g. https://snowlog.app,http://localhost:8080)
 * SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase automatically.
 */
import { createClient } from "jsr:@supabase/supabase-js@2";

type Result = { thumb: string; url: string; title: string; source: string; width?: number; height?: number };

const PROVIDER = (Deno.env.get("IMAGE_SEARCH_PROVIDER") ?? "brave").toLowerCase();
const KEY = Deno.env.get("IMAGE_SEARCH_API_KEY") ?? "";
const CX = Deno.env.get("IMAGE_SEARCH_CX") ?? "";
const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map(s => s.trim()).filter(Boolean);
const MAX_RESULTS = 16;
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 8000;

/* ---------------- providers: each returns Result[] ---------------- */

async function brave(q: string, lang: string): Promise<Result[]> {
  const u = new URL("https://api.search.brave.com/res/v1/images/search");
  u.searchParams.set("q", q);
  u.searchParams.set("count", String(MAX_RESULTS));
  u.searchParams.set("safesearch", "strict");
  u.searchParams.set("search_lang", lang);
  const res = await timed(u, { headers: { Accept: "application/json", "X-Subscription-Token": KEY } });
  if (!res.ok) throw new Error("provider " + res.status);
  const data = await res.json();
  return (data.results ?? []).map((r: any) => ({
    thumb: r.thumbnail?.src, url: r.properties?.url, title: r.title ?? "", source: r.source ?? r.meta_url?.hostname ?? "",
    width: r.properties?.width, height: r.properties?.height
  }));
}

async function serper(q: string, lang: string): Promise<Result[]> {
  const res = await timed("https://google.serper.dev/images", {
    method: "POST",
    headers: { "X-API-KEY": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ q, num: MAX_RESULTS, hl: lang })
  });
  if (!res.ok) throw new Error("provider " + res.status);
  const data = await res.json();
  return (data.images ?? []).map((r: any) => ({
    thumb: r.thumbnailUrl, url: r.imageUrl, title: r.title ?? "", source: r.domain ?? r.source ?? "",
    width: r.imageWidth, height: r.imageHeight
  }));
}

/** Google Custom Search JSON API (closed to new customers; max 10 results) */
async function google(q: string, lang: string): Promise<Result[]> {
  const u = new URL("https://www.googleapis.com/customsearch/v1");
  for (const [k, v] of Object.entries({ key: KEY, cx: CX, q, searchType: "image", num: "10", safe: "active", hl: lang })) u.searchParams.set(k, v);
  const res = await timed(u, {});
  if (!res.ok) throw new Error("provider " + res.status);
  const data = await res.json();
  return (data.items ?? []).map((r: any) => ({
    thumb: r.image?.thumbnailLink, url: r.link, title: r.title ?? "", source: r.displayLink ?? "",
    width: r.image?.width, height: r.image?.height
  }));
}

const PROVIDERS: Record<string, (q: string, lang: string) => Promise<Result[]>> = { brave, serper, google };

/* ---------------- helpers ---------------- */

function timed(input: string | URL, init: RequestInit) {
  return fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allow = !ORIGINS.length ? "*" : ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}
const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

/** Public https URL only: no IPs, no localhost or internal names (avoids reaching private networks) */
function safeUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  if (!h.includes(".") || h.includes(":") || /^[\d.]+$/.test(h) || h.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/.test(h)) return null;
  return u;
}
const isHttps = (s: unknown): s is string => typeof s === "string" && safeUrl(s) !== null;

/** Downloads an image following up to 3 redirects, each one checked again */
async function download(start: URL): Promise<{ bytes: Uint8Array; type: string }> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const res = await timed(url, { redirect: "manual", headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" } });
    if (res.status >= 300 && res.status < 400) {
      const next = safeUrl(new URL(res.headers.get("Location") ?? "", url).toString());
      if (!next) throw new Error("bad redirect");
      url = next; continue;
    }
    if (!res.ok || !res.body) throw new Error("status " + res.status);
    const type = (res.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/") || type.includes("svg")) throw new Error("not an image");
    if (Number(res.headers.get("Content-Length") ?? 0) > MAX_BYTES) throw new Error("too big");
    const chunks: Uint8Array[] = []; let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("too big"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let o = 0;
    for (const c of chunks) { bytes.set(c, o); o += c.length; }
    return { bytes, type };
  }
  throw new Error("too many redirects");
}

/* ---------------- handler ---------------- */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "method" });

  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false }
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json(req, 401, { error: "login" });

  let body: any;
  try { body = await req.json(); } catch { return json(req, 400, { error: "body" }); }

  if (body.action === "search") {
    const search = PROVIDERS[PROVIDER];
    if (!search || !KEY || (PROVIDER === "google" && !CX)) return json(req, 503, { error: "not configured" });
    const q = String(body.q ?? "").replace(/\s+/g, " ").trim();
    if (q.length < 2 || q.length > 120) return json(req, 400, { error: "query" });
    const { data: ok, error } = await sb.rpc("use_gear_search", { p_kind: "search" });
    if (error) return json(req, 500, { error: "quota check" });
    if (!ok) return json(req, 429, { error: "limit" });
    try {
      const lang = body.lang === "en" ? "en" : "es";
      const results = (await search(q, lang))
        .filter(r => isHttps(r.url) && isHttps(r.thumb))
        .slice(0, MAX_RESULTS);
      return json(req, 200, { results });
    } catch (e) {
      console.error("search failed", PROVIDER, (e as Error).message);
      return json(req, 502, { error: "provider" });
    }
  }

  if (body.action === "fetch") {
    const url = safeUrl(body.url);
    if (!url) return json(req, 400, { error: "url" });
    const { data: ok, error } = await sb.rpc("use_gear_search", { p_kind: "fetch" });
    if (error) return json(req, 500, { error: "quota check" });
    if (!ok) return json(req, 429, { error: "limit" });
    try {
      const { bytes, type } = await download(url);
      return new Response(bytes, { headers: { ...cors(req), "Content-Type": type, "Cache-Control": "private, no-store" } });
    } catch (e) {
      return json(req, 502, { error: "fetch", detail: (e as Error).message });
    }
  }

  return json(req, 400, { error: "action" });
});
