// A student's own page: their classes, what is paid, and other grades to enrol in.
{
  const $ = (q) => document.querySelector(q);
  const D = DETAILS;
  const colours = { 6: "#0B8372", 7: "#7A50DB", 8: "#2F57EF", 9: "#BF540B", 10: "#CF3F58", 11: "#A8348D" };
  const hint = (value, name) => value || (D.showMissing ? `[${name}]` : "");
  const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const make = (tag, text = "", cls = "") => { const el = document.createElement(tag); el.textContent = text; if (cls) el.className = cls; return el; };
  const wanted = Number(location.hash.match(/^#grade-(\d+)$/)?.[1]);
  let me, options, ahead = 0, timers = [];
  const qrBox = $("#card");

  // Counts down to the class. The link itself stays on the server until the class opens.
  const countdown = (grade) => {
    const l = me.lessons[grade], box = make("div", "", "count");
    if (!l) return box;
    const day = new Date(l.startsAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Colombo" });
    const title = make("p", "", "next"), clock = make("div", "", "clock"), button = make("div");
    const parts = ["days", "hours", "min", "sec"].map((name) => { const b = make("b", "0"), s = make("span"); s.append(b, name); clock.append(s); return b; });
    clock.setAttribute("role", "timer");
    box.append(title, clock, button);
    let state = "";
    const tick = () => {
      const t = Date.now() + ahead, left = Math.max(0, Math.ceil((l.startsAt - t) / 1000));
      [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].forEach((n, i) => (parts[i].textContent = n));
      const next = t >= l.endsAt ? "over" : t < l.opensAt ? "closed" : l.unpaid ? "unpaid" : l.link ? "open" : "missing";
      clock.hidden = left === 0;
      title.textContent = left === 0 ? "The class is on now" : `Next class: ${day}`;
      if (next === state) return;
      if (next === "over" || (state && next !== "closed" && !l.open)) return void load();
      state = next;
      if (next === "open") {
        const a = make("a", "Join the Zoom class", "go");
        a.href = `api/join?grade=${grade}&student=${me.student.id}`;
        a.target = "_blank";
        a.rel = "noopener";
        button.replaceChildren(a);
      } else if (next === "closed") {
        const lock = make("div", "", "locked"), blur = make("span", "Join the Zoom class", "blur");
        blur.setAttribute("aria-hidden", "true");
        lock.append(blur, make("span", `Opens ${Math.round((l.startsAt - l.opensAt) / 60000)} minutes before the class`));
        button.replaceChildren(lock);
      } else button.replaceChildren(make("p", next === "unpaid" ? "Pay this month's fee to open the Zoom link." : "Sir has not added the Zoom link yet. Ask on WhatsApp."));
    };
    tick();
    timers.push(setInterval(tick, 1000));
    return box;
  };

  // Sir's changes to single dates, so a longer countdown makes sense
  const dayText = (date) => new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const changed = (grade) => me.changes[grade].map((c) => make("p", c.day ? `The class on ${dayText(c.date)} is moved to ${dayText(c.day)}, ${classTime(c)}.` : `No class on ${dayText(c.date)}.`, "changed"));
  const files = (grade) => {
    const list = me.materials[grade], box = make("details", "", "files");
    if (!list.length) return [];
    box.open = list.length <= 5;
    box.append(make("summary", `Recordings and tutes (${list.length})`), ...list.map((m) => {
      const a = make("a", m.title);
      a.href = `api/material?id=${m.id}&student=${me.student.id}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.append(make("small", `${m.kind === "tute" ? "Tute" : "Recording"}${m.pdf ? ", PDF" : ""}`));
      return a;
    }));
    return [box];
  };

  const quizzes = (grade) => me.quizzes[grade].map((q) => {
    const box = make("div", "", "quiz"), words = make("div"), a = make("a", { open: "Open quiz", going: "Continue quiz", done: q.closed ? "See answers" : "", missed: "See answers" }[q.state] || "", q.state === "open" || q.state === "going" ? "go" : "");
    words.append(make("b", q.title), make("span", {
      soon: `Quiz opens ${QuizTools.when(q.opens)}`,
      open: `Quiz, ${q.minutes} minutes. Closes ${QuizTools.when(q.closes)}`,
      going: "You have started. The time is running.",
      done: `Your mark: ${q.score} out of ${q.total}`,
      missed: "This quiz has closed"
    }[q.state]));
    a.href = `quiz.html?id=${q.id}&student=${me.student.id}`;
    box.append(words);
    if (a.textContent) box.append(a);
    return box;
  });

  const homework = (grade) => me.homework[grade].map((h) => {
    const box = make("div", "", "quiz"), words = make("div"), todo = h.state === "none" && h.canSend, a = make("a", todo ? "Open homework" : "See homework", todo ? "go" : "");
    const due = QuizTools.when(h.due);
    words.append(make("b", h.title), make("span", h.state === "marked" ? `Homework. Your mark: ${h.mark} out of ${h.total}` : h.state === "sent" ? `Homework sent${h.late ? ", late" : ""}. Not marked yet` : !h.over ? `Homework, due ${due}` : h.canSend ? `Homework was due ${due}. You can still send it late.` : "Homework was not sent. The due time has passed."));
    a.href = `homework.html?id=${h.id}&student=${me.student.id}`;
    box.append(words, a);
    return box;
  });

  const send = async (path, grade) => {
    $("#say").textContent = "";
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grade, student: me.student.id }) });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.error);
      await load();
      if (path === "api/enrol") $("#say").textContent = `${me.student.name} is enrolled in Grade ${grade}.`;
    } catch (err) {
      $("#say").textContent = err instanceof TypeError || err instanceof SyntaxError ? "The connection dropped. Check your internet and try again." : err.message;
    }
  };

  const card = (grade, mine) => {
    const c = D.classes[grade];
    const li = make("li");
    li.style.setProperty("--c", colours[grade]);
    const h = make("h3");
    h.append(make("span", grade), `Grade ${grade}`);
    const online = [hint(c.day, "day"), hint(classTime(c), "time")];
    const hall = [hint(c.hallDay, "day"), hint(c.hallTime, "time"), hint(c.hall, "place")];
    const times = make("div");
    times.append(make("p", "English medium"));
    if (online.every(Boolean)) times.append(make("p", `Online: ${online.join(", ")}`));
    if (c.hall !== "none" && hall.every(Boolean)) times.append(make("p", `Physical: ${hall.join(", ")}`));
    const acts = make("div", "", "acts");
    li.append(h, times);
    if (mine) {
      li.append(...changed(grade), countdown(grade), ...homework(grade), ...quizzes(grade), ...files(grade));
      const month = options.months[0];
      const paid = me.payments.find((p) => p.kind === "fee" && p.grade === grade && p.month === month)?.status;
      if (paid) li.append(make("p", paid === "paid" ? `${monthName(month)} fee paid` : `${monthName(month)} slip is being checked`, paid === "paid" ? "ok" : ""));
      if (options.grades.some((g) => g.grade === grade) && (options.card || options.bank)) {
        const pay = make("a", paid ? "Pay another month" : `Pay ${monthName(month)} fee`, "go");
        pay.href = `pay.html?student=${me.student.id}#grade-${grade}`;
        acts.append(pay);
      }
      const leave = make("button", "Leave class", "quiet");
      leave.type = "button";
      leave.onclick = () => {
        if (leave.dataset.sure) return send("api/leave", grade);
        leave.dataset.sure = "1";
        leave.textContent = `Yes, leave Grade ${grade}`;
      };
      acts.append(leave);
    } else {
      const price = hint(c.price, "price");
      if (price) li.append(make("p", `LKR ${price} a month`));
      const join = make("button", `Enrol in Grade ${grade}`, "go");
      join.type = "button";
      join.onclick = () => { join.disabled = true; send("api/enrol", grade).finally(() => (join.disabled = false)); };
      if (!me.feeDue) acts.append(join);
      if (grade === wanted) li.classList.add("wanted");
    }
    li.append(acts);
    return li;
  };

  const load = async () => {
    const get = (path) => fetch(path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    [me, options] = await Promise.all([get("api/me"), get("api/options")]);
    if (!me || !options) { $("#say").textContent = "This page did not load. Check your internet and refresh, or ask us on WhatsApp."; return; }
    timers.forEach(clearInterval);
    timers = [];
    if (!me.student) {
      try { if (wanted) sessionStorage.setItem("grade", wanted); } catch { /* storage is off */ }
      return location.replace("account.html");
    }
    try { sessionStorage.removeItem("grade"); } catch { /* storage is off */ }
    ahead = me.now - Date.now();
    $("#hello").textContent = `Hello, ${me.student.name}`;
    $("#logout").hidden = $("#marks-link").hidden = $("#questions-link").hidden = $("#papers-link").hidden = false;
    $("#questions-link").href = `questions.html?student=${me.student.id}`;
    $("#marks-link").href = `marks.html?student=${me.student.id}`;
    $("#papers-link").href = `papers.html?student=${me.student.id}`;
    $("#report-link").href = `report.html?student=${me.student.id}`;
    $("#report-link").hidden = !me.reports.length;
    drawFamily();
    if (Number(qrBox.dataset.student) !== me.student.id) { qrBox.open = false; qrBox.lastElementChild.replaceChildren(); qrBox.dataset.student = me.student.id; }
    qrBox.hidden = false;

    $("#notices").replaceChildren(...me.notices.map((n) => {
      const p = make("p", "", "note news");
      p.append(make("b", n.grade ? `Grade ${n.grade} notice` : "Notice"), make("span", n.text));
      return p;
    }));
    $("#fee").hidden = !me.feeDue;
    if (me.feeDue) {
      const waiting = me.payments.some((p) => p.kind === "enrol");
      const pay = make("a", "Pay now", "go");
      pay.href = `pay.html?student=${me.student.id}#enrol`;
      $("#fee").replaceChildren(make("span", waiting ? "Sir is checking your enrolment fee slip. You can enrol after that." : `Pay the enrolment fee of LKR ${(me.feeDue / 100).toLocaleString("en-LK")} once, then pick your classes.`), ...(waiting ? [] : [pay]));
    }
    const all = Object.keys(D.classes).map(Number);
    const others = all.filter((g) => !me.grades.includes(g)).sort((a, b) => (b === wanted) - (a === wanted) || a - b);
    $("#mine").replaceChildren(...(me.grades.length ? me.grades.map((g) => card(g, true)) : [make("li", "You are not in a class yet. Pick your grade below.", "empty")]));
    $("#more").hidden = $("#more-text").hidden = !others.length;
    $("#open").replaceChildren(...others.map((g) => card(g, false)));
  };

  // The QR card, drawn when it is opened
  qrBox.addEventListener("toggle", async () => {
    const id = me.student.id, box = qrBox.lastElementChild;
    if (!qrBox.open || box.childElementCount) return;
    const c = await fetch(`api/card?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (id !== me.student.id) return; // a brother or sister was chosen meanwhile
    box.replaceChildren(...(c ? [QrTools.card(c, c.site), make("p", "Show this at the class. Do not share a photo of it. If the card is lost, ask sir for a new one.")] : [make("p", "The card did not load. Check your internet and refresh.")]));
  });

  // Brothers and sisters: one button for each, and a form to add one more
  const form = $("#add"), problem = form.querySelector(".problem");
  const tell = async (path, value) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    if (!res.ok) throw new Error((await res.json()).error);
  };
  const why = (err) => (err instanceof TypeError || err instanceof SyntaxError ? "The connection dropped. Check your internet and try again." : err.message);
  const drawFamily = () => {
    const buttons = me.students.length < 2 ? [] : me.students.map((s) => {
      const b = make("button", s.name, "who");
      b.type = "button";
      b.setAttribute("aria-pressed", s.id === me.student.id);
      b.onclick = async () => {
        $("#say").textContent = "";
        try { await tell("api/student/switch", { id: s.id }); await load(); $("#family [aria-pressed=true]")?.focus(); } catch (err) { $("#say").textContent = why(err); }
      };
      return b;
    });
    if (me.canAdd) {
      const more = make("button", "Add another student", "quiet");
      more.type = "button";
      more.onclick = () => { form.hidden = false; form.elements.name.focus(); };
      buttons.push(more);
    } else form.hidden = true;
    $("#family").replaceChildren(...buttons);
  };
  $("#add-close").onclick = () => { form.hidden = true; problem.textContent = ""; };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = form.querySelector(".go");
    button.disabled = true;
    problem.textContent = "";
    try {
      await tell("api/student/add", Object.fromEntries(new FormData(form)));
      form.reset();
      form.hidden = true;
      await load();
      $("#say").textContent = `${me.student.name} is added. Pick a class below.`;
    } catch (err) { problem.textContent = why(err); }
    button.disabled = false;
  });

  $("#logout").addEventListener("click", async () => {
    await fetch("api/logout", { method: "POST" }).catch(() => {});
    location.href = "index.html";
  });
  // Back on this page after a while: sir may have moved a class
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.student) load(); });
  load();
}
