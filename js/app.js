/*
 * App shell: header, footer, language switch and the #/ router.
 * Routes:
 *   #/                 home
 *   #/resorts          snow map (my resorts, days, wishlist) + all resorts
 *   #/resort/:id       resort page (ratings, reviews)
 *   #/closet           my closet + mannequin
 *   #/me               my season (login required)
 *   #/u/:username      public profile
 *   #/login            log in / sign up
 */
import { CONFIG } from "./config.js";
import { t, getLang, setLang } from "./i18n.js";
import { esc, toast } from "./util.js";
import { store } from "./store/index.js";

const routes = [
  [/^#?\/?$/, () => import("./views/home.js")],
  [/^#\/resorts$/, () => import("./views/resorts.js")],
  [/^#\/resort\/(?<id>[^/]+)$/, () => import("./views/resort.js")],
  [/^#\/closet$/, () => import("./views/closet.js")],
  [/^#\/me$/, () => import("./views/me.js")],
  [/^#\/u\/(?<username>[^/]+)$/, () => import("./views/profile.js")],
  [/^#\/login$/, () => import("./views/login.js")]
];

const ctx = { store, user: null, refresh: () => route(true) };
const main = document.getElementById("main");

function header() {
  const h = location.hash || "#/";
  const link = (href, key) => `<a href="${href}" class="${h.startsWith(href) ? "active" : ""}">${esc(t(key))}</a>`;
  document.getElementById("header").innerHTML = `
    <div class="wrap header-inner">
      <a class="logo" href="#/"><span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${esc(CONFIG.appName)}</a>
      <nav class="nav">
        ${link("#/resorts", "nav.resorts")}
        ${link("#/closet", "nav.closet")}
        ${ctx.user ? link("#/me", "nav.me") : ""}
      </nav>
      <div class="header-right">
        <div class="lang" role="group" aria-label="Language">
          <button data-lang="en" aria-pressed="${getLang() === "en"}">EN</button><button data-lang="es" aria-pressed="${getLang() === "es"}">ES</button>
        </div>
        ${ctx.user ? `<button class="btn btn-small btn-ghost-light" id="logout">${esc(t("nav.logout"))}</button>`
                   : `<a class="btn btn-small" href="#/login">${esc(t("nav.login"))}</a>`}
      </div>
    </div>
    ${store.mode === "demo" ? `<div class="demo-banner">${esc(t("demo.banner"))}</div>` : ""}`;
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => { setLang(b.dataset.lang); route(true); }));
  document.getElementById("logout")?.addEventListener("click", async () => { await store.signOut(); location.hash = "#/"; });
}

function footer() {
  document.getElementById("footer").innerHTML = `
    <div class="wrap footer-inner">
      <span>${esc(CONFIG.appName)} · <a href="mailto:${esc(CONFIG.contactEmail)}">${esc(CONFIG.contactEmail)}</a></span>
      <span><a href="legal.html">${esc(t("common.legal"))}</a> · ${esc(t("resorts.attribution"))}</span>
    </div>`;
}

async function route(keepScroll = false) {
  const y = window.scrollY;
  const hash = location.hash || "#/";
  header(); footer();
  for (const [re, load] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    main.innerHTML = `<p class="wrap loading">${esc(t("common.loading"))}</p>`;
    try {
      const view = await load();
      await view.render(main, m.groups || {}, ctx);
    } catch (e) {
      console.error(e);
      main.innerHTML = `<section class="section"><div class="wrap"><p>${esc(t("common.error", { msg: e.message }))}</p></div></section>`;
    }
    window.scrollTo(0, keepScroll === true ? y : 0);
    return;
  }
  location.hash = "#/";
}

async function start() {
  setLang(getLang());
  try { await store.init(); } catch (e) { toast(t("common.error", { msg: e.message }), "error"); }
  ctx.user = await store.currentUser();
  store.onAuthChange(u => { ctx.user = u; route(); });
  window.addEventListener("hashchange", () => route());
  route();
}

start();

// Installable app (PWA): register the service worker when served over https or localhost
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
