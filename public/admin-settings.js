// Settings, for sir only: the enrolment fee, contact, bank and login details. The server checks every value and sends back what it saved.
{
  const { $, make, api, get, row, chip, go, fillList, failed, input, group, fill, read, saver, tell, openers } = window.adminTools;
  const CONTACT = ["whatsapp", "phone", "facebook", "youtube"], BANK = ["bankName", "branch", "accountName", "accountNumber"];
  const late = "Could not load this. Check your internet and refresh the page.";

  openers["settings/rules"] = async (args, still) => {
    const form = $("#settings"), value = await get("/api/admin/details");
    if (!still()) return;
    if (!value) { form.replaceChildren(make("p", late)); return failed($("#fees"), "the fees"); }
    const fee = input("enrolFeeOn", "Ask new students for an enrolment fee", { type: "checkbox" }), on = fee.lastElementChild, amount = input("enrolFee", "Amount, paid once (LKR)", { placeholder: "500", inputMode: "decimal", maxLength: 20 });
    fee.className = "check";
    form.replaceChildren(group("Enrolment fee", fee, amount));
    const show = (s) => { on.checked = s.enrolFeeOn; amount.lastElementChild.value = s.enrolFee; amount.hidden = !on.checked; };
    on.onchange = () => { amount.hidden = !on.checked; };
    saver(form, "/api/admin/settings", () => ({ enrolFeeOn: on.checked, enrolFee: amount.lastElementChild.value }), (s) => { show(s); tell("Saved"); });
    show(value.settings);
    fillList($("#fees"), value.classes.map((c) => {
      const li = row(`Grade ${c.grade}`, c.price ? `LKR ${c.price} a month` : "", go("Edit", `#/classes/edit/${c.grade}`));
      li.prepend(Shell.face(c.grade));
      if (!c.price) li.lastChild.before(chip("No fee yet", "bad"));
      return li;
    }), "");
  };

  // The server saves contact and bank together. Each form sends the other half as it is saved now, so one never empties the other.
  const half = (id, title, fields, names) => async (args, still) => {
    const form = $(id), value = await get("/api/admin/details");
    if (!still()) return;
    if (!value) return form.replaceChildren(make("p", late));
    form.replaceChildren(group(title, ...fields()));
    fill(form, { ...value.contact, ...value.contact.bank });
    saver(form, "/api/admin/contact", async () => {
      const now = await get("/api/admin/details");
      if (!now) throw new Error("That did not save. Check your internet and try again.", { cause: "form" });
      const mine = read(form, names);
      return names === BANK ? { ...now.contact, bank: mine } : { ...mine, bank: now.contact.bank };
    }, ({ bank, ...rest }) => { fill(form, { ...rest, ...bank }); tell("Saved"); });
  };
  openers["settings/contact"] = half("#contact", "How students reach you", () => [
    input("whatsapp", "WhatsApp", { type: "tel", placeholder: "077 123 4567", maxLength: 20 }), input("phone", "Phone", { type: "tel", placeholder: "077 123 4567", maxLength: 20 }),
    input("facebook", "Facebook link", { type: "url", placeholder: "https://facebook.com/..." }), input("youtube", "YouTube link", { type: "url", placeholder: "https://youtube.com/..." })
  ], CONTACT);
  openers["settings/bank"] = half("#bank-form", "Bank account", () => [
    input("bankName", "Bank", { maxLength: 60 }), input("branch", "Branch", { maxLength: 60 }), input("accountName", "Account name", { maxLength: 80 }), input("accountNumber", "Account number", { inputMode: "numeric", maxLength: 30 })
  ], BANK);

  openers["settings/login"] = async (args, still) => {
    const form = $("#login-details"), res = await api("/api/admin/login").catch(() => null);
    if (!still()) return;
    if (!res?.ok) return form.replaceChildren(make("p", late));
    const secret = (name, text, autocomplete) => input(name, text, { type: "password", autocomplete });
    const rule = make("p", "", "wide soft"), fields = ["current", "user", "password", "again"];
    const show = ({ user, own }) => {
      form.reset();
      form.elements.user.value = user;
      rule.textContent = `8 letters or numbers, or more. Not an easy one like 12345678.${own ? " Leave both empty to keep the password you have." : ""}`;
    };
    form.replaceChildren(
      group("First, your password now", secret("current", "Current password", "current-password")),
      group("New login", input("user", "User name", { autocomplete: "username", autocapitalize: "none", spellcheck: false, maxLength: 30 }), secret("password", "New password", "new-password"), secret("again", "New password again", "new-password"), rule)
    );
    saver(form, "/api/admin/login", () => read(form, fields), (value) => { show(value); tell("Saved. Use the new login next time."); }, "Change login");
    show(await res.json());
  };
}
