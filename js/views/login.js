import { t } from "../i18n.js";
import { esc, toast } from "../util.js";
import { CONFIG } from "../config.js";

let signup = false;

export async function render(el, _params, ctx) {
  if (ctx.user) { location.hash = "#/me"; return; }
  const demo = ctx.store.mode === "demo";
  el.innerHTML = `
    <section class="section">
      <div class="wrap narrow">
        <div class="card login">
          <h1 class="page-title">${esc(t("login.title"))}</h1>
          ${demo ? `<p class="notice">${esc(t("login.demoHelp"))}</p>
            <button class="btn btn-block" id="demo">${esc(t("login.demo"))}</button><hr>` : ""}
          <form id="auth" class="form">
            <label>${esc(t("login.email"))}<input type="email" name="email" required autocomplete="email"></label>
            <label>${esc(t("login.password"))}<input type="password" name="password" minlength="8" autocomplete="${signup ? "new-password" : "current-password"}"></label>
            ${signup ? `<label class="check"><input type="checkbox" name="age"> <span>${esc(t("login.age", { age: CONFIG.minAge }))} <a href="legal.html" target="_blank">↗</a></span></label>` : ""}
            <button class="btn btn-block" type="submit">${esc(signup ? t("login.signup") : t("login.signin"))}</button>
            ${signup ? "" : `<button class="link" type="button" id="magic">${esc(t("login.magic"))}</button>`}
          </form>
          <p><button class="link" id="toggle">${esc(signup ? t("login.toggleSignin") : t("login.toggleSignup"))}</button></p>
        </div>
      </div>
    </section>`;

  el.querySelector("#toggle").addEventListener("click", () => { signup = !signup; render(el, _params, ctx); });
  el.querySelector("#demo")?.addEventListener("click", async () => { await ctx.store.demoLogin(); location.hash = "#/me"; });

  const form = el.querySelector("#auth");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const email = form.email.value.trim(), password = form.password.value;
    if (!email || (!password && !demo)) { form.reportValidity(); return; }
    try {
      if (signup) {
        if (!form.age.checked) { toast(t("login.ageRequired"), "error"); return; }
        const res = await ctx.store.signUp(email, password);
        if (res.needsConfirmation) { toast(t("login.checkEmail")); signup = false; render(el, _params, ctx); return; }
      } else {
        await ctx.store.signIn(email, password);
      }
      location.hash = "#/me";
    } catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });
  el.querySelector("#magic")?.addEventListener("click", async () => {
    const email = form.email.value.trim();
    if (!email) { form.email.reportValidity(); return; }
    try { const res = await ctx.store.magicLink(email); if (res.sent) toast(t("login.magicSent")); else location.hash = "#/me"; }
    catch (err) { toast(t("common.error", { msg: err.message }), "error"); }
  });
}
