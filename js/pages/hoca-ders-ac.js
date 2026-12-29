globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-ders-ac",
  role: "hoca",
  title: "Ders aç",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const tomorrow = rules.istanbulDay(new Date(App.store.now().getTime() + rules.DAY_MS).toISOString());
    const messages = {
      link: "Meet bağlantınız yok. Önce Profil sayfasından bağlantınızı ekleyin.",
      kapasite: "Grup dersi " + rules.MIN_GROUP + " ile " + rules.MAX_GROUP + " kişi arasında olmalı.",
      sure: "Süreyi listeden seçin.",
      gecmis: "Ders saati ileri bir zaman olmalı.",
      yok: "Hoca bulunamadı.",
    };
    const courses = App.data.courses.map((course) => "<option value=\"" + course.id + "\">" + ui.esc(course.name) + " (" + ui.levelLabel(course.level) + ")</option>").join("");
    const durations = rules.DURATIONS.map((minutes) => "<option value=\"" + minutes + "\"" + (minutes === 60 ? " selected" : "") + ">" + minutes + " dakika</option>").join("");

    main.innerHTML = ui.pageHead("Ders aç", teacher.name) +
      (rules.validLink(teacher.meetUrl) ? "" : ui.notice("Meet bağlantınız yok. Bağlantı eklemeden ders açılmaz.", "warn")) +
      ui.card(
        "<form id=\"open-form\" novalidate>" +
        ui.field("Konu", "<select name=\"courseId\">" + courses + "</select>") +
        "<fieldset class=\"field\"><legend>Ders türü</legend><div class=\"choice\">" +
        "<label><input type=\"radio\" name=\"seats\" value=\"grup\" checked> Grup (" + rules.GROUP_CREDITS + " kredi)</label>" +
        "<label><input type=\"radio\" name=\"seats\" value=\"birebir\"> Bire bir (" + rules.ONE_TO_ONE_CREDITS + " kredi)</label></div></fieldset>" +
        ui.field("Kişi sayısı (grup)", "<input name=\"capacity\" type=\"number\" min=\"" + rules.MIN_GROUP + "\" max=\"" + rules.MAX_GROUP + "\" value=\"" + rules.MAX_GROUP + "\" inputmode=\"numeric\">") +
        "<div class=\"row-2\">" +
        ui.field("Gün", "<input name=\"day\" type=\"date\" value=\"" + tomorrow + "\" required>") +
        ui.field("Saat", "<input name=\"clock\" type=\"time\" value=\"17:00\" required>") +
        "</div>" +
        "<p class=\"muted small day-line\" data-test=\"tarih-satiri\" aria-live=\"polite\"></p>" +
        ui.field("Süre", "<select name=\"durationMinutes\">" + durations + "</select>") +
        "<p class=\"form-error\" id=\"open-error\" role=\"alert\"></p>" +
        ui.button("Dersi aç", { type: "submit", id: "open-submit" }) + "</form>",
      );

    const form = main.querySelector("#open-form");
    const capacity = form.querySelector("[name=capacity]");
    const dayLine = form.querySelector("[data-test=tarih-satiri]");

    function showDay() {
      const values = ui.formValues(form);
      const iso = values.day && values.clock ? rules.istanbulIso(values.day, values.clock) : null;
      const when = iso ? new Date(iso) : null;
      if (!when || Number.isNaN(when.getTime())) {
        dayLine.textContent = "";
        return;
      }
      const weekday = new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "Europe/Istanbul" }).format(when);
      dayLine.textContent = ui.date(iso) + " " + weekday + ", " + ui.time(iso);
    }

    showDay();
    form.addEventListener("input", showDay);
    form.addEventListener("change", () => {
      capacity.closest(".field").hidden = ui.formValues(form).seats === "birebir";
      showDay();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(form);
      const course = App.data.courses.find((item) => item.id === values.courseId);
      const draft = {
        teacherId: teacher.id,
        title: course.name,
        level: course.level,
        capacity: values.seats === "birebir" ? 1 : Number(values.capacity),
        startsAt: rules.istanbulIso(values.day, values.clock),
        durationMinutes: Number(values.durationMinutes),
      };
      const result = rules.openLesson(App.store.state(), draft, App.store.now());
      if (!result.ok) {
        main.querySelector("#open-error").textContent = messages[result.reason] || "Ders açılamadı.";
        return;
      }
      App.store.save(result.state);
      ui.toast("Ders açıldı. Veliler takvimde görür.");
      App.router.go("hoca-ders-" + result.lesson.id);
    });
  },
});
