/* Pieces shared by several pages */
import { t } from "../i18n.js";
import { esc, fmtDate, seasonLabel, countryName } from "../util.js";

/** Four big numbers */
export function statCards(items) {
  return '<div class="stats">' + items.map(([n, label]) =>
    '<div class="stat"><strong>' + esc(n) + '</strong><span>' + esc(label) + "</span></div>").join("") + "</div>";
}

/**
 * Season heatmap (July → June), one square per day, one column per week.
 * days: [{day, resort_id}] ; resortsById: Map
 */
export function heatmap(days, seasonStart, resortsById) {
  const byDay = new Map();
  for (const d of days) {
    if (!byDay.has(d.day)) byDay.set(d.day, []);
    byDay.get(d.day).push(resortsById.get(d.resort_id)?.name || d.resort_id);
  }
  const start = new Date(Date.UTC(seasonStart, 6, 1));
  const end = new Date(Date.UTC(seasonStart + 1, 5, 30));
  // Align to Monday
  const first = new Date(start); first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  let cols = "", months = "", lastMonth = -1, week = 0;
  for (let w = new Date(first); w <= end; w.setUTCDate(w.getUTCDate() + 7), week++) {
    let cells = "";
    for (let i = 0; i < 7; i++) {
      const d = new Date(w); d.setUTCDate(d.getUTCDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const inSeason = d >= start && d <= end;
      const hit = byDay.get(iso);
      const title = hit ? fmtDate(iso) + " · " + hit.join(", ") : (inSeason ? fmtDate(iso) : "");
      cells += '<i class="' + (!inSeason ? "out" : hit ? "on" : "") + '" title="' + esc(title) + '"></i>';
      if (i === 0 && d.getUTCMonth() !== lastMonth && inSeason) {
        lastMonth = d.getUTCMonth();
        months += '<span style="grid-column:' + (week + 1) + '">' + esc(fmtDate(iso, { month: "short" })) + "</span>";
      }
    }
    cols += '<div class="hm-col">' + cells + "</div>";
  }
  return '<div class="heatmap-wrap"><div class="hm-months" style="grid-template-columns:repeat(' + week + ',14px)">' + months +
    '</div><div class="heatmap" aria-label="' + esc(t("me.calendar") + " " + seasonLabel(seasonStart)) + '">' + cols + "</div></div>";
}

/** Season <select> from a list of start years */
export function seasonSelect(years, selected) {
  return '<select class="season-select" aria-label="' + esc(t("me.season")) + '">' + years.map(y =>
    '<option value="' + y + '"' + (y === selected ? " selected" : "") + ">" + seasonLabel(y) + "</option>").join("") + "</select>";
}

/** Chips with resort names linking to their pages */
export function resortChips(ids, resortsById) {
  const items = ids.map(id => resortsById.get(id)).filter(Boolean)
    .sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
  return '<div class="chips">' + items.map(r =>
    '<a class="chip" href="#/resort/' + encodeURIComponent(r.id) + '">' + esc(r.name) +
    ' <small>' + esc(countryName(r.country)) + "</small></a>").join("") + "</div>";
}

/** Generic modal dialog. Returns the <dialog> element. */
export function openModal(innerHtml) {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = '<button type="button" class="modal-x" aria-label="' + esc(t("common.close")) + '">×</button>' + innerHtml;
  document.body.appendChild(dlg);
  dlg.querySelector(".modal-x").addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.showModal();
  return dlg;
}

/** Text input with a datalist of resorts; returns the chosen resort id or null */
export function resortInput(name, list, value) {
  const opts = list.map(r => '<option value="' + esc(r.name + " · " + countryName(r.country)) + '"></option>').join("");
  return '<input name="' + name + '" list="' + name + '-list" autocomplete="off" placeholder="' + esc(t("me.resortPlaceholder")) +
    '" value="' + esc(value || "") + '" required><datalist id="' + name + '-list">' + opts + "</datalist>";
}
export function resolveResort(text, list) {
  const full = String(text || "").trim().toLowerCase();
  const exact = list.find(r => (r.name + " · " + countryName(r.country)).toLowerCase() === full);
  if (exact) return exact.id;
  const name = full.split(" · ")[0].trim();
  return list.find(r => r.name.toLowerCase() === name)?.id || null;
}
