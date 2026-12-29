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

  // One photo, large, with next and back. The arrow keys work too.
  const large = (title, names, at) => {
    const img = make("img"), count = make("span"), wrap = make("div", "", "photo-large"), acts = make("div", "", "photo-acts"), move = (by) => { at = (at + by + names.length) % names.length; draw(); };
    const back = button(t("Back"), () => move(-1), "line"), next = button(t("Next"), () => move(1), "line");
    const draw = () => {
      img.src = photo(names[at]);
      img.alt = count.textContent = t("Photo {n} of {total}", { n: at + 1, total: names.length });
      new Image().src = photo(names[(at + 1) % names.length]); // so the next one opens at once
    };
    count.setAttribute("role", "status");
    back.hidden = next.hidden = names.length < 2;
    wrap.append(img);
    acts.append(back, count, next);
    draw();
    const dialog = box(title, [wrap, acts], "photo-box");
    dialog.addEventListener("keydown", (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); move(by); } });
    (names.length > 1 ? next : dialog.querySelector("button")).focus();
  };
  const loadAlbums = () => fetch("/api/albums").then((r) => (r.ok ? r.json() : null)).then((v) => v?.albums).catch(() => null);
  const students = async () => {
    const list = await loadAlbums();
    if (!list) return soon($("#albums"), t("This page did not load. Check your internet and refresh."));
    if (!list.length) return soon($("#albums"), t("Photos will be added soon"));
    $("#albums").append(...list.map((a) => {
      const part = make("section", "", "panel"), grid = make("div", "", "photos");
      grid.append(...a.photos.map((name, i) => {
        const b = button("", () => large(a.title, a.photos, i)), img = make("img");
        Object.assign(img, { loading: "lazy", src: photo(name, true), alt: "" });
        b.setAttribute("aria-label", t("Photo {n} of {total}", { n: i + 1, total: a.photos.length }));
        b.append(img);
        return b;
      }));
      part.append(make("h2", a.title), make("p", day(a.date), "soft"), grid);
      return part;
    }));
  };

  const sirPhoto = () => { const img = make("img", "", "sir-photo"); img.src = D.photo; img.alt = t("Amila Manoj sir"); return img; };
  const sirFacts = () => [D.degree, D.university, D.startYear && t("Teaching since {year}", { year: D.startYear }), D.students && t("{n} students taught", { n: D.students })].filter(Boolean);
  const why = () => {
    const facts = sirFacts();
    if (D.photo || facts.length) {
      const words = make("div"), dl = make("dl");
      lines(dl, [[t("Degree"), D.degree], [t("University"), D.university], [t("Teaching since"), D.startYear], [t("Students taught"), D.students]]);
      words.append(make("h2", t("Amila Manoj sir")), dl);
      $("#sir").append(...(D.photo ? [sirPhoto()] : []), words);
      $("#sir").hidden = false;
    }
    if (D.reasons?.length) { $("#reasons").append(...D.reasons.map((r) => make("li", r))); $("#reasons-part").hidden = false; }
    if (D.quote) { $("#quote p").textContent = D.quote; $("#quote footer").textContent = D.quoteName; $("#quote").hidden = false; }
    if (![...$("#why").children].some((el) => !el.hidden)) soon($("#why"), t("This page will be ready soon"));
  };

  const grade = async () => {
    const g = Number($("[data-grade]").dataset.grade), c = D.classes[g], { lessons } = about(g);
    document.body.style.setProperty("--c", colour(g));
    $(".all-top h1").prepend(face(g));
    for (const [id, has, facts] of [["#online-part", isOnline(c), onlineLines(c)], ["#physical-part", inHall(c), hallLines(c, g)]]) if (has) { lines($(`${id} dl`), facts); $(id).hidden = false; }
    if (!isOnline(c) && !inHall(c)) $(".grade-page").prepend(make("p", t("Class time will be added soon"), "panel soon-note"));
    $("#fee").textContent = feeText(c);
    if (lessons?.length) { $("#lessons").append(...lessons.map((l) => make("li", l))); $("#lessons-part").hidden = false; }
    const value = await fetch("/api/papers?everyone").then((r) => (r.ok ? r.json() : null)).catch(() => null), mine = value?.papers.filter((p) => p.grades.includes(g)) || [];
    if (!mine.length) return;
    $("#papers").append(...mine.slice(0, 5).map((p) => {
      const li = make("li"), words = make("div"), a = link(p.pdf ? t("Download paper") : t("Open paper"), `/api/papers/open?id=${p.id}`);
      Object.assign(a, { target: "_blank", rel: "noopener" });
      a.setAttribute("aria-label", `${a.textContent}, ${p.title}`);
      words.append(make("b", p.title), make("span", p.year));
      li.append(words, a);
      return li;
    }));
    $("#papers-part").hidden = false;
  };

  const home = async () => {
    for (const a of document.querySelectorAll("[data-face]")) a.prepend(face(Number(a.dataset.face)));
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
    $("#home-students p").textContent = `${album.title}, ${day(album.date)}`;
    $("#home-students").hidden = false;
  };

  ({
    home, results, students, why, grade,
    physical: () => classCards(inHall, hallLines, t("Physical class times will be added soon")),
    online: () => { $("#zoom-opens").textContent = t("The Zoom button opens {n} minutes before the class.", { n: D.openMinutesBefore ?? 15 }); classCards(isOnline, onlineLines, t("Online class times will be added soon")); }
  })[show]?.();
}
