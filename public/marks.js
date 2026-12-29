// One student's own marks, with a graph for each grade.
{
  const $ = (q) => document.querySelector(q);
  const { el } = QuizTools;
  const student = Number(new URLSearchParams(location.search).get("student")) || null;
  const day = (date, more = {}) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...more });
  const percent = (m) => Math.round((m.mark / m.total) * 100);
  const svg = (tag, more, text) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(more)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };

  // The last 20 marks as one line, in the order they came. The list below has the same numbers.
  const graph = (marks) => {
    const list = marks.filter((m) => m.mark !== null).slice(-20), box = el("div", "graph"), tip = el("p", "tip");
    if (list.length < 2) return el("p", "soft", "The graph starts when there are two marks.");
    tip.setAttribute("role", "status");
    const rest = `${list.length} tests. Touch a point to see it.`;
    const drawing = () => {
      const w = Math.max(260, box.clientWidth || 600), h = 230, left = 46, right = 50, top = 16, bottom = 30;
      const x = (i) => left + (i * (w - left - right)) / (list.length - 1), y = (p) => top + ((100 - p) * (h - top - bottom)) / 100;
      const pic = svg("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": `Marks from ${percent(list[0])}% to ${percent(list.at(-1))}%. The list below has every mark.` });
      for (const p of [0, 50, 100]) pic.append(svg("line", { x1: left, x2: w - right, y1: y(p), y2: y(p), class: "grid" }), svg("text", { x: left - 8, y: y(p) + 5, "text-anchor": "end" }, `${p}%`));
      pic.append(svg("text", { x: left, y: h - 6 }, day(list[0].date)), svg("text", { x: w - right, y: h - 6, "text-anchor": "end" }, day(list.at(-1).date)));
      pic.append(svg("polyline", { points: list.map((m, i) => `${x(i)},${y(percent(m))}`).join(" "), class: "line" }));
      const dots = list.map((m, i) => svg("circle", { cx: x(i), cy: y(percent(m)), r: 5 }));
      pic.append(...dots, svg("text", { x: x(list.length - 1) + 10, y: y(percent(list.at(-1))) + 5, class: "last" }, `${percent(list.at(-1))}%`));
      const wide = (w - left - right) / (list.length - 1);
      list.forEach((m, i) => {
        const hit = svg("rect", { x: x(i) - wide / 2, y: 0, width: wide, height: h, class: "hit" });
        const on = () => { dots.forEach((d, j) => d.setAttribute("r", i === j ? 8 : 5)); tip.textContent = `${m.name}, ${day(m.date)}: ${m.mark} out of ${m.total} (${percent(m)}%)`; };
        hit.addEventListener("pointerenter", on);
        hit.addEventListener("click", on);
        pic.append(hit);
      });
      pic.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { dots.forEach((d) => d.setAttribute("r", 5)); tip.textContent = rest; } });
      tip.textContent = rest;
      box.replaceChildren(pic, tip);
    };
    let last = 0;
    new ResizeObserver(() => { if (box.clientWidth !== last) { last = box.clientWidth; drawing(); } }).observe(box);
    return box;
  };

  const load = async () => {
    try {
      const res = await fetch(`api/marks${student ? `?student=${student}` : ""}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      $("#hello").textContent = `Marks of ${value.student.name}`;
      const grades = [...new Set(value.marks.map((m) => m.grade))].sort((a, b) => a - b);
      if (!grades.length) $("#say").textContent = "No marks yet. They show here after a quiz, when sir marks your homework, or when sir adds the marks of a test.";
      $("#marks").replaceChildren(...grades.map((g) => {
        const mine = value.marks.filter((m) => m.grade === g), part = el("section", "panel"), list = el("ul");
        list.append(...[...mine].reverse().map((m) => {
          const li = el("li"), name = el("div");
          name.append(el("b", "", m.name), el("span", "", `${{ quiz: "Quiz", paper: "Paper", homework: "Homework" }[m.kind]}, ${day(m.date, { year: "numeric" })}`));
          li.append(name, el("strong", "", m.mark === null ? "Absent" : `${m.mark} out of ${m.total}`));
          if (m.kind !== "paper") { const a = el("a", "", `Open ${m.kind}`); a.href = `${m.kind}.html?id=${m.id}&student=${value.student.id}`; li.append(a); }
          return li;
        }));
        part.append(el("h2", "", `Grade ${g}`), graph(mine), list);
        return part;
      }));
    } catch { $("#say").textContent = "This page did not load. Check your internet and refresh."; }
  };
  load();
}
