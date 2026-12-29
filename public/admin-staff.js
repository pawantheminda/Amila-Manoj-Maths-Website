// Assistants, and who recorded what. In Settings, for sir only. The server checks every address again.
{
  const { $, make, api, row, sure, input, group, saver, whenText, can } = window.adminTools;
  const parts = [["attendance", "Attendance"], ["payments", "Payments"], ["homework", "Homework"], ["questions", "Questions"], ["marks", "Quizzes and marks"], ["papers", "Papers"], ["classes", "Classes and notices"]];
  const editor = (a, done) => {
    const form = make("form", "", "edit"), ticks = make("div", "", "ticks wide");
    form.noValidate = true;
    ticks.append(...parts.map(([value, text]) => { const l = input("can", text, { type: "checkbox", value, checked: a?.can.includes(value) ?? false }); l.className = "check"; return l; }));
    form.append(
      group(a ? `Change ${a.name}` : "Add an assistant", input("user", "User name", { value: a?.name ?? "", autocapitalize: "none", spellcheck: false, maxLength: 30 }), input("password", a ? "New password (empty keeps the old one)" : "Password, 8 letters or more", { type: "password", autocomplete: "new-password", maxLength: 100 })),
      group("What they can use", ticks)
    );
    saver(form, "/api/admin/assistant", () => ({ id: a?.id, user: form.elements.user.value, password: form.elements.password.value, can: [...ticks.querySelectorAll(":checked")].map((c) => c.value), active: a?.active ?? true }), done, a ? "Save" : "Add assistant");
    return form;
  };
  const load = async () => {
    if (!can("sir")) return;
    const res = await api("/api/admin/assistants").catch(() => null);
    if (!res?.ok) { $("#assistants").replaceChildren(make("li", "Could not load the assistants. Refresh the page.")); return; }
    const { assistants, most } = await res.json();
    $("#assistants").replaceChildren(...assistants.map((a) => {
      const li = row(a.name, a.can.length ? parts.filter(([p]) => a.can.includes(p)).map(([, text]) => text).join(", ") : "Cannot use anything yet"), acts = make("div", "", "acts"), change = make("button", "Edit");
      change.type = "button";
      change.onclick = () => { change.disabled = true; li.append(editor(a, load)); li.querySelector("[name=user]").focus(); };
      const same = { id: a.id, user: a.name, can: a.can };
      acts.append(change, sure(a.active ? "Turn off" : "Turn on", a.active ? "Yes, log them out now" : "Yes, turn on", "/api/admin/assistant", { ...same, active: !a.active }, load), sure("Delete", `Yes, delete ${a.name}`, "/api/admin/assistant-remove", { id: a.id }, load));
      li.append(make("span", a.active ? "On" : "Off", `state ${a.active ? "paid" : "review"}`), acts);
      return li;
    }));
    const box = $("#assistant-new");
    box.hidden = assistants.length >= most;
    if (!box.hidden) box.replaceChildren(editor(null, load));
  };
  const loadRecords = async () => {
    if (!can("sir")) return;
    const res = await api(`/api/admin/records?kind=${$("#record-kind").value}`).catch(() => null);
    if (!res?.ok) { $("#records").replaceChildren(make("li", "Could not load the list. Refresh the page.")); return; }
    const { records } = await res.json();
    $("#records").replaceChildren(...records.map((r) => row(r.name ? `${r.name}: ${r.what}` : r.what, `${r.who}, ${whenText(Date.parse(r.time))}`)));
    if (!records.length) $("#records").append(make("li", "Nothing here yet."));
  };
  $("#record-kind").addEventListener("change", loadRecords);
  addEventListener("hashchange", () => { if (location.hash.startsWith("#/settings")) loadRecords(); });
  load();
  loadRecords();
}
