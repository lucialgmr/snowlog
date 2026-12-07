import { t } from "../i18n.js";
import { esc, getResorts, countryName, computeStats, currentSeasonStart, seasonStartYear, seasonLabel } from "../util.js";
import { CONFIG } from "../config.js";
import { statCards, heatmap } from "./components.js";
import { createMap, drawSnowMap, visitIndex, mapSummary, legendHtml, fitTo, pip, daysText, placeText } from "./snowmap.js";

/** Public profile: shows only what the owner allowed (the database enforces it too) */
export async function render(el, params, ctx) {
  const [{ byId }, profile] = await Promise.all([getResorts(), ctx.store.getProfileByUsername(params.username)]);
  if (!profile) {
    el.innerHTML = `<section class="section"><div class="wrap"><p class="muted">${esc(t("profile.private"))}</p></div></section>`;
    return;
  }
  const own = ctx.user && ctx.user.id === profile.id;
  const canDays = own || (profile.is_public && profile.show_days);
  const canResorts = own || (profile.is_public && profile.show_resorts);
  const canStats = own || (profile.is_public && profile.show_stats);
  const canCompare = canResorts && ctx.user && !own;

  const [days, visitRows, wishIds, agg, myRows] = await Promise.all([
    canDays ? ctx.store.listDays(profile.id) : [],
    canResorts ? ctx.store.listResortVisits(profile.id) : [],
    canResorts ? ctx.store.listWishlist(profile.id) : [],
    canStats && !canDays ? ctx.store.getStats(profile.id) : null,
    canCompare ? ctx.store.listResortVisits(ctx.user.id) : []
  ]);
  const visits = visitIndex(visitRows);
  const wish = new Set(wishIds);
  const mine = visitIndex(myRows);
  const visitedIds = [...visits.keys()];
  const season = currentSeasonStart();

  let statsHtml = "";
  if (canDays) {
    const s = computeStats(days, visitedIds, byId);
    statsHtml = statCards([[s.bySeason[season] || 0, t("me.daysSeason")], [s.daysTotal, t("me.daysTotal")], [s.resorts, t("me.resorts")], [s.countries, t("me.countries")]]);
  } else if (agg) {
    const ids = agg.resortIds || visitedIds;
    const countries = ids.length ? new Set(ids.map(id => byId.get(id)?.country).filter(Boolean)).size : "–";
    statsHtml = statCards([[agg.bySeason[season] || 0, t("me.daysSeason")], [agg.daysTotal, t("me.daysTotal")], [agg.resortCount, t("me.resorts")], [countries, t("me.countries")]]);
  } else if (canResorts) {
    const s = mapSummary(visits, wish, byId);
    statsHtml = statCards([[s.resorts, t("map.resorts")], [s.days, t("map.days")], [s.countries, t("me.countries")], [s.wish, t("map.wishCount")]]);
  }

  // Snow map section
  let mapHtml = "";
  if (canResorts && (visits.size || wish.size)) {
    const s = mapSummary(visits, wish, byId);
    const common = canCompare ? visitedIds.filter(id => mine.has(id)).length : 0;
    const top = [...visits].map(([id, v]) => [byId.get(id), v]).filter(([r]) => r).sort((a, b) => b[1].total - a[1].total).slice(0, 12);
    mapHtml = `
      <div class="row-between"><h2>${esc(t("map.theirMap"))}</h2>
        ${canCompare && mine.size ? `<label class="check"><input type="checkbox" id="compare"> ${esc(t("map.compare"))}</label>` : ""}
      </div>
      ${canCompare ? `<p class="muted">${esc(t(common === 1 ? "map.inCommon1" : "map.inCommon", { n: common }))}${mine.size ? " · " + esc(t("map.theyHaveNew", { n: visitedIds.filter(id => !mine.has(id)).length })) : ""}</p>` : ""}
      ${s.top ? `<p class="home-mtn">${esc(t("map.theirMountain"))} <a href="#/resort/${encodeURIComponent(s.top.resort.id)}">${esc(s.top.resort.name)}</a> · ${esc(daysText(s.top.total))}</p>` : ""}
      <div class="map-box static"><div id="pmap" class="map map-big"></div>${legendHtml({ compare: canCompare })}</div>
      <ul class="top-list">${top.map(([r, v]) => `<li>${pip(v.total)} <a href="#/resort/${encodeURIComponent(r.id)}">${esc(r.name)}</a>${mine.has(r.id) ? ` <span class="badge">${esc(t("map.bothSkied"))}</span>` : ""}</li>`).join("")}</ul>`;
  }

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <div class="profile-head">
          <div class="avatar">${esc((profile.display_name || profile.username).slice(0, 1).toUpperCase())}</div>
          <div>
            <h1 class="page-title">${esc(profile.display_name || profile.username)}</h1>
            <p class="muted">@${esc(profile.username)}${profile.country ? " · " + esc(countryName(profile.country)) : ""}${profile.sport ? " · " + esc(t("sport." + profile.sport)) : ""}${profile.level ? " · " + esc(t("level." + profile.level)) : ""}</p>
            ${profile.bio ? `<p>${esc(profile.bio)}</p>` : ""}
          </div>
        </div>
        ${statsHtml}
        ${mapHtml}
        ${canDays ? `<h2>${esc(t("me.calendar"))} · ${seasonLabel(season)}</h2>${heatmap(days.filter(d => seasonStartYear(d.day) === season), season, byId)}` : ""}
        <p class="muted small">${esc(t("profile.member", { app: CONFIG.appName }))}</p>
      </div>
    </section>`;

  const box = el.querySelector("#pmap");
  if (!box) return;
  const map = createMap(box);
  if (!map) return;
  const layer = L.layerGroup().addTo(map);
  const popup = L.popup({ minWidth: 210, maxWidth: 270, className: "snow-pop" });
  const onClick = r => {
    const v = visits.get(r.id), m = mine.get(r.id);
    popup.setLatLng([r.lat, r.lng]).setContent(`<div class="pop">
      <strong>${esc(r.name)}</strong>${placeText(r) ? `<small class="muted">${esc(placeText(r))}</small>` : ""}
      ${v ? `<div class="pop-row">${pip(v.total)} <span>${esc(daysText(v.total))}</span></div>` : wish.has(r.id) ? `<div class="pop-row"><span class="pin pin-sm pin-wish">★</span> ${esc(t("map.wantGo"))}</div>` : ""}
      ${m ? `<small>${esc(t("map.youSkied", { days: daysText(m.total) }))}</small>` : ""}
      <a href="#/resort/${encodeURIComponent(r.id)}">${esc(t("map.open"))} →</a></div>`).openOn(map);
  };
  const draw = compare => drawSnowMap(layer, { byId, visits, wish, background: null, compare: compare ? mine : null, onClick });
  draw(false);
  fitTo(map, visits.size ? visits.keys() : wish, byId);
  el.querySelector("#compare")?.addEventListener("change", e => {
    draw(e.target.checked);
    if (e.target.checked) fitTo(map, [...visits.keys(), ...mine.keys()], byId);
  });
}
