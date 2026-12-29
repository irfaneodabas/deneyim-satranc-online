globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-profil",
  role: "hoca",
  title: "Hoca profili",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const hasLink = App.rules.validLink(teacher.meetUrl);
    main.innerHTML = ui.pageHead("Profil", teacher.name) +
      ui.card(
        (teacher.photo ? "<div class=\"teacher-mini\"><img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"56\" height=\"56\"><p>" + ui.esc(teacher.name) + "<br><span class=\"muted\">" + ui.esc(teacher.title) + "</span></p></div>" : "<p>" + ui.esc(teacher.name) + "<br><span class=\"muted\">" + ui.esc(teacher.title) + "</span></p>") +
        (hasLink ? ui.notice("Meet bağlantınız kayıtlı. Veliler derse bu bağlantıyla girer.", "ok") : ui.notice("Meet bağlantınız yok. Ders açmak için ekleyin.", "warn")) +
        "<form id=\"meet-form\" novalidate>" +
        ui.field("Google Meet bağlantısı", "<input name=\"meetUrl\" type=\"url\" inputmode=\"url\" placeholder=\"https://meet.google.com/abc-defg-hij\" value=\"" + ui.esc(teacher.meetUrl) + "\" required>") +
        "<p class=\"muted small\">Her ders için aynı bağlantı kullanılır. Bağlantı https ile başlamalı.</p>" +
        "<p class=\"form-error\" id=\"meet-error\" role=\"alert\"></p>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>",
      );
    main.querySelector("#meet-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = App.rules.setMeetUrl(App.store.state(), teacher.id, ui.formValues(event.target).meetUrl);
      if (!result.ok) {
        main.querySelector("#meet-error").textContent = "Geçerli bir bağlantı yazın. Örnek: https://meet.google.com/abc-defg-hij";
        return;
      }
      App.store.save(result.state);
      ui.toast("Meet bağlantısı kaydedildi.");
      App.router.render();
    });
  },
});
