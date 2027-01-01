// Draws the QR card as one picture, the same in the downloaded PNG and on paper, and the QR code alone, large, for the screen. Made in the browser and not kept on the server.
// The code in it is random. qr-lib.js, from our own server, works out the pattern. Needs tools.js.
const QrTools = (() => {
  // A bank card, 54 by 85.6 mm, standing up. This many dots are sharp in print (about 500 for each inch).
  const WIDE = 1080, HIGH = 1712, BAND = 214, EDGE = 48, FACE = 290, FONT = 'Archivo, "Noto Sans Sinhala", sans-serif';
  const font = (size, weight = 900) => `${weight} ${size}px ${FONT}`;
  const address = (code, site) => `${site || location.origin}/checkin.html#${code}`;
  const pattern = (code, site) => { const qr = qrcode(0, "M"); qr.addData(address(code, site)); qr.make(); return qr; };
  // Only the code, black on white, for the screen. Four empty squares on each side, so a camera finds the edge.
  const codeSvg = (code, site) => {
    const qr = pattern(code, site), n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`;
  };
  const fileName = (name) => `${name.replace(/[^\p{L}\p{M}\p{N}\u200d]+/gu, "-").replace(/^-+|-+$/g, "") || "Student"}-QR-card.png`;

  // The full name, as large as it fits in the space
  const fitName = (pen, name, wide, high) => {
    for (let size = 76; ; size -= 4) {
      pen.font = font(size);
      const lines = [];
      // At the smallest size, a word that is still too long is cut into two lines
      for (const word of size > 32 ? name.split(" ") : name.split(" ").flatMap((w) => w.match(/.{1,24}/gu) || [])) {
        const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
        if (lines.length && pen.measureText(longer).width <= wide) lines[lines.length - 1] = longer; else lines.push(word);
      }
      if (size <= 32 || (lines.length * size * 1.18 <= high && lines.every((line) => pen.measureText(line).width <= wide))) return { size, lines };
    }
  };
  // Draws everything. picture is the photo, or the maths tool of the grade.
  const paint = (pen, { name, grades = [], code }, site, picture, isPhoto) => {
    const qr = pattern(code, site);
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, WIDE, HIGH);
    pen.fillStyle = Tools.colour(grades[0]);
    pen.fillRect(0, 0, WIDE, BAND);
    pen.fillStyle = "#fff";
    pen.textAlign = "center";
    pen.textBaseline = "alphabetic";
    const [title, sir = ""] = t("Enjoy with Mathematics, Amila Manoj").split(", ");
    pen.font = font(74);
    pen.fillText(title, WIDE / 2, 104, WIDE - EDGE * 2);
    pen.font = font(50, 500);
    pen.fillText(sir, WIDE / 2, 174, WIDE - EDGE * 2);
    // The code: whole dots only, black on white, with at least four empty squares on each side so a camera finds the edge
    const n = qr.getModuleCount(), dot = Math.floor((WIDE - 40) / (n + 8)), side = dot * n, left = Math.round((WIDE - side) / 2), top = BAND + dot * 4;
    pen.fillStyle = "#000";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) pen.fillRect(left + x * dot, top + y * dot, dot, dot);
    // The student, in the space that is left
    const from = top + side + dot * 4, middle = (from + HIGH - 40) / 2, words = EDGE + FACE + 36, wide = WIDE - words - EDGE, gradeText = grades.length ? t("Grade {n}", { n: grades.join(", ") }) : "";
    if (picture) {
      pen.save();
      if (isPhoto) {
        pen.beginPath();
        pen.arc(EDGE + FACE / 2, middle, FACE / 2, 0, Math.PI * 2);
        pen.clip();
      }
      pen.drawImage(picture, EDGE, middle - FACE / 2, FACE, FACE);
      pen.restore();
    }
    const high = HIGH - 40 - from, gradeHigh = gradeText ? 76 : 0, { size, lines } = fitName(pen, name, wide, high - gradeHigh);
    pen.textAlign = "left";
    pen.textBaseline = "middle";
    pen.fillStyle = "#1B1A4B";
    let y = middle - (lines.length * size * 1.18 + gradeHigh) / 2;
    for (const line of lines) { pen.fillText(line, words, y + size * 0.59, wide); y += size * 1.18; }
    pen.font = font(50, 500);
    if (gradeText) pen.fillText(gradeText, words, y + 46, wide);
    // A thin line to cut along
    pen.strokeStyle = "#C9C6E0";
    pen.lineWidth = 4;
    pen.strokeRect(2, 2, WIDE - 4, HIGH - 4);
  };

  const loadImage = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
  const tool = (grade) => loadImage(`data:image/svg+xml,${encodeURIComponent(Tools.svg(grade).replace("<svg ", `<svg width="${FACE}" height="${FACE}" `))}`);
  // The card as an <img>, to show or print. photo is the address of the student's photo, or "".
  const card = async (info, site, photo) => {
    const canvas = document.createElement("canvas"), text = `${info.name} ${t("Enjoy with Mathematics, Amila Manoj")}`, own = photo ? await loadImage(photo).catch(() => null) : null, picture = own || await tool(info.grades?.[0]).catch(() => null);
    await Promise.all([900, 500].map((weight) => document.fonts.load(font(50, weight), text))).catch(() => {}); // without them the picture has another font, and still works
    canvas.width = WIDE;
    canvas.height = HIGH;
    paint(canvas.getContext("2d"), info, site, picture, !!own);
    const img = document.createElement("img");
    img.className = "qr-card";
    img.alt = t("QR code of {name}", { name: info.name });
    img.src = canvas.toDataURL("image/png");
    await img.decode().catch(() => {});
    canvas.width = canvas.height = 0; // a phone has little memory for these
    return img;
  };
  // The same picture as a file
  const file = (img, name) => {
    const bytes = Uint8Array.from(atob(img.src.split(",")[1]), (c) => c.charCodeAt(0));
    return new File([bytes], fileName(name), { type: "image/png" });
  };
  // Saves the picture. False when it has to be saved by hand: an iPhone does not always save a file from a page, so there the Share list is used, which has Save Image.
  const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const save = async (picture) => {
    if (isApple()) {
      if (!navigator.canShare?.({ files: [picture] })) return false;
      try { await navigator.share({ files: [picture] }); return true; } catch (err) { return err.name === "AbortError"; } // closed by the person
    }
    const link = document.createElement("a"), url = URL.createObjectURL(picture);
    link.href = url;
    link.download = picture.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  };
  return { card, codeSvg, file, save, paint, fileName, WIDE, HIGH };
})();
