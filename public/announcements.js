// The announcements of a student: for the student's own grades and for everyone, newest first. Opening the page marks them as read.
{
  const $ = (q) => document.querySelector(q);
  (async () => {
    const me = await Student.ready;
    if (!me) { $("#say").textContent = t("This page did not load. Check your internet and refresh."); return; }
    if (!me.student) return location.replace("account.html");
    $("#who").textContent = t("For {name}", { name: me.student.name });
    if (!me.notices.length) return $("#announcements").replaceChildren(Student.empty(me, t("No announcements yet"), t("When sir has something to tell you, it shows here."), Student.toClasses(me)));
    $("#announcements").replaceChildren(...me.notices.map((n) => { const card = Shell.announcement(n); card.id = `news-${n.id}`; return card; }));
    if (/^#news-\d+$/.test(location.hash)) $(location.hash)?.scrollIntoView();
    const ids = me.notices.filter((n) => !n.read).map((n) => n.id);
    // When this does not work they stay unread, and the next visit tries again. load() takes the number off the menu.
    if (ids.length) await Student.tell("api/notices/read", { student: me.student.id, ids }).then(Student.load).catch(() => {});
  })();
}
