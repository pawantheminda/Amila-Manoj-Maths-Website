// Website pages, for sir only: Why Us, results, lessons and maps, photo albums and the place. The server checks everything again.
{
  const { $, make, button, get, act, row, chip, go, outside, sure, fillList, failed, input, picker, group, fill, read, GRADES, count, dayText, saver, touch, tell, openers, view, open } = window.adminTools;
  const load = () => get("/api/admin/website"), late = "Could not load this. Check your internet and refresh the page.";
  const area = (name, text, about = {}) => { const label = make("label", text, "wide"), el = make("textarea"); Object.assign(el, { name, ...about }); label.append(el); return label; };
  const listed = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);
  const photo = (name) => `/api/photo?name=${name}&small`;
  const inHall = (c) => Boolean(c.hall && c.hall !== "none"), and = (words) => words.join(", ").replace(/, ([^,]*)$/, " and $1");

  // What is still empty, for this screen and for Finish setting up on Today: name, what is missing (or false), address, and the same in a few words for Today
  const parts = (web, classes) => {
    const empty = [["the photo", !web.photo], ["degree", !web.degree], ["university", !web.university], ["year teaching started", !web.startYear], ["number of students", !web.students], ["reasons to join", !web.reasons.length]].filter(([, no]) => no).map(([name]) => name);
    const noLessons = GRADES.filter((g) => !web.about[g]?.lessons.length), noMap = classes.filter((c) => inHall(c) && !web.about[c.grade]?.map).map((c) => c.grade);
    return [
      ["Why Us", empty.length > 0 && `Add ${and(empty)}`, "#/website/why", empty.length === 1 ? "1 thing left" : `${empty.length} things left`],
      ["Results", !web.results.length && "Add the results of past exams", "#/website/results", "Add exam results"],
      ["Lessons", noLessons.length > 0 && `Missing for Grade ${noLessons.join(", ")}`, `#/website/grades/${noLessons[0]}`, count(noLessons.length, "grade") + " left"],
      ["Maps", noMap.length > 0 && `Missing for Grade ${noMap.join(", ")}`, `#/website/grades/${noMap[0]}`, count(noMap.length, "grade") + " left"],
      ["Photo albums", !web.albums.some((a) => !a.sample && a.shown && a.photos.length) && (web.albums.some((a) => !a.sample) ? "Add photos to an album and show it" : "Add an album with photos"), "#/website/albums", "Add photos"],
      ["Contact page", !web.place ? "Add the place" : !web.placeMap && "Add the map link", "#/website/contact"]
    ];
  };
  window.adminTools.webParts = parts;

  openers.website = async (args, still) => {
    const [web, details] = await Promise.all([load(), get("/api/admin/details")]);
    if (!still()) return;
    if (!web || !details) return failed($("#web-parts"), "the pages");
    const look = { "Why Us": "/why.html", Results: "/results.html", Lessons: "/courses.html", Maps: "/physical.html", "Photo albums": "/students.html", "Contact page": "/contact.html" };
    fillList($("#web-parts"), parts(web, details.classes).map(([name, missing, href]) => {
      const li = row(name, missing || "", go(missing ? "Add" : "Edit", missing ? href : href.replace(/\/undefined$/, "")), outside("See the page", look[name]));
      if (!missing) li.lastChild.before(chip("Done", "done"));
      return li;
    }).concat(row("Class times, fees and places", "", go("Edit", "#/classes")), row("Phone, WhatsApp, Facebook and YouTube", "", go("Edit", "#/settings/contact"))), "");
  };
  // Sends one part of the pages
  const partSaver = (form, part, value, done) => saver(form, "/api/admin/website", () => ({ part, ...value() }), done);

  // Why Us, with sir's photo
  const send = async (file, album) => {
    const bytes = (blob) => new Promise((done, no) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(blob); });
    const [big, small] = [await PhotoTools.shrink(file, 1600), await PhotoTools.shrink(file, 480)]; // smaller, and without the place it was taken
    return act("/api/admin/web-photo", { album, photo: await bytes(big), small: await bytes(small) }, "Photo saved");
  };
  const filePick = (text, multiple, take) => {
    const label = make("label", text, "filepick"), field = make("input");
    Object.assign(field, { type: "file", accept: "image/jpeg,image/png,image/webp", multiple });
    field.onchange = async (e) => { e.stopPropagation(); const files = [...field.files]; field.value = ""; if (files.length) { field.disabled = true; await take(files); field.disabled = false; } };
    field.oninput = (e) => e.stopPropagation(); // a photo is saved at once, so it is not something to save again
    label.append(field);
    return label;
  };
  const drawSir = (web) => {
    const box = $("#sir-photo"), pick = filePick(web.photo ? "Change the photo" : "Add your photo", false, async ([file]) => {
      try { if (await send(file, null)) again(); } catch (err) { tell(err.cause === "form" ? err.message : late, true); }
    }), again = async () => { const now = await load(); if (now) drawSir(now); };
    const img = make("img");
    if (web.photo) { img.src = web.photo.startsWith("/api/") ? `${web.photo}&small` : `/${web.photo}`; img.alt = "The photo on Why Us"; }
    box.className = "plate chooser";
    box.replaceChildren(make("h2", "Your photo"), ...(web.photo ? [img] : []), pick, ...(web.ownPhoto ? [sure("Remove the photo", "Remove your photo from the website?", "Yes, remove it", "/api/admin/web-photo-remove", { id: null }, again, { words: "Removed" })] : []));
  };
  const WHY = ["degree", "university", "message", "startYear", "students", "quote", "quoteName"];
  openers["website/why"] = async (args, still) => {
    const form = $("#why-form"), web = await load();
    if (!still()) return;
    if (!web) return form.replaceChildren(make("p", late));
    drawSir(web);
    form.replaceChildren(
      group("About you", input("degree", "Degree", { maxLength: 120 }), input("university", "University", { maxLength: 120 }), input("startYear", "Year you started teaching", { inputMode: "numeric", maxLength: 4 }), input("students", "Number of students taught", { maxLength: 12 }), area("message", "A short message from you", { maxLength: 300 })),
      group("Why learn with us", area("reasons", "One reason on each line: a short title, then : and one line about it", { maxLength: 2500, rows: 8 })),
      group("What a student said (optional)", area("quote", "Their words", { maxLength: 400 }), input("quoteName", "Who said it, if they agree", { maxLength: 80 }))
    );
    const show = (v) => { fill(form, v); form.elements.reasons.value = v.reasons.join("\n"); };
    partSaver(form, "why", () => ({ ...read(form, WHY), reasons: listed(form.elements.reasons.value) }), (v) => { show(v); tell("Saved"); });
    show(web);
  };

  // Results: one box for each exam
  openers["website/results"] = async (args, still) => {
    const form = $("#results-form"), web = await load();
    if (!still()) return;
    if (!web) return form.replaceChildren(make("p", late));
    const list = make("div"), names = ["year", "exam", "sat", "a", "b", "c", "note"];
    const add = (r = {}) => {
      const number = (name, text) => input(name, text, { inputMode: "numeric", maxLength: 6, value: r[name] ?? "" });
      const note = input("note", "Note (optional)", { maxLength: 200, value: r.note ?? "" });
      note.className = "wide";
      const box = group("One exam", number("year", "Year"), input("exam", "Exam", { maxLength: 60, value: r.exam ?? "O/L" }), number("sat", "Students who sat it"), number("a", "A passes"), number("b", "B passes"), number("c", "C passes"), note);
      box.className = "one-result";
      const gone = button("Remove this exam", () => { box.remove(); touch(); });
      box.append(gone);
      list.append(box);
      return box;
    };
    const show = (v) => { list.replaceChildren(); v.results.forEach(add); };
    form.replaceChildren(list, button("Add an exam", () => { add().querySelector("input").focus(); touch(); }));
    partSaver(form, "results", () => ({ results: [...list.children].map((box) => Object.fromEntries(names.map((n) => [n, box.querySelector(`[name=${n}]`).value]))) }), (v) => { show(v); tell("Saved"); });
    show(web);
  };

  // Lessons and maps
  openers["website/grades"] = async ([grade], still) => {
    const g = Number(grade), one = GRADES.includes(g), [web, details] = await Promise.all([load(), get("/api/admin/details")]);
    view("website/grades", one ? "edit" : "list");
    if (!still()) return;
    if (!web || !details) return one ? $("#about-form").replaceChildren(make("p", late)) : failed($("#about-grades"), "the grades");
    const hall = (n) => details.classes.find((c) => c.grade === n);
    if (!one) return fillList($("#about-grades"), GRADES.map((n) => {
      const mine = web.about[n], li = row(`Grade ${n}`, mine?.lessons.length ? count(mine.lessons.length, "lesson") : "No lessons yet", go("Edit", `#/website/grades/${n}`));
      li.prepend(Shell.face(n));
      if (inHall(hall(n))) li.lastChild.before(mine?.map ? chip("Map added", "done") : chip("No map yet", "bad"));
      return li;
    }), "");
    const form = $("#about-form"), map = input("map", "Google Maps link. In Google Maps press Share, then Copy link.", { type: "url", placeholder: "https://maps.app.goo.gl/...", maxLength: 300 });
    map.className = "wide";
    $("#about-title").replaceChildren(Shell.face(g), `Grade ${g}`);
    form.replaceChildren(group("Lessons", area("lessons", "One lesson on each line", { maxLength: 6000 })), ...(inHall(hall(g)) ? [group(`Map of ${Language.place(hall(g).hall)}`, map)] : [make("p", "This grade has no physical class, so it needs no map.", "soft")]));
    const show = (v) => { form.elements.lessons.value = v?.lessons.join("\n") ?? ""; if (form.elements.map) form.elements.map.value = v?.map ?? ""; };
    partSaver(form, "about", () => ({ grade: g, lessons: listed(form.elements.lessons.value), map: form.elements.map?.value ?? "" }), () => { tell(`Saved Grade ${g}`); open("#/website/grades"); });
    show(web.about[g]);
  };

  openers["website/contact"] = async (args, still) => {
    const form = $("#place-form"), web = await load();
    if (!still()) return;
    if (!web) return form.replaceChildren(make("p", late));
    form.replaceChildren(group("Where you are", input("place", "Place or address", { maxLength: 200 }), input("placeMap", "Google Maps link", { type: "url", placeholder: "https://maps.app.goo.gl/...", maxLength: 300 })));
    partSaver(form, "place", () => read(form, ["place", "placeMap"]), (v) => { fill(form, v); tell("Saved"); });
    fill(form, web);
  };

  // Photo albums. Photos, their order and Remove are saved at once.
  const swap = (list, i, by) => { const ids = list.map((x) => x.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; return ids; };
  const mover = (text, label, on, click) => { const b = button(text, click); b.setAttribute("aria-label", label); b.disabled = !on; return b; };
  const drawAlbums = async () => {
    const web = await load();
    if (!web) return failed($("#albums"), "the albums");
    const order = async (i, by) => { if (await act("/api/admin/web-order", { album: null, ids: swap(web.albums, i, by) }, "Moved")) drawAlbums(); };
    fillList($("#albums"), web.albums.map((a, i) => {
      const li = row(a.title, `${a.date ? `${dayText(a.date)} ${a.date.slice(0, 4)}, ` : ""}${count(a.photos.length, "photo")}`, mover("↑", `Move ${a.title} up`, i > 0, () => order(i, -1)), mover("↓", `Move ${a.title} down`, i < web.albums.length - 1, () => order(i, 1)), go("Edit", `#/website/albums/edit/${a.id}`),
        Shell.more(`More for ${a.title}`, [sure("Delete", `Delete "${a.title}" and its photos?`, "Yes, delete it", "/api/admin/album-remove", { id: a.id }, drawAlbums, { more: "This cannot be undone." })]));
      if (a.photos.length) { const img = make("img", "", "cover"); img.src = photo(a.photos[0].name); img.alt = ""; li.prepend(img); }
      if (a.sample) li.lastChild.before(chip("Sample, never online", "late"));
      else li.lastChild.before(!a.shown ? chip("Hidden", "late") : a.photos.length ? chip("On the website", "done") : chip("No photos yet", "bad"));
      return li;
    }), "No albums yet. Press New album.");
  };
  const drawPhotos = async (id) => {
    const a = (await load())?.albums.find((x) => x.id === id), grid = $("#album-photos"), said = $("#album-said");
    if (!a) return void tell(late, true);
    const order = async (i, by) => { if (await act("/api/admin/web-order", { album: id, ids: swap(a.photos, i, by) }, "Moved")) drawPhotos(id); };
    $("#album-pick").replaceChildren(filePick("Add photos", true, async (files) => {
      let done = 0, wrong = "";
      for (const file of files) {
        said.textContent = `Saving photo ${done + 1} of ${files.length}`;
        try { if (!(await send(file, id))) { wrong = "Some photos were not saved."; break; } done++; } catch (err) { wrong = err.cause === "form" ? `${file.name}: ${err.message}` : late; break; }
      }
      said.textContent = `${count(done, "photo")} saved. ${wrong}`.trim();
      said.className = wrong ? "bad" : "good";
      drawPhotos(id);
    }));
    grid.replaceChildren(...a.photos.map((p, i) => {
      const li = make("li"), img = make("img"), acts = make("div", "", "acts"), n = `photo ${i + 1}`;
      img.src = photo(p.name);
      img.alt = `Photo ${i + 1}`;
      acts.append(mover("←", `Move ${n} earlier`, i > 0, () => order(i, -1)), mover("→", `Move ${n} later`, i < a.photos.length - 1, () => order(i, 1)), sure("Remove", `Remove ${n} from the website?`, "Yes, remove it", "/api/admin/web-photo-remove", { id: p.id }, () => drawPhotos(id), { words: "Removed" }));
      li.append(img, acts);
      return li;
    }), ...(a.photos.length ? [] : [make("li", "No photos in this album yet.", "empty")]));
  };
  openers["website/albums"] = async ([what, id], still) => {
    view("website/albums", what ? "edit" : "list");
    if (!what) return drawAlbums();
    const a = what === "edit" ? (await load())?.albums.find((x) => x.id === Number(id)) : null, form = $("#album-form");
    if (!still()) return;
    if (what === "edit" && !a) return open("#/website/albums");
    const shown = input("shown", "Show this album on the website. I have the parents' permission for every child in it.", { type: "checkbox" }), tick = shown.lastElementChild;
    shown.className = "check";
    form.replaceChildren(group("About the album", input("title", "Title, with no student names", { maxLength: 80 }), input("date", "Date of the event", { type: "date" }), shown));
    saver(form, "/api/admin/album", () => ({ id: a?.id, ...read(form, ["title", "date"]), shown: tick.checked }), (v) => { tell("Saved"); if (!a) open(`#/website/albums/edit/${v.id}`); }, a ? "Save" : "Save and add photos");
    if (a) fill(form, { title: a.title, date: a.date });
    tick.checked = a?.shown ?? false;
    $("#album-title").textContent = a ? "Edit album" : "New album";
    $("#album-part").hidden = !a;
    $("#album-said").textContent = "";
    if (a) await drawPhotos(a.id);
  };
}
