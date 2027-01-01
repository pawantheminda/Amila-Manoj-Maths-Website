// Announcements: writing, changing and deleting them, with a preview first. The server checks everything again.
{
  const { $, make, button, get, post, row, chip, go, sure, fillList, failed, input, group, fill, read, gradeOptions, dayText, local, saver, tell, openers, view, open } = window.adminTools;
  const form = $("#announcement"), words = make("label", "Announcement", "wide"), text = make("textarea"), title = input("title", "Title", { maxLength: 100, placeholder: "No class this Friday" }), ticks = make("div", "", "ticks wide");
  let id = null, date = "";
  title.className = "wide";
  Object.assign(text, { name: "text", maxLength: 1000, rows: 5, placeholder: "There is no class this Friday because of the holiday." });
  words.append(text);
  ticks.append(...[[0, "Everyone"], ...gradeOptions].map(([g, name]) => { const l = input("grades", name, { type: "checkbox", value: g }); l.className = "check"; return l; }));
  form.append(group("What students will see", title, words), group("Who it is for", ticks), group("How long", input("until", "Last day to show it (optional)", { type: "date" })));
  const [everyone, ...each] = ticks.querySelectorAll("input");
  // Everyone has every grade in it
  ticks.addEventListener("change", (e) => {
    if (e.target === everyone) { if (everyone.checked) for (const box of each) box.checked = false; } else if (e.target.checked) everyone.checked = false;
  });

  // Shows it just as students will see it. true only when the button to post it is pressed.
  const preview = (value, yes) => new Promise((done) => {
    const acts = make("div", "", "box-acts"), note = make("p", value.grades.includes(0) ? "All students will see this." : `Only students in Grade ${value.grades.join(", ")} will see this.`);
    let answer = false;
    const box = Shell.box("Preview", [note, Shell.announcement({ ...value, grades: value.grades.filter(Boolean), date: date || local(Date.now()).slice(0, 10) }), acts], "look");
    acts.append(button("Go back", () => box.close(), "no"), button(yes, () => { answer = true; box.close(); }, "go"));
    box.addEventListener("close", () => done(answer));
  });
  const stop = (why) => { throw new Error(why, { cause: "form" }); };
  saver(form, async (value) => {
    if (!(await preview(value, id ? "Save changes" : "Post announcement"))) stop(id ? "Not saved yet." : "Not posted yet.");
    return post("/api/admin/notice", value);
  }, () => {
    const value = { ...(id ? { id } : {}), ...read(form, ["title", "text", "until"]), grades: [...ticks.querySelectorAll(":checked")].map((b) => Number(b.value)) };
    value.title = value.title.trim();
    value.text = value.text.trim();
    if (!value.title) stop("Write a title.");
    if (!value.text) stop("Write the announcement.");
    if (!value.grades.length) stop("Choose who it is for.");
    return value;
  }, () => { tell(id ? "Saved" : "Posted. Students can see it now."); open("#/announcements"); }, "Preview");

  const load = async () => {
    const value = await get("/api/admin/notices");
    if (!value) return failed($("#announcement-list"), "the announcements");
    fillList($("#announcement-list"), value.notices.map((n) => {
      const ended = n.until && n.until < value.today, name = n.title || "Notice", about = `${n.grades.includes(0) ? "Everyone" : `Grade ${n.grades.join(", ")}`}, ${dayText(n.date)}${n.until ? `. ${ended ? "Ended" : "Shows until"} ${dayText(n.until)}` : ""}`;
      const edit = go("Edit", `#/announcements/edit/${n.id}`), li = row(name, about, edit, sure("Delete", `Delete "${name}"?`, "Yes, delete it", "/api/admin/notice-remove", { id: n.id }, load, { more: "Students will not see it any more." }));
      edit.setAttribute("aria-label", `Edit ${name}`);
      li.querySelector(".who").append(make("p", n.text, "words short"));
      li.querySelector(".who").after(chip(ended ? "Ended" : "Showing", ended ? "" : "done"));
      return li;
    }), "No announcements yet. Press New announcement to tell students something.");
  };
  openers.announcements = async ([what, number], still) => {
    const writing = what === "new" || what === "edit";
    view("announcements", writing ? "edit" : "list");
    if (!writing) return load();
    id = null;
    date = "";
    form.reset();
    form.elements.until.min = local(Date.now()).slice(0, 10);
    $("#announcement-title").textContent = what === "edit" ? "Edit announcement" : "New announcement";
    if (what === "new") return;
    form.hidden = true;
    const value = await get("/api/admin/notices"), n = value?.notices.find((x) => x.id === Number(number));
    if (!still()) return;
    form.hidden = false;
    if (!n) { tell(value ? "That announcement is no longer here." : "Could not load the announcement. Check your internet and try again.", true); return open("#/announcements"); }
    ({ id, date } = n);
    fill(form, { title: n.title, text: n.text, until: n.until });
    for (const box of [everyone, ...each]) box.checked = n.grades.includes(Number(box.value));
  };
}
