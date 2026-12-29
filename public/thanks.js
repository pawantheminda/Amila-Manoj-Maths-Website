// Shows what really happened to a payment, as the server knows it.
{
  const $ = (q) => document.querySelector(q);
  const q = new URLSearchParams(location.search);
  const monthName = (m) => dateText(`${m}-01`, { month: "long", year: "numeric" });
  const show = (title, text, next) => {
    $("#title").textContent = title;
    $("#text").textContent = text;
    $("#next").hidden = false;
    if (next) { $("#next").textContent = next[0]; $("#next").href = next[1]; }
  };
  const facts = (o) => {
    $("#facts").textContent = "";
    for (const [label, value] of [[t("Student"), o.name], ...(o.kind === "enrol" ? [[t("For"), t("Enrolment")]] : [[t("Class"), t("Grade {n} maths", { n: o.grade })], [t("Month"), monthName(o.month)]]), [t("Fee"), t("LKR {amount}", { amount: (o.cents / 100).toLocaleString("en-LK") })], [t("Reference"), o.id]]) {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      $("#facts").append(dt, dd);
    }
  };
  const again = (o) => [t("Try again"), `pay.html${o.student ? `?student=${o.student}` : ""}#${o.kind === "enrol" ? "enrol" : `grade-${o.grade}`}`];

  const check = async (tries) => {
    let o;
    try {
      const res = await fetch(`api/order?order=${encodeURIComponent(q.get("order") || "")}&key=${encodeURIComponent(q.get("key") || "")}`);
      o = await res.json();
      if (!res.ok) return show(t("We could not find that payment"), t("If you paid, send us a message on WhatsApp and we will check it."));
    } catch {
      return show(t("We could not check your payment"), t("Check your internet, then open this page again. Do not pay twice."));
    }
    facts(o);
    if (o.status === "paid") return show(o.test ? t("Test payment worked") : t("Fee paid. Thank you!"), o.test ? t("No real money was taken.") : t("Take a screenshot of this page for your records."));
    if (o.status === "review") return show(t("We have your slip"), t("Sir will check it and then mark the fee as paid. Take a screenshot of this page for your records."));
    if (o.status === "rejected") return show(t("There is a problem with this slip"), t("Please send us a message on WhatsApp."));
    if (o.status === "failed") return show(t("The payment did not go through"), t("The fee is not paid. You can try again or use bank transfer."), again(o));
    if (q.get("status") === "canceled" || q.get("status") === "expired") return show(t("You have not paid yet"), t("The card page was closed before the payment finished."), again(o));
    if (tries > 0) return setTimeout(check, 2500, tries - 1);
    show(t("Still waiting for the bank"), t("Open this page again in a few minutes. Do not pay twice."));
  };
  check(8);
}
