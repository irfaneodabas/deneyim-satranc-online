globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "onay-:id",
  role: "veli",
  menu: "derslerim",
  title: "Ders onayı",
  sample(state) {
    const parentId = globalThis.App.store.session().parentId;
    const now = globalThis.App.store.now().getTime();
    const found = state.bookings.find((booking) => {
      const lesson = state.lessons.find((item) => item.id === booking.lessonId);
      return booking.parentId === parentId && !booking.cancelled && lesson && Date.parse(lesson.startsAt) > now;
    });
    return found ? found.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.innerHTML = ui.pageHead("Ders onayı") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi ayırmalarınızı görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    const teacher = state.teachers.find((item) => item.id === lesson.teacherId) || { name: "", meetUrl: "" };
    const child = state.children.find((item) => item.id === booking.childId);
    const now = App.store.now();
    const view = rules.creditView(state, parent.id, now);
    const refundable = rules.isRefundable(lesson, now);
    const status = booking.cancelled || lesson.cancelledAt
      ? ui.notice("Bu ayırma iptal edildi.", "warn")
      : "<div class=\"success\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Yeriniz ayrıldı</p><p class=\"muted\">Onay e-postası Bildirimler sayfasında. Gerçek sitede e-posta ile gelir.</p></div></div>";

    const last = App.store.session().lastFlow;
    const stepper = last && last.bookingId === booking.id ? ui.steps(last.steps, "onay", { ders: "#ders-" + lesson.id }) : "";
    main.innerHTML =
      stepper + ui.pageHead("Ders onayı") + status +
      ui.card(
        "<h2>" + ui.esc(lesson.title) + "</h2>" +
        "<dl class=\"facts\">" +
        "<div><dt>Tarih ve saat</dt><dd data-test=\"onay-saat\">" + ui.dateTime(lesson.startsAt) + " (Türkiye saati)</dd></div>" +
        "<div><dt>Hoca</dt><dd>" + ui.esc(teacher.name) + "</dd></div>" +
        "<div><dt>Çocuk</dt><dd>" + ui.esc(child ? child.name : "") + "</dd></div>" +
        "<div><dt>Düşen kredi</dt><dd>" + rules.creditsOf(lesson) + " kredi</dd></div>" +
        "<div><dt>Kalan kredi</dt><dd data-test=\"kalan\">" + view.balance + " kredi</dd></div></dl>" +
        (refundable
          ? "<div class=\"guarantee\" data-test=\"guvence\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"guarantee-title\" data-test=\"iptal-son\">" + ui.esc(ui.dateTime(rules.freeCancelUntil(lesson)) + " saatine kadar ücretsiz iptal.") + "</p>" +
            "<p class=\"small\">İptal ederseniz " + rules.creditsOf(lesson) + " kredi hesabınıza geri gelir. Sonrasında iptalde kredi yanar.</p></div></div>"
          : "<p class=\"info-line\" data-test=\"iptal-son\">Ücretsiz iptal süresi geçti. İptal ederseniz kredi yanar.</p>") +
        "<h3 class=\"sub\">Ders linki</h3>" +
        (teacher.meetUrl ? ui.copyLink(teacher.meetUrl) : ui.notice("Hocanın ders linki yok. Kulüp size ulaşacak.", "warn")) +
        "<p class=\"muted small\">Derse katıl düğmesi Derslerim sayfasında, ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.</p>" +
        "<details class=\"prep\" data-test=\"derse-hazirlan\"><summary class=\"btn btn-ghost\">Derse hazırlan</summary><ul class=\"prep-list\">" +
          "<li>Tahta ve taşlar masada.</li><li>Kamera tahtayı görsün.</li><li>Dersten " + rules.JOIN_EARLY_MINUTES + " dk önce bağlanın.</li></ul></details>" +
        "<p><a class=\"calendar-link\" data-test=\"takvim\" href=\"" + ui.esc(rules.calendarUrl(lesson, teacher)) + "\" target=\"_blank\" rel=\"noopener\">Google Takvim'e ekle</a></p>",
        "confirm-card",
      ) +
      "<div class=\"actions\">" + ui.button("Derslerim'e git", { href: "#derslerim", id: "to-mine" }) + "</div>";
  },
});
