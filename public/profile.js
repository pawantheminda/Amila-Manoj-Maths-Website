// The profile page: the photo, the name, number and password, and how the student is doing this month.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, box, ask, icon, more } = Shell;
  const { tell, wrong } = Student;
  let me;

  const say = (text) => { $("#say").textContent = text; };
  const phoneText = (phone) => `0${phone.slice(2, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;

  // The photo, with the small camera on it
  const drawPhoto = (grade) => {
    const picks = MyPhoto.picks(me.student.id, t("Choose a photo"), { say, done: async (words) => { await load(); say(words); } });
    for (const pick of picks) pick.className = "";
    if (me.student.photo) picks.push(button(t("Remove the photo"), async () => {
      if (!(await ask(t("Remove the photo?"), t("Yes, remove it")))) return;
      try { await tell("api/student/photo-remove", { student: me.student.id }); await load(); say(t("The photo is removed.")); } catch (err) { say(wrong(err)); }
    }));
    const menu = more(me.student.photo ? t("Change the photo") : t("Add photo"), picks, "camera"), circle = make("div", "", "me-circle");
    circle.append(Student.photo(me.student, grade));
    $("#photo").replaceChildren(circle, menu);
  };

  // A small form in a box
  const change = (title, about, fields, send, done) => {
    const form = make("form", "", "small-form"), said = make("p", "", "problem"), acts = make("div", "", "box-acts"), save = make("button", t("Save"), "go");
    form.noValidate = true;
    said.setAttribute("role", "alert");
    form.append(...(about ? [make("p", about)] : []), ...fields.map(([name, text, extra]) => { const label = make("label", text), field = make("input"); Object.assign(field, { name, maxLength: 100, ...extra }); label.append(field); return label; }), said, acts);
    const dialog = box(title, [form]);
    acts.append(button(t("Cancel"), () => dialog.close(), "no"), save);
    form.elements[0].focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      save.disabled = true;
      said.textContent = "";
      try { await send(Object.fromEntries(new FormData(form))); dialog.close(); await load(); say(done); } catch (err) { said.textContent = wrong(err); }
      save.disabled = false;
    };
  };
  const now = ["password", t("The password you use now"), { type: "password", autocomplete: "current-password" }];
  const everyone = () => (me.students.length > 1 ? ` ${t("It changes for every student on this number.")}` : "");
  const editName = () => change(t("Correct the name"), "", [["name", t("Student's name"), { value: me.student.saved, maxLength: 80, autocomplete: "off" }]], ({ name }) => tell("api/student/name", { student: me.student.id, name }), t("The name is saved."));
  const editNumber = () => change(t("Change the number"), `${t("You log in with this number, and sir sends messages to it.")}${everyone()}`, [["phone", t("New WhatsApp number"), { type: "tel", maxLength: 20, autocomplete: "tel" }], now], (v) => tell("api/student/login", v), t("The number is changed. Log in with it next time."));
  const editPassword = () => change(t("Change the password"), `${t("Other phones and computers are logged out.")}${everyone()}`, [now, ["next", t("New password"), { type: "password", autocomplete: "new-password" }], ["again", t("New password again"), { type: "password", autocomplete: "new-password" }]], ({ password, next, again }) => {
    if (next !== again) throw new Error(t("The two new passwords are not the same."));
    return tell("api/student/login", { password, next });
  }, t("The password is changed."));

  // A row of the two cards: an icon, a title with a value, and a button or a link
  const line = (picture, title, value, act) => {
    const li = make("li"), words = make("div"), what = make("div", "", "value");
    what.append(...[value].flat());
    words.append(make("h3", title), what);
    li.append(icon(picture), words, act);
    return li;
  };
  const edit = (label, click, id) => { const b = button(t("Edit"), click, "line"); b.id = id; b.setAttribute("aria-label", label); return b; };
  const drawDetails = () => {
    const dots = make("span", "••••••••");
    dots.setAttribute("role", "img");
    dots.setAttribute("aria-label", t("Hidden"));
    $("#details").replaceChildren(
      line("profile", t("Name"), me.student.name, edit(t("Correct the name"), editName, "new-name")),
      line("phone", t("WhatsApp number"), phoneText(me.student.phone), edit(t("Change the number"), editNumber, "new-number")),
      line("lock", t("Password"), dots, edit(t("Change the password"), editPassword, "new-password")));
  };
  const drawProgress = async () => {
    const id = me.student.id, p = await fetch(`api/progress?student=${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (id !== me.student.id) return;
    if (!p) return $("#progress").replaceChildren(make("li", t("This part did not load. Check your internet and refresh.")));
    const none = t("Nothing yet"), month = dateText(`${p.month}-01`, { month: "long" }), link = (text, href, about) => { const a = make("a", text, "open"); a.href = href; a.setAttribute("aria-label", about); return a; }, who = `?student=${id}`;
    const unpaid = p.fees.find((f) => f.status === "none"), pay = p.canPay && unpaid;
    $("#progress").replaceChildren(
      line("classes", t("{month} attendance", { month }), p.classes ? t("Came to {n} of {n2}", { n: p.came, n2: p.classes }) : none, link(t("See"), `my-classes.html${who}`, t("See my classes"))),
      line("marks", t("Average mark"), p.average === null ? none : `${p.average}%`, link(t("See"), `marks.html${who}`, t("See all marks"))),
      line("homework", t("{month} homework", { month }), p.homework ? t("{n} of {n2} sent", { n: p.sent, n2: p.homework }) : none, link(t("See"), `homework.html${who}`, t("Open homework"))),
      line("payments", t("{month} fee", { month }), p.fees.length ? p.fees.map((f) => ClassTools.feeTag(f.status, p.fees.length > 1 ? `${t("Grade {n}", { n: f.grade })}: ` : "")) : none, pay ? link(t("Pay now"), `pay.html${who}#grade-${unpaid.grade}`, t("Pay now")) : link(t("See"), `my-classes.html${who}`, t("See my classes"))));
  };

  const draw = () => {
    if (!me) return say(t("This page did not load. Check your internet and refresh, or ask us on WhatsApp."));
    if (!me.student) return location.replace("account.html");
    const grade = me.students.find((s) => s.id === me.student.id).grade;
    $("#me").style.setProperty("--c", Shell.colour(grade));
    $("#banner").replaceChildren(Shell.face(grade));
    $("#name").textContent = me.student.name;
    $("#name").className = me.student.name.split(" ").some((word) => word.length > 18) ? "long" : ""; // smaller, so one long word is not cut in two
    $("#grades").replaceChildren(...(me.grades.length ? me.grades.map((g) => { const tag = make("span", t("Grade {n}", { n: g }), "tag"); tag.style.setProperty("--c", Shell.colour(g)); return tag; }) : [make("span", t("No classes yet"), "tag")]));
    $("#card").onclick = () => Student.card(me.student.id);
    drawPhoto(grade);
    drawDetails();
    drawProgress();
    $("#me").hidden = $("#two").hidden = false;
  };
  const load = async () => { me = await Student.load(); draw(); };
  Student.refresh = load;
  Student.ready.then((value) => { me = value; draw(); });
}
