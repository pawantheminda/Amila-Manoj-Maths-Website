// Log in (students and the teacher) and create a student account.
{
  const $ = (q) => document.querySelector(q);
  const forms = { "#login": $("#login"), "#create": $("#create") };
  // Where to go afterwards: a grade picked on the home page is remembered for this visit.
  const after = () => {
    let grade = "";
    try { grade = sessionStorage.getItem("grade") || ""; } catch { /* storage is off */ }
    return `classes.html${/^\d+$/.test(grade) ? `#grade-${grade}` : ""}`;
  };
  const showForm = () => {
    const open = location.hash === "#create" ? "#create" : "#login";
    for (const id in forms) forms[id].hidden = id !== open;
    document.title = `${open === "#create" ? t("Create an account") : t("Log in")} | Enjoy with Mathematics`;
    scrollTo(0, 0);
  };
  addEventListener("hashchange", showForm);
  showForm();

  const phoneOk = (v) => /^(0094|94|0)?0?\d{9}$/.test(v.replace(/\D/g, ""));
  const checks = {
    name: [(v) => v.trim().length >= 2, t("Write the student's name.")],
    town: [(v) => v.trim().length >= 2, t("Write your town.")],
    age: [(v) => /^\d+$/.test(v.trim()) && v >= 8 && v <= 25, t("Write the student's age, from 8 to 25.")],
    user: [(v) => v.trim(), t("Write your WhatsApp number or user name.")],
    phone: [phoneOk, t("Write a Sri Lankan phone number, for example 077 123 4567.")],
    password: [(v, id) => (id === "#create" ? v.length >= 6 : v.length > 0), t("Use a password with 6 letters or numbers, or more.")]
  };
  for (const [id, form] of Object.entries(forms)) {
    const complain = (text, field) => {
      form.querySelector(".problem").textContent = text;
      for (const el of form.querySelectorAll(".bad")) { el.classList.remove("bad"); el.removeAttribute("aria-invalid"); }
      if (field) { field.classList.add("bad"); field.setAttribute("aria-invalid", "true"); field.focus(); }
    };
    form.addEventListener("input", (e) => { if (e.target.classList.contains("bad")) complain(""); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      for (const field of form.querySelectorAll("input")) {
        const [good, text] = checks[field.name];
        if (!good(field.value, id)) return complain(id === "#login" && field.name === "password" ? t("Write your password.") : text, field);
      }
      complain("");
      const button = form.querySelector(".btn");
      button.disabled = true;
      try {
        const res = await fetch(id === "#create" ? "api/signup" : "api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        const answer = await res.json();
        if (!res.ok) throw new Error(answer.error);
        location.href = answer.teacher ? "/admin" : after();
      } catch (err) {
        complain(err instanceof SyntaxError ? t("Accounts are not switched on yet. Please contact us on WhatsApp.") : err instanceof TypeError ? t("The connection dropped. Check your internet and try again.") : err.message);
        button.disabled = false;
      }
    });
  }
}
