// Past papers. Everyone sees the open ones. A student who is logged in also sees the ones for their grades. The server decides which papers are sent.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, icon, face, colour } = Shell;
  const student = Number(new URLSearchParams(location.search).get("student")) || null;
  const terms = { 1: t("Term 1"), 2: t("Term 2"), 3: t("Term 3"), ol: t("O/L") };
  let papers = [], who = null, me = null, grade = 0;

  const link = (p, text, picture, scheme) => {
    const a = make("a", "", scheme ? "line" : "go");
    a.href = `api/papers/open?id=${p.id}${scheme ? "&of=scheme" : ""}${who ? `&student=${who.id}` : ""}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.append(icon(picture), make("span", text));
    a.setAttribute("aria-label", `${text}, ${p.title}`);
    return a;
  };
  const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
  // A paper for more than one grade has the colour of the chosen grade, or of the student's own grade, or of its first one
  const mainGrade = (p) => [grade, ...(me?.grades || [])].find((g) => p.grades.includes(g)) || p.grades[0];
  const card = (p) => {
    const li = make("li", "", "card paper"), top = make("div", "", "banner"), info = make("div", "", "info"), tags = make("div", "", "tags"), acts = make("div", "", "paper-acts"), g = mainGrade(p);
    li.style.setProperty("--c", colour(g));
    top.append(make("p", p.year, "year"), face(g));
    tags.append(make("span", terms[p.term], "tag"), ...p.grades.map((n) => make("span", t("Grade {n}", { n }), "tag")));
    info.append(make("h2", p.title), tags);
    if (p.lessons.length) info.append(make("p", t(p.lessons.length === 1 ? "Lesson: {list}" : "Lessons: {list}", { list: p.lessons.join(", ") })));
    info.append(make("p", p.pdf ? ["PDF", p.size && sizeText(p.size)].filter(Boolean).join(", ") : t("Link")));
    acts.append(p.pdf ? link(p, t("Download paper"), "download") : link(p, t("Open paper"), "web"));
    if (p.scheme?.open) acts.append(link(p, t("Marking scheme"), p.scheme.pdf ? "download" : "web", true));
    else if (p.scheme) acts.append(make("p", t("Marking scheme opens on {date}", { date: dateText(p.scheme.from, { day: "numeric", month: "long", year: "numeric" }) })));
    info.append(acts);
    li.append(top, info);
    return li;
  };

  const draw = () => {
    const words = $("#find").value.toLowerCase().split(/\s+/).filter(Boolean), year = Number($("#year").value), lesson = $("#lesson").value;
    const list = papers.filter((p) => {
      const all = `${p.title} ${p.year} ${terms[p.term]} ${p.lessons.join(" ")} ${p.grades.map((g) => `grade ${g} ${t("Grade {n}", { n: g })}`).join(" ")}`.toLowerCase();
      return words.every((w) => all.includes(w)) && (!grade || p.grades.includes(grade)) && (!year || p.year === year) && (!lesson || p.lessons.some((l) => l.toLowerCase() === lesson));
    });
    for (const b of $("#paper-grades").children) b.setAttribute("aria-pressed", Number(b.value) === grade);
    $("#clear").hidden = !(words.length || grade || year || lesson);
    $("#count").textContent = list.length === 1 ? t("1 paper") : t("{n} papers", { n: list.length });
    if (!list.length) return $("#papers").replaceChildren(Student.empty(me, t("No papers match"), t("Try another word or grade, or see all the papers again."), button(t("Clear filters"), clear, "go")));
    const grid = make("ul", "", "paper-grid");
    grid.append(...list.map(card));
    $("#papers").replaceChildren(grid);
  };
  const clear = () => {
    grade = 0;
    $("#filters").reset();
    draw();
    $("#find").focus({ preventScroll: true }); // the pressed button is gone
  };
  const pick = (g) => {
    const b = button(g ? t("Grade {n}", { n: g }) : t("All"), () => { grade = g; draw(); });
    b.value = g;
    if (g) b.style.setProperty("--c", colour(g));
    return b;
  };
  // Year and Lesson show only when there is something to choose
  const fill = (select, options) => { select.append(...options); select.hidden = options.length < 2; };

  $("#search").prepend(icon("search"));
  $("#locked").prepend(icon("lock"));
  $("#clear").onclick = clear;
  $("#filters").addEventListener("input", draw);
  $("#filters").addEventListener("submit", (e) => e.preventDefault());

  (async () => {
    try {
      const res = await fetch(`api/papers${student ? `?student=${student}` : ""}`), value = await res.json();
      if (!res.ok) { $("#say").textContent = value.error; return; }
      ({ papers, student: who } = value);
      if (who) { $("#who").textContent = t("For {name}", { name: who.name }); me = await Student.ready; }
      $("#locked").hidden = !value.locked;
      if (!papers.length) {
        $("#papers").replaceChildren(who
          ? Student.empty(me, t("No past papers yet"), t("When sir adds past papers, you can open them here."), Student.go(t("See my classes"), `my-classes.html?student=${who.id}`, true))
          : Student.empty(null, t("No past papers yet"), t("Past papers will be added here soon."), Student.go(t("All classes"), "courses.html", true)));
        return;
      }
      $("#paper-grades").append(...[0, 6, 7, 8, 9, 10, 11].map(pick));
      fill($("#year"), [...new Set(papers.map((p) => p.year))].map((y) => new Option(y)));
      // "algebra" and "Algebra" are one lesson
      const lessons = new Map(papers.flatMap((p) => p.lessons).map((l) => [l.toLowerCase(), l]));
      fill($("#lesson"), [...lessons].sort((a, b) => a[0].localeCompare(b[0])).map(([key, text]) => new Option(text, key)));
      const asked = Number(new URLSearchParams(location.search).get("grade")); // the link on a grade's page
      if (papers.some((p) => p.grades.includes(asked))) grade = asked;
      $("#filters").hidden = false;
      draw();
      // On a phone the row of grades is wider than the screen
      const row = $("#paper-grades"), chosen = row.querySelector('[aria-pressed="true"]');
      if (grade) row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
    } catch { $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  })();
}
