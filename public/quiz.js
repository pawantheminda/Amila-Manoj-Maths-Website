// A student does one quiz here. The server keeps the time and the answers; this page shows them.
{
  const $ = (q) => document.querySelector(q);
  const { draw, when, el } = QuizTools;
  const query = new URLSearchParams(location.search), quiz = Number(query.get("id")), student = Number(query.get("student")) || null;
  const who = student ? `&student=${student}` : "";
  // Answers the server does not have yet. They are also kept in this browser, in case the page is closed while offline.
  const box = `quiz-${quiz}-${student}`;
  const stored = () => { try { return JSON.parse(localStorage.getItem(box)) || {}; } catch { return {}; } };
  const store = () => { try { if (Object.keys(unsaved).length) localStorage.setItem(box, JSON.stringify(unsaved)); else localStorage.removeItem(box); } catch { /* storage is off */ } };
  let page, unsaved = {}, busy = null, timer, retry, ending = false, base = 0;

  const post = async (path, value) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quiz, student: student ?? undefined, ...value }) });
    const answer = await res.json();
    if (!res.ok) throw Object.assign(new Error(answer.error), { status: res.status });
    return answer;
  };
  // Not the clock of the phone, which can be changed: the server's time plus the time since it was asked.
  const now = () => base + performance.now();
  const show = (value) => { page = value; base = page.now - performance.now(); render(); };
  const load = async () => {
    try {
      const res = await fetch(`api/quiz?id=${quiz}${who}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#title").textContent = value.error; return; }
      show(value);
    } catch { $("#title").textContent = t("This page did not load. Check your internet and refresh."); }
  };

  // Saves one after another, so an older answer never replaces a newer one
  const save = () => {
    clearTimeout(retry);
    if (busy || !Object.keys(unsaved).length) return busy;
    const sending = { ...unsaved };
    $("#saved").textContent = t("Saving");
    busy = post("api/quiz/answer", { answers: sending }).then(() => {
      for (const [q, a] of Object.entries(sending)) if (unsaved[q] === a) delete unsaved[q];
      store();
      $("#saved").textContent = t("Saved");
      busy = null;
      if (Object.keys(unsaved).length) save();
    }).catch((err) => {
      busy = null;
      if (err.status === 409) return load(); // finished, here or in another tab
      $("#saved").textContent = t("Not saved yet. Trying again.");
      retry = setTimeout(save, 3000);
    });
    return busy;
  };
  const submit = async () => {
    if (ending) return;
    ending = true;
    clearTimeout(retry);
    $("#send").disabled = true;
    try {
      await busy;
      show(await post("api/quiz/submit", { answers: unsaved }));
      unsaved = {};
      store();
    } catch (err) {
      if (err.status) { ending = false; return load(); }
      $("#saved").textContent = t("No internet. Trying again. Your saved answers are safe.");
      $("#send").disabled = false;
      setTimeout(() => { if (page.quiz.state === "going") submit(); }, 3000);
    }
    ending = false;
  };

  const tick = () => {
    const left = Math.max(0, Math.ceil((page.ends - now()) / 1000)), h = Math.floor(left / 3600), two = (n) => String(n).padStart(2, "0");
    $("#clock").textContent = h ? `${h}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}` : `${Math.floor(left / 60)}:${two(left % 60)}`;
    $("#bar").classList.toggle("hurry", left <= 60);
    if (left === 300 || left === 60) $("#warn").textContent = left === 60 ? t("1 minute left") : t("{n} minutes left", { n: left / 60 });
    if (!left) { clearInterval(timer); $("#warn").textContent = t("Time is up. Sending your answers."); submit(); }
  };
  const progress = () => {
    const done = page.questions.filter((q) => page.answers[q.id] !== undefined).length;
    $("#done").textContent = t("{n} of {n2} answered", { n: done, n2: page.questions.length });
    return page.questions.length - done;
  };
  const picture = (q) => `api/quiz/picture?question=${q.id}${who}`;
  const render = () => {
    const q = page.quiz, main = $("#quiz"), facts = $("#facts");
    clearInterval(timer);
    document.title = `${q.title} | Enjoy with Mathematics`;
    $("#title").textContent = q.title;
    $("#who").textContent = `${page.student.name}, ${t("Grade {n}", { n: q.grade })}`;
    $("#bar").hidden = $("#send").hidden = q.state !== "going";
    facts.replaceChildren();
    main.replaceChildren();
    const say = (text, cls) => facts.append(el("p", cls, text));
    if (q.state === "going") {
      if (!Object.keys(unsaved).length) unsaved = stored();
      for (const x of page.questions) if (unsaved[x.id] !== undefined) page.answers[x.id] = unsaved[x.id];
      main.append(...page.questions.map((x, i) => draw(x, i + 1, { picked: page.answers[x.id], picture: picture(x), pick: (a) => { page.answers[x.id] = unsaved[x.id] = a; delete $("#send").dataset.sure; $("#send").textContent = t("Finish quiz"); store(); progress(); save(); } })));
      $("#saved").textContent = t("Answers are saved as you go");
      $("#send").disabled = false;
      $("#send").textContent = t("Finish quiz");
      delete $("#send").dataset.sure;
      progress();
      tick();
      timer = setInterval(tick, 500);
      save();
      return;
    }
    if (q.state === "soon") say(t("Opens {when}.", { when: when(q.opens) }));
    if (q.state === "open") {
      say(t("Questions: {n}. Marks: {n2}. Time: {n3} minutes. The quiz closes {when}.", { n: q.count, n2: q.total, n3: q.minutes, when: when(q.closes) }));
      if (q.closes - now() < q.minutes * 60_000) say(t("The quiz closes soon, so you will have less time than that."), "note");
      say(t("You can try only once. The time starts when you press Start and does not stop, even if you close the page."));
      const start = el("button", "btn", t("Start")), problem = el("p", "problem");
      start.type = "button";
      problem.setAttribute("role", "alert");
      start.onclick = async () => {
        start.disabled = true;
        problem.textContent = "";
        try { show(await post("api/quiz/start", {})); scrollTo(0, 0); } catch (err) { problem.textContent = err.status ? err.message : t("The connection dropped. Check your internet and try again."); start.disabled = false; }
      };
      facts.append(start, problem);
    }
    if (q.state === "done") {
      try { localStorage.removeItem(box); } catch { /* storage is off */ }
      const mark = el("p", "mark");
      mark.append(el("b", "", String(q.score)), ` ${t("out of {n}", { n: q.total })}`);
      facts.append(mark);
      if (!q.closed) say(t("Your answers are in. The correct answers show here after the quiz closes, {when}.", { when: when(q.closes) }));
    }
    if (q.state === "missed") say(t("This quiz has closed. You did not try it. Here are the questions and answers."));
    if (page.questions) main.append(...page.questions.map((x, i) => draw(x, i + 1, { picked: page.answers[x.id], picture: picture(x) })));
  };
  $("#send").onclick = () => {
    const left = progress();
    if (!$("#send").dataset.sure) {
      $("#send").dataset.sure = "1";
      $("#send").textContent = left ? left === 1 ? t("1 question not answered. Finish anyway?") : t("{n} questions not answered. Finish anyway?", { n: left }) : t("Yes, finish the quiz");
      return;
    }
    submit();
  };
  addEventListener("online", () => { if (page?.quiz.state === "going") save(); });
  // Back on this page after the phone was asleep: ask the server for the time again
  document.addEventListener("visibilitychange", () => { if (!document.hidden && page && !busy && !ending) load(); });
  // Without a quiz in the address: all quizzes of the student
  const all = async () => {
    const me = await Student.ready;
    $("#title").textContent = t("Quizzes");
    document.title = `${t("Quizzes")} | Enjoy with Mathematics`;
    if (!me) { $("#who").textContent = t("This page did not load. Check your internet and refresh."); return; }
    if (!me.student) return location.replace("account.html");
    $("#who").textContent = t("For {name}", { name: me.student.name });
    const list = Object.values(me.quizzes).flat(), line = (q) => {
      const words = { soon: t("Quiz opens {when}", { when: when(q.opens) }), open: t("Quiz, {n} minutes. Closes {when}", { n: q.minutes, when: when(q.closes) }), going: t("You have started. The time is running."), done: t("Your mark: {n} out of {n2}", { n: q.score, n2: q.total }), missed: t("This quiz has closed") }[q.state];
      const chip = { soon: [t("Soon"), ""], open: [t("Open now"), "done"], going: [t("Open now"), "done"], done: [t("Finished"), "done"], missed: [t("Closed"), "late"] }[q.state];
      const text = { open: t("Open quiz"), going: t("Continue quiz"), done: q.closed ? t("See answers") : "", missed: t("See answers") }[q.state];
      return Student.row(q.title, `${t("Grade {n}", { n: q.grade })}. ${words}`, chip, text && Student.go(text, `quiz.html?id=${q.id}&student=${me.student.id}`, Student.todo.quiz(q)));
    };
    Student.lists($("#quiz"), [[t("To do"), list.filter(Student.todo.quiz).map(line)], [t("Coming soon"), list.filter((q) => q.state === "soon").map(line)], [t("Finished and closed"), list.filter((q) => q.state === "done" || q.state === "missed").map(line)]], Student.empty(me, t("No quizzes yet"), t("When sir adds a quiz, it shows here with the time it opens and closes."), Student.toClasses(me)));
  };
  if (query.has("id")) { $(".crumbs").hidden = false; if (student) $(".crumbs a").href = `quiz.html?student=${student}`; load(); } else all();
}
