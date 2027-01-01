// The first screen: today's classes, what is waiting, this month's money, and what is left to set up. Everything on it comes from the other screens.
{
  const { $, make, button, get, tell, offline, row, chip, go, outside, fillList, failed, count, rupees, dayText, timeOf, local, whenText, monthName, can, openers, loadWaiting } = window.adminTools;
  const { face, colour, icon, box } = Shell;
  $("#hello").textContent = `Hello, ${STAFF.sir ? "sir" : STAFF.name}`;
  $("#hello-face").append(face("pi"));
  $("#hello-day").textContent = dayText(local(Date.now()).slice(0, 10));
  $("#no-parts").hidden = STAFF.sir || STAFF.can.length > 0;
  $("#waiting-part").hidden = !["payments", "questions", "homework"].some(can);

  // Opens the scanner for today's physical class. With more than one, asks which. With none, sir picks the grade and date on the Attendance page.
  const scan = (grade) => window.adminTools.scan(grade);
  $("#scan-today").prepend(icon("qr"));
  $("#scan-today").onclick = async (e) => {
    const press = e.currentTarget;
    window.adminTools.scanSound(); // only while the button is pressed may a page turn its sound on
    press.disabled = true;
    const now = await get("/api/admin/hall-today");
    press.disabled = false;
    if (!now) return tell(offline, true);
    if ($('[data-page="today"]').hidden) return; // another screen was opened meanwhile
    if (!now.classes.length) { tell("No physical class today. Pick the grade and date."); location.hash = "#/attendance"; return; }
    if (now.classes.length === 1) return scan(now.classes[0].grade);
    const list = make("div", "", "which"), ask = box("Which class?", [list]);
    list.append(...now.classes.map((c) => {
      const b = button("", () => { ask.close(); scan(c.grade); }), words = make("span");
      b.style.setProperty("--c", colour(c.grade));
      words.append(make("b", `Grade ${c.grade}`), make("small", `${c.time}, ${c.hall}`));
      b.append(face(c.grade), words);
      return b;
    }));
  };

  const card = (grade, title, time, notes, ...buttons) => {
    const box = make("div", "", "today-card"), words = make("div"), acts = make("div", "", "acts");
    box.style.setProperty("--c", colour(grade));
    words.append(make("h3", title), make("p", time, "time"), ...notes);
    acts.append(...buttons);
    box.append(face(grade), words, ...(buttons.length ? [acts] : []));
    return box;
  };
  const drawClasses = ({ details, links, schedule }) => {
    const { today } = schedule, now = Date.now(), weekday = dayText(today).split(" ")[0].replace(",", ""), cards = [];
    for (const g of schedule.grades) {
      const d = details.classes.find((c) => c.grade === g.grade), url = links.find((l) => l.grade === g.grade)?.url, change = g.changes.find((c) => c.date === today), name = `Grade ${g.grade}`;
      if (g.next && local(g.next.startsAt).slice(0, 10) === today) {
        const on = now >= g.next.startsAt, moved = g.changes.some((c) => c.day && c.date === g.next.date);
        cards.push([g.next.startsAt, card(g.grade, name, `${timeOf(g.next.startsAt)} to ${timeOf(g.next.endsAt)}`, [chip(on ? "On now" : moved ? "Online, moved to today" : "Online"), " ", url ? chip("Zoom link is ready", "done") : chip("No Zoom link yet", "bad")],
          url ? outside("Start", url, "yes") : go("Add Zoom link", `#/classes/edit/${g.grade}`), go("Cancel or move", `#/classes/change/${g.grade}`))]);
      } else if (change) cards.push([Date.parse(today), card(g.grade, name, change.day ? `Moved to ${dayText(change.day)}` : "Cancelled today", [chip("Online", "late")], go("See the change", "#/classes/change"))]);
      else if (d.day === weekday) cards.push([now - 1, card(g.grade, name, "Finished for today", [chip("Online")])]);
      if (d.hallDay === weekday) cards.push([Date.parse(today) + 1, card(g.grade, name, d.hallTime, [chip("Physical class"), " ", make("span", Language.place(d.hall))], ...(can("attendance") ? [button("Scan QR", () => scan(g.grade), "yes"), go("Take attendance", `#/attendance/${g.grade}`)] : []))]);
    }
    cards.sort((a, b) => a[0] - b[0]);
    $("#today-classes").replaceChildren(...(cards.length ? cards.map(([, c]) => c) : [make("p", "No classes today.", "plate quiet-day")]));
    const next = schedule.grades.filter((g) => g.next && local(g.next.startsAt).slice(0, 10) !== today).sort((a, b) => a.next.startsAt - b.next.startsAt);
    fillList($("#coming-next"), next.map((g) => {
      const moved = g.changes.some((c) => c.day && c.date === g.next.date), li = row(`Grade ${g.grade}`, whenText(g.next.startsAt) + (moved ? " (moved)" : ""), go("Cancel or move", `#/classes/change/${g.grade}`));
      li.prepend(face(g.grade));
      if (!g.link) li.children[1].append(chip("No Zoom link yet", "bad"));
      return li;
    }), "No other classes are planned. Add the days and times under Class times.");
  };

  // What a new site needs, and the website pages. Gone when all are done. This browser remembers if sir closed it.
  const kept = () => { try { return localStorage.getItem("setup"); } catch { return null; } };
  $("#setup > summary").onclick = () => { try { localStorage.setItem("setup", $("#setup").open ? "closed" : "open"); } catch { /* storage is off */ } };
  const drawSetup = ({ details, links }, web) => {
    const { classes, contact } = details, gone = (list) => list.map((c) => c.grade), names = (list) => `${count(list.length, "grade")} left`, bank = contact.bank;
    const times = gone(classes.filter((c) => !c.day && !c.hallDay)), fees = gone(classes.filter((c) => !c.price)), zoom = gone(classes.filter((c) => (c.day || !c.hallDay) && !links.find((l) => l.grade === c.grade)?.url));
    const items = [
      ["Class times", times.length && names(times), `#/classes/edit/${times[0]}`], ["Fees", fees.length && names(fees), `#/classes/edit/${fees[0]}`], ["Zoom links", zoom.length && names(zoom), `#/classes/edit/${zoom[0]}`],
      ["Contact details", !contact.whatsapp && "Add WhatsApp", "#/settings/contact"], ["Bank details", !(bank.bankName && bank.accountName && bank.accountNumber) && "Add the account", "#/settings/bank"],
      ...window.adminTools.webParts(web, classes)
    ], left = items.filter(([, missing]) => missing);
    const first = $("#setup").hidden;
    $("#setup").hidden = !left.length;
    if (first) $("#setup").open = kept() === "open" || (!kept() && innerWidth > 860);
    $("#setup-left").textContent = `${items.length - left.length} of ${items.length} done`;
    $("#setup-list").replaceChildren(...items.map(([name, missing, href, few = missing]) => {
      const a = missing ? go("", href, "todo-item") : make("span", "", "todo-item done");
      a.append(make("b", name), make("span", missing ? few : "Done"));
      return a;
    }));
  };

  const drawWaiting = ({ now, orders }) => {
    if (!now || (can("payments") && !orders)) return failed($("#waiting-list"), "what is waiting");
    const todo = (orders?.waiting || []).map(({ month, count: n }) => row(`${count(n, "bank slip")} to check`, monthName(month), go("Check slips", `#/payments/waiting/${month}`)));
    if (now.questions) todo.push(row(count(now.questions, "new question"), "Waiting for your answer", go("Answer", "#/questions/new")));
    if (now.homework) todo.push(row(`${count(now.homework, "piece of homework", "pieces of homework")} to mark`, "Sent by students, with no mark yet", go("Mark homework", "#/homework")));
    fillList($("#waiting-list"), todo, "Nothing is waiting. Well done!");
  };
  const drawMoney = (orders, unpaid) => {
    if (!orders || !unpaid) return $("#money").replaceChildren(make("p", "Could not load the payments. Check your internet and refresh the page.", "plate"));
    const paid = orders.orders.filter((o) => o.status === "paid" && o.mode === "live"), owed = unpaid.grades.filter((g) => g.cents).reduce((n, g) => n + g.students.length, 0);
    const tile = (big, small, link) => { const box = make("div", "", "plate"); box.append(make("b", big), make("p", small), link); return box; };
    $("#money-title").textContent = monthName(orders.month);
    $("#money").replaceChildren(tile(rupees(paid.reduce((n, o) => n + o.cents, 0)), `Income from ${count(paid.length, "payment")}`, go("See payments", "#/payments")), tile(String(owed), owed === 1 ? "monthly fee is not paid" : "monthly fees are not paid", go("See who", "#/payments/unpaid")));
  };

  openers.today = async (args, still) => {
    const waiting = loadWaiting(), unpaid = can("payments") ? get("/api/admin/unpaid") : null, classes = can("classes") ? window.adminTools.loadClasses() : null, web = STAFF.sir ? get("/api/admin/website") : null;
    await Promise.all([
      waiting.then((w) => still() && drawWaiting(w)),
      unpaid && Promise.all([waiting, unpaid]).then(([w, u]) => still() && drawMoney(w.orders, u)),
      classes?.then(async (c) => {
        if (!still()) return;
        if (!c) return $("#today-classes").replaceChildren(make("p", "Could not load the classes. Check your internet and refresh the page.", "plate"));
        drawClasses(c);
        const pages = await web;
        if (pages && still()) drawSetup(c, pages);
      })
    ]);
  };
}
