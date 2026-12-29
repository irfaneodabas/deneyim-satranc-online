globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-ders-:id",
  role: "hoca",
  menu: "hoca-dersler",
  title: "Ders detayı",
  sample(state) {
    const now = globalThis.App.store.now().getTime();
    const started = state.lessons.find((lesson) => !lesson.cancelledAt && Date.parse(lesson.startsAt) <= now && state.bookings.some((booking) => booking.lessonId === lesson.id && !booking.cancelled));
    return started ? started.id : state.lessons.length ? state.lessons[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const lesson = state.lessons.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#hoca-dersler\">Derslerime dön</a></p>";
    if (!lesson) {
      main.innerHTML = back + ui.empty("Ders bulunamadı", "Bu ders yok.");
      return;
    }
    const session = App.store.session();
    if (session.teacherId !== lesson.teacherId) {
      App.store.setSession({ teacherId: lesson.teacherId });
      App.router.render();
      return;
    }
    const now = App.store.now().getTime();
    const started = Date.parse(lesson.startsAt) <= now;
    const attendees = rules.activeBookings(state, lesson.id).map((booking) => ({
      booking,
      child: state.children.find((item) => item.id === booking.childId),
      parent: state.parents.find((item) => item.id === booking.parentId),
    }));

    function attendanceCell(row) {
      if (lesson.cancelledAt) return "";
      if (!started) return "<span class=\"muted small\">Yoklama ders başlayınca açılır</span>";
      const mark = (value, label) =>
        "<button type=\"button\" class=\"btn btn-small " + (row.booking.attended === value ? "btn-primary" : "btn-ghost") + "\" data-attend=\"" + ui.esc(row.booking.id) + "\" data-value=\"" + value + "\" aria-pressed=\"" + (row.booking.attended === value) + "\">" + label + "</button>";
      return "<div class=\"actions\">" + mark(true, "Geldi") + mark(false, "Gelmedi") + "</div>";
    }

    const teacher = state.teachers.find((item) => item.id === lesson.teacherId) || { meetUrl: "" };
    const meet = teacher.meetUrl
      ? "<section class=\"block\"><h2>Dersin Meet linki</h2>" + ui.copyLink(teacher.meetUrl) + "<p class=\"muted small\">Veliler aynı linki onay e-postasında ve Derslerim'de görür.</p></section>"
      : ui.notice("Meet linkiniz yok. Profil sayfasından ekleyin.", "warn");
    const list = attendees.length
      ? "<ul class=\"attendees\">" + attendees.map((row) =>
          "<li><div><strong>" + ui.esc(row.child ? row.child.name + " (" + row.child.age + ")" : "") + "</strong><p class=\"muted small\">" + ui.esc(row.parent ? row.parent.name : "") + " · " + (row.parent && row.parent.phone ? "<a href=\"tel:" + ui.esc(row.parent.phone) + "\">" + ui.esc(row.parent.phone) + "</a>" : "telefon yok") + "</p></div>" + attendanceCell(row) + "</li>").join("") + "</ul>"
      : ui.empty("Henüz katılan yok", "Veliler yer ayırınca burada görünür.");

    main.innerHTML = back + ui.pageHead(lesson.title, ui.dateTime(lesson.startsAt) + " · " + lesson.durationMinutes + " dakika") +
      (lesson.cancelledAt ? ui.notice("Bu dersi iptal ettiniz. Herkesin kredisi geri döndü.", "warn") : "") +
      ui.card("<dl class=\"facts\"><div><dt>Ders türü</dt><dd>" + ui.seatsLabel(lesson) + "</dd></div><div><dt>Seviye</dt><dd>" + ui.levelLabel(lesson.level) + "</dd></div>" +
        "<div><dt>Katılan</dt><dd data-test=\"katilan\">" + attendees.length + " / " + lesson.capacity + "</dd></div></dl>") +
      meet +
      "<section class=\"block\"><h2>Katılanlar ve yoklama</h2>" + list +
      (started && attendees.length ? "<p class=\"muted small\">Gelmedi işareti krediyi geri vermez. Yeni kredi de düşmez.</p>" : "") + "</section>" +
      (!lesson.cancelledAt && !started ? "<section class=\"block\">" + ui.button("Dersi iptal et", { kind: "danger", id: "teacher-cancel" }) + "<p class=\"muted small\">İptal ederseniz katılan herkesin kredisi geri gelir ve velilere e-posta gider.</p></section>" : "");

    main.querySelectorAll("[data-attend]").forEach((button) => {
      button.addEventListener("click", () => {
        const result = rules.markAttendance(App.store.state(), button.getAttribute("data-attend"), button.getAttribute("data-value") === "true", App.store.now());
        if (!result.ok) {
          ui.toast("Yoklama kaydedilemedi.", "err");
          return;
        }
        App.store.save(result.state);
        App.router.render();
      });
    });
    const cancel = main.querySelector("#teacher-cancel");
    if (cancel) {
      cancel.addEventListener("click", () => {
        ui.dialog({
          title: "Dersi iptal et",
          text: attendees.length + " çocuğun velisine kredisi geri verilecek.",
          confirmLabel: "Dersi iptal et",
          danger: true,
          onConfirm() {
            const result = rules.cancelByTeacher(App.store.state(), lesson.id, App.store.now());
            if (!result.ok) return;
            App.store.save(result.state);
            ui.toast("Ders iptal edildi. " + result.refundedCount + " veliye kredi geri döndü.");
            App.router.render();
          },
        });
      });
    }
  },
});
