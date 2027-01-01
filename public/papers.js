// Past papers. Everyone sees the open ones. A student who is logged in also sees the ones for their grades.
{
  const $ = (q) => document.querySelector(q);
  const { el } = QuizTools;
  const student = Number(new URLSearchParams(location.search).get("student")) || null;
  const terms = { 1: t("Term 1"), 2: t("Term 2"), 3: t("Term 3"), ol: t("O/L") };
  let papers = [], who = null;

  const link = (p, text, scheme) => {
    const a = el("a", scheme ? "" : "go", text);
    a.href = `api/papers/open?id=${p.id}${scheme ? "&of=scheme" : ""}${who ? `&student=${who.id}` : ""}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.setAttribute("aria-label", `${text}, ${p.title}`);
    return a;
  };
  const card = (p) => {
    const li = el("li"), about = el("div"), acts = el("div", "acts");
    about.append(el("b", "", p.title), el("span", "", `${p.year}, ${terms[p.term]}, ${t("Grade {n}", { n: p.grades.join(", ") })}`));
    if (p.lessons.length) about.append(el("span", "", t("Lessons: {list}", { list: p.lessons.join(", ") })));
    acts.append(link(p, p.pdf ? t("Download paper") : t("Open paper")));
    if (p.scheme?.open) acts.append(link(p, t("Marking scheme"), true));
    else if (p.scheme) acts.append(el("span", "soft", t("Marking scheme opens on {date}", { date: dateText(p.scheme.from, { day: "numeric", month: "long", year: "numeric" }) })));
    li.append(about, acts);
    return li;
  };
  const draw = () => {
    const words = $("#find").value.toLowerCase().split(/\s+/).filter(Boolean), grade = Number($("#grade").value), year = Number($("#year").value), lesson = $("#lesson").value;
    const list = papers.filter((p) => {
      const all = `${p.title} ${p.year} ${terms[p.term]} ${p.lessons.join(" ")} ${p.grades.map((g) => `grade ${g} ${t("Grade {n}", { n: g })}`).join(" ")}`.toLowerCase();
      return words.every((w) => all.includes(w)) && (!grade || p.grades.includes(grade)) && (!year || p.year === year) && (!lesson || p.lessons.some((l) => l.toLowerCase() === lesson));
    });
    $("#count").textContent = papers.length ? list.length === 1 ? t("1 paper") : t("{n} papers", { n: list.length }) : "";
    $("#papers").replaceChildren(...(list.length ? list.map(card) : [el("li", "", papers.length ? t("No papers match. Change the search or the filters.") : t("No papers here yet."))]));
  };
  $("#filters").addEventListener("input", draw);
  $("#filters").addEventListener("submit", (e) => e.preventDefault());

  (async () => {
    try {
      const res = await fetch(`api/papers${student ? `?student=${student}` : ""}`), value = await res.json();
      if (!res.ok) { $("#say").textContent = value.error; return; }
      ({ papers, student: who } = value);
      if (who) $("#who").textContent = t("For {name}", { name: who.name });
      $("#login").hidden = Boolean(who);
      if (who && !papers.length) {
        const me = await Student.ready;
        $("#panel").replaceWith(Student.empty(me, t("No past papers yet"), t("When sir adds past papers, you can open them here."), Student.go(t("See my classes"), `my-classes.html?student=${who.id}`, true)));
        return;
      }
      $("#grade").append(...[...new Set(papers.flatMap((p) => p.grades))].sort((a, b) => a - b).map((g) => new Option(t("Grade {n}", { n: g }), g)));
      $("#year").append(...[...new Set(papers.map((p) => p.year))].map((y) => new Option(y)));
      // "algebra" and "Algebra" are one lesson
      const lessons = new Map(papers.flatMap((p) => p.lessons).map((l) => [l.toLowerCase(), l]));
      $("#lesson").append(...[...lessons].sort((a, b) => a[0].localeCompare(b[0])).map(([value, text]) => new Option(text, value)));
      const asked = new URLSearchParams(location.search).get("grade"); // the link on a grade's page
      if ([...$("#grade").options].some((o) => o.value === asked)) $("#grade").value = asked;
      $("#panel").hidden = false;
      draw();
    } catch { $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  })();
}
