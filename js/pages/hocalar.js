globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hocalar",
  role: "genel",
  title: "Hocalar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const cards = state.teachers.map((teacher) => {
      const upcoming = state.lessons.filter((lesson) => lesson.teacherId === teacher.id && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now).length;
      const photo = teacher.photo
        ? "<img src=\"" + ui.esc(teacher.photo) + "\" alt=\"" + ui.esc(teacher.name) + "\" loading=\"lazy\" width=\"240\" height=\"240\">"
        : "<span class=\"avatar avatar-big\" aria-hidden=\"true\">" + ui.esc(teacher.name.slice(0, 1)) + "</span>";
      return "<li class=\"coach-card\" data-test=\"hoca-karti\">" + photo + "<div><p class=\"coach-name\">" + ui.esc(teacher.name) + "</p>" +
        "<p class=\"muted small\">" + ui.esc(teacher.title) + (teacher.years ? ", " + teacher.years + " yıl" : "") + "</p>" +
        "<p class=\"small\">" + (upcoming ? upcoming + " yaklaşan online ders" : "Yaklaşan online dersi yok") + "</p></div></li>";
    }).join("");
    main.innerHTML = ui.pageHead("Hocalar", "Kulübün antrenörleri: Milli Takım antrenörü ve 4 usta unvanlı hoca.") +
      "<ul class=\"coach-grid\">" + cards + "</ul>" +
      "<div class=\"actions\">" + ui.button("Ücretsiz tanışma iste", { href: "#tanisma" }) + ui.button("Dersleri gör", { href: "#dersler", kind: "ghost" }) + "</div>";
  },
});
