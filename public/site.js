// Fills the page from details.js (with sir's changes from /admin) and runs the menu and the question.
// "16:00" and "18:00" become "4.00 PM to 6.00 PM"
const classTime = (c) => {
  const [from, to] = [c.start, c.end].map((v) => {
    const m = /^(\d{1,2})[:.](\d\d)$/.exec(String(v || "").trim());
    return m ? timeText(m[1] * 60 + Number(m[2])) : "";
  });
  return from && to ? t("{from} to {to}", { from, to }) : from || to;
};
// The physical class is kept as "8.00 AM to 10.00 AM". This gives it in the language of the page. Another wording stays as sir wrote it.
const hallTime = (c) => {
  const all = [...String(c.hallTime || "").matchAll(/(\d{1,2})[.:](\d\d) (AM|PM)/g)];
  if (all.length !== 2 || all.map((m) => m[0]).join(" to ") !== c.hallTime) return c.hallTime;
  const [from, to] = all.map(([, h, m, half]) => timeText(((h % 12) + (half === "PM" ? 12 : 0)) * 60 + Number(m)));
  return t("{from} to {to}", { from, to });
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
  const account = $("#account-link");
  if (!document.body.classList.contains("student")) fetch("api/me").then((r) => r.json()).then(({ student, teacher }) => {
    if (student) { account.textContent = t("My classes"); account.href = "classes.html"; }
    else if (teacher) { account.textContent = t("Admin page"); account.href = "/admin"; }
  }).catch(() => {});

  // Menu
  const menu = $("#menu"), menuBtn = $("#menu-btn"), grades = $("#grades"), gradesBtn = $("#grades-btn");
  const setMenu = (open) => { menu.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", open); };
  const setGrades = (open) => { grades.hidden = !open; gradesBtn.setAttribute("aria-expanded", open); };
  menuBtn.addEventListener("click", () => setMenu(!menu.classList.contains("open")));
  gradesBtn.addEventListener("click", () => setGrades(grades.hidden));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) { setMenu(false); setGrades(false); } });
  document.addEventListener("click", (e) => { if (!e.target.closest(".drop")) setGrades(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!grades.hidden) { setGrades(false); gradesBtn.focus(); }
    else if (menu.classList.contains("open")) { setMenu(false); menuBtn.focus(); }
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

  // WhatsApp button on the Privacy page. Until there is a number, it goes to the contact section.
  const sirNumber = D.whatsapp.replace(/\D/g, "").replace(/^0/, "94");
  if ($("#ask") && sirNumber) {
    $("#ask").href = `https://wa.me/${sirNumber}?text=${encodeURIComponent(t("Hello sir, please correct or delete these details:") + " ")}`;
    $("#ask").textContent = t("Message sir on WhatsApp");
  }

  // The rest is only on the home page
  if ($("#classes")) {
    // Top of the page
    put($('[data-facts="students"]'), line([D.students], (n) => t("{n} students", { n })));
    put($('[data-facts="passes"]'), line([D.aPasses, D.resultsYear], (n, year) => t("{n} A passes in {year} O/L", { n, year })));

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

    // The shapes look towards the mouse
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const eyes = [...all(".friends .eyes")].map((el) => {
      const pupil = el.firstElementChild, white = el.previousElementSibling.previousElementSibling;
      const from = (name) => pupil.getAttribute(name) - white.getAttribute(name);
      return { el, x: from("cx"), y: from("cy") };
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
        const reach = 4.5 / Math.max(60, Math.hypot(dx, dy));
        eye.el.style.transform = `translate(${dx * reach - eye.x}px, ${dy * reach - eye.y}px)`;
      });
    };
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (!mouse) requestAnimationFrame(look);
      mouse = { x: e.clientX, y: e.clientY };
    });
    document.documentElement.addEventListener("pointerleave", rest);
    still.addEventListener("change", rest);

    // WhatsApp buttons. Until there is a number, they go to the contact section.
    const number = D.whatsapp.replace(/\D/g, "").replace(/^0/, "94");
    const chat = (text) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
    if (number) {
      for (const el of all("[data-join]")) {
        el.href = chat(t("Hello sir, I have a question about the maths classes.") + " ");
        el.target = "_blank";
        el.rel = "noopener";
      }
    } else {
      $(".wa").hidden = true;
    }


    // About sir
    put($('[data-text="qualifications"]'), D.qualifications);
    put($('[data-text="quote"]'), D.quote);
    put($('[data-text="quoteName"]'), D.quoteName);
    if (D.photo) {
      const photo = $("#photo");
      photo.style.backgroundImage = `url("${D.photo}")`;
      photo.textContent = "";
      photo.setAttribute("role", "img");
      photo.setAttribute("aria-label", t("Amila Manoj sir"));
    } else {
      $("#photo").replaceChildren(Shell.face(10));
    }

    // Contact list
    const contact = (label, text, href) => {
      if (!text) return;
      const li = document.createElement("li");
      li.append(`${label}: `);
      if (href) {
        const a = document.createElement("a");
        a.href = href;
        a.textContent = text;
        li.append(a);
      } else {
        li.append(text);
      }
      $("#contacts").append(li);
    };
    contact(t("WhatsApp"), number && `+${number}`, number && chat(t("Hello sir,") + " "));
    contact(t("Phone"), D.phone, D.phone && `tel:${D.phone.replace(/[^\d+]/g, "")}`);
    contact(t("Facebook"), web(D.facebook) && t("Open our page"), web(D.facebook));
    contact(t("YouTube"), web(D.youtube) && t("Open our channel"), web(D.youtube));
    if (!$("#contacts").children.length) { const li = document.createElement("li"); li.textContent = t("Contact details will be added soon"); $("#contacts").append(li); }

    // Try one now. The classes are English medium, so the question and its answer stay in English.
    for (const button of all("[data-answer]")) {
      button.addEventListener("click", () => {
        for (const other of all("[data-answer]")) other.setAttribute("aria-pressed", other === button);
        $("#lines").classList.add("on");
        $("#reply").lang = "en";
        $("#reply").textContent = button.dataset.answer === "720"
          ? "Yes! The hexagon splits into 4 triangles, and 4 × 180° = 720°."
          : "Not yet. Count the triangles inside the hexagon, then multiply by 180°.";
      });
    }
  }
}
