// Opened by scanning a student's QR card. The server marks the student only for sir, or an assistant who may mark attendance.
{
  const $ = (q) => document.querySelector(q);
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const fees = { paid: [t("Paid"), "good"], review: [t("Slip is being checked"), "warn"], none: [t("Not paid"), "bad"] };
  const show = (cls, title, ...parts) => {
    const box = $("#result");
    box.className = `sheet result ${cls}`;
    box.replaceChildren(make("h1", title), ...parts);
    document.title = title;
  };
  const link = (text, href) => { const p = make("p"), a = make("a", text, "btn"); a.href = href; p.append(a); return p; };
  const day = (date) => dateText(date, { weekday: "long", day: "numeric", month: "long" });
  const month = (m) => dateText(`${m}-01`, { month: "long" });
  // The photo helps to see that the card is with the right student
  const photo = (a) => {
    if (!a.photo) return [];
    const img = make("img", "", "portrait");
    img.alt = t("Photo of {name}", { name: a.name });
    img.onerror = () => img.remove();
    img.src = `/api/admin/student-photo?student=${a.id}&v=${a.photo}`;
    return [img];
  };
  let turn = 0;
  const check = async () => {
    const mine = ++turn, code = location.hash.slice(1);
    show("", t("Checking the card"));
    if (!code) return show("bad", t("No card"), make("p", t("Scan a student's QR card with the phone's camera.")));
    try {
      const res = await fetch("/api/admin/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }), a = await res.json();
      if (mine !== turn) return;
      if (res.status === 401) return show("", t("This is a student's class card"), make("p", t("Only sir or an assistant can use it. Log in on this phone, pick the class under Attendance, then scan the card again.")), link(t("Log in"), "/account.html"));
      if (res.status === 409) return show("bad", t("No class picked"), make("p", t(a.error)), link(t("Pick the class"), "/admin#/attendance"));
      if (!res.ok) return show("bad", t("Not marked"), make("p", t(a.error)));
      const about = make("p", `${t("Grade {n}", { n: a.grade })}, ${day(a.date)}`, "class"), name = make("p", a.name, "name");
      if (!a.enrolled) return show("bad", t("Not marked"), ...photo(a), name, about, make("p", `${t("This student is not enrolled in Grade {n}.", { n: a.grade })} ${a.grades.length ? t("They are in Grade {n}.", { n: a.grades.join(", ") }) : t("They are not in any class.")}`), link(t("Change the class"), "/admin#/attendance"));
      const fee = fees[a.fee];
      show("good", a.already ? t("Already marked present") : t("Present"), ...photo(a), name, about, make("p", fee ? t("{month} fee: {state}", { month: month(a.month), state: fee[0] }) : t("This grade has no fee yet"), `fee ${fee?.[1] || ""}`), make("p", t("{n} present so far. Scan the next card.", { n: a.count }), "hint"));
    } catch { if (mine === turn) show("bad", t("Not marked"), make("p", t("The connection dropped. Check the internet and scan again."))); }
  };
  addEventListener("hashchange", check);
  check();
}
