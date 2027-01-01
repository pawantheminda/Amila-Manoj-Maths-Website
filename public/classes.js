// A student's first page: the newest unread announcement, the next class, what there is to do, and their last marks. The classes are on my-classes.html.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, icon, face, colour } = Shell;
  const { goTo, feeOf, canPay } = ClassTools;
  let me, options;

  // Old links: the classes and "Add a class" were on this page
  const moved = () => {
    if (!/^#(my-classes|add-class|grade-\d+)$/.test(location.hash)) return false;
    location.replace(`my-classes.html${location.search}${location.hash}`);
    return true;
  };

  // The large block
  const drawNext = () => {
    const place = $("#next"), [first] = me.grades.filter((g) => me.lessons[g]).sort((a, b) => me.lessons[a].startsAt - me.lessons[b].startsAt), grade = first ?? me.grades[0], words = make("div", "", "next-words");
    place.style.setProperty("--c", colour(grade));
    place.replaceChildren(words, face(grade));
    if (!me.grades.length) return words.append(make("h2", t("Pick your first class")), make("p", t("You are not in a class yet.")), goTo(t("See the classes"), `my-classes.html?student=${me.student.id}`));
    words.append(make("p", t("Next class"), "over"), make("h2", t("Grade {n}", { n: grade })), ...ClassTools.nextLesson(me, grade, load));
  };

  // The newest announcement that is not read yet. Read opens it, and the cross marks it as read here.
  const drawNews = () => {
    const unread = me.notices.filter((n) => !n.read), [n] = unread, place = $("#news"), page = `announcements.html?student=${me.student.id}`;
    place.hidden = !n;
    if (!n) return place.replaceChildren();
    const round = make("span", "", "news-bell"), words = make("div", "", "news-words"), acts = make("div", "", "news-acts"), close = button("", async () => {
      close.disabled = true;
      try { await Student.tell("api/notices/read", { student: me.student.id, ids: [n.id] }); await load(); } catch (err) { close.disabled = false; $("#say").textContent = Student.wrong(err); }
    }, "news-close");
    round.append(icon("bell"));
    close.append(icon("close"));
    close.title = t("Close");
    close.setAttribute("aria-label", t("Close this announcement"));
    words.append(make("h2", Shell.noticeTitle(n)), make("p", Shell.noticeFor(n), "soft"), make("p", n.text, "two-lines"));
    acts.append(Student.go(t("Read"), `${page}#news-${n.id}`, true), ...(unread.length > 1 ? [Student.go(t("See all ({n})", { n: unread.length }), page)] : []));
    place.replaceChildren(round, words, acts, close);
  };

  const drawTodo = () => {
    const id = me.student.id, month = ClassTools.monthName(options.months[0]), rows = [];
    const add = (grade, title, text, link) => { const li = Student.row(title, text, null, link); li.style.setProperty("--c", colour(grade)); rows.push(li); };
    for (const g of me.grades) {
      const name = t("Grade {n}", { n: g });
      for (const q of me.quizzes[g].filter(Student.todo.quiz)) add(g, q.title, `${name}. ${q.state === "going" ? t("You have started. The time is running.") : t("Quiz, {n} minutes. Closes {when}", { n: q.minutes, when: QuizTools.when(q.closes) })}`, goTo(q.state === "going" ? t("Continue quiz") : t("Open quiz"), `quiz.html?id=${q.id}&student=${id}`));
      for (const h of me.homework[g].filter(Student.todo.homework)) add(g, h.title, `${name}. ${h.over ? t("Homework was due {when}. You can still send it late.", { when: QuizTools.when(h.due) }) : t("Homework, due {when}", { when: QuizTools.when(h.due) })}`, goTo(t("Open homework"), `homework.html?id=${h.id}&student=${id}`));
      if (feeOf(me, options, g) === "none" && canPay(options, g)) add(g, t("Pay {month} fee", { month }), `${name}. ${t("LKR {amount}", { amount: Language.amount(options.grades.find((x) => x.grade === g).cents) })}`, ClassTools.payLink(t("Pay now"), me, g));
    }
    if (rows.length) $("#todo").replaceChildren(...rows);
    else { const li = make("li", "", "well-done"); li.append(face(me.grades[0]), make("p", t("Well done! There is nothing to do now."))); $("#todo").replaceChildren(li); }
  };

  // The last three marks
  const drawMarks = async () => {
    const id = me.student.id, value = await fetch(`api/marks?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (id !== me.student.id) return; // a brother or sister was chosen meanwhile
    const marks = (value?.marks || []).slice(-3).reverse(), list = make("ul");
    $("#marks-part").hidden = !value || (!marks.length && !me.grades.length);
    $("#all-marks").href = `marks.html?student=${id}`;
    list.append(...marks.map((m) => {
      const li = Student.row(m.name, `${t("Grade {n}", { n: m.grade })}, ${dateText(m.date, { day: "numeric", month: "short" })}`);
      li.append(make("strong", m.mark === null ? t("Absent") : t("{n} out of {n2}", { n: m.mark, n2: m.total })));
      return li;
    }));
    $("#marks").replaceChildren(marks.length ? list : make("p", t("No marks yet. They show here after a quiz, when sir marks your homework, or when sir adds the marks of a test.")));
  };

  const load = async () => {
    const got = await ClassTools.load();
    if (!got) { $("#say").textContent = t("This page did not load. Check your internet and refresh, or ask us on WhatsApp."); return; }
    ({ me, options } = got);
    ClassTools.stop();
    if (!me.student) return location.replace("account.html");
    $("#say").textContent = "";
    $("#hello").textContent = t("Hello, {name}", { name: me.student.name });
    $("#faces").replaceChildren(...(me.student.photo ? [Student.photo(me.student, me.grades[0])] : (me.grades.length ? me.grades.slice(0, 3) : [0]).map((g) => face(g))));
    $("#to-classes").hidden = !me.grades.length;
    $("#to-classes").href = `my-classes.html?student=${me.student.id}`;
    $("#todo-part").hidden = false;
    drawNews();
    drawNext();
    drawTodo();
    drawMarks();
  };

  if (!moved()) {
    addEventListener("hashchange", moved);
    // Back on this page after a while: sir may have moved a class
    document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.student) load(); });
    Student.refresh = load;
    load();
  }
}
