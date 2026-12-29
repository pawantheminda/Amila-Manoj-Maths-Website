// The monthly report of one student, under Messages and reports. Nothing is sent from here: sir presses send in WhatsApp.
{
  const { $, make, api, get, row, go, fillList, failed, input, group, saver, touch, tell, whatsapp, phoneText, openers, view, open, offline } = window.adminTools;
  const form = $("#report-form"), label = make("label", "Comment, the family sees it", "wide"), comment = document.createElement("textarea"), ready = input("ready", "Ready. The family can see this report on their own page.", { type: "checkbox" });
  Object.assign(comment, { name: "comment", maxLength: 400, placeholder: "Good work this month. Practise fractions a little more." });
  label.append(comment);
  ready.className = "check";
  form.append(group("Add to the report", label, ready));
  let report = null, phone = "", lang = "en", turn = 0, students = [];

  const draw = () => {
    // What is typed shows at once, so a print is never without it
    $("#report").replaceChildren(ReportTools.sheet({ ...report, comment: comment.value.trim() }));
    // An address on sir's own computer is no use to a family
    const link = report.ready && !["localhost", "127.0.0.1"].includes(location.hostname) ? `${location.origin}/report.html?student=${report.student.id}&month=${report.month}` : "";
    const chat = whatsapp(phone, ReportTools.message({ ...report, comment: comment.value.trim() }, link, lang), "line", "Send on WhatsApp");
    $("#report-chat").replaceChildren(chat);
  };
  const load = async (student, month = "") => {
    const mine = ++turn, res = await api(`/api/admin/report?student=${student}&month=${month}`).catch(() => null), value = await res?.json().catch(() => null);
    if (mine !== turn) return false;
    if (!res?.ok) { tell(value?.error || offline, true); return false; }
    ({ report, phone, lang } = value);
    comment.value = report.comment;
    form.elements.ready.checked = report.ready;
    form.querySelector("[role=status]").textContent = "";
    touch(false);
    $("#report-title").textContent = report.student.name;
    $("#report-month").replaceChildren(...value.months.map((m) => new Option(ReportTools.monthName(m), m, false, m === report.month)));
    draw();
    return true;
  };
  form.addEventListener("input", draw);
  saver(form, "/api/admin/report", () => ({ student: report.student.id, month: report.month, comment: comment.value, ready: form.elements.ready.checked }), (saved) => { report = saved.report; draw(); tell("Saved"); });

  // The month is in the address, so Back and refresh keep it, and leaving a comment that is not saved asks first
  $("#report-month").addEventListener("change", (e) => { const month = e.target.value; e.target.value = report.month; open(`#/reports/${report.student.id}/${month}`); });
  const drawStudents = () => {
    const grade = Number($("#report-grade").value);
    fillList($("#report-students"), students.filter((s) => !grade || s.grades.includes(grade)).map((s) => {
      const li = row(s.name, `${s.grades.length ? `Grade ${s.grades.join(", ")}` : "Not enrolled"}, ${phoneText(s.phone)}`, go("Open report", `#/reports/${s.id}`));
      li.prepend(Shell.face(s.grades[0]));
      return li;
    }), students.length ? "No students in this grade yet." : "No students yet.", { search: students.length > 0, hint: "Search by name or number" });
  };
  $("#report-grade").addEventListener("change", drawStudents);
  openers.reports = async ([student, month]) => {
    view("reports", student ? "one" : "list");
    if (student) return void ((await load(Number(student) || 0, month)) || open("#/reports"));
    const value = await get("/api/admin/students");
    if (!value) return failed($("#report-students"), "the students");
    ({ students } = value);
    drawStudents();
  };
  // The page's name becomes the name of the PDF
  const nameFile = () => { if (report && !$("#student-report").hidden) document.title = `Report ${report.student.name} ${ReportTools.monthName(report.month)}`; };
  $("#report-print").onclick = () => { nameFile(); print(); };
}
