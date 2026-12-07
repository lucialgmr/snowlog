/*
 * Resorts page. Two modes:
 *   "mine" (default when logged in): my snow map — resorts I've skied with the
 *          days at each, plus the ones I want to go to. Editable from the map.
 *   "all": every resort in the world, with search, filters and ratings.
 */
import { t } from "../i18n.js";
import { esc, getResorts, countryName, dots, toast } from "../util.js";
import { CONFIG } from "../config.js";
import { statCards, resortInput, resolveResort } from "./components.js";
import { createMap, drawSnowMap, visitIndex, mapSummary, legendHtml, fitTo, pip, daysText, placeText } from "./snowmap.js";

const state = { mode: null, tab: "skied", q: "", country: "", sort: "name", onlyVisited: false };
const PAGE = 200; // list items rendered at once (the map shows all)

export async function render(el, _params, ctx) {
  const [{ list, byId, attribution }, summaries, visitRows, wishIds, profile] = await Promise.all([
    getResorts(),
    ctx.store.ratingSummaries(),
    ctx.user ? ctx.store.listResortVisits(ctx.user.id) : [],
    ctx.user ? ctx.store.listWishlist(ctx.user.id) : [],
    ctx.user ? ctx.store.getMyProfile() : null
  ]);
  const visits = visitIndex(visitRows);
  const wish = new Set(wishIds);
  const mode = ctx.user ? (state.mode || "mine") : "all";

  const modeSwitch = `
    <div class="seg" role="tablist" aria-label="${esc(t("map.view"))}">
      <button role="tab" data-mode="mine" aria-selected="${mode === "mine"}">${esc(t("map.mine"))}</button>
      <button role="tab" data-mode="all" aria-selected="${mode === "all"}">${esc(t("map.all"))}</button>
    </div>`;

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <div class="row-between">
          <h1 class="page-title">${esc(t(mode === "mine" ? "map.title" : "resorts.title"))}</h1>
          ${ctx.user ? modeSwitch : ""}
        </div>
        <div id="body"></div>
        <p class="muted small">${esc(t("resorts.attribution"))} ${esc(attribution || "")}</p>
      </div>
    </section>`;

  el.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => {
    if (state.mode === b.dataset.mode) return;
    state.mode = b.dataset.mode; ctx.refresh();
  }));

  const body = el.querySelector("#body");
  if (mode === "mine") renderMine(body, { list, byId, visits, wish, profile, ctx });
  else renderAll(body, { list, byId, summaries, visits, wish, ctx });
}

/* ------------------------------------------------------------------ */
/* Shared: popup with actions for one resort                           */
/* ------------------------------------------------------------------ */
function popupHtml(r, { visits, wish, ctx, summaries }) {
  const v = visits.get(r.id);
  const s = summaries?.get(r.id);
  const rated = s && (s.cnt.overall || s.n) >= CONFIG.minVotesToShowAverage;
  let actions = "";
  if (ctx.user) {
    actions = v
      ? `<div class="pop-row">${pip(v.total)}<span>${esc(daysText(v.total))}</span>${stepper(r.id, v)}</div>`
      : `<button class="btn btn-small btn-ok" data-act="inc" data-id="${esc(r.id)}">＋ ${esc(t("map.skiedIt"))}</button>`;
    if (!v) actions += ` <button class="btn btn-small ${wish.has(r.id) ? "btn-wish-on" : "btn-ghost-dark"}" data-act="wish" data-id="${esc(r.id)}">${wish.has(r.id) ? "★ " + esc(t("map.onWish")) : "☆ " + esc(t("map.wantGo"))}</button>`;
  }
  return `<div class="pop">
    <strong>${esc(r.name)}</strong>
    ${placeText(r) ? `<small class="muted">${esc(placeText(r))}</small>` : ""}
    ${rated ? `<span class="rating">${dots(s.avg.overall)} ${s.avg.overall.toFixed(1)}</span>` : ""}
    <div class="pop-actions">${actions}</div>
    <a href="#/resort/${encodeURIComponent(r.id)}">${esc(t("map.open"))} →</a>
  </div>`;
}

function stepper(id, v) {
  return `<span class="stepper">
    <button type="button" data-act="dec" data-id="${esc(id)}" aria-label="${esc(t("map.less"))}">−</button>
    <b>${v.total}</b>
    <button type="button" data-act="inc" data-id="${esc(id)}" aria-label="${esc(t("map.more"))}">+</button>
  </span>`;
}

/** Changes made from the map or the list. Updates `visits`/`wish` in place. */
function makeActions({ visits, wish, ctx }) {
  return {
    async change(id, delta) {
      const v = visits.get(id) || { resort_id: id, days: 0, extra: 0, marked: false, total: 0 };
      const newTotal = (v.days || 0) + (v.extra || 0) + delta;
      if (newTotal <= 0) {
        await ctx.store.setVisited(id, false);
        visits.delete(id);
        toast(t("map.removed"));
        return;
      }
      const extra = (v.extra || 0) + delta;
      if (extra < 0) { toast(t("map.fromDiary", { n: v.days }), "error"); return; }
      await ctx.store.setVisitDays(id, extra);
      visits.set(id, { ...v, extra, marked: true, total: Math.max(1, (v.days || 0) + extra) });
      if (!v.total && wish.has(id)) {
        await ctx.store.setWish(id, false);
        wish.delete(id);
        toast(t("map.ticked"));
      } else if (!v.total) toast(t("map.added"));
    },
    async toggleWish(id) {
      const on = !wish.has(id);
      await ctx.store.setWish(id, on);
      on ? wish.add(id) : wish.delete(id);
    }
  };
}

/** Clicks on [data-act] inside `root` (popups and lists) */
function bindActions(root, actions, after) {
  root.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]");
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    const id = b.dataset.id;
    b.disabled = true;
    try {
      if (b.dataset.act === "inc") await actions.change(id, +1);
      else if (b.dataset.act === "dec") await actions.change(id, -1);
      else if (b.dataset.act === "wish") await actions.toggleWish(id);
      after(id);
    } catch (err) {
      toast(t("common.error", { msg: err.message }), "error");
      b.disabled = false;
    }
  }, true); // capture: Leaflet stops click propagation inside popups
}

/* ------------------------------------------------------------------ */
/* Mode "mine": my snow map                                            */
/* ------------------------------------------------------------------ */
function renderMine(body, { list, byId, visits, wish, profile, ctx }) {
  body.innerHTML = `
    <p class="lead-small">${esc(t("map.lead"))}</p>
    <div id="stats"></div>
    <div class="snowmap-layout">
      <div class="map-box">
        <div id="map" class="map map-big"></div>
        ${legendHtml()}
      </div>
      <aside class="snow-panel card">
        <form id="add" class="add-resort">
          <label for="add-input">${esc(t("map.add"))}</label>
          <div class="add-row">${resortInput("add", list, "").replace("<input ", '<input id="add-input" ')}<button class="btn">${esc(t("map.addBtn"))}</button></div>
        </form>
        <div class="tabs small-tabs" role="tablist">
          <button class="tab" data-tab="skied" role="tab"></button>
          <button class="tab" data-tab="wish" role="tab"></button>
        </div>
        <ul class="my-list" id="mylist"></ul>
        <p class="muted small share-note">${profile?.is_public && profile?.show_resorts
          ? `${esc(t("map.sharedOn"))} <a href="#/u/${encodeURIComponent(profile.username)}">@${esc(profile.username)}</a>`
          : esc(t("map.private"))}</p>
      </aside>
    </div>`;

  const actions = makeActions({ visits, wish, ctx });
  const map = createMap(body.querySelector("#map"));
  const layer = map ? L.layerGroup().addTo(map) : null;
  const popup = map ? L.popup({ minWidth: 230, maxWidth: 290, className: "snow-pop" }) : null;
  let openId = null;

  function openPopup(r) {
    if (!map) return;
    openId = r.id;
    popup.setLatLng([r.lat, r.lng]).setContent(popupHtml(r, { visits, wish, ctx })).openOn(map);
  }
  if (map) map.on("popupclose", () => { openId = null; });

  function drawStats() {
    const s = mapSummary(visits, wish, byId);
    body.querySelector("#stats").innerHTML = statCards([
      [s.resorts, t("map.resorts")], [s.days, t("map.days")], [s.countries, t("me.countries")], [s.wish, t("map.wishCount")]
    ]) + (s.top ? `<p class="home-mtn">${esc(t("map.homeMountain"))} <a href="#/resort/${encodeURIComponent(s.top.resort.id)}">${esc(s.top.resort.name)}</a> · ${esc(daysText(s.top.total))}</p>` : "");
  }

  function drawList() {
    const tabs = body.querySelectorAll("[data-tab]");
    const skied = [...visits].map(([id, v]) => [byId.get(id), v]).filter(([r]) => r)
      .sort((a, b) => b[1].total - a[1].total || a[0].name.localeCompare(b[0].name));
    const wished = [...wish].filter(id => !visits.has(id)).map(id => byId.get(id)).filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
    tabs[0].innerHTML = `${esc(t("map.tabSkied"))} <small>${skied.length}</small>`;
    tabs[1].innerHTML = `★ ${esc(t("map.tabWish"))} <small>${wished.length}</small>`;
    tabs.forEach(b => { const on = b.dataset.tab === state.tab; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });

    const ul = body.querySelector("#mylist");
    if (state.tab === "skied") {
      ul.innerHTML = skied.length ? skied.map(([r, v]) => `
        <li>${pip(v.total)}
          <button class="link-plain" data-focus="${esc(r.id)}"><strong>${esc(r.name)}</strong>${placeText(r) ? `<small class="muted">${esc(placeText(r))}</small>` : ""}</button>
          ${stepper(r.id, v)}</li>`).join("")
        : `<li class="empty muted">${esc(t("map.emptyMine"))}</li>`;
    } else {
      ul.innerHTML = wished.length ? wished.map(r => `
        <li><span class="pin pin-sm pin-wish">★</span>
          <button class="link-plain" data-focus="${esc(r.id)}"><strong>${esc(r.name)}</strong>${placeText(r) ? `<small class="muted">${esc(placeText(r))}</small>` : ""}</button>
          <span class="list-acts">
            <button class="btn btn-small btn-ok" data-act="inc" data-id="${esc(r.id)}" title="${esc(t("map.skiedIt"))}">✓</button>
            <button class="btn btn-small btn-ghost-dark" data-act="wish" data-id="${esc(r.id)}" aria-label="${esc(t("map.removeWish"))}" title="${esc(t("map.removeWish"))}">×</button>
          </span></li>`).join("")
        : `<li class="empty muted">${esc(t("map.emptyWish"))}</li>`;
    }
  }

  function drawMap() {
    if (!layer) return;
    drawSnowMap(layer, { list, byId, visits, wish, background: list, backgroundStyle: "faint", onClick: openPopup });
  }

  function redraw(changedId) {
    drawStats(); drawList(); drawMap();
    if (map && openId && openId === changedId) openPopup(byId.get(openId));
  }

  body.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { state.tab = b.dataset.tab; drawList(); }));
  body.querySelector("#mylist").addEventListener("click", e => {
    const f = e.target.closest("[data-focus]");
    if (!f || !map) return;
    const r = byId.get(f.dataset.focus);
    map.flyTo([r.lat, r.lng], Math.max(map.getZoom(), 9), { duration: 0.8 });
    openPopup(r);
    body.querySelector(".map-box").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  bindActions(body, actions, redraw);

  body.querySelector("#add").addEventListener("submit", async e => {
    e.preventDefault();
    const input = e.target.querySelector("input");
    const id = resolveResort(input.value, list);
    if (!id) { toast(t("me.unknownResort"), "error"); return; }
    try {
      if (!visits.has(id)) await actions.change(id, +1);
      input.value = "";
      state.tab = "skied";
      redraw(id);
      if (map) { const r = byId.get(id); map.flyTo([r.lat, r.lng], Math.max(map.getZoom(), 7), { duration: 0.8 }); openPopup(r); }
    } catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });

  drawStats(); drawList(); drawMap();
  if (map) fitTo(map, visits.size ? visits.keys() : wish, byId);
}

/* ------------------------------------------------------------------ */
/* Mode "all": every resort, search + filters                         */
/* ------------------------------------------------------------------ */
function renderAll(body, { list, byId, summaries, visits, wish, ctx }) {
  const countries = [...new Set(list.map(r => r.country).filter(Boolean))].sort((a, b) => countryName(a).localeCompare(countryName(b)));
  body.innerHTML = `
    ${ctx.user ? "" : `<div class="map-cta card"><div><h3>${esc(t("map.loginCta"))}</h3><p class="muted">${esc(t("map.loginLead"))}</p></div><a class="btn" href="#/login">${esc(t("nav.login"))}</a></div>`}
    <div class="toolbar">
      <input type="search" id="q" placeholder="${esc(t("resorts.search"))}" value="${esc(state.q)}">
      <select id="country"><option value="">${esc(t("resorts.allCountries"))}</option>
        ${countries.map(c => `<option value="${c}" ${c === state.country ? "selected" : ""}>${esc(countryName(c))}</option>`).join("")}
      </select>
      <select id="sort" aria-label="${esc(t("resorts.sort"))}">
        ${["name", "rating", "reviews"].map(s => `<option value="${s}" ${s === state.sort ? "selected" : ""}>${esc(t("resorts.sort." + s))}</option>`).join("")}
      </select>
      ${ctx.user ? `<label class="check"><input type="checkbox" id="onlyVisited" ${state.onlyVisited ? "checked" : ""}> ${esc(t("resorts.onlyVisited"))}</label>` : ""}
    </div>
    <div class="resorts-layout">
      <div>
        <p class="muted" id="count"></p>
        <ul class="resort-list" id="list"></ul>
      </div>
      <div class="map-box"><div id="map" class="map"></div>${ctx.user ? legendHtml() : ""}</div>
    </div>`;

  const actions = makeActions({ visits, wish, ctx });
  const map = createMap(body.querySelector("#map"));
  const layer = map ? L.layerGroup().addTo(map) : null;
  const popup = map ? L.popup({ minWidth: 230, maxWidth: 290, className: "snow-pop" }) : null;
  let openId = null;
  if (map) map.setView([40, 0], 2);
  if (map) map.on("popupclose", () => { openId = null; });
  const openPopup = r => { if (!map) return; openId = r.id; popup.setLatLng([r.lat, r.lng]).setContent(popupHtml(r, { visits, wish, ctx, summaries })).openOn(map); };

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let rows = list.filter(r =>
      (!state.country || r.country === state.country) &&
      (!q || r.name.toLowerCase().includes(q) || (r.region || "").toLowerCase().includes(q)) &&
      (!state.onlyVisited || visits.has(r.id)));
    const avg = r => { const s = summaries.get(r.id); return s && (s.cnt.overall || s.n) >= CONFIG.minVotesToShowAverage ? s.avg.overall : -1; };
    const n = r => summaries.get(r.id)?.n || 0;
    if (state.sort === "rating") rows.sort((a, b) => avg(b) - avg(a) || a.name.localeCompare(b.name));
    else if (state.sort === "reviews") rows.sort((a, b) => n(b) - n(a) || a.name.localeCompare(b.name));
    else rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  }

  function draw(fit) {
    const rows = filtered();
    body.querySelector("#count").textContent = t("resorts.count", { n: rows.length });
    body.querySelector("#list").innerHTML = rows.slice(0, PAGE).map(r => {
      const s = summaries.get(r.id), v = visits.get(r.id);
      const enough = s && (s.cnt.overall || s.n) >= CONFIG.minVotesToShowAverage;
      return `<li><a href="#/resort/${encodeURIComponent(r.id)}">
        <strong>${v ? pip(v.total) + " " : wish.has(r.id) ? '<span class="pin pin-sm pin-wish">★</span> ' : ""}${esc(r.name)}</strong>
        <span class="muted">${esc(placeText(r))}</span>
        <span class="rating">${enough ? `${dots(s.avg.overall)} ${s.avg.overall.toFixed(1)} · ${esc(t(s.n === 1 ? "resorts.review1" : "resorts.reviews", { n: s.n }))}` : `<small class="muted">${esc(t("resorts.noRatings"))}</small>`}</span>
      </a></li>`;
    }).join("");
    if (layer) {
      // Only show the user's own pins for resorts that pass the filters
      const ids = new Set(rows.map(r => r.id));
      const v2 = new Map([...visits].filter(([id]) => ids.has(id)));
      const w2 = new Set([...wish].filter(id => ids.has(id)));
      drawSnowMap(layer, { list, byId, visits: v2, wish: w2, background: rows, backgroundStyle: "dots", onClick: openPopup });
      if (fit && state.country && rows.length) map.fitBounds(rows.map(r => [r.lat, r.lng]), { padding: [30, 30], maxZoom: 9 });
    }
  }

  bindActions(body, actions, id => { draw(false); if (openId && openId === id) openPopup(byId.get(id)); });
  body.querySelector("#q").addEventListener("input", e => { state.q = e.target.value; draw(false); });
  body.querySelector("#country").addEventListener("change", e => { state.country = e.target.value; draw(true); });
  body.querySelector("#sort").addEventListener("change", e => { state.sort = e.target.value; draw(false); });
  body.querySelector("#onlyVisited")?.addEventListener("change", e => { state.onlyVisited = e.target.checked; draw(false); });
  draw(true);
}
