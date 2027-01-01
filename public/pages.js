// Fills the public pages (Physical Classes, Online Classes, the grades, Results, Our Students, Why Us) and their previews on the home page.
// Everything comes from what sir saved on /admin. A part that is empty stays hidden.
{
  const $ = (q) => document.querySelector(q), D = DETAILS, { make, button, face, colour, box } = Shell, show = document.body.dataset.show;
  const GRADES = Object.keys(D.classes).map(Number), about = (g) => D.about?.[g] || {};
  const inHall = (c) => Boolean(c.hall && c.hall !== "none" && c.hallDay && c.hallTime), isOnline = (c) => Boolean(c.day && c.start && c.end);
  const link = (text, href, cls = "open") => { const a = make("a", text, cls); a.href = href; return a; };
  const lines = (dl, list) => dl.append(...list.filter(([, value]) => value).flatMap(([name, value]) => { const dd = make("dd"); dd.append(...[value].flat().filter(Boolean)); return [make("dt", name), dd]; }));
  const feeText = (c) => (c.price ? t("LKR {amount} a month", { amount: c.price }) : t("Fee will be added soon"));
  const hallLines = (c, g) => [[t("Day"), t(c.hallDay)], [t("Time"), hallTime(c)], [t("Place"), [make("span", c.hall), mapLink(about(g).map)]]];
  const onlineLines = (c) => [[t("Day"), t(c.day)], [t("Time"), classTime(c)]];
  const soon = (where, text) => { const p = make("p", text, "panel soon-note"); where.replaceWith(p); };
  const photo = (name, small) => `/api/photo?name=${name}${small ? "&small" : ""}`;
  const day = (date) => dateText(date, { day: "numeric", month: "long", year: "numeric" });

  // Physical Classes and Online Classes: one card for each grade that has one
  const classCards = (has, facts, empty) => {
    const list = GRADES.filter((g) => has(D.classes[g]));
    if (!list.length) return soon($("#class-list"), empty);
    $("#class-list").append(...list.map((g) => {
      const c = D.classes[g], card = make("article", "", "card mini"), top = make("div", "", "banner"), grade = make("p", t("Grade"), "grade"), info = make("div", "", "info"), dl = make("dl"), acts = make("div", "", "row"), enrol = link(t("Enrol"), `classes.html#grade-${g}`, "pay");
      card.style.setProperty("--c", colour(g));
      grade.append(make("b", g));
      top.append(grade, face(g));
      lines(dl, [...facts(c, g), [t("Fee"), feeText(c)]]);
      enrol.setAttribute("aria-label", t("Enrol in Grade {n}", { n: g }));
      acts.append(link(t("About Grade {n}", { n: g }), `grade-${g}.html`, "map"), enrol);
      info.append(make("h2", t("Grade {n} maths", { n: g })), dl, acts);
      card.append(top, info);
      return card;
    }));
  };

  const results = () => {
    if (!D.results?.length) return soon($("#results"), t("Results will be added soon"));
    $("#results").append(...D.results.map((r) => {
      const card = make("article", "", "panel result-card"), tiles = make("div", "", "grades");
      for (const [name, n] of [["A", r.a], ["B", r.b], ["C", r.c]]) if (n) { const tile = make("p"); tile.append(make("b", n), make("span", t("{grade} passes", { grade: name }))); tiles.append(tile); }
      card.append(make("h2", `${r.exam} ${r.year}`), ...(r.sat ? [make("p", t("{n} students sat the exam", { n: r.sat }))] : []), ...(tiles.children.length ? [tiles] : []), ...(r.note ? [make("p", r.note)] : []));
      return card;
    }));
  };

  // One photo, large, with next and back. The arrow keys and a swipe work too.
  const sampleTag = () => make("span", t("Sample"), "tag sample");
  const large = (a, at) => {
    const names = a.photos, img = make("img"), count = make("span"), wrap = make("div", "", "photo-large"), acts = make("div", "", "photo-acts"), move = (by) => { at = (at + by + names.length) % names.length; draw(); };
    const back = button(t("Back"), () => move(-1), "line"), next = button(t("Next"), () => move(1), "line");
    const draw = () => {
      img.src = photo(names[at]);
      img.alt = count.textContent = t("Photo {n} of {total}", { n: at + 1, total: names.length });
      for (const by of [1, names.length - 1]) new Image().src = photo(names[(at + by) % names.length]); // so the next one opens at once
    };
    count.setAttribute("role", "status");
    back.hidden = next.hidden = names.length < 2;
    wrap.append(img, ...(a.sample ? [sampleTag()] : []));
    acts.append(back, count, next);
    draw();
    const dialog = box(a.title, [wrap, acts], "photo-box");
    dialog.addEventListener("keydown", (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by && names.length > 1) { e.preventDefault(); move(by); } });
    // A swipe with one finger, more to the side than up or down. Two fingers zoom.
    let from = null;
    wrap.addEventListener("touchstart", (e) => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
    wrap.addEventListener("touchend", (e) => {
      const to = e.changedTouches[0], x = from ? to.clientX - from.clientX : 0, y = from ? to.clientY - from.clientY : 0;
      from = null;
      if (names.length > 1 && Math.abs(x) > 40 && Math.abs(x) > 1.5 * Math.abs(y)) move(x < 0 ? 1 : -1);
    });
    (names.length > 1 ? next : dialog.querySelector("button")).focus();
  };
  const loadAlbums = () => fetch("/api/albums").then((r) => (r.ok ? r.json() : null)).then((v) => v?.albums).catch(() => null);
  const photoCount = (a) => (a.photos.length === 1 ? t("1 photo") : t("{n} photos", { n: a.photos.length }));
  // A card for each album. An open album has its own address, students.html#album-3, so Back goes to the cards again.
  const students = async () => {
    const list = await loadAlbums(), cards = $("#albums"), view = $("#album");
    if (!list) return soon(cards, t("This page did not load. Check your internet and refresh."));
    if (!list.length) return soon(cards, t("Photos will be added soon"));
    cards.append(...list.map((a, i) => {
      const card = make("article", "", "card"), cover = make("div", "", "cover"), img = make("img"), info = make("div", "", "info"), acts = make("div", "", "row"), see = link(t("See the photos"), `#album-${a.id}`, "pay");
      card.style.setProperty("--c", colour(GRADES[i % GRADES.length]));
      Object.assign(img, { loading: i < 3 ? "eager" : "lazy", sizes: "(max-width: 700px) 92vw, 400px", srcset: `${photo(a.photos[0], true)} 480w, ${photo(a.photos[0])} 1600w`, src: photo(a.photos[0], true), alt: "" });
      see.setAttribute("aria-label", t("{title}. See the photos", { title: a.title }));
      cover.append(img, ...(a.sample ? [sampleTag()] : []));
      acts.append(make("span", photoCount(a), "how-many"), see);
      info.append(make("h2", a.title), ...(a.date ? [make("p", day(a.date))] : []), acts);
      card.append(cover, info);
      return card;
    }));
    const draw = (moved) => {
      const a = list.find((x) => location.hash === `#album-${x.id}`), was = view.dataset.id;
      cards.hidden = Boolean(a);
      view.hidden = !a;
      if (a) {
        const grid = make("div", "", "photos"), top = make("div", "", "album-top"), name = make("h2", a.title);
        view.dataset.id = a.id;
        name.tabIndex = -1;
        grid.append(...a.photos.map((file, i) => {
          const b = button("", () => large(a, i)), img = make("img");
          Object.assign(img, { loading: "lazy", sizes: "(max-width: 700px) 46vw, 370px", srcset: `${photo(file, true)} 480w, ${photo(file)} 1600w`, src: photo(file, true), alt: "" });
          b.setAttribute("aria-label", t("Photo {n} of {total}", { n: i + 1, total: a.photos.length }));
          b.append(img, ...(a.sample ? [sampleTag()] : []));
          return b;
        }));
        top.append(name, make("p", [a.date && day(a.date), photoCount(a)].filter(Boolean).join(", "), "soft"));
        view.replaceChildren(link(t("All albums"), "#albums", "line"), top, grid);
        if (moved) name.focus({ preventScroll: true });
      } else if (moved && was) cards.querySelector(`[href="#album-${was}"]`)?.focus({ preventScroll: true });
      if (moved || a) window.scrollTo({ top: 0, behavior: "instant" });
    };
    addEventListener("hashchange", () => { document.querySelector(".photo-box")?.close(); draw(true); });
    draw(false);
  };

  const sirPhoto = () => { const img = make("img", "", "sir-photo"); img.src = D.photo; img.alt = t("Amila Manoj sir"); return img; };
  const sirFacts = () => [D.degree, D.university, D.startYear && t("Teaching since {year}", { year: D.startYear }), D.students && t("{n} students taught", { n: D.students })].filter(Boolean);
  // The simple picture of a reason comes from its title, so it stays right when sir changes the order or the words
  const REASON_ICONS = [[/zoom|online|live/i, "video"], [/physical|face to face|hall/i, "students"], [/record|video|watch/i, "play"], [/quiz|mark(?!ed)|progress|result/i, "marks"], [/homework/i, "homework"], [/question|ask/i, "questions"], [/paper/i, "papers"], [/report/i, "report"], [/time|day|week/i, "clock"]];
  // Sample values are only there on this computer, for the parts sir has not filled in (see samples.js)
  const why = () => {
    const given = (key) => (D[key] ? [D[key]] : D.samples?.[key] ? [D.samples[key], sampleTag()] : null);
    const line = (key, cls) => { const value = given(key); if (!value) return []; const p = make("p", "", cls); p.append(make("span", value[0]), ...value.slice(1)); return [p]; };
    const words = make("div", "", "sir-about"), frame = make("div", "", "sir-frame");
    words.append(make("h2", "Amila Manoj"), make("p", t("Maths teacher"), "sir-job"), ...line("degree", "sir-fact"), ...line("university", "sir-fact"), ...line("message", "sir-words"));
    if (D.photo) frame.append(sirPhoto());
    else if (D.samples?.photo) { const person = make("div", "", "sir-photo outline"); person.append(Shell.icon("profile")); frame.append(person, sampleTag()); }
    $("#sir").append(...(frame.children.length ? [frame] : []), words);
    const number = (name, value, i) => { const card = make("div", "", "number"); card.style.setProperty("--c", colour([7, 8, 11][i])); card.append(make("p", name), make("b", value[0]), ...value.slice(1)); return card; };
    $("#numbers").append(...[[t("Teaching since"), given("startYear")], [t("Students taught"), given("students")], [t("Grades"), [t("{from} to {to}", { from: Math.min(...GRADES), to: Math.max(...GRADES) })]]].flatMap(([name, value], i) => (value ? [number(name, value, i)] : [])));
    if (D.reasons?.length) {
      $("#reasons").append(...D.reasons.map((r, i) => {
        // "Title: one line". A reason without : is only a title.
        const at = r.indexOf(": "), title = at > 0 ? r.slice(0, at) : r, li = make("li"), picture = make("span", "", "fact-icon");
        li.style.setProperty("--c", colour(GRADES[i % GRADES.length]));
        picture.append(Shell.icon(REASON_ICONS.find(([words]) => words.test(title))?.[1] || "tick"));
        li.append(picture, make("h3", t(title)), ...(at > 0 ? [make("p", t(r.slice(at + 2).trim()))] : []));
        return li;
      }));
      $("#reasons-part").hidden = false;
    }
    if (D.quote) { $("#quote p").textContent = D.quote; $("#quote footer").textContent = D.quoteName; $("#quote").hidden = false; }
  };

  // The page of one grade. A kind of class shows only when sir has saved something for it.
  const grade = async () => {
    const g = Number(document.body.dataset.grade), c = D.classes[g], { lessons, map } = about(g);
    const online = Boolean(c.day || c.start || c.end), physical = c.hall !== "none" && Boolean(c.hall || c.hallDay || c.hallTime);
    const when = (day, time) => (day && time ? [make("p", t(day), "fact-big"), make("p", time, "fact-time")] : [make("p", t("Class time will be added soon"), "fact-soon")]);
    $("#has-online").hidden = $("#online-part").hidden = !online;
    $("#has-physical").hidden = $("#physical-part").hidden = !physical;
    $("#soon-part").hidden = online || physical;
    $(".facts-row").classList.toggle("three", online && physical);
    if (online) $("#online-part h2").after(...when(c.day, classTime(c)));
    if (physical) {
      const open = mapLink(map);
      if (open) open.className = "open";
      $("#physical-part").append(...when(c.hallDay, hallTime(c)), ...(c.hall ? [make("p", c.hall)] : []), ...(open ? [open] : []));
    }
    if (c.price) $("#fee").append(t("LKR {amount}", { amount: c.price }), " ", make("small", t("a month")));
    else { $("#fee").textContent = t("Fee will be added soon"); $("#fee").className = "fact-soon"; }
    if (D.enrolFeeOn && D.enrolFee) { $("#fee-new").textContent = t("New students also pay LKR {amount} once", { amount: D.enrolFee }); $("#fee-new").hidden = false; }
    else $("#fee-new").remove();
    if (sirNumber) { $("#grade-ask").href = sirChat(`${t("Hello sir, I have a question about Grade {n} maths.", { n: g })} `); $("#grade-ask").hidden = false; }
    if (lessons?.length) { $("#lessons").append(...lessons.map((l) => make("li", l))); $("#lessons-part").hidden = false; }
    $("#others").append(...GRADES.filter((n) => n !== g).map((n) => {
      const a = link("", `grade-${n}.html`, ""), top = make("span");
      a.style.setProperty("--c", colour(n));
      top.append(face(n));
      a.append(top, make("b", t("Grade {n}", { n })));
      return a;
    }));
    whoIsHere.then((me) => {
      if (!me?.student || !me.grades.includes(g)) return;
      for (const a of document.querySelectorAll("[data-enrol]")) { a.textContent = t("Go to my class"); a.href = `my-classes.html?student=${me.student.id}#grade-${g}`; }
    });
    // The server sends only the papers this visitor may open, the newest first
    const value = await fetch("/api/papers").then((r) => (r.ok ? r.json() : null)).catch(() => null), mine = value?.papers.filter((p) => p.grades.includes(g)) || [];
    if (!mine.length) return;
    $("#papers").append(...mine.slice(0, 3).map((p) => Shell.paperCard(p, g, value.student)));
    $("#papers-part").hidden = false;
  };

  const home = async () => {
    const [best] = D.results || [], facts = sirFacts();
    if (best) {
      const numbers = [["A", best.a], ["B", best.b], ["C", best.c]].filter(([, n]) => n).map(([name, n]) => `${n} ${t("{grade} passes", { grade: name })}`);
      $("#home-results p").textContent = `${best.exam} ${best.year}: ${numbers.join(", ") || (best.sat ? t("{n} students sat the exam", { n: best.sat }) : best.note)}`;
      $("#home-results").hidden = false;
    }
    if (D.photo || facts.length || D.reasons?.length) {
      $(".small-sir").append(...(D.photo ? [sirPhoto()] : []), make("p", facts.join(", ") || D.reasons[0]));
      $("#home-why").hidden = false;
    }
    const [album] = (await loadAlbums()) || [];
    if (!album) return;
    $("#home-students .strip").append(...album.photos.slice(0, 3).map((name) => { const img = make("img"); img.src = photo(name, true); img.alt = ""; return img; }));
    $("#home-students p").textContent = [album.title, album.date && day(album.date)].filter(Boolean).join(", ");
    $("#home-students").hidden = false;
  };

  ({
    home, results, students, why, grade,
    physical: () => classCards(inHall, hallLines, t("Physical class times will be added soon")),
    online: () => { $("#zoom-opens").textContent = t("The Zoom button opens {n} minutes before the class.", { n: D.openMinutesBefore ?? 15 }); classCards(isOnline, onlineLines, t("Online class times will be added soon")); }
  })[show]?.();
}
