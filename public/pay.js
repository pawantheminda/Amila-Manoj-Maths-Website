// The payment form. The server decides the price; this page only shows it.
{
  const $ = (q) => document.querySelector(q);
  const D = DETAILS;
  const form = $("#pay");
  const rupees = (cents) => t("LKR {amount}", { amount: Language.amount(cents) });
  const monthName = (m) => dateText(`${m}-01`, { month: "long", year: "numeric" });
  const offText = t("Online payment is not switched on yet. Please contact us on WhatsApp.");
  let options = null, me = null;
  const enrolling = location.hash === "#enrol";

  const add = (select, value, text) => select.append(new Option(text, value));
  const method = () => form.elements.method.value;
  const price = () => enrolling ? options?.enrolCents : options?.grades.find((g) => g.grade === Number($("#grade").value))?.cents;

  const draw = () => {
    const amount = price() ? rupees(price()) : "";
    const bank = method() === "bank";
    $("#bank").hidden = !bank;
    $("#test").hidden = bank || !(options?.test && options.card); // a bank transfer is always real
    $("#bank-total").textContent = amount || t("the fee");
    $("#go").textContent = bank ? t("Send the slip") : amount ? t("Pay {amount}", { amount }) : t("Pay");
    $("#hint").textContent = bank ? t("Sir checks each slip before the fee is marked as paid.") : t("You will type your card details on the secure payments.lk page, not here.");
  };

  const fill = () => {
    const b = D.bank || {};
    for (const [label, text] of [[t("Bank"), b.bankName], [t("Branch"), b.branch], [t("Name"), b.accountName], [t("Account number"), b.accountNumber]]) {
      if (!text) continue;
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = text;
      $("#account").append(dt, dd);
    }
    // Without the server the form can still be looked at.
    const grades = options && me ? options.grades.map((g) => g.grade).filter((g) => me.grades.includes(g)) : [6, 7, 8, 9, 10, 11];
    for (const g of grades) add($("#grade"), g, t("Grade {n}", { n: g }));
    const today = new Date();
    const months = options?.months || [0, 1].map((n) => new Date(Date.UTC(today.getFullYear(), today.getMonth() + n, 1)).toISOString().slice(0, 7));
    for (const m of months) add($("#month"), m, monthName(m));
    if (me) $("#who").textContent = t("For {name}", { name: me.student.name });
    if (enrolling) { $("h1").textContent = t("Pay the enrolment fee"); $("#which").hidden = true; }
    else if (options && !grades.length) complain(me.grades.length ? t("The fee for your class is not set yet. Please ask on WhatsApp.") : t("Enrol in a class first, on the My classes page."));
    const wanted = location.hash.match(/^#grade-(\d+)$/)?.[1];
    if (wanted && grades.includes(Number(wanted))) $("#grade").value = wanted;

    if (options) {
      if (!options.card && options.bank) { $("#by-card").hidden = true; form.elements.method.value = "bank"; }
      if (options.card && !options.bank) $("#by-bank").hidden = true;
    }
    draw();
  };

  const complain = (text, field) => {
    $("#problem").textContent = text;
    for (const el of form.querySelectorAll(".bad")) { el.classList.remove("bad"); el.removeAttribute("aria-invalid"); }
    if (field) { field.classList.add("bad"); field.setAttribute("aria-invalid", "true"); field.focus(); }
  };
  const read = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = reject;
    r.readAsDataURL(file);
  });

  form.addEventListener("change", draw);
  form.addEventListener("input", (e) => { if (e.target.classList.contains("bad")) complain(""); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const slip = $("#slip").files[0], bank = method() === "bank", pdf = slip && (slip.type === "application/pdf" || /\.pdf$/i.test(slip.name));
    if (bank && !slip) return complain(t("Add a photo of the bank slip."), $("#slip"));
    if (bank && pdf && slip.size > 5 * 1024 * 1024) return complain(t("That file is too big. Use one under 5 MB."), $("#slip"));
    complain("");
    if (!options || !options[method()] || !price()) return complain(offText);

    const button = $("#go");
    button.disabled = true;
    button.textContent = bank ? t("Sending the slip") : t("Opening the card page");
    try {
      const data = enrolling ? { kind: "enrol" } : { grade: Number($("#grade").value), month: $("#month").value };
      data.student = me?.student.id;
      data.shown = price(); // so a price that changed meanwhile is noticed
      // Photos of new phones are over the limit, so they are made smaller here. This also takes the place out of them.
      if (bank) data.slip = await read(pdf ? slip : await PhotoTools.shrink(slip));
      const res = await fetch(`api/pay/${method()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.error);
      location.href = answer.url;
    } catch (err) {
      complain(err instanceof TypeError || err instanceof SyntaxError ? t("The connection dropped. Check your internet and try again.") : err.message);
      button.disabled = false;
      draw();
    }
  });
  // Coming back with the browser's Back button
  addEventListener("pageshow", (e) => { if (e.persisted) { $("#go").disabled = false; draw(); } });

  const get = (path) => fetch(path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([get("api/options"), get(`api/me?student=${encodeURIComponent(new URLSearchParams(location.search).get("student") || "")}`)]).then(([o, m]) => {
    if (m && !m.student) return location.replace("account.html");
    options = o;
    me = m;
    fill();
  });
}
