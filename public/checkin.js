// Opened by scanning a student's QR card. The server marks the student only for sir, or an assistant who may mark attendance.
{
  const $ = (q) => document.querySelector(q);
  const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const fees = { paid: ["Paid", "good"], review: ["Slip is being checked", "warn"], none: ["Not paid", "bad"] };
  const show = (cls, title, ...parts) => {
    const box = $("#result");
    box.className = `sheet result ${cls}`;
    box.replaceChildren(make("h1", title), ...parts);
    document.title = title;
  };
  const link = (text, href) => { const p = make("p"), a = make("a", text, "btn"); a.href = href; p.append(a); return p; };
  const day = (date) => new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const month = (m) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  let turn = 0;
  const check = async () => {
    const mine = ++turn, code = location.hash.slice(1);
    show("", "Checking the card");
    if (!code) return show("bad", "No card", make("p", "Scan a student's QR card with the phone's camera."));
    try {
      const res = await fetch("/api/admin/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }), a = await res.json();
      if (mine !== turn) return;
      if (res.status === 401) return show("", "This is a student's class card", make("p", "Only sir or an assistant can use it. Log in on this phone, pick the class under Attendance, then scan the card again."), link("Log in", "/account.html"));
      if (res.status === 409) return show("bad", "No class picked", make("p", a.error), link("Pick the class", "/admin#/attendance"));
      if (!res.ok) return show("bad", "Not marked", make("p", a.error));
      const about = make("p", `Grade ${a.grade}, ${day(a.date)}`, "class"), name = make("p", a.name, "name");
      if (!a.enrolled) return show("bad", "Not marked", name, about, make("p", `This student is not enrolled in Grade ${a.grade}. ${a.grades.length ? `They are in Grade ${a.grades.join(", ")}.` : "They are not in any class."}`), link("Change the class", "/admin#/attendance"));
      const fee = fees[a.fee];
      show("good", a.already ? "Already marked present" : "Present", name, about, make("p", fee ? `${month(a.month)} fee: ${fee[0]}` : "This grade has no fee yet", `fee ${fee?.[1] || ""}`), make("p", `${a.count} present so far. Scan the next card.`, "hint"));
    } catch { if (mine === turn) show("bad", "Not marked", make("p", "The connection dropped. Check the internet and scan again.")); }
  };
  addEventListener("hashchange", check);
  check();
}
