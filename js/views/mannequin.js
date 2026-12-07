/*
 * Mannequin drawn in SVG. Each slot (head, outer, legs…) has its own garment
 * shapes, filled with the item's colour. Left-side shapes are mirrored to get
 * the right side. viewBox 0 0 320 600, centre line x = 160.
 */
import { esc } from "../util.js";
import { slotOf, DEFAULT_COLOR } from "../gear.js";

const W = 320;
/** Mirror an absolute path (pairs "x y") around the centre line */
const mirror = d => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${W - Number(x)} ${y}`);
const both = d => [d, mirror(d)];

const BODY = {
  head: '<ellipse cx="160" cy="62" rx="27" ry="32"/>',
  parts: [
    "M150 88 L170 88 L171 114 L149 114 Z",                                                         // neck
    "M112 116 C130 106 190 106 208 116 L220 150 L208 200 L206 272 L114 272 L112 200 L100 150 Z",   // torso
    ...both("M104 122 C92 128 86 150 82 190 L70 282 L84 286 L100 196 L110 150 Z"),                // arms
    "M114 268 L206 268 L210 300 L110 300 Z",                                                       // hips
    ...both("M110 296 L158 296 L154 400 L150 490 L128 490 L122 400 Z")                             // legs
  ],
  extra: '<circle cx="76" cy="292" r="10"/><circle cx="244" cy="292" r="10"/><ellipse cx="139" cy="498" rx="16" ry="8"/><ellipse cx="181" cy="498" rx="16" ry="8"/>'
};

/** Garment shapes per category (or per slot when all categories share it) */
const SHAPES = {
  sweater: [
    "M112 112 C130 103 190 103 208 112 L221 150 L209 205 L210 290 L110 290 L111 205 L99 150 Z",
    ...both("M103 118 C90 124 85 150 81 190 L69 282 L87 286 L101 197 L112 150 Z")
  ],
  shell: [
    "M107 110 C127 98 193 98 213 110 L227 150 L215 205 L218 312 L102 312 L105 205 L93 150 Z",
    ...both("M105 116 C89 122 83 150 78 190 L65 282 L89 288 L103 198 L115 150 Z")
  ],
  coat: [
    "M106 110 C127 97 193 97 214 110 L228 150 L216 205 L226 356 L94 356 L104 205 L92 150 Z",
    ...both("M105 116 C88 122 82 150 77 190 L64 282 L90 288 L103 198 L115 150 Z")
  ],
  pants: both("M111 266 L160 266 L160 300 L157 400 L155 493 L124 493 L118 400 L109 300 Z"),
  ski_suit: [
    "M108 110 C128 99 192 99 212 110 L226 150 L214 205 L214 300 L106 300 L106 205 L94 150 Z",
    ...both("M105 116 C89 122 83 150 78 190 L65 282 L89 288 L103 198 L115 150 Z"),
    ...both("M108 268 L160 268 L160 300 L157 400 L155 493 L124 493 L118 400 L107 300 Z")
  ],
  race_suit: [
    "M111 113 C130 104 190 104 209 113 L221 150 L209 200 L208 300 L112 300 L111 200 L99 150 Z",
    ...both("M103 120 C91 126 85 150 81 190 L69 282 L85 286 L101 196 L111 150 Z"),
    ...both("M110 290 L159 290 L155 400 L151 492 L127 492 L121 400 Z")
  ],
  neck: ["M145 86 L175 86 L179 120 Q160 126 141 120 Z"],
  gloves: both("M62 276 L92 280 L91 300 Q88 314 74 314 Q62 312 61 298 Z"),
  boots: both("M123 466 L155 466 L157 503 L163 514 L117 514 L120 503 Z"),
  skis: both("M114 510 L152 510 L150 566 Q133 580 116 566 Z"),
  helmet: ["M128 66 C124 20 196 20 192 66 Q160 56 128 66 Z"],
  goggles: ["M134 50 Q160 43 186 50 L187 70 Q173 76 160 68 Q147 76 133 70 Z"],
  backpackBack: ["M86 128 Q86 118 100 118 L220 118 Q234 118 234 128 L230 296 L90 296 Z"],
  backpackStraps: both("M119 112 L131 110 L135 272 L123 274 Z"),
  poles: both("M72 290 L60 568")
};

/** Details drawn on top of a garment (lines), per category */
const DETAILS = {
  shell: '<path d="M160 104 L160 312" class="m-line"/><path d="M118 150 L140 150 M180 150 L202 150" class="m-line"/>',
  coat: '<path d="M160 102 L160 356" class="m-line"/><circle cx="168" cy="160" r="2.5" class="m-dot"/><circle cx="168" cy="210" r="2.5" class="m-dot"/><circle cx="168" cy="260" r="2.5" class="m-dot"/><circle cx="168" cy="310" r="2.5" class="m-dot"/>',
  sweater: '<path d="M140 108 Q160 122 180 108" class="m-line"/><path d="M112 280 L208 280" class="m-line"/>',
  ski_suit: '<path d="M160 104 L160 300" class="m-line"/><path d="M106 268 L214 268" class="m-line"/>',
  race_suit: '<path d="M118 160 L200 230" class="m-stripe"/><path d="M127 330 L130 480 M193 330 L190 480" class="m-stripe"/>',
  pants: '<path d="M110 300 L118 300 M202 300 L210 300" class="m-line"/>',
  skis: '<path d="M133 516 L133 570 M187 516 L187 570" class="m-line"/>',
  goggles: '<rect x="128" y="55" width="64" height="7" rx="3" class="m-strap"/><path d="M140 54 Q150 51 160 52" class="m-shine"/>',
  helmet: '<path d="M138 40 Q160 30 182 40" class="m-line"/>',
  boots: '<path d="M124 480 L154 480 M166 480 L196 480 M124 492 L155 492 M165 492 L196 492" class="m-line"/>'
};

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = v => Math.max(0, Math.min(255, Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return "#" + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, "0")).join("");
}
const safeColor = (c, cat) => /^#[0-9a-fA-F]{6}$/.test(c || "") ? c : DEFAULT_COLOR[cat] || "#64748b";

function label(item) {
  return [item.brand, item.model].filter(Boolean).join(" ") || "";
}

/**
 * outfit: { slot: item } — items with { id, category, color, brand, model }.
 * Returns the SVG markup.
 */
export function mannequinSvg(outfit, title = "") {
  const defs = [];
  const fillFor = (item, key) => {
    const c = safeColor(item.color, item.category);
    defs.push(`<linearGradient id="mg-${key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(c, 0.22)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, -0.28)}"/></linearGradient>`);
    return `url(#mg-${key})`;
  };
  const garment = (slot, shapesKey, cls = "") => {
    const item = outfit[slot];
    if (!item) return "";
    const key = shapesKey || item.category;
    const shapes = SHAPES[key];
    if (!shapes) return "";
    // Gradients don't render on a straight line (empty bounding box): poles get a plain colour
    const fill = key === "poles" ? safeColor(item.color, item.category) : fillFor(item, slot + "-" + key);
    const paths = shapes.map(d => key === "poles"
      ? `<path d="${d}" class="m-pole" stroke="${fill}"/>`
      : `<path d="${d}" fill="${fill}" class="m-cloth ${cls}"/>`).join("");
    return `<g class="m-slot" data-slot="${slot}"><title>${esc(label(item))}</title>${paths}${DETAILS[key] || ""}</g>`;
  };

  const suit = outfit.suit;
  const layers = [
    garment("back", "backpackBack"),
    `<g class="m-body">${BODY.head}${BODY.parts.map(d => `<path d="${d}"/>`).join("")}${BODY.extra}</g>`,
    garment("suit"),
    suit ? "" : garment("legs", "pants"),
    garment("mid", "sweater"),
    garment("outer"),
    garment("neck", "neck"),
    garment("back", "backpackStraps"),
    garment("skis", "skis"),
    garment("feet", "boots"),
    garment("hands", "gloves"),
    garment("poles", "poles"),
    outfit.poles ? '<ellipse cx="62" cy="552" rx="10" ry="3" class="m-basket"/><ellipse cx="258" cy="552" rx="10" ry="3" class="m-basket"/>' : "",
    garment("head", "helmet"),
    garment("eyes", "goggles")
  ];
  return `<svg class="mannequin" viewBox="0 0 ${W} 600" role="img" aria-label="${esc(title)}">
    <defs>${defs.join("")}</defs>
    <ellipse cx="160" cy="584" rx="110" ry="10" class="m-shadow"/>
    ${layers.join("")}
  </svg>`;
}

/** Pick slot → item from a list of item ids */
export function outfitFrom(ids, items) {
  const out = {};
  for (const [slot, id] of Object.entries(ids)) {
    const it = items.find(x => x.id === id);
    if (it && slotOf(it.category) === slot) out[slot] = it;
  }
  return out;
}
