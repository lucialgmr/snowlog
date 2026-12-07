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
 *   - resorts already in data/resorts.json keep their id when name + country match
 *   - new resorts get "name-country" (e.g. "la-molina-es")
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

async function main() {
  const src = await loadSource();
  const old = existsSync(OUT) ? JSON.parse(await readFile(OUT, "utf8")).resorts : [];
  const oldByKey = new Map(old.map(r => [key(r.name, r.country), r]));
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
    const loc = p.location || {};
    const country = (loc.iso3166_1Alpha2 || p.country || "").toUpperCase();
    const region = loc.localized?.en?.region || loc.iso3166_2 || "";
    const website = (p.websites && p.websites[0]) || p.website || null;

    const prev = oldByKey.get(key(p.name, country));
    let id = prev ? prev.id : slug(p.name) + (country ? "-" + country.toLowerCase() : "");
    if (!id) continue;
    let n = 2; const base = id;
    while (used.has(id)) id = base + "-" + n++;
    used.add(id);

    out.push({ id, name: p.name, country, region, lat: round(pt[1]), lng: round(pt[0]), website: website || prev?.website || null });
  }
  // Keep starter resorts that were not found, so nothing linked to them breaks
  for (const r of old) if (!used.has(r.id)) { out.push(r); used.add(r.id); }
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
