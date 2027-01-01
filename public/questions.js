// One student's questions to sir, and the ones sir shared with the grade.
{
  const $ = (q) => document.querySelector(q);
  const { el, when, maths } = QuizTools;
  const student = Number(new URLSearchParams(location.search).get("student")) || null;
  let who = null;

  const words = (text, before) => { const p = el("p", before ? "why text" : "text"); if (before) p.append(el("b", "", before)); p.append(maths(text)); return p; };
  const photo = (q, of) => {
    const a = el("a", "whole"), img = el("img");
    a.href = img.src = `api/question/photo?id=${q.id}&of=${of}&student=${who.id}`;
    a.target = "_blank";
    img.alt = of === "answer" ? t("Photo in the answer. Opens large.") : t("Photo in the question. Opens large.");
    a.append(img);
    return a;
  };
  const card = (q, mine) => {
    const box = el("article", "panel"), top = el("p", "row");
    top.append(el("span", "soft", `${t("Grade {n}", { n: q.grade })}${mine ? `, ${when(q.created)}` : ""}`), ...(mine ? [el("span", q.answered ? "tag done" : "tag", q.answered ? t("Answered") : t("New"))] : []));
    box.append(top, words(q.text));
    if (mine && q.photo) box.append(photo(q, "question"));
    if (q.answered) { box.append(words(q.answer, t("Sir says:") + " ")); if (q.picture) box.append(photo(q, "answer")); }
    if (mine && q.shared) box.append(el("p", "soft", t("Sir shared this with the grade, without your name or photo.")));
    return box;
  };

  const form = $("#ask-sir"), files = PhotoTools.chooser({ photoText: t("Add a photo (optional)") });
  const grade = el("select"), text = el("textarea"), send = el("button", "btn", t("Send question")), said = el("p", "problem");
  const field = (name, input) => { const l = el("label", "field", name); l.append(input); return l; };
  const gradeField = field(t("Grade"), grade);
  text.maxLength = 1000;
  said.setAttribute("role", "alert");
  form.append(el("h2", "", t("Ask a question")), gradeField, field(t("Your question"), text), files.box, said, send);
  addEventListener("beforeunload", (e) => { if (text.value.trim() || !files.empty) e.preventDefault(); });
  form.addEventListener("input", () => (said.textContent = ""));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    send.disabled = true;
    said.textContent = "";
    try {
      const res = await fetch("api/question", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: who.id, grade: Number(grade.value), text: text.value, ...(await files.value()) }) }), answer = await res.json();
      if (!res.ok) throw new Error(answer.error);
      text.value = "";
      files.clear();
      await load();
      $("#say").textContent = t("Your question is sent. The answer will show here.");
    } catch (err) { said.textContent = err instanceof TypeError || err instanceof SyntaxError ? t("The connection dropped. Check your internet and try again.") : err.message; }
    send.disabled = false;
  });

  const load = async () => {
    try {
      const res = await fetch(`api/questions${student ? `?student=${student}` : ""}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      who = value.student;
      $("#hello").textContent = t("Questions of {name}", { name: who.name });
      const chosen = grade.value;
      grade.replaceChildren(...value.grades.map((g) => new Option(t("Grade {n}", { n: g }), g)));
      if (value.grades.includes(Number(chosen))) grade.value = chosen;
      gradeField.hidden = value.grades.length < 2;
      form.hidden = !value.grades.length;
      const none = !value.mine.length && !value.shared.length, me = none ? await Student.ready : null;
      if (!value.grades.length && !none) $("#say").textContent = t("Enrol in a class first, on the My classes page. Then you can ask questions.");
      const write = el("button", "go", t("Ask a question"));
      write.type = "button";
      write.onclick = () => text.focus();
      if (none) $("#questions").replaceChildren(value.grades.length
        ? Student.empty(me, t("No questions yet"), t("Ask sir about anything you do not understand. The answer shows here."), write)
        : Student.empty(me, t("No questions yet"), t("Enrol in a class first. Then you can ask sir questions here."), Student.go(t("See my classes"), `my-classes.html?student=${who.id}`, true)));
      else $("#questions").replaceChildren(
        ...(value.mine.length ? [el("h2", "part", t("My questions")), ...value.mine.map((q) => card(q, true))] : []),
        ...(value.shared.length ? [el("h2", "part", t("Shared with the grade")), ...value.shared.map((q) => card(q, false))] : [])
      );
    } catch { $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  };
  load();
}
