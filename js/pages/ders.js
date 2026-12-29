globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  const reasons = {
    kredi: "Krediniz bu ders için yetmiyor.",
    donem: "Bu ders paket döneminizin izin verdiği tarihten sonra.",
    dolu: "Bu derste boş yer kalmadı.",
    zaten: "Bu çocuk bu derse zaten kayıtlı.",
    basladi: "Bu ders başladı ya da bitti.",
    yok: "Bu ders artık açık değil.",
  };

  function teacherCard(teacher) {
    const ui = App.ui;
    if (!teacher) return "";
    const photo = teacher.photo
      ? "<img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"64\" height=\"64\">"
      : "<span class=\"avatar\" aria-hidden=\"true\">" + ui.esc(teacher.name.slice(0, 1)) + "</span>";
    return "<div class=\"teacher-card\">" + photo + "<div><p class=\"teacher-name\">" + ui.esc(teacher.name) + "</p><p class=\"muted small\">" +
      ui.esc(teacher.title) + (teacher.years ? ", " + teacher.years + " yıl" : "") + "</p></div></div>";
  }

  function cancelLine(lesson) {
    const ui = App.ui;
    const rules = App.rules;
    if (!rules.isRefundable(lesson, App.store.now())) {
      return ui.infoLine("İptal: ücretsiz iptal süresi geçti. İptal ederseniz kredi yanar.");
    }
    return ui.infoLine("Ücretsiz iptal: " + ui.dateTime(rules.freeCancelUntil(lesson)) + " saatine kadar. Sonra iptalde kredi yanar.");
  }

  function bookingBox(state, lesson, teacher) {
    const ui = App.ui;
    const rules = App.rules;
    const now = App.store.now();
    const parent = App.auth.currentParent();
    const cost = rules.creditsOf(lesson);
    const flow = App.store.session().flow;
    const inFlow = flow && flow.kind === "ders" && flow.lessonId === lesson.id;
    const mine = parent ? rules.activeBookings(state, lesson.id).find((item) => item.parentId === parent.id) : null;
    if (mine) {
      return ui.card(
        "<h2>Yeriniz ayrıldı</h2>" +
        ui.notice("Bu derste yeriniz var. Ders linki aşağıda.", "ok") +
        (teacher && teacher.meetUrl ? "<p class=\"muted small\">Ders linki (Google Meet)</p>" + ui.copyLink(teacher.meetUrl) : "") +
        ui.button("Ayırma ayrıntısı", { href: "#onay-" + mine.id, kind: "ghost" }),
        "booking-box",
      );
    }
    const head = "<h2>Yer ayır</h2><dl class=\"facts facts-tight\"><div><dt>Bu ders</dt><dd>" + cost + " kredi</dd></div>" +
      (parent ? "<div><dt>Krediniz</dt><dd>" + ui.creditBadge(rules.balance(state, parent.id, now)) + "</dd></div>" : "") + "</dl>";
    const paid = inFlow && flow.paid ? ui.notice("Krediler yüklendi. Ayırmayı onaylayın.", "ok") : "";
    if (!parent || !rules.isComplete(state, parent.id)) {
      return ui.card(head + cancelLine(lesson) + ui.button("Dersi ayır", { id: "book-start", "data-test": "ayir" }) +
        "<p class=\"muted small\">Ayırırken e-postanızla giriş yaparsınız. Şifre yok.</p>", "booking-box");
    }
    const balance = rules.balance(state, parent.id, now);
    if (balance < cost) {
      return ui.card(head + ui.notice("Krediniz bu ders için yetmiyor. Paket alınca bu derse geri dönersiniz.", "warn") + cancelLine(lesson) +
        ui.button("Paket seç ve ayır", { id: "book-pay", "data-test": "ayir" }), "booking-box");
    }
    const children = state.children.filter((item) => item.parentId === parent.id);
    const childField = children.length > 1
      ? ui.field("Çocuk", "<select name=\"childId\">" + children.map((child) => "<option value=\"" + ui.esc(child.id) + "\">" + ui.esc(child.name) + " (" + child.age + ")</option>").join("") + "</select>")
      : "<input type=\"hidden\" name=\"childId\" value=\"" + ui.esc(children[0].id) + "\"><p class=\"muted small\">Çocuk: " + ui.esc(children[0].name) + "</p>";
    return ui.card(
      head + paid +
      "<form id=\"book-form\" novalidate>" + childField + cancelLine(lesson) +
      "<p class=\"form-error\" id=\"book-error\" role=\"alert\"></p>" +
      ui.button("Dersi ayır (" + cost + " kredi)", { type: "submit", id: "book-submit", "data-test": "ayir" }) + "</form>",
      "booking-box",
    );
  }

  App.router.register({
    name: "ders-:id",
    role: "genel",
    menu: "dersler",
    title: "Ders",
    sample(state) {
      const first = state.lessons.find((item) => !item.cancelledAt && Date.parse(item.startsAt) > App.store.now().getTime());
      return first ? first.id : null;
    },
    render(main, id) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      const lesson = state.lessons.find((item) => item.id === id);
      if (!lesson) {
        main.innerHTML = ui.empty("Ders bulunamadı", "Bu ders silinmiş ya da hiç açılmamış.", ui.button("Derslere dön", { href: "#dersler" }));
        return;
      }
      const teacher = state.teachers.find((item) => item.id === lesson.teacherId);
      const left = rules.seatsLeft(state, lesson);
      const closed = lesson.cancelledAt || Date.parse(lesson.startsAt) <= App.store.now().getTime();
      const flow = App.store.session().flow;
      const inFlow = flow && flow.kind === "ders" && flow.lessonId === lesson.id;
      main.innerHTML =
        "<p class=\"back\"><a href=\"#dersler\">Derslere dön</a></p>" +
        (closed ? "" : App.shell.stepper(inFlow && (flow.paid || (flow.needsLogin && App.auth.currentParent())) ? "onay" : "ders", lesson.id)) +
        ui.pageHead(lesson.title, ui.dateTime(lesson.startsAt) + " (Türkiye saati)") +
        "<div class=\"split\"><div>" +
        ui.card(
          teacherCard(teacher) +
          "<dl class=\"facts\">" +
          "<div><dt>Seviye</dt><dd>" + ui.levelLabel(lesson.level) + "</dd></div>" +
          "<div><dt>Süre</dt><dd>" + lesson.durationMinutes + " dakika</dd></div>" +
          "<div><dt>Ders türü</dt><dd data-test=\"tur\">" + ui.seatsLabel(lesson) + "</dd></div>" +
          "<div><dt>Boş yer</dt><dd>" + (lesson.capacity === 1 ? (left ? "Tek çocuk, boş" : "Dolu") : left + " / " + lesson.capacity) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd>" + rules.creditsOf(lesson) + " kredi</dd></div>" +
          "<div><dt>Nerede</dt><dd>Online, Google Meet</dd></div></dl>" +
          "<div class=\"help-row\">" + ui.infoLine("Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.") +
          ui.hint("Kredi paketle gelir ve " + rules.PERIOD_DAYS + " gün geçerlidir. Ayırdığınızda dersin kredisi düşer. Ayrıntı Yardım ve Mağaza sayfasında.") + "</div>",
        ) +
        "</div><div>" +
        (closed ? ui.card(ui.notice(lesson.cancelledAt ? "Bu ders iptal edildi." : "Bu ders başladı ya da bitti.", "warn") + ui.button("Diğer derslere bak", { href: "#dersler" })) : bookingBox(state, lesson, teacher)) +
        "</div></div>";

      const start = main.querySelector("#book-start");
      if (start) {
        start.addEventListener("click", () => {
          App.store.track("ayirma_basladi");
          App.shell.startFlow({ kind: "ders", lessonId: lesson.id, needsLogin: true, paid: false, planId: null, returnTo: "ders-" + lesson.id });
          App.router.go("giris");
        });
      }
      const pay = main.querySelector("#book-pay");
      if (pay) {
        pay.addEventListener("click", () => {
          const current = App.store.session().flow;
          const keep = current && current.kind === "ders" && current.lessonId === lesson.id;
          if (!keep) App.store.track("ayirma_basladi");
          const planId = (keep && current.planId) || App.shell.recommendedPlanId();
          App.shell.startFlow({ kind: "ders", lessonId: lesson.id, needsLogin: keep ? current.needsLogin : false, paid: false, planId, returnTo: "ders-" + lesson.id });
          App.router.go("odeme-" + planId);
        });
      }
      const form = main.querySelector("#book-form");
      if (form) {
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const parent = App.auth.currentParent();
          const running = App.store.session().flow;
          if (!running || running.kind !== "ders" || running.lessonId !== lesson.id) App.store.track("ayirma_basladi");
          const result = rules.book(App.store.state(), { parentId: parent.id, childId: ui.formValues(form).childId, lessonId: lesson.id }, App.store.now());
          if (!result.ok) {
            main.querySelector("#book-error").textContent = reasons[result.reason] || "Ayırma yapılamadı.";
            return;
          }
          App.store.save(result.state);
          App.store.track("ayirma_bitti");
          App.store.setSession({ lastFlow: { bookingId: result.booking.id, steps: App.shell.flowSteps(lesson.id) } });
          App.shell.endFlow();
          App.router.go("onay-" + result.booking.id);
        });
      }
    },
  });
})();
