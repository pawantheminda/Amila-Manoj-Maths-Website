// Assistants, and who recorded what, for sir only. The server checks every address again.
{
  const { $, make, button, get, act, row, chip, whatsapp, go, sure, fillList, failed, input, group, saver, tell, whenText, phoneText, openers, view, open } = window.adminTools;
  const { ask, more } = Shell;
  const parts = [["attendance", "Attendance"], ["payments", "Payments"], ["homework", "Homework"], ["questions", "Questions"], ["marks", "Quizzes and marks"], ["papers", "Papers"], ["announcements", "Announcements"], ["classes", "Classes"]];
  const edit = (a) => {
    const form = $("#assistant-form"), ticks = make("div", "", "ticks wide");
    $("#assistant-title").textContent = a ? a.name : "Add assistant";
    ticks.append(...parts.map(([value, text]) => { const l = input("can", text, { type: "checkbox", value, checked: a?.can.includes(value) ?? false }); l.className = "check"; return l; }));
    form.replaceChildren(
      group("Who they are", input("user", "User name, for logging in", { value: a?.name ?? "", autocapitalize: "none", spellcheck: false, maxLength: 30 }), input("phone", "Phone (you can leave it empty)", { type: "tel", value: a?.phone ? phoneText(a.phone) : "", placeholder: "077 123 4567", maxLength: 20 }), input("password", a ? "New password (empty keeps the old one)" : "Password, 8 letters or more", { type: "password", autocomplete: "new-password", maxLength: 100 })),
      group("What they may do", ticks)
    );
    const f = form.elements;
    saver(form, "/api/admin/assistant", () => ({ id: a?.id, user: f.user.value, phone: f.phone.value, password: f.password.value, can: [...ticks.querySelectorAll(":checked")].map((c) => c.value), active: a?.active ?? true }), () => { tell("Saved"); open("#/assistants"); }, a ? "Save" : "Add assistant");
  };
  const turn = async (a) => {
    if (a.active && !(await ask(`Turn off ${a.name}?`, "Yes, turn off", "They are logged out at once and cannot log in until you turn them on again."))) return;
    if (await act("/api/admin/assistant", { id: a.id, user: a.name, can: a.can, active: !a.active }, a.active ? `${a.name} is off` : `${a.name} is on`)) load();
  };
  const load = async () => {
    const value = await get("/api/admin/assistants");
    if (!value) { failed($("#assistants"), "the assistants"); return null; }
    const { assistants, most } = value;
    $("#assistant-add").hidden = assistants.length >= most;
    $("#assistants").replaceChildren(...assistants.map((a) => {
      const li = make("li", "", "plate"), top = make("div", "", "person"), names = make("div"), can = make("div", "", "chips"), acts = make("div", "", "acts"), on = button(a.active ? "On" : "Off", () => turn(a), "switch");
      on.setAttribute("role", "switch");
      on.setAttribute("aria-checked", a.active);
      on.setAttribute("aria-label", `${a.name} can log in`);
      names.append(make("h3", a.name), make("p", a.phone ? phoneText(a.phone) : "No phone number"));
      top.append(names, on);
      can.append(...(a.can.length ? parts.filter(([p]) => a.can.includes(p)).map(([, text]) => chip(text)) : [chip("Nothing turned on yet", "late")]));
      acts.append(go("Edit", `#/assistants/edit/${a.id}`), ...(a.phone ? [whatsapp(a.phone, "")] : []), more(`More for ${a.name}`, [sure("Delete", `Delete ${a.name}?`, "Yes, delete", "/api/admin/assistant-remove", { id: a.id }, load, { more: "They are logged out at once. What they recorded stays in the list." })]));
      li.append(top, make("p", "May use:", "soft"), can, acts);
      return li;
    }));
    if (!assistants.length) $("#assistants").append(make("li", "No assistants yet. Press Add assistant to let someone help you.", "plate"));
    return assistants;
  };
  openers.assistants = async ([what, id], still) => {
    view("assistants", what ? "edit" : "list");
    if (what) $("#assistant-form").replaceChildren();
    if (what === "new") return edit(null);
    const all = await load();
    if (!what || !still()) return;
    const a = all?.find((x) => x.id === Number(id));
    if (a) edit(a); else if (all) open("#/assistants"); else $("#assistant-form").append(make("p", "Could not load the assistant. Check your internet and refresh the page."));
  };

  const loadRecords = async () => {
    const value = await get(`/api/admin/records?kind=${$("#record-kind").value}`);
    if (!value) return failed($("#records"), "the list");
    fillList($("#records"), value.records.map((r) => row(r.name ? `${r.name}: ${r.what}` : r.what, `${r.who}, ${whenText(Date.parse(r.time))}`)), "Nothing is recorded yet.");
  };
  $("#record-kind").addEventListener("change", loadRecords);
  openers["assistants/records"] = loadRecords;
}
