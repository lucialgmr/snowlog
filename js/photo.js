/*
 * Photo processing in the browser (nothing is sent anywhere until saved):
 *  - resize to at most MAX px
 *  - remove a plain background (flood fill from the edges when the corners
 *    share a similar colour: works with product photos on white/grey)
 *  - find the main colour of the garment (for the mannequin)
 */
const MAX = 480;
const TOLERANCE = 42;   // colour distance that still counts as background

function loadImage(file) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error("image")); };
    img.src = url;
  });
}

const dist = (d, i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]);

/** Average colour of the four corners, or null when they differ (busy background) */
function cornerColour(d, w, h) {
  const pts = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([x, y]) => (y * w + x) * 4);
  const avg = [0, 1, 2].map(k => pts.reduce((s, i) => s + d[i + k], 0) / 4);
  return pts.every(i => dist(d, i, avg) < TOLERANCE) ? avg : null;
}

function removeBackground(d, w, h) {
  const bg = cornerColour(d, w, h);
  if (!bg) return false;
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  let removed = 0;
  while (stack.length) {
    const p = stack.pop();
    if (seen[p]) continue;
    seen[p] = 1;
    const i = p * 4;
    if (dist(d, i, bg) > TOLERANCE) continue;
    d[i + 3] = 0; removed++;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  // Soften the edge: half-transparent pixels next to removed ones
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (d[i + 3] === 0) continue;
    const x = p % w;
    const near = (x > 0 && d[i - 1] === 0) || (x < w - 1 && d[i + 7] === 0) || (p >= w && d[i - w * 4 + 3] === 0) || (p < w * (h - 1) && d[i + w * 4 + 3] === 0);
    if (near) d[i + 3] = 150;
  }
  // If almost nothing (or almost everything) was removed, it was not a plain background
  const share = removed / (w * h);
  return share > 0.04 && share < 0.96;
}

/** Most common colour of the visible pixels (quantised), as #rrggbb */
function mainColour(d, skipBg) {
  const buckets = new Map();
  const bg = skipBg;
  for (let i = 0; i < d.length; i += 16) {          // every 4th pixel is enough
    if (d[i + 3] < 200) continue;
    if (bg && dist(d, i, bg) < TOLERANCE) continue;
    const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
    const b = buckets.get(k) || [0, 0, 0, 0];
    b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++;
    buckets.set(k, b);
  }
  let best = null;
  for (const b of buckets.values()) if (!best || b[3] > best[3]) best = b;
  if (!best) return null;
  return "#" + [0, 1, 2].map(k => Math.round(best[k] / best[3]).toString(16).padStart(2, "0")).join("");
}

/**
 * @param {File} file
 * @param {{removeBg?: boolean}} opts
 * @returns {Promise<{blob: Blob, url: string, color: string|null, removed: boolean}>}
 */
export async function processPhoto(file, { removeBg = true } = {}) {
  const img = await loadImage(file);
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h);
  const bg = cornerColour(data.data, w, h);
  let removed = false;
  if (removeBg) {
    const copy = new Uint8ClampedArray(data.data);
    removed = removeBackground(copy, w, h);
    if (removed) { data.data.set(copy); g.putImageData(data, 0, 0); }
  }
  const color = mainColour(data.data, removed ? null : bg);
  const type = removed ? "image/png" : "image/jpeg";
  const blob = await new Promise(ok => canvas.toBlob(ok, type, 0.85));
  return { blob, url: URL.createObjectURL(blob), color, removed };
}
