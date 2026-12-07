#!/usr/bin/env node
/*
 * Builds data/resorts.json with the ski resorts of the whole world from OpenSkiMap
 * (OpenStreetMap data, ODbL licence: keep the attribution on the site).
 *
 * Usage (Node 18+):
 *   node scripts/import-openskimap.mjs                 # downloads the data
 *   node scripts/import-openskimap.mjs ski_areas.geojson   # or use a file you downloaded
 *
 * If the download URL stops working, download "ski_areas.geojson" from the data page
 * on openskimap.org and pass the file path.
 *
 * Resort ids are kept stable (reviews and ski days point to them):
 *   - resorts already in data/resorts.json keep their id when name + country match,
 *     or when the name matches and the old entry is within 25 km (older imports had
 *     no country, so "name + country" alone would not find them)
 *   - new resorts get "name-country" (e.g. "la-molina-es"), or "area-<openskimap id>-country"
 *     when the name has no Latin letters
 *   - old resorts that are no longer in the source are kept, and get the country of
 *     the nearest imported resort (within 15 km) if they had none
 * Manual fixes go in data/resort-overrides.json and always win:
 *   { "la-molina-es": { "website": "https://...", "name": "La Molina" } }
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const URLS = [
  "https://tiles.openskimap.org/geojson/ski_areas.geojson",
  "https://tiles.skimap.org/geojson/ski_areas.geojson"
];
const OUT = "data/resorts.json";
const OVERRIDES = "data/resort-overrides.json";

const slug = s => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const key = (name, country) => slug(name) + "|" + (country || "").toUpperCase();

async function loadSource() {
  const file = process.argv[2];
  if (file) return JSON.parse(await readFile(file, "utf8"));
  for (const url of URLS) {
    try {
      console.log("Downloading", url, "…");
      const res = await fetch(url);
      if (res.ok) return await res.json();
      console.warn("  HTTP", res.status);
    } catch (e) { console.warn("  failed:", e.message); }
  }
  throw new Error("Could not download the data. Download ski_areas.geojson manually and pass its path.");
}

/** Point for any GeoJSON geometry (centre of its bounding box) */
function centre(geom) {
  if (!geom) return null;
  if (geom.type === "Point") return geom.coordinates;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = c => {
    if (typeof c[0] === "number") { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); }
    else c.forEach(walk);
  };
  walk(geom.coordinates);
  return isFinite(minX) ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
}

const round = n => Math.round(n * 10000) / 10000;

/** Distance in km between two {lat, lng} */
function km(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Country and region. OpenSkiMap puts them in properties.places (older files: properties.location) */
function placeOf(p) {
  const pl = (Array.isArray(p.places) && p.places[0]) || p.location || {};
  return {
    country: (pl.iso3166_1Alpha2 || p.country || "").toUpperCase(),
    region: pl.localized?.en?.region || pl.iso3166_2 || ""
  };
}

async function main() {
  const src = await loadSource();
  const old = existsSync(OUT) ? JSON.parse(await readFile(OUT, "utf8")).resorts : [];
  const oldByKey = new Map(old.map(r => [key(r.name, r.country), r]));
  const oldByName = new Map();
  for (const r of old) {
    const k = slug(r.name);
    if (!oldByName.has(k)) oldByName.set(k, []);
    oldByName.get(k).push(r);
  }
  const oldIds = new Set(old.map(r => r.id));
  const takenOld = new Set(); // old ids already given to an imported resort
  const findOld = (name, country, pt) => {
    const exact = oldByKey.get(key(name, country));
    if (exact && !takenOld.has(exact.id)) return exact;
    let best = null, bestKm = 25;
    for (const r of oldByName.get(slug(name)) || []) {
      if (takenOld.has(r.id) || (r.country && country && r.country !== country)) continue;
      const d = km(r, pt);
      if (d < bestKm) { best = r; bestKm = d; }
    }
    return best;
  };
  const overrides = existsSync(OVERRIDES) ? JSON.parse(await readFile(OVERRIDES, "utf8")) : {};

  const used = new Set();
  const out = [];
  for (const f of src.features || []) {
    const p = f.properties || {};
    const acts = p.activities || [];
    if (acts.length && !acts.includes("downhill")) continue;        // alpine ski areas only
    if (p.status && p.status !== "operating") continue;              // skip abandoned / planned
    if (!p.name) continue;
    const pt = centre(f.geometry);
    if (!pt) continue;
    const { country, region } = placeOf(p);
    const website = (p.websites && p.websites[0]) || p.website || null;
    const lat = round(pt[1]), lng = round(pt[0]);

    const prev = findOld(p.name, country, { lat, lng });
    if (prev) takenOld.add(prev.id);
    // Names in non-Latin scripts give an empty slug: use the OpenSkiMap id instead (also stable)
    const base0 = slug(p.name) || (p.id ? "area-" + slug(String(p.id)).replace(/-/g, "").slice(0, 8) : "");
    let id = prev ? prev.id : base0 && base0 + (country ? "-" + country.toLowerCase() : "");
    if (!id) continue;
    if (!prev || used.has(id)) {
      let n = 2; const base = id;
      while (used.has(id) || (!prev && oldIds.has(id))) id = base + "-" + n++; // never steal an old id
    }
    used.add(id);

    out.push({ id, name: p.name, country, region, lat, lng, website: website || prev?.website || null });
  }
  // Keep old resorts that were not found, so nothing linked to them breaks
  const imported = out.slice();
  for (const r of old) {
    if (used.has(r.id)) continue;
    const kept = { ...r };
    if (!kept.country) {
      let best = null, bestKm = 15;
      for (const x of imported) { if (!x.country) continue; const d = km(kept, x); if (d < bestKm) { best = x; bestKm = d; } }
      if (best) { kept.country = best.country; kept.region = kept.region || best.region; }
    }
    out.push(kept); used.add(kept.id);
  }
  for (const r of out) if (overrides[r.id]) Object.assign(r, overrides[r.id]);

  out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
  await writeFile(OUT, JSON.stringify({
    source: "OpenSkiMap " + new Date().toISOString().slice(0, 10),
    attribution: "",
    resorts: out
  }));
  console.log(`Wrote ${out.length} resorts to ${OUT}`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
