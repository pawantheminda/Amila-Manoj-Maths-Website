// Fills the page from details.js (with sir's changes from /admin) and runs the menu and the question.
// A WhatsApp chat with sir, with the message written. Empty until sir has added the number.
const sirNumber = DETAILS.whatsapp.replace(/\D/g, "").replace(/^0/, "94");
const sirChat = (text) => (sirNumber ? `https://wa.me/${sirNumber}?text=${encodeURIComponent(text)}` : "");
// "+94 70 189 1414", "0701891414" and "94701891414" are shown as 070 189 1414. Links keep the full number. Another kind of number stays as sir wrote it.
const nineDigits = (number) => /^(?:0094|94|0)?(\d{9})$/.exec(String(number || "").replace(/\D/g, "").replace(/^((?:00)?94)0(?=\d{9}$)/, "$1"))?.[1];
const easyNumber = (number) => nineDigits(number)?.replace(/^(\d\d)(\d{3})(\d{4})$/, "0$1 $2 $3") || String(number || "");
const fullNumber = (number) => (nineDigits(number) ? `+94${nineDigits(number)}` : String(number || "").replace(/[^\d+]/g, ""));

// "16:00" and "18:00" become "4.00 PM to 6.00 PM"
const classTime = (c) => {
  const [from, to] = [c.start, c.end].map((v) => {
    const m = /^(\d{1,2})[:.](\d\d)$/.exec(String(v || "").trim());
    return m ? timeText(m[1] * 60 + Number(m[2])) : "";
  });
  return from && to ? t("{from} to {to}", { from, to }) : from || to;
};
// Who is logged in, for the menu and the page of a grade. null on the student pages, which ask by themselves, and when there is no connection.
const whoIsHere = document.body.classList.contains("student") ? Promise.resolve(null) : fetch("/api/me").then((r) => (r.ok ? r.json() : null)).catch(() => null);
// The physical class is kept as "8.00 AM to 10.00 AM". This gives it in the language of the page. Another wording stays as sir wrote it.
const hallTime = (c) => {
  const all = [...String(c.hallTime || "").matchAll(/(\d{1,2})[.:](\d\d) (AM|PM)/g)];
  if (all.length !== 2 || all.map((m) => m[0]).join(" to ") !== c.hallTime) return c.hallTime;
  const [from, to] = all.map(([, h, m, half]) => timeText(((h % 12) + (half === "PM" ? 12 : 0)) * 60 + Number(m)));
  return t("{from} to {to}", { from, to });
};

// The link to a map beside a place, or nothing
const mapLink = (href) => {
  if (!/^https:\/\//.test(href || "")) return "";
  const a = document.createElement("a");
  Object.assign(a, { href, target: "_blank", rel: "noopener", className: "map", textContent: t("Open the map") });
  return a;
};

{
  const $ = (q) => document.querySelector(q);
  const all = (q) => document.querySelectorAll(q);
  const D = DETAILS;

  const put = (el, text) => { el.textContent = text; el.hidden = !text; };
  // A line made of several details, or nothing while one of them is missing
  const line = (parts, make) => (parts.every(Boolean) ? make(...parts) : "");
  const web = (link) => (/^https?:\/\//.test(link) ? link : "");

  // Menu links that exist only once they have somewhere to go
  for (const el of all("[data-link]")) {
    const link = web(D[el.dataset.link]);
    if (link) { el.href = link; el.hidden = false; }
  }

  // Login turns into My classes for a student who is logged in, and Admin page for the teacher
  // The same goes for the button in the footer, and Create account at the bottom of the home page
  whoIsHere.then((me) => {
    if (!me?.student && !me?.teacher) return;
    const { student } = me;
    for (const el of all("#account-link, [data-account]")) { (el.querySelector("span") || el).textContent = student ? t("My classes") : t("Admin page"); el.href = student ? "/my-classes.html" : "/admin"; }
    // The person in the button turns into a calendar for a student, and a shield for the teacher
    $("#account-link path")?.setAttribute("d", student ? "M4 6 H20 V20 H4 Z M4 10.5 H20 M8 3 V7 M16 3 V7" : "M12 3 L20 6 V11.5 C20 16.5 16.5 19.5 12 21.5 C7.5 19.5 4 16.5 4 11.5 V6 Z M8.5 12 L11 14.5 L15.5 9.5");
    if ($("#end-words")) put($("#end-words"), sirNumber ? t("Ask us anything on WhatsApp.") : "");
  });

  // The footer of the public pages. What sir has not filled in stays hidden.
  if ($(".base")) {
    $("#base-year").textContent = new Date().getFullYear();
    if (sirNumber) {
      const a = $("#base-whatsapp a");
      a.href = sirChat(t("Hello sir,") + " ");
      a.setAttribute("aria-label", `${t("WhatsApp")}: ${easyNumber(sirNumber)}`);
      a.querySelector("span").textContent = easyNumber(sirNumber);
      $("#base-whatsapp").hidden = false;
    }
    put($("#base-place"), D.place);
  }

  // Menu. On a computer it is one line, and Classes and Grades open a panel. On a phone the Menu button opens it, and the panels open inside it. problem.html and checkin.html have no menu.
  const menu = $("#menu"), menuBtn = $("#menu-btn"), drops = [...all(".drop")], inLine = () => !menuBtn.offsetParent;
  const setMenu = (open) => { menu.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", open); };
  // Only one panel is open at a time. null closes them all.
  const openDrop = (wanted) => { for (const d of drops) { d.classList.toggle("open", d === wanted); d.firstElementChild.setAttribute("aria-expanded", d === wanted); } };
  const isOpen = (d) => d.classList.contains("open");
  let later = 0, touched = "";
  // The short waits stop a flicker when the mouse only passes by, or slips off the panel for a moment
  const soon = (wanted, wait) => { clearTimeout(later); later = setTimeout(() => openDrop(wanted), wait); };
  for (const drop of drops) {
    const button = drop.firstElementChild;
    drop.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && inLine()) soon(drop, drops.some(isOpen) ? 0 : 70); });
    drop.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && inLine()) soon(null, 130); });
    button.addEventListener("pointerdown", (e) => { touched = e.pointerType; });
    button.addEventListener("click", (e) => {
      clearTimeout(later);
      // The mouse has already opened it, so a click leaves it open. A touch or the Enter key opens and closes it.
      const byMouse = e.detail > 0 && touched === "mouse" && inLine();
      openDrop(byMouse || !isOpen(drop) ? drop : null);
    });
    drop.addEventListener("focusout", (e) => { if (e.relatedTarget && !drop.contains(e.relatedTarget) && isOpen(drop) && inLine()) openDrop(null); });
    // The page you are on is marked, and so is the part of the menu it is in
    if (drop.querySelector("[aria-current]")) button.classList.add("here");
  }
  menuBtn?.addEventListener("click", () => setMenu(!menu.classList.contains("open")));
  menu?.addEventListener("click", (e) => { if (e.target.closest("a")) { clearTimeout(later); setMenu(false); openDrop(null); } });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".drop")) { clearTimeout(later); openDrop(null); } });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = drops.find(isOpen);
    clearTimeout(later);
    if (open) { const inside = open.contains(document.activeElement); openDrop(null); if (inside) open.firstElementChild.focus(); }
    else if (menu?.classList.contains("open")) { setMenu(false); menuBtn.focus(); }
  });

  // Class cards, on the home page and the Classes page
  for (const el of all("[data-when]")) {
    const c = D.classes[el.dataset.when];
    put(el, line([t(c.day), classTime(c)], (...when) => t("Online: {when}", { when: when.join(", ") })) || t("Class time will be added soon"));
  }
  for (const el of all("[data-hall]")) {
    const c = D.classes[el.dataset.hall];
    put(el, c.hall === "none" ? "" : line([t(c.hallDay), hallTime(c), c.hall], (...where) => t("Physical: {where}", { where: where.join(", ") })));
  }
  for (const el of all("[data-price]")) {
    const amount = D.classes[el.dataset.price].price;
    put(el, amount ? t("LKR {amount}", { amount }) : t("Fee will be added soon"));
    el.classList.toggle("soon", !amount);
  }

  // The enrolment fee, on the Classes page while sir has it on
  if ($("#enrol-fee")) put($("#enrol-fee"), D.enrolFeeOn && D.enrolFee ? t("New students pay an enrolment fee of LKR {amount} once.", { amount: D.enrolFee }) : "");

  // WhatsApp button on the Privacy page. Until there is a number, it goes to the Contact page.
  if ($("#ask") && sirNumber) {
    $("#ask").href = sirChat(t("Hello sir, please correct or delete these details:") + " ");
    $("#ask").textContent = t("Message sir on WhatsApp");
  }

  // The Contact page. A card shows only once sir has saved its detail.
  if ($("#contact-cards")) {
    const show = (id, text, href) => {
      const card = $(id), a = card.querySelector("a");
      if (!text) return;
      card.querySelector(".detail").textContent = text;
      if (href) { a.href = href; a.hidden = false; }
      card.hidden = false;
    };
    show("#card-whatsapp", easyNumber(sirNumber), sirChat(t("Hello sir,") + " "));
    show("#card-call", easyNumber(D.phone), `tel:${fullNumber(D.phone)}`);
    show("#card-visit", D.place, /^https:\/\//.test(D.placeMap || "") ? D.placeMap : "");
    for (const name of ["facebook", "youtube"]) {
      const link = web(D[name]);
      if (link) { $(`#more-${name}`).href = link; $(`#more-${name}`).hidden = $("#contact-more").hidden = false; }
    }
    const cards = all(".contact-card:not([hidden])").length;
    $("#contact-cards").hidden = !cards;
    $("#contact-cards").classList.toggle("one", cards === 1);
    $("#contact-soon").hidden = cards > 0;
    $("#contact-ask").hidden = !sirNumber;

    // The question is only written into the WhatsApp link. Nothing is sent to our server or kept on the phone.
    const form = $("#ask-sir"), { name, grade, question } = form.elements;
    const complain = (text) => { $("#ask-say").textContent = text; question.setAttribute("aria-invalid", Boolean(text)); };
    question.addEventListener("input", () => complain(""));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const words = question.value.trim(), who = name.value.trim();
      if (!words) { complain(t("Write your question.")); question.focus(); return; }
      complain("");
      const about = [who && `${t("Name")}: ${who}`, `${t("Grade")}: ${grade.value || t("Not sure")}`].filter(Boolean);
      window.open(sirChat([t("Hello sir,"), ...about, "", words].join("\n")), "_blank", "noopener");
    });
  }

  // The rest is only on the home page
  if ($(".friends")) {
    // Top of the page
    put($('[data-facts="students"]'), line([D.students], (n) => t("{n} students", { n })));
    const best = D.results?.find((r) => r.a); // the newest year is first
    put($('[data-facts="passes"]'), best ? t("{n} A passes in {exam}", { n: best.a, exam: `${best.exam} ${best.year}` }) : "");

    // The picture starts moving when it is on the screen (on a phone it is lower down) and rests when it is not
    const friends = $(".friends");
    friends.classList.add("away", "unsolved");
    new IntersectionObserver(([seen]) => {
      if (!seen.isIntersecting) friends.classList.add("away");
      else if (seen.intersectionRatio >= 0.3) friends.classList.remove("away");
    }, { threshold: [0, 0.3] }).observe(friends);
    // The working starts only once its last line can be seen, above the WhatsApp button
    new IntersectionObserver(([seen], observer) => {
      if (!seen.isIntersecting) return;
      friends.classList.remove("unsolved");
      observer.disconnect();
    }, { rootMargin: "0px 0px -80px 0px" }).observe([...all(".friends .step")].pop());

    // The maths tools look towards the mouse
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const eyes = [...all(".friends .eye")].map((el) => {
      const white = el.previousElementSibling, from = (name) => el.getAttribute(name) - white.getAttribute(name);
      const { a, b } = el.parentNode.getCTM(); // some tools are drawn at an angle
      return { el, x: from("cx"), y: from("cy"), turn: Math.atan2(b, a) };
    });
    const rest = () => { for (const { el } of eyes) el.style.transform = ""; };
    let mouse = null;
    const look = () => {
      const { x, y } = mouse;
      mouse = null;
      if (still.matches || friends.classList.contains("away")) return;
      const boxes = eyes.map(({ el }) => el.parentNode.getBoundingClientRect());
      eyes.forEach((eye, i) => {
        const dx = x - boxes[i].x - boxes[i].width / 2, dy = y - boxes[i].y - boxes[i].height / 2;
        const reach = 2.6 / Math.max(60, Math.hypot(dx, dy)), cos = Math.cos(eye.turn), sin = Math.sin(eye.turn);
        eye.el.style.transform = `translate(${(dx * cos + dy * sin) * reach - eye.x}px, ${(dy * cos - dx * sin) * reach - eye.y}px)`;
      });
    };
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (!mouse) requestAnimationFrame(look);
      mouse = { x: e.clientX, y: e.clientY };
    });
    document.documentElement.addEventListener("pointerleave", rest);
    still.addEventListener("change", rest);

    // The WhatsApp buttons at the side and at the bottom, once there is a number
    if (sirNumber) {
      for (const el of all("[data-join]")) {
        el.href = sirChat(t("Hello sir, I have a question about the maths classes.") + " ");
        el.target = "_blank";
        el.rel = "noopener";
      }
    } else {
      for (const el of all("[data-join]")) el.hidden = true;
      if (!$("#end-words").hidden) $("#end-words").textContent = t("Create an account to enrol.");
    }


    // Try one now. The classes are English medium, so the question and its answer stay in English.
    for (const button of all("[data-answer]")) {
      button.addEventListener("click", () => {
        for (const other of all("[data-answer]")) other.setAttribute("aria-pressed", other === button);
        const right = button.dataset.answer === "60";
        $("#third").textContent = right ? "60°" : "?";
        $("#reply").lang = "en";
        $("#reply").textContent = right
          ? "Yes! 90° + 30° = 120°, and 180° − 120° = 60°."
          : "Not yet. Add 90° and 30°, then take that away from 180°.";
      });
    }
  }
}
