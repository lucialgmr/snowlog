import { getLang } from "./i18n.js";

/** Escape text before putting it inside HTML */
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const cache = {};
export async function loadJSON(path) {
  if (!cache[path]) cache[path] = fetch(path).then(r => { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); });
  return cache[path];
}

let resortIndex = null;
export async function getResorts() {
  const data = await loadJSON("data/resorts.json");
  if (!resortIndex) resortIndex = new Map(data.resorts.map(r => [r.id, r]));
  return { list: data.resorts, byId: resortIndex, attribution: data.attribution };
}

export function countryName(code) {
  if (!code) return "";
  try { return new Intl.DisplayNames([getLang()], { type: "region" }).of(code) || code; }
  catch (e) { return code; }
}

/** Season runs July → June, labelled "2026/27" */
export function seasonStartYear(isoDate) {
  const y = Number(isoDate.slice(0, 4)), m = Number(isoDate.slice(5, 7));
  return m >= 7 ? y : y - 1;
}
export function seasonLabel(startYear) {
  return startYear + "/" + String((startYear + 1) % 100).padStart(2, "0");
}
export function currentSeasonStart() {
  return seasonStartYear(todayIso());
}
export function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function fmtDate(iso, opts = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat(getLang() === "es" ? "es-ES" : "en-GB", { ...opts, timeZone: "UTC" })
    .format(new Date(iso + "T12:00:00Z"));
}

/** Small popup message at the bottom of the screen */
export function toast(msg, kind = "ok") {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("show"), 10);
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 3200);
}

/** Five dots for a 1–5 value */
export function dots(value) {
  const v = Math.round(value || 0);
  let out = '<span class="dots" aria-label="' + (value ? value.toFixed(1) : "–") + ' / 5">';
  for (let i = 1; i <= 5; i++) out += '<i class="' + (i <= v ? "on" : "") + '"></i>';
  return out + "</span>";
}

export function download(filename, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Stats from a list of days [{day, resort_id}] plus extra visited resort ids */
export function computeStats(days, visitedIds, resortsById) {
  const dates = new Set(days.map(d => d.day));
  const bySeason = {};
  for (const d of new Set(days.map(x => x.day))) {
    const s = seasonStartYear(d);
    bySeason[s] = (bySeason[s] || 0) + 1;
  }
  const resortIds = new Set([...days.map(d => d.resort_id), ...(visitedIds || [])]);
  const countries = new Set([...resortIds].map(id => resortsById.get(id)?.country).filter(Boolean));
  return { daysTotal: dates.size, bySeason, resortIds: [...resortIds], resorts: resortIds.size, countries: countries.size };
}
