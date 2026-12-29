// Sir's Quizzes and Marks pages. The server checks everything again.
{
  const { $, make, api, post, row, sure, input, picker, group, gradeOptions, count, dayText, phoneText, base64 } = window.adminTools;
  const { draw, when, el } = QuizTools;
  const button = (text, click, cls) => { const b = make("button", text, cls); b.type = "button"; b.onclick = click; return b; };
  const offline = "That did not work. Check your internet and try again.";

  // List of quizzes
  let quizzes = [], now = 0;
  const loadQuizzes = async () => {
    const res = await api("/api/admin/quizzes").catch(() => null);
    if (!res?.ok) { $("#quizzes").replaceChildren(make("li", "Could not load the quizzes. Refresh the page.")); return; }
    ({ quizzes, now } = await res.json());
    drawQuizzes();
  };
  const drawQuizzes = () => {
    const grade = Number($("#quiz-grade").value), rows = quizzes.filter((q) => !grade || q.grade === grade);
    $("#quizzes").replaceChildren(...rows.map((q) => {
      const draft = q.status === "draft", closed = !draft && now >= q.closes;
      const state = draft ? "Draft" : closed ? "Closed" : now < q.opens ? "Published" : "Open now";
      const acts = [];
      const li = row(q.title, `Grade ${q.grade}, ${count(q.count, "question")}${q.minutes ? `, ${count(q.minutes, "minute")}` : ""}${draft ? "" : `. ${closed ? `Closed ${when(q.closes)}` : now < q.opens ? `Opens ${when(q.opens)}` : `Closes ${when(q.closes)}`}`}`);
      if (!draft) li.firstChild.append(make("span", `${q.done} finished${q.started > q.done ? `, ${q.started - q.done} doing it now` : ""}`));
      const said = make("span");
      said.setAttribute("role", "alert");
      const act = async (path, value) => {
        const res = await post(path, value).catch(() => null);
        if (res?.ok) { loadQuizzes(); return res.json(); }
        said.textContent = res ? (await res.json()).error : offline;
      };
      if (!closed) acts.push(button("Edit", () => openQuiz(q.id)));
      acts.push(button("Preview", async () => { const full = await getQuiz(q.id); if (full) preview(full, $("#quiz-lists")); }));
      if (draft) acts.push(button("Publish", () => act("/api/admin/quiz-status", { id: q.id, publish: true }), "yes"));
      else if (!closed && !q.started) acts.push(button("Back to draft", () => act("/api/admin/quiz-status", { id: q.id, publish: false })));
      const copy = button("Copy", () => {
        const to = document.createElement("select");
        to.setAttribute("aria-label", "Copy to grade");
        to.append(...gradeOptions.map(([g, words]) => new Option(`To ${words}`, g)));
        copy.replaceWith(to, button("Make the copy", async () => {
          const made = await act("/api/admin/quiz-copy", { id: q.id, grade: Number(to.value) });
          if (made) { $("#quiz-grade").value = ""; openQuiz(made.id); }
        }));
        to.focus();
      });
      acts.push(copy, sure("Delete", q.started ? "Yes, delete it and its marks" : "Yes, delete it", "/api/admin/quiz-remove", { id: q.id }, () => { loadQuizzes(); loadTests(); }), said);
      const box = make("div", "", "acts");
      box.append(...acts);
      li.append(make("span", state, `state ${state === "Open now" ? "paid" : draft ? "review" : ""}`), box);
      return li;
    }));
    if (!rows.length) $("#quizzes").append(make("li", "No quizzes yet. Press New quiz."));
  };
  $("#quiz-grade").addEventListener("change", drawQuizzes);
  const getQuiz = async (id) => {
    const res = await api(`/api/admin/quiz?id=${id}`).catch(() => null);
    if (res?.ok) return res.json();
    alert(res ? (await res.json()).error : offline);
  };

  // One part at a time: the list, the editor or the preview
  const showPart = (part, focus) => {
    for (const q of ["#quiz-lists", "#quiz-edit", "#quiz-view"]) $(q).hidden = $(q) !== part;
    scrollTo({ top: 0, behavior: "instant" });
    focus?.focus({ preventScroll: true });
  };
  const preview = (quiz, back) => {
    $("#quiz-view-title").textContent = `Preview: ${quiz.title || "no title yet"}`;
    const picture = (q) => q.picture && `/api/admin/picture?name=${q.picture}`;
    const plain = quiz.questions.map(({ correct, explanation, ...q }) => q);
    $("#quiz-paper").replaceChildren(...plain.map((q, i) => draw(q, i + 1, { picture: picture(q), name: `look${i}` })), make("h2", "After the quiz closes"), ...quiz.questions.map((q, i) => draw(q, i + 1, { picked: q.correct, picture: picture(q), name: `key${i}` })));
    $("#quiz-view-back").onclick = () => showPart(back, back.querySelector("[tabindex]"));
    showPart($("#quiz-view"), $("#quiz-view-title"));
  };

  // Editor
  const form = $("#quiz-edit");
  let current = null, dirty = false, blocks = [], lastField = null, uid = 0;
  const said = (text) => { $("#quiz-said").textContent = text; };
  $("#quiz-about").append(group("About the quiz", input("title", "Title", { maxLength: 100, placeholder: "Fractions, quiz 1" }), picker("grade", "Grade", gradeOptions), input("minutes", "Time limit in minutes", { inputMode: "numeric", maxLength: 3, placeholder: "20" }), input("opens", "Opens (Sri Lanka time)", { type: "datetime-local" }), input("closes", "Closes (Sri Lanka time)", { type: "datetime-local" })));

  // Maths signs go into the box that was used last
  for (const [sign, name, before, after] of [["a/b", "Fraction", "[", "/]"], ["x²", "Power", "^(", ")"], ["√", "Square root", "√(", ")"], ["∛", "Cube root", "∛(", ")"], ["°", "Degrees", "°", ""], ["π", "Pi", "π", ""], ["×", "Times", "×", ""], ["÷", "Divided by", "÷", ""]]) {
    const b = button(sign, () => {
      if (!lastField?.isConnected || lastField.disabled) return;
      const { selectionStart: from, selectionEnd: to, value } = lastField, inside = value.slice(from, to);
      lastField.setRangeText(before + inside + after, from, to, "end");
      // The cursor goes where the next number is typed
      const place = from + before.length + inside.length + (inside && after === "/]" ? 1 : inside ? after.length : 0);
      lastField.focus();
      lastField.setSelectionRange(place, place);
      lastField.dispatchEvent(new Event("input", { bubbles: true }));
    });
    b.title = name;
    b.setAttribute("aria-label", name);
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // keeps the box selected
    $("#maths-keys").append(b);
  }
  form.addEventListener("focusin", (e) => { if (e.target.matches("[data-maths]")) lastField = e.target; });

  // A picture is made smaller here first, so it opens fast on a phone. This also drops the place and camera a photo has in it.
  const shrink = async (file) => {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file is not a picture. Use a JPG or PNG."); });
    const size = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * size));
    canvas.height = Math.max(1, Math.round(bitmap.height * size));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const save = (type) => new Promise((done) => canvas.toBlob(done, type, 0.88));
    const png = file.type === "image/png" ? await save("image/png") : null;
    return png && png.size < 1_000_000 ? png : save("image/jpeg");
  };

  const block = (q) => {
    const id = ++uid, box = make("div", "", "one edit box"), top = make("div", "", "top"), title = make("h3"), replies = make("div");
    const text = make("label", "Question"), words = document.createElement("textarea"), more = make("label", "Explanation, shown after the quiz closes (you can leave it empty)"), why = document.createElement("textarea");
    Object.assign(words, { value: q.text, maxLength: 1000 });
    Object.assign(why, { value: q.explanation, maxLength: 1000 });
    words.dataset.maths = why.dataset.maths = "";
    text.append(words);
    more.append(why);
    const marks = input("", "Marks", { inputMode: "numeric", maxLength: 3, value: q.marks });
    const me = { box, title, picture: q.picture };
    const reply = (value, correct) => {
      const line = make("div", "", "reply"), radio = document.createElement("input"), field = document.createElement("input");
      Object.assign(radio, { type: "radio", name: `correct-${id}`, checked: correct });
      Object.assign(field, { type: "text", value, maxLength: 200, autocomplete: "off" });
      field.dataset.maths = "";
      const drop = button("Remove", () => { line.remove(); number(); changed(); });
      line.append(radio, field, drop);
      replies.append(line);
      number();
    };
    const number = () => [...replies.children].forEach((line, i) => {
      line.children[0].setAttribute("aria-label", `Answer ${i + 1} is correct`);
      line.children[1].setAttribute("aria-label", `Answer ${i + 1}`);
      line.children[1].placeholder = `Answer ${i + 1}`;
      line.children[2].setAttribute("aria-label", `Remove answer ${i + 1}`);
      line.children[2].hidden = replies.children.length <= 2;
      add.hidden = replies.children.length >= 5;
    });
    const add = button("Add answer", () => { reply("", false); replies.lastChild.children[1].focus(); changed(); });
    q.answers.forEach((a, i) => reply(a, i === q.correct));

    // Picture
    const pictures = make("div", "", "picture"), file = input("", "Picture (you can leave it empty)", { type: "file", accept: "image/jpeg,image/png" }), problem = make("span");
    problem.setAttribute("role", "alert");
    const showPicture = () => {
      pictures.querySelector("img")?.remove();
      drop.hidden = !me.picture;
      if (me.picture) { const img = el("img"); img.src = `/api/admin/picture?name=${me.picture}`; img.alt = "Picture for this question"; pictures.insertBefore(img, drop); }
    };
    const drop = button("Remove picture", () => { me.picture = null; showPicture(); changed(); });
    pictures.append(file, problem, drop);
    file.firstElementChild.onchange = async (e) => {
      const chosen = e.target.files[0];
      if (!chosen) return;
      problem.textContent = "Adding the picture";
      try {
        const res = await post("/api/admin/picture", { picture: await base64(await shrink(chosen)) }), answer = await res.json();
        if (!res.ok) throw new Error(answer.error);
        me.picture = answer.name;
        problem.textContent = "";
        showPicture();
        changed();
      } catch (err) { problem.textContent = err instanceof TypeError ? offline : err.message; }
      e.target.value = "";
    };

    // How it looks, drawn while sir types
    const looks = make("details", "", "looks"), view = make("div");
    looks.open = true;
    looks.append(make("summary", "How it looks"), view);
    me.read = () => {
      const lines = [...replies.children], n = Number(marks.firstElementChild.value);
      return { text: words.value, answers: lines.map((l) => l.children[1].value), correct: lines.findIndex((l) => l.children[0].checked), marks: marks.firstElementChild.value.trim() && Number.isFinite(n) ? n : 0, picture: me.picture, explanation: why.value };
    };
    me.look = () => { const { correct, picture, ...now } = me.read(); view.replaceChildren(draw(now, blocks.indexOf(me) + 1, { name: `see-${id}` })); };

    const move = (by) => {
      const i = blocks.indexOf(me), j = i + by;
      if (j < 0 || j >= blocks.length) return;
      blocks.splice(i, 1);
      blocks.splice(j, 0, me);
      arrange();
      changed();
      box.scrollIntoView({ block: "center" });
    };
    const up = button("↑", () => move(-1)), down = button("↓", () => move(1)), gone = button("Delete", () => {
      if (!gone.dataset.sure) { gone.dataset.sure = "1"; gone.textContent = "Yes, delete"; return; }
      blocks.splice(blocks.indexOf(me), 1);
      arrange();
      changed();
    });
    me.label = (n) => { title.textContent = `Question ${n}`; up.setAttribute("aria-label", `Move question ${n} up`); down.setAttribute("aria-label", `Move question ${n} down`); gone.setAttribute("aria-label", `Delete question ${n}`); };
    const acts = make("div", "", "acts"), fields = make("div", "", "small-fields");
    acts.append(up, down, gone);
    top.append(title, acts);
    fields.append(marks, pictures);
    box.append(top, text, make("p", "Answers. Mark the correct one with the circle."), replies, add, fields, more, looks);
    box.addEventListener("input", () => me.look());
    add.style.marginTop = "10px";
    more.style.marginTop = "16px";
    showPicture();
    return me;
  };
  const arrange = () => { $("#quiz-questions").replaceChildren(...blocks.map((b) => b.box)); blocks.forEach((b, i) => { b.label(i + 1); b.look(); }); };
  const changed = () => { dirty = true; said(""); blocks.forEach((b) => b.look()); };
  form.addEventListener("input", () => { dirty = true; said(""); });
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

  const empty = () => ({ text: "", answers: ["", "", "", ""], correct: -1, marks: 1, picture: null, explanation: "" });
  const edit = (quiz) => {
    current = quiz;
    for (const n of ["title", "grade", "opens", "closes", "minutes"]) { form.elements[n].value = quiz[n] ?? ""; form.elements[n].disabled = quiz.started && n !== "title" && n !== "closes"; }
    blocks = quiz.questions.map(block);
    arrange();
    for (const f of $("#quiz-questions").querySelectorAll("input, textarea, button")) f.disabled = quiz.started;
    $("#maths-keys").hidden = $("#maths-help").hidden = $("#quiz-add").hidden = quiz.started;
    $("#quiz-locked").hidden = !quiz.started;
    $("#quiz-edit-title").textContent = quiz.id ? "Edit quiz" : "New quiz";
    $("#quiz-save").textContent = quiz.status === "published" ? "Save changes" : "Save draft";
    $("#quiz-publish").hidden = quiz.status === "published";
    said("");
    dirty = false;
    showPart(form, $("#quiz-edit-title"));
  };
  const openQuiz = async (id) => { const quiz = await getQuiz(id); if (quiz) edit(quiz); };
  const readQuiz = () => {
    const f = form.elements, minutes = f.minutes.value.trim();
    return { id: current.id, title: f.title.value, grade: Number(f.grade.value), opens: f.opens.value, closes: f.closes.value, minutes: minutes === "" ? null : Number.isNaN(Number(minutes)) ? minutes : Number(minutes), questions: blocks.map((b) => b.read()) };
  };
  const saveQuiz = async (publish) => {
    const buttons = [$("#quiz-save"), $("#quiz-publish")];
    for (const b of buttons) b.disabled = true;
    said("Saving");
    try {
      const res = await post("/api/admin/quiz", { ...readQuiz(), ...(publish ? { publish } : {}) }), answer = await res.json();
      if (res.ok) {
        current.id = answer.id;
        dirty = false;
        said("Saved");
        loadQuizzes();
        if (publish || current.status === "published") showPart($("#quiz-lists"), $("#quiz-lists h1"));
      } else said(answer.error);
    } catch { said(offline); }
    for (const b of buttons) b.disabled = false;
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); saveQuiz(false); });
  $("#quiz-publish").onclick = () => saveQuiz(true);
  $("#quiz-look").onclick = () => preview(readQuiz(), form);
  $("#quiz-add").onclick = () => { blocks.push(block(empty())); arrange(); changed(); blocks.at(-1).box.querySelector("textarea").focus(); };
  $("#quiz-new").onclick = () => edit({ title: "", grade: $("#quiz-grade").value || 6, opens: "", closes: "", minutes: 20, status: "draft", started: false, questions: [empty()] });
  form.querySelector(".quiz-back").onclick = () => {
    if (dirty && !confirm("Close without saving?")) return;
    dirty = false;
    showPart($("#quiz-lists"), $("#quiz-lists h1"));
  };

  // Marks
  const facts = (t) => (t.count ? `Average ${t.average} out of ${t.total} (${Math.round((t.average / t.total) * 100)}%), highest ${t.highest}, lowest ${t.lowest}. ` : "") + `${count(t.count, "mark")}${t.absent ? `, ${t.absent} ${t.kind === "quiz" ? "did not try" : "absent"}` : ""}`;
  const loadTests = async () => {
    const grade = $("#marks-grade").value, res = await api(`/api/admin/marks?grade=${grade}`).catch(() => null);
    if (grade !== $("#marks-grade").value) return; // another grade was picked meanwhile
    $("#marks-csv").href = `/api/admin/marks.csv?grade=${grade}`;
    if (!res?.ok) { $("#tests").replaceChildren(make("li", "Could not load the marks. Refresh the page.")); return; }
    const { tests } = await res.json();
    $("#tests").replaceChildren(...tests.map((t) => {
      const li = row(t.name, `${t.kind === "quiz" ? "Quiz" : "Paper"}, ${dayText(t.date)}`, button(t.kind === "quiz" ? "See marks" : "See or edit marks", () => openSheet(`kind=${t.kind}&id=${t.id}`)), ...(t.kind === "paper" ? [sure("Delete", "Yes, delete it and its marks", "/api/admin/paper-remove", { id: t.id }, () => { closeSheet(); loadTests(); })] : []));
      li.firstChild.append(make("span", facts(t)));
      return li;
    }));
    if (!tests.length) $("#tests").append(make("li", "No marks for this grade yet."));
  };
  const closeSheet = () => { $("#sheet").hidden = true; $("#sheet").replaceChildren(); };
  const openSheet = async (query) => {
    const res = await api(`/api/admin/mark-sheet?${query}`).catch(() => null);
    if (!res?.ok) return alert(res ? (await res.json()).error : offline);
    const { test, rows } = await res.json(), box = $("#sheet"), top = make("div", "", "top"), title = make("h2", test.name || `New paper test, Grade ${test.grade}`), list = make("ul", "", "rows");
    title.tabIndex = -1;
    top.append(title, button("Close", closeSheet));
    box.replaceChildren(top);
    if (test.count) box.append(make("p", facts(test)));
    if (test.kind === "quiz") {
      list.append(...rows.map((s) => { const li = row(s.name, phoneText(s.phone)); li.append(make("span", s.state === "mark" ? `${s.mark} out of ${test.total}` : s.state === "absent" ? "Did not try" : "Not finished yet", `state ${s.state === "mark" ? "paid" : "review"}`)); return li; }));
      box.append(list);
    } else {
      const sheet = make("form"), about = make("div", "", "edit box");
      sheet.noValidate = true;
      about.append(group("About the test", input("name", "Name", { maxLength: 100, value: test.name, placeholder: "Term test 1" }), input("date", "Date", { type: "date", value: test.date }), input("total", "Total marks", { inputMode: "decimal", maxLength: 7, value: test.total, placeholder: "100" })));
      const lines = rows.map((s) => {
        const li = row(s.name, phoneText(s.phone)), mark = document.createElement("input"), away = make("label", "", "check"), off = document.createElement("input");
        Object.assign(mark, { type: "text", inputMode: "decimal", maxLength: 7, value: s.mark ?? "", placeholder: "Mark", autocomplete: "off", disabled: s.state === "absent" });
        mark.setAttribute("aria-label", `Mark for ${s.name}`);
        Object.assign(off, { type: "checkbox", checked: s.state === "absent" });
        off.setAttribute("aria-label", `${s.name} was absent`);
        off.onchange = () => { mark.disabled = off.checked; if (off.checked) mark.value = ""; };
        away.append(off, "Absent");
        li.append(mark, away);
        list.append(li);
        return () => ({ student: s.id, mark: off.checked ? "absent" : mark.value.trim() === "" ? "" : Number(mark.value) });
      });
      if (!rows.length) list.append(make("li", "No students are enrolled in this grade yet."));
      const acts = make("div", "", "acts after"), save = make("button", "Save marks", "yes"), told = make("span");
      told.setAttribute("role", "status");
      acts.append(save, told);
      sheet.append(about, list, acts);
      sheet.addEventListener("input", () => (told.textContent = ""));
      sheet.addEventListener("submit", async (e) => {
        e.preventDefault();
        save.disabled = true;
        told.textContent = "Saving";
        try {
          const f = sheet.elements, r = await post("/api/admin/paper", { id: test.id, grade: test.grade, name: f.name.value, date: f.date.value, total: Number(f.total.value), marks: lines.map((read) => read()) }), answer = await r.json();
          if (r.ok) { test.id = answer.id; title.textContent = f.name.value; loadTests(); }
          told.textContent = r.ok ? "Saved" : answer.error;
        } catch { told.textContent = offline; }
        save.disabled = false;
      });
      box.append(sheet);
    }
    box.hidden = false;
    title.scrollIntoView({ block: "center" });
    title.focus({ preventScroll: true });
  };
  $("#marks-grade").addEventListener("change", () => { closeSheet(); loadTests(); });
  $("#paper-new").onclick = () => openSheet(`grade=${$("#marks-grade").value}`);

  addEventListener("hashchange", () => {
    if (location.hash === "#/quizzes") loadQuizzes();
    if (location.hash === "#/marks") loadTests();
  });
  loadQuizzes();
  loadTests();
}
