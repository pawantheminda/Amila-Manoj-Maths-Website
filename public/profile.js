// The profile page: the photo, the name, and the number and password.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, box, ask } = Shell;
  const { tell, wrong } = Student;
  let me;

  const say = (text) => { $("#say").textContent = text; };
  const phoneText = (phone) => `0${phone.slice(2, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;

  const drawPhoto = () => {
    const done = async (words) => { await load(); say(words); }, picks = MyPhoto.picks(me.student.id, me.student.photo ? t("Change the photo") : t("Choose a photo"), { say, done });
    if (me.student.photo) picks.push(button(t("Remove the photo"), async () => {
      if (!(await ask(t("Remove the photo?"), t("Yes, remove it")))) return;
      try { await tell("api/student/photo-remove", { student: me.student.id }); await load(); say(t("The photo is removed.")); } catch (err) { say(wrong(err)); }
    }, "quiet"));
    $("#photo").replaceChildren(Student.photo(me.student, me.grades[0]));
    $("#picks").replaceChildren(...picks);
  };

  // A small form in a box
  const change = (title, about, fields, yes, send, done) => {
    const form = make("form", "", "small-form"), said = make("p", "", "problem"), acts = make("div", "", "box-acts"), save = make("button", yes, "go");
    form.noValidate = true;
    said.setAttribute("role", "alert");
    form.append(...(about ? [make("p", about)] : []), ...fields.map(([name, text, more]) => { const label = make("label", text), field = make("input"); Object.assign(field, { name, maxLength: 100, ...more }); label.append(field); return label; }), said, acts);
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
  $("#new-name").onclick = () => change(t("Correct the name"), "", [["name", t("Student's name"), { value: me.student.saved, maxLength: 80, autocomplete: "off" }]], t("Save"), ({ name }) => tell("api/student/name", { student: me.student.id, name }), t("The name is saved."));
  $("#new-number").onclick = () => change(t("Change the number"), `${t("You log in with this number, and sir sends messages to it.")}${everyone()}`, [["phone", t("New WhatsApp number"), { type: "tel", maxLength: 20, autocomplete: "tel" }], now], t("Save"), (v) => tell("api/student/login", v), t("The number is changed. Log in with it next time."));
  $("#new-password").onclick = () => change(t("Change the password"), `${t("Other phones and computers are logged out.")}${everyone()}`, [now, ["next", t("New password"), { type: "password", autocomplete: "new-password" }], ["again", t("New password again"), { type: "password", autocomplete: "new-password" }]], t("Save"), ({ password, next, again }) => {
    if (next !== again) throw new Error(t("The two new passwords are not the same."));
    return tell("api/student/login", { password, next });
  }, t("The password is changed."));

  const draw = () => {
    if (!me) return say(t("This page did not load. Check your internet and refresh, or ask us on WhatsApp."));
    if (!me.student) return location.replace("account.html");
    $("#name").textContent = me.student.name;
    $("#number").textContent = phoneText(me.student.phone);
    $("#grades").replaceChildren(...(me.grades.length ? me.grades.map((g) => make("span", t("Grade {n}", { n: g }), "tag")) : [t("No classes yet")]));
    drawPhoto();
    $("#me").hidden = false;
  };
  const load = async () => { me = await Student.load(); draw(); };
  Student.refresh = load;
  Student.ready.then((value) => { me = value; draw(); });
}
