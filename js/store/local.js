/*
 * DEMO backend: same functions as store/supabase.js, but everything lives in
 * this browser's localStorage. Used when js/config.js has no Supabase URL.
 * Privacy rules are imitated here; in production the database enforces them.
 */
import { RATING_CATEGORIES } from "../ratings.js";

const KEY = "snowlog-demo-v1";
let memory = null;
const listeners = new Set();

function load() {
  if (memory) return memory;
  try { memory = JSON.parse(localStorage.getItem(KEY)); } catch (e) { memory = null; }
  if (!memory) memory = { users: [], session: null, profiles: {}, days: [], visited: [], wishlist: [], reviews: [], reports: [], seq: 1 };
  if (!memory.wishlist) memory.wishlist = []; // older demo data
  if (!memory.gear) memory.gear = [];
  return memory;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(memory)); }
  catch (e) {
    if (e && e.name === "QuotaExceededError") throw new Error("storage full");
    /* private mode: keep in memory */
  }
}
function blobToDataUrl(blob) {
  return new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
}
const GEAR_FIELDS = ["category", "brand", "model", "color", "size", "notes", "image_url"];
function me() { return load().session; }
function requireUser() { const id = me(); if (!id) throw new Error("Not logged in"); return id; }
function emit() { const u = currentUserSync(); listeners.forEach(cb => cb(u)); }
function currentUserSync() {
  const db = load();
  const u = db.users.find(x => x.id === db.session);
  return u ? { id: u.id, email: u.email } : null;
}
function canSee(ownerId, part) {
  const db = load();
  if (ownerId === me()) return true;
  const p = db.profiles[ownerId];
  if (!p || !p.is_public) return false;
  return part === "days" ? p.show_days : part === "resorts" ? p.show_resorts : part === "stats" ? p.show_stats : false;
}
function newUser(email) {
  const db = load();
  const id = "u" + (db.seq++);
  db.users.push({ id, email });
  db.profiles[id] = {
    id, username: "user_" + id, display_name: "", country: "", sport: "ski", level: null, bio: "",
    is_public: false, show_stats: true, show_days: false, show_resorts: true
  };
  return id;
}

export const store = {
  mode: "demo",
  async init() { load(); },
  async currentUser() { return currentUserSync(); },
  onAuthChange(cb) { listeners.add(cb); },

  async signIn(email /*, password */) {
    const db = load();
    let u = db.users.find(x => x.email.toLowerCase() === email.toLowerCase());
    const id = u ? u.id : newUser(email);
    db.session = id; save(); emit();
    return { ok: true };
  },
  async signUp(email, password) { return this.signIn(email, password); },
  async magicLink(email) { return this.signIn(email); },
  async signOut() { load().session = null; save(); emit(); },

  /** Creates (once) a demo user with example days, then logs in */
  async demoLogin() {
    const db = load();
    let u = db.users.find(x => x.email === "demo@example.com");
    if (!u) {
      const id = newUser("demo@example.com");
      Object.assign(db.profiles[id], {
        username: "demo_skier", display_name: "Demo Skier", country: "ES", sport: "both", level: "intermediate",
        bio: "Example account to try the app.", is_public: true, show_stats: true, show_days: true, show_resorts: true
      });
      const example = [
        ["2025-12-27", "baqueira-beret", "ski", 4], ["2025-12-28", "baqueira-beret", "ski", 5],
        ["2026-01-17", "alto-campoo", "snowboard", 3], ["2026-02-14", "sierra-nevada", "ski", 4],
        ["2026-02-15", "sierra-nevada", "ski", 3], ["2026-03-21", "grandvalira", "snowboard", 4],
        ["2026-11-29", "sierra-nevada", "ski", 3]
      ];
      for (const [day, resort_id, sport, snow] of example) {
        db.days.push({ id: db.seq++, user_id: id, day, resort_id, sport, snow, notes: "" });
      }
      db.visited.push({ user_id: id, resort_id: "chamonix", extra_days: 3 });
      db.visited.push({ user_id: id, resort_id: "baqueira-beret", extra_days: 9 });
      db.visited.push({ user_id: id, resort_id: "formigal-panticosa", extra_days: 1 });
      db.wishlist.push({ user_id: id, resort_id: "zermatt" }, { user_id: id, resort_id: "niseko" });
      db.reviews.push({
        id: db.seq++, user_id: id, resort_id: "alto-campoo", overall: 4, ski: 4, snowboard: 3, beginners: 5,
        experts: 2, freeride: null, park: 3, race: null, families: 5, friends: 4, solo: null,
        body: "Example review written by the demo account.", created_at: "2026-01-18", updated_at: "2026-01-18"
      });
      u = db.users.find(x => x.id === id);
    }
    db.session = u.id; save(); emit();
  },

  async getMyProfile() { const id = me(); return id ? { ...load().profiles[id] } : null; },
  async saveMyProfile(patch) {
    const id = requireUser(), db = load();
    if (patch.username) {
      if (!/^[A-Za-z0-9_]{3,24}$/.test(patch.username)) throw new Error("username");
      const taken = Object.values(db.profiles).some(p => p.id !== id && p.username.toLowerCase() === patch.username.toLowerCase());
      if (taken) throw new Error("username taken");
    }
    Object.assign(db.profiles[id], patch); save();
    return { ...db.profiles[id] };
  },
  async getProfileByUsername(username) {
    const p = Object.values(load().profiles).find(x => x.username.toLowerCase() === String(username).toLowerCase());
    if (!p || !(p.is_public || p.id === me())) return null;
    return { ...p };
  },

  async listDays(userId) {
    if (!canSee(userId, "days")) return [];
    return load().days.filter(d => d.user_id === userId).sort((a, b) => b.day.localeCompare(a.day));
  },
  async addDay(day) {
    const id = requireUser(), db = load();
    if (db.days.some(d => d.user_id === id && d.day === day.day && d.resort_id === day.resort_id)) throw new Error("duplicate");
    db.days.push({ id: db.seq++, user_id: id, ...day }); save();
  },
  async deleteDay(dayId) {
    const id = requireUser(), db = load();
    db.days = db.days.filter(d => !(d.id === dayId && d.user_id === id)); save();
  },

  async listVisited(userId) {
    if (!canSee(userId, "resorts")) return [];
    return load().visited.filter(v => v.user_id === userId).map(v => v.resort_id);
  },
  async setVisited(resortId, on) {
    const id = requireUser(), db = load();
    const exists = db.visited.some(v => v.user_id === id && v.resort_id === resortId);
    if (!on) db.visited = db.visited.filter(v => !(v.user_id === id && v.resort_id === resortId));
    else if (!exists) db.visited.push({ user_id: id, resort_id: resortId, extra_days: 0 });
    save();
  },

  /**
   * Snow map: one row per resort the user skied or marked.
   * days = distinct days logged in the diary, extra = days added by hand (before the diary).
   */
  async listResortVisits(userId) {
    if (!canSee(userId, "resorts")) return [];
    const db = load(), out = new Map();
    const row = rid => { if (!out.has(rid)) out.set(rid, { resort_id: rid, days: 0, extra: 0, marked: false, _d: new Set() }); return out.get(rid); };
    for (const d of db.days) if (d.user_id === userId) row(d.resort_id)._d.add(d.day);
    for (const v of db.visited) if (v.user_id === userId) Object.assign(row(v.resort_id), { extra: v.extra_days || 0, marked: true });
    return [...out.values()].map(({ _d, ...r }) => ({ ...r, days: _d.size }));
  },
  async setVisitDays(resortId, extra) {
    const id = requireUser(), db = load();
    const n = Math.max(0, Math.min(999, Math.round(extra)));
    const v = db.visited.find(x => x.user_id === id && x.resort_id === resortId);
    if (v) v.extra_days = n; else db.visited.push({ user_id: id, resort_id: resortId, extra_days: n });
    save();
  },

  async listWishlist(userId) {
    if (!canSee(userId, "resorts")) return [];
    return load().wishlist.filter(w => w.user_id === userId).map(w => w.resort_id);
  },
  async setWish(resortId, on) {
    const id = requireUser(), db = load();
    db.wishlist = db.wishlist.filter(w => !(w.user_id === id && w.resort_id === resortId));
    if (on) db.wishlist.push({ user_id: id, resort_id: resortId });
    save();
  },

  async listReviews(resortId) {
    const db = load();
    return db.reviews.filter(r => r.resort_id === resortId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(r => {
        const p = db.profiles[r.user_id];
        return { ...r, author: p && p.is_public ? p.username : null, mine: r.user_id === me() };
      });
  },
  async getMyReview(resortId) {
    const id = me(); if (!id) return null;
    return load().reviews.find(r => r.user_id === id && r.resort_id === resortId) || null;
  },
  async saveReview(resortId, values) {
    const id = requireUser(), db = load();
    const now = new Date().toISOString().slice(0, 10);
    const existing = db.reviews.find(r => r.user_id === id && r.resort_id === resortId);
    if (existing) Object.assign(existing, values, { updated_at: now });
    else db.reviews.push({ id: db.seq++, user_id: id, resort_id: resortId, ...values, created_at: now, updated_at: now });
    save();
  },
  async deleteReview(resortId) {
    const id = requireUser(), db = load();
    db.reviews = db.reviews.filter(r => !(r.user_id === id && r.resort_id === resortId)); save();
  },
  async reportReview(reviewId, reason) {
    const id = requireUser(), db = load();
    db.reports.push({ review_id: reviewId, reporter: id, reason }); save();
  },

  /** Map resort_id → { n, avg: {key: value}, cnt: {key: votes} } */
  async ratingSummaries() {
    const out = new Map();
    for (const r of load().reviews) {
      let s = out.get(r.resort_id);
      if (!s) { s = { n: 0, sum: {}, cnt: {}, avg: {} }; out.set(r.resort_id, s); }
      s.n++;
      for (const c of RATING_CATEGORIES) {
        if (r[c.key] != null) { s.sum[c.key] = (s.sum[c.key] || 0) + r[c.key]; s.cnt[c.key] = (s.cnt[c.key] || 0) + 1; }
      }
    }
    for (const s of out.values()) for (const k of Object.keys(s.sum)) s.avg[k] = s.sum[k] / s.cnt[k];
    return out;
  },

  /** Aggregated stats a visitor may see even when the calendar is hidden */
  async getStats(userId) {
    if (!canSee(userId, "stats")) return null;
    const db = load();
    const days = db.days.filter(d => d.user_id === userId);
    const bySeason = {};
    for (const day of new Set(days.map(d => d.day))) {
      const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7));
      const s = m >= 7 ? y : y - 1;
      bySeason[s] = (bySeason[s] || 0) + 1;
    }
    const ids = new Set([...days.map(d => d.resort_id), ...db.visited.filter(v => v.user_id === userId).map(v => v.resort_id)]);
    return {
      bySeason,
      daysTotal: new Set(days.map(d => d.day)).size,
      resortCount: ids.size,
      resortIds: canSee(userId, "resorts") ? [...ids] : null
    };
  },

  /* ---------- my closet (private: only the owner sees it) ---------- */
  async listGear() {
    const id = me(); if (!id) return [];
    return load().gear.filter(g => g.user_id === id)
      .map(g => ({ ...g, photo_url: g.photo || null }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  /** item: fields of GEAR_FIELDS (+ id to update). photo: Blob or null; removePhoto: true to delete it */
  async saveGear(item, photo = null, removePhoto = false) {
    const id = requireUser(), db = load();
    const clean = {};
    for (const k of GEAR_FIELDS) if (k in item) clean[k] = item[k] ?? null;
    let g = item.id ? db.gear.find(x => x.id === item.id && x.user_id === id) : null;
    const prev = g ? { ...g } : null;
    if (!g) { g = { id: db.seq++, user_id: id, photo: null, created_at: new Date().toISOString() }; db.gear.push(g); }
    Object.assign(g, clean);
    if (photo) g.photo = await blobToDataUrl(photo);
    else if (removePhoto) g.photo = null;
    try { save(); }
    catch (e) { // roll back so memory matches what is stored
      if (prev) Object.assign(g, prev); else db.gear = db.gear.filter(x => x !== g);
      throw e;
    }
    return { ...g, photo_url: g.photo };
  },
  /** Automatic photo search needs the Supabase Edge Function: not available in demo mode */
  imageSearchAvailable: false,
  async searchGearImages() { throw new Error("unavailable"); },
  async fetchGearImage() { throw new Error("unavailable"); },
  async deleteGear(gearId) {
    const id = requireUser(), db = load();
    db.gear = db.gear.filter(g => !(g.id === gearId && g.user_id === id)); save();
  },

  async exportMyData() {
    const id = requireUser(), db = load();
    return {
      profile: db.profiles[id],
      days: db.days.filter(d => d.user_id === id),
      visited: db.visited.filter(v => v.user_id === id),
      wishlist: db.wishlist.filter(w => w.user_id === id),
      gear: db.gear.filter(g => g.user_id === id),
      reviews: db.reviews.filter(r => r.user_id === id)
    };
  }
};
