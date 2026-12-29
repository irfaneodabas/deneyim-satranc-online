globalThis.App = globalThis.App || {};

globalThis.App.nextStepUi = (function () {
  const App = globalThis.App;
  const LABELS = { seviye: "Seviye tespiti", tanisma: "Tanışma dersi", paket: "İlk paket" };

  function offerLabel(state, offer) {
    if (offer.kind === "kurs") {
      const group = App.courseUi.group(state, offer.refId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      return item ? item.name + " kursu, " + App.courseUi.groupName(group) : "Kurs";
    }
    const plan = state.plans.find((item) => item.id === offer.refId);
    return plan ? plan.name + " paketi" : "Paket";
  }

  function card(parentId) {
    const ui = App.ui;
    const state = App.store.state();
    const step = App.rules.nextStepFor(state, parentId, App.levelUi.profile());
    if (!step) return "";
    if (step.allDone && !step.note && !step.offer) return "";
    const teacher = state.teachers.find((item) => item.id === step.lead.teacherId);
    const items = step.steps.map((item) => "<li class=\"step " + (item.done ? "step-done" : "step-now") + "\" data-step=\"" + item.id + "\" data-done=\"" + item.done + "\">" +
      "<span>" + ui.esc(LABELS[item.id]) + (item.done ? " (tamam)" : "") + "</span></li>").join("");
    const needsLevel = !step.steps[0].done;
    const action = needsLevel
      ? ui.button("Seviye tespiti yap", { href: "#seviye", "data-test": "siradaki-adim-git" })
      : step.offer
        ? ui.button("Hocanın önerisine bak", { href: "#oneri-" + step.offer.id, "data-test": "siradaki-adim-git" })
        : ui.button("Derslere bak", { href: "#dersler", "data-test": "siradaki-adim-git" });
    return "<section class=\"card next-step\" data-test=\"siradaki-adim\"><p class=\"eyebrow-dark\">" + (step.allDone ? "Hocanızın notu" : "Sıradaki adım") + "</p>" +
      (step.allDone ? "" : "<nav class=\"stepper\" aria-label=\"Başlangıç adımları\"><ol>" + items + "</ol></nav>") +
      (step.note ? "<p class=\"teacher-note\" data-test=\"hoca-notu\">\u201C" + ui.esc(step.note) + "\u201D <span class=\"muted small\">" + ui.esc(teacher ? teacher.name : "Hoca") + "</span> " + ui.draftTag("Taslak: örnek not") + "</p>" : "") +
      "<p data-test=\"hoca-onerisi\">Önerilen: <strong>" + ui.esc(step.offer ? offerLabel(state, step.offer) : "hoca henüz öneri göndermedi") + "</strong></p>" +
      "<p>" + action + "</p></section>";
  }

  return { card };
})();

globalThis.App.router.register({
  name: "derslerim",
  role: "veli",
  title: "Derslerim",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    if (!parent) {
      main.innerHTML = ui.pageHead("Derslerim") + ui.empty("Giriş yapmadınız", "Derslerinizi görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const state = App.store.state();
    const now = App.store.now();
    const view = rules.creditView(state, parent.id, now);
    const next = rules.nextLesson(state, parent.id, now);
    const mine = state.bookings
      .filter((booking) => booking.parentId === parent.id)
      .map((booking) => ({ booking, lesson: state.lessons.find((item) => item.id === booking.lessonId), child: state.children.find((item) => item.id === booking.childId) }))
      .filter((row) => row.lesson)
      .sort((a, b) => Date.parse(a.lesson.startsAt) - Date.parse(b.lesson.startsAt));
    const enrolled = (state.enrollments || []).filter((row) => row.parentId === parent.id).map((row) => {
      const group = App.courseUi.group(state, row.groupId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      return item ? "<li class=\"booking\" data-enrollment=\"" + ui.esc(row.id) + "\"><div><p class=\"booking-when\">Her " + ui.esc(App.courseUi.groupName(group)) + "</p><p><strong>" + ui.esc(item.name) + "</strong> · " + item.weeks + " hafta · Başlangıç " + ui.esc(App.courseUi.startDate(group)) + "</p></div></li>" : "";
    }).join("");
    const preRows = rules.preEnrollmentsFor(state, parent.id).map((row) => {
      const group = App.courseUi.group(state, row.groupId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      if (!item) return "";
      const status = row.status === "olustu"
        ? "Grup tamamlandı. Ödeme için size haber veririz."
        : "Grubun başlaması için " + row.studentsNeeded + " öğrenci daha gerekiyor. Şimdi ödeme yok.";
      return "<li class=\"booking\" data-pre=\"" + ui.esc(row.id) + "\"><div><p class=\"booking-when\" data-test=\"on-kayit-grup\">Her " + ui.esc(App.courseUi.groupName(group)) + "</p>" +
        "<p><strong data-test=\"on-kayit-kurs\">" + ui.esc(item.name) + "</strong></p><p class=\"muted\" data-test=\"on-kayit-durum\">" + status + "</p>" + (row.status === "olustu" ? ui.draftTag("Taslak: ödeme adımı netleşecek") : "") + "</div></li>";
    }).join("");
    const isUpcoming = (row) => !row.booking.cancelled && !row.lesson.cancelledAt && rules.lessonEnd(row.lesson) > now.getTime();
    const upcoming = mine.filter((row) => isUpcoming(row) && (!next || row.booking.id !== next.booking.id));
    const rest = mine.filter((row) => !isUpcoming(row)).reverse();

    function teacherOf(lesson) {
      return state.teachers.find((item) => item.id === lesson.teacherId) || { name: "", meetUrl: "" };
    }

    function nextCard() {
      if (!next) {
        return ui.card(ui.empty("Yaklaşan dersiniz yok", "Takvimden bir ders seçin.", ui.button("Dersleri gör", { href: "#dersler" })), "next-card is-empty");
      }
      const teacher = teacherOf(next.lesson);
      const child = state.children.find((item) => item.id === next.booking.childId);
      return "<section class=\"card next-card\" data-test=\"siradaki\" data-booking=\"" + ui.esc(next.booking.id) + "\">" +
        "<p class=\"eyebrow-dark\">Sıradaki ders</p>" +
        "<h2>" + ui.esc(next.lesson.title) + "</h2>" +
        "<p class=\"next-when\">" + ui.dateTime(next.lesson.startsAt) + " (Türkiye saati) · " + next.lesson.durationMinutes + " dk</p>" +
        "<p class=\"countdown\" data-countdown=\"" + ui.esc(next.lesson.startsAt) + "\">" + ui.countdown(Date.parse(next.lesson.startsAt) - now.getTime()) + "</p>" +
        "<p class=\"muted\">" + ui.esc(teacher.name) + " · " + ui.seatsLabel(next.lesson) + " · " + ui.esc(child ? child.name : "") + "</p>" +
        (teacher.meetUrl ? ui.joinButton(next.lesson, teacher.meetUrl) + "<p class=\"muted small\">Ders linki</p>" + ui.copyLink(teacher.meetUrl) : ui.notice("Hocanın ders linki yok.", "warn")) +
        (Date.parse(next.lesson.startsAt) > now.getTime() ? "<p class=\"next-cancel\"><a href=\"#iptal-" + ui.esc(next.booking.id) + "\">Bu dersi iptal et</a>" + moveLink(next) + "</p>" : "") +
        "</section>";
    }

    function moveLink(row) {
      if (row.lesson.capacity === 1) return "";
      if (!rules.isRefundable(row.lesson, now)) return "<span class=\"move-off\" data-test=\"ertele-pasif\" aria-disabled=\"true\">Başka saate al (" + rules.CANCEL_HOURS + " saatten az kaldı)</span>";
      return "<a href=\"#ertele-" + ui.esc(row.booking.id) + "\" data-test=\"ertele\">Başka saate al</a>";
    }

    function upcomingRow(row) {
      const teacher = teacherOf(row.lesson);
      return "<li class=\"booking\" data-booking=\"" + ui.esc(row.booking.id) + "\"><div><p class=\"booking-when\">" + ui.dateTime(row.lesson.startsAt) + "</p>" +
        "<p><strong>" + ui.esc(row.lesson.title) + "</strong> · " + ui.seatsLabel(row.lesson) + " · " + ui.esc(teacher.name) + "</p><p class=\"muted\">" + ui.esc(row.child ? row.child.name : "") + "</p></div>" +
        "<div class=\"actions\">" + (row.lesson.capacity === 1 ? "" : rules.isRefundable(row.lesson, now)
          ? ui.button("Başka saate al", { href: "#ertele-" + row.booking.id, kind: "ghost btn-small", "data-test": "ertele" })
          : ui.button("Başka saate al", { kind: "ghost btn-small", disabled: "", title: "Derse " + rules.CANCEL_HOURS + " saatten az kaldı", "data-test": "ertele-pasif" })) +
        ui.button("İptal", { href: "#iptal-" + row.booking.id, kind: "ghost btn-small" }) + "</div></li>";
    }

    function pastRow(row) {
      let status = "Ders yapıldı";
      let tone = "";
      if (row.booking.cancelled) {
        status = row.booking.cancelled.by === "hoca" ? "Hoca iptal etti, kredi geri geldi" : row.booking.cancelled.refunded ? "İptal ettiniz, kredi geri geldi" : "Geç iptal, kredi yandı";
        tone = row.booking.cancelled.refunded ? "ok" : "warn";
      } else if (row.lesson.cancelledAt) status = "Ders iptal edildi";
      else if (row.booking.attended === true) {
        status = "Geldi";
        tone = "ok";
      } else if (row.booking.attended === false) {
        status = "Gelmedi, kredi geri gelmez";
        tone = "warn";
      }
      return "<li class=\"booking is-past\"><div><p class=\"booking-when\">" + ui.dateTime(row.lesson.startsAt) + "</p><p>" + ui.esc(row.lesson.title) + " · " + ui.esc(row.child ? row.child.name : "") + "</p></div>" +
        "<p class=\"status status-" + (tone || "plain") + "\">" + status + "</p></li>";
    }

    const credit = ui.card(
      "<div class=\"credit-head\"><div><p class=\"muted\">Kalan kredi</p><p class=\"credit-big\" data-test=\"bakiye\">" + view.balance + "</p></div>" +
      "<div>" + (view.expiresAt ? "<p class=\"muted\">En yakın bitiş</p><p>" + ui.date(view.expiresAt) + " (" + view.daysLeft + " gün)</p>" : "<p class=\"muted\">Paketiniz yok</p>") + "</div></div>" +
      (rules.reservedCredits(state, parent.id) ? "<p class=\"muted small\" data-test=\"ayrilmis-derslerim\">Ayrılmış " + rules.reservedCredits(state, parent.id) + " kredi: hoca onayı bekleyen talep. <a href=\"#talep\">Talepler</a></p>" : "") +
      (view.endingSoon ? ui.notice("Paketinizin bitmesine " + view.daysLeft + " gün kaldı. Kalan krediniz o gün yanar.", "warn") : "") +
      App.shell.renewButton(parent.id, view, "ghost btn-small"),
      "credit-card",
    );

    main.innerHTML = ui.pageHead("Derslerim", parent.name ? "Merhaba " + parent.name + "." : parent.email) +
      "<div class=\"help-row\">" + ui.infoLine("Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.") +
        ui.hint("Bağlanamazsanız önce saati kontrol edin: saatler Türkiye saatidir. Sonra tarayıcınızı ve Meet'i deneyin. Ayrıntı Yardım sayfasında.") + "</div>" +
      "<div class=\"split\"><div>" + nextCard() + "</div><div>" + credit + "</div></div>" +
      App.nextStepUi.card(parent.id) +
      App.levelUi.progressCard(parent.id) +
      "<p>" + ui.button("Hocadan ders iste", { href: "#talep", kind: "ghost" }) + "</p>" +
      (preRows ? "<section class=\"block\"><h2>Ön kayıtlarınız</h2><ul class=\"bookings\" data-test=\"on-kayitlarim\">" + preRows + "</ul></section>" : "") +
      (enrolled ? "<section class=\"block\"><h2>Kurslarım</h2><ul class=\"bookings\" data-test=\"kurslarim\">" + enrolled + "</ul></section>" : "") +
      (upcoming.length ? "<section class=\"block\"><h2>Diğer yaklaşan dersler</h2><ul class=\"bookings\">" + upcoming.map(upcomingRow).join("") + "</ul></section>" : "") +
      (rest.length ? "<section class=\"block\"><h2>Geçmiş ve iptal</h2><ul class=\"bookings\">" + rest.map(pastRow).join("") + "</ul></section>" : "");
  },
});
