/*
 * My closet: clothes and gear by category, and a mannequin to try outfits.
 * Items are private (RLS: owner only). Add an item by brand + model (search the
 * web for a photo and paste its link) or by uploading a photo.
 */
import { t, getLang } from "../i18n.js";
import { esc, toast, loadJSON } from "../util.js";
import { GEAR_CATEGORIES, GEAR_KEYS, SLOTS, slotOf, categoriesOfSlot, DEFAULT_COLOR } from "../gear.js";
import { mannequinSvg, outfitFrom } from "./mannequin.js";
import { openModal } from "./components.js";
import { processPhoto } from "../photo.js";

const state = { cat: "all", outfit: null, autoSearch: true };   // outfit: { slot: itemId }

const catLabel = k => t("gear.cat." + k);
const slotLabel = s => t("gear.slot." + s);
const itemName = it => [it.brand, it.model].filter(Boolean).join(" ") || catLabel(it.category);
const imgOf = it => it.photo_url || it.image_url || null;

export async function render(el, _params, ctx) {
  if (!ctx.user) { renderLoggedOut(el); return; }
  const [items, brandsData] = await Promise.all([ctx.store.listGear(), loadJSON("data/brands.json").catch(() => ({ brands: [] }))]);
  const brands = brandsData.brands || [];

  if (!state.outfit) state.outfit = autoOutfit(items);
  // forget items that were deleted
  for (const [slot, id] of Object.entries(state.outfit)) if (!items.some(i => i.id === id)) delete state.outfit[slot];

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <div class="row-between">
          <h1 class="page-title">${esc(t("gear.title"))}</h1>
          <button class="btn" id="add">＋ ${esc(t("gear.add"))}</button>
        </div>
        <p class="lead-small">${esc(t("gear.lead"))}</p>
        <div class="closet-layout">
          <aside class="card dress">
            <div class="dress-stage" id="stage"></div>
            <div class="dress-actions">
              <button class="btn btn-small btn-ghost-dark" id="random">🎲 ${esc(t("gear.random"))}</button>
              <button class="btn btn-small btn-ghost-dark" id="undress">${esc(t("gear.undress"))}</button>
            </div>
            <div id="slots" class="slots"></div>
          </aside>
          <div>
            <div class="chips cat-chips" id="cats"></div>
            <div id="items"></div>
          </div>
        </div>
      </div>
    </section>`;

  function drawMannequin() {
    el.querySelector("#stage").innerHTML = mannequinSvg(outfitFrom(state.outfit, items), t("gear.mannequin"));
    const slotsWithItems = SLOTS.filter(s => items.some(i => slotOf(i.category) === s));
    el.querySelector("#slots").innerHTML = slotsWithItems.length ? slotsWithItems.map(s => {
      const opts = items.filter(i => slotOf(i.category) === s);
      const cur = opts.find(i => i.id === state.outfit[s]);
      return `<label class="slot-row">
        <span class="slot-thumb">${cur ? thumb(cur) : ""}</span>
        <span class="slot-name">${esc(slotLabel(s))}</span>
        <select data-slot="${s}"><option value="">—</option>${opts.map(i => `<option value="${i.id}" ${cur && cur.id === i.id ? "selected" : ""}>${esc(itemName(i))}${categoriesOfSlot(s).length > 1 ? " · " + esc(catLabel(i.category)) : ""}</option>`).join("")}</select>
      </label>`;
    }).join("") : `<p class="muted small">${esc(t("gear.emptyMannequin"))}</p>`;
  }

  function drawCats() {
    const count = k => items.filter(i => i.category === k).length;
    el.querySelector("#cats").innerHTML =
      `<button class="chip ${state.cat === "all" ? "on" : ""}" data-cat="all">${esc(t("gear.all"))} <small>${items.length}</small></button>` +
      GEAR_KEYS.map(k => `<button class="chip ${state.cat === k ? "on" : ""}" data-cat="${k}">${esc(catLabel(k))} <small>${count(k)}</small></button>`).join("");
  }

  function card(it) {
    const slot = slotOf(it.category);
    const worn = slot && state.outfit[slot] === it.id;
    return `<article class="gear-card ${worn ? "worn" : ""}">
      <div class="gear-img">${imgOf(it) ? `<img src="${esc(imgOf(it))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <span class="gear-swatch" style="background:${esc(colorOf(it))}"></span></div>
      <div class="gear-body">
        <strong>${esc(itemName(it))}</strong>
        <small class="muted">${esc([catLabel(it.category), it.size].filter(Boolean).join(" · "))}</small>
        ${it.notes ? `<small>${esc(it.notes)}</small>` : ""}
      </div>
      <div class="gear-acts">
        ${slot ? `<button class="btn btn-small ${worn ? "btn-ok" : "btn-ghost-dark"}" data-wear="${it.id}">${worn ? "✓ " + esc(t("gear.wearing")) : esc(t("gear.wear"))}</button>` : ""}
        <button class="link small" data-edit="${it.id}">${esc(t("gear.edit"))}</button>
        <button class="link small danger" data-del="${it.id}">${esc(t("me.delete"))}</button>
      </div>
    </article>`;
  }

  function drawItems() {
    const box = el.querySelector("#items");
    if (!items.length) {
      box.innerHTML = `<div class="card empty-closet"><h3>${esc(t("gear.emptyTitle"))}</h3><p class="muted">${esc(t("gear.emptyText"))}</p>
        <button class="btn" data-add="">${esc(t("gear.add"))}</button></div>`;
      return;
    }
    const cats = state.cat === "all" ? GEAR_KEYS.filter(k => items.some(i => i.category === k)) : [state.cat];
    box.innerHTML = cats.map(k => {
      const list = items.filter(i => i.category === k);
      return `<h3 class="cat-title">${esc(catLabel(k))} <small class="muted">${list.length}</small></h3>
        ${list.length ? `<div class="gear-grid">${list.map(card).join("")}</div>`
          : `<p class="muted">${esc(t("gear.emptyCat"))} <button class="link" data-add="${k}">${esc(t("gear.addHere"))}</button></p>`}`;
    }).join("");
  }

  const redraw = () => { drawMannequin(); drawCats(); drawItems(); };

  function wear(it, on = true) {
    const slot = slotOf(it.category);
    if (!slot) return;
    if (on) {
      state.outfit[slot] = it.id;
      if (slot === "suit") delete state.outfit.legs;   // a suit replaces the pants…
      if (slot === "legs") delete state.outfit.suit;   // …and the other way round
    } else delete state.outfit[slot];
    redraw();
  }

  el.querySelector("#slots").addEventListener("change", e => {
    const s = e.target.closest("select[data-slot]"); if (!s) return;
    const it = items.find(i => String(i.id) === s.value);
    if (it) wear(it); else { delete state.outfit[s.dataset.slot]; redraw(); }
  });
  el.querySelector("#stage").addEventListener("click", e => {
    const g = e.target.closest("[data-slot]"); if (!g) return;
    el.querySelector(`select[data-slot="${g.dataset.slot}"]`)?.focus();
  });
  el.querySelector("#cats").addEventListener("click", e => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    state.cat = b.dataset.cat; drawCats(); drawItems();
  });
  el.querySelector("#random").addEventListener("click", () => { state.outfit = randomOutfit(items); redraw(); });
  el.querySelector("#undress").addEventListener("click", () => { state.outfit = {}; redraw(); });

  const onSaved = saved => {
    const i = items.findIndex(x => x.id === saved.id);
    if (i >= 0) items[i] = saved; else items.unshift(saved);
    const slot = slotOf(saved.category);
    if (slot && i < 0) wear(saved); else redraw();   // new items go straight onto the mannequin
  };
  el.querySelector("#add").addEventListener("click", () => itemModal(null, state.cat !== "all" ? state.cat : null, { ctx, brands, onSaved }));
  el.querySelector("#items").addEventListener("click", async e => {
    const add = e.target.closest("[data-add]");
    if (add) { itemModal(null, add.dataset.add || null, { ctx, brands, onSaved }); return; }
    const b = e.target.closest("[data-wear],[data-edit],[data-del]");
    if (!b) return;
    const id = b.dataset.wear || b.dataset.edit || b.dataset.del;
    const it = items.find(i => String(i.id) === id);
    if (!it) return;
    if ("wear" in b.dataset) wear(it, state.outfit[slotOf(it.category)] !== it.id);
    else if ("edit" in b.dataset) itemModal(it, null, { ctx, brands, onSaved });
    else {
      if (!confirm(t("gear.confirmDelete", { name: itemName(it) }))) return;
      try {
        await ctx.store.deleteGear(it.id);
        items.splice(items.indexOf(it), 1);
        for (const [s, v] of Object.entries(state.outfit)) if (v === it.id) delete state.outfit[s];
        redraw();
      } catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
    }
  });

  redraw();
}

/* ---------- helpers ---------- */
function colorOf(it) { return /^#[0-9a-fA-F]{6}$/.test(it.color || "") ? it.color : DEFAULT_COLOR[it.category]; }
function thumb(it) {
  return imgOf(it) ? `<img src="${esc(imgOf(it))}" alt="" referrerpolicy="no-referrer">` : `<i style="background:${esc(colorOf(it))}"></i>`;
}

/** First outfit: the newest item of each slot (suit only if there are no pants) */
function autoOutfit(items) {
  const out = {};
  for (const s of SLOTS) {
    const it = items.find(i => slotOf(i.category) === s);
    if (it) out[s] = it.id;
  }
  if (out.legs) delete out.suit;
  return out;
}
function randomOutfit(items) {
  const out = {};
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  for (const s of SLOTS) {
    const opts = items.filter(i => slotOf(i.category) === s);
    if (opts.length && Math.random() > 0.15) out[s] = pick(opts).id;
  }
  if (out.legs && out.suit) delete out[Math.random() < 0.5 ? "legs" : "suit"];
  return out;
}

function renderLoggedOut(el) {
  const sample = {
    head: { category: "helmet", color: "#f4f4f5" }, eyes: { category: "goggles", color: "#f59e0b" },
    neck: { category: "neck", color: "#0f766e" }, outer: { category: "shell", color: "#d6452f" },
    legs: { category: "pants", color: "#22262e" }, hands: { category: "gloves", color: "#111827" },
    feet: { category: "boots", color: "#2b2f36" }, skis: { category: "skis", color: "#f5b70a" }, poles: { category: "poles", color: "#9aa3ad" }
  };
  el.innerHTML = `
    <section class="section"><div class="wrap closet-promo">
      <div>
        <h1 class="page-title">${esc(t("gear.title"))}</h1>
        <p class="lead-small">${esc(t("gear.lead"))}</p>
        <a class="btn" href="#/login">${esc(t("nav.login"))}</a>
      </div>
      <div class="card dress"><div class="dress-stage">${mannequinSvg(sample, t("gear.mannequin"))}</div></div>
    </div></section>`;
}

/* ---------- add / edit modal ---------- */
function itemModal(item, presetCat, { ctx, brands, onSaved }) {
  const it = item || { category: presetCat || "shell", color: "" };
  let photo = null;              // processed Blob waiting to be saved
  let removePhoto = false;
  const startColor = /^#[0-9a-fA-F]{6}$/.test(it.color || "") ? it.color : DEFAULT_COLOR[it.category];

  const dlg = openModal(`
    <form class="form gear-form" novalidate>
      <h2>${esc(t(item ? "gear.editTitle" : "gear.addTitle"))}</h2>
      <label>${esc(t("gear.category"))}<select name="category">${GEAR_CATEGORIES.map(c => `<option value="${c.key}" ${c.key === it.category ? "selected" : ""}>${esc(catLabel(c.key))}</option>`).join("")}</select></label>
      <div class="row">
        <label>${esc(t("gear.brand"))}<input name="brand" maxlength="60" list="brand-list" value="${esc(it.brand || "")}" autocomplete="off">
          <datalist id="brand-list">${brands.map(b => `<option value="${esc(b.name)}"></option>`).join("")}</datalist></label>
        <label>${esc(t("gear.model"))}<input name="model" maxlength="80" value="${esc(it.model || "")}"></label>
      </div>

      <fieldset class="photo-box">
        <legend>${esc(t("gear.photo"))}</legend>
        <div class="photo-grid">
          <div class="photo-preview" id="preview"></div>
          <div class="photo-ways">
            <p class="small"><strong>${esc(t("gear.way1"))}</strong></p>
            <div class="search-btns" id="search"></div>
            <div class="found" id="found" hidden></div>
            <label class="small">${esc(t("gear.imageUrl"))}<input name="image_url" type="url" inputmode="url" placeholder="https://…" value="${esc(it.image_url || "")}"></label>
            <p class="muted tiny">${esc(t("gear.imageUrlHelp"))}</p>
            <p class="small"><strong>${esc(t("gear.way2"))}</strong></p>
            <label class="btn btn-small btn-ghost-dark file-btn">📷 ${esc(t("gear.upload"))}<input type="file" name="file" accept="image/*"></label>
            <label class="check small"><input type="checkbox" name="removeBg" checked> ${esc(t("gear.removeBg"))}</label>
            <button type="button" class="link small danger" id="clearPhoto" hidden>${esc(t("gear.removePhoto"))}</button>
          </div>
        </div>
      </fieldset>

      <div class="row">
        <label>${esc(t("gear.color"))}<input type="color" name="color" value="${esc(startColor)}"><small class="muted" id="colorNote"></small></label>
        <label>${esc(t("gear.size"))}<input name="size" maxlength="20" value="${esc(it.size || "")}"></label>
      </div>
      <label>${esc(t("me.notes"))}<textarea name="notes" maxlength="300" rows="2">${esc(it.notes || "")}</textarea></label>
      <button class="btn">${esc(t("gear.save"))}</button>
    </form>`);
  const f = dlg.querySelector("form");
  const preview = dlg.querySelector("#preview");
  let colorTouched = Boolean(it.color);
  f.color.addEventListener("input", () => { colorTouched = true; dlg.querySelector("#colorNote").textContent = ""; });
  f.category.addEventListener("change", () => { if (!colorTouched) f.color.value = DEFAULT_COLOR[f.category.value]; drawSearch(); });

  let localUrl = null;
  function drawPreview() {
    const src = localUrl || (!removePhoto && it.photo_url) || (f.image_url.value.startsWith("https://") ? f.image_url.value : null);
    preview.innerHTML = src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : `<span>${esc(t("gear.noPhoto"))}</span>`;
    const img = preview.querySelector("img");
    if (img) img.onerror = () => { preview.innerHTML = `<span class="danger small">${esc(t("gear.imageFailed"))}</span>`; };
    dlg.querySelector("#clearPhoto").hidden = !(localUrl || (!removePhoto && it.photo_url));
  }
  const auto = () => ctx.store.imageSearchAvailable && state.autoSearch;
  const queryText = () => {
    const q = [f.brand.value.trim(), f.model.value.trim()].filter(Boolean).join(" ");
    return ((q || catLabel(f.category.value)) + " " + t("gear.searchSuffix." + f.category.value)).trim();
  };
  function drawSearch() {
    const brand = brands.find(b => b.name.toLowerCase() === f.brand.value.trim().toLowerCase());
    const google = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(queryText())}`;
    dlg.querySelector("#search").innerHTML =
      (auto()
        ? `<button type="button" class="btn btn-small" id="autoSearch">🔎 ${esc(t("gear.searchImages"))}</button>
           <a class="btn btn-small btn-ghost-dark" target="_blank" rel="noopener" href="${google}">Google ↗</a>`
        : `<a class="btn btn-small" target="_blank" rel="noopener" href="${google}">🔎 ${esc(t("gear.searchImages"))} ↗</a>`) +
      (brand ? ` <a class="btn btn-small btn-ghost-dark" target="_blank" rel="noopener" href="${esc(brand.website)}">${esc(t("gear.brandSite", { brand: brand.name }))} ↗</a>` : "");
  }

  /* automatic search (Edge Function) */
  const found = dlg.querySelector("#found");
  let results = [];
  async function runSearch() {
    if (!f.brand.value.trim() && !f.model.value.trim()) { toast(t("gear.searchNeedsName"), "error"); f.brand.focus(); return; }
    found.hidden = false;
    found.innerHTML = `<p class="muted small">${esc(t("gear.searching"))}</p>`;
    try {
      results = await ctx.store.searchGearImages(queryText(), getLang());
      found.innerHTML = results.length
        ? `<p class="muted tiny">${esc(t("gear.pickOne"))}</p><div class="found-grid">${results.map((r, i) => `
            <button type="button" class="found-item" data-i="${i}" title="${esc(r.title)}">
              <img src="${esc(r.thumb)}" alt="${esc(r.title)}" loading="lazy" referrerpolicy="no-referrer">
              <small>${esc(r.source)}</small></button>`).join("")}</div>`
        : `<p class="muted small">${esc(t("gear.noResults"))}</p>`;
      found.querySelectorAll(".found-item img").forEach(img => { img.onerror = () => img.closest(".found-item").remove(); });
    } catch (e) {
      if (e.message === "unavailable") {
        state.autoSearch = false; found.hidden = true; drawSearch();
        toast(t("gear.searchUnavailable"), "error");
      } else found.innerHTML = `<p class="danger small">${esc(t(e.message === "limit" ? "gear.searchLimit" : "gear.searchFailed"))}</p>`;
    }
  }
  async function pick(r, btn) {
    found.querySelectorAll(".found-item").forEach(b => b.classList.toggle("on", b === btn));
    preview.innerHTML = `<span>${esc(t("gear.importing"))}</span>`;
    let blob = null;
    for (const u of [r.url, r.thumb]) {
      try { blob = await ctx.store.fetchGearImage(u); if (blob && blob.size) break; }
      catch (e) { if (e.message === "limit") { toast(t("gear.searchLimit"), "error"); break; } }
    }
    if (blob && blob.size) {
      await usePhotoFile(new File([blob], "photo", { type: blob.type || "image/jpeg" }));
      f.image_url.value = "";
    } else {
      // could not copy it: keep it as a link (it may stop working if the site removes it)
      f.image_url.value = r.url; photo = null;
      if (localUrl) { URL.revokeObjectURL(localUrl); localUrl = null; }
      drawPreview(); toast(t("gear.linkedOnly"));
    }
  }
  dlg.querySelector("#search").addEventListener("click", e => { if (e.target.closest("#autoSearch")) runSearch(); });
  found.addEventListener("click", e => {
    const b = e.target.closest(".found-item"); if (!b) return;
    pick(results[Number(b.dataset.i)], b);
  });
  f.brand.addEventListener("input", drawSearch);
  f.model.addEventListener("input", drawSearch);
  f.image_url.addEventListener("input", drawPreview);

  let lastFile = null;   // reprocessed when "remove background" changes
  function handleFile() {
    const file = f.file.files[0];
    if (file) usePhotoFile(file);
  }
  async function usePhotoFile(file) {
    lastFile = file;
    preview.innerHTML = `<span>${esc(t("gear.processing"))}</span>`;
    try {
      const res = await processPhoto(file, { removeBg: f.removeBg.checked });
      if (localUrl) URL.revokeObjectURL(localUrl);
      photo = res.blob; localUrl = res.url; removePhoto = false;
      if (res.color && !colorTouched) {
        f.color.value = res.color;
        dlg.querySelector("#colorNote").textContent = t("gear.colorDetected");
      }
      if (f.removeBg.checked && !res.removed) toast(t("gear.bgKept"));
    } catch (e) { toast(t("gear.imageFailed"), "error"); }
    drawPreview();
  }
  f.file.addEventListener("change", handleFile);
  f.removeBg.addEventListener("change", () => { if (lastFile) usePhotoFile(lastFile); });
  dlg.querySelector("#clearPhoto").addEventListener("click", () => {
    if (localUrl) URL.revokeObjectURL(localUrl);
    photo = null; localUrl = null; lastFile = null; removePhoto = true; f.file.value = "";
    found.querySelectorAll(".found-item.on").forEach(b => b.classList.remove("on"));
    drawPreview();
  });
  drawPreview(); drawSearch();

  f.addEventListener("submit", async e => {
    e.preventDefault();
    const url = f.image_url.value.trim();
    if (url && !/^https:\/\/\S+$/.test(url)) { toast(t("gear.httpsOnly"), "error"); return; }
    if (!f.brand.value.trim() && !f.model.value.trim() && !photo && !url && !it.photo_url) { toast(t("gear.needSomething"), "error"); return; }
    const btn = f.querySelector("button.btn:last-of-type"); btn.disabled = true;
    try {
      const saved = await ctx.store.saveGear({
        id: item?.id, category: f.category.value, brand: f.brand.value.trim(), model: f.model.value.trim(),
        color: colorTouched || photo ? f.color.value : (item?.color || null), size: f.size.value.trim(), notes: f.notes.value.trim(), image_url: url || null
      }, photo, removePhoto);
      dlg.close(); toast(t("me.saved")); onSaved(saved);
    } catch (err) {
      btn.disabled = false;
      toast(err.message === "storage full" ? t("gear.storageFull") : t("common.error", { msg: err.message }), "error");
    }
  });
}
