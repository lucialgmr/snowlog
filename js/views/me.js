import { t, getLang } from "../i18n.js";
import { esc, getResorts, countryName, computeStats, currentSeasonStart, seasonStartYear, seasonLabel, fmtDate, todayIso, toast, download } from "../util.js";
import { SCALE } from "../ratings.js";
import { statCards, heatmap, seasonSelect, resortChips, resortInput, resolveResort } from "./components.js";

let selectedSeason = null;

export async function render(el, _params, ctx) {
  if (!ctx.user) { location.hash = "#/login"; return; }
  const [{ list, byId }, profile, days, visited] = await Promise.all([
    getResorts(), ctx.store.getMyProfile(), ctx.store.listDays(ctx.user.id), ctx.store.listVisited(ctx.user.id)
  ]);
  const stats = computeStats(days, visited, byId);
  const nowSeason = currentSeasonStart();
  const years = [...new Set([nowSeason, ...Object.keys(stats.bySeason).map(Number)])].sort((a, b) => b - a);
  if (selectedSeason == null || !years.includes(selectedSeason)) selectedSeason = nowSeason;
  const seasonDays = days.filter(d => seasonStartYear(d.day) === selectedSeason);
  const lang = getLang();
  const p = profile || {};

  el.innerHTML = `
    <section class="section">
      <div class="wrap">
        <div class="row-between">
          <h1 class="page-title">${esc(t("me.title"))}</h1>
          ${seasonSelect(years, selectedSeason)}
        </div>
        ${p.is_public ? `<p class="muted small">${esc(t("me.publicLink"))}: <a href="#/u/${encodeURIComponent(p.username)}">@${esc(p.username)}</a></p>` : ""}
        ${statCards([
          [stats.bySeason[selectedSeason] || 0, t("me.daysSeason") + " " + seasonLabel(selectedSeason)],
          [stats.daysTotal, t("me.daysTotal")],
          [stats.resorts, t("me.resorts")],
          [stats.countries, t("me.countries")]
        ])}

        <h2>${esc(t("me.calendar"))}</h2>
        ${heatmap(seasonDays, selectedSeason, byId)}

        <div class="two-col">
          <div class="card">
            <h3>${esc(t("me.addDay"))}</h3>
            <form id="addDay" class="form">
              <label>${esc(t("me.date"))}<input type="date" name="day" value="${todayIso()}" max="${todayIso()}" required></label>
              <label>${esc(t("me.resort"))}${resortInput("resort", list, "")}</label>
              <div class="row">
                <label>${esc(t("me.sport"))}<select name="sport">${["ski", "snowboard", "touring", "nordic"].map(s => `<option value="${s}" ${s === (p.sport === "snowboard" ? "snowboard" : "ski") ? "selected" : ""}>${esc(t("sport." + s))}</option>`).join("")}</select></label>
                <label>${esc(t("me.snow"))}<select name="snow"><option value="">—</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n} · ${esc(SCALE[lang][n])}</option>`).join("")}</select></label>
              </div>
              <label>${esc(t("me.notes"))}<textarea name="notes" rows="2" maxlength="500"></textarea></label>
              <button class="btn">${esc(t("me.save"))}</button>
            </form>
          </div>
          <div class="card">
            <h3>${esc(t("me.days"))} · ${seasonLabel(selectedSeason)}</h3>
            ${seasonDays.length ? `<ul class="day-list">${seasonDays.map(d => {
              const r = byId.get(d.resort_id);
              return `<li><span class="date">${esc(fmtDate(d.day, { day: "numeric", month: "short" }))}</span>
                <span><a href="#/resort/${encodeURIComponent(d.resort_id)}">${esc(r ? r.name : d.resort_id)}</a>
                <small class="muted">${esc(t("sport." + d.sport))}${d.snow ? " · ❄ " + d.snow + "/5" : ""}${d.notes ? " · " + esc(d.notes) : ""}</small></span>
                <button class="link small danger" data-del="${d.id}">${esc(t("me.delete"))}</button></li>`;
            }).join("")}</ul>` : `<p class="muted">${esc(t("me.noDays"))}</p>`}
          </div>
        </div>

        <h2>${esc(t("me.visited"))} <small class="muted">${stats.resorts}</small></h2>
        <p><a href="#/resorts">${esc(t("map.seeMap"))} →</a></p>
        ${stats.resortIds.length ? resortChips(stats.resortIds, byId) : `<p class="muted">${esc(t("me.noVisited"))}</p>`}

        <h2>${esc(t("me.profile"))}</h2>
        <form id="profile" class="form card">
          <div class="row">
            <label>${esc(t("profile.username"))}<input name="username" value="${esc(p.username || "")}" pattern="[A-Za-z0-9_]{3,24}" required><small class="muted">${esc(t("profile.usernameHelp"))}</small></label>
            <label>${esc(t("profile.displayName"))}<input name="display_name" maxlength="60" value="${esc(p.display_name || "")}"></label>
          </div>
          <div class="row">
            <label>${esc(t("profile.country"))}<select name="country"><option value=""></option>${countryOptions(list, p.country)}</select></label>
            <label>${esc(t("profile.sport"))}<select name="sport">${["ski", "snowboard", "both"].map(s => `<option value="${s}" ${s === p.sport ? "selected" : ""}>${esc(t("sport." + s))}</option>`).join("")}</select></label>
            <label>${esc(t("profile.level"))}<select name="level"><option value=""></option>${["beginner", "intermediate", "advanced", "expert"].map(s => `<option value="${s}" ${s === p.level ? "selected" : ""}>${esc(t("level." + s))}</option>`).join("")}</select></label>
          </div>
          <label>${esc(t("profile.bio"))}<textarea name="bio" maxlength="280" rows="2">${esc(p.bio || "")}</textarea></label>
          <fieldset class="privacy">
            <label class="switch"><input type="checkbox" name="is_public" ${p.is_public ? "checked" : ""}> <strong>${esc(t("profile.public"))}</strong></label>
            <p class="muted small">${esc(t("profile.publicHelp"))}</p>
            <label class="switch sub"><input type="checkbox" name="show_stats" ${p.show_stats ? "checked" : ""}> ${esc(t("profile.showStats"))}</label>
            <label class="switch sub"><input type="checkbox" name="show_days" ${p.show_days ? "checked" : ""}> ${esc(t("profile.showDays"))}</label>
            <label class="switch sub"><input type="checkbox" name="show_resorts" ${p.show_resorts ? "checked" : ""}> ${esc(t("profile.showResorts"))}</label>
          </fieldset>
          <div class="row-between">
            <button class="btn">${esc(t("profile.save"))}</button>
            <button class="link" type="button" id="export">${esc(t("me.export"))}</button>
          </div>
        </form>
      </div>
    </section>`;

  const subs = el.querySelectorAll(".switch.sub input");
  const pub = el.querySelector('input[name="is_public"]');
  const syncSubs = () => subs.forEach(i => { i.disabled = !pub.checked; });
  pub.addEventListener("change", syncSubs); syncSubs();

  el.querySelector(".season-select").addEventListener("change", e => { selectedSeason = Number(e.target.value); ctx.refresh(); });

  el.querySelector("#addDay").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    const resortId = resolveResort(f.resort.value, list);
    if (!resortId) { toast(t("me.unknownResort"), "error"); return; }
    try {
      await ctx.store.addDay({ day: f.day.value, resort_id: resortId, sport: f.sport.value, snow: f.snow.value ? Number(f.snow.value) : null, notes: f.notes.value.trim() });
      selectedSeason = seasonStartYear(f.day.value);
      toast(t("me.saved")); ctx.refresh();
    } catch (err) { toast(err.message === "duplicate" ? t("me.duplicate") : t("common.error", { msg: err.message }), "error"); }
  });

  el.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
    try { await ctx.store.deleteDay(Number(b.dataset.del)); ctx.refresh(); } catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  }));

  el.querySelector("#profile").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    const patch = {
      username: f.username.value.trim(), display_name: f.display_name.value.trim(), country: f.country.value,
      sport: f.sport.value, level: f.level.value || null, bio: f.bio.value.trim(),
      is_public: f.is_public.checked, show_stats: f.show_stats.checked, show_days: f.show_days.checked, show_resorts: f.show_resorts.checked
    };
    try { await ctx.store.saveMyProfile(patch); toast(t("me.saved")); ctx.refresh(); }
    catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });

  el.querySelector("#export").addEventListener("click", async () => {
    const data = await ctx.store.exportMyData();
    download("my-snow-data.json", JSON.stringify(data, null, 2));
  });
}

function countryOptions(list, selected) {
  // Countries that have resorts, plus the current value. TODO: full ISO country list if needed.
  const codes = [...new Set(["ES", ...list.map(r => r.country), ...(selected ? [selected] : [])])];
  return codes.map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]))
    .map(([c, n]) => `<option value="${c}" ${c === selected ? "selected" : ""}>${esc(n)}</option>`).join("");
}
