// The QR scanner on the Attendance page. It reads a card with the camera and sends only the code in it. The server marks the student.
// The camera picture stays in this browser: it is looked at and forgotten, never saved or sent.
{
  const { $, make, button, api, act, tell, row, chip, dayText, hall } = window.adminTools;
  const SHOW = 2000, AWAY = 2000, LOOK = 120, SIDE = 640; // how long a result shows, how long a card must be away before it counts again, the wait between looks, and the square that is read
  const video = $("#scan-video"), canvas = document.createElement("canvas"), pen = canvas.getContext("2d", { willReadFrequently: true });
  canvas.width = canvas.height = SIDE;
  let turn = 0, isOpen = false, klass = null, stream = null, read = null, timer = 0, busy = false, front = false, sleepLock = null;
  const seen = new Map(); // the codes that were just handled, and when each was last in front of the camera
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  // Sound and vibration
  let sound = true, speaker = null;
  try { sound = localStorage.getItem("scan-sound") !== "off"; } catch { /* storage is off */ }
  const drawSound = () => { $("#scan-sound").textContent = sound ? "Sound is on" : "Sound is off"; $("#scan-sound").setAttribute("aria-pressed", sound); };
  $("#scan-sound").onclick = () => { sound = !sound; try { localStorage.setItem("scan-sound", sound ? "on" : "off"); } catch { /* storage is off */ } drawSound(); };
  const TONES = { good: [[880, 0]], late: [[600, 0], [600, 0.16]], bad: [[220, 0], [180, 0.18]] }, SHAKES = { good: 80, late: [60, 60, 60], bad: [200, 80, 200] };
  const signal = (look) => {
    navigator.vibrate?.(SHAKES[look]);
    if (!sound || !speaker) return;
    for (const [pitch, after] of TONES[look]) {
      const tone = speaker.createOscillator(), loud = speaker.createGain(), at = speaker.currentTime + after;
      tone.frequency.value = pitch;
      loud.gain.setValueAtTime(0.25, at);
      loud.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
      tone.connect(loud).connect(speaker.destination);
      tone.start(at);
      tone.stop(at + 0.15);
    }
  };

  // The browser's own QR reader, or jsQR from our server where there is none, for example on an iPhone
  const loadScript = (src) => new Promise((done, stop) => { const el = make("script"); el.src = src; el.onload = done; el.onerror = () => { el.remove(); stop(new Error(src)); }; document.head.append(el); });
  const ownReader = async () => {
    if (typeof jsQR === "undefined") await loadScript("/qr-reader.js?v=1.4.0");
    return async () => { const found = jsQR(pen.getImageData(0, 0, SIDE, SIDE).data, SIDE, SIDE, { inversionAttempts: "dontInvert" }); return found ? [found.data] : []; };
  };
  const findReader = async () => {
    const formats = "BarcodeDetector" in window ? await BarcodeDetector.getSupportedFormats().catch(() => []) : [];
    if (!formats.includes("qr_code")) return ownReader();
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    return async () => {
      try { return (await detector.detect(canvas)).map((x) => x.rawValue); } catch { read = await ownReader(); return []; } // it is there, but does not work on this device
    };
  };

  const setCount = (a) => { $("#scan-count").textContent = `${a.count} of ${a.total} present`; };
  const setOffline = (off) => { $("#scan-off").hidden = !off; };
  const hint = (text) => { $("#scan-hint").textContent = text; };
  const show = (look, title, ...parts) => {
    const place = $("#scan-result"), words = make("div");
    words.append(make("b", title, "scan-title"), ...parts.filter((x) => !x.matches(".face, .portrait")));
    place.className = `scan-result ${look}`;
    place.replaceChildren(...parts.filter((x) => x.matches(".face, .portrait")), words);
    place.hidden = false;
    signal(look);
  };
  // Marked just now, the newest first
  const listed = (a, at) => {
    const li = row(a.name, `Grade ${a.grade}`), undo = button("Undo", async () => {
      undo.disabled = true;
      const answer = await act("/api/admin/presence", { student: a.id, grade: at.grade, date: at.date, present: false }, `${a.name} is not marked now`);
      undo.disabled = false;
      if (answer) { li.remove(); if (at === klass) setCount(answer); }
    });
    undo.setAttribute("aria-label", `Undo ${a.name}`);
    li.prepend(hall.portrait(a, a.grade));
    li.append(...(a.fee ? [chip(...hall.fees[a.fee])] : []), undo);
    for (const old of $("#scan-list").querySelectorAll("li")) if (old.dataset.student === String(a.id)) old.remove();
    li.dataset.student = a.id;
    $("#scan-list").prepend(li);
    while ($("#scan-list").children.length > 10) $("#scan-list").lastElementChild.remove();
  };

  // Sends one code. Null when the server did not answer.
  const send = async (code, at) => {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 8000);
    try {
      const res = await api("/api/admin/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, ...at }), signal: stop.signal });
      return res.status >= 500 ? null : { status: res.status, a: await res.json() };
    } catch { return null; } finally { clearTimeout(late); }
  };
  const check = async (text, mine) => {
    const code = /\/checkin\.html#([\w-]{22})$/.exec(text)?.[1], at = klass;
    if (!code) return show("bad", "Unknown code", make("p", "This is not a class card.")); // another QR code is not sent anywhere
    hint("Checking the card");
    // Until the server answers nobody is shown as marked. The same card twice is safe there.
    let got = await send(code, at);
    while (!got && mine === turn) {
      setOffline(true);
      hint("This card is not saved yet. Trying again.");
      await sleep(2000);
      if (mine === turn) got = await send(code, at);
    }
    if (mine !== turn) return;
    setOffline(!navigator.onLine);
    const { status, a } = got;
    if (status === 401) return close(); // api() opens the Login page
    if (status === 404 || status === 410) return show("bad", status === 410 ? "Old card" : "Unknown card", make("p", "Not marked", "scan-name"), make("p", a.error));
    if (status !== 200) { stopCamera(); return help("The scanner stopped", a.error); }
    setCount(a);
    const who = [hall.portrait(a, a.enrolled ? a.grade : a.grades[0]), make("p", a.name, "scan-name")];
    if (!a.enrolled) return show("bad", `Not in Grade ${a.grade}`, ...who, make("p", a.grades.length ? `Not marked. In Grade ${a.grades.join(", ")}.` : "Not marked. Not in any class."));
    show(a.already ? "late" : "good", a.already ? "Already marked" : "Present", ...who, make("p", `Grade ${a.grade}`), ...(a.fee ? [make("p", { paid: "Paid", review: "Slip is being checked", none: "Not paid" }[a.fee], "scan-fee")] : []));
    if (!a.already) listed(a, at);
  };

  // Looks at the picture again and again. While one result shows, the next card waits.
  const look = async (mine) => {
    if (mine !== turn) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const side = Math.min(video.videoWidth, video.videoHeight);
      pen.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, SIDE, SIDE); // the square that shows on the screen
      const texts = await read().catch(() => []), now = Date.now();
      if (mine !== turn) return;
      for (const [text, last] of seen) if (texts.includes(text)) seen.set(text, now); else if (!busy && now - last > AWAY) seen.delete(text);
      const next = busy ? undefined : texts.find((text) => text && !seen.has(text));
      if (next) {
        busy = true;
        seen.set(next, now);
        check(next, mine).then(() => sleep(SHOW)).then(() => {
          if (mine !== turn) return;
          // It may have been in front of the camera all this time
          if (seen.has(next)) seen.set(next, Date.now());
          busy = false;
          $("#scan-result").hidden = true;
          hint("Hold a card in the frame");
        });
      }
    }
    if (mine === turn) timer = setTimeout(look, LOOK, mine);
  };

  // Turning the camera on and off
  const stopCamera = () => {
    turn++;
    clearTimeout(timer);
    for (const track of stream?.getTracks() || []) { track.onended = null; track.stop(); }
    stream = video.srcObject = null;
    pen.clearRect(0, 0, SIDE, SIDE);
    sleepLock?.release().catch(() => {});
    sleepLock = null;
    busy = false;
    seen.clear();
    $("#scan-result").hidden = $("#scan-switch").hidden = $("#scan-light").hidden = true;
  };
  const help = (title, ...lines) => {
    $("#scan-stage").hidden = true;
    $("#scan-help").hidden = false;
    $("#scan-help").replaceChildren(make("h2", title), ...lines.map((line) => make("p", line)), make("p", "You can also close this and tick the names by hand, or scan with the phone's own camera app."), button("Try again", () => start(), "yes"));
  };
  const explain = (err) => {
    if (!navigator.mediaDevices?.getUserMedia) return help("The camera does not work here", "Open the site with its https address, in Chrome or Safari.");
    if (err.name === "NotAllowedError") {
      return help("The camera is blocked", ...(/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
        ? ["1. Press the button at the side of the address, then Website Settings.", "2. Set Camera to Allow.", "3. Come back here and press Try again."]
        : ["1. Press the small icon beside the address of the site.", "2. Open Permissions or Site settings, and set Camera to Allow.", "3. Come back here and press Try again. If it still does not open, refresh the page."]));
    }
    if (["NotFoundError", "OverconstrainedError"].includes(err.name)) return help("No camera was found", "This device has no camera, or it is not connected.");
    if (err.name === "NotReadableError") return help("The camera did not open", "Another app may be using it. Close that app, then press Try again.");
    return help("The scanner did not open", "Check your internet, then press Try again.");
  };
  const start = async (wanted = { facingMode: { ideal: "environment" } }) => {
    stopCamera();
    const mine = turn;
    $("#scan-help").hidden = true;
    $("#scan-stage").hidden = false;
    hint("Opening the camera");
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...wanted } });
      // Closed while the browser was asking
      if (mine !== turn) { for (const track of got.getTracks()) track.stop(); return; }
      stream = got;
      const [track] = stream.getVideoTracks(), facing = track.getSettings().facingMode;
      track.onended = () => { stopCamera(); help("The camera stopped", "It was turned off or taken out. Press Try again."); };
      front = facing === "user";
      video.classList.toggle("mirror", facing !== "environment");
      video.srcObject = stream;
      await video.play();
      read ??= await findReader();
      if (mine !== turn) return;
      const cameras = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === "videoinput");
      if (mine !== turn) return;
      $("#scan-switch").hidden = cameras.length < 2;
      $("#scan-switch").onclick = () => {
        // A phone changes between the back and the front. A computer goes to its next camera.
        const id = track.getSettings().deviceId, next = cameras[(cameras.findIndex((d) => d.deviceId === id) + 1) % cameras.length];
        start(facing ? { facingMode: { ideal: front ? "environment" : "user" } } : { deviceId: { exact: next.deviceId } });
      };
      const light = $("#scan-light");
      light.hidden = !track.getCapabilities?.().torch;
      light.setAttribute("aria-pressed", "false");
      light.textContent = "Light is off";
      light.onclick = async () => {
        const on = light.getAttribute("aria-pressed") !== "true";
        try { await track.applyConstraints({ advanced: [{ torch: on }] }); } catch { return tell("The light did not turn on.", true); }
        light.setAttribute("aria-pressed", on);
        light.textContent = on ? "Light is on" : "Light is off";
      };
      navigator.wakeLock?.request("screen").then((lock) => { if (mine === turn) sleepLock = lock; else lock.release(); }).catch(() => {}); // the phone does not go dark while scanning
      hint("Hold a card in the frame");
      look(mine);
    } catch (err) { if (mine === turn) { stopCamera(); explain(err); } }
  };

  // Sound is allowed only from a press of a button
  const wakeSound = () => { try { speaker ??= new AudioContext(); speaker.resume(); } catch { /* no sound on this device */ } };
  const open = async () => {
    const at = hall.picked();
    if (!at.date) return tell("Pick the date of the class first.", true);
    wakeSound();
    isOpen = true;
    klass = at;
    $("#scan-title").textContent = `Grade ${at.grade}, ${dayText(at.date)}`;
    $("#scan-count").textContent = "";
    $("#scan-list").replaceChildren();
    $("#hall-part").hidden = true;
    $("#scan").hidden = false;
    setOffline(!navigator.onLine);
    scrollTo({ top: 0, behavior: "instant" });
    $("#scan-title").focus({ preventScroll: true });
    start();
    const now = await api(`/api/admin/presence?grade=${at.grade}&date=${at.date}`).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    if (now && at === klass && !$("#scan-count").textContent) setCount({ count: now.rows.filter((s) => s.how).length, total: now.rows.length });
  };
  function close() {
    if (!isOpen) return;
    isOpen = false;
    stopCamera();
    klass = null;
    $("#scan").hidden = true;
    $("#hall-part").hidden = false;
  }
  drawSound();
  $("#scan-open").onclick = open;
  // From Today: the class of this grade today, with the scanner open
  hall.scan = open;
  Object.assign(window.adminTools, { scanSound: wakeSound, scan: (grade) => { wakeSound(); hall.scanNext = true; window.adminTools.open(`#/attendance/${grade}`); } });
  $("#scan-close").onclick = () => { close(); hall.load(); $("#scan-open").focus({ preventScroll: true }); };
  // Another screen, another page, or another app: the camera goes off. Back in this one it goes on again.
  addEventListener("hashchange", close);
  addEventListener("pagehide", close);
  document.addEventListener("visibilitychange", () => { if (!isOpen) return; if (document.hidden) stopCamera(); else if ($("#scan-help").hidden) start(); });
  addEventListener("offline", () => setOffline(true));
  addEventListener("online", () => { if (!busy) setOffline(false); });
}
