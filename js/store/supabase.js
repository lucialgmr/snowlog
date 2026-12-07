/*
 * PRODUCTION backend on Supabase (auth + Postgres).
 * Same functions as store/local.js. Privacy is enforced by the Row Level
 * Security policies in supabase/schema.sql, not by this file.
 */
import { CONFIG } from "../config.js";
import { RATING_CATEGORIES } from "../ratings.js";

let sb = null;
let user = null;
const listeners = new Set();

async function client() {
  if (!sb) {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey);
  }
  return sb;
}
function check({ data, error }) { if (error) throw new Error(error.message); return data; }
function requireUser() { if (!user) throw new Error("Not logged in"); return user.id; }
const CAT_KEYS = RATING_CATEGORIES.map(c => c.key);
const GEAR_FIELDS = ["category", "brand", "model", "color", "size", "notes", "image_url"];
const BUCKET = "gear"; // private Storage bucket; files live in <user id>/...

/** Calls the image search Edge Function. Errors: "unavailable" (not deployed/configured), "limit" (daily limit) */
async function imageFn(body) {
  if (!CONFIG.imageSearchFunction) throw new Error("unavailable");
  const c = await client();
  const token = (await c.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Not logged in");
  let res;
  try {
    res = await fetch(`${CONFIG.supabaseUrl}/functions/v1/${CONFIG.imageSearchFunction}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, apikey: CONFIG.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (e) { throw new Error("unavailable"); }   // not deployed (no CORS answer) or offline
  if (res.status === 404 || res.status === 503) throw new Error("unavailable");
  if (res.status === 429) throw new Error("limit");
  if (!res.ok) throw new Error("search failed");
  return res;
}

async function withPhotoUrls(c, rows) {
  const paths = rows.map(r => r.photo_path).filter(Boolean);
  const urls = new Map();
  if (paths.length) {
    const { data } = await c.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
    for (const d of data || []) if (d.signedUrl) urls.set(d.path, d.signedUrl);
  }
  return rows.map(r => ({ ...r, photo_url: r.photo_path ? urls.get(r.photo_path) || null : null }));
}

export const store = {
  mode: "supabase",

  async init() {
    const c = await client();
    const { data } = await c.auth.getSession();
    user = data.session?.user ?? null;
    c.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      if ((next && next.id) !== (user && user.id)) { user = next; listeners.forEach(cb => cb(user)); }
    });
  },
  async currentUser() { return user ? { id: user.id, email: user.email } : null; },
  onAuthChange(cb) { listeners.add(cb); },

  async signIn(email, password) {
    const c = await client();
    check(await c.auth.signInWithPassword({ email, password }));
    return { ok: true };
  },
  async signUp(email, password) {
    const c = await client();
    const data = check(await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }));
    return { ok: true, needsConfirmation: !data.session };
  },
  async magicLink(email) {
    const c = await client();
    check(await c.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }));
    return { ok: true, sent: true };
  },
  async signOut() { const c = await client(); await c.auth.signOut(); },
  async demoLogin() { throw new Error("Demo login is only available in demo mode"); },

  async getMyProfile() {
    if (!user) return null;
    const c = await client();
    return check(await c.from("profiles").select("*").eq("id", user.id).maybeSingle());
  },
  async saveMyProfile(patch) {
    const id = requireUser(), c = await client();
    const res = await c.from("profiles").update(patch).eq("id", id).select().single();
    if (res.error && res.error.code === "23505") throw new Error("username taken");
    return check(res);
  },
  async getProfileByUsername(username) {
    const c = await client();
    return check(await c.from("profiles").select("*").ilike("username", username).maybeSingle());
  },

  async listDays(userId) {
    const c = await client();
    return check(await c.from("ski_days").select("*").eq("user_id", userId).order("day", { ascending: false }));
  },
  async addDay(day) {
    requireUser();
    const c = await client();
    const res = await c.from("ski_days").insert(day);
    if (res.error && res.error.code === "23505") throw new Error("duplicate");
    check(res);
  },
  async deleteDay(id) { const c = await client(); check(await c.from("ski_days").delete().eq("id", id)); },

  async listVisited(userId) {
    const c = await client();
    return check(await c.from("visited").select("resort_id").eq("user_id", userId)).map(v => v.resort_id);
  },
  async setVisited(resortId, on) {
    const id = requireUser(), c = await client();
    if (on) check(await c.from("visited").upsert({ user_id: id, resort_id: resortId }));
    else check(await c.from("visited").delete().eq("user_id", id).eq("resort_id", resortId));
  },

  /** Snow map rows; the resort_visits() function checks privacy in the database */
  async listResortVisits(userId) {
    const c = await client();
    const rows = check(await c.rpc("resort_visits", { p_user: userId })) || [];
    return rows.map(r => ({ resort_id: r.resort_id, days: r.days || 0, extra: r.extra || 0, marked: !!r.marked }));
  },
  async setVisitDays(resortId, extra) {
    const id = requireUser(), c = await client();
    const n = Math.max(0, Math.min(999, Math.round(extra)));
    check(await c.from("visited").upsert({ user_id: id, resort_id: resortId, extra_days: n }));
  },

  async listWishlist(userId) {
    const c = await client();
    return check(await c.from("wishlist").select("resort_id").eq("user_id", userId)).map(w => w.resort_id);
  },
  async setWish(resortId, on) {
    const id = requireUser(), c = await client();
    if (on) check(await c.from("wishlist").upsert({ user_id: id, resort_id: resortId }));
    else check(await c.from("wishlist").delete().eq("user_id", id).eq("resort_id", resortId));
  },

  async listReviews(resortId) {
    const c = await client();
    const rows = check(await c.from("reviews_public").select("*").eq("resort_id", resortId).order("updated_at", { ascending: false }));
    return rows.map(r => ({ ...r, mine: !!user && r.user_id === user.id }));
  },
  async getMyReview(resortId) {
    if (!user) return null;
    const c = await client();
    return check(await c.from("reviews").select("*").eq("user_id", user.id).eq("resort_id", resortId).maybeSingle());
  },
  async saveReview(resortId, values) {
    const id = requireUser(), c = await client();
    check(await c.from("reviews").upsert({ ...values, user_id: id, resort_id: resortId }, { onConflict: "user_id,resort_id" }));
  },
  async deleteReview(resortId) {
    const id = requireUser(), c = await client();
    check(await c.from("reviews").delete().eq("user_id", id).eq("resort_id", resortId));
  },
  async reportReview(reviewId, reason) {
    requireUser();
    const c = await client();
    const res = await c.from("review_reports").insert({ review_id: reviewId, reason });
    if (res.error && res.error.code !== "23505") throw new Error(res.error.message);
  },

  async ratingSummaries() {
    const c = await client();
    const rows = check(await c.from("resort_rating_summary").select("*"));
    const out = new Map();
    for (const r of rows) {
      const s = { n: r.n, avg: {}, cnt: {} };
      for (const k of CAT_KEYS) { s.cnt[k] = r["n_" + k] || 0; if (r["avg_" + k] != null) s.avg[k] = Number(r["avg_" + k]); }
      out.set(r.resort_id, s);
    }
    return out;
  },

  async getStats(userId) {
    const c = await client();
    const data = check(await c.rpc("profile_stats", { p_user: userId }));
    if (!data) return null;
    return { bySeason: data.by_season || {}, daysTotal: data.days_total, resortCount: data.resort_count, resortIds: data.resort_ids };
  },

  /* ---------- my closet (RLS: only the owner can read or write) ---------- */
  async listGear() {
    if (!user) return [];
    const c = await client();
    const rows = check(await c.from("gear_items").select("*").eq("user_id", user.id).order("created_at", { ascending: false }));
    return withPhotoUrls(c, rows);
  },
  async saveGear(item, photo = null, removePhoto = false) {
    const id = requireUser(), c = await client();
    const clean = {};
    for (const k of GEAR_FIELDS) if (k in item) clean[k] = item[k] ?? null;
    let oldPath = null;
    if (item.id) {
      const cur = check(await c.from("gear_items").select("photo_path").eq("id", item.id).maybeSingle());
      oldPath = cur?.photo_path || null;
    }
    if (photo) {
      const ext = photo.type === "image/png" ? "png" : "jpg";
      const path = `${id}/${crypto.randomUUID()}.${ext}`;
      check(await c.storage.from(BUCKET).upload(path, photo, { contentType: photo.type, upsert: false }));
      clean.photo_path = path;
    } else if (removePhoto) clean.photo_path = null;
    const q = item.id
      ? c.from("gear_items").update(clean).eq("id", item.id).select().single()
      : c.from("gear_items").insert(clean).select().single();
    const row = check(await q);
    if (oldPath && (photo || removePhoto)) await c.storage.from(BUCKET).remove([oldPath]);
    return (await withPhotoUrls(c, [row]))[0];
  },
  /** Automatic photo search (Edge Function). Returns [{ thumb, url, title, source }] */
  imageSearchAvailable: Boolean(CONFIG.imageSearchFunction),
  async searchGearImages(q, lang) {
    const res = await imageFn({ action: "search", q, lang });
    return (await res.json()).results || [];
  },
  /** Downloads a found image through the Edge Function (so it can be processed and kept). Returns a Blob */
  async fetchGearImage(url) {
    const res = await imageFn({ action: "fetch", url });
    return res.blob();
  },
  async deleteGear(gearId) {
    const c = await client();
    const row = check(await c.from("gear_items").delete().eq("id", gearId).select("photo_path").maybeSingle());
    if (row?.photo_path) await c.storage.from(BUCKET).remove([row.photo_path]);
  },

  async exportMyData() {
    const id = requireUser(), c = await client();
    const [profile, days, visited, wishlist, gear, reviews] = await Promise.all([
      c.from("profiles").select("*").eq("id", id).single(),
      c.from("ski_days").select("*").eq("user_id", id),
      c.from("visited").select("*").eq("user_id", id),
      c.from("wishlist").select("*").eq("user_id", id),
      c.from("gear_items").select("*").eq("user_id", id),
      c.from("reviews").select("*").eq("user_id", id)
    ]);
    return { profile: check(profile), days: check(days), visited: check(visited), wishlist: check(wishlist), gear: check(gear), reviews: check(reviews) };
  }
};
