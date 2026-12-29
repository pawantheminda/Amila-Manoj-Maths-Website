// The monthly report of one student, on sir's Students page. Nothing is sent from here: sir presses send in WhatsApp.
{
  const { $, make, api, input, group, saver, whatsapp } = window.adminTools;
  const form = $("#report-form"), label = make("label", "Comment, the family sees it", "wide"), comment = document.createElement("textarea"), ready = input("ready", "Ready. The family can see this report on their own page.", { type: "checkbox" });
  Object.assign(comment, { name: "comment", maxLength: 400, placeholder: "Good work this month. Practise fractions a little more." });
  label.append(comment);
  ready.className = "check";
  form.append(group("Add to the report", label, ready));
  let report = null, phone = "", dirty = false, turn = 0;

  const draw = () => {
    // What is typed shows at once, so a print is never without it
    $("#report").replaceChildren(ReportTools.sheet({ ...report, comment: comment.value.trim() }));
    // An address on sir's own computer is no use to a family
    const link = report.ready && !["localhost", "127.0.0.1"].includes(location.hostname) ? `${location.origin}/report.html?student=${report.student.id}&month=${report.month}` : "";
    const chat = whatsapp(phone, ReportTools.message({ ...report, comment: comment.value.trim() }, link), "chat");
    chat.textContent = "Send on WhatsApp";
    $("#report-chat").replaceChildren(chat);
  };
  const load = async (student, month = "") => {
    const mine = ++turn, res = await api(`/api/admin/report?student=${student}&month=${month}`).catch(() => null), value = await res?.json().catch(() => null);
    if (mine !== turn) return false;
    if (!res?.ok) { alert(value?.error || "That did not work. Check your internet and try again."); return false; }
    ({ report, phone } = value);
    comment.value = report.comment;
    form.elements.ready.checked = report.ready;
    form.querySelector("[role=status]").textContent = "";
    dirty = false;
    $("#report-month").replaceChildren(...value.months.map((m) => new Option(ReportTools.monthName(m), m, false, m === report.month)));
    draw();
    return true;
  };
  form.addEventListener("input", () => { dirty = true; draw(); });
  saver(form, "/api/admin/report", () => ({ student: report.student.id, month: report.month, comment: comment.value, ready: form.elements.ready.checked }), (saved) => { report = saved.report; dirty = false; draw(); });

  const leave = () => !dirty || confirm("Go without saving the comment?");
  $("#report-month").addEventListener("change", async (e) => {
    if (!leave() || !(await load(report.student.id, e.target.value))) e.target.value = report.month;
  });
  const show = (open) => {
    $("#student-lists").hidden = open;
    $("#student-report").hidden = !open;
    scrollTo({ top: 0, behavior: "instant" });
  };
  let title = "";
  const close = () => { dirty = false; show(false); document.title = title; $("#student-lists h1").focus({ preventScroll: true }); };
  window.adminTools.openReport = async (student) => {
    if (!(await load(student))) return;
    title = document.title;
    show(true);
    $("#report-title").focus({ preventScroll: true });
  };
  $("#report-back").onclick = () => { if (leave()) close(); };
  // The page's name becomes the name of the PDF
  const nameFile = () => { if (report && !$("#student-report").hidden) document.title = `Report ${report.student.name} ${ReportTools.monthName(report.month)}`; };
  $("#report-print").onclick = () => { nameFile(); print(); };
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });
}
