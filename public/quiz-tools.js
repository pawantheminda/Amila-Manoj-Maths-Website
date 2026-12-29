// Shared by the quiz pages and sir's page: shows simple typed maths, and draws one question.
// Typing: 3/4 or [x+1/2] is a fraction, x^2 or x^(n+1) a power, sqrt(50) or √50 a root, cbrt(8) a cube root, 90 deg is 90°, pi is π.
const QuizTools = (() => {
  const PAIRS = { "(": ")", "[": "]" };
  // Where the bracket that opens at i is closed, or -1. slash gets the place of the first / that is not inside other brackets.
  const closing = (s, i) => {
    const stack = [];
    let slash = -1;
    for (let j = i; j < s.length; j++) {
      if (PAIRS[s[j]]) stack.push(PAIRS[s[j]]);
      else if (s[j] === stack.at(-1)) { stack.pop(); if (!stack.length) return { end: j, slash }; }
      else if (s[j] === "/" && stack.length === 1 && slash < 0) slash = j;
    }
    return { end: -1, slash };
  };
  // Text becomes a list of strings and { frac: [top, bottom] }, { sup: list }, { root: list, cube }
  const tree = (s, depth = 0) => {
    const out = [];
    const text = (t) => { if (typeof out.at(-1) === "string") out[out.length - 1] += t; else out.push(t); };
    for (let i = 0; i < s.length;) {
      const rest = s.slice(i), before = s[i - 1] || "";
      let m;
      if (depth < 8) {
        if (s[i] === "[") {
          const { end, slash } = closing(s, i);
          if (end > 0 && slash > i + 1 && slash < end - 1) { out.push({ frac: [tree(s.slice(i + 1, slash), depth + 1), tree(s.slice(slash + 1, end), depth + 1)] }); i = end + 1; continue; }
        }
        if ((m = /^(sqrt|cbrt|√|∛)\s*(\()?/i.exec(rest)) && !(/[a-z]/i.test(before) && /[a-z]/i.test(rest[0]))) {
          const cube = /^(cbrt|∛)/i.test(rest);
          if (m[2]) {
            const open = i + m[0].length - 1, { end } = closing(s, open);
            if (end > open + 1) { out.push({ root: tree(s.slice(open + 1, end), depth + 1), cube }); i = end + 1; continue; }
          } else if ((m = /^(√|∛)(\d+(?:\.\d+)?|[a-z])/i.exec(rest))) { out.push({ root: [m[2]], cube }); i += m[0].length; continue; }
        }
        if (s[i] === "^" && /\S/.test(before)) {
          if (rest[1] === "(") {
            const { end } = closing(s, i + 1);
            if (end > i + 2) { out.push({ sup: tree(s.slice(i + 2, end), depth + 1) }); i = end + 1; continue; }
          } else if ((m = /^\^([-−+]?\d+(?:\.\d+)?|[-−+]?[a-zπ])/i.exec(rest))) { out.push({ sup: [m[1]] }); i += m[0].length; continue; }
        }
        // Plain numbers like 3/4, but not a date like 1/2/2027
        if (!/[\d/.]/.test(before) && (m = /^(\d+)\/(\d+)(?![\d/])/.exec(rest))) { out.push({ frac: [[m[1]], [m[2]]] }); i += m[0].length; continue; }
      }
      if (!/[a-z]/i.test(before) && (m = /^pi(?![a-z])/i.exec(rest))) { text("π"); i += 2; continue; }
      if (/\d\s*$/.test(s.slice(0, i)) && (m = /^\s*deg(?:rees?)?(?![a-z])/i.exec(rest))) { text("°"); i += m[0].length; continue; }
      const char = String.fromCodePoint(s.codePointAt(i));
      text(char);
      i += char.length;
    }
    return out;
  };
  const el = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  // Builds elements, never HTML from text, so nothing typed can run on the page. The hidden words are for screen readers.
  const maths = (s) => {
    const build = (list) => {
      const box = document.createDocumentFragment();
      for (const x of list) {
        if (typeof x === "string") { box.append(x); continue; }
        if (x.frac) {
          const f = el("span", "frac"), [top, bottom] = [el("span"), el("span")];
          top.append(build(x.frac[0]));
          bottom.append(build(x.frac[1]));
          f.append(top, el("span", "heard", " over "), bottom);
          box.append(f);
        } else if (x.sup) {
          const p = el("sup");
          p.append(el("span", "heard", " to the power "), build(x.sup));
          box.append(p);
        } else {
          const r = el("span", "root"), inside = el("span");
          inside.append(build(x.root));
          if (x.cube) r.append(el("sup", "", "3"));
          r.append(el("span", "sign", "√"), inside);
          box.append(r);
        }
      }
      return box;
    };
    return build(tree(s));
  };
  // q is a question. With correct in it, the answers are shown and cannot be picked.
  const draw = (q, n, { picked, pick, picture, name = `q${n}` } = {}) => {
    const box = el("fieldset", "ask"), title = el("legend"), done = q.correct !== undefined;
    title.append(el("b", "", `Question ${n}`), el("span", "", `${q.marks} ${q.marks === 1 ? "mark" : "marks"}`));
    box.append(title);
    if (q.text) { const p = el("p", "words"); p.append(maths(q.text)); box.append(p); }
    if (q.picture && picture) { const img = el("img"); img.src = picture; img.alt = `Picture for question ${n}`; box.append(img); }
    q.answers.forEach((a, i) => {
      const label = el("label", "pick"), radio = el("input"), words = el("span");
      Object.assign(radio, { type: "radio", name, checked: picked === i, disabled: done });
      if (pick) radio.addEventListener("change", () => pick(i));
      words.append(maths(a));
      label.append(radio, words);
      if (done && i === q.correct) { label.classList.add("right"); label.append(el("b", "", picked === i ? "✓ Your answer, correct" : "✓ Correct answer")); }
      else if (done && picked === i) { label.classList.add("wrong"); label.append(el("b", "", "✗ Your answer")); }
      box.append(label);
    });
    if (done && picked === undefined) box.append(el("p", "soft", "You did not answer this."));
    if (done && q.explanation) { const p = el("p", "why"); p.append(el("b", "", "Why: "), maths(q.explanation)); box.append(p); }
    return box;
  };
  // Sri Lanka time, whatever the phone is set to
  const when = (ms) => {
    const d = new Date(ms + 330 * 60_000), h = d.getUTCHours();
    return `${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}, ${h % 12 || 12}.${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  return { tree, maths, draw, when, el };
})();
