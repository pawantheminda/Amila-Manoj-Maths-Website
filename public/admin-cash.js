// Record cash payment, on the Payments page. The server checks everything again.
{
  const { $, make, api, input, picker, group, gradeOptions, monthName, saver, can, reloadPayments } = window.adminTools;
  const form = $("#cash"), late = () => { form.querySelector("[role=status]").textContent = "Could not load the students. Refresh the page."; };
  form.append(group("Record cash payment", picker("grade", "Grade", gradeOptions), picker("student", "Student", []), picker("month", "For the month", []), input("amount", "Amount (LKR)", { inputMode: "decimal", maxLength: 20 }), input("date", "Date the cash was given", { type: "date" })));
  const f = form.elements;
  let turn = 0;
  const load = async (student = "") => {
    if (!can("payments")) return;
    const mine = ++turn, month = f.month.value, res = await api(`/api/admin/cash?grade=${f.grade.value}`).catch(() => null);
    if (mine !== turn) return;
    if (!res?.ok) return late();
    const a = await res.json();
    f.student.replaceChildren(new Option(a.students.length ? "Pick a student" : "No students in this grade", ""), ...a.students.map((s) => new Option(`${s.name}, 0${s.phone.slice(2)}`, s.id, false, s.id === student)));
    f.month.replaceChildren(...a.months.map((m) => new Option(monthName(m), m, false, m === (month || a.month))));
    f.amount.value = a.cents ? (a.cents / 100).toLocaleString("en-US") : "";
    f.date.max = a.today;
    f.date.value ||= a.today;
  };
  saver(form, "/api/admin/cash", () => ({ grade: Number(f.grade.value), student: Number(f.student.value) || 0, month: f.month.value, amount: f.amount.value, date: f.date.value }), () => { f.student.value = ""; reloadPayments(f.month.value); }, "Record payment");
  f.grade.addEventListener("change", () => load());
  // From a student on the Students page
  window.adminTools.openCash = async (student, grades) => {
    location.hash = "#/payments/cash";
    f.grade.value = grades[0];
    await load(student);
    f.student.focus({ preventScroll: true });
  };
  load();
}
