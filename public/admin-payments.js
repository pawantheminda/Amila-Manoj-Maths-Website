// Payments: slips to check, who has not paid, and cash given by hand. The server checks everything again.
{
  const { $, make, button, get, act, row, chip, outside, whatsapp, fillList, failed, input, picker, group, gradeOptions, count, rupees, dayText, phoneText, monthName, saver, tell, openers, setBack, loadWaiting } = window.adminTools;
  const { face, box, ask, more } = Shell;
  const STATES = { paid: ["Paid", "done"], review: ["Waiting", "late"], rejected: ["Slip refused", "bad"], cancelled: ["Cancelled", ""], failed: ["Card failed", "bad"], started: ["Card not finished", ""] };
  // The WhatsApp messages are in the language the family chose on the site
  const familyMonth = (lang, m) => Language.date(lang, `${m}-01`, { month: "long", year: "numeric" });
  const feeName = (o) => (o.kind === "enrol" ? Language.say(o.lang, "maths class enrolment fee") : Language.say(o.lang, "Grade {n} maths fee for {month}", { n: o.grade, month: familyMonth(o.lang, o.month) }));
  let data;

  const load = async (month = "") => {
    const value = await get(`/api/admin/orders?month=${month}`);
    if (!value) { $("#sum").textContent = ""; return failed($("#list"), "the payments"); }
    data = value;
    $("#month").replaceChildren(...data.months.map((m) => new Option(monthName(m), m, false, m === data.month)));
    draw();
  };
  const decide = async (o, paid) => {
    if (!paid && !(await ask(`Refuse the slip of ${o.name}?`, "Yes, refuse it", `${rupees(o.cents)}. The fee will show as not paid.`))) return;
    if (await act("/api/admin/decide", { id: o.id, paid }, paid ? "Marked as paid" : "Slip refused")) { load(data.month); loadWaiting(); }
  };
  // The payment stays in the list, with the reason
  const cancel = (o) => {
    const form = make("form", "", "edit"), sheet = box("Cancel this cash payment", [make("p", `${o.name}, ${rupees(o.cents)}. It stays in the list as cancelled and does not count any more.`), form]);
    form.append(group("Why?", input("reason", "Reason", { maxLength: 200, placeholder: "Wrong student" })));
    saver(form, "/api/admin/cash-cancel", () => ({ id: o.id, reason: form.elements.reason.value }), () => { sheet.close(); tell("Payment cancelled"); load(data.month); }, "Yes, cancel it");
    form.elements.reason.focus();
  };
  const draw = () => {
    const grade = Number($("#grade").value), status = $("#status").value, inGrade = data.orders.filter((o) => !grade || o.grade === grade);
    const rows = inGrade.filter((o) => (status === "other" ? !["paid", "review"].includes(o.status) : status ? o.status === status : ["paid", "review"].includes(o.status)));
    const paid = inGrade.filter((o) => o.status === "paid" && o.mode === "live");
    $("#sum").textContent = `${count(paid.length, "payment")} paid, ${rupees(paid.reduce((n, o) => n + o.cents, 0))}. ${count(inGrade.filter((o) => o.status === "review").length, "slip")} waiting.`;
    fillList($("#list"), rows.map((o) => {
      const when = new Date(o.created).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" }), [text, look] = STATES[o.status];
      const words = o.status === "paid" ? Language.say(o.lang, "Hello {name}, we received your {fee}. Thank you!", { name: o.name, fee: feeName(o) }) : `${Language.say(o.lang, "Hello {name}, about your {fee}:", { name: o.name, fee: feeName(o) })} `;
      const slip = o.slip ? [outside("See slip", `/api/admin/slip?order=${o.id}`)] : [], chat = whatsapp(o.phone, words), rare = [];
      if (o.method === "bank") rare.push(o.status === "review" ? button("Refuse the slip", () => decide(o, false)) : o.status === "paid" ? button("Refuse instead", () => decide(o, false)) : button("Mark as paid", () => decide(o, true)));
      if (o.method === "cash" && o.status === "paid") rare.push(button("Cancel payment", () => cancel(o)));
      const li = row(o.name, `${o.kind === "enrol" ? "Enrolment fee" : `Grade ${o.grade}`}, ${rupees(o.cents)} by ${{ card: "card", cash: "cash" }[o.method] || "bank transfer"}`, ...slip, ...(o.status === "review" ? [button("Mark as paid", () => decide(o, true), "yes")] : []), chat, ...(rare.length ? [more(`More for ${o.name}`, rare)] : []));
      li.firstChild.append(make("span", `${o.method === "cash" ? `Given on ${dayText(o.day)}, recorded by ${o.who}` : when}, ${o.id}`), ...(o.reason ? [make("span", `Cancelled: ${o.reason}`)] : []));
      li.lastChild.before(chip(text + (o.mode === "test" ? " (test)" : ""), look));
      return li;
    }), status === "review" ? "No slips are waiting for this month." : "No payments here for this month. Change the month, the grade or what to show.");
  };
  $("#month").addEventListener("change", (e) => load(e.target.value));
  for (const id of ["#grade", "#status"]) $(id).addEventListener("change", draw);
  openers.payments = ([what, month]) => {
    // From Today: the slips of one month
    if (what === "waiting") { setBack("", ""); $("#tabs").hidden = false; $("#grade").value = ""; $("#status").value = "review"; }
    return load(month || $("#month").value);
  };

  // Not paid
  let unpaid;
  const loadUnpaid = async () => {
    const value = await get(`/api/admin/unpaid?month=${$("#unpaid-month").value}`);
    if (!value) { $("#unpaid-sum").textContent = ""; return failed($("#unpaid"), "this list"); }
    unpaid = value;
    $("#unpaid-month").replaceChildren(...value.months.map((m) => new Option(monthName(m), m, false, m === value.month)));
    drawUnpaid();
  };
  const reminder = (s, g, link) => {
    const say = (text, values) => Language.say(s.lang, text, values);
    return [
      say("Hello {name}, this is a kind reminder that the Grade {n} maths fee for {month} ({amount}) is not paid yet.", { name: s.name, n: g.grade, month: familyMonth(s.lang, unpaid.month), amount: say("LKR {amount}", { amount: (g.cents / 100).toLocaleString("en-LK") }) }),
      ...(link ? [`${say("You can pay here:")} ${link}`] : []), say("If you have already paid, please ignore this message. Thank you!")
    ].join(" ");
  };
  const drawUnpaid = () => {
    const grade = Number($("#unpaid-grade").value), all = unpaid.grades.filter((g) => !grade || g.grade === grade), priced = all.filter((g) => g.cents), free = all.filter((g) => !g.cents).map((g) => g.grade);
    const owed = priced.reduce((n, g) => n + g.students.length, 0), waiting = priced.reduce((n, g) => n + g.checking, 0);
    $("#unpaid-sum").textContent = [priced.length && `${count(owed, "fee is", "fees are")} not paid.`, waiting && `${count(waiting, "more has a slip", "more have slips")} waiting for you to check.`, free.length && `Grade ${free.join(", ")} ${free.length === 1 ? "has" : "have"} no fee yet. Add it under Class times.`].filter(Boolean).join(" ");
    // An address on sir's own computer is no use to a student
    const link = (g) => (["localhost", "127.0.0.1"].includes(location.hostname) ? "" : `${location.origin}/pay.html#grade-${g.grade}`);
    fillList($("#unpaid"), priced.flatMap((g) => g.students.map((s) => {
      const cash = make("a", "Record cash payment");
      cash.href = `#/payments/cash/${s.id}/${g.grade}/${unpaid.month}`;
      const li = row(s.name, `Grade ${g.grade}, ${phoneText(s.phone)}`, whatsapp(s.phone, reminder(s, g, link(g)), "line", "Remind on WhatsApp"), more(`More for ${s.name}`, [cash]));
      li.prepend(face(g.grade));
      li.lastChild.before(chip("Not paid", "bad"));
      return li;
    })), priced.length ? "Everyone has paid, or has a slip waiting. Well done!" : "There are no fees to show yet.");
  };
  $("#unpaid-month").addEventListener("change", loadUnpaid);
  $("#unpaid-grade").addEventListener("change", drawUnpaid);
  openers["payments/unpaid"] = loadUnpaid;

  // Cash
  const form = $("#cash"), f = form.elements;
  form.append(group("The payment", picker("grade", "Grade", gradeOptions), picker("student", "Student", []), picker("month", "For the month", []), input("amount", "Amount (LKR)", { inputMode: "decimal", maxLength: 20 }), input("date", "Date the cash was given", { type: "date" })));
  let turn = 0;
  const loadCash = async (student = 0, month = f.month.value) => {
    const mine = ++turn, a = await get(`/api/admin/cash?grade=${f.grade.value}`);
    if (mine !== turn) return;
    if (!a) return tell("Could not load the students. Check your internet and refresh the page.", true);
    f.student.replaceChildren(new Option(a.students.length ? "Pick a student" : "No students in this grade", ""), ...a.students.map((s) => new Option(`${s.name}, ${phoneText(s.phone)}`, s.id, false, s.id === student)));
    f.month.replaceChildren(...a.months.map((m) => new Option(monthName(m), m, false, m === (month || a.month))));
    f.amount.value = a.cents ? (a.cents / 100).toLocaleString("en-US") : "";
    f.date.max = a.today;
    f.date.value ||= a.today;
  };
  saver(form, "/api/admin/cash", () => {
    if (!f.student.value) throw new Error("Pick the student.", { cause: "form" });
    return { grade: Number(f.grade.value), student: Number(f.student.value), month: f.month.value, amount: f.amount.value, date: f.date.value };
  }, () => { tell(`Payment of ${f.student.selectedOptions[0].text.split(",")[0]} saved`); f.student.value = ""; }, "Record payment");
  f.grade.addEventListener("change", () => loadCash());
  // With a student and a grade, from the Students and Not paid screens
  openers["payments/cash"] = ([student, grade, month]) => {
    if (gradeOptions.some(([g]) => g === Number(grade))) f.grade.value = grade;
    return loadCash(Number(student), month);
  };
}
