// The language button, and using the site like an app on a phone.
{
  const root = document.documentElement;
  // The server remembers the language, in a cookie and with the account, and sends the page again in it
  const button = document.querySelector("#lang");
  button?.addEventListener("click", async () => {
    button.disabled = true;
    const res = await fetch("/api/language", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: root.lang === "si" ? "en" : "si" }) }).catch(() => null);
    button.disabled = false;
    if (res?.ok) location.reload();
    else alert(t("The connection dropped. Check your internet and try again."));
  });

  // sw.js shows a friendly page when there is no internet. It keeps nothing else.
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});

  // An app stays open in the background for days. Back on it, get the new version if there is one, but never over something being typed.
  let typed = false;
  addEventListener("input", () => { typed = true; }, true);
  document.addEventListener("visibilitychange", async () => {
    const mine = root.dataset.version;
    if (document.hidden || typed || !mine) return;
    const now = await fetch("/api/version").then((r) => r.json()).catch(() => null);
    if (now && now.version !== mine && !typed && !document.hidden && !document.querySelector("#bar:not([hidden])")) location.reload();
  });

  // "Add to phone", on the student's page
  const tip = document.querySelector("#phone-tip");
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let closed = false;
  try { closed = localStorage.getItem("phone-tip") === "closed"; } catch { /* storage is off */ }
  if (tip && !installed && !closed) {
    const [words, add, close] = [tip.querySelector("span"), tip.querySelector(".line"), tip.querySelector(".quiet")];
    const show = (text) => { words.textContent = text; tip.hidden = false; };
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    let ask = null;
    if (iphone) show(t("Add to phone: press the Share button of the browser, then Add to Home Screen."));
    else if (/Android/.test(navigator.userAgent) && !("onbeforeinstallprompt" in window)) show(t("Add to phone: open the menu of the browser, then press Add to Home screen."));
    addEventListener("beforeinstallprompt", (e) => {
      if (!matchMedia("(pointer: coarse)").matches) return; // a computer
      e.preventDefault();
      ask = e;
      add.hidden = false;
      show(t("Open your classes with one touch, like an app."));
    });
    add.onclick = async () => { const now = ask; ask = null; add.hidden = true; tip.hidden = true; await now?.prompt(); };
    close.onclick = () => { tip.hidden = true; try { localStorage.setItem("phone-tip", "closed"); } catch { /* storage is off */ } };
    addEventListener("appinstalled", () => { tip.hidden = true; });
  }
}
