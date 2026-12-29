// A student's first page: the next class, what there is to do, their classes, their marks, and other grades to add.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, face, colour, box, ask, more } = Shell;
  const D = DETAILS;
  const monthName = (m) => dateText(`${m}-01`, { month: "long" });
  const wanted = Number(location.hash.match(/^#grade-(\d+)$/)?.[1]);
  let me, options, ahead = 0, timers = [], shown = false;

  // Sri Lanka time, whatever the phone is set to
  const local = (ms) => new Date(ms + 330 * 60_000);
  const dayText = (date) => dateText(date, { weekday: "long", day: "numeric", month: "long" });
  const clock = (ms) => { const d = local(ms); return timeText(d.getUTCHours() * 60 + d.getUTCMinutes()); };
  const goTo = (text, href) => { const a = make("a", text, "go"); a.href = href; return a; };

  // Follows one class: tick runs each second, draw when it opens or closes. The link itself stays on the server until then.
  const watch = (l, draw, tick) => {
    let state = "";
    const look = () => {
      const now = Date.now() + ahead, next = now >= l.endsAt ? "over" : now < l.opensAt ? "closed" : l.unpaid ? "unpaid" : l.link ? "open" : "missing";
      tick?.(Math.max(0, Math.ceil((l.startsAt - now) / 1000)));
      if (next === state) return;
      if (next === "over" || (state && next !== "closed" && !l.open)) return void load();
      state = next;
      draw(next);
    };
    look();
    timers.push(setInterval(look, 1000));
  };
  const zoom = (grade) => { const a = goTo(t("Join the Zoom class"), `api/join?grade=${grade}&student=${me.student.id}`); a.target = "_blank"; a.rel = "noopener"; return a; };
  const why = (state) => make("p", state === "unpaid" ? t("Pay this month's fee to open the Zoom link.") : t("Sir has not added the Zoom link yet. Ask on WhatsApp."));

  // The large block
  const drawNext = () => {
    const place = $("#next"), [first] = me.grades.filter((g) => me.lessons[g]).sort((a, b) => me.lessons[a].startsAt - me.lessons[b].startsAt), grade = first ?? me.grades[0], words = make("div", "", "next-words");
    place.style.setProperty("--c", colour(grade));
    place.replaceChildren(words, face(grade));
    const title = (text) => words.append(make("p", t("Next class"), "over"), make("h2", text));
    if (!me.grades.length) {
      words.append(make("h2", t("Pick your first class")), make("p", t("You are not in a class yet. Pick your grade below.")), goTo(t("See the classes"), "#add-class"));
      return;
    }
    title(t("Grade {n}", { n: grade }));
    if (!first) { words.append(make("p", t("Class time will be added soon"), "day")); return; }
    const l = me.lessons[grade], count = make("div", "", "clock"), now = make("p", t("The class is on now"), "day"), zoomBox = make("div", "", "zoom");
    const parts = [t("days"), t("hours"), t("min"), t("sec")].map((name) => { const b = make("b", "0"), s = make("span"); s.append(b, name); count.append(s); return b; });
    count.setAttribute("role", "timer");
    words.append(make("p", dayText(local(l.startsAt)), "day"), make("p", t("{from} to {to}", { from: clock(l.startsAt), to: clock(l.endsAt) }), "time"), now, count, zoomBox);
    watch(l, (state) => {
      if (state === "open") zoomBox.replaceChildren(zoom(grade));
      else if (state === "closed") {
        const blur = make("span", t("Join the Zoom class"), "blur");
        blur.setAttribute("aria-hidden", "true");
        zoomBox.replaceChildren(blur, make("p", t("Opens {n} minutes before the class", { n: Math.round((l.startsAt - l.opensAt) / 60000) })));
      } else zoomBox.replaceChildren(why(state));
    }, (left) => {
      [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].forEach((n, i) => (parts[i].textContent = n));
      count.hidden = left === 0;
      now.hidden = left > 0;
    });
  };

  const feeOf = (grade) => me.payments.find((p) => p.kind === "fee" && p.grade === grade && p.month === options.months[0])?.status || (options.grades.some((g) => g.grade === grade) ? "none" : "");
  const canPay = (grade) => (options.card || options.bank) && options.grades.some((g) => g.grade === grade);
  const payLink = (text, grade) => goTo(text, `pay.html?student=${me.student.id}#grade-${grade}`);
  const drawTodo = () => {
    const id = me.student.id, month = monthName(options.months[0]), rows = [];
    const add = (grade, title, text, link) => { const li = Student.row(title, text, null, link); li.style.setProperty("--c", colour(grade)); rows.push(li); };
    for (const g of me.grades) {
      const name = t("Grade {n}", { n: g });
      for (const q of me.quizzes[g].filter(Student.todo.quiz)) add(g, q.title, `${name}. ${q.state === "going" ? t("You have started. The time is running.") : t("Quiz, {n} minutes. Closes {when}", { n: q.minutes, when: QuizTools.when(q.closes) })}`, goTo(q.state === "going" ? t("Continue quiz") : t("Open quiz"), `quiz.html?id=${q.id}&student=${id}`));
      for (const h of me.homework[g].filter(Student.todo.homework)) add(g, h.title, `${name}. ${h.over ? t("Homework was due {when}. You can still send it late.", { when: QuizTools.when(h.due) }) : t("Homework, due {when}", { when: QuizTools.when(h.due) })}`, goTo(t("Open homework"), `homework.html?id=${h.id}&student=${id}`));
      if (feeOf(g) === "none" && canPay(g)) add(g, t("Pay {month} fee", { month }), `${name}. ${t("LKR {amount}", { amount: (options.grades.find((x) => x.grade === g).cents / 100).toLocaleString("en-LK") })}`, payLink(t("Pay now"), g));
    }
    if (rows.length) $("#todo").replaceChildren(...rows);
    else { const li = make("li", "", "well-done"); li.append(face(me.grades[0]), make("p", t("Well done! There is nothing to do now."))); $("#todo").replaceChildren(li); }
  };

  const say = (text) => { $("#say").textContent = text; };
  const dropped = t("The connection dropped. Check your internet and try again.");
  const send = async (path, grade) => {
    say("");
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grade, student: me.student.id }) });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.error);
      await load();
      say(path === "api/enrol" ? t("{name} is enrolled in Grade {n}.", { name: me.student.name, n: grade }) : t("{name} left Grade {n}.", { name: me.student.name, n: grade }));
    } catch (err) { say(err instanceof TypeError || err instanceof SyntaxError ? dropped : err.message); }
    $("#say").scrollIntoView({ block: "center" });
  };

  // Day, time and place, or a friendly line while sir has not written them
  const times = (grade) => {
    const c = D.classes[grade], online = [t(c.day), classTime(c)], hall = [t(c.hallDay), c.hallTime, c.hall];
    const lines = [...(online.every(Boolean) ? [t("Online: {when}", { when: online.join(", ") })] : []), ...(c.hall !== "none" && hall.every(Boolean) ? [t("Physical: {where}", { where: hall.join(", ") })] : [])];
    return (lines.length ? lines : [t("Class time will be added soon")]).map((line) => make("p", line));
  };
  const changed = (grade) => me.changes[grade].map((c) => make("p", c.day ? t("The class on {date} is moved to {day}, {time}.", { date: dayText(c.date), day: dayText(c.day), time: classTime(c) }) : t("No class on {date}.", { date: dayText(c.date) }), "changed"));
  const files = (grade) => {
    const list = me.materials[grade], part = make("details", "", "files");
    if (!list.length) return make("p", t("No recordings or tutes yet."));
    part.append(make("summary", t("Recordings and tutes ({n})", { n: list.length })), ...list.map((m) => {
      const a = make("a", m.title);
      a.href = `api/material?id=${m.id}&student=${me.student.id}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.append(make("small", `${m.kind === "tute" ? t("Tute") : t("Recording")}${m.pdf ? ", PDF" : ""}`));
      return a;
    }));
    return part;
  };
  const notice = (n) => { const p = make("p", "", "note news"); p.append(make("b", t("Notice")), make("span", n.text)); return p; };
  const classCard = (grade) => {
    const card = make("article", "", "card mini"), banner = make("div", "", "banner"), big = make("p", t("Grade"), "grade"), info = make("div", "", "info"), l = me.lessons[grade], fee = feeOf(grade), month = monthName(options.months[0]);
    card.style.setProperty("--c", colour(grade));
    big.append(" ", make("b", grade));
    banner.append(big, face(grade));
    const leave = button(t("Leave class"), async () => { if (await ask(t("Leave Grade {n}?", { n: grade }), t("Yes, leave Grade {n}", { n: grade }), t("Your marks and payments stay. You can join again later."))) send("api/leave", grade); });
    card.append(banner, more(t("More for Grade {n}", { n: grade }), [leave]), info);
    info.append(...times(grade), ...changed(grade));
    if (l) {
      const line = make("p", t("Next class: {day}", { day: `${dayText(local(l.startsAt))}, ${clock(l.startsAt)}` }), "when"), join = make("div", "", "zoom");
      info.append(line, join);
      watch(l, (state) => { line.hidden = state !== "closed"; join.replaceChildren(...(state === "closed" ? [] : [make("p", t("The class is on now"), "when"), state === "open" ? zoom(grade) : why(state)])); });
    }
    if (fee) {
      const line = make("p", `${t("{month} fee", { month })} `, "fee");
      line.append(make("span", { paid: t("Paid"), review: t("Waiting"), none: t("Not paid") }[fee], `tag ${{ paid: "done", review: "late", none: "bad" }[fee]}`));
      info.append(line);
    }
    info.append(...me.notices.filter((n) => n.grade === grade).map(notice), files(grade));
    if (canPay(grade)) { const a = payLink(fee === "none" ? t("Pay {month} fee", { month }) : t("Pay another month"), grade); a.className = "line"; info.append(a); }
    return card;
  };
  const addCard = (grade) => {
    const li = make("li"), words = make("div"), price = D.classes[grade].price;
    li.style.setProperty("--c", colour(grade));
    if (grade === wanted) li.className = "wanted";
    words.append(make("h3", t("Grade {n}", { n: grade })), ...times(grade), make("p", price ? t("LKR {amount} a month", { amount: price }) : t("Fee will be added soon")));
    li.append(face(grade), words);
    if (!me.feeDue) {
      const join = button(t("Enrol"), () => { join.disabled = true; send("api/enrol", grade).finally(() => (join.disabled = false)); }, "line");
      join.setAttribute("aria-label", t("Enrol in Grade {n}", { n: grade }));
      li.append(join);
    }
    return li;
  };
  // A small graph for each grade with marks
  const drawMarks = async () => {
    const id = me.student.id, value = await fetch(`api/marks?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (id !== me.student.id) return; // a brother or sister was chosen meanwhile
    const marks = value?.marks || [], grades = [...new Set(marks.map((m) => m.grade))].sort((a, b) => a - b);
    $("#marks-part").hidden = !value || (!grades.length && !me.grades.length);
    $("#all-marks").href = `marks.html?student=${id}`;
    $("#marks").replaceChildren(...(grades.length ? grades.map((g) => { const part = make("section", "", "panel"); part.append(make("h3", t("Grade {n}", { n: g })), MarksGraph.draw(marks.filter((m) => m.grade === g), { most: 8, h: 170 })); return part; }) : [make("p", t("No marks yet. They show here after a quiz, when sir marks your homework, or when sir adds the marks of a test."), "panel")]));
  };

  const load = async () => {
    [me, options] = await Promise.all([Student.load(), fetch("api/options").then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    if (!me || !options) { say(t("This page did not load. Check your internet and refresh, or ask us on WhatsApp.")); return; }
    timers.forEach(clearInterval);
    timers = [];
    if (!me.student) {
      try { if (wanted) sessionStorage.setItem("grade", wanted); } catch { /* storage is off */ }
      return location.replace("account.html");
    }
    try { sessionStorage.removeItem("grade"); } catch { /* storage is off */ }
    ahead = me.now - Date.now();
    $("#hello").textContent = t("Hello, {name}", { name: me.student.name });
    $("#faces").replaceChildren(...(me.grades.length ? me.grades.slice(0, 3) : [0]).map((g) => face(g)));
    $("#qr").hidden = false;
    drawFamily();
    $("#notices").replaceChildren(...me.notices.filter((n) => !n.grade).map(notice));
    drawNext();
    $("#todo-part").hidden = false;
    drawTodo();
    $("#my-classes").hidden = !me.grades.length;
    $("#mine").replaceChildren(...me.grades.map(classCard));
    drawMarks();
    $("#fee").hidden = !me.feeDue;
    if (me.feeDue) {
      const waiting = me.payments.some((p) => p.kind === "enrol");
      $("#fee").replaceChildren(make("span", waiting ? t("Sir is checking your enrolment fee slip. You can enrol after that.") : t("Pay the enrolment fee of LKR {amount} once, then pick your classes.", { amount: (me.feeDue / 100).toLocaleString("en-LK") })), ...(waiting ? [] : [goTo(t("Pay now"), `pay.html?student=${me.student.id}#enrol`)]));
    }
    const others = Object.keys(D.classes).map(Number).filter((g) => !me.grades.includes(g)).sort((a, b) => (b === wanted) - (a === wanted) || a - b);
    $("#add-class").hidden = !others.length;
    $("#open").replaceChildren(...others.map(addCard));
    // From another page: #my-classes in the menu, or a grade picked on the public pages
    if (!shown) { shown = true; if (location.hash === "#my-classes") $("#my-classes").scrollIntoView(); else if (wanted && others.includes(wanted)) $("#add-class").scrollIntoView(); }
  };

  // The QR card, large in the middle of the screen
  $("#qr").onclick = async () => {
    const place = make("div", t("Loading")), id = me.student.id;
    box(t("QR card for physical classes"), [place], "qr-box");
    const c = await fetch(`api/card?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    place.replaceChildren(...(c ? [QrTools.card(c, c.site), make("p", t("Show this at the class. Do not share a photo of it. If the card is lost, ask sir for a new one."))] : [make("p", t("The card did not load. Check your internet and refresh."))]));
  };

  // Brothers and sisters: one button for each, and a form to add one more
  const form = $("#add"), problem = form.querySelector(".problem");
  const tell = async (path, value) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    if (!res.ok) throw new Error((await res.json()).error);
  };
  const wrong = (err) => (err instanceof TypeError || err instanceof SyntaxError ? dropped : err.message);
  const drawFamily = () => {
    const buttons = me.students.length < 2 ? [] : me.students.map((s) => {
      const b = button(s.name, async () => {
        say("");
        try { await tell("api/student/switch", { id: s.id }); await load(); $("#family [aria-pressed=true]")?.focus(); } catch (err) { say(wrong(err)); }
      }, "who");
      b.setAttribute("aria-pressed", s.id === me.student.id);
      return b;
    });
    if (me.canAdd) buttons.push(button(`+ ${t("Add a brother or sister")}`, () => { form.hidden = false; form.elements.name.focus(); }, "quiet"));
    else form.hidden = true;
    $("#family").replaceChildren(...(buttons.length > 1 ? [make("span", t("Show the page of:"), "soft")] : []), ...buttons);
  };
  $("#add-close").onclick = () => { form.hidden = true; problem.textContent = ""; };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const save = form.querySelector(".go");
    save.disabled = true;
    problem.textContent = "";
    try {
      await tell("api/student/add", Object.fromEntries(new FormData(form)));
      form.reset();
      form.hidden = true;
      await load();
      say(t("{name} is added. Pick a class below.", { name: me.student.name }));
    } catch (err) { problem.textContent = wrong(err); }
    save.disabled = false;
  });

  // Back on this page after a while: sir may have moved a class
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.student) load(); });
  load();
}
