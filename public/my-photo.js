// Adding a photo of the student: choosing or taking one, and moving and zooming it inside a circle. For the profile page and the small camera on the photo at the top right.
const MyPhoto = (() => {
  const { make, button, box } = Shell;
  const VIEW = 640, SIDE = 400, LIMIT = 100 * 1024, TYPES = "image/jpeg,image/png,image/webp"; // the square on the screen, the photo that is kept, and its most bytes
  const { tell, wrong } = Student;

  // The photo inside the circle: drag it, zoom with the slider, the wheel or two fingers, or use the arrow keys
  const cut = async (source, student, done) => {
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
        await tell("api/student/photo", { student, photo: url.split(",")[1] });
        dialog.close();
        await done(t("The photo is saved."));
      } catch (err) { said.textContent = wrong(err); }
      save.disabled = false;
    }, "go");
    acts.append(button(t("Cancel"), () => dialog.close(), "no"), save);
    place.append(canvas, label, said);
    draw();
    const dialog = box(t("Move and zoom the photo"), [place, acts]);
    canvas.focus({ preventScroll: true });
  };

  // A phone opens its own camera app. A computer shows its camera here.
  const camera = async (open, say) => {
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
  // The buttons to choose or take a photo. say() shows what went wrong, start() runs once there is a photo, and done() gets the words for when it is saved.
  const picks = (student, text, { say, done, start = () => {} }) => {
    const open = async (source) => { say(""); try { await cut(source, student, done); start(); } catch (err) { say(wrong(err)); } };
    const pick = (words, more = {}) => {
      const label = make("label", words, "filepick"), field = make("input");
      Object.assign(field, { type: "file", accept: TYPES });
      for (const [name, value] of Object.entries(more)) field.setAttribute(name, value);
      field.onchange = () => { const [file] = field.files; field.value = ""; if (file) open(file); };
      label.append(field);
      return label;
    };
    const touch = matchMedia("(pointer: coarse)").matches;
    return [pick(text), ...(touch ? [pick(t("Take a photo"), { capture: "user" })] : navigator.mediaDevices?.getUserMedia ? [button(t("Take a photo"), () => camera(open, say), "line")] : [])];
  };
  // The box behind the small camera
  const add = (student, done) => {
    const said = make("p", "", "problem"), place = make("div", "", "chooser"), list = make("div", "", "picks");
    said.setAttribute("role", "alert");
    list.append(...picks(student.id, t("Choose a photo"), { say: (text) => { said.textContent = text; }, done, start: () => dialog.close() }));
    place.append(list, said);
    const dialog = box(t("Add photo"), [make("p", t("Only your account, sir and the assistants who take attendance can see it.")), place]);
  };
  return { picks, add };
})();
