// Classes: times, fees and Zoom links, one date cancelled or moved, recordings and tutes, and notices. The server checks everything again.
{
  const { $, make, get, post, row, chip, go, outside, sure, fillList, failed, input, picker, group, fill, read, gradeOptions, dayText, clockText, whenText, base64, saver, tell, can, openers, view, open } = window.adminTools;
  const { face, colour } = Shell;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  // Everything about the classes, for these screens and Today. Null when it did not load.
  const loadClasses = async () => {
    const [details, links, schedule] = await Promise.all(["details", "links", "schedule"].map((name) => get(`/api/admin/${name}`)));
    return details && links && schedule ? { details, links: links.links, schedule } : null;
  };
  window.adminTools.loadClasses = loadClasses;

  // One coloured card for each grade
  const drawCards = ({ details, links, schedule }) => $("#class-cards").replaceChildren(...details.classes.map((c) => {
    const box = make("div", "", "card mini"), top = make("div", "", "banner"), grade = make("span", "Grade", "grade"), info = make("div", "", "info"), next = schedule.grades.find((g) => g.grade === c.grade)?.next, url = links.find((l) => l.grade === c.grade)?.url;
    box.style.setProperty("--c", colour(c.grade));
    grade.append(make("b", c.grade));
    top.append(grade, face(c.grade));
    info.append(
      make("p", c.day ? `Online: ${c.day}, ${clockText(c.start)} to ${clockText(c.end)}` : "No online class time yet", c.day ? "when" : ""),
      make("p", c.hall === "none" ? "No physical class" : c.hallDay ? `Physical: ${c.hallDay}, ${c.hallTime}, ${c.hall}` : "No physical class time yet"),
      make("p", c.price ? `LKR ${c.price} a month` : "No fee yet"), ...(next ? [make("p", `Next class: ${whenText(next.startsAt)}`)] : []),
      url ? chip("Zoom link is ready", "done") : chip("No Zoom link yet", "bad"), go("Edit", `#/classes/edit/${c.grade}`)
    );
    box.append(top, info);
    return box;
  }));

  // "8.00 AM to 10.00 AM", as the site shows it, and the two times in it. Null when it was written another way.
  const twoTimes = (text) => {
    const all = [...String(text).matchAll(/(\d{1,2})[.:](\d{2})\s*(AM|PM)/gi)];
    return all.length === 2 ? all.map(([, h, m, half]) => `${String((h % 12) + (half.toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0")}:${m}`) : null;
  };
  const dayPicker = (name) => picker(name, "Day", [["", "Not set"], ...DAYS.map((d) => [d, d])]);
  const editClass = (c, url) => {
    const form = $("#class-form"), none = input("none", "This grade has no physical class", { type: "checkbox" }), off = none.lastElementChild, times = twoTimes(c.hallTime);
    const hall = [dayPicker("hallDay"), input("hallStart", "Starts", { type: "time" }), input("hallEnd", "Ends", { type: "time" }), input("hall", "Place", { placeholder: "Town, institute name", maxLength: 120 })];
    // An older time that was typed in another way stays until new times are picked
    const kept = c.hallTime && !times ? [make("p", `Saved time now: ${c.hallTime}. Pick two times to change it.`, "wide soft")] : [];
    none.className = "check";
    const hide = () => { for (const el of [...hall, ...kept]) el.hidden = off.checked; };
    off.onchange = hide;
    const title = $("#class-title");
    title.replaceChildren(face(c.grade), `Grade ${c.grade}`);
    form.replaceChildren(
      group("Online class", dayPicker("day"), input("start", "Starts", { type: "time" }), input("end", "Ends", { type: "time" })),
      group("Zoom link. Students see it only when the class opens.", Object.assign(input("url", "Link", { type: "url", placeholder: "https://zoom.us/j/...", maxLength: 1000 }), { className: "wide" })),
      group("Physical class", none, ...hall, ...kept),
      group("Fee", input("price", STAFF.sir ? "Price for a month (LKR)" : "Price for a month (LKR). Only sir can change it.", { placeholder: "2,000", inputMode: "decimal", maxLength: 20, disabled: !STAFF.sir }))
    );
    off.checked = c.hall === "none";
    fill(form, { ...c, url, hall: off.checked ? "" : c.hall, hallStart: times?.[0] ?? "", hallEnd: times?.[1] ?? "" });
    hide();
    saver(form, async ({ link, ...value }) => {
      const res = await post("/api/admin/class", value);
      return !res.ok || link === url ? res : post("/api/admin/link", { grade: c.grade, url: link });
    }, () => {
      const { hallStart, hallEnd } = read(form, ["hallStart", "hallEnd"]);
      if (!off.checked && !hallStart !== !hallEnd) throw new Error("Pick the start time and the end time of the physical class.", { cause: "form" });
      if (!off.checked && hallStart && hallEnd <= hallStart) throw new Error("The physical class must end after it starts.", { cause: "form" });
      const hallTime = hallStart ? `${clockText(hallStart)} to ${clockText(hallEnd)}` : times ? "" : c.hallTime;
      return { grade: c.grade, link: form.elements.url.value.trim(), ...read(form, ["day", "start", "end", "price", "hallDay", "hall"]), hallTime, ...(off.checked ? { hallDay: "", hallTime: "", hall: "none" } : {}) };
    }, () => { tell(`Saved Grade ${c.grade}`); open("#/classes"); });
  };
  openers.classes = async ([what, grade], still) => {
    const editing = what === "edit";
    view("classes", editing ? "edit" : "list");
    if (editing) { $("#class-title").textContent = `Grade ${Number(grade) || ""}`; $("#class-form").replaceChildren(); }
    const all = await loadClasses();
    if (!still()) return;
    const c = all?.details.classes.find((x) => x.grade === Number(grade));
    if (!all) (editing ? $("#class-form") : $("#class-cards")).replaceChildren(make("p", "Could not load the classes. Check your internet and refresh the page."));
    else if (!editing) drawCards(all);
    else if (c) editClass(c, all.links.find((l) => l.grade === c.grade)?.url || "");
    else open("#/classes");
  };

  // Cancel or move one class
  let schedule;
  const change = $("#change"), changeTo = [input("day", "New date", { type: "date" }), input("start", "Starts", { type: "time" }), input("end", "Ends", { type: "time" })], f = change.elements;
  change.append(
    group("Which class", picker("grade", "Grade", gradeOptions), picker("date", "Class date", [])),
    group("What to do", picker("what", "Change", [["cancel", "Cancel this class"], ["move", "Move it to another time"]]), ...changeTo)
  );
  const showChange = () => { for (const el of changeTo) el.hidden = f.what.value !== "move"; };
  const picked = () => schedule.grades.find((x) => x.grade === Number(f.grade.value));
  const fillDates = () => {
    const g = picked(), before = f.date.value;
    const label = (date) => { const c = g.changes.find((x) => x.date === date); return dayText(date) + (!c ? "" : c.day ? ` (moved to ${dayText(c.day)})` : " (cancelled)"); };
    f.date.replaceChildren(...(g.dates.length ? g.dates.map((d) => new Option(label(d), d)) : [new Option("No class time yet", "")]));
    if (g.dates.includes(before)) f.date.value = before;
    f.day.min = schedule.today;
    f.start.value = g.start;
    f.end.value = g.end;
  };
  f.grade.addEventListener("change", fillDates);
  f.what.addEventListener("change", showChange);
  showChange();
  const loadSchedule = async () => {
    const value = await get("/api/admin/schedule");
    if (!value) { failed($("#changes"), "the class dates"); return false; }
    schedule = value;
    fillList($("#changes"), schedule.grades.flatMap((g) => g.changes.map((c) => {
      const li = row(`Grade ${g.grade}, ${dayText(c.date)}`, c.day ? `Moved to ${dayText(c.day)}, ${clockText(c.start)} to ${clockText(c.end)}` : "Cancelled",
        ...(c.undo ? [sure("Back to normal", "Undo this change?", "Yes, back to normal", "/api/admin/change-undo", { grade: g.grade, date: c.date }, async () => { if (await loadSchedule()) fillDates(); }, { words: "Back to normal", more: `Grade ${g.grade}, ${dayText(c.date)}. The class will be at its usual day and time.` })] : []));
      li.prepend(face(g.grade));
      return li;
    })), "No class is cancelled or moved.");
    return true;
  };
  saver(change, async (value) => {
    if (value.cancel && !(await Shell.ask(`Cancel Grade ${value.grade} on ${dayText(value.date)}?`, "Yes, cancel the class", "Students will see that it is cancelled."))) throw new Error("Nothing was changed.", { cause: "form" });
    return post("/api/admin/change", value);
  }, () => {
    if (!f.date.value) throw new Error("This grade has no class time yet. Add it under Class times.", { cause: "form" });
    return { grade: Number(f.grade.value), cancel: f.what.value === "cancel", ...read(change, ["date", "day", "start", "end"]) };
  }, async () => { f.day.value = ""; if (await loadSchedule()) fillDates(); }, "Save the change");
  openers["classes/change"] = async ([grade], still) => {
    window.adminTools.setBack("", "");
    $("#tabs").hidden = false;
    if (!(await loadSchedule()) || !still()) return;
    const next = schedule.grades.filter((g) => g.next).sort((a, b) => a.next.startsAt - b.next.startsAt)[0], start = schedule.grades.find((g) => g.grade === Number(grade)) || next;
    if (start) f.grade.value = start.grade;
    fillDates();
    if (start?.next) f.date.value = start.next.date;
  };

  // Recordings and tutes
  const PDF_LIMIT = 10 * 1024 * 1024;
  let materials = [];
  const material = $("#material"), pdf = input("pdf", "PDF, up to 10 MB", { type: "file", accept: "application/pdf,.pdf" }), link = input("url", "Link", { type: "url", placeholder: "https://", maxLength: 1000 }), m = material.elements;
  material.append(group("Recording or tute", picker("grade", "Grade", gradeOptions), picker("kind", "Type", [["recording", "Recording"], ["tute", "Tute"]]), input("title", "Title", { maxLength: 100, placeholder: "Algebra, lesson 3" }), picker("from", "Add it as", [["url", "Link"], ["pdf", "PDF file"]]), link, pdf));
  const showFrom = () => { const file = m.from.value === "pdf"; link.hidden = file; pdf.hidden = !file; };
  m.from.addEventListener("change", showFrom);
  m.kind.addEventListener("change", () => { m.from.value = m.kind.value === "tute" ? "pdf" : "url"; showFrom(); });
  saver(material, "/api/admin/material", async () => {
    const file = m.pdf.files[0], isPdf = m.from.value === "pdf";
    // Saves a long upload. The server checks the size again itself.
    if (isPdf && file?.size > PDF_LIMIT) throw new Error("That file is too big. Use one under 10 MB.", { cause: "form" });
    return { grade: Number(m.grade.value), ...read(material, ["kind", "title"]), ...(isPdf ? { pdf: file ? await base64(file) : "" } : read(material, ["url"])) };
  }, () => { tell("Saved"); open("#/classes/files"); }, "Add");
  const drawMaterials = () => {
    const grade = Number($("#material-grade").value);
    fillList($("#materials"), materials.filter((x) => !grade || x.grade === grade).map((x) => {
      const li = row(x.title, `Grade ${x.grade}, ${x.kind === "tute" ? "tute" : "recording"}, ${x.pdf ? "PDF" : "link"}, added ${whenText(Date.parse(x.created)).split(", ").slice(0, -1).join(", ")}`, outside("Open", `/api/admin/material?id=${x.id}`),
        Shell.more(`More for ${x.title}`, [sure("Delete", `Delete "${x.title}"?`, "Yes, delete it", "/api/admin/material-remove", { id: x.id }, loadMaterials, { more: "Students cannot open it any more." })]));
      li.prepend(face(x.grade));
      return li;
    }), "Nothing here yet. Press Add recording or tute.");
  };
  const loadMaterials = async () => {
    const value = await get("/api/admin/materials");
    if (!value) return failed($("#materials"), "this list");
    ({ materials } = value);
    drawMaterials();
  };
  $("#material-grade").addEventListener("change", drawMaterials);
  openers["classes/files"] = async ([what]) => {
    view("classes/files", what === "new" ? "new" : "list");
    if (what !== "new") return loadMaterials();
    material.reset();
    if ($("#material-grade").value) m.grade.value = $("#material-grade").value;
    showFrom();
  };

  // Notices
  const notice = $("#notice"), words = make("label", "Notice", "wide"), text = make("textarea");
  Object.assign(text, { name: "text", maxLength: 500, placeholder: "No class this Friday because of the holiday." });
  words.append(text);
  notice.append(group("What students will see", words, picker("grade", "For", [[0, "All grades"], ...gradeOptions]), input("until", "Last day to show it", { type: "date" })));
  saver(notice, "/api/admin/notice", () => ({ grade: Number(notice.elements.grade.value), ...read(notice, ["text", "until"]) }), () => { tell("Saved. Students can see it now."); open("#/messages"); }, "Add notice");
  const loadNotices = async () => {
    const value = await get("/api/admin/notices");
    if (!value) return failed($("#notices"), "the notices");
    fillList($("#notices"), value.notices.map((n) => {
      const li = row(n.text, `${n.grade ? `Grade ${n.grade}` : "All grades"}, ${n.until < value.today ? "ended" : "until"} ${dayText(n.until)}`, sure("Delete", "Delete this notice?", "Yes, delete it", "/api/admin/notice-remove", { id: n.id }, loadNotices, { more: "Students will not see it any more." }));
      li.querySelector("b").className = "words";
      li.append(chip(n.until < value.today ? "Ended" : "Showing", n.until < value.today ? "" : "done"));
      return li;
    }), "No notices now. Press New notice to tell students something.");
  };
  openers.messages = async ([what]) => {
    view("messages", what === "new" ? "new" : "list");
    if (what !== "new") return loadNotices();
    notice.reset();
    notice.elements.until.min = window.adminTools.local(Date.now()).slice(0, 10);
  };
}
