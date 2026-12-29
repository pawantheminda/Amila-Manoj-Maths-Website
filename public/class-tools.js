// The parts of a class that the student's first page and the Classes page share: the countdown, the Zoom button, the fee and the notices.
const ClassTools = (() => {
  const { make } = Shell;
  // Sri Lanka time, whatever the phone is set to
  const local = (ms) => new Date(ms + 330 * 60_000);
  const dayText = (date) => dateText(date, { weekday: "long", day: "numeric", month: "long" });
  const clock = (ms) => { const d = local(ms); return timeText(d.getUTCHours() * 60 + d.getUTCMinutes()); };
  const monthName = (m) => dateText(`${m}-01`, { month: "long" });
  const goTo = (text, href) => { const a = make("a", text, "go"); a.href = href; return a; };

  // Follows one class: tick runs each second, draw when it opens or closes. The link itself stays on the server until then.
  let timers = [];
  const stop = () => { timers.forEach(clearInterval); timers = []; };
  const watch = (l, ahead, reload, draw, tick) => {
    let state = "";
    const look = () => {
      const now = Date.now() + ahead, next = now >= l.endsAt ? "over" : now < l.opensAt ? "closed" : l.unpaid ? "unpaid" : l.link ? "open" : "missing";
      tick(Math.max(0, Math.ceil((l.startsAt - now) / 1000)));
      if (next === state) return;
      if (next === "over" || (state && next !== "closed" && !l.open)) return void reload();
      state = next;
      draw(next);
    };
    look();
    timers.push(setInterval(look, 1000));
  };
  // The day, the time, the countdown and the Zoom button of the next class of a grade
  const nextLesson = (me, grade, reload) => {
    const l = me.lessons[grade];
    if (!l) return [make("p", t("Class time will be added soon"), "day")];
    const count = make("div", "", "clock"), now = make("p", t("The class is on now"), "day"), zoom = make("div", "", "zoom");
    const parts = [t("days"), t("hours"), t("min"), t("sec")].map((name) => { const b = make("b", "0"), s = make("span"); s.append(b, name); count.append(s); return b; });
    count.setAttribute("role", "timer");
    watch(l, me.now - me.got, reload, (state) => {
      if (state === "open") {
        const a = goTo(t("Join the Zoom class"), `api/join?grade=${grade}&student=${me.student.id}`);
        a.target = "_blank";
        a.rel = "noopener";
        zoom.replaceChildren(a);
      } else if (state === "closed") {
        const blur = make("span", t("Join the Zoom class"), "blur");
        blur.setAttribute("aria-hidden", "true");
        zoom.replaceChildren(blur, make("p", t("Opens {n} minutes before the class", { n: Math.round((l.startsAt - l.opensAt) / 60000) })));
      } else zoom.replaceChildren(make("p", state === "unpaid" ? t("Pay this month's fee to open the Zoom link.") : t("Sir has not added the Zoom link yet. Ask on WhatsApp.")));
    }, (left) => {
      [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].forEach((n, i) => (parts[i].textContent = n));
      count.hidden = left === 0;
      now.hidden = left > 0;
    });
    return [make("p", dayText(local(l.startsAt)), "day"), make("p", t("{from} to {to}", { from: clock(l.startsAt), to: clock(l.endsAt) }), "time"), now, count, zoom];
  };

  // This month's fee: paid, review, none, or empty while the grade has no fee
  const feeOf = (me, options, grade) => me.payments.find((p) => p.kind === "fee" && p.grade === grade && p.month === options.months[0])?.status || (options.grades.some((g) => g.grade === grade) ? "none" : "");
  const canPay = (options, grade) => (options.card || options.bank) && options.grades.some((g) => g.grade === grade);
  const payLink = (text, me, grade) => goTo(text, `pay.html?student=${me.student.id}#grade-${grade}`);
  const feeTag = (status, before = "") => make("span", before + { paid: t("Paid"), review: t("Waiting"), none: t("Not paid") }[status], `tag ${{ paid: "done", review: "late", none: "bad" }[status]}`);
  const notice = (n) => { const p = make("p", "", "note news"); p.append(make("b", t("Notice")), make("span", n.text)); return p; };

  // Who is logged in and what can be paid. Null when it did not load.
  const load = async () => {
    const [me, options] = await Promise.all([Student.load(), fetch("api/options").then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    if (me) me.got = Date.now();
    return me && options ? { me, options } : null;
  };
  return { dayText, monthName, goTo, stop, nextLesson, feeOf, canPay, payLink, feeTag, notice, load };
})();
