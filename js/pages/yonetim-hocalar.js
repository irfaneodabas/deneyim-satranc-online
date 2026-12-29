globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "yonetim-hocalar",
  role: "yonetici",
  title: "Hocalar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const rows = state.teachers
      .map((teacher) => {
        const upcoming = state.lessons.filter((lesson) => lesson.teacherId === teacher.id && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now).length;
        return "<tr data-teacher=\"" + ui.esc(teacher.id) + "\"><th scope=\"row\">" + ui.esc(teacher.name) + "<span class=\"muted small line\">" + ui.esc(teacher.title) + "</span></th>" +
          "<td>" + (rules.validLink(teacher.meetUrl) ? "Var" : "<span class=\"badge badge-full\">Yok</span>") + "</td><td>" + upcoming + "</td></tr>";
      })
      .join("");
    main.innerHTML = ui.pageHead("Hocalar", state.teachers.length + " hoca") +
      "<div class=\"table-wrap\"><table class=\"data\"><thead><tr><th scope=\"col\">Hoca</th><th scope=\"col\">Meet</th><th scope=\"col\">Yaklaşan ders</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      "<section class=\"block\"><h2>Hoca ekle</h2>" +
      ui.card(
        "<form id=\"teacher-form\" novalidate>" +
        ui.field("Ad soyad", "<input name=\"name\" required>") +
        ui.field("Unvan", "<input name=\"title\" placeholder=\"Antrenör\">") +
        "<p class=\"muted small\">Hoca, Meet bağlantısını kendi profilinden ekler. O zamana kadar ders açamaz.</p>" +
        "<p class=\"form-error\" id=\"teacher-error\" role=\"alert\"></p>" +
        ui.button("Hocayı ekle", { type: "submit" }) + "</form>",
      ) + "</section>";
    main.querySelector("#teacher-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = rules.addTeacher(App.store.state(), ui.formValues(event.target), App.store.now());
      if (!result.ok) {
        main.querySelector("#teacher-error").textContent = "Hocanın adını yazın.";
        return;
      }
      App.store.save(result.state);
      ui.toast(result.teacher.name + " eklendi.");
      App.router.render();
    });
  },
});
