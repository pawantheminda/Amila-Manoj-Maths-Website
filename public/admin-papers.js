// Sir's Papers page: past papers and their marking schemes. The server checks everything again.
{
  const { $, make, get, row, chip, go, outside, sure, fillList, failed, input, picker, group, gradeOptions, dayText, base64, saver, tell, openers, view, open } = window.adminTools;
  const LIMIT = 10 * 1024 * 1024, terms = [["1", "Term 1"], ["2", "Term 2"], ["3", "Term 3"], ["ol", "O/L"]];
  let papers = [], today = "", current = null;

  // A link or a PDF. value() is what the server wants: { url }, { pdf }, null for none, or undefined to keep the old one.
  const source = (name, title, more) => {
    const how = picker(name, title, []), select = how.lastElementChild, url = input(`${name}Url`, "Link", { type: "url", placeholder: "https://", maxLength: 1000 }), pdf = input(`${name}Pdf`, "PDF, up to 10 MB", { type: "file", accept: "application/pdf,.pdf" });
    const show = () => { url.hidden = select.value !== "url"; pdf.hidden = select.value !== "pdf"; more?.(select.value); };
    select.addEventListener("change", show);
    return {
      fields: [how, url, pdf],
      set: (options, link) => { select.replaceChildren(...options.map(([v, t]) => new Option(t, v))); url.lastElementChild.value = link; pdf.lastElementChild.value = ""; show(); },
      value: async () => {
        if (select.value === "keep") return undefined;
        if (select.value === "none") return null;
        if (select.value === "url") return { url: url.lastElementChild.value };
        const file = pdf.lastElementChild.files[0];
        // Saves a long upload. The server checks the size again itself.
        if (file?.size > LIMIT) throw new Error("That file is too big. Use one under 10 MB.", { cause: "form" });
        return { pdf: file ? await base64(file) : "" };
      }
    };
  };
  const form = $("#past-form"), from = input("schemeFrom", "Hide it until (empty shows it now)", { type: "date" });
  const paper = source("paper", "The paper"), scheme = source("scheme", "Marking scheme", (value) => { from.hidden = value === "none"; });
  const ticks = make("div", "", "ticks wide");
  ticks.append(...gradeOptions.map(([g, text]) => { const l = input("grades", text, { type: "checkbox", value: g }); l.className = "check"; return l; }));
  const lessons = input("lessons", "Lesson names, with a comma between them", { maxLength: 800, placeholder: "Fractions, Algebra" });
  lessons.className = "wide";
  form.append(
    group("About the paper", input("title", "Title", { maxLength: 100, placeholder: "Southern Province term test" }), input("year", "Year", { inputMode: "numeric", maxLength: 4, placeholder: "2025" }), picker("term", "Term", terms), lessons),
    group("Grades", ticks),
    group("Files", ...paper.fields),
    group("Marking scheme (optional)", ...scheme.fields, from),
    group("Who can see it", picker("enrolled", "Show it to", [["yes", "Enrolled students of these grades only"], ["no", "Everyone, also without logging in"]]))
  );
  const boxes = [...ticks.querySelectorAll("input")];

  const edit = (p) => {
    const f = form.elements, ways = [["pdf", "PDF file"], ["url", "Link"]];
    current = p;
    f.title.value = p?.title ?? "";
    f.year.value = p?.year ?? today.slice(0, 4);
    f.term.value = p?.term ?? "1";
    f.lessons.value = p?.lessons.join(", ") ?? "";
    f.enrolled.value = p && !p.enrolled ? "no" : "yes";
    f.schemeFrom.value = p?.schemeFrom ?? "";
    for (const b of boxes) b.checked = p ? p.grades.includes(Number(b.value)) : b.value === $("#past-grade").value;
    paper.set([...(p ? [["keep", `Keep the ${p.pdf ? "PDF" : "link"} that is there now`]] : []), ...ways], p?.url ?? "");
    scheme.set([...(p?.scheme ? [["keep", `Keep the ${p.scheme === "pdf" ? "PDF" : "link"} that is there now`]] : []), ["none", p?.scheme ? "Take it away" : "None"], ...ways], p?.schemeUrl ?? "");
    form.querySelector("[role=status]").textContent = "";
    $("#past-title").textContent = p ? "Edit paper" : "New paper";
  };
  saver(form, "/api/admin/past-paper", async () => {
    const f = form.elements, year = f.year.value.trim(), how = await scheme.value();
    return {
      id: current?.id, title: f.title.value, year: year === "" ? null : Number(year), term: f.term.value, grades: boxes.filter((b) => b.checked).map((b) => Number(b.value)),
      lessons: f.lessons.value.split(","), enrolled: f.enrolled.value === "yes", paper: await paper.value(), scheme: how, schemeFrom: how === null ? "" : f.schemeFrom.value
    };
  }, () => { tell("Saved"); open("#/papers"); }, "Save paper");
  const see = (p, text, of = "") => outside(text, `/api/admin/past-paper-open?id=${p.id}${of}`);
  const draw = () => {
    const grade = Number($("#past-grade").value), list = papers.filter((p) => !grade || p.grades.includes(grade));
    fillList($("#pasts"), list.map((p) => {
      const li = row(p.title, `${p.year}, ${terms.find(([v]) => v === p.term)[1]}, Grade ${p.grades.join(", ")}`), hidden = p.schemeFrom > today;
      if (p.lessons.length) li.firstChild.append(make("span", `Lessons: ${p.lessons.join(", ")}`));
      li.firstChild.append(make("span", !p.scheme ? "No marking scheme" : hidden ? `Marking scheme hidden until ${dayText(p.schemeFrom)} ${p.schemeFrom.slice(0, 4)}` : "Marking scheme is open"));
      const acts = make("div", "", "acts");
      acts.append(go("Edit", `#/papers/edit/${p.id}`), see(p, "Paper"), ...(p.scheme ? [see(p, "Marking scheme", "&of=scheme")] : []), Shell.more(`More for ${p.title}`, [sure("Delete", `Delete "${p.title}"?`, "Yes, delete it", "/api/admin/past-paper-remove", { id: p.id }, load, { more: "Students cannot open it any more." })]));
      li.append(chip(p.enrolled ? "Enrolled only" : "Everyone"), acts);
      return li;
    }), "No papers yet. Press New paper.");
  };
  $("#past-grade").addEventListener("change", draw);
  const load = async () => {
    const value = await get("/api/admin/past-papers");
    if (!value) { failed($("#pasts"), "the papers"); return false; }
    ({ papers, today } = value);
    draw();
    return true;
  };
  openers.papers = async ([what, id], still) => {
    view("papers", what ? "edit" : "list");
    if (what) $("#past-title").textContent = what === "new" ? "New paper" : "Edit paper";
    if (!(await load())) return void (what && tell("Could not load the paper. Check your internet and refresh the page.", true));
    if (!what || !still()) return;
    const p = papers.find((x) => x.id === Number(id));
    if (p || what === "new") edit(p || null); else open("#/papers");
  };
}
