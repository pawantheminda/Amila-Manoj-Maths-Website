// The menu of the student pages: at the side on a computer, at the bottom on a phone. papers.html is also for visitors, who keep the menu of the site.
const Student = (() => {
  const { make, button, icon, box, portrait } = Shell;
  const page = document.body.dataset.page, asked = Number(new URLSearchParams(location.search).get("student")) || null;
  const todo = { homework: (h) => h.state === "none" && h.canSend, quiz: (q) => q.state === "open" || q.state === "going" };
  const logOut = async () => { await fetch("api/logout", { method: "POST" }).catch(() => {}); location.href = "index.html"; };
  const photo = (s, grade) => portrait(s.photo && `api/student/photo?student=${s.id}&v=${s.photo}`, grade);
  const menu = (me) => {
    const who = me?.student ? `?student=${me.student.id}` : "", all = (lists) => Object.values(lists || {}).flat();
    const links = [
      ["home", t("Home"), "classes.html"], ["classes", t("Classes"), "classes.html#my-classes"],
      ["homework", t("Homework"), `homework.html${who}`, all(me?.homework).filter(todo.homework).length], ["quizzes", t("Quizzes"), `quiz.html${who}`, all(me?.quizzes).filter(todo.quiz).length],
      ["marks", t("Marks"), `marks.html${who}`], ["questions", t("Questions"), `questions.html${who}`], ["papers", t("Papers"), `papers.html${who}`],
      ...(me?.reports?.length ? [["report", t("Report"), `report.html${who}`]] : []),
      ["profile", t("Profile"), `profile.html${who}`]
    ];
    const link = ([name, text, href, count]) => {
      const a = make("a");
      a.href = href;
      a.append(icon(name), make("span", text));
      if (count) { const n = make("b", count, "badge"); n.setAttribute("aria-label", t("{n} to do", { n: count })); a.append(n); }
      if (name === page) a.setAttribute("aria-current", "page");
      return a;
    };
    const web = () => link(["web", t("Website"), "index.html"]), side = make("div", "", "side"), logo = document.querySelector("header .logo").cloneNode(true), nav = make("nav"), out = make("div", "", "out");
    nav.setAttribute("aria-label", t("Student menu"));
    const open = button("", () => {
      const list = make("div", "", "sheet-links"), sheet = box(t("More"), [list], "from-below");
      list.append(...links.slice(4).map(link), web(), button(t("Log out"), logOut, "leave"));
      list.addEventListener("click", (e) => { if (e.target.closest("a")) sheet.close(); });
    }, "more-btn");
    open.append(icon("more"), make("span", t("More")));
    if (links.slice(4).some(([name]) => name === page)) open.setAttribute("aria-current", "page");
    nav.append(...links.map(link), open);
    out.append(web(), button(t("Log out"), logOut, "leave"));
    side.append(logo, nav, out);
    document.querySelector(".side")?.remove();
    document.body.prepend(side);
    document.body.classList.add("student");
    // The photo at the top right opens the profile
    document.querySelector(".me-link")?.remove();
    if (!me?.student) return;
    const mine = make("a", "", "me-link");
    mine.href = `profile.html${who}`;
    mine.setAttribute("aria-label", t("Profile of {name}", { name: me.student.name }));
    mine.append(photo(me.student, me.grades[0]));
    document.querySelector("header .bar").append(mine);
  };
  // Who is logged in, with their classes, homework and quizzes. Null when it did not load.
  const load = async () => {
    const me = await fetch(`api/me${asked ? `?student=${asked}` : ""}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (me?.student) menu(me);
    return me;
  };
  // The QR card, large in the middle of the screen
  const card = async (id) => {
    const place = make("div", t("Loading"));
    box(t("QR card for physical classes"), [place], "qr-box");
    const c = await fetch(`api/card?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    place.replaceChildren(...(c ? [QrTools.card(c, c.site), make("p", t("Show this at the class. Do not share a photo of it. If the card is lost, ask sir for a new one."))] : [make("p", t("The card did not load. Check your internet and refresh."))]));
  };
  // One line of a list, with its button
  const row = (title, text, chip, link) => {
    const li = make("li"), words = make("div");
    words.append(make("b", title), make("span", text));
    li.append(words, ...(chip ? [make("span", chip[0], `tag ${chip[1]}`)] : []), ...(link ? [link] : []));
    return li;
  };
  const go = (text, href, main) => { const a = make("a", text, main ? "go" : "open"); a.href = href; return a; };
  // The lists on homework.html and quiz.html: to do first, then the rest
  const lists = (where, groups, empty) => {
    const full = groups.filter(([, rows]) => rows.length);
    where.replaceChildren(...(full.length ? full.map(([title, rows]) => { const part = make("section", "", "panel"), ul = make("ul"); ul.append(...rows); part.append(make("h2", title), ul); return part; }) : [make("p", empty, "panel")]));
  };
  if (document.body.classList.contains("student")) menu(null);
  const ready = page === "home" ? null : load();
  return { load, ready, photo, card, todo, row, go, lists };
})();
