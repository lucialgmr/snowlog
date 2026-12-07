import { t, getLang } from "../i18n.js";
import { esc, loadJSON, countryName, fmtDate } from "../util.js";
import { CONFIG } from "../config.js";

const state = { tab: "brands", filters: new Set(), q: "" };

export async function render(el) {
  const data = await loadJSON("data/brands.json");
  const filterKeys = { brands: ["gear", "apparel", "discount"], shops: ["gear", "apparel", "online", "store", "discount"] };

  function items() {
    const q = state.q.trim().toLowerCase();
    return data[state.tab].filter(it => {
      if (q && !it.name.toLowerCase().includes(q)) return false;
      for (const f of state.filters) {
        if (f === "discount" && !it.discount) return false;
        if ((f === "gear" || f === "apparel") && !it.categories.includes(f)) return false;
        if ((f === "online" || f === "store") && !(it.channels || []).includes(f)) return false;
      }
      return true;
    }).sort((a, b) => (b.discount ? 1 : 0) - (a.discount ? 1 : 0) || a.name.localeCompare(b.name));
  }

  function card(it) {
    const lang = getLang();
    const d = it.discount;
    const discount = d ? `<p class="discount">${esc(d["text_" + lang] || d.text_en || "")}
      ${d.code ? ` <code>${esc(d.code)}</code>` : ""}${d.until ? ` <small>${esc(t("brands.until", { date: fmtDate(d.until) }))}</small>` : ""}</p>` : "";
    const tags = [...it.categories.map(c => t("brands.f." + c)), ...(it.channels || []).map(c => t("brands.f." + c))];
    return `<article class="card brand">
      <h3>${esc(it.name)}</h3>
      <p class="muted small">${esc(countryName(it.country))}</p>
      ${it.note ? `<p>${esc(it.note[lang] || it.note.en)}</p>` : ""}
      <p class="tags">${tags.map(x => `<span class="tag">${esc(x)}</span>`).join("")}</p>
      ${discount}
      <a class="btn btn-small" href="${esc(it.affiliate_url || it.website)}" target="_blank" rel="noopener${it.affiliate ? " sponsored" : ""}">${esc(t("brands.visit"))} ↗</a>
      ${it.affiliate ? `<p class="muted tiny">${esc(t("brands.affiliate"))}</p>` : ""}
    </article>`;
  }

  function draw() {
    const list = items();
    el.querySelector("#tabs").innerHTML = ["brands", "shops"].map(k =>
      `<button class="tab ${k === state.tab ? "active" : ""}" data-tab="${k}">${esc(t("brands.tab." + k))} <small>${data[k].length}</small></button>`).join("");
    el.querySelector("#filters").innerHTML = filterKeys[state.tab].map(f =>
      `<button class="chip ${state.filters.has(f) ? "on" : ""}" data-f="${f}">${esc(t("brands.f." + f))}</button>`).join("");
    el.querySelector("#grid").innerHTML = list.length ? list.map(card).join("") : `<p class="muted">${esc(t("brands.empty"))}</p>`;
  }

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <h1 class="page-title">${esc(t("brands.title"))}</h1>
        <p class="lead-small">${esc(t("brands.lead"))}</p>
        <div class="tabs" id="tabs" role="tablist"></div>
        <div class="toolbar">
          <input type="search" id="q" placeholder="${esc(t("brands.search"))}" value="${esc(state.q)}">
          <div class="chips" id="filters"></div>
        </div>
        <div class="card-grid" id="grid"></div>
        <p class="muted small partner">${esc(t("brands.partner", { email: CONFIG.contactEmail }))}</p>
      </div>
    </section>`;

  el.querySelector("#tabs").addEventListener("click", e => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    state.tab = b.dataset.tab; state.filters.clear(); draw();
  });
  el.querySelector("#filters").addEventListener("click", e => {
    const b = e.target.closest("[data-f]"); if (!b) return;
    state.filters.has(b.dataset.f) ? state.filters.delete(b.dataset.f) : state.filters.add(b.dataset.f); draw();
  });
  el.querySelector("#q").addEventListener("input", e => { state.q = e.target.value; draw(); });
  draw();
}
