// One homework for one student: what to do, sending photos or a PDF, and sir's mark and comment.
{
  const $ = (q) => document.querySelector(q);
  const { el, when, maths } = QuizTools;
  const query = new URLSearchParams(location.search), id = Number(query.get("id")) || 0, student = Number(query.get("student")) || null;
  let dirty = false;
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

  const draw = ({ student: who, homework: h }) => {
    const about = `id=${h.id}&student=${who.id}`, parts = [];
    document.title = `${h.title} | Enjoy with Mathematics`;
    $("#title").textContent = h.title;
    $("#who").textContent = t("Grade {n} homework for {name}", { n: h.grade, name: who.name });

    const task = el("section", "panel");
    task.append(el("h2", "", t("Due {when}", { when: when(h.due) })), el("p", "soft", (h.total === 1 ? t("1 mark") : t("{n} marks", { n: h.total })) + (h.lateAllowed ? `. ${t("Late work is allowed, and is marked Late")}` : "")));
    if (h.text) { const p = el("p", "text"); p.append(maths(h.text)); task.append(p); }
    if (h.file === "picture") {
      const a = el("a", "whole"), img = el("img");
      a.href = img.src = `api/homework/file?${about}`;
      a.target = "_blank";
      img.alt = t("Picture from sir. Opens large.");
      a.append(img);
      task.append(a);
    } else if (h.file) { const a = el("a", "open", t("Open sir's PDF")); a.href = `api/homework/file?${about}`; task.append(a); }
    parts.push(task);

    if (h.state !== "none") {
      const sent = el("section", "panel"), list = el("ul", "thumbs");
      sent.append(el("h2", "", t("Your work")));
      if (h.late) sent.append(el("p", "tag late", t("Late")));
      sent.append(el("p", "soft", t("Sent {when}", { when: when(h.sent) }) + (h.state === "sent" ? `. ${t("Sir has not marked it yet.")}` : "")));
      if (h.state === "marked") {
        const mark = el("p", "mark");
        mark.append(el("b", "", String(h.mark)), ` ${t("out of {n}", { n: h.total })}`);
        sent.append(mark);
        if (h.comment) { const p = el("p", "why text"); p.append(el("b", "", t("Sir says:") + " "), maths(h.comment)); sent.append(p); }
      }
      list.append(...h.files.map((type, n) => {
        const li = el("li"), a = el("a"), src = `api/homework/work?${about}&n=${n}`;
        a.href = src;
        if (type === "photo") { const img = el("img"); img.src = src; img.alt = t("Photo {n}. Opens large.", { n: n + 1 }); a.target = "_blank"; a.append(img); } else a.textContent = t("Open your PDF");
        li.append(a);
        return li;
      }));
      sent.append(list);
      parts.push(sent);
    }

    if (h.canSend) {
      const form = el("form", "panel"), again = h.state !== "none", send = el("button", "btn", again ? t("Replace my work") : t("Send homework")), said = el("p", "problem");
      const files = PhotoTools.chooser({ max: 6, pdf: true, changed: () => { dirty = !files.empty; said.textContent = ""; } });
      form.noValidate = true;
      said.setAttribute("role", "alert");
      form.append(el("h2", "", again ? t("Send it again") : h.over ? t("Send it late") : t("Send your work")),
        el("p", "soft", `${t("Up to 6 photos, or one PDF up to 10 MB.")} ${h.over ? t("Check it first, because late work cannot be changed after you send it.") : !again ? t("You can change it until the due time.") : h.state === "marked" ? t("This replaces everything you sent before, and sir marks it again. You can do it until the due time.") : t("This replaces everything you sent before. You can do it until the due time.")}`), files.box, said, send);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (files.empty) { said.textContent = t("Add a photo of your work, or a PDF."); return; }
        send.disabled = true;
        send.textContent = t("Sending. Keep this page open");
        said.textContent = "";
        try {
          const res = await fetch("api/homework/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ homework: h.id, student: who.id, ...(await files.value()) }) }), answer = await res.json();
          if (!res.ok) throw new Error(answer.error);
          dirty = false;
          draw(answer);
          $("#say").textContent = t("Your homework is sent.");
          scrollTo({ top: 0 });
          return;
        } catch (err) { said.textContent = err instanceof TypeError || err instanceof SyntaxError ? t("The connection dropped. Check your internet and try again.") : err.message; }
        send.disabled = false;
        send.textContent = again ? t("Replace my work") : t("Send homework");
      });
      parts.push(form);
    } else if (h.state === "none") parts.push(el("p", "panel", h.over ? t("The due time has passed, and sir does not take late work for this one.") : t("Enrol in this class to send your work.")));
    $("#homework").replaceChildren(...parts);
  };

  // Without homework in the address: all homework of the student
  const all = async () => {
    const me = await Student.ready;
    if (!me) { $("#say").textContent = t("This page did not load. Check your internet and refresh."); return; }
    if (!me.student) return location.replace("account.html");
    $("#who").textContent = t("For {name}", { name: me.student.name });
    const list = Object.values(me.homework).flat(), { todo } = Student, line = (h) => {
      const due = when(h.due), words = h.state === "marked" ? t("Your mark: {n} out of {n2}", { n: h.mark, n2: h.total }) : h.state === "sent" ? t("Sent {when}", { when: when(h.sent) }) : !h.over ? t("Due {when}", { when: due }) : h.canSend ? t("Homework was due {when}. You can still send it late.", { when: due }) : t("Homework was not sent. The due time has passed.");
      const chip = h.state === "marked" ? [t("Marked"), "done"] : h.state === "sent" ? (h.late ? [t("Sent late"), "late"] : [t("Sent"), ""]) : h.over ? [t("Late"), "late"] : null;
      return Student.row(h.title, `${t("Grade {n}", { n: h.grade })}. ${words}`, chip, Student.go(todo.homework(h) ? t("Open homework") : t("See homework"), `homework.html?id=${h.id}&student=${me.student.id}`, todo.homework(h)));
    };
    Student.lists($("#homework"), [[t("To do"), list.filter(todo.homework).map(line)], [t("Sent and closed"), list.filter((h) => !todo.homework(h)).map(line)]], Student.empty(me, t("No homework yet"), t("When sir adds homework, it shows here with the last date to send it."), Student.toClasses(me)));
  };
  if (!query.has("id")) all();
  else (async () => {
    $(".crumbs").hidden = false;
    if (student) $(".crumbs a").href = `homework.html?student=${student}`;
    try {
      const res = await fetch(`api/homework?id=${id}${student ? `&student=${student}` : ""}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      draw(value);
    } catch { $("#say").textContent = t("This page did not load. Check your internet and refresh."); }
  })();
}
