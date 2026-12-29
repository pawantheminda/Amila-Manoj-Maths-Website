// Draws one student's monthly report, for the family and for sir's page, and writes the short WhatsApp message.
const ReportTools = (() => {
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const monthName = (m) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const day = (date) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const fee = { paid: "Paid", review: "Slip is being checked", none: "Not paid" };
  const average = (marks) => {
    const got = marks.filter((m) => m.mark !== null);
    return got.length ? Math.round((got.reduce((n, m) => n + m.mark / m.total, 0) / got.length) * 100) : null;
  };
  // One short line for each part. The report and the message use the same ones.
  const facts = (r) => {
    const came = (list, word) => (list.length ? `${word} ${list.filter((c) => c.joined).length} of ${list.length}` : "None this month"), sent = r.homework.filter((h) => h.state !== "missed").length, late = r.homework.filter((h) => h.state === "late").length, percent = average(r.marks);
    return {
      physical: came(r.physical, "Came to"),
      classes: came(r.classes, "Joined"),
      marks: percent === null ? (r.marks.length ? "No marks" : "None this month") : `Average ${percent}%`,
      homework: r.homework.length ? `${sent} sent${late ? ` (${late} late)` : ""}, ${r.homework.length - sent} missed` : "None this month"
    };
  };
  const sheet = (r) => {
    const box = make("section", "", "panel report"), several = r.grades.length > 1, short = facts(r), grade = (x) => (several ? `Grade ${x.grade}, ` : "");
    const line = (title, more, value, cls = "") => { const li = make("li"), about = make("div"); about.append(make("b", title), make("span", more)); li.append(about, make("strong", value, cls)); return li; };
    const part = (title, fact, items) => { const h = make("h3", title), list = make("ul"); if (fact) h.append(make("span", fact)); list.append(...items); box.append(h, ...(items.length ? [list] : [])); };
    box.append(
      make("p", "Amila Manoj, maths classes", "soft"), make("h2", r.student.name),
      make("p", `Report for ${monthName(r.month)}${r.grades.length ? `, Grade ${r.grades.join(" and ")}` : ""}. Up to ${day(r.until)}.`)
    );
    for (const [title, fact, list, word] of [["Physical classes", short.physical, r.physical, "Did not come"], ["Online classes", short.classes, r.classes, "Did not join"]]) {
      part(title, fact, []);
      const missed = list.filter((c) => !c.joined);
      if (missed.length) box.append(make("p", `${word}: ${missed.map((c) => day(c.date) + (several ? ` (Grade ${c.grade})` : "")).join(", ")}`));
    }
    part("Quizzes and tests", short.marks, r.marks.map((m) => line(m.name, `${grade(m)}${m.kind === "quiz" ? "quiz" : "paper test"}, ${day(m.date)}`, m.mark === null ? (m.kind === "quiz" ? "Did not try" : "Absent") : `${m.mark} out of ${m.total}`, m.mark === null ? "bad" : "")));
    part("Homework", short.homework, r.homework.map((h) => line(h.name, `${grade(h)}due ${day(h.date)}`, h.state === "missed" ? "Not sent" : `${h.state === "late" ? "Sent late" : "Sent"}, ${h.mark === null ? "not marked yet" : `${h.mark} out of ${h.total}`}`, h.state === "missed" ? "bad" : "")));
    part("Class fee", r.payments.length ? "" : "Nothing to pay", r.payments.map((p) => line(`Grade ${p.grade}`, monthName(r.month), fee[p.status], p.status === "none" ? "bad" : "")));
    if (r.comment) { part("Sir's comment", "", []); box.append(make("p", r.comment, "text")); }
    return box;
  };
  // link is empty until the family can open the report
  const message = (r, link) => {
    const short = facts(r);
    return [
      `Hello, this is the maths report of ${r.student.name} for ${monthName(r.month)}.`, "",
      `Physical classes: ${short.physical}`, `Online classes: ${short.classes}`, `Quizzes and tests: ${short.marks}`, `Homework: ${short.homework}`,
      ...r.payments.map((p) => `Grade ${p.grade} fee: ${fee[p.status]}`),
      ...(r.comment ? ["", `Sir's comment: ${r.comment}`] : []), ...(link ? ["", `Log in to see the full report: ${link}`] : [])
    ].join("\n");
  };
  return { sheet, message, monthName };
})();
