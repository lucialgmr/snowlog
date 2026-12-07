import { t } from "../i18n.js";
import { esc, getResorts, countryName, dots } from "../util.js";
import { CONFIG } from "../config.js";

export async function render(el, _params, ctx) {
  const [{ byId }, summaries] = await Promise.all([getResorts(), ctx.store.ratingSummaries()]);
  const top = [...summaries.entries()]
    .filter(([id, s]) => byId.has(id) && (s.cnt.overall || s.n) >= CONFIG.minVotesToShowAverage)
    .sort((a, b) => b[1].avg.overall - a[1].avg.overall).slice(0, 6);

  el.innerHTML = `
    <section class="hero">
      <div class="wrap hero-grid">
        <div>
          <p class="kicker">${esc(t("home.kicker"))}</p>
          <h1>${esc(t("home.title"))}</h1>
          <p class="lead">${esc(t("home.lead"))}</p>
          <div class="ctas">
            <a class="btn" href="${ctx.user ? "#/me" : "#/login"}">${esc(t("home.cta"))}</a>
            <a class="btn btn-ghost" href="#/resorts">${esc(t("home.cta2"))}</a>
          </div>
        </div>
        <div class="hero-card" aria-hidden="true">
          <div class="hc-row"><span class="piste green"></span><span class="piste blue"></span><span class="piste red"></span><span class="piste black"></span></div>
          <div class="hc-big">27</div>
          <div class="hc-label">${esc(t("me.daysSeason"))}</div>
          <div class="hc-bars">${Array.from({ length: 26 }, (_, i) => `<i style="height:${[2,5,3,8,12,6,9,14,10,4,7,11,16,9,13,6,8,15,10,5,3,7,9,4,2,1][i] * 5}%"></i>`).join("")}</div>
          <div class="hc-foot"><span>Jul</span><span>Dec</span><span>Jun</span></div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap features">
        <article><span class="piste blue"></span><h3>${esc(t("home.f1.t"))}</h3><p>${esc(t("home.f1.d"))}</p></article>
        <article><span class="piste red"></span><h3>${esc(t("home.f2.t"))}</h3><p>${esc(t("home.f2.d"))}</p></article>
        <article><span class="piste black"></span><h3>${esc(t("home.f3.t"))}</h3><p>${esc(t("home.f3.d"))}</p></article>
      </div>
    </section>

    <section class="section section-alt">
      <div class="wrap">
        <h2>${esc(t("home.top"))}</h2>
        ${top.length ? `<ol class="resort-list">${top.map(([id, s]) => {
          const r = byId.get(id);
          return `<li><a href="#/resort/${encodeURIComponent(id)}"><strong>${esc(r.name)}</strong>
            <span class="muted">${esc(countryName(r.country))}</span>
            <span class="rating">${dots(s.avg.overall)} ${s.avg.overall.toFixed(1)}</span></a></li>`;
        }).join("")}</ol>` : `<p class="muted">${esc(t("home.topEmpty"))}</p>`}
      </div>
    </section>`;
}
