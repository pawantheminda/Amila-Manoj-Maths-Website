// Shared by students' pages and sir's page: makes photos smaller before they are sent, and draws the box to choose them.
const PhotoTools = (() => {
  const PHOTO_LIMIT = 2 * 1024 * 1024, PDF_LIMIT = 10 * 1024 * 1024;
  const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  // Draws the picture again, smaller. This also drops the place and camera a photo has in it. The server drops them again itself.
  const shrink = async (file, longest = 1800, keepPng = false) => {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error(t("That file is not a picture. Use a JPG or PNG."), { cause: "form" }); });
    const size = Math.min(1, longest / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * size));
    canvas.height = Math.max(1, Math.round(bitmap.height * size));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const save = (type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));
    const png = keepPng && file.type === "image/png" ? await save("image/png") : null;
    if (png && png.size < 1_000_000) return png;
    for (const quality of [0.85, 0.7, 0.5, 0.3]) {
      const jpg = await save("image/jpeg", quality);
      if (jpg && jpg.size <= PHOTO_LIMIT) return jpg;
    }
    throw new Error(t("That photo could not be made smaller. Take it again."), { cause: "form" });
  };
  const dataUrl = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });

  // A button for photos (up to max) and, with pdf: true, one for a PDF. value() gives { photos } or { pdf } for the server.
  const chooser = ({ max = 1, pdf = false, photoText = max > 1 ? t("Add photos") : t("Add a photo"), changed = () => {} } = {}) => {
    const box = make("div", "chooser"), buttons = make("div", "picks"), list = make("ul", "thumbs"), said = make("p", "problem");
    let photos = [], file = null, busy = false;
    said.setAttribute("role", "status");
    const pick = (text, accept, multiple, take) => {
      const label = make("label", "filepick", text), field = make("input");
      Object.assign(field, { type: "file", accept, multiple });
      field.onchange = async () => {
        const chosen = [...field.files];
        field.value = "";
        if (chosen.length) await take(chosen);
      };
      label.append(field);
      buttons.append(label);
      return label;
    };
    const draw = () => {
      photoPick.hidden = Boolean(file) || photos.length >= max;
      if (pdfPick) pdfPick.hidden = Boolean(file) || photos.length > 0;
      const line = (inside, name, remove) => {
        const li = make("li"), b = make("button", "", t("Remove"));
        b.type = "button";
        b.setAttribute("aria-label", t("Remove {name}", { name }));
        b.disabled = busy;
        b.onclick = () => { remove(); said.textContent = ""; draw(); changed(); (buttons.querySelector("label:not([hidden]) input"))?.focus(); };
        li.append(inside, b);
        return li;
      };
      list.replaceChildren(...photos.map((src, i) => {
        const img = make("img");
        img.src = src;
        img.alt = t("Photo {n}", { n: i + 1 });
        return line(img, t("photo {n}", { n: i + 1 }), () => photos.splice(i, 1));
      }), ...(file ? [line(make("span", "", file.name), t("the PDF"), () => { file = null; })] : []));
      list.hidden = !list.children.length;
    };
    const photoPick = pick(photoText, "image/jpeg,image/png,image/webp", max > 1, async (chosen) => {
      if (busy) return;
      busy = true;
      said.textContent = t("Getting the photo ready");
      let wrong = chosen.length > max - photos.length ? max === 1 ? t("You can add only one photo.") : t("You can add up to {n} photos.", { n: max }) : "";
      for (const f of chosen.slice(0, max - photos.length)) {
        try { photos.push(await dataUrl(await shrink(f))); } catch (err) { wrong = err.message; }
        draw();
      }
      busy = false;
      said.textContent = wrong;
      draw();
      changed();
    });
    const pdfPick = pdf ? pick(t("Add a PDF"), "application/pdf,.pdf", false, ([f]) => {
      if (busy) return;
      if (f.size > PDF_LIMIT) { said.textContent = t("That file is too big. Use one under 10 MB."); return; }
      said.textContent = "";
      file = f;
      draw();
      changed();
    }) : null;
    box.append(buttons, list, said);
    draw();
    const inside = (url) => url.split(",")[1] || "";
    return {
      box,
      get busy() { return busy; },
      get empty() { return !photos.length && !file; },
      clear() { photos = []; file = null; said.textContent = ""; draw(); },
      async value() {
        if (busy) throw new Error(t("Wait until the photo is ready."), { cause: "form" });
        return file ? { pdf: inside(await dataUrl(file)) } : { photos: photos.map(inside) };
      }
    };
  };
  return { shrink, chooser };
})();
