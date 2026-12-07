/*
 * Snow map: a personal map of the resorts someone has skied.
 * Each resort is a pin shaped like a piste marker, with the number of days
 * spent there. More days = harder piste colour:
 *   1 day green ● · 2–4 blue ■ · 5–9 red ■ · 10–24 black ◆ · 25+ double black (local)
 * Used by the resorts page (editable) and public profiles (read only).
 */
import { t } from "../i18n.js";
import { esc, countryName } from "../util.js";

export const TIERS = [
  { min: 25, cls: "t-double", key: "map.tier.double" },
  { min: 10, cls: "t-black", key: "map.tier.black" },
  { min: 5, cls: "t-red", key: "map.tier.red" },
  { min: 2, cls: "t-blue", key: "map.tier.blue" },
  { min: 1, cls: "t-green", key: "map.tier.green" }
];
export function tierOf(n) { return TIERS.find(x => n >= x.min) || TIERS[TIERS.length - 1]; }

/** Rows from store.listResortVisits → Map resort_id → { days, extra, marked, total } */
export function visitIndex(rows) {
  const m = new Map();
  for (const v of rows) m.set(v.resort_id, { ...v, total: Math.max(1, (v.days || 0) + (v.extra || 0)) });
  return m;
}

export function daysText(n) { return t(n === 1 ? "map.days1" : "map.daysN", { n }); }

/** Numbers for the stat cards */
export function mapSummary(visits, wish, byId) {
  let days = 0, top = null;
  const countries = new Set();
  for (const [id, v] of visits) {
    days += v.total;
    const r = byId.get(id);
    if (r?.country) countries.add(r.country);
    if (r && (!top || v.total > top.total)) top = { resort: r, total: v.total };
  }
  const wishLeft = [...wish].filter(id => !visits.has(id) && byId.has(id)).length;
  return { resorts: visits.size, days, countries: countries.size, wish: wishLeft, top };
}

/** Small piste-marker badge, also used in lists and the legend */
export function pip(total, label = true) {
  const tier = tierOf(total);
  return `<span class="pin pin-sm ${tier.cls}"><b>${label ? (total > 99 ? "99+" : total) : ""}</b></span>`;
}

export function legendHtml({ wish = true, compare = false } = {}) {
  const samples = [1, 2, 5, 10, 25];
  return `<div class="map-legend" aria-label="${esc(t("map.legend"))}">` +
    samples.map(n => `<span>${pip(n, false)} ${esc(t(tierOf(n).key))}</span>`).join("") +
    (wish ? `<span><span class="pin pin-sm pin-wish">★</span> ${esc(t("map.wantGo"))}</span>` : "") +
    (compare ? `<span><span class="pin pin-sm pin-mine"></span> ${esc(t("map.legendMine"))}</span>` : "") +
    "</div>";
}

/** Creates the Leaflet map, or shows a message when Leaflet did not load */
export function createMap(container) {
  if (!window.L) {
    container.innerHTML = `<p class="map-fallback">${esc(t("resorts.mapUnavailable"))}</p>`;
    return null;
  }
  const map = L.map(container, { preferCanvas: true, worldCopyJump: true, minZoom: 2 }).setView([42, 5], 3);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: "© OpenStreetMap contributors"
  }).addTo(map);
  return map;
}

function pinIcon(total, extra = "") {
  const tier = tierOf(total);
  return L.divIcon({
    className: "pin-wrap", iconSize: [34, 34], iconAnchor: [17, 17], tooltipAnchor: [12, 0],
    html: `<span class="pin ${tier.cls} ${extra}"><b>${total > 99 ? "99+" : total}</b></span>`
  });
}
function wishIcon() {
  return L.divIcon({ className: "pin-wrap", iconSize: [28, 28], iconAnchor: [14, 14], tooltipAnchor: [10, 0], html: '<span class="pin pin-wish">★</span>' });
}

/**
 * Draws everything on `layer`.
 * opts: { list, byId, visits: Map, wish: Set, background: [resorts] | null,
 *         backgroundStyle: "faint" | "dots", compare: Map | null, onClick(resort) }
 */
export function drawSnowMap(layer, opts) {
  const { byId, visits, wish, background, backgroundStyle = "faint", compare, onClick } = opts;
  layer.clearLayers();
  const click = r => () => onClick && onClick(r);

  if (background) {
    const faint = backgroundStyle === "faint";
    const style = faint
      ? { radius: 3, stroke: false, fillColor: "#64748b", fillOpacity: 0.45 }
      : { radius: 5, weight: 1.5, color: "#1747c9", fillColor: "#3b82f6", fillOpacity: 0.85 };
    for (const r of background) {
      if (visits.has(r.id) || wish.has(r.id)) continue;
      L.circleMarker([r.lat, r.lng], style).bindTooltip(r.name).on("click", click(r)).addTo(layer);
    }
  }
  if (compare) {
    for (const [id] of compare) {
      const r = byId.get(id);
      if (!r || visits.has(id)) continue;
      L.circleMarker([r.lat, r.lng], { radius: 7, weight: 2.5, color: "#1747c9", dashArray: "3 3", fillOpacity: 0 })
        .bindTooltip(r.name + " · " + t("map.legendMine")).on("click", click(r)).addTo(layer);
    }
  }
  for (const id of wish) {
    const r = byId.get(id);
    if (!r || visits.has(id)) continue;
    L.marker([r.lat, r.lng], { icon: wishIcon(), zIndexOffset: 500, keyboard: false })
      .bindTooltip(r.name + " · " + t("map.wantGo")).on("click", click(r)).addTo(layer);
  }
  // Small counts first so the big ones end up on top
  const mine = [...visits].map(([id, v]) => [byId.get(id), v]).filter(([r]) => r).sort((a, b) => a[1].total - b[1].total);
  for (const [r, v] of mine) {
    L.marker([r.lat, r.lng], { icon: pinIcon(v.total, compare && compare.has(r.id) ? "common" : ""), zIndexOffset: 1000 + v.total, keyboard: false })
      .bindTooltip(r.name + " · " + daysText(v.total)).on("click", click(r)).addTo(layer);
  }
}

/** Fit the map to a set of resort ids (does nothing when empty) */
export function fitTo(map, ids, byId) {
  const pts = [...ids].map(id => byId.get(id)).filter(Boolean).map(r => [r.lat, r.lng]);
  if (pts.length === 1) map.setView(pts[0], 8);
  else if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 8 });
}

export function placeText(r) {
  return [r.region, countryName(r.country)].filter(Boolean).join(" · ");
}
