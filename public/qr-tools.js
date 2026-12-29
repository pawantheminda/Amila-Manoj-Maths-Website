// Draws a QR card. The code in it is random. qr-lib.js, from our own server, works out the pattern.
const QrTools = (() => {
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  // An address on this computer does not open on a phone
  const isLocal = (site) => !site && ["localhost", "127.0.0.1"].includes(location.hostname);
  const draw = (text, name) => {
    const qr = qrcode(0, "M"), ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    // Four empty squares on each side, so a camera finds the edge
    svg.setAttribute("viewBox", `0 0 ${n + 8} ${n + 8}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("QR code of {name}", { name }));
    svg.setAttribute("shape-rendering", "crispEdges");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  };
  const card = ({ name, code, grades }, site) => {
    const box = make("div", "", "qr-card"), words = make("div");
    words.append(make("small", t("Enjoy with Mathematics, Amila Manoj")), make("b", name), ...(grades?.length ? [make("span", t("Grade {n}", { n: grades.join(", ") }))] : []), make("small", t("Show this card at the physical class.")));
    box.append(draw(`${site || location.origin}/checkin.html#${code}`, name), words);
    return box;
  };
  return { card, isLocal };
})();
