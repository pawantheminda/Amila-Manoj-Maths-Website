// The profile page: the photo, the name, the number and password, and the brothers and sisters.
{
  const $ = (q) => document.querySelector(q);
  const { make, button, box, ask } = Shell;
  const VIEW = 640, SIDE = 400, LIMIT = 100 * 1024, TYPES = "image/jpeg,image/png,image/webp"; // the square on the screen, the photo that is kept, and its most bytes
  let me;

  const say = (text) => { $("#say").textContent = text; };
  const wrong = (err) => (err instanceof TypeError || err instanceof SyntaxError ? t("The connection dropped. Check your internet and try again.") : err.message);
  const tell = async (path, value) => {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) }), answer = await res.json();
    if (!res.ok) throw new Error(answer.error);
    return answer;
  };
  const phoneText = (phone) => `0${phone.slice(2, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;

  // The photo inside the circle: drag it, zoom with the slider, the wheel or two fingers, or use the arrow keys
  const cut = async (source) => {
    const bitmap = await createImageBitmap(source).catch(() => { throw new Error(t("That file is not a picture. Use a JPG or PNG.")); });
    // A photo of a phone is very large, so it is made smaller once and then moves smoothly
    const small = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)), picture = document.createElement("canvas");
    picture.width = Math.max(1, Math.round(bitmap.width * small));
    picture.height = Math.max(1, Math.round(bitmap.height * small));
    picture.getContext("2d").drawImage(bitmap, 0, 0, picture.width, picture.height);
    bitmap.close();
    const canvas = document.createElement("canvas"), pen = canvas.getContext("2d"), least = VIEW / Math.min(picture.width, picture.height), touches = new Map();
    let zoom = 1, x = picture.width / 2, y = picture.height / 2; // x and y are the place in the photo at the middle of the circle
    const paint = (to, side) => {
      const scale = least * zoom * side / VIEW;
      to.fillStyle = "#fff";
      to.fillRect(0, 0, side, side);
      to.drawImage(picture, side / 2 - x * scale, side / 2 - y * scale, picture.width * scale, picture.height * scale);
    };
    const draw = () => {
      const half = VIEW / 2 / (least * zoom), inside = (value, size) => Math.min(size - half, Math.max(half, value));
      [x, y] = [inside(x, picture.width), inside(y, picture.height)];
      paint(pen, VIEW);
      pen.beginPath();
      pen.rect(0, 0, VIEW, VIEW);
      pen.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 4, 0, Math.PI * 2, true);
      pen.fillStyle = "rgba(27, 26, 75, 0.62)";
      pen.fill();
    };
    const move = (dx, dy) => { x -= dx / (least * zoom); y -= dy / (least * zoom); draw(); };
    const slider = make("input"), label = make("label", t("Zoom")), said = make("p", "", "problem"), acts = make("div", "", "box-acts"), place = make("div", "", "crop");
    const zoomTo = (value) => { zoom = Math.min(4, Math.max(1, value)); slider.value = zoom; draw(); };
    canvas.width = canvas.height = VIEW;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", t("Your photo. Drag it, or use the arrow keys, to move it inside the circle."));
    Object.assign(slider, { type: "range", min: 1, max: 4, step: 0.01, value: 1 });
    slider.oninput = () => zoomTo(Number(slider.value));
    label.append(slider);
    said.setAttribute("role", "alert");
    const apart = () => { const [a, b] = [...touches.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
    canvas.onpointermove = (e) => {
      const was = touches.get(e.pointerId);
      if (!was) return;
      const before = apart(), many = touches.size, scale = VIEW / canvas.getBoundingClientRect().width;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before) zoomTo(zoom * apart() / before);
      move((e.clientX - was.x) * scale / many, (e.clientY - was.y) * scale / many);
    };
    canvas.onpointerup = canvas.onpointercancel = (e) => touches.delete(e.pointerId);
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
    canvas.onkeydown = (e) => {
      const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
      if (step) { e.preventDefault(); move(...step); }
    };
    const save = button(t("Save the photo"), async () => {
      save.disabled = true;
      said.textContent = "";
      try {
        // Drawn again as a small square, so the place and camera inside the file are gone. The server checks this too.
        const out = document.createElement("canvas");
        let url = "";
        out.width = out.height = SIDE;
        paint(out.getContext("2d"), SIDE);
        for (const quality of [0.85, 0.7, 0.5, 0.3]) { url = out.toDataURL("image/jpeg", quality); if (url.length * 0.75 < LIMIT) break; }
        await tell("api/student/photo", { student: me.student.id, photo: url.split(",")[1] });
        dialog.close();
        await load();
        say(t("The photo is saved."));
      } catch (err) { said.textContent = wrong(err); }
      save.disabled = false;
    }, "go");
    acts.append(button(t("Cancel"), () => dialog.close(), "no"), save);
    place.append(canvas, label, said);
    draw();
    const dialog = box(t("Move and zoom the photo"), [place, acts]);
    canvas.focus({ preventScroll: true });
  };
  const open = async (source) => { say(""); try { await cut(source); } catch (err) { say(wrong(err)); } };

  // A phone opens its own camera app. A computer shows its camera here.
  const camera = async () => {
    say("");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 1280, height: 720 } }).catch(() => null);
    if (!stream) return say(t("The camera did not open. Allow it in the browser, or choose a photo."));
    const video = make("video"), place = make("div", "", "crop"), acts = make("div", "", "box-acts");
    Object.assign(video, { autoplay: true, muted: true, playsInline: true, srcObject: stream });
    const take = button(t("Take the photo"), async () => {
      if (!video.videoWidth) return;
      const still = document.createElement("canvas"), pen = still.getContext("2d");
      [still.width, still.height] = [video.videoWidth, video.videoHeight];
      pen.translate(still.width, 0);
      pen.scale(-1, 1); // as in a mirror, like the picture on the screen
      pen.drawImage(video, 0, 0);
      dialog.close();
      await open(still);
    }, "go");
    acts.append(button(t("Cancel"), () => dialog.close(), "no"), take);
    place.append(video);
    const dialog = box(t("Take a photo"), [place, acts]);
    dialog.addEventListener("close", () => { for (const track of stream.getTracks()) track.stop(); });
  };
  const pick = (text, more = {}) => {
    const label = make("label", text, "filepick"), field = make("input");
    Object.assign(field, { type: "file", accept: TYPES });
    for (const [name, value] of Object.entries(more)) field.setAttribute(name, value);
    field.onchange = () => { const [file] = field.files; field.value = ""; if (file) open(file); };
    label.append(field);
    return label;
  };
  const drawPhoto = () => {
    const touch = matchMedia("(pointer: coarse)").matches, picks = [pick(me.student.photo ? t("Change the photo") : t("Choose a photo"))];
    if (touch) picks.push(pick(t("Take a photo"), { capture: "user" }));
    else if (navigator.mediaDevices?.getUserMedia) picks.push(button(t("Take a photo"), camera, "line"));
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
  const everyone = () => (me.students.length > 1 ? ` ${t("It changes for everyone in the family.")}` : "");
  $("#new-name").onclick = () => change(t("Correct the name"), "", [["name", t("Student's name"), { value: me.student.name, maxLength: 80, autocomplete: "off" }]], t("Save"), ({ name }) => tell("api/student/name", { student: me.student.id, name }), t("The name is saved."));
  $("#new-number").onclick = () => change(t("Change the number"), `${t("You log in with this number, and sir sends messages to it.")}${everyone()}`, [["phone", t("New WhatsApp number"), { type: "tel", maxLength: 20, autocomplete: "tel" }], now], t("Save"), (v) => tell("api/student/login", v), t("The number is changed. Log in with it next time."));
  $("#new-password").onclick = () => change(t("Change the password"), `${t("Other phones and computers are logged out.")}${everyone()}`, [now, ["next", t("New password"), { type: "password", autocomplete: "new-password" }], ["again", t("New password again"), { type: "password", autocomplete: "new-password" }]], t("Save"), ({ password, next, again }) => {
    if (next !== again) throw new Error(t("The two new passwords are not the same."));
    return tell("api/student/login", { password, next });
  }, t("The password is changed."));
  $("#qr").onclick = () => Student.card(me.student.id);

  // Brothers and sisters
  const form = $("#add"), problem = form.querySelector(".problem");
  const drawFamily = () => {
    $("#family ul").replaceChildren(...me.students.map((s) => {
      const li = make("li"), words = make("div");
      words.append(make("b", s.name));
      li.append(Student.photo(s, s.grade), words, s.id === me.student.id ? make("span", t("This page"), "tag") : button(t("Open"), async () => {
        try { await tell("api/student/switch", { id: s.id }); location.href = `profile.html?student=${s.id}`; } catch (err) { say(wrong(err)); }
      }, "line"));
      if (s.id !== me.student.id) li.lastChild.setAttribute("aria-label", t("Open the profile of {name}", { name: s.name }));
      return li;
    }));
    $("#add-open").hidden = !me.canAdd || !form.hidden;
  };
  $("#add-open").onclick = () => { form.hidden = false; $("#add-open").hidden = true; form.elements.name.focus(); };
  $("#add-close").onclick = () => { form.hidden = true; problem.textContent = ""; $("#add-open").hidden = false; $("#add-open").focus(); };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const save = form.querySelector(".go");
    save.disabled = true;
    problem.textContent = "";
    // The new student's home page is next, to pick a class
    try { await tell("api/student/add", Object.fromEntries(new FormData(form))); location.href = "classes.html"; } catch (err) { problem.textContent = wrong(err); save.disabled = false; }
  });

  const draw = () => {
    if (!me) return say(t("This page did not load. Check your internet and refresh, or ask us on WhatsApp."));
    if (!me.student) return location.replace("account.html");
    $("#name").textContent = me.student.name;
    $("#number").textContent = phoneText(me.student.phone);
    $("#grades").replaceChildren(...(me.grades.length ? me.grades.map((g) => make("span", t("Grade {n}", { n: g }), "tag")) : [t("No classes yet")]));
    drawPhoto();
    drawFamily();
    $("#me").hidden = $("#family").hidden = false;
  };
  const load = async () => { me = await Student.load(); draw(); };
  Student.ready.then((value) => { me = value; draw(); });
}
