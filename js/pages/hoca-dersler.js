globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-dersler",
  role: "hoca",
  title: "Hoca derslerim",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const mine = state.lessons.filter((lesson) => lesson.teacherId === teacher.id).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const upcoming = mine.filter((lesson) => !lesson.cancelledAt && Date.parse(lesson.startsAt) + lesson.durationMinutes * 60000 > now);
    const past = mine.filter((lesson) => upcoming.indexOf(lesson) === -1).reverse();

    function row(lesson) {
      const taken = rules.activeBookings(state, lesson.id).length;
      const status = lesson.cancelledAt ? "<span class=\"badge badge-full\">İptal</span>" : "<span class=\"badge\">" + taken + " / " + lesson.capacity + "</span>";
      return "<li><a class=\"lesson-row\" href=\"#hoca-ders-" + ui.esc(lesson.id) + "\"><span class=\"lesson-time\">" + ui.time(lesson.startsAt) + "</span>" +
        "<span class=\"lesson-main\"><strong>" + ui.esc(lesson.title) + "</strong><span class=\"muted\">" + ui.dateTime(lesson.startsAt) + "</span></span>" +
        "<span class=\"lesson-meta\"><span class=\"badge badge-" + rules.seatsOf(lesson) + "\">" + ui.seatsLabel(lesson) + "</span>" + status + "</span></a></li>";
    }

    const linkWarning = rules.validLink(teacher.meetUrl) ? "" : ui.notice("Meet bağlantınız yok. Bağlantı eklemeden ders açamazsınız.", "warn") + ui.button("Profil sayfasına git", { href: "#hoca-profil" });
    main.innerHTML = ui.pageHead("Derslerim", teacher.name) + linkWarning +
      "<div class=\"actions\">" + ui.button("Ders aç", { href: "#hoca-ders-ac" }) + "</div>" +
      "<section class=\"block\"><h2>Yaklaşan</h2>" + (upcoming.length ? "<ul class=\"lessons\">" + upcoming.map(row).join("") + "</ul>" : ui.empty("Yaklaşan dersiniz yok", "Yeni bir ders açın.")) + "</section>" +
      (past.length ? "<section class=\"block\"><h2>Geçmiş ve iptal</h2><ul class=\"lessons\">" + past.map(row).join("") + "</ul></section>" : "");
  },
});
