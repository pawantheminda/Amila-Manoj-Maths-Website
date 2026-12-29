// The monthly reports of one student, for the family. The server sends only the ones sir has marked ready.
{
  const $ = (q) => document.querySelector(q);
  const query = new URLSearchParams(location.search), student = Number(query.get("student")) || null;
  let turn = 0;
  const load = async (month) => {
    const mine = ++turn;
    $("#say").textContent = "";
    try {
      const more = new URLSearchParams({ ...(student && { student }), ...(month && { month }) }), res = await fetch(`api/report?${more}`), value = await res.json();
      if (mine !== turn) return; // another month was picked meanwhile
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      const { months, report } = value;
      document.title = `${t("Report")} ${report.student.name} ${ReportTools.monthName(report.month)}`; // the name of a saved PDF
      $("#month").replaceChildren(...months.map((m) => new Option(ReportTools.monthName(m), m, false, m === report.month)));
      $("#tools").hidden = false;
      $("#report").replaceChildren(ReportTools.sheet(report));
    } catch { if (mine === turn) $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  };
  $("#month").addEventListener("change", (e) => load(e.target.value));
  $("#print").onclick = () => print();
  load(query.get("month"));
}
