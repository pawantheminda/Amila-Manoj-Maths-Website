// Sir's page: the menu, the screens, and what every screen uses. Each part of the menu has its own file: admin-today.js, admin-classes.js and so on.
{
  const { make, button, icon, box, ask, more } = Shell;
  const $ = (q) => document.querySelector(q);
  // What this person may use. An assistant gets only the parts sir turned on. The server checks every address itself.
  const can = (part) => STAFF.sir || STAFF.can.includes(part);

  // Address, group in the menu, name, who can open it (a part, "sir", or "" for everyone), more words for the search box, and what else it does, to show there
  const SCREENS = [
    ["today", "Today", "Today", "", "home start waiting to do income finish setting up"],
    ["classes", "Classes", "Class times", "classes", "day time zoom link fee price place edit details grade"],
    ["classes/change", "Classes", "Cancel or move", "classes", "class date holiday change postpone"],
    ["classes/files", "Classes", "Recordings", "classes", "video youtube drive link upload"],
    ["attendance", "Attendance", "Attendance", "attendance", "physical class hall scanner camera code present tick", "Scan QR cards"],
    ["attendance/online", "Attendance", "Online attendance", "attendance", "zoom joined"],
    ["attendance/cards", "Attendance", "QR cards", "attendance", "print card lost"],
    ["students", "Students", "Students", "sir", "find name phone number password delete edit list download"],
    ["payments", "Payments", "Payments", "payments", "bank slips check card income paid waiting money download"],
    ["payments/unpaid", "Payments", "Not paid", "payments", "reminder whatsapp owe fees"],
    ["payments/cash", "Payments", "Cash", "payments", "record money by hand"],
    ["quizzes", "Learning", "Quizzes", "marks", "questions answers publish"],
    ["marks", "Learning", "Marks", "marks", "paper test results average download"],
    ["homework", "Learning", "Homework", "homework", "marking photos due"],
    ["questions", "Learning", "Questions", "questions", "answer ask share"],
    ["papers", "Learning", "Papers", "papers", "past papers marking scheme pdf"],
    ["announcements", "Announcements", "Announcements", "announcements", "notice message tell students post"],
    ["reports", "Reports", "Monthly reports", "sir", "parents family comment print whatsapp"],
    ["website", "Website pages", "Website pages", "sir", "public pages home menu why us results students photos contact"],
    ["website/why", "Website pages", "Why Us", "sir", "photo degree university reasons join teacher about quote"],
    ["website/results", "Website pages", "Results", "sir", "exam passes A B C year O/L"],
    ["website/grades", "Website pages", "Lessons and maps", "sir", "grade page syllabus google map place"],
    ["website/albums", "Website pages", "Photo albums", "sir", "our students events pictures upload avurudu party"],
    ["website/contact", "Website pages", "Contact page", "sir", "place address map"],
    ["assistants", "Assistants", "Assistants", "sir", "helper staff login turn on off add"],
    ["assistants/records", "Assistants", "Who recorded what", "sir", "history log"],
    ["settings/rules", "Settings", "Class rules and fees", "sir", "enrolment fee price"],
    ["settings/contact", "Settings", "Contact details", "sir", "whatsapp phone facebook youtube"],
    ["settings/bank", "Settings", "Bank details", "sir", "account number branch transfer"],
    ["settings/login", "Settings", "Login details", "sir", "password user name change"],
    ["settings/backup", "Settings", "Backup", "sir", "download copy database save"]
  ].map(([id, group, name, part, words, also = ""]) => ({ id, group, name, part, words, also })).filter((s) => !s.part || can(s.part));
  const ICONS = { Today: "home", Classes: "classes", Attendance: "qr", Students: "students", Payments: "payments", Learning: "quizzes", Announcements: "bell", Reports: "report", "Website pages": "web", Assistants: "assistants", Settings: "settings" };
  // Addresses from before, for old links and bookmarks
  const OLD = { home: "today", "classes/details": "classes", "classes/zoom": "classes", "attendance/hall": "attendance", settings: "settings/rules", messages: "announcements", "messages/new": "announcements/new" };
  // The side menu in parts. SCREENS has the order for a phone, where the first four are at the bottom.
  const AREAS = [["", ["Today"]], ["Teaching", ["Classes", "Attendance", "Learning"]], ["People", ["Students", "Payments", "Announcements", "Reports"]], ["Site", ["Website pages", "Assistants", "Settings"]]];
  // data-can has one part or more. "sir" is for sir only.
  for (const el of document.querySelectorAll("[data-can]")) el.hidden = !el.dataset.can.split(" ").some(can);

  const rupees = (c) => `LKR ${Language.amount(c)}`;
  const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const dayText = (date) => new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const clockText = (t) => { const [h, m] = t.split(":"); return `${h % 12 || 12}.${m} ${h < 12 ? "AM" : "PM"}`; };
  const local = (ms) => new Date(ms + 330 * 60_000).toISOString(); // Sri Lanka time
  const timeOf = (ms) => clockText(local(ms).slice(11, 16));
  const whenText = (ms) => `${dayText(local(ms).slice(0, 10))}, ${timeOf(ms)}`;
  const phoneText = (phone) => `0${phone.slice(2)}`;
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const offline = "That did not work. Check your internet and try again.";
  const GRADES = [6, 7, 8, 9, 10, 11], gradeOptions = GRADES.map((g) => [g, `Grade ${g}`]);
  for (const id of ["grade", "in-grade", "material-grade", "unpaid-grade", "attend-grade", "quiz-grade", "marks-grade", "work-grade", "ask-grade", "past-grade", "hall-grade", "cards-grade", "report-grade"]) $(`#${id}`).append(...gradeOptions.map(([g, text]) => new Option(text, g)));

  // When the login has ended, go back to the Login page.
  const api = async (path, options) => {
    const res = await fetch(path, options);
    if (res.status === 401) location.replace("/account.html");
    return res;
  };
  const post = (path, value) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  // What an address answers, or null when it did not load
  const get = async (path) => { const res = await api(path).catch(() => null); return res?.ok ? res.json().catch(() => null) : null; };

  // A short message at the bottom of the screen: "Saved", or what went wrong
  let hush;
  const tell = (text, bad = false) => {
    const el = $("#told");
    el.className = bad ? "screen bad" : "screen";
    el.hidden = false;
    el.textContent = text;
    clearTimeout(hush);
    hush = setTimeout(() => { el.hidden = true; }, bad ? 9000 : 4000);
  };
  // Sends something and says how it went. Gives the answer, or null when it did not work.
  const act = async (path, value, words = "Saved") => {
    const res = await post(path, value).catch(() => null), answer = await res?.json().catch(() => null);
    if (res?.ok) { tell(words); return answer || {}; }
    tell(answer?.error || offline, true);
    return null;
  };
  // A button that asks before it does something
  const sure = (text, question, yes, path, value, done, { words = "Deleted", more: about = "" } = {}) => button(text, async () => {
    if (await ask(question, yes, about) && await act(path, value, words)) done();
  });

  // Lines of a list
  const chip = (text, look = "") => make("span", text, `tag ${look}`.trim());
  const go = (text, href, cls = "line") => { const a = make("a", text, cls); a.href = href; return a; };
  const outside = (text, href, cls = "line") => { const a = go(text, href, cls); a.target = "_blank"; a.rel = "noopener"; return a; };
  const whatsapp = (phone, words, cls = "line", text = "WhatsApp") => outside(text, `https://wa.me/${phone}${words ? `?text=${encodeURIComponent(words)}` : ""}`, cls);
  const row = (title, about, ...acts) => {
    const li = make("li"), who = make("div", "", "who");
    who.append(make("b", title), ...(about ? [make("span", about)] : []));
    li.append(who);
    if (acts.length) { const part = make("div", "", "acts"); part.append(...acts); li.append(part); }
    return li;
  };
  // Shows 20 lines at a time, with a search box on top when the list is long. Lines that do not show stay on the page, so a form still reads them.
  const lists = new WeakMap(), STEP = 20;
  const fillList = (ul, rows, empty, { search = rows.length > STEP, hint = "Search this list" } = {}) => {
    let list = lists.get(ul);
    if (!list) {
      const field = make("input"), top = make("div", "", "list-find"), foot = make("div", "", "list-foot"), seen = make("span");
      Object.assign(field, { type: "search", placeholder: hint, autocomplete: "off" });
      field.setAttribute("aria-label", hint);
      top.append(field);
      list = { field, top, foot, seen, limit: STEP, rows };
      field.oninput = (e) => { e.stopPropagation(); list.limit = STEP; list.draw(); };
      field.onkeydown = (e) => { if (e.key === "Enter") e.preventDefault(); };
      foot.append(seen, button("Show 20 more", () => { const next = list.limit; list.limit += STEP; list.draw(); list.hits[next]?.querySelector("a, button, input, summary")?.focus(); }));
      ul.before(top);
      ul.after(foot);
      list.draw = () => {
        const find = field.value.trim().toLowerCase(), plain = find.replace(/[\s-]/g, "").replace(/^\+?94(?=\d)/, "0");
        const has = (li) => { const words = li.querySelector(".who").textContent.toLowerCase(); return words.includes(find) || (/^\d{3,}$/.test(plain) && words.includes(plain)); };
        list.hits = find ? list.rows.filter(has) : list.rows;
        const show = new Set(list.hits.slice(0, list.limit));
        for (const li of list.rows) li.hidden = !show.has(li);
        ul.querySelector(".empty")?.remove();
        if (!list.hits.length) ul.append(make("li", list.rows.length ? "Nothing matches your search." : list.empty, "empty"));
        foot.hidden = list.hits.length <= list.limit;
        seen.textContent = `${Math.min(list.limit, list.hits.length)} of ${list.hits.length}`;
      };
      lists.set(ul, list);
    }
    Object.assign(list, { rows, empty });
    list.top.hidden = !search && !list.field.value.trim();
    ul.replaceChildren(...rows);
    list.draw();
  };
  const failed = (ul, what) => { ul.replaceChildren(make("li", `Could not load ${what}. Check your internet and refresh the page.`, "empty")); };

  // Parts of a form
  const input = (name, text, about = {}) => {
    const label = make("label", text), el = make("input");
    Object.assign(el, { name, autocomplete: "off", ...about });
    label.append(el);
    return label;
  };
  const picker = (name, text, options) => {
    const label = make("label", text), el = make("select");
    el.name = name;
    el.append(...options.map(([value, words]) => new Option(words, value)));
    label.append(el);
    return label;
  };
  const group = (title, ...fields) => {
    const set = make("fieldset");
    set.append(make("legend", title), ...fields);
    return set;
  };
  const fill = (form, values) => { for (const [name, value] of Object.entries(values)) if (form.elements[name]) form.elements[name].value = value; };
  const read = (form, names) => Object.fromEntries(names.map((n) => [n, form.elements[n].value]));
  const base64 = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  // Something was typed and not saved. Forms with data-keep are watched, and leaving the screen asks first.
  let dirty = false;
  const touch = (value = true) => { dirty = value; };
  $("main").addEventListener("input", (e) => { if (e.target.closest("[data-keep]")) dirty = true; });
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });
  // Adds the Save button, which stays at the bottom of the screen on a long form. path is an address, or what sends the value itself.
  // value() is what to send, done() gets what was saved.
  const saver = (form, path, value, done, text = "Save") => {
    const acts = make("div", "", "acts save-bar"), save = make("button", text, "yes"), said = make("span");
    said.setAttribute("role", "status");
    acts.append(save, said);
    form.append(acts);
    form.noValidate = true;
    form.oninput = () => { said.textContent = ""; said.className = ""; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      save.disabled = true;
      said.className = "";
      said.textContent = "Saving";
      let bad = "";
      const at = here;
      try {
        const what = await value(), res = await (typeof path === "string" ? post(path, what) : path(what)), answer = await res.json();
        // On a slow connection sir may be on another screen by now. That one stays, with what is typed in it.
        if (res.ok && at !== here) tell("Saved"); else if (res.ok) { dirty = false; done(answer); } else bad = answer.error;
      } catch (err) {
        bad = err.cause === "form" ? err.message : "That did not save. Check your internet and try again.";
        if (err.cause !== "form") console.error(err);
      }
      said.textContent = bad || "Saved";
      said.className = bad ? "bad" : "good";
      save.disabled = false;
    };
  };

  // Numbers beside the menu, where something waits
  const counts = {};
  const drawCounts = () => {
    for (const a of document.querySelectorAll("[data-count]")) {
      const n = a.dataset.count.split(" ").reduce((sum, id) => sum + (counts[id] || 0), 0);
      a.querySelector(".badge")?.remove();
      if (n) { const b = make("b", n, "badge"); b.setAttribute("aria-label", `${n} waiting`); a.append(b); }
    }
  };
  const setCounts = (value) => { Object.assign(counts, value); drawCounts(); };
  const loadWaiting = async () => {
    const [now, orders] = await Promise.all([get("/api/admin/waiting"), can("payments") ? get("/api/admin/orders") : null]);
    if (now) setCounts({ homework: now.homework, questions: now.questions });
    if (orders) setCounts({ payments: orders.waiting.reduce((n, w) => n + w.count, 0) });
    return { now, orders };
  };

  // Menu: at the side on a computer. On a phone the first four parts are at the bottom, and More has every screen.
  const groups = [...new Set(SCREENS.map((s) => s.group))].map((name) => ({ name, screens: SCREENS.filter((s) => s.group === name) }));
  const menuLink = ({ name, screens }) => {
    const a = make("a");
    a.href = `#/${screens[0].id}`;
    a.dataset.group = name;
    if (groups.findIndex((g) => g.name === name) < 4) a.className = "on-bar";
    a.dataset.count = screens.map((s) => s.id).join(" ");
    a.append(icon(ICONS[name]), make("span", name));
    return a;
  };
  const screenLink = (s) => { const a = make("a"); a.href = `#/${s.id}`; a.dataset.count = s.id; a.append(make("span", s.name)); return a; };
  // Finds a screen by its name. rest is hidden while something is typed.
  const finder = (rest) => {
    const part = make("div", "", "finder"), field = make("input"), found = make("div", "", "found");
    Object.assign(field, { type: "search", placeholder: "Find a screen", autocomplete: "off" });
    field.setAttribute("aria-label", "Find a screen");
    const hits = () => {
      const words = field.value.toLowerCase().split(/\s+/).filter(Boolean), all = (text) => words.every((w) => text.toLowerCase().includes(w));
      return words.length ? SCREENS.filter((s) => all(`${s.group} ${s.name} ${s.also} ${s.words}`)).sort((a, b) => all(`${b.name} ${b.also}`) - all(`${a.name} ${a.also}`)) : null;
    };
    field.oninput = () => {
      const list = hits();
      rest.hidden = Boolean(list);
      found.replaceChildren(...(list || []).map((s) => { const a = screenLink(s); if (s.also || s.name !== s.group) a.append(make("small", s.also || s.group)); return a; }), ...(list && !list.length ? [make("p", "No screen has that name.")] : []));
    };
    const clear = () => { field.value = ""; field.oninput(); };
    field.onkeydown = (e) => {
      if (e.key === "Enter") { const [first] = hits() || []; if (first) { e.preventDefault(); clear(); location.hash = `#/${first.id}`; } }
      if (e.key === "Escape" && field.value) { e.preventDefault(); clear(); }
    };
    found.onclick = (e) => { if (e.target.closest("a")) clear(); };
    part.append(field, found);
    return part;
  };
  const logOut = async () => {
    const res = await post("/api/logout", {}).catch(() => null);
    if (res?.ok) { dirty = false; location.replace("/account.html"); } else tell("Could not log out. Try again.", true);
  };
  const leaver = (b) => { b.replaceChildren(icon("leave"), make("span", "Log out")); return b; };
  // Each part of the side menu with what this person may open. A part with nothing in it is left out.
  const inAreas = AREAS.map(([title, names]) => [title, names.map((name) => groups.find((g) => g.name === name)).filter(Boolean)]).filter(([, list]) => list.length);
  const openMore = button("", () => {
    const all = make("div", "", "all-screens");
    for (const g of inAreas.flatMap(([, list]) => list)) { const links = make("div", "", "sheet-links"), title = make("h3"); title.append(icon(ICONS[g.name]), g.name); links.append(...g.screens.map(screenLink)); all.append(title, links); }
    const sheet = box("All screens", [finder(all), all, leaver(button("", logOut, "leave"))], "from-below dark");
    sheet.addEventListener("click", (e) => { if (e.target.closest("a")) sheet.close(); });
    for (const a of sheet.querySelectorAll("a")) if (a.hash === `#/${find().screen.id}`) a.setAttribute("aria-current", "page");
    drawCounts();
  }, "more-btn");
  openMore.append(icon("more"), make("span", "More"));
  openMore.dataset.count = groups.slice(4).flatMap((g) => g.screens.map((s) => s.id)).join(" "); // on a phone these parts are behind More
  for (const [title, list] of inAreas) $("#menu").append(...(title ? [make("p", title, "menu-part")] : []), ...list.map(menuLink));
  $("#menu").append(openMore);
  leaver($("#log-out"));
  $("#menu").before(finder($("#menu")));
  $("#log-out").onclick = logOut;
  for (const holder of document.querySelectorAll("[data-dots]")) holder.replaceWith(more(holder.dataset.dots, [...holder.children]));

  // Screens. The address keeps the place, so Back and refresh work: #/quizzes is a list, and #/quizzes/edit/5 is one quiz in it.
  const openers = {};
  const find = (hash = location.hash) => {
    const asked = hash.replace(/^#\/?/, ""), parts = (OLD[asked] || asked).split("/").filter(Boolean);
    for (let n = parts.length; n > 0; n--) { const screen = SCREENS.find((s) => s.id === parts.slice(0, n).join("/")); if (screen) return { screen, args: parts.slice(n) }; }
    return { screen: SCREENS[0], args: [] };
  };
  // One part of a screen at a time: its list, or one thing from the list
  const view = (id, name) => { for (const el of $(`[data-page="${id}"]`).querySelectorAll(":scope > [data-view]")) el.hidden = el.dataset.view !== name; };
  const setBack = (href, text) => { const a = $("#back"); a.hidden = !href; a.href = href; a.textContent = `← ${text}`; };
  let here = null, turn = 0, asking = false;
  const show = async (moved) => {
    const { screen, args } = find(), mine = ++turn;
    here = location.hash;
    dirty = false;
    for (const d of document.querySelectorAll("dialog[open]")) d.close();
    for (const el of document.querySelectorAll("[data-page]")) el.hidden = el.dataset.page !== screen.id;
    const { screens } = groups.find((g) => g.name === screen.group), at = [...$("#menu").querySelectorAll("a, button")], link = at.find((a) => a.dataset.group === screen.group);
    for (const a of at) a.removeAttribute("aria-current");
    link.setAttribute("aria-current", "page");
    if (!link.classList.contains("on-bar")) openMore.setAttribute("aria-current", "page");
    // Inside one thing there is a way back instead of the tabs
    $("#tabs").hidden = screens.length < 2 || args.length > 0;
    $("#tabs").replaceChildren(...screens.map((s) => { const a = screenLink(s); if (s === screen) a.setAttribute("aria-current", "page"); return a; }));
    drawCounts();
    setBack(args.length ? `#/${screen.id}` : "", screen.name);
    document.title = `${screen.name}, admin page`;
    scrollTo({ top: 0, behavior: "instant" });
    await openers[screen.id]?.(args, () => mine === turn);
    if (moved && mine === turn && !$("main").contains(document.activeElement)) $(`[data-page="${screen.id}"]`).querySelector(":scope > h1, :scope > .top h1, :scope > :not([hidden]) h1")?.focus({ preventScroll: true });
  };
  addEventListener("hashchange", async () => {
    if (location.hash === here) return;
    if (!dirty) return void show(true);
    // Back to where it was, until the answer
    const wanted = location.hash;
    history.pushState(null, "", here || location.pathname);
    if (asking) return;
    asking = true;
    const leave = await ask("Leave without saving?", "Yes, leave", "What you typed on this screen will be lost.");
    asking = false;
    if (leave) { dirty = false; location.hash = wanted; }
  });
  // Opens another screen, or this one again
  const open = (hash) => { if (location.hash === hash) show(true); else location.hash = hash; };
  // The address changes and the screen stays, for something new that now has its own number
  const rename = (hash) => { history.replaceState(null, "", hash); here = hash; };
  addEventListener("DOMContentLoaded", () => { show(false); if (find().screen.id !== "today") loadWaiting(); });

  window.adminTools = { $, make, button, api, post, get, act, tell, row, chip, go, outside, sure, fillList, failed, input, picker, group, fill, read, gradeOptions, GRADES, count, rupees, dayText, clockText, timeOf, local, phoneText, base64, saver, touch, whatsapp, loadWaiting, can, monthName, whenText, openers, view, setBack, open, rename, offline };
}
