// Sir's page. The menu shows one part at a time: Home, Payments, Classes, Attendance, Homework, Questions, Quizzes, Marks, Papers, Students, Settings.
{
  const $ = (q) => document.querySelector(q);
  // What this person may use. An assistant gets only the parts sir ticked. The server checks every address itself.
  const can = (part) => STAFF.sir || STAFF.can.includes(part);
  const needs = { home: "", quizzes: "marks", students: "sir", settings: "sir" };
  for (const a of document.querySelectorAll(".side nav a")) {
    const page = a.hash.slice(2), part = needs[page] ?? page;
    if (part && !can(part)) { a.remove(); $(`[data-page="${page}"]`).hidden = true; $(`[data-page="${page}"]`).dataset.page = "off"; }
  }
  for (const el of document.querySelectorAll("[data-can]")) el.hidden = !can(el.dataset.can);
  $("#hello").textContent = `Hello, ${STAFF.sir ? "sir" : STAFF.name}`;
  const names = { cancelled: "Cancelled", paid: "Paid", review: "Check the slip", rejected: "Slip refused", failed: "Card failed", started: "Card not finished" };
  const rupees = (c) => `LKR ${(c / 100).toLocaleString("en-LK")}`;
  const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const make = (tag, text, cls) => { const el = document.createElement(tag); el.textContent = text; if (cls) el.className = cls; return el; };
  const feeName = (o) => (o.kind === "enrol" ? "maths class enrolment fee" : `Grade ${o.grade} maths fee for ${monthName(o.month)}`);
  // When the login has ended, go back to the Login page.
  const api = async (path, options) => {
    const res = await fetch(path, options);
    if (res.status === 401) location.replace("/account.html");
    return res;
  };
  const post = (path, value) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  const GRADES = [6, 7, 8, 9, 10, 11];
  for (const q of ["#grade", "#in-grade", "#material-grade", "#unpaid-grade", "#attend-grade", "#quiz-grade", "#marks-grade", "#work-grade", "#ask-grade", "#past-grade", "#hall-grade", "#cards-grade"]) $(q).append(...GRADES.map((g) => new Option(`Grade ${g}`, g)));
  const dayText = (date) => new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const clockText = (t) => { const [h, m] = t.split(":"); return `${h % 12 || 12}.${m} ${h < 12 ? "AM" : "PM"}`; };
  const whenText = (ms) => { const [date, time] = new Date(ms + 330 * 60_000).toISOString().split("T"); return `${dayText(date)}, ${clockText(time.slice(0, 5))}`; }; // Sri Lanka time
  const phoneText = (phone) => `0${phone.slice(2)}`;
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const whatsapp = (phone, words, cls) => { const a = make("a", "WhatsApp", cls); a.href = `https://wa.me/${phone}${words ? `?text=${encodeURIComponent(words)}` : ""}`; a.target = "_blank"; a.rel = "noopener"; return a; };
  const row = (title, more, ...acts) => {
    const li = document.createElement("li"), who = make("div", "", "who");
    who.append(make("b", title), make("span", more));
    li.append(who);
    if (acts.length) { const box = make("div", "", "acts"); box.append(...acts); li.append(box); }
    return li;
  };
  // A button that asks once more before it does something
  const sure = (text, again, path, value, done) => {
    const button = make("button", text);
    button.type = "button";
    button.onclick = async () => {
      if (!button.dataset.sure) { button.dataset.sure = "1"; button.textContent = again; return; }
      const res = await post(path, value).catch(() => null);
      if (res?.ok) done(); else button.textContent = "Did not work";
    };
    return button;
  };

  // Menu. The address keeps the place, so Back and refresh work: #/payments, or #/classes/zoom for one part of a page.
  // On a phone the menu is wider than the screen, so it moves to the open part
  const showLink = (a) => { const nav = a.parentNode; nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
  const showPage = () => {
    const [, wanted, part] = location.hash.split("/");
    const name = wanted !== "off" && document.querySelector(`[data-page="${CSS.escape(wanted || "")}"]`) ? wanted : "home";
    for (const el of document.querySelectorAll("[data-page]")) el.hidden = el.dataset.page !== name;
    for (const a of document.querySelectorAll(".side nav a")) {
      if (a.hash === `#/${name}`) { a.setAttribute("aria-current", "page"); showLink(a); document.title = `${a.textContent}, admin page`; } else a.removeAttribute("aria-current");
    }
    const target = part && document.getElementById(`at-${part}`);
    if (target) target.scrollIntoView();
    else scrollTo({ top: 0, behavior: "instant" });
  };
  addEventListener("hashchange", () => {
    showPage();
    if (!location.hash || location.hash === "#/home") loadWaiting();
    if (location.hash.startsWith("#/attendance")) loadAttendance($("#attend-date").value); // students may have joined since
    if (!location.hash.split("/")[2]) $("[data-page]:not([hidden]) h1").focus({ preventScroll: true });
  });
  showPage();

  let data, unpaid, schedule, waiting, students = [], materials = [];

  const load = async (month = "") => {
    if (!can("payments")) return;
    const res = await api(`/api/admin/orders?month=${month}`);
    if (!res.ok) { $("#sum").textContent = "Could not load the payments. Refresh the page."; return; }
    data = await res.json();
    $("#month").replaceChildren(...data.months.map((m) => new Option(monthName(m), m, false, m === data.month)));
    draw();
    drawHome();
  };
  const decide = async (order, paid) => {
    const res = await api("/api/admin/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: order.id, paid }) });
    if (!res.ok) $("#sum").textContent = (await res.json()).error;
    else { load(data.month); loadUnpaid(); }
  };
  const draw = () => {
    const grade = $("#grade").value, status = $("#status").value;
    const inGrade = data.orders.filter((o) => !grade || o.grade === Number(grade));
    const rows = inGrade.filter((o) => (status === "other" ? !["paid", "review"].includes(o.status) : status ? o.status === status : ["paid", "review"].includes(o.status)));
    const paid = inGrade.filter((o) => o.status === "paid" && o.mode === "live");
    const waiting = inGrade.filter((o) => o.status === "review").length;
    $("#sum").textContent = `${paid.length} paid, ${rupees(paid.reduce((n, o) => n + o.cents, 0))}. ${waiting} ${waiting === 1 ? "slip" : "slips"} to check.`;
    $("#list").replaceChildren(...rows.map((o) => {
      const li = document.createElement("li");
      const who = make("div", "", "who");
      const when = new Date(o.created).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
      who.append(make("b", o.name), make("span", `${o.kind === "enrol" ? "Enrolment fee" : `Grade ${o.grade}`}, ${rupees(o.cents)} by ${{ card: "card", cash: "cash" }[o.method] || "bank transfer"}, ${o.method === "cash" ? `given on ${dayText(o.day)}` : when}, ${o.id}`), ...(o.method === "cash" ? [make("span", `Recorded by ${o.who}`)] : []), ...(o.reason ? [make("span", `Cancelled: ${o.reason}`)] : []));
      const acts = make("div", "", "acts");
      if (o.slip) { const a = make("a", "See slip"); a.href = `/api/admin/slip?order=${o.id}`; a.target = "_blank"; acts.append(a); }
      const chat = make("a", "WhatsApp");
      chat.href = `https://wa.me/${o.phone}?text=${encodeURIComponent(o.status === "paid" ? `Hello ${o.name}, we received your ${feeName(o)}. Thank you!` : `Hello ${o.name}, about your ${feeName(o)}: `)}`;
      chat.target = "_blank";
      chat.rel = "noopener";
      acts.append(chat);
      if (o.status === "review") {
        const yes = make("button", "Mark as paid", "yes"), no = make("button", "Refuse");
        yes.onclick = () => decide(o, true);
        no.onclick = () => decide(o, false);
        acts.append(yes, no);
      }
      if (o.method === "bank" && o.status !== "review") {
        const undo = make("button", o.status === "paid" ? "Refuse instead" : "Mark as paid");
        undo.onclick = () => decide(o, o.status !== "paid");
        acts.append(undo);
      }
      if (o.method === "cash" && o.status === "paid") {
        const cancel = make("button", "Cancel payment");
        cancel.onclick = () => {
          const form = make("form", "", "edit");
          form.noValidate = true;
          form.append(group("Cancel this cash payment", input("reason", "Reason", { maxLength: 200, placeholder: "Wrong student" })));
          saver(form, "/api/admin/cash-cancel", () => ({ id: o.id, reason: form.elements.reason.value }), () => { load(data.month); loadUnpaid(); }, "Yes, cancel it");
          cancel.disabled = true;
          li.append(form);
          form.elements.reason.focus();
        };
        acts.append(cancel);
      }
      li.append(who, make("span", names[o.status] + (o.mode === "test" ? " (test)" : ""), `state ${o.status}`), acts);
      return li;
    }));
    if (!rows.length) $("#list").append(make("li", "Nothing here yet."));
  };
  $("#month").addEventListener("change", (e) => load(e.target.value));
  $("#grade").addEventListener("change", draw);
  $("#status").addEventListener("change", draw);
  // Students
  const loadStudents = async () => {
    if (!can("sir")) return;
    const res = await api("/api/admin/students");
    if (!res.ok) { $("#count").textContent = "Could not load the students. Refresh the page."; return; }
    students = (await res.json()).students;
    drawStudents();
  };
  const drawStudents = () => {
    const find = $("#find").value.trim().toLowerCase(), grade = $("#in-grade").value;
    const digits = find.replace(/\D/g, "").replace(/^0/, "");
    const rows = students.filter((s) => (!grade || (grade === "none" ? !s.grades.length : s.grades.includes(Number(grade))))
      && (!find || `${s.name} ${s.town}`.toLowerCase().includes(find) || (digits && s.phone.includes(digits))));
    $("#count").textContent = `${rows.length} ${rows.length === 1 ? "student" : "students"}`;
    $("#students").replaceChildren(...rows.map((s) => {
      const li = document.createElement("li"), who = make("div", "", "who"), acts = make("div", "", "acts");
      who.append(make("b", s.name), make("span", `Age ${s.age}, ${s.town}, 0${s.phone.slice(2)}`), ...(s.shares.length ? [make("span", `Shares this number with ${s.shares.join(", ")}`)] : []));
      const chat = make("a", "WhatsApp");
      chat.href = `https://wa.me/${s.phone}`;
      chat.target = "_blank";
      chat.rel = "noopener";
      const report = make("button", "Report"), qr = make("button", "QR card"), cash = make("button", "Record cash payment"), change = make("button", "Edit"), reset = make("button", "New password"), remove = make("button", "Delete");
      report.onclick = () => window.adminTools.openReport(s.id);
      qr.onclick = () => window.adminTools.openCard(s.id);
      cash.onclick = () => window.adminTools.openCash(s.id, s.grades);
      cash.hidden = !s.grades.length;
      change.onclick = () => {
        const form = make("form", "", "edit");
        form.noValidate = true;
        form.append(group(s.shares.length ? "Correct the details. A new number is for everyone who shares it." : "Correct the details", input("name", "Name", { maxLength: 80 }), input("town", "Town", { maxLength: 60 }), input("age", "Age", { inputMode: "numeric", maxLength: 2 }), input("phone", "WhatsApp", { type: "tel", maxLength: 20 })));
        fill(form, { ...s, phone: phoneText(s.phone) });
        saver(form, "/api/admin/student", () => ({ id: s.id, ...read(form, ["name", "town", "age", "phone"]) }), () => { loadStudents(); loadUnpaid(); loadAttendance(); });
        change.disabled = true;
        li.append(form);
        form.elements.name.focus();
      };
      reset.onclick = async () => {
        if (!reset.dataset.sure) { reset.dataset.sure = "1"; reset.textContent = s.shares.length ? "Yes, a new one for all who share it" : "Yes, make a new one"; return; }
        const res = await post("/api/admin/password", { id: s.id });
        if (!res.ok) { reset.textContent = "Did not work"; return; }
        const { password } = await res.json();
        reset.replaceWith(make("b", `New password: ${password}`));
        chat.textContent = "Send it on WhatsApp";
        chat.href = `https://wa.me/${s.phone}?text=${encodeURIComponent(`Hello ${s.name}, your new password for the maths website is ${password}`)}`;
      };
      remove.onclick = async () => {
        if (!remove.dataset.sure) { remove.dataset.sure = "1"; remove.textContent = `Yes, delete ${s.name}`; return; }
        const res = await post("/api/admin/remove", { id: s.id });
        if (res.ok) { loadStudents(); loadUnpaid(); loadAttendance(); loadWaiting(); } else remove.textContent = "Did not work";
      };
      acts.append(chat, report, cash, qr, change, reset, remove);
      li.append(who, make("span", s.grades.length ? `Grade ${s.grades.join(", ")}` : "Not enrolled", "state"), acts);
      return li;
    }));
    if (!rows.length) $("#students").append(make("li", "No students here yet."));
  };
  $("#find").addEventListener("input", drawStudents);
  $("#in-grade").addEventListener("change", drawStudents);

  // Class details, contact and bank. The server checks every value and sends back what it saved.
  const input = (name, text, more = {}) => {
    const label = make("label", text), el = document.createElement("input");
    Object.assign(el, { name, autocomplete: "off", ...more });
    label.append(el);
    return label;
  };
  const dayPicker = (name, text) => {
    const label = make("label", text), el = document.createElement("select");
    el.name = name;
    el.append(new Option("Not set", ""), ...["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => new Option(d)));
    label.append(el);
    return label;
  };
  const group = (title, ...fields) => {
    const set = document.createElement("fieldset");
    set.append(make("legend", title), ...fields);
    return set;
  };
  const fill = (form, values) => { for (const [name, value] of Object.entries(values)) if (form.elements[name]) form.elements[name].value = value; };
  const read = (form, names) => Object.fromEntries(names.map((n) => [n, form.elements[n].value]));
  // Adds the Save button. value() is what to send, done() gets what was saved.
  const saver = (form, path, value, done, text = "Save") => {
    const acts = make("div", "", "acts"), button = make("button", text, "yes"), said = make("span");
    said.setAttribute("role", "status");
    acts.append(button, said);
    form.append(acts);
    form.addEventListener("input", () => (said.textContent = ""));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      button.disabled = true;
      said.textContent = "Saving";
      try {
        const res = await post(path, await value()), answer = await res.json();
        if (res.ok) done(answer);
        said.textContent = res.ok ? "Saved" : answer.error;
      } catch (err) {
        said.textContent = err.cause === "form" ? err.message : "That did not save. Check your internet and try again.";
      }
      button.disabled = false;
    });
  };
  const classForm = ({ grade, ...start }) => {
    const box = document.createElement("details"), title = document.createElement("summary"), form = make("form", "", "edit");
    form.noValidate = true;
    const none = input("none", "No physical class", { type: "checkbox" }), off = none.firstElementChild;
    none.className = "check";
    const hall = [dayPicker("hallDay", "Day"), input("hallTime", "Time", { placeholder: "8.00 AM to 10.00 AM", maxLength: 40 }), input("hall", "Place", { placeholder: "Town, institute name", maxLength: 120 })];
    const hide = () => { for (const el of hall) el.hidden = off.checked; };
    off.onchange = hide;
    const show = (c) => {
      off.checked = c.hall === "none";
      fill(form, { ...c, hall: off.checked ? "" : c.hall });
      hide();
      title.replaceChildren(make("b", `Grade ${grade}`), make("span", [c.day && `${c.day} ${c.start} to ${c.end}`, c.price && `LKR ${c.price}`].filter(Boolean).join(", ") || "Not filled in yet"));
    };
    form.append(
      group("Online class", dayPicker("day", "Day"), input("start", "Starts", { type: "time" }), input("end", "Ends", { type: "time" })),
      group("Physical class", none, ...hall),
      group("Fee", input("price", STAFF.sir ? "Price for a month (LKR)" : "Price for a month (LKR). Only sir can change it.", { placeholder: "2,000", inputMode: "decimal", maxLength: 20, disabled: !STAFF.sir }))
    );
    saver(form, "/api/admin/class", () => ({ grade, ...read(form, ["day", "start", "end", "price", "hallDay", "hallTime", "hall"]), ...(off.checked ? { hallDay: "", hallTime: "", hall: "none" } : {}) }), (c) => { show(c); loadSchedule(); loadUnpaid(); });
    show(start);
    box.append(title, form);
    return box;
  };
  const loadDetails = async () => {
    if (!can("classes")) return;
    const res = await api("/api/admin/details");
    if (!res.ok) { $("#class-details").textContent = $("#contact").textContent = $("#settings").textContent = "Could not load the details. Refresh the page."; return; }
    const { classes, contact, settings } = await res.json(), form = $("#contact"), more = $("#settings");
    $("#class-details").replaceChildren(...classes.map(classForm));
    if (!contact) return; // an assistant
    form.append(
      group("Contact", input("whatsapp", "WhatsApp", { type: "tel", placeholder: "077 123 4567", maxLength: 20 }), input("phone", "Phone", { type: "tel", placeholder: "077 123 4567", maxLength: 20 }), input("facebook", "Facebook link", { type: "url", placeholder: "https://facebook.com/..." }), input("youtube", "YouTube link", { type: "url", placeholder: "https://youtube.com/..." })),
      group("Bank account", input("bankName", "Bank", { maxLength: 60 }), input("branch", "Branch", { maxLength: 60 }), input("accountName", "Account name", { maxLength: 80 }), input("accountNumber", "Account number", { inputMode: "numeric", maxLength: 30 }))
    );
    const show = ({ bank, ...rest }) => fill(form, { ...rest, ...bank });
    saver(form, "/api/admin/contact", () => ({ ...read(form, ["whatsapp", "phone", "facebook", "youtube"]), bank: read(form, ["bankName", "branch", "accountName", "accountNumber"]) }), show);
    show(contact);

    const fee = input("enrolFeeOn", "Ask new students for an enrolment fee", { type: "checkbox" }), on = fee.firstElementChild;
    fee.className = "check";
    more.append(group("Enrolment fee", fee, input("enrolFee", "Amount, paid once (LKR)", { placeholder: "500", inputMode: "decimal", maxLength: 20 })));
    const showSettings = (s) => { on.checked = s.enrolFeeOn; more.elements.enrolFee.value = s.enrolFee; };
    saver(more, "/api/admin/settings", () => ({ enrolFeeOn: on.checked, enrolFee: more.elements.enrolFee.value }), showSettings);
    showSettings(settings);
  };

  // Zoom links
  const loadLinks = async () => {
    if (!can("classes")) return;
    const res = await api("/api/admin/links");
    if (!res.ok) return;
    $("#links").replaceChildren(...(await res.json()).links.map(({ grade, url }) => {
      const li = document.createElement("li"), label = make("label", `Grade ${grade}`), input = document.createElement("input"), acts = make("div", "", "acts"), save = make("button", "Save");
      input.type = "url";
      input.value = url;
      input.placeholder = "https://zoom.us/j/...";
      const said = make("span");
      said.setAttribute("role", "status");
      save.onclick = async () => {
        const r = await post("/api/admin/link", { grade, url: input.value });
        said.textContent = r.ok ? (input.value.trim() ? "Saved" : "Link removed") : (await r.json()).error;
        if (r.ok) loadSchedule();
      };
      input.oninput = () => (said.textContent = "");
      label.append(input);
      acts.append(save, said);
      li.append(label, acts);
      return li;
    }));
  };
  // Home: what needs sir now, built from the other lists
  const drawHome = () => {
    if (!waiting || (can("payments") && (!data || !unpaid)) || (can("classes") && !schedule)) return;
    const go = (text, hash, first) => { const a = make("a", text); a.href = hash; if (first) a.onclick = first; return a; };
    const todo = (data?.waiting || []).map(({ month, count: n }) => row(`${count(n, "bank slip")} to check`, monthName(month), go("Check slips", "#/payments", () => { $("#grade").value = ""; $("#status").value = "review"; load(month); })));
    if (waiting.homework) todo.push(row(`${count(waiting.homework, "piece of homework", "pieces of homework")} to mark`, "Sent by students, with no mark yet", go("Mark homework", "#/homework")));
    if (waiting.questions) todo.push(row(`${count(waiting.questions, "new question")}`, "Waiting for your answer", go("Answer", "#/questions", () => { $("#ask-grade").value = ""; $("#ask-show").value = "new"; })));
    for (const g of unpaid?.grades || []) if (g.cents && g.students.length) todo.push(row(`${count(g.students.length, "student has", "students have")} not paid`, `Grade ${g.grade}, ${monthName(unpaid.month)}`, go("See who", "#/payments/unpaid", () => { $("#unpaid-grade").value = g.grade; drawUnpaid(); })));
    for (const g of schedule?.grades || []) if (g.next && !g.link) todo.push(row("Zoom link is missing", `Grade ${g.grade}, next class ${whenText(g.next.startsAt)}`, go("Add the link", "#/classes/zoom")));
    $("#todo").replaceChildren(...(todo.length ? todo : [make("li", "Nothing to do now.")]));
    if (!schedule) return;
    const next = schedule.grades.filter((g) => g.next).sort((a, b) => a.next.startsAt - b.next.startsAt);
    $("#next").replaceChildren(...(next.length ? next.map((g) => {
      const moved = g.changes.some((c) => c.day && c.date === g.next.date);
      return row(`Grade ${g.grade}`, whenText(g.next.startsAt) + (moved ? " (moved)" : ""), go("Cancel or move", "#/classes/change", () => pickChange(g.grade)));
    }) : [make("li", "No class times yet. Add them under Classes.")]));
  };

  const loadWaiting = async () => {
    const res = await api("/api/admin/waiting").catch(() => null);
    if (!res?.ok) { $("#todo").replaceChildren(make("li", "Could not load this list. Refresh the page.")); return; }
    waiting = await res.json();
    drawHome();
  };

  // Not paid this month
  const loadUnpaid = async () => {
    if (!can("payments")) return;
    const res = await api("/api/admin/unpaid");
    if (!res.ok) { $("#unpaid-sum").textContent = "Could not load this list. Refresh the page."; return; }
    const first = !unpaid;
    unpaid = await res.json();
    if (first) $("#unpaid-grade").value = (unpaid.grades.find((g) => g.cents && g.students.length) || unpaid.grades[0]).grade;
    $("#at-unpaid").textContent = `Not paid for ${monthName(unpaid.month)}`;
    drawUnpaid();
    drawHome();
  };
  const drawUnpaid = () => {
    const g = unpaid.grades.find((x) => x.grade === Number($("#unpaid-grade").value)), month = monthName(unpaid.month);
    if (!g.cents) { $("#unpaid-sum").textContent = `Grade ${g.grade} has no price yet. Add it under Classes.`; $("#unpaid").replaceChildren(); return; }
    $("#unpaid-sum").textContent = `${count(g.students.length, "student has", "students have")} not paid.${g.checking ? ` ${count(g.checking, "more has a slip", "more have slips")} for you to check.` : ""}`;
    // An address on sir's own computer is no use to a student
    const link = ["localhost", "127.0.0.1"].includes(location.hostname) ? "" : ` You can pay here: ${location.origin}/pay.html#grade-${g.grade}`;
    $("#unpaid").replaceChildren(...g.students.map((s) => row(s.name, phoneText(s.phone), whatsapp(s.phone, `Hello ${s.name}, this is a kind reminder that the Grade ${g.grade} maths fee for ${month} (${rupees(g.cents)}) is not paid yet.${link} If you have already paid, please ignore this message. Thank you!`, "chat"))));
  };
  $("#unpaid-grade").addEventListener("change", drawUnpaid);

  // Forms that add something
  const picker = (name, text, options) => {
    const label = make("label", text), el = document.createElement("select");
    el.name = name;
    el.append(...options.map(([value, words]) => new Option(words, value)));
    label.append(el);
    return label;
  };
  const gradeOptions = GRADES.map((g) => [g, `Grade ${g}`]);

  // Cancel or move one class
  const change = $("#change"), changeTo = [input("day", "New date", { type: "date" }), input("start", "Starts", { type: "time" }), input("end", "Ends", { type: "time" })];
  change.append(
    group("Which class", picker("grade", "Grade", gradeOptions), picker("date", "Class date", [])),
    group("What to do", picker("what", "Change", [["cancel", "Cancel this class"], ["move", "Move it to another time"]]), ...changeTo)
  );
  const showChange = () => { for (const el of changeTo) el.hidden = change.elements.what.value !== "move"; };
  const fillDates = () => {
    const g = schedule.grades.find((x) => x.grade === Number(change.elements.grade.value)), before = change.elements.date.value;
    const label = (date) => { const c = g.changes.find((x) => x.date === date); return dayText(date) + (!c ? "" : c.day ? ` (moved to ${dayText(c.day)})` : " (cancelled)"); };
    change.elements.date.replaceChildren(...(g.dates.length ? g.dates.map((d) => new Option(label(d), d)) : [new Option("No class time yet", "")]));
    if (g.dates.includes(before)) change.elements.date.value = before;
    change.elements.day.min = schedule.today;
  };
  const fillTimes = () => { const g = schedule.grades.find((x) => x.grade === Number(change.elements.grade.value)); change.elements.start.value = g.start; change.elements.end.value = g.end; };
  const pickChange = (grade) => { change.elements.grade.value = grade; fillDates(); fillTimes(); const next = schedule.grades.find((g) => g.grade === grade).next; if (next) change.elements.date.value = next.date; };
  change.elements.grade.onchange = () => { fillDates(); fillTimes(); };
  change.elements.what.onchange = showChange;
  showChange();
  saver(change, "/api/admin/change", () => ({ grade: Number(change.elements.grade.value), cancel: change.elements.what.value === "cancel", ...read(change, ["date", "day", "start", "end"]) }), () => { change.elements.day.value = ""; loadSchedule(); }, "Save the change");
  const loadSchedule = async () => {
    if (!can("classes")) return void loadAttendance();
    const res = await api("/api/admin/schedule");
    if (!res.ok) { $("#changes").replaceChildren(make("li", "Could not load the class dates. Refresh the page.")); return; }
    const first = !schedule;
    schedule = await res.json();
    if (first) { const next = schedule.grades.find((g) => g.next); if (next) change.elements.grade.value = $("#attend-grade").value = next.grade; fillTimes(); loadAttendance(); }
    fillDates();
    $("#changes").replaceChildren(...schedule.grades.flatMap((g) => g.changes.map((c) => row(
      `Grade ${g.grade}, ${dayText(c.date)}`,
      c.day ? `Moved to ${dayText(c.day)}, ${clockText(c.start)} to ${clockText(c.end)}` : "Cancelled",
      ...(c.undo ? [sure("Back to normal", "Yes, undo this change", "/api/admin/change-undo", { grade: g.grade, date: c.date }, loadSchedule)] : [])
    ))));
    drawHome();
  };

  // Notices
  const notice = $("#notice"), words = make("label", "Notice", "wide"), box = document.createElement("textarea");
  Object.assign(box, { name: "text", maxLength: 500, placeholder: "No class this Friday because of the holiday." });
  words.append(box);
  notice.append(group("New notice", words, picker("grade", "For", [[0, "All grades"], ...gradeOptions]), input("until", "Last day to show it", { type: "date" })));
  saver(notice, "/api/admin/notice", () => ({ grade: Number(notice.elements.grade.value), ...read(notice, ["text", "until"]) }), () => { notice.reset(); loadNotices(); }, "Add notice");
  const loadNotices = async () => {
    if (!can("classes")) return;
    const res = await api("/api/admin/notices");
    if (!res.ok) { $("#notices").replaceChildren(make("li", "Could not load the notices. Refresh the page.")); return; }
    const { today, notices } = await res.json();
    notice.elements.until.min = today;
    $("#notices").replaceChildren(...notices.map((n) => {
      const li = row(n.text, `${n.grade ? `Grade ${n.grade}` : "All grades"}, ${n.until < today ? "ended" : "until"} ${dayText(n.until)}`, sure("Delete", "Yes, delete it", "/api/admin/notice-remove", { id: n.id }, loadNotices));
      li.querySelector("b").className = "words";
      return li;
    }));
  };

  // Recordings and tutes
  const PDF_LIMIT = 10 * 1024 * 1024;
  const material = $("#material"), pdf = input("pdf", "PDF, up to 10 MB", { type: "file", accept: "application/pdf,.pdf" }), link = input("url", "Link", { type: "url", placeholder: "https://", maxLength: 1000 });
  material.append(group("Add a recording or tute", picker("grade", "Grade", gradeOptions), picker("kind", "Type", [["recording", "Recording"], ["tute", "Tute"]]), input("title", "Title", { maxLength: 100, placeholder: "Algebra, lesson 3" }), picker("from", "Add it as", [["url", "Link"], ["pdf", "PDF file"]]), link, pdf));
  const showFrom = () => { const file = material.elements.from.value === "pdf"; link.hidden = file; pdf.hidden = !file; };
  material.elements.from.onchange = showFrom;
  material.elements.kind.onchange = () => { material.elements.from.value = material.elements.kind.value === "tute" ? "pdf" : "url"; showFrom(); };
  showFrom();
  const base64 = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  saver(material, "/api/admin/material", async () => {
    const file = pdf.firstElementChild.files[0], isPdf = material.elements.from.value === "pdf";
    // Saves a long upload. The server checks the size again itself.
    if (isPdf && file?.size > PDF_LIMIT) throw new Error("That file is too big. Use one under 10 MB.", { cause: "form" });
    return { grade: Number(material.elements.grade.value), ...read(material, ["kind", "title"]), ...(isPdf ? { pdf: file ? await base64(file) : "" } : read(material, ["url"])) };
  }, () => { for (const n of ["title", "url", "pdf"]) material.elements[n].value = ""; loadMaterials(); }, "Add");
  const loadMaterials = async () => {
    if (!can("classes")) return;
    const res = await api("/api/admin/materials");
    if (!res.ok) { $("#materials").replaceChildren(make("li", "Could not load this list. Refresh the page.")); return; }
    materials = (await res.json()).materials;
    drawMaterials();
  };
  const drawMaterials = () => {
    const grade = $("#material-grade").value, rows = materials.filter((m) => !grade || m.grade === Number(grade));
    $("#materials").replaceChildren(...(rows.length ? rows.map((m) => {
      const open = make("a", "Open");
      open.href = `/api/admin/material?id=${m.id}`;
      open.target = "_blank";
      open.rel = "noopener";
      return row(m.title, `Grade ${m.grade}, ${m.kind === "tute" ? "tute" : "recording"}, ${m.pdf ? "PDF" : "link"}, added ${whenText(Date.parse(m.created)).split(", ")[0]}`, open, sure("Delete", "Yes, delete it", "/api/admin/material-remove", { id: m.id }, loadMaterials));
    }) : [make("li", "Nothing here yet.")]));
  };
  $("#material-grade").addEventListener("change", drawMaterials);

  // Login details
  const loadLogin = async () => {
    if (!can("sir")) return;
    const form = $("#login-details"), res = await api("/api/admin/login");
    if (!res.ok) { form.textContent = "Could not load the login details. Refresh the page."; return; }
    const secret = (name, text, autocomplete) => input(name, text, { type: "password", autocomplete });
    const rule = make("p", "", "wide"), fields = ["current", "user", "password", "again"];
    const show = ({ user, own }) => {
      form.reset();
      form.elements.user.value = user;
      rule.textContent = `8 letters or numbers, or more. Not an easy one like 12345678.${own ? " Leave both empty to keep the password you have." : ""}`;
    };
    form.append(
      group("First, your password now", secret("current", "Current password", "current-password")),
      group("New login", input("user", "User name", { autocomplete: "username", autocapitalize: "none", spellcheck: false, maxLength: 30 }), secret("password", "New password", "new-password"), secret("again", "New password again", "new-password"), rule)
    );
    saver(form, "/api/admin/login", () => read(form, fields), show, "Change login");
    show(await res.json());
  };

  // Attendance
  const loadAttendance = async (starts = "") => {
    if (!can("attendance")) return;
    const grade = $("#attend-grade").value, res = await api(`/api/admin/attendance?grade=${grade}&starts=${starts}`);
    if (!res.ok) { $("#attend-sum").textContent = "Could not load the attendance. Refresh the page."; return; }
    const a = await res.json();
    if (grade !== $("#attend-grade").value) return; // another grade was picked meanwhile
    $("#attend-date").replaceChildren(...(a.dates.length ? a.dates.map((d) => new Option(whenText(d.starts), d.starts, false, d.starts === a.starts)) : [new Option("No classes yet", "")]));
    $("#attend-sum").textContent = a.starts ? `${a.joined.length} joined, ${a.missed.length} did not.` : "No one has pressed the Zoom button for this grade yet.";
    const line = (s, text, cls) => { const li = row(s.name, phoneText(s.phone)); li.append(make("span", text, `state ${cls}`)); return li; };
    $("#attend").replaceChildren(...a.joined.map((s) => line(s, `Joined ${whenText(Date.parse(s.joined)).split(", ").pop()}`, "paid")), ...a.missed.map((s) => line(s, "Did not join", "review")));
  };
  $("#attend-grade").addEventListener("change", () => loadAttendance());
  $("#attend-date").addEventListener("change", (e) => loadAttendance(e.target.value));

  $("#log-out").onclick = async () => {
    const res = await post("/api/logout", {}).catch(() => null);
    if (res?.ok) location.replace("/account.html");
    else $("#log-out-problem").textContent = "Could not log out. Try again.";
  };
  // For admin-tests.js, which has Quizzes and Marks, admin-work.js, which has Homework and Questions, and the other admin files
  window.adminTools = { $, make, api, post, row, sure, input, picker, group, gradeOptions, count, dayText, phoneText, base64, saver, whatsapp, loadWaiting, can, monthName, whenText, reloadPayments: (month) => { load(month); loadUnpaid(); } };
  load();
  loadStudents();
  loadDetails();
  loadLinks();
  loadUnpaid();
  loadWaiting();
  loadSchedule();
  loadNotices();
  loadMaterials();
  loadLogin();
}
