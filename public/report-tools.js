// Draws one student's monthly report, for the family and for sir's page, and writes the short WhatsApp message.
const ReportTools = (() => {
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  // The page is in the language of the page. The WhatsApp message is in the language the family chose.
  const monthName = (m, lang = document.documentElement.lang) => Language.date(lang, `${m}-01`, { month: "long", year: "numeric" });
  const day = (date) => dateText(date, { day: "numeric", month: "short" });
  const fee = { paid: "Paid", review: "Slip is being checked", none: "Not paid" };
  const average = (marks) => {
    const got = marks.filter((m) => m.mark !== null);
    return got.length ? Math.round((got.reduce((n, m) => n + m.mark / m.total, 0) / got.length) * 100) : null;
  };
  // One short line for each part. The report and the message use the same ones.
  const facts = (r, t) => {
    const came = (list, words) => (list.length ? t(words, { n: list.filter((c) => c.joined).length, n2: list.length }) : t("None this month")), sent = r.homework.filter((h) => h.state !== "missed").length, late = r.homework.filter((h) => h.state === "late").length, percent = average(r.marks);
    return {
      physical: came(r.physical, "Came to {n} of {n2}"),
      classes: came(r.classes, "Joined {n} of {n2}"),
      marks: percent === null ? (r.marks.length ? t("No marks") : t("None this month")) : t("Average {n}%", { n: percent }),
      homework: r.homework.length ? t(late ? "{n} sent ({n2} late), {n3} missed" : "{n} sent, {n3} missed", { n: sent, n2: late, n3: r.homework.length - sent }) : t("None this month")
    };
  };
  const sheet = (r) => {
    const box = make("section", "", "panel report"), several = r.grades.length > 1, short = facts(r, t), grade = (x) => (several ? `${t("Grade {n}", { n: x.grade })}, ` : "");
    const line = (title, more, value, cls = "") => { const li = make("li"), about = make("div"); about.append(make("b", title), make("span", more)); li.append(about, make("strong", value, cls)); return li; };
    const part = (title, fact, items) => { const h = make("h3", title), list = make("ul"); if (fact) h.append(make("span", fact)); list.append(...items); box.append(h, ...(items.length ? [list] : [])); };
    box.append(
      make("p", t("Enjoy with Mathematics, Amila Manoj"), "soft"), make("h2", r.student.name),
      make("p", `${t("Report for {month}", { month: monthName(r.month) })}${r.grades.length ? `, ${t("Grade {n}", { n: r.grades.join(", ") })}` : ""}. ${t("Up to {date}.", { date: day(r.until) })}`)
    );
    for (const [title, fact, list, word] of [[t("Physical classes"), short.physical, r.physical, t("Did not come")], [t("Online classes"), short.classes, r.classes, t("Did not join")]]) {
      part(title, fact, []);
      const missed = list.filter((c) => !c.joined);
      if (missed.length) box.append(make("p", `${word}: ${missed.map((c) => day(c.date) + (several ? ` (${t("Grade {n}", { n: c.grade })})` : "")).join(", ")}`));
    }
    part(t("Quizzes and tests"), short.marks, r.marks.map((m) => line(m.name, `${grade(m)}${m.kind === "quiz" ? t("quiz") : t("paper test")}, ${day(m.date)}`, m.mark === null ? (m.kind === "quiz" ? t("Did not try") : t("Absent")) : t("{n} out of {n2}", { n: m.mark, n2: m.total }), m.mark === null ? "bad" : "")));
    part(t("Homework"), short.homework, r.homework.map((h) => line(h.name, `${grade(h)}${t("due {date}", { date: day(h.date) })}`, h.state === "missed" ? t("Not sent") : `${h.state === "late" ? t("Sent late") : t("Sent")}, ${h.mark === null ? t("not marked yet") : t("{n} out of {n2}", { n: h.mark, n2: h.total })}`, h.state === "missed" ? "bad" : "")));
    part(t("Class fee"), r.payments.length ? "" : t("Nothing to pay"), r.payments.map((p) => line(t("Grade {n}", { n: p.grade }), monthName(r.month), t(fee[p.status]), p.status === "none" ? "bad" : "")));
    if (r.comment) { part(t("Sir's comment"), "", []); box.append(make("p", r.comment, "text")); }
    return box;
  };
  // link is empty until the family can open the report
  const message = (r, link, lang) => {
    const t = (text, values) => Language.say(lang, text, values), short = facts(r, t);
    return [
      t("Hello, this is the maths report of {name} for {month}.", { name: r.student.name, month: monthName(r.month, lang) }), "",
      `${t("Physical classes")}: ${short.physical}`, `${t("Online classes")}: ${short.classes}`, `${t("Quizzes and tests")}: ${short.marks}`, `${t("Homework")}: ${short.homework}`,
      ...r.payments.map((p) => t("Grade {n} fee: {state}", { n: p.grade, state: t(fee[p.status]) })),
      ...(r.comment ? ["", `${t("Sir's comment")}: ${r.comment}`] : []), ...(link ? ["", `${t("Log in to see the full report")}: ${link}`] : [])
    ].join("\n");
  };
  return { sheet, message, monthName };
})();
