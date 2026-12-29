// One homework for one student: what to do, sending photos or a PDF, and sir's mark and comment.
{
  const $ = (q) => document.querySelector(q);
  const { el, when, maths } = QuizTools;
  const query = new URLSearchParams(location.search), id = Number(query.get("id")) || 0, student = Number(query.get("student")) || null;
  let dirty = false;
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

  const draw = ({ student: who, homework: h }) => {
    const about = `id=${h.id}&student=${who.id}`, parts = [];
    document.title = h.title;
    $("#title").textContent = h.title;
    $("#who").textContent = `Grade ${h.grade} homework for ${who.name}`;

    const task = el("section", "panel");
    task.append(el("h2", "", `Due ${when(h.due)}`), el("p", "soft", `${h.total} ${h.total === 1 ? "mark" : "marks"}${h.lateAllowed ? ". Late work is allowed, and is marked Late" : ""}`));
    if (h.text) { const p = el("p", "text"); p.append(maths(h.text)); task.append(p); }
    if (h.file === "picture") {
      const a = el("a", "whole"), img = el("img");
      a.href = img.src = `api/homework/file?${about}`;
      a.target = "_blank";
      img.alt = "Picture from sir. Opens large.";
      a.append(img);
      task.append(a);
    } else if (h.file) { const a = el("a", "open", "Open sir's PDF"); a.href = `api/homework/file?${about}`; task.append(a); }
    parts.push(task);

    if (h.state !== "none") {
      const sent = el("section", "panel"), list = el("ul", "thumbs");
      sent.append(el("h2", "", "Your work"));
      if (h.late) sent.append(el("p", "tag late", "Late"));
      sent.append(el("p", "soft", `Sent ${when(h.sent)}${h.state === "sent" ? ". Sir has not marked it yet." : ""}`));
      if (h.state === "marked") {
        const mark = el("p", "mark");
        mark.append(el("b", "", String(h.mark)), ` out of ${h.total}`);
        sent.append(mark);
        if (h.comment) { const p = el("p", "why text"); p.append(el("b", "", "Sir says: "), maths(h.comment)); sent.append(p); }
      }
      list.append(...h.files.map((type, n) => {
        const li = el("li"), a = el("a"), src = `api/homework/work?${about}&n=${n}`;
        a.href = src;
        if (type === "photo") { const img = el("img"); img.src = src; img.alt = `Photo ${n + 1}. Opens large.`; a.target = "_blank"; a.append(img); } else a.textContent = "Open your PDF";
        li.append(a);
        return li;
      }));
      sent.append(list);
      parts.push(sent);
    }

    if (h.canSend) {
      const form = el("form", "panel"), again = h.state !== "none", send = el("button", "btn", again ? "Replace my work" : "Send homework"), said = el("p", "problem");
      const files = PhotoTools.chooser({ max: 6, pdf: true, changed: () => { dirty = !files.empty; said.textContent = ""; } });
      form.noValidate = true;
      said.setAttribute("role", "alert");
      form.append(el("h2", "", again ? "Send it again" : h.over ? "Send it late" : "Send your work"),
        el("p", "soft", `Up to 6 photos, or one PDF up to 10 MB. ${h.over ? "Check it first, because late work cannot be changed after you send it." : again ? `This replaces everything you sent before${h.state === "marked" ? ", and sir marks it again" : ""}. You can do it until the due time.` : "You can change it until the due time."}`), files.box, said, send);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (files.empty) { said.textContent = "Add a photo of your work, or a PDF."; return; }
        send.disabled = true;
        send.textContent = "Sending. Keep this page open";
        said.textContent = "";
        try {
          const res = await fetch("api/homework/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ homework: h.id, student: who.id, ...(await files.value()) }) }), answer = await res.json();
          if (!res.ok) throw new Error(answer.error);
          dirty = false;
          draw(answer);
          $("#say").textContent = "Your homework is sent.";
          scrollTo({ top: 0 });
          return;
        } catch (err) { said.textContent = err instanceof TypeError || err instanceof SyntaxError ? "The connection dropped. Check your internet and try again." : err.message; }
        send.disabled = false;
        send.textContent = again ? "Replace my work" : "Send homework";
      });
      parts.push(form);
    } else if (h.state === "none") parts.push(el("p", "panel", h.over ? "The due time has passed, and sir does not take late work for this one." : "Enrol in this class to send your work."));
    $("#homework").replaceChildren(...parts);
  };

  (async () => {
    try {
      const res = await fetch(`api/homework?id=${id}${student ? `&student=${student}` : ""}`), value = await res.json();
      if (res.status === 401) return location.replace("account.html");
      if (!res.ok) { $("#say").textContent = value.error; return; }
      draw(value);
    } catch { $("#say").textContent = "This page did not load. Check your internet and refresh."; }
  })();
}
