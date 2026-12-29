// Sir's Homework and Questions pages. The server checks everything again.
{
  const { $, make, api, post, row, sure, input, picker, group, gradeOptions, count, phoneText, saver, loadWaiting, can } = window.adminTools;
  const { when, maths } = QuizTools;
  const button = (text, click, cls) => { const b = make("button", text, cls); b.type = "button"; b.onclick = click; return b; };
  const offline = "That did not work. Check your internet and try again.";

  // Homework: one part at a time
  const showPart = (part, focus) => {
    for (const q of ["#work-lists", "#work-edit", "#work-students", "#work-mark"]) $(q).hidden = q !== part;
    scrollTo({ top: 0, behavior: "instant" });
    focus?.focus({ preventScroll: true });
  };
  let works = [], now = 0;
  const loadWorks = async () => {
    if (!can("homework")) return;
    const res = await api("/api/admin/homework").catch(() => null);
    if (!res?.ok) { $("#works").replaceChildren(make("li", "Could not load the homework. Refresh the page.")); return; }
    ({ homework: works, now } = await res.json());
    drawWorks();
  };
  const drawWorks = () => {
    const grade = Number($("#work-grade").value), rows = works.filter((h) => !grade || h.grade === grade);
    $("#works").replaceChildren(...rows.map((h) => {
      const over = now >= h.due;
      const li = row(h.title, `Grade ${h.grade}, ${over ? "was due" : "due"} ${when(h.due)}${h.late ? ". Late work allowed" : ""}`);
      li.firstChild.append(make("span", `${h.sent} sent, ${h.missing} not sent`));
      const acts = make("div", "", "acts");
      acts.append(button("See work", () => openStudents(h.id), h.waiting ? "yes" : ""), button("Edit", () => edit(h)), sure("Delete", h.sent ? "Yes, delete it, the work and the marks" : "Yes, delete it", "/api/admin/homework-remove", { id: h.id }, () => { loadWorks(); loadWaiting(); }));
      li.append(make("span", h.waiting ? `${h.waiting} to mark` : h.sent ? "All marked" : over ? "Closed" : "Open", `state ${h.waiting ? "review" : h.sent ? "paid" : ""}`), acts);
      return li;
    }));
    if (!rows.length) $("#works").append(make("li", "No homework yet. Press New homework."));
  };
  $("#work-grade").addEventListener("change", drawWorks);

  // Editor
  const form = $("#work-form"), about = make("label", "Instructions", "wide"), text = document.createElement("textarea"), late = input("late", "Allow late work. It is marked Late.", { type: "checkbox" });
  Object.assign(text, { name: "text", maxLength: 2000, placeholder: "Do questions 1 to 10 on page 42. Show your working." });
  about.append(text);
  late.className = "check";
  let current = null, dropFile = false, dirty = false;
  const file = PhotoTools.chooser({ pdf: true, photoText: "Add a picture", changed: () => { dirty = true; } }), had = make("p", "", "acts wide");
  const holder = make("div", "", "wide");
  holder.append(make("p", "PDF up to 10 MB, or a picture. You can leave it out."), had, file.box);
  form.append(group("About the homework", input("title", "Title", { maxLength: 100, placeholder: "Fractions, page 42" }), picker("grade", "Grade", gradeOptions), input("due", "Due (Sri Lanka time)", { type: "datetime-local" }), input("total", "Total marks", { inputMode: "decimal", maxLength: 7, placeholder: "20" }), about, holder, late));
  form.addEventListener("input", () => { dirty = true; });
  const showHad = () => {
    const kept = current?.file && !dropFile && current;
    had.hidden = !kept;
    if (!kept) return;
    const open = make("a", kept.file === "pdf" ? "Open the PDF that is there now" : "Open the picture that is there now");
    open.href = `/api/admin/homework-file?id=${kept.id}`;
    open.target = "_blank";
    had.replaceChildren(open, button("Take it away", () => { dropFile = dirty = true; showHad(); }));
  };
  const edit = (h) => {
    const f = form.elements;
    current = h;
    dropFile = false;
    f.title.value = h?.title ?? "";
    f.grade.value = h?.grade ?? ($("#work-grade").value || 6);
    f.grade.disabled = Boolean(h?.sent);
    f.due.value = h?.dueField ?? "";
    f.total.value = h?.total ?? "";
    f.text.value = h?.text ?? "";
    f.late.checked = h?.late ?? false;
    file.clear();
    showHad();
    form.querySelector("[role=status]:not(.problem)").textContent = "";
    $("#work-edit-title").textContent = h ? "Edit homework" : "New homework";
    dirty = false;
    showPart("#work-edit", $("#work-edit-title"));
  };
  saver(form, "/api/admin/homework", async () => {
    const f = form.elements, total = f.total.value.trim();
    return { id: current?.id, title: f.title.value, grade: Number(f.grade.value), due: f.due.value, total: total === "" ? null : Number(total), text: f.text.value, late: f.late.checked, dropFile, ...(await file.value()) };
  }, () => { dirty = false; loadWorks(); showPart("#work-lists", $("#work-lists h1")); }, "Save homework");
  $("#work-new").onclick = () => edit(null);
  for (const b of document.querySelectorAll(".work-back")) b.onclick = () => {
    if (dirty && !confirm("Close without saving?")) return;
    dirty = false;
    loadWorks();
    showPart("#work-lists", $("#work-lists h1"));
  };
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

  // Who sent it and who did not
  let work = null, rows = [], at = null;
  const fetchStudents = async (id) => {
    const res = await api(`/api/admin/handins?id=${id}`).catch(() => null);
    if (!res?.ok) { alert(res ? (await res.json()).error : offline); return false; }
    ({ homework: work, rows } = await res.json());
    return true;
  };
  const waiting = () => rows.filter((s) => s.sent && s.mark === null);
  const openStudents = async (id) => {
    if (!(await fetchStudents(id))) return;
    const sent = rows.filter((s) => s.sent), left = waiting().length;
    $("#work-title").textContent = work.title;
    $("#work-facts").textContent = `Grade ${work.grade}, due ${when(work.due)}. ${sent.length} sent, ${rows.length - sent.length} not sent, ${left} to mark.`;
    $("#work-start").parentNode.hidden = !left;
    $("#handins").replaceChildren(...[...sent, ...rows.filter((s) => !s.sent)].map((s) => {
      const li = row(s.name, s.sent ? `Sent ${when(s.sent)}` : phoneText(s.phone));
      if (s.late) li.append(make("span", "Late", "tag late"));
      li.append(make("span", !s.sent ? "Not sent" : s.mark === null ? "To mark" : `${s.mark} out of ${work.total}`, `state ${s.sent && s.mark !== null ? "paid" : "review"}`));
      if (s.sent) { const acts = make("div", "", "acts"); acts.append(button(s.mark === null ? "Mark" : "See or change", () => openStudent(s))); li.append(acts); }
      return li;
    }));
    if (!rows.length) $("#handins").append(make("li", "No students are enrolled in this grade yet."));
    showPart("#work-students", $("#work-title"));
  };
  $("#work-start").onclick = () => openStudent(waiting()[0]);

  // Photos: large, with zoom and rotate. Each photo keeps its own turn while the student is open.
  const stage = $("#stage"), paper = stage.firstElementChild, img = $("#photo");
  let n = 0, zoom = 1, turns = [];
  const fit = () => {
    if (!img.naturalWidth || !stage.offsetWidth) return;
    const turn = turns[n] || 0, side = turn % 180 !== 0, [w, h] = side ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
    // The middle of what is seen stays in the middle
    const x = (stage.scrollLeft + stage.clientWidth / 2) / Math.max(stage.scrollWidth, 1), y = (stage.scrollTop + stage.clientHeight / 2) / Math.max(stage.scrollHeight, 1);
    stage.classList.toggle("near", zoom > 1);
    const size = Math.min(stage.offsetWidth / w, stage.offsetHeight / h) * zoom;
    paper.style.width = `${Math.floor(w * size)}px`;
    paper.style.height = `${Math.floor(h * size)}px`;
    img.style.width = `${Math.floor((side ? h : w) * size)}px`;
    img.style.height = `${Math.floor((side ? w : h) * size)}px`;
    img.style.transform = `translate(-50%, -50%) rotate(${turn}deg)`;
    stage.scrollTo({ left: x * stage.scrollWidth - stage.clientWidth / 2, top: y * stage.scrollHeight - stage.clientHeight / 2, behavior: "instant" });
    $("#zoom-out").disabled = zoom <= 1;
    $("#zoom-in").disabled = zoom >= 6;
  };
  const near = (by) => { zoom = Math.min(6, Math.max(1, zoom * by)); fit(); };
  $("#zoom-in").onclick = () => near(1.5);
  $("#zoom-out").onclick = () => near(1 / 1.5);
  $("#turn").onclick = () => { turns[n] = ((turns[n] || 0) + 90) % 360; fit(); };
  img.addEventListener("load", fit);
  img.addEventListener("error", () => { if (img.getAttribute("src")) { $("#photo-count").hidden = false; $("#photo-count").textContent = "This photo did not load"; } });
  stage.addEventListener("dblclick", () => near(zoom > 1 ? 0 : 2.25));
  new ResizeObserver(fit).observe(stage);
  // Dragging with a mouse. A finger scrolls by itself.
  let grab = null;
  stage.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button === 0) { grab = { x: e.clientX + stage.scrollLeft, y: e.clientY + stage.scrollTop }; stage.setPointerCapture(e.pointerId); } });
  stage.addEventListener("pointermove", (e) => { if (grab) stage.scrollTo({ left: grab.x - e.clientX, top: grab.y - e.clientY, behavior: "instant" }); });
  for (const type of ["pointerup", "pointercancel"]) stage.addEventListener(type, () => { grab = null; });
  const showPhoto = (i) => {
    n = i;
    zoom = 1;
    img.src = `/api/admin/handin-file?homework=${work.id}&student=${at.id}&n=${i}&v=${at.version.slice(0, 8)}`;
    img.alt = `Photo ${i + 1} from ${at.name}`;
    $("#photo-count").textContent = `${i + 1} of ${at.files.length}`;
    for (const q of ["#photo-before", "#photo-count", "#photo-after"]) $(q).hidden = at.files.length < 2;
    $("#photo-before").disabled = i === 0;
    $("#photo-after").disabled = i === at.files.length - 1;
  };
  $("#photo-before").onclick = () => showPhoto(n - 1);
  $("#photo-after").onclick = () => showPhoto(n + 1);

  // One student: photos, mark and comment
  const marking = $("#mark-form"), told = (words) => { $("#mark-said").textContent = words; };
  const openStudent = (s) => {
    const sent = rows.filter((x) => x.sent), place = sent.indexOf(s), pdf = s.files[0] === "pdf";
    at = s;
    turns = [];
    $("#mark-name").textContent = s.name;
    $("#mark-facts").replaceChildren(`${place + 1} of ${sent.length}. Sent ${when(s.sent)} `, ...(s.late ? [make("span", "Late", "tag late")] : []));
    $("#mark-label").textContent = `Mark out of ${work.total}`;
    marking.elements.mark.value = s.mark ?? "";
    marking.elements.comment.value = s.comment ?? "";
    $("#student-before").disabled = place === 0;
    $("#student-after").disabled = place === sent.length - 1;
    $("#student-before").onclick = () => leave(() => openStudent(sent[place - 1]));
    $("#student-after").onclick = () => leave(() => openStudent(sent[place + 1]));
    $("#mark-next").textContent = waiting().some((x) => x !== s) ? "Save and next" : "Save and finish";
    $("#work-mark .tools").hidden = stage.hidden = pdf;
    $("#mark-pdf").hidden = !pdf;
    told("");
    dirty = false;
    showPart("#work-mark", $("#mark-name"));
    if (pdf) {
      const a = make("a", `Open the PDF from ${s.name}`, "get");
      a.href = `/api/admin/handin-file?homework=${work.id}&student=${s.id}&n=0`;
      $("#mark-pdf").replaceChildren(a);
      img.removeAttribute("src");
    } else showPhoto(0);
  };
  const leave = (go) => { if (dirty && !confirm("Go without saving this mark?")) return; dirty = false; go(); };
  marking.addEventListener("input", () => { dirty = true; told(""); });
  const saveMark = async () => {
    const { mark, comment } = marking.elements, value = mark.value.trim(), buttons = [$("#mark-next"), $("#mark-save")];
    for (const b of buttons) b.disabled = true;
    told("Saving");
    let ok = false;
    try {
      const res = await post("/api/admin/handin-mark", { homework: work.id, student: at.id, version: at.version, mark: value === "" ? null : Number(value), comment: comment.value });
      ok = res.ok;
      told(ok ? "Saved" : (await res.json()).error);
    } catch { told(offline); }
    for (const b of buttons) b.disabled = false;
    if (!ok) return false;
    at.mark = Number(value);
    at.comment = comment.value;
    dirty = false;
    loadWaiting();
    return true;
  };
  $("#mark-save").onclick = saveMark;
  marking.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!(await saveMark())) return;
    const sent = rows.filter((x) => x.sent), place = sent.indexOf(at);
    const next = [...sent.slice(place + 1), ...sent.slice(0, place)].find((x) => x.mark === null);
    if (next) openStudent(next); else openStudents(work.id);
  });
  $("#mark-back").onclick = () => leave(() => openStudents(work.id));

  // Questions
  let asks = [];
  const loadAsks = async () => {
    if (!can("questions")) return;
    const res = await api("/api/admin/questions").catch(() => null);
    if (!res?.ok) { $("#asks").replaceChildren(make("li", "Could not load the questions. Refresh the page.")); return; }
    asks = (await res.json()).questions;
    drawAsks();
  };
  const picture = (q, of) => {
    const a = make("a", "", "whole"), pic = document.createElement("img");
    a.href = pic.src = `/api/admin/question-photo?id=${q.id}&of=${of}`;
    a.target = "_blank";
    pic.alt = `${of === "answer" ? "Photo in the answer" : `Photo from ${q.name}`}. Opens large.`;
    a.append(pic);
    return a;
  };
  const wordsOf = (value, before) => { const p = make("p", "", "text"); if (before) p.append(make("b", before)); p.append(maths(value)); return p; };
  const drawAsks = () => {
    const grade = Number($("#ask-grade").value), show = $("#ask-show").value;
    const inGrade = asks.filter((q) => !grade || q.grade === grade), list = inGrade.filter((q) => !show || (show === "new") === !q.answered);
    $("#ask-sum").textContent = `${count(inGrade.filter((q) => !q.answered).length, "new question")}.`;
    $("#asks").replaceChildren(...list.map((q) => {
      const li = row(q.name, `Grade ${q.grade}, ${when(q.created)}, ${phoneText(q.phone)}`), body = make("div", "", "talk"), acts = make("div", "", "acts");
      li.append(make("span", q.answered ? "Answered" : "New", `state ${q.answered ? "paid" : "review"}`));
      body.append(wordsOf(q.text), ...(q.photo ? [picture(q, "question")] : []));
      if (q.answered) body.append(wordsOf(q.answer, "Your answer: "), ...(q.picture ? [picture(q, "answer")] : []));
      if (q.shared !== null) body.append(make("p", `Shared with Grade ${q.grade}.`, "soft"));
      const reply = button(q.answered ? "Change the answer" : "Answer", () => { reply.hidden = true; body.append(answerForm(q)); body.querySelector("textarea").focus(); }, q.answered ? "" : "yes");
      acts.append(reply, sure("Delete", "Yes, delete it", "/api/admin/question-remove", { id: q.id }, () => { loadAsks(); loadWaiting(); }));
      li.append(body, acts);
      return li;
    }));
    if (!list.length) $("#asks").append(make("li", show === "new" ? "No new questions." : "Nothing here yet."));
  };
  const answerForm = (q) => {
    const box = make("form", "", "edit"), area = (name, label, value, max) => { const l = make("label", label, "wide"), t = document.createElement("textarea"); Object.assign(t, { name, value, maxLength: max }); l.append(t); return l; };
    const photo = PhotoTools.chooser({ photoText: q.picture ? "Change the photo" : "Add a photo (optional)" }), extra = make("div", "", "wide"), share = input("share", `Share with all of Grade ${q.grade}`, { type: "checkbox" });
    const shared = area("shared", "The question, as the grade will see it", q.shared ?? q.text, 1000), note = make("p", "The student's name and photo are not shared. If a name is written in the question or in your answer, take it out here.", "wide soft");
    let dropPicture = false;
    box.noValidate = true;
    share.className = "check";
    share.firstElementChild.checked = q.shared !== null;
    const draw = () => { shared.hidden = note.hidden = !share.firstElementChild.checked; };
    share.firstElementChild.onchange = draw;
    draw();
    extra.append(photo.box);
    if (q.picture) { const gone = button("Take the photo away", () => { dropPicture = true; gone.replaceWith(make("p", "The photo goes when you save.", "soft")); }); extra.append(gone); }
    box.append(group("Answer", area("answer", "Your answer", q.answer ?? "", 2000), extra, share, shared, note));
    saver(box, "/api/admin/answer", async () => ({ id: q.id, answer: box.elements.answer.value, share: box.elements.share.checked, shared: box.elements.shared.value, dropPicture, ...(await photo.value()) }), () => { loadAsks(); loadWaiting(); }, "Save answer");
    return box;
  };
  for (const id of ["#ask-grade", "#ask-show"]) $(id).addEventListener("change", drawAsks);

  addEventListener("hashchange", () => {
    if (location.hash === "#/homework" && !$("#work-lists").hidden) loadWorks();
    // An answer that is being written stays as it is
    if (location.hash === "#/questions") { if ($("#asks form")) return; loadAsks(); }
  });
  loadWorks();
  loadAsks();
}
