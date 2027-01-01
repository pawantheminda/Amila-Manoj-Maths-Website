// The Classes page of a student: each class with its countdown, fee, recordings, tutes and latest announcement, and the other grades to add.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, face, colour, icon, ask, more } = Shell;
  const { dayText } = ClassTools;
  const D = DETAILS;
  const wanted = Number(location.hash.match(/^#grade-(\d+)$/)?.[1]);
  let me, options, shown = false;

  const say = (text) => { $("#say").textContent = text; };
  const send = async (path, grade) => {
    say("");
    try {
      await Student.tell(path, { grade, student: me.student.id });
      await load();
      say(path === "api/enrol" ? t("{name} is enrolled in Grade {n}.", { name: me.student.name, n: grade }) : t("{name} left Grade {n}.", { name: me.student.name, n: grade }));
    } catch (err) { say(Student.wrong(err)); }
    $("#say").scrollIntoView({ block: "center" });
  };

  // Day, time and place, or a friendly line while sir has not written them
  const times = (grade) => {
    const c = D.classes[grade], online = [t(c.day), classTime(c)], hall = [t(c.hallDay), hallTime(c), c.hall];
    return [...(online.every(Boolean) ? [t("Online: {when}", { when: online.join(", ") })] : []), ...(c.hall !== "none" && hall.every(Boolean) ? [t("Physical: {where}", { where: hall.join(", ") })] : [])].map((line) => make("p", line));
  };
  const changed = (grade) => me.changes[grade].map((c) => make("p", c.day ? t("The class on {date} is moved to {day}, {time}.", { date: dayText(c.date), day: dayText(c.day), time: classTime(c) }) : t("No class on {date}.", { date: dayText(c.date) }), "changed"));

  // One line on the right of a class: an icon, a title and what there is
  const part = (picture, title, ...content) => {
    const box = make("div", "", "class-part"), words = make("div");
    words.append(make("h3", title), ...content);
    box.append(icon(picture), words);
    return box;
  };
  // The three newest, and the rest behind a line
  const files = (list, empty) => {
    if (!list.length) return [make("p", empty)];
    const links = list.map((m) => {
      const a = make("a", m.title);
      a.href = `api/material?id=${m.id}&student=${me.student.id}`;
      a.target = "_blank";
      a.rel = "noopener";
      if (m.pdf) a.append(make("small", "PDF"));
      return a;
    });
    if (links.length <= 3) return links;
    const rest = make("details");
    rest.append(make("summary", t("{n} more", { n: links.length - 3 })), ...links.slice(3));
    return [...links.slice(0, 3), rest];
  };
  const classCard = (grade) => {
    const card = make("article", "", "class-card"), top = make("div", "", "class-top"), title = make("div", "", "class-title"), parts = make("div", "", "class-parts");
    const fee = ClassTools.feeOf(me, options, grade), month = ClassTools.monthName(options.months[0]), news = me.notices.find((n) => !n.grades.length || n.grades.includes(grade)), ofKind = (tute) => me.materials[grade].filter((m) => (m.kind === "tute") === tute);
    card.id = `grade-${grade}`;
    card.style.setProperty("--c", colour(grade));
    const leave = button(t("Leave class"), async () => { if (await ask(t("Leave Grade {n}?", { n: grade }), t("Yes, leave Grade {n}", { n: grade }), t("Your marks and payments stay. You can join again later."))) send("api/leave", grade); });
    title.append(face(grade), make("h2", t("Grade {n}", { n: grade })), more(t("More for Grade {n}", { n: grade }), [leave]));
    top.append(title, ...ClassTools.nextLesson(me, grade, load), ...changed(grade));
    const usual = times(grade);
    if (usual.length) { const every = make("div", "", "usual"); every.append(...usual); top.append(every); }
    const pay = ClassTools.canPay(options, grade) ? [ClassTools.payLink(fee === "none" ? t("Pay now") : t("Pay another month"), me, grade)] : [];
    if (pay[0] && fee !== "none") pay[0].className = "open";
    const feeLine = make("div", "", "fee-line");
    feeLine.append(...(fee ? [ClassTools.feeTag(fee)] : [make("p", t("Fee will be added soon"))]), ...pay);
    parts.append(
      part("payments", t("{month} fee", { month }), feeLine),
      part("play", t("Recordings"), ...files(ofKind(false), t("No recordings yet. They show here after sir adds them."))),
      part("papers", t("Tutes"), ...files(ofKind(true), t("No tutes yet. They show here after sir adds them."))),
      part("bell", t("Announcements"), ...(news ? [make("b", Shell.noticeTitle(news)), make("p", news.text, "two-lines"), Student.go(t("See all"), `announcements.html?student=${me.student.id}`)] : [make("p", t("No announcements now. You are up to date."))]))
    );
    card.append(top, parts);
    return card;
  };
  const addCard = (grade) => {
    const li = make("li"), words = make("div"), price = D.classes[grade].price, usual = times(grade);
    li.style.setProperty("--c", colour(grade));
    if (grade === wanted) li.className = "wanted";
    words.append(make("h3", t("Grade {n}", { n: grade })), ...(usual.length ? usual : [make("p", t("Class time will be added soon"))]), make("p", price ? t("LKR {amount} a month", { amount: price }) : t("Fee will be added soon")));
    li.append(face(grade), words);
    if (!me.feeDue) {
      const join = button(t("Enrol"), () => { join.disabled = true; send("api/enrol", grade).finally(() => (join.disabled = false)); }, "line");
      join.setAttribute("aria-label", t("Enrol in Grade {n}", { n: grade }));
      li.append(join);
    }
    return li;
  };

  const load = async () => {
    const got = await ClassTools.load();
    if (!got) return say(t("This page did not load. Check your internet and refresh, or ask us on WhatsApp."));
    ({ me, options } = got);
    ClassTools.stop();
    if (!me.student) {
      // The grade picked on a public page is remembered until after the login
      try { if (wanted) sessionStorage.setItem("grade", wanted); } catch { /* storage is off */ }
      return location.replace("account.html");
    }
    try { sessionStorage.removeItem("grade"); } catch { /* storage is off */ }
    const list = $("#mine");
    list.classList.toggle("by-3", me.grades.length % 3 === 0);
    list.replaceChildren(...me.grades.map(classCard));
    $("#my-classes").hidden = !me.grades.length;
    $("#none").hidden = Boolean(me.grades.length);
    $("#fee").hidden = !me.feeDue;
    if (me.feeDue) {
      const waiting = me.payments.some((p) => p.kind === "enrol");
      $("#fee").replaceChildren(make("span", waiting ? t("Sir is checking your enrolment fee slip. You can enrol after that.") : t("Pay the enrolment fee of LKR {amount} once, then pick your classes.", { amount: Language.amount(me.feeDue) })), ...(waiting ? [] : [ClassTools.goTo(t("Pay now"), `pay.html?student=${me.student.id}#enrol`)]));
    }
    const others = Object.keys(D.classes).map(Number).filter((g) => !me.grades.includes(g)).sort((a, b) => (b === wanted) - (a === wanted) || a - b);
    $("#add-class").hidden = !others.length;
    $("#open").replaceChildren(...others.map(addCard));
    // A grade picked on the public pages, or an old link to "Add a class"
    if (!shown) { shown = true; if (others.length && (location.hash === "#add-class" || others.includes(wanted))) $("#add-class").scrollIntoView(); }
  };

  // Back on this page after a while: sir may have moved a class
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.student) load(); });
  Student.refresh = load;
  load();
}
