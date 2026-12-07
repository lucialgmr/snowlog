import { t, tl, getLang } from "../i18n.js";
import { esc, getResorts, countryName, dots, toast, fmtDate, todayIso } from "../util.js";
import { RATING_CATEGORIES, RATING_GROUPS, SCALE } from "../ratings.js";
import { CONFIG } from "../config.js";
import { openModal } from "./components.js";

export async function render(el, params, ctx) {
  const { byId } = await getResorts();
  const r = byId.get(params.id);
  if (!r) { el.innerHTML = `<section class="section"><div class="wrap"><p>${esc(t("resort.notFound"))}</p></div></section>`; return; }

  const [summaries, reviews, myReview, visited] = await Promise.all([
    ctx.store.ratingSummaries(),
    ctx.store.listReviews(r.id),
    ctx.store.getMyReview(r.id),
    ctx.user ? ctx.store.listVisited(ctx.user.id) : Promise.resolve([])
  ]);
  const s = summaries.get(r.id) || { n: 0, avg: {}, cnt: {} };
  const isVisited = visited.includes(r.id);
  const min = CONFIG.minVotesToShowAverage;
  const website = r.website
    ? `<a class="btn btn-ghost-dark" href="${esc(r.website)}" target="_blank" rel="noopener">${esc(t("resort.website"))} ↗</a>`
    : `<a class="btn btn-ghost-dark" href="https://www.google.com/search?q=${encodeURIComponent(r.name + " ski resort official website")}" target="_blank" rel="noopener">${esc(t("resort.searchWebsite"))} ↗</a>`;

  let groupsHtml = "";
  for (const g of Object.keys(RATING_GROUPS)) {
    const cats = RATING_CATEGORIES.filter(c => c.group === g);
    groupsHtml += `<div class="rating-group"><h4>${esc(tl(RATING_GROUPS[g]))}</h4>` + cats.map(c => {
      const n = s.cnt[c.key] || 0, avg = s.avg[c.key];
      const show = n >= min;
      return `<div class="rating-row"><span>${esc(tl(c))}</span>
        <span class="bar"><i style="width:${show ? (avg / 5) * 100 : 0}%"></i></span>
        <span class="val">${show ? avg.toFixed(1) : `<span class="muted" title="${esc(t("resort.needVotes", { n: min }))}">–</span>`}</span></div>`;
    }).join("") + "</div>";
  }

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <p><a href="#/resorts" class="muted">← ${esc(t("nav.resorts"))}</a></p>
        <div class="resort-head">
          <div>
            <h1 class="page-title">${esc(r.name)}</h1>
            <p class="lead-small">${esc([r.region, countryName(r.country)].filter(Boolean).join(" · "))}</p>
            ${s.cnt.overall >= min ? `<p class="rating big">${dots(s.avg.overall)} ${s.avg.overall.toFixed(1)} <span class="muted">· ${esc(t(s.n === 1 ? "resorts.review1" : "resorts.reviews", { n: s.n }))}</span></p>` : ""}
            <div class="actions">
              ${website}
              ${ctx.user ? `
                <button class="btn ${isVisited ? "btn-ok" : "btn-ghost-dark"}" id="visit">${isVisited ? "✓ " + esc(t("resort.visited")) : esc(t("resort.markVisited"))}</button>
                <button class="btn btn-ghost-dark" id="logday">${esc(t("resort.logDay"))}</button>
                <button class="btn" id="review">${esc(myReview ? t("resort.editReview") : t("resort.writeReview"))}</button>`
              : `<a class="btn" href="#/login">${esc(t("nav.login"))}</a>`}
            </div>
            ${ctx.user ? "" : `<p class="muted small">${esc(t("resort.loginToAct"))}</p>`}
          </div>
          <div id="minimap" class="map minimap"></div>
        </div>

        <h2>${esc(t("resort.ratings"))}</h2>
        <div class="rating-grid">${groupsHtml}</div>
        <p class="muted small">${esc(t("resort.minNote", { n: min, count: s.n }))}</p>

        <h2>${esc(t("resort.reviewsTitle"))}</h2>
        <div class="reviews">${reviews.length ? reviews.map(rv => `
          <article class="review">
            <header><strong>${rv.author ? `<a href="#/u/${encodeURIComponent(rv.author)}">@${esc(rv.author)}</a>` : esc(t("resort.anon"))}</strong>
              <span class="muted">${esc(fmtDate(String(rv.updated_at).slice(0, 10)))}</span>
              <span class="rating">${dots(rv.overall)}</span></header>
            ${rv.body ? `<p>${esc(rv.body)}</p>` : ""}
            <p class="tags">${RATING_CATEGORIES.filter(c => c.key !== "overall" && rv[c.key]).map(c => `<span class="tag">${esc(tl(c))} ${rv[c.key]}/5</span>`).join("")}</p>
            ${ctx.user && !rv.mine ? `<button class="link small" data-report="${rv.id}">${esc(t("resort.report"))}</button>` : ""}
          </article>`).join("") : `<p class="muted">${esc(t("resort.noReviews"))}</p>`}
        </div>
      </div>
    </section>`;

  if (window.L) {
    const m = L.map("minimap", { zoomControl: false, attributionControl: true }).setView([r.lat, r.lng], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(m);
    L.circleMarker([r.lat, r.lng], { radius: 9, color: "#1747c9", fillColor: "#3b82f6", fillOpacity: 0.9 }).addTo(m);
  } else {
    el.querySelector("#minimap").remove();
  }

  el.querySelector("#visit")?.addEventListener("click", async () => {
    try { await ctx.store.setVisited(r.id, !isVisited); ctx.refresh(); } catch (e) { toast(t("common.error", { msg: e.message }), "error"); }
  });
  el.querySelector("#logday")?.addEventListener("click", () => logDayModal(r, ctx));
  el.querySelector("#review")?.addEventListener("click", () => reviewModal(r, myReview, ctx));
  el.querySelectorAll("[data-report]").forEach(b => b.addEventListener("click", async () => {
    const reason = prompt(t("resort.report"));
    if (reason === null) return;
    try { await ctx.store.reportReview(Number(b.dataset.report), reason.slice(0, 300)); toast(t("resort.reported")); }
    catch (e) { toast(t("common.error", { msg: e.message }), "error"); }
  }));
}

function logDayModal(r, ctx) {
  const dlg = openModal(`
    <form method="dialog" class="form">
      <h2>${esc(t("me.addDay"))}</h2>
      <p><strong>${esc(r.name)}</strong></p>
      <label>${esc(t("me.date"))}<input type="date" name="day" value="${todayIso()}" max="${todayIso()}" required></label>
      <label>${esc(t("me.sport"))}<select name="sport">${["ski", "snowboard", "touring", "nordic"].map(s => `<option value="${s}">${esc(t("sport." + s))}</option>`).join("")}</select></label>
      <label>${esc(t("me.snow"))}<select name="snow"><option value="">—</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n} · ${esc(SCALE[getLang()][n])}</option>`).join("")}</select></label>
      <label>${esc(t("me.notes"))}<textarea name="notes" maxlength="500" rows="2"></textarea></label>
      <button class="btn" value="save">${esc(t("me.save"))}</button>
    </form>`);
  dlg.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    try {
      await ctx.store.addDay({ day: f.day.value, resort_id: r.id, sport: f.sport.value, snow: f.snow.value ? Number(f.snow.value) : null, notes: f.notes.value.trim() });
      await ctx.store.setVisited(r.id, true);
      dlg.close(); toast(t("me.saved")); ctx.refresh();
    } catch (err) { toast(err.message === "duplicate" ? t("me.duplicate") : t("common.error", { msg: err.message }), "error"); }
  });
}

function reviewModal(r, existing, ctx) {
  const lang = getLang();
  const rows = RATING_CATEGORIES.map(c => {
    const v = existing ? existing[c.key] : null;
    return `<fieldset class="rate-row"><legend>${esc(tl(c))}${c.required ? " *" : ""}</legend>
      ${c.required ? "" : `<label title="${esc(t("review.skip"))}"><input type="radio" name="${c.key}" value="" ${v == null ? "checked" : ""}><span>${esc(t("review.skip"))}</span></label>`}
      ${[1, 2, 3, 4, 5].map(n => `<label title="${esc(SCALE[lang][n])}"><input type="radio" name="${c.key}" value="${n}" ${v === n ? "checked" : ""} ${c.required ? "required" : ""}><span>${n}</span></label>`).join("")}
    </fieldset>`;
  }).join("");
  const dlg = openModal(`
    <form class="form review-form">
      <h2>${esc(t("review.title", { name: r.name }))}</h2>
      <p class="muted small">${esc(t("review.help"))}</p>
      ${rows}
      <label>${esc(t("review.text"))}<textarea name="body" maxlength="1000" rows="3">${esc(existing?.body || "")}</textarea></label>
      <div class="row-between">
        <button class="btn" type="submit">${esc(t("review.save"))}</button>
        ${existing ? `<button class="link danger" type="button" id="del">${esc(t("review.delete"))}</button>` : ""}
      </div>
    </form>`);
  const form = dlg.querySelector("form");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const values = { body: form.body.value.trim() };
    for (const c of RATING_CATEGORIES) {
      const checked = form.querySelector(`input[name="${c.key}"]:checked`);
      values[c.key] = checked && checked.value ? Number(checked.value) : null;
    }
    if (!values.overall) { toast(t("review.needOverall"), "error"); return; }
    try { await ctx.store.saveReview(r.id, values); dlg.close(); toast(t("me.saved")); ctx.refresh(); }
    catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });
  dlg.querySelector("#del")?.addEventListener("click", async () => {
    try { await ctx.store.deleteReview(r.id); dlg.close(); ctx.refresh(); }
    catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });
}
