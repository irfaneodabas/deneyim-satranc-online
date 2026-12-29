globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "iptal-:id",
  role: "veli",
  menu: "derslerim",
  title: "İptal",
  sample(state) {
    const now = globalThis.App.store.now().getTime();
    const first = state.bookings.find((booking) => {
      const lesson = state.lessons.find((item) => item.id === booking.lessonId);
      return !booking.cancelled && lesson && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now;
    });
    return first ? first.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#derslerim\">Derslerime dön</a></p>";
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.innerHTML = back + ui.pageHead("İptal") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi derslerinizi iptal etmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    const child = state.children.find((item) => item.id === booking.childId);
    if (booking.cancelled || lesson.cancelledAt || Date.parse(lesson.startsAt) <= App.store.now().getTime()) {
      main.innerHTML = back + ui.pageHead("İptal") + ui.empty("Bu ders iptal edilemez", "Ders zaten iptal edilmiş ya da başlamış.");
      return;
    }
    const refundable = rules.isRefundable(lesson, App.store.now());
    const cost = rules.creditsOf(lesson);
    main.innerHTML = back + ui.pageHead("Dersi iptal et", lesson.title + " · " + ui.dateTime(lesson.startsAt)) +
      ui.infoLine("İptal kuralı: derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken iptalde kredi geri gelir.") +
      ui.card(
        "<dl class=\"facts\"><div><dt>Çocuk</dt><dd>" + ui.esc(child ? child.name : "") + "</dd></div><div><dt>Ders türü</dt><dd>" + ui.seatsLabel(lesson) + "</dd></div>" +
        "<div><dt>Ücretsiz iptal sınırı</dt><dd>" + ui.dateTime(rules.cancelDeadline(lesson)) + "</dd></div></dl>" +
        (refundable ? ui.notice("Şimdi iptal ederseniz " + cost + " kredi geri gelir.", "ok") : ui.notice("Derse " + rules.CANCEL_HOURS + " saatten az kaldı. İptal ederseniz " + cost + " kredi yanar.", "warn")) +
        "<div class=\"actions\">" + ui.button("Dersi iptal et", { kind: "danger", id: "cancel-booking" }) +
        (lesson.capacity > 1 && refundable ? ui.button("Başka saate al", { href: "#ertele-" + booking.id, kind: "ghost", "data-test": "ertele" }) : "") + "</div>",
      );
    main.querySelector("#cancel-booking").addEventListener("click", () => {
      ui.dialog({
        title: "Dersi iptal et",
        text: refundable ? cost + " kredi hesabınıza geri gelecek." : "Kredi geri gelmeyecek.",
        confirmLabel: "İptal et",
        cancelLabel: "Vazgeç",
        danger: true,
        onConfirm() {
          const result = rules.cancelByParent(App.store.state(), booking.id, App.store.now());
          if (!result.ok) {
            ui.toast("İptal yapılamadı.", "err");
            return;
          }
          App.store.save(result.state);
          ui.toast(result.refunded ? "Ders iptal edildi. " + cost + " kredi geri geldi." : "Ders iptal edildi. Kredi yandı.");
          App.router.go("derslerim");
        },
      });
    });
  },
});

globalThis.App.router.register({
  name: "ertele-:id",
  role: "veli",
  menu: "derslerim",
  title: "Başka saate al",
  sample(state) {
    const App = globalThis.App;
    const now = App.store.now();
    const found = state.bookings.find((booking) => App.rules.rescheduleOptions(state, booking.id, now).length > 0);
    return found ? found.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#derslerim\">Derslerime dön</a></p>";
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.setAttribute("data-state", "ertele:yok");
      main.innerHTML = back + ui.pageHead("Başka saate al") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi derslerinizi taşımak için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    if (booking.cancelled || !lesson || lesson.cancelledAt || Date.parse(lesson.startsAt) <= now.getTime() || lesson.capacity === 1) {
      main.setAttribute("data-state", "ertele:olmaz");
      main.innerHTML = back + ui.pageHead("Başka saate al") + ui.empty("Bu ders taşınamaz", "Yalnız başlamamış grup dersleri başka saate alınır.");
      return;
    }
    const allowed = rules.isRefundable(lesson, now);
    const options = rules.rescheduleOptions(state, booking.id, now);
    const teacher = state.teachers.find((item) => item.id === lesson.teacherId);
    const optionList = options.length
      ? "<fieldset class=\"slot-day\"><legend>Önümüzdeki " + rules.RESCHEDULE_DAYS + " gündeki telafi grupları (" + ui.esc(teacher ? teacher.name : "") + ")</legend><div class=\"slots\" data-test=\"telafi\">" +
        options.map((item, index) => "<label class=\"slot slot-wide\"><input type=\"radio\" name=\"target\" value=\"" + ui.esc(item.id) + "\"" + (index === 0 ? " checked" : "") + (allowed ? "" : " disabled") + "><span>" + ui.esc(ui.dateTime(item.startsAt)) + " · Telafi · " + rules.seatsLeft(state, item) + " boş yer</span></label>").join("") +
        "</div></fieldset>"
      : ui.empty("Önümüzdeki " + rules.RESCHEDULE_DAYS + " günde boş telafi grubu yok", "İsterseniz dersi iptal edebilirsiniz.", ui.button("İptal ekranı", { href: "#iptal-" + booking.id, kind: "ghost" }));
    const reasons = "<fieldset class=\"slot-day\"><legend>Sebep " + ui.draftTag("Taslak sebepler") + "</legend><div class=\"slots\">" +
      rules.RESCHEDULE_REASONS.map((reason, index) => "<label class=\"slot\"><input type=\"radio\" name=\"reason\" value=\"" + ui.esc(reason) + "\"" + (index === 0 ? " checked" : "") + (allowed ? "" : " disabled") + "><span>" + ui.esc(reason) + "</span></label>").join("") + "</div></fieldset>";
    main.setAttribute("data-state", !allowed ? "ertele:suresi" : options.length ? "ertele:form" : "ertele:bos");
    main.innerHTML = back + ui.pageHead("Başka saate al", lesson.title + " · " + ui.dateTime(lesson.startsAt)) +
      ui.infoLine("Kredi düşmez, iade olmaz: ayırmanız seçtiğiniz gruba taşınır. Derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken taşınır, iptalle aynı sınır.") +
      ui.card("<form id=\"move-form\" novalidate>" + optionList + (options.length ? reasons : "") +
        (allowed ? "" : ui.notice("Derse " + rules.CANCEL_HOURS + " saatten az kaldı. Bu ders artık başka saate alınamaz.", "warn")) +
        (options.length ? "<div class=\"submit-row\">" + ui.button("Başka saate al", Object.assign({ type: "submit", id: "move-submit" }, allowed ? {} : { disabled: "" })) + "</div>" : "") + "</form>");
    const form = main.querySelector("#move-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(form);
      const result = rules.rescheduleBooking(App.store.state(), booking.id, values.target, values.reason, App.store.now());
      if (!result.ok) {
        ui.toast(result.reason === "suresi" ? "Derse " + rules.CANCEL_HOURS + " saatten az kaldı, taşınamadı." : "Ders taşınamadı.", "err");
        App.router.render();
        return;
      }
      App.store.save(result.state);
      const moved = result.state.lessons.find((item) => item.id === values.target);
      ui.toast("Ders " + ui.dateTime(moved.startsAt) + " saatine alındı. Kredi değişmedi.");
      App.router.go("derslerim");
    });
  },
});
