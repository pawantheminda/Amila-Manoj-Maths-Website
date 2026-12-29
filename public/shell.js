// Shared by the student pages and the admin page: the grade colours and shapes, icons, "more" menus, and boxes that ask first.
const Shell = (() => {
  // The same shapes as on the home page. eyes is where each one looks.
  const SHAPES = {
    6: { dark: "#0B8372", light: "#A9E8DA", eyes: [3, 1], mouth: "M-14 -6 Q0 10 14 -6", points: "-35,60.6 -70,0 -35,-60.6 35,-60.6 70,0 35,60.6" },
    7: { dark: "#7A50DB", light: "#D9CBFF", eyes: [3, -2], mouth: "M-12 -4 Q0 6 12 -4", points: "-30.4,63.1 -68.2,15.6 -54.7,-43.6 0,-70 54.7,-43.6 68.2,15.6 30.4,63.1" },
    8: { dark: "#2F57EF", light: "#C3D1FF", eyes: [3, -3], mouth: "M-13 -7 Q0 14 13 -7 Z", points: "-26.8,64.7 -64.7,26.8 -64.7,-26.8 -26.8,-64.7 26.8,-64.7 64.7,-26.8 64.7,26.8 26.8,64.7" },
    9: { dark: "#BF540B", light: "#FFD3A8", eyes: [-3, 2], mouth: "M-14 -5 Q2 9 14 -8", points: "-23.9,65.8 -60.6,35 -68.9,-12.2 -45,-53.6 0,-70 45,-53.6 68.9,-12.2 60.6,35 23.9,65.8" },
    10: { dark: "#CF3F58", light: "#FFC4CD", eyes: [-3, 0], mouth: "M-13 -7 Q0 14 13 -7 Z", points: "-21.6,66.6 -56.6,41.1 -70,0 -56.6,-41.1 -21.6,-66.6 21.6,-66.6 56.6,-41.1 70,0 56.6,41.1 21.6,66.6" },
    11: { dark: "#A8348D", light: "#F8C3EA", eyes: [-3, -3], mouth: "M-13 -6 Q0 8 13 -6", points: "-19.7,67.2 -52.9,45.8 -69.3,10 -63.7,-29.1 -37.8,-58.9 0,-70 37.8,-58.9 63.7,-29.1 69.3,10 52.9,45.8 19.7,67.2" }
  };
  const ICONS = {
    home: "M3 11 L12 3 L21 11 M5.5 9.5 V20 H18.5 V9.5",
    classes: "M4 6 H20 V20 H4 Z M4 10.5 H20 M8 3 V7 M16 3 V7",
    homework: "M5 4 H15 V20 H5 Z M8 8.5 H12 M8 12 H12 M18 5 H21 V16 L19.5 19.5 L18 16 Z",
    quizzes: "M5 3 H19 V21 H5 Z M8.5 8.5 L10 10 L12.5 7 M15 9 H16 M8.5 15 L10 16.5 L12.5 13.5 M15 15.5 H16",
    marks: "M3 20 H21 M6 20 V12 M11 20 V5 M16 20 V9",
    questions: "M3 4 H21 V17 H12 L7 21 V17 H3 Z M9.5 8.8 C9.5 6 14.5 6 14.5 8.8 C14.5 10.6 12 10.4 12 12 M12 14.2 V14.4",
    papers: "M5 3 H14 L19 8 V21 H5 Z M14 3 V8 H19 M12 11 V17 M9.5 14.8 L12 17.3 L14.5 14.8",
    report: "M5 3 H19 V21 H5 Z M8.5 8 H15.5 M8.5 12 H15.5 M8.5 16 H12",
    students: "M9 11 A3.5 3.5 0 1 0 9 4 A3.5 3.5 0 0 0 9 11 Z M2.5 20 C2.5 12.5 15.5 12.5 15.5 20 M15.5 4.5 A3.5 3.5 0 0 1 15.5 11 M18 14.5 C20.5 15.5 21.5 17.5 21.5 20",
    payments: "M3 6 H21 V18 H3 Z M3 10 H21 M6.5 14.5 H11",
    messages: "M3 5 H21 V19 H3 Z M3 6 L12 13 L21 6",
    assistants: "M10 11 A3.5 3.5 0 1 0 10 4 A3.5 3.5 0 0 0 10 11 Z M3 20 C3 12.5 17 12.5 17 20 M19 6 V12 M16 9 H22",
    settings: "M3 7 H13 M19 7 H21 M3 17 H5 M11 17 H21 M16 10 A3 3 0 1 0 16 4 A3 3 0 0 0 16 10 Z M8 20 A3 3 0 1 0 8 14 A3 3 0 0 0 8 20 Z",
    web: "M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z M3 12 H21 M12 3 C7 8 7 16 12 21 M12 3 C17 8 17 16 12 21",
    more: "M5 12 H5.01 M12 12 H12.01 M19 12 H19.01"
  };
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const button = (text, click, cls) => { const b = make("button", text, cls); b.type = "button"; b.onclick = click; return b; };
  const drawn = (html) => { const box = document.createElement("template"); box.innerHTML = html; return box.content.firstElementChild; }; // only for the drawings above, never for typed text
  const face = (grade, cls = "face") => {
    const s = SHAPES[grade] || { ...SHAPES[6], light: "#C9C2FF" }, [x, y] = s.eyes, fill = s.mouth.endsWith("Z") ? "#1B1A4B" : "none";
    const eye = (cx, r, colour, dx = 0, dy = 0) => `<circle cx="${cx + dx}" cy="${-26 + dy}" r="${r}" fill="${colour}"/>`;
    return drawn(`<svg class="${cls}" aria-hidden="true" viewBox="-84 -84 168 168"><polygon points="${s.points}" fill="${s.light}" stroke="${s.light}" stroke-width="14" stroke-linejoin="round"/><g transform="translate(0 14) scale(1.15)">${eye(-18, 11, "#fff")}${eye(18, 11, "#fff")}${eye(-18, 5.5, "#1B1A4B", x, y)}${eye(18, 5.5, "#1B1A4B", x, y)}<path d="${s.mouth}" fill="${fill}" stroke="#1B1A4B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`);
  };
  const icon = (name) => drawn(`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${ICONS[name]}"/></svg>`);
  const colour = (grade) => SHAPES[grade]?.dark || "#4338CA";

  // A box in the middle of the screen. Escape, the Back button of a phone, or a touch outside closes it.
  const box = (title, content, cls = "") => {
    const dialog = make("dialog", "", `box ${cls}`), top = make("div", "", "box-top"), name = make("h2", title);
    name.id = "box-title";
    dialog.setAttribute("aria-labelledby", name.id);
    top.append(name, button(t("Close"), () => dialog.close(), "quiet"));
    dialog.append(top, ...content);
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  };
  // Asks before something is deleted, cancelled or left. true only when the yes button is pressed.
  const ask = (question, yes, more = "") => new Promise((done) => {
    const dialog = make("dialog", "", "box ask-box"), words = make("h2", question), acts = make("div", "", "box-acts");
    let answer = false;
    words.id = "box-title";
    dialog.setAttribute("aria-labelledby", words.id);
    acts.append(button(t("No, go back"), () => dialog.close(), "no"), button(yes, () => { answer = true; dialog.close(); }, "danger"));
    dialog.append(words, ...(more ? [make("p", more)] : []), acts);
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => { dialog.remove(); done(answer); });
    document.body.append(dialog);
    dialog.showModal();
  });
  // Actions that are not needed often, behind three dots
  const more = (label, buttons) => {
    const menu = make("details", "", "dots"), dots = make("summary"), list = make("div");
    dots.setAttribute("aria-label", label);
    dots.title = label;
    dots.append(icon("more"));
    list.append(...buttons);
    list.addEventListener("click", () => { menu.open = false; });
    menu.append(dots, list);
    return menu;
  };
  document.addEventListener("click", (e) => { for (const d of document.querySelectorAll(".dots[open]")) if (!d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", (e) => { const open = e.key === "Escape" && document.querySelector(".dots[open]"); if (open) { open.open = false; open.firstElementChild.focus(); } });
  return { make, button, face, icon, colour, box, ask, more };
})();
