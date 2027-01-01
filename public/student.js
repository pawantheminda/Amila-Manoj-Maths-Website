// The menu of the student pages: at the side on a computer, at the bottom on a phone. And the profile button at the top right, with its own menu. papers.html is also for visitors, who keep the menu of the site.
const Student = (() => {
  const { make, button, icon, box, portrait } = Shell;
  const page = document.body.dataset.page, asked = Number(new URLSearchParams(location.search).get("student")) || null;
  const todo = { homework: (h) => h.state === "none" && h.canSend, quiz: (q) => q.state === "open" || q.state === "going" };
  const logOut = async () => { await fetch("api/logout", { method: "POST" }).catch(() => {}); location.href = "index.html"; };
  const photo = (s, grade) => portrait(s.photo && `api/student/photo?student=${s.id}&v=${s.photo}`, grade);
  // The bottom of the student pages. It is made from the links in the page, without Tutes, because a student's tutes are in the class cards.
  const foot = () => {
    const foot = document.querySelector(".foot");
    if (!foot || foot.classList.contains("slim")) return;
    const wrap = make("div", "", "wrap"), row = make("div", "", "foot-row"), links = make("div", "", "foot-links"), logo = make("img"), name = foot.querySelector("p");
    logo.src = "images/icon.svg";
    logo.alt = "";
    name.prepend(logo);
    foot.querySelector('[href="tutes.html"]')?.remove();
    links.append(...foot.querySelectorAll("a"));
    row.append(name, links);
    wrap.append(row);
    foot.replaceChildren(wrap);
    foot.classList.add("slim");
  };
  const menu = (me) => {
    const who = me?.student ? `?student=${me.student.id}` : "", all = (lists) => Object.values(lists || {}).flat();
    const links = [
      ["home", t("Home"), "classes.html"], ["classes", t("Classes"), `my-classes.html${who}`], ["announcements", t("Announcements"), `announcements.html${who}`, me?.student ? me.notices.filter((n) => !n.read).length : 0],
      ["homework", t("Homework"), `homework.html${who}`, all(me?.homework).filter(todo.homework).length], ["quizzes", t("Quizzes"), `quiz.html${who}`, all(me?.quizzes).filter(todo.quiz).length],
      ["marks", t("Marks"), `marks.html${who}`], ["questions", t("Questions"), `questions.html${who}`], ["papers", t("Papers"), `papers.html${who}`],
      ...(me?.reports?.length ? [["report", t("Report"), `report.html${who}`]] : [])
    ];
    // On a phone these four are at the bottom, announcements are the bell at the top, and More has the rest
    const onBar = ([name]) => ["home", "classes", "homework", "quizzes"].includes(name), rest = links.filter((l) => !onBar(l));
    const link = ([name, text, href, count]) => {
      const a = make("a");
      a.href = href;
      a.append(icon(name === "announcements" ? "bell" : name), make("span", text));
      if (count) { const n = make("b", count, "badge"); n.setAttribute("aria-label", name === "announcements" ? t("{n} unread", { n: count }) : t("{n} to do", { n: count })); a.append(n); }
      if (name === page) a.setAttribute("aria-current", "page");
      return a;
    };
    const web = () => link(["web", t("Website"), "index.html"]), side = make("div", "", "side"), logo = document.querySelector("header .logo").cloneNode(true), nav = make("nav"), out = make("div", "", "out");
    nav.setAttribute("aria-label", t("Student menu"));
    const open = button("", () => {
      const list = make("div", "", "sheet-links"), sheet = box(t("More"), [list], "from-below");
      list.append(...rest.map(link), web());
      list.addEventListener("click", (e) => { if (e.target.closest("a")) sheet.close(); });
    }, "more-btn");
    open.append(icon("more"), make("span", t("More")));
    if (rest.some(([name]) => name === page)) open.setAttribute("aria-current", "page");
    nav.append(...links.map((l) => { const a = link(l); if (!onBar(l)) a.className = "off-bar"; return a; }), open);
    out.append(web());
    side.append(logo, nav, out);
    document.querySelector(".side")?.remove();
    document.body.prepend(side);
    document.body.classList.add("student");
    foot();
    if (!me?.student) return;
    const bell = link(rest[0]);
    bell.classList.add("bell");
    document.querySelector(".bell")?.remove();
    document.querySelector("header .bar").append(bell);
    drawMe(me);
  };

  // What went wrong, in words, and sending something to the server
  const wrong = (err) => (err instanceof TypeError || err instanceof SyntaxError ? t("The connection dropped. Check your internet and try again.") : err.message);
  const tell = async (path, value) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) }), answer = await res.json();
    if (!res.ok) throw new Error(answer.error);
    return answer;
  };
  // Scripts that are needed only after a button is pressed
  const scripts = new Map();
  const need = (src) => {
    if (!scripts.has(src)) scripts.set(src, new Promise((done, stop) => {
      const el = make("script");
      el.src = src;
      el.onload = done;
      el.onerror = () => { scripts.delete(src); el.remove(); stop(new TypeError(src)); };
      document.head.append(el);
    }));
    return scripts.get(src);
  };
  const trouble = (err) => box(t("That did not work"), [make("p", wrong(err))]);

  // The profile button. On a computer it is in the line of the heading, on a phone in the bar at the top.
  const small = matchMedia("(max-width: 860px)");
  const heading = () => {
    const h1 = document.querySelector("main h1"), there = document.querySelector("main .head");
    if (there || !h1) return there;
    const line = make("div", "", "head");
    h1.before(line);
    line.append(h1);
    return line;
  };
  const place = () => { const mine = document.querySelector(".me"); if (mine) (small.matches ? document.querySelector("header .bar") : heading()).append(mine); };
  small.addEventListener("change", place);
  // "K. A. Nimal Perera" is Nimal
  const firstName = (name) => name.split(/[\s.]+/).find((word) => word.length > 1) || name;
  const addPhoto = async (me) => {
    try {
      if (typeof MyPhoto === "undefined") await need("my-photo.js");
      MyPhoto.add(me.student, () => (api.refresh || load)());
    } catch (err) { trouble(err); }
  };
  // The same page for a brother or sister. One homework, one quiz or a payment is only for this student, so the list or the first page opens.
  const change = async (id) => {
    try {
      await tell("api/student/switch", { id });
      location.href = ["home", "pay"].includes(page) ? "classes.html" : `${location.pathname}?student=${id}`;
    } catch (err) { trouble(err); }
  };
  const drawMe = (me) => {
    const { id, name } = me.student, grade = me.students.find((s) => s.id === id).grade, gradeText = grade ? t("Grade {n}", { n: grade }) : t("No classes yet");
    const mine = make("div", "", "me"), top = make("div", "", "me-top"), list = make("div", "", "me-list"), words = make("span", "", "me-name"), who = make("div", "", "me-who"), full = make("div");
    mine.style.setProperty("--c", Shell.colour(grade));
    const circle = (cls) => { const c = make("span", "", cls); c.append(photo(me.student, grade)); return c; };
    const isOpen = () => mine.classList.contains("open");
    const set = (open, back) => { mine.classList.toggle("open", open); main.setAttribute("aria-expanded", open); if (back) main.focus(); };
    const main = button("", () => set(!isOpen()), "me-btn");
    words.append(make("b", firstName(name)), make("small", gradeText));
    main.append(circle("me-circle"), words, icon("down"));
    main.setAttribute("aria-label", t("{name}, {grade}. Your menu", { name: firstName(name), grade: gradeText }));
    main.setAttribute("aria-controls", "me-list");
    top.append(main);
    if (!me.student.photo) {
      const add = button("", () => { set(false); addPhoto(me); }, "me-add");
      add.append(icon("camera"));
      add.title = t("Add photo");
      add.setAttribute("aria-label", t("Add photo"));
      top.append(add);
    }
    const line = (picture, text, click) => { const b = button("", click); b.append(picture, make("span", text)); return b; };
    const profile = make("a");
    profile.href = `profile.html?student=${id}`;
    profile.append(icon("profile"), make("span", t("My profile")));
    full.append(make("b", name), make("small", gradeText));
    who.append(circle("me-circle"), full);
    list.id = "me-list";
    list.append(who, profile, line(icon("qr"), t("QR card"), () => { set(false, true); card(id); }),
      ...me.students.filter((s) => s.id !== id).map((s) => line(photo(s, s.grade), t("Switch to {name}", { name: s.name }), () => change(s.id))),
      line(icon("leave"), t("Log out"), logOut));
    mine.append(top, list);
    // Escape closes it, the arrows move in it, and it closes when the focus or a touch goes somewhere else
    mine.addEventListener("keydown", (e) => {
      if (!isOpen()) { if (e.key === "ArrowDown" && document.activeElement === main) { e.preventDefault(); set(true); profile.focus(); } return; }
      if (e.key === "Escape") return set(false, true);
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], all = [main, ...list.querySelectorAll("a, button")];
      if (step) { e.preventDefault(); all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }
    });
    mine.addEventListener("focusout", (e) => { if (e.relatedTarget && !mine.contains(e.relatedTarget)) set(false); });
    document.querySelector(".me")?.remove();
    set(false);
    document.body.append(mine);
    place();
  };
  document.addEventListener("pointerdown", (e) => { const open = document.querySelector(".me.open"); if (open && !open.contains(e.target)) open.querySelector(".me-btn").click(); });

  // Who is logged in, with their classes, homework and quizzes. Null when it did not load.
  const load = async () => {
    const me = await fetch(`api/me${asked ? `?student=${asked}` : ""}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (me?.student) menu(me);
    return me;
  };
  // The QR code, large in the middle of the screen, with the name and grade under it. The button saves the card with the photo.
  const card = async (id) => {
    const place = make("div", t("Loading"), "qr-show"), failed = () => make("p", t("The card did not load. Check your internet and refresh."));
    box(t("QR card for physical classes"), [place], "qr-box");
    const c = await Promise.all([fetch(`api/card?student=${id}`).then((r) => (r.ok ? r.json() : null)), need("qr-lib.js"), need("qr-tools.js")]).then(([value]) => value).catch(() => null);
    if (!c) return place.replaceChildren(failed());
    const code = make("img", "", "qr-code"), save = button("", null, "line");
    code.alt = t("QR code of {name}", { name: c.name });
    code.src = `data:image/svg+xml,${encodeURIComponent(QrTools.codeSvg(c.code, c.site))}`;
    save.append(icon("download"), t("Download card"));
    save.disabled = true;
    place.replaceChildren(code, make("b", c.name), ...(c.grades.length ? [make("span", t("Grade {n}", { n: c.grades.join(", ") }))] : []), save, make("p", t("Show this at the class. Don't share it with anyone. If you lose it, ask sir for a new card.")));
    // Made before the press, because an iPhone opens the Share list only right after one
    const img = await QrTools.card(c, c.site, c.photo && `api/student/photo?student=${c.id}&v=${c.photo}`).catch(() => null);
    if (!img) return save.replaceWith(failed());
    const picture = QrTools.file(img, c.name);
    save.disabled = false;
    save.onclick = async () => {
      save.disabled = true;
      const saved = await QrTools.save(picture);
      save.disabled = false;
      if (!saved) box(t("Save the card"), [make("p", t("Hold your finger on the picture, then press Save to Photos.")), img], "qr-large");
    };
  };
  // One line of a list, with its button
  const row = (title, text, chip, link) => {
    const li = make("li"), words = make("div");
    words.append(make("b", title), make("span", text));
    li.append(words, ...(chip ? [make("span", chip[0], `tag ${chip[1]}`)] : []), ...(link ? [link] : []));
    return li;
  };
  const go = (text, href, main) => { const a = make("a", text, main ? "go" : "open"); a.href = href; return a; };
  // The card on a page with nothing in it yet: the maths tool of the student's grade, a heading, one line and a button (a link, or something to press)
  const empty = (me, title, text, button) => {
    const grade = me?.students.find((s) => s.id === me.student.id)?.grade, card = make("section", "", "panel empty"), round = make("div", "", "empty-tool");
    card.style.setProperty("--c", Shell.colour(grade));
    round.append(Shell.face(grade));
    card.append(round, make("h2", title), make("p", text), button);
    return card;
  };
  const toClasses = (me) => go(t("See my classes"), `my-classes.html?student=${me.student.id}`, true);
  // The lists on homework.html and quiz.html: to do first, then the rest. nothing is the card for when there are none
  const lists = (where, groups, nothing) => {
    const full = groups.filter(([, rows]) => rows.length);
    where.replaceChildren(...(full.length ? full.map(([title, rows]) => { const part = make("section", "", "panel"), ul = make("ul"); ul.append(...rows); part.append(make("h2", title), ul); return part; }) : [nothing]));
  };
  if (document.body.classList.contains("student")) { heading(); menu(null); }
  const ready = ["home", "classes"].includes(page) ? null : load();
  // refresh: a page that shows the photo itself puts its own load() here
  const api = { load, ready, refresh: null, photo, todo, row, go, empty, toClasses, lists, tell, wrong, card };
  return api;
})();
