// The graph of one grade's marks, on the Marks page and small on the student's first page.
const MarksGraph = (() => {
  const el = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
  const day = (date, more = {}) => dateText(date, { day: "numeric", month: "short", ...more });
  const percent = (m) => Math.round((m.mark / m.total) * 100);
  const svg = (tag, more, text) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(more)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
  // The last marks as one line, in the order they came. The Marks page also has them as a list.
  const draw = (marks, { most = 20, h = 230 } = {}) => {
    const list = marks.filter((m) => m.mark !== null).slice(-most), box = el("div", "graph"), tip = el("p", "tip");
    if (list.length < 2) return el("p", "soft", t("The graph starts when there are two marks."));
    tip.setAttribute("role", "status");
    const rest = t("{n} tests. Touch a point to see it.", { n: list.length });
    const drawing = () => {
      const w = Math.max(220, box.clientWidth || 600), left = 46, right = 50, top = 16, bottom = 30;
      const x = (i) => left + (i * (w - left - right)) / (list.length - 1), y = (p) => top + ((100 - p) * (h - top - bottom)) / 100;
      const pic = svg("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": t("Marks from {n}% to {n2}%. The list below has every mark.", { n: percent(list[0]), n2: percent(list.at(-1)) }) });
      for (const p of [0, 50, 100]) pic.append(svg("line", { x1: left, x2: w - right, y1: y(p), y2: y(p), class: "grid" }), svg("text", { x: left - 8, y: y(p) + 5, "text-anchor": "end" }, `${p}%`));
      pic.append(svg("text", { x: left, y: h - 6 }, day(list[0].date)), svg("text", { x: w - right, y: h - 6, "text-anchor": "end" }, day(list.at(-1).date)));
      pic.append(svg("polyline", { points: list.map((m, i) => `${x(i)},${y(percent(m))}`).join(" "), class: "line" }));
      const dots = list.map((m, i) => svg("circle", { cx: x(i), cy: y(percent(m)), r: 5 }));
      pic.append(...dots, svg("text", { x: x(list.length - 1) + 10, y: y(percent(list.at(-1))) + 5, class: "last" }, `${percent(list.at(-1))}%`));
      const wide = (w - left - right) / (list.length - 1);
      list.forEach((m, i) => {
        const hit = svg("rect", { x: x(i) - wide / 2, y: 0, width: wide, height: h, class: "hit" });
        const on = () => { dots.forEach((d, j) => d.setAttribute("r", i === j ? 8 : 5)); tip.textContent = `${m.name}, ${day(m.date)}: ${t("{n} out of {n2}", { n: m.mark, n2: m.total })} (${percent(m)}%)`; };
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
  return { draw, day };
})();
