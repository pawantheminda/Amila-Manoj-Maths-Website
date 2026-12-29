// Attendance: scanning QR cards and ticking names at a physical class, who joined online, and cards to print.
{
  const { $, make, button, api, get, post, act, tell, row, chip, fillList, failed, count, dayText, phoneText, whenText, timeOf, offline, openers } = window.adminTools;
  const fees = { paid: ["Paid", "done"], review: ["Waiting", "late"], none: ["Not paid", "bad"] };
  const grade = $("#hall-grade"), date = $("#hall-date");
  const portrait = (s, g) => Shell.portrait(s.photo && `/api/admin/student-photo?student=${s.id}&v=${s.photo}`, g);
  const show = () => { window.adminTools.setBack("", ""); $("#tabs").hidden = false; }; // an address with a grade in it is still the same screen
  let turn = 0;

  const said = (text) => { $("#hall-said").hidden = !text; $("#hall-said").textContent = text; };
  said("");
  const load = async () => {
    const mine = ++turn, res = await api(`/api/admin/presence?grade=${grade.value}&date=${date.value}`).catch(() => null), a = await res?.json().catch(() => null);
    if (mine !== turn) return false; // another class was picked meanwhile
    if (!res?.ok) { $("#hall-sum").textContent = a?.error || ""; failed($("#hall"), "the names"); return false; }
    date.max = a.today;
    date.value = a.date;
    $("#hall-dates").replaceChildren(new Option(a.dates.length ? "Pick a date" : "None yet", ""), ...a.dates.map((d) => new Option(`${dayText(d.date)} (${d.count})`, d.date, false, d.date === a.date)));
    const here = a.rows.filter((s) => s.how).length;
    $("#hall-sum").textContent = `${here} present, ${a.rows.length - here} not marked.`;
    fillList($("#hall"), a.rows.map((s) => {
      const li = row(s.name, s.how ? `${s.how === "qr" ? "QR card" : "Ticked by hand"}, marked by ${s.who}` : phoneText(s.phone)), tick = make("label", "", "check"), box = make("input"), at = [grade.value, date.value];
      Object.assign(box, { type: "checkbox", checked: Boolean(s.how) });
      box.setAttribute("aria-label", `${s.name} is present`);
      box.onchange = async () => {
        box.disabled = true;
        if (!(await act("/api/admin/presence", { student: s.id, grade: Number(at[0]), date: at[1], present: box.checked }, box.checked ? `${s.name} is present` : `${s.name} is not marked now`))) box.checked = !box.checked;
        box.disabled = false;
        await load();
        $("#hall").querySelector(`[aria-label="${CSS.escape(`${s.name} is present`)}"]`)?.focus({ preventScroll: true });
      };
      tick.append(box, "Present");
      li.prepend(portrait(s, Number(at[0])));
      li.append(...(s.fee ? [chip(...fees[s.fee])] : []), tick);
      return li;
    }), "No students are enrolled in this grade yet.", { hint: "Search by name or number" });
    return true;
  };
  for (const el of [grade, date]) el.addEventListener("change", () => { said(""); load(); });
  $("#hall-dates").addEventListener("change", (e) => { if (e.target.value) { date.value = e.target.value; said(""); load(); } });
  $("#hall-scan").onclick = async () => {
    const res = await post("/api/admin/checkin-start", { grade: Number(grade.value), date: date.value }).catch(() => null), a = await res?.json().catch(() => null);
    if (res?.ok) said(`Ready for Grade ${a.grade}, ${dayText(a.date)}. Now scan the cards with your phone's camera. Log in on that phone first.`); else tell(a?.error || offline, true);
  };
  $("#hall-refresh").onclick = load;
  openers.attendance = async ([asked], still) => {
    show();
    // From Today: the class of this grade, now
    if ([...grade.options].some((o) => o.value === asked)) { grade.value = asked; date.value = ""; said(""); }
    const scan = hall.scanNext;
    hall.scanNext = false;
    const loaded = await load();
    if (scan && still()) { if (loaded) hall.scan(); else tell(offline, true); }
  };
  // Back from scanning in another tab
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$('[data-page="attendance"]').hidden) load(); });

  // For the scanner, in admin-scan.js
  // scanNext: the scanner was asked for on Today, and opens when the names are here
  const hall = window.adminTools.hall = { scanNext: false, fees, portrait, load, picked: () => ({ grade: Number(grade.value), date: date.value }) };

  // Online: marked when a student presses the Zoom button
  const loadOnline = async (starts = "") => {
    const g = $("#attend-grade").value, a = await get(`/api/admin/attendance?grade=${g}&starts=${starts}`);
    if (g !== $("#attend-grade").value) return; // another grade was picked meanwhile
    if (!a) { $("#attend-sum").textContent = ""; return failed($("#attend"), "the attendance"); }
    $("#attend-date").replaceChildren(...(a.dates.length ? a.dates.map((d) => new Option(whenText(d.starts), d.starts, false, d.starts === a.starts)) : [new Option("No classes yet", "")]));
    $("#attend-sum").textContent = a.starts ? `${a.joined.length} joined, ${a.missed.length} did not.` : "";
    const line = (s, text, look) => { const li = row(s.name, phoneText(s.phone)); li.append(chip(text, look)); return li; };
    fillList($("#attend"), [...a.joined.map((s) => line(s, `Joined ${timeOf(Date.parse(s.joined))}`, "done")), ...a.missed.map((s) => line(s, "Did not join", "bad"))], "No one has pressed the Zoom button for this grade yet.");
  };
  $("#attend-grade").addEventListener("change", () => loadOnline());
  $("#attend-date").addEventListener("change", (e) => loadOnline(e.target.value));
  openers["attendance/online"] = () => loadOnline($("#attend-date").value);

  // Cards
  let cardTurn = 0, cardsLocal = false;
  const cards = async (query) => {
    const mine = ++cardTurn;
    $("#cards").replaceChildren();
    $("#cards-print").hidden = $("#cards-local").hidden = true;
    $("#cards-sum").textContent = "Loading";
    const res = await api(`/api/admin/cards?${query}`).catch(() => null), a = await res?.json().catch(() => null);
    if (mine !== cardTurn) return;
    if (!res?.ok || !a) { $("#cards-sum").textContent = a?.error || offline; return; }
    cardsLocal = a.local;
    $("#cards-local").hidden = !a.cards.length || !a.local;
    // One after another, so a phone keeps up
    for (const c of a.cards) {
      const card = make("div", "", "card-one"), img = await QrTools.card(c, a.site, c.photo && `/api/admin/student-photo?student=${c.id}&v=${c.photo}`).catch(() => null);
      if (mine !== cardTurn) return;
      if (!img) { $("#cards-sum").textContent = "The cards could not be drawn. Refresh the page."; return; }
      card.append(img, button("Lost? Make a new card", async () => {
        if (await Shell.ask(`Make a new card for ${c.name}?`, "Yes, make a new card", "The old card stops working at once.") && await act("/api/admin/card-new", { student: c.id }, "New card is ready. Print it again.")) cards(query);
      }, "screen"));
      $("#cards").append(card);
    }
    $("#cards-sum").textContent = a.cards.length ? count(a.cards.length, "card") : "No students are enrolled in this grade yet.";
    $("#cards-print").hidden = !a.cards.length;
  };
  $("#cards-grade").addEventListener("change", (e) => { window.adminTools.rename("#/attendance/cards"); show(); cards(`grade=${e.target.value}`); });
  $("#cards-print").onclick = async () => { if (!cardsLocal || await Shell.ask("Print cards that will not work online?", "Print anyway", "They have the address of this computer. Write the address of the site after SITE_URL in .env and restart the site first.")) print(); };
  openers["attendance/cards"] = ([student]) => {
    show();
    return cards(student ? `student=${Number(student) || 0}` : `grade=${$("#cards-grade").value}`);
  };
}
