// Physical classes on the Attendance page: scanning QR cards, ticking names, and cards to print.
{
  const { $, make, api, post, row, count, dayText, phoneText, can } = window.adminTools;
  const button = (text, click, cls) => { const b = make("button", text, cls); b.type = "button"; b.onclick = click; return b; };
  const offline = "That did not work. Check your internet and try again.";
  const fees = { paid: "Paid", review: "Slip to check", none: "Not paid" };
  const grade = $("#hall-grade"), date = $("#hall-date");
  let turn = 0;

  const tell = (text) => { $("#hall-said").textContent = text; };
  const load = async () => {
    if (!can("attendance")) return;
    const mine = ++turn, res = await api(`/api/admin/presence?grade=${grade.value}&date=${date.value}`).catch(() => null), a = await res?.json().catch(() => null);
    if (mine !== turn) return; // another class was picked meanwhile
    if (!res?.ok) { $("#hall-sum").textContent = a?.error || "Could not load the names. Refresh the page."; $("#hall").replaceChildren(); return; }
    date.max = a.today;
    date.value = a.date;
    $("#hall-dates").replaceChildren(new Option(a.dates.length ? "Pick a date" : "None yet", ""), ...a.dates.map((d) => new Option(`${dayText(d.date)} (${d.count})`, d.date, false, d.date === a.date)));
    const here = a.rows.filter((s) => s.how).length;
    $("#hall-sum").textContent = `${here} present, ${a.rows.length - here} not marked.`;
    $("#hall").replaceChildren(...a.rows.map((s) => {
      const li = row(s.name, s.how ? `${s.how === "qr" ? "QR card" : "Ticked by hand"}, marked by ${s.who}` : phoneText(s.phone)), tick = make("label", "", "check"), box = document.createElement("input"), at = [grade.value, date.value];
      Object.assign(box, { type: "checkbox", checked: Boolean(s.how) });
      box.setAttribute("aria-label", `${s.name} is present`);
      box.onchange = async () => {
        box.disabled = true;
        const saved = await post("/api/admin/presence", { student: s.id, grade: Number(at[0]), date: at[1], present: box.checked }).catch(() => null);
        if (!saved?.ok) { box.checked = !box.checked; tell(saved ? (await saved.json()).error : offline); } else tell("");
        box.disabled = false;
        await load();
        $("#hall").querySelector(`[aria-label="${CSS.escape(`${s.name} is present`)}"]`)?.focus({ preventScroll: true });
      };
      tick.append(box, "Present");
      li.append(...(s.fee ? [make("span", fees[s.fee], `state ${s.fee === "paid" ? "paid" : "review"}`)] : []), tick);
      return li;
    }));
    if (!a.rows.length) $("#hall").append(make("li", "No students are enrolled in this grade yet."));
  };
  for (const el of [grade, date]) el.addEventListener("change", () => { tell(""); load(); });
  $("#hall-dates").addEventListener("change", (e) => { if (e.target.value) { date.value = e.target.value; tell(""); load(); } });
  $("#hall-scan").onclick = async () => {
    const res = await post("/api/admin/checkin-start", { grade: Number(grade.value), date: date.value }).catch(() => null), a = await res?.json().catch(() => null);
    tell(res?.ok ? `Ready for Grade ${a.grade}, ${dayText(a.date)}. Now scan the cards with your phone's camera. Log in on that phone first.` : a?.error || offline);
  };
  $("#hall-refresh").onclick = load;

  // Cards
  let shown = "";
  const cards = async (query) => {
    shown = query;
    const res = await api(`/api/admin/cards?${query}`).catch(() => null), a = await res?.json().catch(() => null);
    if (!res?.ok) { $("#cards-sum").textContent = a?.error || offline; return; }
    $("#cards-sum").textContent = a.cards.length ? count(a.cards.length, "card") : "No students are enrolled in this grade yet.";
    $("#cards-local").hidden = !QrTools.isLocal(a.site);
    $("#cards-print").hidden = !a.cards.length;
    $("#cards").replaceChildren(...a.cards.map((c) => {
      const box = QrTools.card(c, a.site), fresh = button("Lost? Make a new card", async () => {
        if (!fresh.dataset.sure) { fresh.dataset.sure = "1"; fresh.textContent = "Yes, stop the old card"; return; }
        const made = await post("/api/admin/card-new", { student: c.id }).catch(() => null);
        if (made?.ok) cards(shown); else fresh.textContent = "Did not work";
      }, "screen");
      box.append(fresh);
      return box;
    }));
  };
  $("#cards-show").onclick = () => cards(`grade=${$("#cards-grade").value}`);
  $("#cards-print").onclick = () => print();
  window.adminTools.openCard = (student) => { location.hash = "#/attendance/cards"; cards(`student=${student}`); };

  // Back from scanning in another tab
  document.addEventListener("visibilitychange", () => { if (!document.hidden && location.hash.startsWith("#/attendance")) load(); });
  addEventListener("hashchange", () => { if (location.hash.startsWith("#/attendance")) load(); });
  load();
}
