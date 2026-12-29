// A student does one quiz here. The server keeps the time and the answers; this page shows them.
{
  const $ = (q) => document.querySelector(q);
  const { draw, when, el } = QuizTools;
  const query = new URLSearchParams(location.search), quiz = Number(query.get("id")), student = Number(query.get("student")) || null;
  const who = student ? `&student=${student}` : "";
  const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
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
    } catch { $("#title").textContent = "This page did not load. Check your internet and refresh."; }
  };

  // Saves one after another, so an older answer never replaces a newer one
  const save = () => {
    clearTimeout(retry);
    if (busy || !Object.keys(unsaved).length) return busy;
    const sending = { ...unsaved };
    $("#saved").textContent = "Saving";
    busy = post("api/quiz/answer", { answers: sending }).then(() => {
      for (const [q, a] of Object.entries(sending)) if (unsaved[q] === a) delete unsaved[q];
      store();
      $("#saved").textContent = "Saved";
      busy = null;
      if (Object.keys(unsaved).length) save();
    }).catch((err) => {
      busy = null;
      if (err.status === 409) return load(); // finished, here or in another tab
      $("#saved").textContent = "Not saved yet. Trying again.";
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
      $("#saved").textContent = "No internet. Trying again. Your saved answers are safe.";
      $("#send").disabled = false;
      setTimeout(() => { if (page.quiz.state === "going") submit(); }, 3000);
    }
    ending = false;
  };

  const tick = () => {
    const left = Math.max(0, Math.ceil((page.ends - now()) / 1000)), h = Math.floor(left / 3600), two = (n) => String(n).padStart(2, "0");
    $("#clock").textContent = h ? `${h}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}` : `${Math.floor(left / 60)}:${two(left % 60)}`;
    $("#bar").classList.toggle("hurry", left <= 60);
    if (left === 300 || left === 60) $("#warn").textContent = `${left / 60} ${left === 60 ? "minute" : "minutes"} left`;
    if (!left) { clearInterval(timer); $("#warn").textContent = "Time is up. Sending your answers."; submit(); }
  };
  const progress = () => {
    const done = page.questions.filter((q) => page.answers[q.id] !== undefined).length;
    $("#done").textContent = `${done} of ${page.questions.length} answered`;
    return page.questions.length - done;
  };
  const picture = (q) => `api/quiz/picture?question=${q.id}${who}`;
  const render = () => {
    const q = page.quiz, main = $("#quiz"), facts = $("#facts");
    clearInterval(timer);
    document.title = q.title;
    $("#title").textContent = q.title;
    $("#who").textContent = `${page.student.name}, Grade ${q.grade}`;
    $("#bar").hidden = $("#send").hidden = q.state !== "going";
    facts.replaceChildren();
    main.replaceChildren();
    const say = (text, cls) => facts.append(el("p", cls, text));
    if (q.state === "going") {
      if (!Object.keys(unsaved).length) unsaved = stored();
      for (const x of page.questions) if (unsaved[x.id] !== undefined) page.answers[x.id] = unsaved[x.id];
      main.append(...page.questions.map((x, i) => draw(x, i + 1, { picked: page.answers[x.id], picture: picture(x), pick: (a) => { page.answers[x.id] = unsaved[x.id] = a; delete $("#send").dataset.sure; $("#send").textContent = "Finish quiz"; store(); progress(); save(); } })));
      $("#saved").textContent = "Answers are saved as you go";
      $("#send").disabled = false;
      $("#send").textContent = "Finish quiz";
      delete $("#send").dataset.sure;
      progress();
      tick();
      timer = setInterval(tick, 500);
      save();
      return;
    }
    if (q.state === "soon") say(`Opens ${when(q.opens)}.`);
    if (q.state === "open") {
      say(`${many(q.count, "question")}, ${many(q.total, "mark")}. You have ${many(q.minutes, "minute")}. The quiz closes ${when(q.closes)}.`);
      if (q.closes - now() < q.minutes * 60_000) say("The quiz closes soon, so you will have less time than that.", "note");
      say("You can try only once. The time starts when you press Start and does not stop, even if you close the page.");
      const start = el("button", "btn", "Start"), problem = el("p", "problem");
      start.type = "button";
      problem.setAttribute("role", "alert");
      start.onclick = async () => {
        start.disabled = true;
        problem.textContent = "";
        try { show(await post("api/quiz/start", {})); scrollTo(0, 0); } catch (err) { problem.textContent = err.status ? err.message : "The connection dropped. Check your internet and try again."; start.disabled = false; }
      };
      facts.append(start, problem);
    }
    if (q.state === "done") {
      try { localStorage.removeItem(box); } catch { /* storage is off */ }
      const mark = el("p", "mark");
      mark.append(el("b", "", String(q.score)), ` out of ${q.total}`);
      facts.append(mark);
      if (!q.closed) say(`Your answers are in. The correct answers show here after the quiz closes, ${when(q.closes)}.`);
    }
    if (q.state === "missed") say("This quiz has closed. You did not try it. Here are the questions and answers.");
    if (page.questions) main.append(...page.questions.map((x, i) => draw(x, i + 1, { picked: page.answers[x.id], picture: picture(x) })));
  };
  $("#send").onclick = () => {
    const left = progress();
    if (!$("#send").dataset.sure) {
      $("#send").dataset.sure = "1";
      $("#send").textContent = left ? `${many(left, "question")} not answered. Finish anyway?` : "Yes, finish the quiz";
      return;
    }
    submit();
  };
  addEventListener("online", () => { if (page?.quiz.state === "going") save(); });
  // Back on this page after the phone was asleep: ask the server for the time again
  document.addEventListener("visibilitychange", () => { if (!document.hidden && page && !busy && !ending) load(); });
  load();
}
