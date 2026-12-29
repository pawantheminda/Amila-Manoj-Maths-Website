// Sir's page: who paid, which bank slips need checking, and the students.
{
  const $ = (q) => document.querySelector(q);
  const names = { paid: "Paid", review: "Check the slip", rejected: "Slip refused", failed: "Card failed", started: "Card not finished" };
  const rupees = (c) => `LKR ${(c / 100).toLocaleString("en-LK")}`;
  const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const make = (tag, text, cls) => { const el = document.createElement(tag); el.textContent = text; if (cls) el.className = cls; return el; };
  const feeName = (o) => (o.kind === "enrol" ? "maths class enrolment fee" : `Grade ${o.grade} maths fee for ${monthName(o.month)}`);
  // When the login has ended, go back to the Login page.
  const api = async (path, options) => {
    const res = await fetch(path, options);
    if (res.status === 401) location.replace("/account.html");
    return res;
  };
  const post = (path, value) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  let data, students = [];

  const load = async (month = "") => {
    const res = await api(`/api/admin/orders?month=${month}`);
    if (!res.ok) { $("#sum").textContent = "Could not load the payments. Refresh the page."; return; }
    data = await res.json();
    $("#month").replaceChildren(...data.months.map((m) => new Option(monthName(m), m, false, m === data.month)));
    draw();
  };
  const decide = async (order, paid) => {
    const res = await api("/api/admin/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: order.id, paid }) });
    if (!res.ok) $("#sum").textContent = "That did not save. Try again.";
    else load(data.month);
  };
  const draw = () => {
    const grade = $("#grade").value, status = $("#status").value;
    const inGrade = data.orders.filter((o) => !grade || o.grade === Number(grade));
    const rows = inGrade.filter((o) => (status === "other" ? !["paid", "review"].includes(o.status) : status ? o.status === status : ["paid", "review"].includes(o.status)));
    const paid = inGrade.filter((o) => o.status === "paid" && o.mode === "live");
    const waiting = inGrade.filter((o) => o.status === "review").length;
    $("#sum").textContent = `${paid.length} paid, ${rupees(paid.reduce((n, o) => n + o.cents, 0))}. ${waiting} ${waiting === 1 ? "slip" : "slips"} to check.`;
    $("#list").replaceChildren(...rows.map((o) => {
      const li = document.createElement("li");
      const who = make("div", "", "who");
      const when = new Date(o.created).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" });
      who.append(make("b", o.name), make("span", `${o.kind === "enrol" ? "Enrolment fee" : `Grade ${o.grade}`}, ${rupees(o.cents)} by ${o.method === "card" ? "card" : "bank transfer"}, ${when}, ${o.id}`));
      const acts = make("div", "", "acts");
      if (o.slip) { const a = make("a", "See slip"); a.href = `/api/admin/slip?order=${o.id}`; a.target = "_blank"; acts.append(a); }
      const chat = make("a", "WhatsApp");
      chat.href = `https://wa.me/${o.phone}?text=${encodeURIComponent(o.status === "paid" ? `Hello ${o.name}, we received your ${feeName(o)}. Thank you!` : `Hello ${o.name}, about your ${feeName(o)}: `)}`;
      chat.target = "_blank";
      chat.rel = "noopener";
      acts.append(chat);
      if (o.status === "review") {
        const yes = make("button", "Mark as paid", "yes"), no = make("button", "Refuse");
        yes.onclick = () => decide(o, true);
        no.onclick = () => decide(o, false);
        acts.append(yes, no);
      }
      if (o.method === "bank" && o.status !== "review") {
        const undo = make("button", o.status === "paid" ? "Refuse instead" : "Mark as paid");
        undo.onclick = () => decide(o, o.status !== "paid");
        acts.append(undo);
      }
      li.append(who, make("span", names[o.status] + (o.mode === "test" ? " (test)" : ""), `state ${o.status}`), acts);
      return li;
    }));
    if (!rows.length) $("#list").append(make("li", "Nothing here yet."));
  };
  $("#month").addEventListener("change", (e) => load(e.target.value));
  $("#grade").addEventListener("change", draw);
  $("#status").addEventListener("change", draw);
  // Students
  const loadStudents = async () => {
    const res = await api("/api/admin/students");
    if (!res.ok) { $("#count").textContent = "Could not load the students. Refresh the page."; return; }
    students = (await res.json()).students;
    drawStudents();
  };
  const drawStudents = () => {
    const find = $("#find").value.trim().toLowerCase(), grade = $("#in-grade").value;
    const digits = find.replace(/\D/g, "").replace(/^0/, "");
    const rows = students.filter((s) => (!grade || (grade === "none" ? !s.grades.length : s.grades.includes(Number(grade))))
      && (!find || `${s.name} ${s.town}`.toLowerCase().includes(find) || (digits && s.phone.includes(digits))));
    $("#count").textContent = `${rows.length} ${rows.length === 1 ? "student" : "students"}`;
    $("#students").replaceChildren(...rows.map((s) => {
      const li = document.createElement("li"), who = make("div", "", "who"), acts = make("div", "", "acts");
      who.append(make("b", s.name), make("span", `Age ${s.age}, ${s.town}, 0${s.phone.slice(2)}`));
      const chat = make("a", "WhatsApp");
      chat.href = `https://wa.me/${s.phone}`;
      chat.target = "_blank";
      chat.rel = "noopener";
      const reset = make("button", "New password"), remove = make("button", "Delete");
      reset.onclick = async () => {
        if (!reset.dataset.sure) { reset.dataset.sure = "1"; reset.textContent = "Yes, make a new one"; return; }
        const res = await post("/api/admin/password", { id: s.id });
        if (!res.ok) { reset.textContent = "Did not work"; return; }
        const { password } = await res.json();
        reset.replaceWith(make("b", `New password: ${password}`));
        chat.textContent = "Send it on WhatsApp";
        chat.href = `https://wa.me/${s.phone}?text=${encodeURIComponent(`Hello ${s.name}, your new password for the maths website is ${password}`)}`;
      };
      remove.onclick = async () => {
        if (!remove.dataset.sure) { remove.dataset.sure = "1"; remove.textContent = "Yes, delete for good"; return; }
        const res = await post("/api/admin/remove", { id: s.id });
        if (res.ok) loadStudents(); else remove.textContent = "Did not work";
      };
      acts.append(chat, reset, remove);
      li.append(who, make("span", s.grades.length ? `Grade ${s.grades.join(", ")}` : "Not enrolled", "state"), acts);
      return li;
    }));
    if (!rows.length) $("#students").append(make("li", "No students here yet."));
  };
  $("#find").addEventListener("input", drawStudents);
  $("#in-grade").addEventListener("change", drawStudents);

  // Zoom links
  const loadLinks = async () => {
    const res = await api("/api/admin/links");
    if (!res.ok) return;
    $("#links").replaceChildren(...(await res.json()).links.map(({ grade, url }) => {
      const li = document.createElement("li"), label = make("label", `Grade ${grade}`), input = document.createElement("input"), acts = make("div", "", "acts"), save = make("button", "Save");
      input.type = "url";
      input.value = url;
      input.placeholder = "https://zoom.us/j/...";
      const said = make("span");
      said.setAttribute("role", "status");
      save.onclick = async () => {
        const r = await post("/api/admin/link", { grade, url: input.value });
        said.textContent = r.ok ? (input.value.trim() ? "Saved" : "Link removed") : (await r.json()).error;
      };
      input.oninput = () => (said.textContent = "");
      label.append(input);
      acts.append(save, said);
      li.append(label, acts);
      return li;
    }));
  };
  $("#log-out").onclick = async () => {
    const res = await post("/api/logout", {}).catch(() => null);
    if (res?.ok) location.replace("/account.html");
    else $("#log-out-problem").textContent = "Could not log out. Try again.";
  };
  load();
  loadStudents();
  loadLinks();
}
