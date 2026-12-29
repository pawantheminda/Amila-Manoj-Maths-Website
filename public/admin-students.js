// The Students screen, for sir only. The server checks everything again.
{
  const { $, make, button, get, act, row, chip, whatsapp, sure, fillList, failed, input, group, fill, read, count, phoneText, monthName, saver, tell, openers, view, open } = window.adminTools;
  const { portrait, box, ask, more } = Shell;
  const photoOf = (s) => portrait(s.photo && `/api/admin/student-photo?student=${s.id}&v=${s.photo}`, s.grades[0]);
  const FEES = { paid: ["Paid", "done"], review: ["Waiting", "late"], none: ["Not paid", "bad"] };
  let students = [];

  const newPassword = async (s) => {
    if (!(await ask(`Make a new password for ${s.name}?`, "Yes, make a new one", s.shares.length ? `The old one stops working. The new one is also for ${s.shares.join(", ")}.` : "The old one stops working."))) return;
    const made = await act("/api/admin/password", { id: s.id }, "New password is ready");
    if (made) box("New password", [make("p", `For ${s.name}. Write it down or send it now. It does not show again.`), make("p", made.password, "secret"), whatsapp(s.phone, Language.say(s.lang, "Hello {name}, your new password for the maths website is {password}", { name: s.name, password: made.password }), "go", "Send it on WhatsApp")]);
  };
  // A brother or sister on the same WhatsApp number and password
  const addSibling = (s, done) => {
    const form = make("form", "", "edit"), sheet = box("Add a brother or sister", [make("p", `They use the same WhatsApp number and password as ${[s.name, ...s.shares].join(", ")}. The family then changes between the students in the menu at the top right of their page.`), form]);
    form.append(group("The new student", input("name", "Name", { maxLength: 80 }), input("town", "Town", { maxLength: 60, value: s.town }), input("age", "Age", { inputMode: "numeric", maxLength: 2 })));
    saver(form, "/api/admin/sibling", () => ({ id: s.id, ...read(form, ["name", "town", "age"]) }), () => { sheet.close(); tell("Added"); done(); }, "Add student");
    form.elements.name.focus();
  };
  const link = (text, href) => { const a = make("a", text); a.href = href; return a; };
  const draw = () => {
    const grade = $("#in-grade").value, state = $("#fee-state").value, one = Number(grade);
    const shown = (s) => s.grades.filter((g) => !one || g === one);
    const list = students.filter((s) => (!grade || (grade === "none" ? !s.grades.length : s.grades.includes(one))) && (!state || shown(s).some((g) => s.fees[g] === state)));
    $("#count").textContent = count(list.length, "student");
    fillList($("#students"), list.map((s) => {
      const li = row(s.name, `Age ${s.age}, ${s.town}, ${phoneText(s.phone)}`,
        whatsapp(s.phone, ""), more(`More for ${s.name}`, [
          link("Monthly report", `#/reports/${s.id}`), ...(s.grades.length ? [link("Record cash payment", `#/payments/cash/${s.id}/${s.grades[0]}`)] : []), link("QR card", `#/attendance/cards/${s.id}`),
          link("Edit details", `#/students/edit/${s.id}`), button("Add a brother or sister", () => addSibling(s, load)), button("New password", () => newPassword(s)),
          sure("Delete student", `Delete ${s.name}?`, "Yes, delete", "/api/admin/remove", { id: s.id }, load, { more: "Their classes, homework, marks and attendance are deleted too. This cannot be undone." })
        ])), chips = make("div", "", "chips");
      if (s.shares.length) li.firstChild.append(make("span", `Shares this number with ${s.shares.join(", ")}`));
      chips.append(...(s.grades.length ? shown(s).map((g) => { const [text, look] = FEES[s.fees[g]] || ["", ""]; return chip(`Grade ${g}${text ? `: ${text}` : ""}`, look); }) : [chip("Not enrolled")]));
      li.firstChild.append(chips);
      li.prepend(photoOf(s));
      return li;
    }), students.length ? "No students match. Change the grade, the month or what to show." : "No students yet. They make their own account on the Login page.", { search: students.length > 0, hint: "Search by name, town or number" });
  };
  const load = async () => {
    const value = await get(`/api/admin/students?month=${$("#fee-month").value}`);
    if (!value) { failed($("#students"), "the students"); return false; }
    students = value.students;
    $("#fee-month").replaceChildren(...value.months.map((m) => new Option(monthName(m), m, false, m === value.month)));
    draw();
    return true;
  };
  $("#fee-month").addEventListener("change", load);
  for (const id of ["#in-grade", "#fee-state"]) $(id).addEventListener("change", draw);
  const drawSiblings = (s) => {
    const others = students.filter((x) => x.id !== s.id && x.phone === s.phone);
    $("#siblings").hidden = false;
    $("#siblings").replaceChildren(make("h2", "Brothers and sisters"), make("p", others.length ? "On the same WhatsApp number and password:" : "Nobody else uses this number."), ...others.map((x) => link(x.name, `#/students/edit/${x.id}`)),
      button("Add a brother or sister", () => addSibling(s, async () => { if (await load()) drawSiblings(students.find((x) => x.id === s.id) || s); })));
  };
  openers.students = async ([what, id], still) => {
    view("students", what === "edit" ? "edit" : "list");
    const form = $("#student-form");
    form.replaceChildren();
    $("#student-photo").hidden = $("#siblings").hidden = true;
    if (!(await load())) return void (what === "edit" && form.append(make("p", "Could not load the student. Check your internet and refresh the page.")));
    if (what !== "edit" || !still()) return;
    const s = students.find((x) => x.id === Number(id));
    if (!s) return open("#/students");
    $("#student-title").textContent = s.name;
    $("#student-photo").hidden = !s.photo;
    if (s.photo) $("#student-photo").replaceChildren(photoOf(s), sure("Remove the photo", `Remove the photo of ${s.name}?`, "Yes, remove it", "/api/admin/student-photo-remove", { student: s.id }, () => { $("#student-photo").hidden = true; }, { words: "Removed", more: "The family can add another one." }));
    drawSiblings(s);
    form.append(group(s.shares.length ? `Correct the details. A new number is also for ${s.shares.join(", ")}.` : "Correct the details", input("name", "Name", { maxLength: 80 }), input("town", "Town", { maxLength: 60 }), input("age", "Age", { inputMode: "numeric", maxLength: 2 }), input("phone", "WhatsApp", { type: "tel", maxLength: 20 })));
    fill(form, { ...s, name: s.saved, phone: phoneText(s.phone) });
    saver(form, "/api/admin/student", () => ({ id: s.id, ...read(form, ["name", "town", "age", "phone"]) }), () => { tell("Saved"); open("#/students"); });
  };
}
