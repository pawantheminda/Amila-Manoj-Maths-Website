// One student's own marks, with a graph for each grade.
{
  const $ = (q) => document.querySelector(q);
  const { el } = QuizTools;
  const student = Number(new URLSearchParams(location.search).get("student")) || null;
  const { draw, day } = MarksGraph;

  const load = async () => {
    try {
      const res = await fetch(`api/marks${student ? `?student=${student}` : ""}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      $("#hello").textContent = t("Marks of {name}", { name: value.student.name });
      const grades = [...new Set(value.marks.map((m) => m.grade))].sort((a, b) => a - b);
      if (!grades.length) {
        const me = await Student.ready;
        $("#marks").replaceChildren(Student.empty(me, t("No marks yet"), t("After a quiz, marked homework or a test, your marks show here."), Student.go(t("See my quizzes"), `quiz.html?student=${value.student.id}`, true)));
        return;
      }
      $("#marks").replaceChildren(...grades.map((g) => {
        const mine = value.marks.filter((m) => m.grade === g), part = el("section", "panel"), list = el("ul");
        list.append(...[...mine].reverse().map((m) => {
          const li = el("li"), name = el("div");
          name.append(el("b", "", m.name), el("span", "", `${{ quiz: t("Quiz"), paper: t("Paper"), homework: t("Homework") }[m.kind]}, ${day(m.date, { year: "numeric" })}`));
          li.append(name, el("strong", "", m.mark === null ? t("Absent") : t("{n} out of {n2}", { n: m.mark, n2: m.total })));
          if (m.kind !== "paper") { const a = el("a", "", m.kind === "quiz" ? t("Open quiz") : t("Open homework")); a.href = `${m.kind}.html?id=${m.id}&student=${value.student.id}`; li.append(a); }
          return li;
        }));
        part.append(el("h2", "", t("Grade {n}", { n: g })), draw(mine), list);
        return part;
      }));
    } catch { $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  };
  load();
}
