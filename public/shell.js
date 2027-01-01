// Shared by the student pages and the admin page: the grade colours and pictures, icons, "more" menus, and boxes that ask first.
const Shell = (() => {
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
    profile: "M12 11 A4 4 0 1 0 12 3 A4 4 0 0 0 12 11 Z M4 21 C4 12.5 20 12.5 20 21",
    web: "M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z M3 12 H21 M12 3 C7 8 7 16 12 21 M12 3 C17 8 17 16 12 21",
    qr: "M4 4 H10 V10 H4 Z M14 4 H20 V10 H14 Z M4 14 H10 V20 H4 Z M14 14 H16 M20 14 V16 M14 18 V20 M18 20 H20 M17 17 H17.01",
    leave: "M14 4 H5 V20 H14 M10 12 H21 M17 8 L21 12 L17 16",
    camera: "M3 8 H7 L9 5 H15 L17 8 H21 V19 H3 Z M12 16.500 A3.250 3.250 0 1 0 12 10 A3.250 3.250 0 0 0 12 16.500 Z",
    video: "M3 6 H15 V18 H3 Z M15 10.500 L21 7 V17 L15 13.500",
    play: "M3 5 H21 V19 H3 Z M10 9 L15 12 L10 15 Z",
    bell: "M6 17 V11 A6 6 0 0 1 18 11 V17 M4 17 H20 M10 20.500 H14 M12 5 V3",
    close: "M6 6 L18 18 M18 6 L6 18",
    phone: "M7 3 H17 V21 H7 Z M11 18 H13",
    lock: "M5 11 H19 V21 H5 Z M8 11 V8 A4 4 0 0 1 16 8 V11 M12 15 V17",
    search: "M10.500 17 A6.500 6.500 0 1 0 10.500 4 A6.500 6.500 0 0 0 10.500 17 Z M15.200 15.200 L20.500 20.500",
    download: "M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19",
    down: "M6 9 L12 15 L18 9",
    eye: "M2 12 C6 4.500 18 4.500 22 12 C18 19.500 6 19.500 2 12 Z M12 15 A3 3 0 1 0 12 9 A3 3 0 0 0 12 15 Z",
    eyeOff: "M2 12 C6 4.500 18 4.500 22 12 C18 19.500 6 19.500 2 12 Z M12 15 A3 3 0 1 0 12 9 A3 3 0 0 0 12 15 Z M4 20 L20 4",
    clock: "M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z M12 7 V12 L15.500 14",
    tick: "M5 12.500 L10 17.500 L19 7",
    more: "M5 12 H5.01 M12 12 H12.01 M19 12 H19.01"
  };
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const button = (text, click, cls) => { const b = make("button", text, cls); b.type = "button"; b.onclick = click; return b; };
  const drawn = (html) => { const box = document.createElement("template"); box.innerHTML = html; return box.content.firstElementChild; }; // only for the drawings above, never for typed text
  const face = (grade, cls) => drawn(Tools.svg(grade, cls)); // the maths tool of a grade, from tools.js. Without a grade it is the pi sign
  // A student's photo in a circle, or the maths tool of the grade when there is none or it does not load
  const portrait = (src, grade) => {
    if (!src) return face(grade);
    const img = make("img", "", "portrait");
    img.alt = "";
    img.loading = "lazy";
    img.onerror = () => img.replaceWith(face(grade));
    img.src = src;
    return img;
  };
  const icon = (name) => drawn(`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${ICONS[name]}"/></svg>`);
  const { colour } = Tools;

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
  // One announcement in full: on the student's page, and in the preview on the admin page. An old notice has no title.
  const noticeFor = (n) => `${n.grades.length ? t("Grade {n}", { n: n.grades.join(", ") }) : t("Everyone")}, ${dateText(n.date, { day: "numeric", month: "long", year: "numeric" })}`;
  const noticeTitle = (n) => n.title || t("Announcement");
  const announcement = (n) => {
    const card = make("article", "", "panel announcement"), top = make("div", "", "row");
    top.append(make("h2", noticeTitle(n)), ...(n.read === false ? [make("span", t("New"), "tag")] : []));
    card.append(top, make("p", noticeFor(n), "soft"), make("p", n.text, "text"));
    return card;
  };
  // Actions that are not needed often, behind three dots or another icon
  const more = (label, buttons, picture = "more") => {
    const menu = make("details", "", "dots"), dots = make("summary"), list = make("div");
    dots.setAttribute("aria-label", label);
    dots.title = label;
    dots.append(icon(picture));
    list.append(...buttons);
    list.addEventListener("click", () => { menu.open = false; });
    menu.append(dots, list);
    return menu;
  };
  document.addEventListener("click", (e) => { for (const d of document.querySelectorAll(".dots[open]")) if (!d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", (e) => { const open = e.key === "Escape" && document.querySelector(".dots[open]"); if (open) { open.open = false; open.firstElementChild.focus(); } });
  // Past papers
  const paperTerms = () => ({ 1: t("Term 1"), 2: t("Term 2"), 3: t("Term 3"), ol: t("O/L") });
  const paperLink = (p, who, text, picture, scheme) => {
    const a = make("a", "", scheme ? "line" : "go");
    a.href = `api/papers/open?id=${p.id}${scheme ? "&of=scheme" : ""}${who ? `&student=${who.id}` : ""}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.append(icon(picture), make("span", text));
    a.setAttribute("aria-label", `${text}, ${p.title}`);
    return a;
  };
  const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
  // One past paper, in the colour of grade g: on the Past papers page and the page of a grade. who is the student who is logged in.
  const paperCard = (p, g, who) => {
    const li = make("li", "", "card paper"), top = make("div", "", "banner"), info = make("div", "", "info"), tags = make("div", "", "tags"), acts = make("div", "", "paper-acts"), terms = paperTerms();
    li.style.setProperty("--c", colour(g));
    top.append(make("p", p.year, "year"), face(g));
    tags.append(make("span", terms[p.term], "tag"), ...p.grades.map((n) => make("span", t("Grade {n}", { n }), "tag")));
    info.append(make("h2", p.title), tags);
    if (p.lessons.length) info.append(make("p", t(p.lessons.length === 1 ? "Lesson: {list}" : "Lessons: {list}", { list: p.lessons.join(", ") })));
    info.append(make("p", p.pdf ? ["PDF", p.size && sizeText(p.size)].filter(Boolean).join(", ") : t("Link")));
    acts.append(p.pdf ? paperLink(p, who, t("Download paper"), "download") : paperLink(p, who, t("Open paper"), "web"));
    if (p.scheme?.open) acts.append(paperLink(p, who, t("Marking scheme"), p.scheme.pdf ? "download" : "web", true));
    else if (p.scheme) acts.append(make("p", t("Marking scheme opens on {date}", { date: dateText(p.scheme.from, { day: "numeric", month: "long", year: "numeric" }) })));
    info.append(acts);
    li.append(top, info);
    return li;
  };
  return { make, button, face, portrait, icon, colour, box, ask, more, noticeFor, noticeTitle, announcement, paperTerms, paperCard };
})();
