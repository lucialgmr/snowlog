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

  async exportMyData() {
    const id = requireUser(), c = await client();
    const [profile, days, visited, wishlist, reviews] = await Promise.all([
      c.from("profiles").select("*").eq("id", id).single(),
      c.from("ski_days").select("*").eq("user_id", id),
      c.from("visited").select("*").eq("user_id", id),
      c.from("wishlist").select("*").eq("user_id", id),
      c.from("reviews").select("*").eq("user_id", id)
    ]);
    return { profile: check(profile), days: check(days), visited: check(visited), wishlist: check(wishlist), reviews: check(reviews) };
  }
};
