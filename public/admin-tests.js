// Sir's Quizzes and Marks pages. The server checks everything again.
{
  const { $, make, button, api, get, post, act, tell, row, chip, go, sure, fillList, failed, input, picker, group, gradeOptions, count, dayText, phoneText, base64, touch, openers, view, open, rename, offline } = window.adminTools;
  const { draw, when, el } = QuizTools;
  const { ask, box: dialog, more, face } = Shell;

  // List of quizzes
  let quizzes = [], now = 0;
  const loadQuizzes = async () => {
    const value = await get("/api/admin/quizzes");
    if (!value) return failed($("#quizzes"), "the quizzes");
    ({ quizzes, now } = value);
    drawQuizzes();
  };
  const drawQuizzes = () => {
    const grade = Number($("#quiz-grade").value), rows = quizzes.filter((q) => !grade || q.grade === grade);
    fillList($("#quizzes"), rows.map((q) => {
      const draft = q.status === "draft", closed = !draft && now >= q.closes;
      const state = draft ? "Draft" : closed ? "Closed" : now < q.opens ? "Published" : "Open now";
      const li = row(q.title, `Grade ${q.grade}, ${count(q.count, "question")}${q.minutes ? `, ${count(q.minutes, "minute")}` : ""}${draft ? "" : `. ${closed ? `Closed ${when(q.closes)}` : now < q.opens ? `Opens ${when(q.opens)}` : `Closes ${when(q.closes)}`}`}`);
      if (!draft) li.firstChild.append(make("span", `${q.done} finished${q.started > q.done ? `, ${q.started - q.done} doing it now` : ""}`));
      const status = async (publish) => {
        if (!publish && !(await ask(`Hide "${q.title}" from students?`, "Yes, back to draft"))) return;
        if (await act("/api/admin/quiz-status", { id: q.id, publish }, publish ? "Published" : "Back to draft")) loadQuizzes();
      };
      const copy = () => {
        const to = picker("grade", "Copy to", gradeOptions), sheet = dialog(`Copy "${q.title}"`, [make("p", "The copy is a draft, so you can change it first."), to, button("Make the copy", async () => {
          const made = await act("/api/admin/quiz-copy", { id: q.id, grade: Number(to.lastElementChild.value) }, "Copied");
          if (made) { sheet.close(); $("#quiz-grade").value = ""; open(`#/quizzes/edit/${made.id}`); }
        }, "go")], "copy-box");
        to.lastElementChild.value = q.grade;
      };
      const acts = make("div", "", "acts"), look = button("Preview", async () => { const full = await getQuiz(q.id); if (full) preview(full); });
      acts.append(...(draft ? [button("Publish", () => status(true), "line")] : []), ...(closed ? [] : [go("Edit", `#/quizzes/edit/${q.id}`)]), look, more(`More for ${q.title}`, [
        button("Copy", copy), ...(!draft && !closed && !q.started ? [button("Back to draft", () => status(false))] : []),
        sure("Delete", `Delete "${q.title}"?`, "Yes, delete it", "/api/admin/quiz-remove", { id: q.id }, loadQuizzes, { more: q.started ? "The marks of the students are deleted too." : "" })
      ]));
      li.append(chip(state, state === "Open now" ? "done" : draft ? "late" : ""), acts);
      li.prepend(face(q.grade));
      return li;
    }), "No quizzes yet. Press New quiz.");
  };
  $("#quiz-grade").addEventListener("change", drawQuizzes);
  const getQuiz = async (id) => {
    const res = await api(`/api/admin/quiz?id=${id}`).catch(() => null);
    if (res?.ok) return res.json();
    tell(res ? (await res.json()).error : offline, true);
  };

  // What students see, in a box over the screen
  const preview = (quiz) => {
    const picture = (q) => q.picture && `/api/admin/picture?name=${q.picture}`;
    const plain = quiz.questions.map(({ correct, explanation, ...q }) => q);
    const paper = make("div");
    paper.append(...plain.map((q, i) => draw(q, i + 1, { picture: picture(q), name: `look${i}` })), make("h2", "After the quiz closes"), ...quiz.questions.map((q, i) => draw(q, i + 1, { picked: q.correct, picture: picture(q), name: `key${i}` })));
    dialog(`Preview: ${quiz.title || "no title yet"}`, [make("p", "This is what students see. The correct answers and explanations are at the bottom."), paper], "wide-box");
  };

  // Editor
  const form = $("#quiz-edit");
  let current = null, blocks = [], lastField = null, uid = 0;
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

  const block = (q) => {
    const id = ++uid, box = make("div", "", "one edit plate"), top = make("div", "", "top"), title = make("h3"), replies = make("div");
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
        const res = await post("/api/admin/picture", { picture: await base64(await PhotoTools.shrink(chosen, 1200, true)) }), answer = await res.json();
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
    const up = button("↑", () => move(-1)), down = button("↓", () => move(1)), gone = button("Delete", async () => {
      if (!(await ask(`Delete question ${blocks.indexOf(me) + 1}?`, "Yes, delete it"))) return;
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
  const changed = () => { touch(); said(""); blocks.forEach((b) => b.look()); };
  form.addEventListener("input", () => said(""));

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
    $("#quiz-save").classList.toggle("yes", quiz.status === "published");
    touch(false);
  };
  openers.quizzes = async ([what, id], still) => {
    if (!what) { view("quizzes", "list"); return loadQuizzes(); }
    const quiz = what === "new" ? { title: "", grade: $("#quiz-grade").value || 6, opens: "", closes: "", minutes: 20, status: "draft", started: false, questions: [empty()] } : await getQuiz(Number(id) || 0);
    if (!still()) return;
    if (!quiz) return open("#/quizzes");
    view("quizzes", "edit");
    edit(quiz);
  };
  const readQuiz = () => {
    const f = form.elements, minutes = f.minutes.value.trim();
    return { id: current.id, title: f.title.value, grade: Number(f.grade.value), opens: f.opens.value, closes: f.closes.value, minutes: minutes === "" ? null : Number.isNaN(Number(minutes)) ? minutes : Number(minutes), questions: blocks.map((b) => b.read()) };
  };
  const saveQuiz = async (publish) => {
    const buttons = [$("#quiz-save"), $("#quiz-publish")];
    for (const b of buttons) b.disabled = true;
    said("Saving");
    const at = location.hash;
    try {
      const res = await post("/api/admin/quiz", { ...readQuiz(), ...(publish ? { publish } : {}) }), answer = await res.json();
      if (res.ok && at !== location.hash) tell("Saved"); // another screen is open by now
      else if (res.ok) {
        current.id = answer.id;
        touch(false);
        said("Saved");
        if (publish || current.status === "published") { tell(publish ? "Saved and published" : "Saved"); open("#/quizzes"); } else rename(`#/quizzes/edit/${answer.id}`);
      } else said(answer.error);
    } catch { said(offline); }
    for (const b of buttons) b.disabled = false;
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); saveQuiz(false); });
  $("#quiz-publish").onclick = () => saveQuiz(true);
  $("#quiz-look").onclick = () => preview(readQuiz());
  $("#quiz-add").onclick = () => { blocks.push(block(empty())); arrange(); changed(); blocks.at(-1).box.querySelector("textarea").focus(); };

  // Marks
  const facts = (t) => (t.count ? `Average ${t.average} out of ${t.total} (${Math.round((t.average / t.total) * 100)}%), highest ${t.highest}, lowest ${t.lowest}. ` : "") + `${count(t.count, "mark")}${t.absent ? `, ${t.absent} ${{ quiz: "did not try", paper: "absent", homework: "did not send" }[t.kind]}` : ""}`;
  const loadTests = async () => {
    const grade = $("#marks-grade").value, value = await get(`/api/admin/marks?grade=${grade}`);
    if (grade !== $("#marks-grade").value) return; // another grade was picked meanwhile
    $("#marks-csv").href = `/api/admin/marks.csv?grade=${grade}`;
    $("#paper-new").href = `#/marks/new/${grade}`;
    if (!value) return failed($("#tests"), "the marks");
    fillList($("#tests"), value.tests.map((t) => {
      const li = row(t.name, `${{ quiz: "Quiz", paper: "Paper", homework: "Homework, due" }[t.kind]}${t.kind === "homework" ? "" : ","} ${dayText(t.date)}`, go(t.kind === "paper" ? "See or edit marks" : "See marks", `#/marks/${t.kind}/${t.id}`), ...(t.kind === "paper" ? [more(`More for ${t.name}`, [sure("Delete", `Delete "${t.name}"?`, "Yes, delete it", "/api/admin/paper-remove", { id: t.id }, loadTests, { more: "The marks in it are deleted too." })])] : []));
      li.firstChild.append(make("span", facts(t)));
      return li;
    }), "No marks for this grade yet. Press Add a paper test, or publish a quiz.");
  };
  const openSheet = async (query, still) => {
    const res = await api(`/api/admin/mark-sheet?${query}`).catch(() => null);
    if (!still()) return;
    if (!res?.ok) { tell(res ? (await res.json()).error : offline, true); return open("#/marks"); }
    const { test, rows } = await res.json(), box = $("#sheet"), title = make("h1", test.name || `New paper test, Grade ${test.grade}`), list = make("ul", "", "rows");
    title.tabIndex = -1;
    box.replaceChildren(title);
    if (test.count) box.append(make("p", facts(test)));
    if (test.kind !== "paper") {
      box.append(list);
      const words = { mark: (s) => `${s.mark} out of ${test.total}`, absent: () => (test.kind === "quiz" ? "Did not try" : "Did not send"), later: () => "Joined the class later" };
      fillList(list, rows.map((s) => { const li = row(s.name, phoneText(s.phone)); li.append(chip((words[s.state] || (() => (test.kind === "quiz" ? "Not finished yet" : "No mark yet")))(s), s.state === "mark" ? "done" : s.state === "absent" ? "bad" : s.state === "later" ? "" : "late")); return li; }), "No students are enrolled in this grade yet.", { hint: "Search by name or number" });
    } else {
      const sheet = make("form"), about = make("div", "", "edit plate");
      sheet.noValidate = true;
      sheet.dataset.keep = "";
      about.append(group("About the test", input("name", "Name", { maxLength: 100, value: test.name, placeholder: "Term test 1" }), input("date", "Date", { type: "date", value: test.date }), input("total", "Total marks", { inputMode: "decimal", maxLength: 7, value: test.total, placeholder: "100" })));
      const lines = [], marks = rows.map((s) => {
        const li = row(s.name, phoneText(s.phone)), mark = document.createElement("input"), away = make("label", "", "check"), off = document.createElement("input");
        Object.assign(mark, { type: "text", inputMode: "decimal", maxLength: 7, value: s.mark ?? "", placeholder: "Mark", autocomplete: "off", disabled: s.state === "absent" });
        mark.setAttribute("aria-label", `Mark for ${s.name}`);
        Object.assign(off, { type: "checkbox", checked: s.state === "absent" });
        off.setAttribute("aria-label", `${s.name} was absent`);
        off.onchange = () => { mark.disabled = off.checked; if (off.checked) mark.value = ""; };
        away.append(off, "Absent");
        li.append(mark, away);
        lines.push(li);
        return () => ({ student: s.id, mark: off.checked ? "absent" : mark.value.trim() === "" ? "" : Number(mark.value) });
      });
      const acts = make("div", "", "acts save-bar"), save = make("button", "Save marks", "yes"), told = make("span");
      told.setAttribute("role", "status");
      acts.append(save, told);
      sheet.append(about, list, acts);
      fillList(list, lines, "No students are enrolled in this grade yet.", { hint: "Search by name or number" });
      sheet.addEventListener("input", () => (told.textContent = ""));
      sheet.addEventListener("submit", async (e) => {
        e.preventDefault();
        save.disabled = true;
        told.textContent = "Saving";
        try {
          const at = location.hash, f = sheet.elements, r = await post("/api/admin/paper", { id: test.id, grade: test.grade, name: f.name.value, date: f.date.value, total: Number(f.total.value), marks: marks.map((read) => read()) }), answer = await r.json();
          if (r.ok && at !== location.hash) tell("Saved"); // another screen is open by now
          else if (r.ok) { test.id = answer.id; title.textContent = f.name.value; touch(false); rename(`#/marks/paper/${answer.id}`); tell("Saved"); }
          told.textContent = r.ok ? "Saved" : answer.error;
        } catch { told.textContent = offline; }
        save.disabled = false;
      });
      box.append(sheet);
    }
  };
  $("#marks-grade").addEventListener("change", loadTests);
  openers.marks = async ([what, id], still) => {
    view("marks", what ? "sheet" : "list");
    if (!what) return loadTests();
    $("#sheet").replaceChildren();
    return openSheet(what === "new" ? `grade=${Number(id) || 6}` : `kind=${encodeURIComponent(what)}&id=${Number(id) || 0}`, still);
  };
}
