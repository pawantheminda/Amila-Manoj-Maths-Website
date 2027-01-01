// The first screen: the numbers, today's classes, what is waiting, the income, quick actions, and what is left to set up. Everything on it comes from the other screens.
{
  const { $, make, button, get, tell, offline, row, chip, go, outside, fillList, failed, count, rupees, dayText, timeOf, local, whenText, monthName, can, openers, loadWaiting } = window.adminTools;
  const { face, colour, icon, box } = Shell;
  const greeting = (hour) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
  const drawHello = () => {
    const now = local(Date.now());
    $("#hello").textContent = `${greeting(Number(now.slice(11, 13)))}, ${STAFF.sir ? "sir" : STAFF.name}`;
    $("#hello-day").textContent = dayText(now.slice(0, 10));
  };
  const drawCount = (n, what = "class") => { $("#hello-count").hidden = false; $("#hello-count").textContent = n ? `${count(n, what, `${what}es`)} today` : `No ${what}es today`; };
  $("#hello-face").append(face("pi"));
  $("#no-parts").hidden = STAFF.sir || STAFF.can.length > 0;
  for (const el of document.querySelectorAll(".number")) { const place = make("span", "", "number-icon"); place.append(icon(el.dataset.icon)); el.prepend(place); }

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
  const hallCard = (grade, time, hall) => card(grade, `Grade ${grade}`, time, [chip("Physical class"), " ", make("span", hall)], ...(can("attendance") ? [button("Scan QR", () => scan(grade), "yes"), go("Take attendance", `#/attendance/${grade}`)] : []));
  const showCards = (cards) => $("#today-classes").replaceChildren(...(cards.length ? cards : [make("p", "No classes today. Enjoy the free day!", "calm")]));
  const drawClasses = ({ details, links, schedule }) => {
    const { today } = schedule, now = Date.now(), weekday = dayText(today).split(" ")[0].replace(",", ""), cards = [];
    let held = 0; // a class that was cancelled or moved away shows, and is not counted
    for (const g of schedule.grades) {
      const d = details.classes.find((c) => c.grade === g.grade), url = links.find((l) => l.grade === g.grade)?.url, change = g.changes.find((c) => c.date === today), name = `Grade ${g.grade}`;
      if (g.next && local(g.next.startsAt).slice(0, 10) === today) {
        const on = now >= g.next.startsAt, moved = g.changes.some((c) => c.day && c.date === g.next.date);
        held++;
        cards.push([g.next.startsAt, card(g.grade, name, `${timeOf(g.next.startsAt)} to ${timeOf(g.next.endsAt)}`, [chip(on ? "On now" : moved ? "Online, moved to today" : "Online"), " ", url ? chip("Zoom link is ready", "done") : chip("No Zoom link yet", "bad")],
          url ? outside("Start", url, "yes") : go("Add Zoom link", `#/classes/edit/${g.grade}`, "yes"), go("Cancel or move", `#/classes/change/${g.grade}`))]);
      } else if (change) cards.push([Date.parse(today), card(g.grade, name, change.day ? `Moved to ${dayText(change.day)}` : "Cancelled today", [chip("Online", "late")], go("See the change", "#/classes/change"))]);
      else if (d.day === weekday) { held++; cards.push([now - 1, card(g.grade, name, "Finished for today", [chip("Online")])]); }
      if (d.hallDay === weekday) { held++; cards.push([Date.parse(today) + 1, hallCard(g.grade, d.hallTime, Language.place(d.hall))]); }
    }
    cards.sort((a, b) => a[0] - b[0]);
    drawCount(held);
    showCards(cards.map(([, c]) => c));
    const next = schedule.grades.filter((g) => g.next && local(g.next.startsAt).slice(0, 10) !== today).sort((a, b) => a.next.startsAt - b.next.startsAt);
    fillList($("#coming-next"), next.map((g) => {
      const moved = g.changes.some((c) => c.day && c.date === g.next.date), li = row(`Grade ${g.grade}`, whenText(g.next.startsAt) + (moved ? " (moved)" : ""), go("Cancel or move", `#/classes/change/${g.grade}`));
      li.prepend(face(g.grade));
      if (!g.link) li.children[1].append(chip("No Zoom link yet", "bad"));
      return li;
    }), "No other classes are planned. Add the days and times under Class times.");
  };

  // What a new site needs, and the website pages. A slim bar that opens the list, and gone when all are done. This browser remembers if sir left it open.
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
    if (first) $("#setup").open = kept() === "open";
    $("#setup-bar").style.width = `${Math.round(((items.length - left.length) / items.length) * 100)}%`;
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
  // The amounts are dots until the eye is pressed, and dots again each time Today opens. While they are dots, the page has no amount in it.
  let income = null, shown = false;
  const DOTS = "••••••", eyes = [...document.querySelectorAll(".eye")];
  const amount = (place, cents, text) => { place.textContent = shown ? text(cents) : DOTS; if (shown) place.removeAttribute("aria-label"); else place.setAttribute("aria-label", "Hidden"); return place; };
  const drawIncome = () => {
    for (const b of eyes) { b.replaceChildren(icon(shown ? "eyeOff" : "eye")); b.title = shown ? "Hide the amounts" : "Show the amounts"; b.setAttribute("aria-label", b.title); b.hidden = !income; }
    if (!income) return;
    const now = income.at(-1), most = Math.max(...income.map((m) => m.cents)), bars = make("ul", "", "bars");
    amount($("#number-income"), now.cents, rupees);
    $("#income-about").textContent = count(now.count, "payment");
    if (!most) return $("#income-part").replaceChildren(make("p", "No payments in these months yet. They show here when the first one comes in.", "calm"));
    bars.append(...income.map((m) => {
      const li = make("li"), bar = make("i"), [name] = monthName(m.month).split(" "), [short, whole] = [make("span", name.slice(0, 3)), make("span", monthName(m.month), "only-read")];
      bar.style.height = `${(m.cents / most) * 100}%`;
      short.setAttribute("aria-hidden", "true");
      li.title = `${monthName(m.month)}, ${count(m.count, "payment")}`;
      const space = make("div");
      space.append(amount(make("b"), m.cents, (c) => Language.amount(c)), bar);
      li.append(whole, space, short);
      return li;
    }));
    $("#income-part").replaceChildren(bars, make("p", "In rupees, by the month the fee is for.", "calm-note"));
  };
  for (const b of eyes) b.onclick = () => { shown = !shown; drawIncome(); };
  const hide = () => { shown = false; drawIncome(); };
  addEventListener("pagehide", hide); // Back to this page may show it just as it was left
  addEventListener("hashchange", hide);
  const lost = "Could not load this. Check your internet and refresh the page.";
  const drawNumbers = ({ now, orders }, unpaid) => {
    const put = (id, n) => { $(id).textContent = n ?? "–"; };
    put("#number-students", now?.students);
    put("#number-check", orders?.waiting.reduce((n, w) => n + w.count, 0));
    put("#number-unpaid", unpaid?.grades.filter((g) => g.cents).reduce((n, g) => n + g.students.length, 0));
    $("#check-link").href = `#/payments/waiting${orders?.waiting.length ? `/${orders.waiting[0].month}` : ""}`;
  };

  // Students make their own account, with a password only they know. A brother or sister is added by sir.
  const addStudent = () => {
    const link = `${location.origin}/account.html#create`, mine = ["localhost", "127.0.0.1"].includes(location.hostname); // an address on sir's own computer is no use to a family
    const list = make("div", "", "ways"), way = (title, about, ...acts) => { const part = make("div"), line = make("div", "", "acts"); line.append(...acts); part.append(make("h3", title), make("p", about), line); return part; };
    const copy = button("Copy the link", async () => { try { await navigator.clipboard.writeText(link); tell("Link copied"); } catch { tell("Could not copy the link.", true); } sheet.close(); });
    const close = (a) => { a.addEventListener("click", () => sheet.close()); return a; };
    list.append(
      way("A new family", mine ? "They make their own account on the Login page of the website. The link to send shows here when the site is online." : "They make their own account with their WhatsApp number. Send them this link.", ...(mine ? [] : [close(outside("Send on WhatsApp", `https://wa.me/?text=${encodeURIComponent(`Create your account for the maths classes here: ${link}`)}`, "yes")), copy])),
      way("A brother or sister", "Find the student who is here already, press the three dots, then Add a brother or sister.", close(go("Open Students", "#/students")))
    );
    const sheet = box("Add student", [list]);
  };
  const QUICK = [["classes", "web", "Add Zoom link", "#/classes"], ["announcements", "bell", "New announcement", "#/announcements/new"], ["payments", "payments", "Record cash", "#/payments/cash"], ["marks", "quizzes", "New quiz", "#/quizzes/new"], ["sir", "students", "Add student", addStudent]].filter(([part]) => can(part));
  $("#quick").append(...QUICK.map(([, picture, text, does]) => { const el = typeof does === "string" ? go("", does, "quick-one") : button("", does, "quick-one"); el.append(icon(picture), make("span", text)); return el; }));
  $("#quick-part").hidden = !QUICK.length;

  openers.today = async (args, still) => {
    drawHello();
    hide();
    const waiting = loadWaiting(), pay = can("payments"), unpaid = pay ? get("/api/admin/unpaid") : null, money = pay ? get("/api/admin/income") : null, classes = can("classes") ? window.adminTools.loadClasses() : null, web = STAFF.sir ? get("/api/admin/website") : null;
    await Promise.all([
      waiting.then((w) => still() && drawWaiting(w)),
      Promise.all([waiting, unpaid]).then(([w, u]) => still() && drawNumbers(w, u)),
      money?.then((value) => {
        if (!still()) return;
        income = value?.months || null;
        if (!income) { $("#number-income").textContent = "–"; $("#income-part").replaceChildren(make("p", lost, "calm")); }
        drawIncome();
      }),
      // With only Attendance there are no class details, just the physical classes of today
      !classes && can("attendance") && get("/api/admin/hall-today").then((value) => {
        if (!still()) return;
        if (!value) return $("#today-classes").replaceChildren(make("p", lost, "calm"));
        drawCount(value.classes.length, "physical class");
        showCards(value.classes.map((c) => hallCard(c.grade, c.time, c.hall)));
      }),
      classes?.then(async (c) => {
        if (!still()) return;
        if (!c) return $("#today-classes").replaceChildren(make("p", lost, "calm"));
        drawClasses(c);
        const pages = await web;
        if (pages && still()) drawSetup(c, pages);
      })
    ]);
  };
}
