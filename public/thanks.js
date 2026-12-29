// Shows what really happened to a payment, as the server knows it.
{
  const $ = (q) => document.querySelector(q);
  const q = new URLSearchParams(location.search);
  const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const show = (title, text, next) => {
    $("#title").textContent = title;
    $("#text").textContent = text;
    $("#next").hidden = false;
    if (next) { $("#next").textContent = next[0]; $("#next").href = next[1]; }
  };
  const facts = (o) => {
    $("#facts").textContent = "";
    for (const [label, value] of [["Student", o.name], ...(o.kind === "enrol" ? [["For", "Enrolment"]] : [["Class", `Grade ${o.grade} maths`], ["Month", monthName(o.month)]]), ["Fee", `LKR ${(o.cents / 100).toLocaleString("en-LK")}`], ["Reference", o.id]]) {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      $("#facts").append(dt, dd);
    }
  };
  const again = (o) => ["Try again", `pay.html${o.student ? `?student=${o.student}` : ""}#${o.kind === "enrol" ? "enrol" : `grade-${o.grade}`}`];

  const check = async (tries) => {
    let o;
    try {
      const res = await fetch(`api/order?order=${encodeURIComponent(q.get("order") || "")}&key=${encodeURIComponent(q.get("key") || "")}`);
      o = await res.json();
      if (!res.ok) return show("We could not find that payment", "If you paid, send us a message on WhatsApp and we will check it.");
    } catch {
      return show("We could not check your payment", "Check your internet, then open this page again. Do not pay twice.");
    }
    facts(o);
    if (o.status === "paid") return show(o.test ? "Test payment worked" : "Fee paid. Thank you!", o.test ? "No real money was taken." : "Take a screenshot of this page for your records.");
    if (o.status === "review") return show("We have your slip", "Sir will check it and then mark the fee as paid. Take a screenshot of this page for your records.");
    if (o.status === "rejected") return show("There is a problem with this slip", "Please send us a message on WhatsApp.");
    if (o.status === "failed") return show("The payment did not go through", "The fee is not paid. You can try again or use bank transfer.", again(o));
    if (q.get("status") === "canceled" || q.get("status") === "expired") return show("You have not paid yet", "The card page was closed before the payment finished.", again(o));
    if (tries > 0) return setTimeout(check, 2500, tries - 1);
    show("Still waiting for the bank", "Open this page again in a few minutes. Do not pay twice.");
  };
  check(8);
}
