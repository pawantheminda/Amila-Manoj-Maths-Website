// Sir's Homework and Questions pages. The server checks everything again.
{
  const { $, make, button, api, get, post, tell, row, chip, go, sure, fillList, failed, input, picker, group, gradeOptions, count, phoneText, saver, touch, loadWaiting, openers, view, setBack, open, offline } = window.adminTools;
  const { face, more } = Shell;
  const { when, maths } = QuizTools;
  let works = [], now = 0;
  const loadWorks = async () => {
    const value = await get("/api/admin/homework");
    if (!value) { failed($("#works"), "the homework"); return false; }
    ({ homework: works, now } = value);
    drawWorks();
    return true;
  };
  const drawWorks = () => {
    const grade = Number($("#work-grade").value), rows = works.filter((h) => !grade || h.grade === grade);
    fillList($("#works"), rows.map((h) => {
      const over = now >= h.due;
      const li = row(h.title, `Grade ${h.grade}, ${over ? "was due" : "due"} ${when(h.due)}${h.late ? ". Late work allowed" : ""}`);
      li.firstChild.append(make("span", `${h.sent} sent, ${h.missing} not sent`));
      const acts = make("div", "", "acts");
      acts.append(go("See work", `#/homework/${h.id}`), go("Edit", `#/homework/edit/${h.id}`), more(`More for ${h.title}`, [sure("Delete", `Delete "${h.title}"?`, "Yes, delete it", "/api/admin/homework-remove", { id: h.id }, () => { loadWorks(); loadWaiting(); }, { more: h.sent ? "The work students sent and their marks are deleted too." : "" })]));
      li.append(chip(h.waiting ? `${h.waiting} to mark` : h.sent ? "All marked" : over ? "Closed" : "Open", h.waiting ? "late" : h.sent ? "done" : ""), acts);
      li.prepend(face(h.grade));
      return li;
    }), "No homework yet. Press New homework.");
  };
  $("#work-grade").addEventListener("change", drawWorks);

  // Editor
  const form = $("#work-form"), about = make("label", "Instructions", "wide"), text = document.createElement("textarea"), late = input("late", "Allow late work. It is marked Late.", { type: "checkbox" });
  Object.assign(text, { name: "text", maxLength: 2000, placeholder: "Do questions 1 to 10 on page 42. Show your working." });
  about.append(text);
  late.className = "check";
  let current = null, dropFile = false;
  const file = PhotoTools.chooser({ pdf: true, photoText: "Add a picture", changed: () => touch() }), had = make("p", "", "acts wide");
  const holder = make("div", "", "wide");
  holder.append(make("p", "PDF up to 10 MB, or a picture. You can leave it out."), had, file.box);
  form.append(group("About the homework", input("title", "Title", { maxLength: 100, placeholder: "Fractions, page 42" }), picker("grade", "Grade", gradeOptions), input("due", "Due (Sri Lanka time)", { type: "datetime-local" }), input("total", "Total marks", { inputMode: "decimal", maxLength: 7, placeholder: "20" }), about, holder, late));
  const showHad = () => {
    const kept = current?.file && !dropFile && current;
    had.hidden = !kept;
    if (!kept) return;
    const open = make("a", kept.file === "pdf" ? "Open the PDF that is there now" : "Open the picture that is there now");
    open.href = `/api/admin/homework-file?id=${kept.id}`;
    open.target = "_blank";
    had.replaceChildren(open, button("Take it away", () => { dropFile = true; touch(); showHad(); }));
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
    touch(false);
  };
  saver(form, "/api/admin/homework", async () => {
    const f = form.elements, total = f.total.value.trim();
    return { id: current?.id, title: f.title.value, grade: Number(f.grade.value), due: f.due.value, total: total === "" ? null : Number(total), text: f.text.value, late: f.late.checked, dropFile, ...(await file.value()) };
  }, () => { tell("Saved"); open("#/homework"); }, "Save homework");

  // Who sent it and who did not
  let work = null, rows = [], at = null;
  const fetchStudents = async (id) => {
    const res = await api(`/api/admin/handins?id=${id}`).catch(() => null);
    if (!res?.ok) { tell(res ? (await res.json()).error : offline, true); return false; }
    ({ homework: work, rows } = await res.json());
    return true;
  };
  const waiting = () => rows.filter((s) => s.sent && s.mark === null);
  const drawHandins = () => {
    const sent = rows.filter((s) => s.sent), left = waiting().length;
    $("#work-title").textContent = work.title;
    $("#work-facts").textContent = `Grade ${work.grade}, due ${when(work.due)}. ${sent.length} sent, ${rows.length - sent.length} not sent, ${left} to mark.`;
    $("#work-start").hidden = !left;
    if (left) $("#work-start").href = markAt(waiting()[0]);
    fillList($("#handins"), [...sent, ...rows.filter((s) => !s.sent)].map((s) => {
      const li = row(s.name, s.sent ? `Sent ${when(s.sent)}` : phoneText(s.phone));
      if (s.late) li.append(chip("Late", "late"));
      li.append(chip(!s.sent ? "Not sent" : s.mark === null ? "To mark" : `${s.mark} out of ${work.total}`, !s.sent ? "bad" : s.mark === null ? "late" : "done"));
      if (s.sent) { const acts = make("div", "", "acts"); acts.append(go(s.mark === null ? "Mark" : "See or change", markAt(s))); li.append(acts); }
      return li;
    }), "No students are enrolled in this grade yet.", { hint: "Search by name" });
  };
  const markAt = (s) => `#/homework/${work.id}/mark/${s.id}`;
  openers.homework = async ([what, part, student], still) => {
    if (!what) { view("homework", "list"); return loadWorks(); }
    if (what === "new" || what === "edit") {
      view("homework", "edit");
      if (what === "new") return edit(null);
      const ready = await loadWorks(), h = works.find((x) => x.id === Number(part));
      if (!still()) return;
      if (h) edit(h); else if (ready) open("#/homework"); else tell(offline, true);
      return;
    }
    // One homework: the list of students, or one student to mark. Going from one student to the next does not load the list again.
    const id = Number(what) || 0, marking = part === "mark";
    if (!marking || work?.id !== id) { if (!(await fetchStudents(id))) return still() && open("#/homework"); }
    if (!still()) return;
    const s = marking && rows.find((x) => x.id === Number(student) && x.sent);
    if (marking && !s) return open(`#/homework/${id}`);
    view("homework", s ? "mark" : "students");
    if (!s) return drawHandins();
    setBack(`#/homework/${id}`, work.title);
    openStudent(s);
  };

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
    $("#student-before").onclick = () => open(markAt(sent[place - 1]));
    $("#student-after").onclick = () => open(markAt(sent[place + 1]));
    $("#mark-next").textContent = waiting().some((x) => x !== s) ? "Save and next" : "Save and finish";
    $("#mark-form").parentNode.querySelector(".tools").hidden = stage.hidden = pdf;
    $("#mark-pdf").hidden = !pdf;
    told("");
    if (pdf) {
      const a = make("a", `Open the PDF from ${s.name}`, "get");
      a.href = `/api/admin/handin-file?homework=${work.id}&student=${s.id}&n=0`;
      $("#mark-pdf").replaceChildren(a);
      img.removeAttribute("src");
    } else showPhoto(0);
  };
  marking.addEventListener("input", () => told(""));
  const saveMark = async () => {
    const { mark, comment } = marking.elements, value = mark.value.trim(), buttons = [$("#mark-next"), $("#mark-save")];
    for (const b of buttons) b.disabled = true;
    told("Saving");
    let ok = false;
    const s = at, words = comment.value, here = location.hash;
    try {
      const res = await post("/api/admin/handin-mark", { homework: work.id, student: at.id, version: at.version, mark: value === "" ? null : Number(value), comment: words });
      ok = res.ok;
      told(ok ? "Saved" : (await res.json()).error);
    } catch { told(offline); }
    for (const b of buttons) b.disabled = false;
    if (!ok) return false;
    s.mark = Number(value);
    s.comment = words;
    if (here === location.hash) touch(false);
    loadWaiting();
    return true;
  };
  $("#mark-save").onclick = saveMark;
  marking.addEventListener("submit", async (e) => {
    e.preventDefault();
    const here = location.hash;
    if (!(await saveMark()) || here !== location.hash) return;
    const sent = rows.filter((x) => x.sent), place = sent.indexOf(at);
    const next = [...sent.slice(place + 1), ...sent.slice(0, place)].find((x) => x.mark === null);
    tell("Saved");
    open(next ? markAt(next) : `#/homework/${work.id}`);
  });

  // Questions
  let asks = [];
  const loadAsks = async () => {
    const value = await get("/api/admin/questions");
    if (!value) { failed($("#asks"), "the questions"); return false; }
    asks = value.questions;
    drawAsks();
    return true;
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
    fillList($("#asks"), list.map((q) => {
      const li = row(q.name, `Grade ${q.grade}, ${when(q.created)}, ${phoneText(q.phone)}`), acts = make("div", "", "acts");
      acts.append(go(q.answered ? "Change the answer" : "Answer", `#/questions/${q.id}`), more(`More for the question of ${q.name}`, [sure("Delete", "Delete this question?", "Yes, delete it", "/api/admin/question-remove", { id: q.id }, () => { loadAsks(); loadWaiting(); }, { more: "The answer is deleted too." })]));
      li.append(chip(q.answered ? "Answered" : "New", q.answered ? "done" : "late"), talk(q), acts);
      li.prepend(face(q.grade));
      return li;
    }), show === "new" ? "No new questions. Well done!" : "Nothing here yet.");
  };
  const talk = (q, answer = true) => {
    const body = make("div", "", "talk");
    body.append(wordsOf(q.text), ...(q.photo ? [picture(q, "question")] : []));
    if (answer && q.answered) body.append(wordsOf(q.answer, "Your answer: "), ...(q.picture ? [picture(q, "answer")] : []));
    if (answer && q.shared !== null) body.append(make("p", `Shared with Grade ${q.grade}.`, "soft"));
    return body;
  };
  openers.questions = async ([what], still) => {
    const one = what && what !== "new";
    if (what === "new") { setBack("", ""); $("#tabs").hidden = false; $("#ask-grade").value = ""; $("#ask-show").value = "new"; }
    view("questions", one ? "answer" : "list");
    if (one) for (const id of ["#ask-one", "#ask-form"]) $(id).replaceChildren();
    if (!(await loadAsks())) return void (one && tell(offline, true));
    if (!one || !still()) return;
    const q = asks.find((x) => x.id === Number(what));
    if (!q) return open("#/questions");
    $("#ask-title").textContent = q.answered ? "Change the answer" : "Answer the question";
    $("#ask-one").replaceChildren(make("b", `${q.name}, Grade ${q.grade}`), ...talk(q, false).childNodes);
    $("#ask-form").replaceChildren(answerForm(q));
  };
  const answerForm = (q) => {
    const box = make("form", "", "edit"), area = (name, label, value, max) => { const l = make("label", label, "wide"), t = document.createElement("textarea"); Object.assign(t, { name, value, maxLength: max }); l.append(t); return l; };
    const photo = PhotoTools.chooser({ photoText: q.picture ? "Change the photo" : "Add a photo (optional)", changed: () => touch() }), extra = make("div", "", "wide"), share = input("share", `Share with all of Grade ${q.grade}`, { type: "checkbox" });
    const shared = area("shared", "The question, as the grade will see it", q.shared ?? q.text, 1000), note = make("p", "The student's name and photo are not shared. If a name is written in the question or in your answer, take it out here.", "wide soft");
    let dropPicture = false;
    box.noValidate = true;
    share.className = "check";
    share.firstElementChild.checked = q.shared !== null;
    const draw = () => { shared.hidden = note.hidden = !share.firstElementChild.checked; };
    share.firstElementChild.onchange = draw;
    draw();
    extra.append(photo.box);
    if (q.picture) { const gone = button("Take the photo away", () => { dropPicture = true; touch(); gone.replaceWith(make("p", "The photo goes when you save.", "soft")); }); extra.append(gone); }
    box.append(group("Answer", area("answer", "Your answer", q.answer ?? "", 2000), extra, share, shared, note));
    saver(box, "/api/admin/answer", async () => ({ id: q.id, answer: box.elements.answer.value, share: box.elements.share.checked, shared: box.elements.shared.value, dropPicture, ...(await photo.value()) }), () => { tell("Saved. The student can see it now."); loadWaiting(); open("#/questions"); }, "Save answer");
    return box;
  };
  for (const id of ["#ask-grade", "#ask-show"]) $(id).addEventListener("change", drawAsks);

}
