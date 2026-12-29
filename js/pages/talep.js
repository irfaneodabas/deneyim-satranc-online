globalThis.App = globalThis.App || {};

globalThis.App.requestUi = (function () {
  const App = globalThis.App;
  const STATUS = { bekliyor: "Hoca onayı bekliyor", onaylandi: "Onaylandı", reddedildi: "Reddedildi", "zaman-asimi": "24 saatte cevap gelmedi, düştü" };
  const KIND = { birebir: "Bire bir", grup: "Küçük grup" };
  const TOPIC = { acilislar: "Açılışlar", taktik: "Taktik", "orta-oyun": "Orta oyun", "oyun-sonu": "Oyun sonu", turnuva: "Turnuva hazırlığı", "hoca-karar": "Hoca karar versin" };

  function rangesText(availability) {
    const days = App.courseUi.DAYS;
    return availability.slots.map((slot) => slot.days.map((day) => days[day]).join(", ") + " " + slot.startTime + "-" + slot.endTime).join(" · ");
  }

  return { STATUS, KIND, TOPIC, rangesText };
})();

(function () {
  const App = globalThis.App;
  const pick = { teacherId: null, error: null, sent: null, step: "saat", day: null, startsAt: null, topic: null, kind: null };
  function restart() {
    pick.sent = null;
    pick.step = "saat";
    pick.day = null;
    pick.startsAt = null;
    pick.topic = null;
    pick.kind = null;
  }
  globalThis.addEventListener("hashchange", restart);

  App.router.register({
    name: "talep",
    role: "veli",
    menu: "talep",
    title: "Ders iste",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const r = App.requestUi;
      const parent = App.auth.currentParent();
      const back = "<p class=\"back\"><a href=\"#dersler\">Derslere dön</a></p>";
      const head = ui.pageHead("Ders iste", "Hocanın uygun saatinden seçin. Hoca onaylarsa ders açılır.");
      if (!parent || !rules.isComplete(App.store.state(), parent.id)) {
        main.setAttribute("data-state", "talep:giris-yok");
        main.innerHTML = back + head + ui.empty("Giriş yapın", "Ders istemek için e-postanızla giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
        return;
      }
      const state = App.store.state();
      const now = App.store.now();
      const offering = state.teachers.filter((teacher) => {
        const kinds = rules.availabilityOf(state, teacher.id).kinds;
        return rules.availabilityOf(state, teacher.id).slots.length && (kinds.indexOf("birebir") !== -1 || kinds.indexOf("grup") !== -1);
      });
      const mine = (state.requests || []).filter((item) => item.parentId === parent.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const reserved = rules.reservedCredits(state, parent.id);
      const available = rules.balance(state, parent.id, now);
      const creditLine = "<p class=\"credit-line\" data-test=\"talep-kredi\">Kullanılabilir <strong>" + available + " kredi</strong> · Ayrılmış <strong data-test=\"ayrilmis\">" + reserved + " kredi</strong></p>";

      function requestRow(item) {
        const teacher = state.teachers.find((entry) => entry.id === item.teacherId);
        const tone = item.status === "onaylandi" ? "ok" : item.status === "bekliyor" ? "" : " badge-full";
        const booking = item.lessonId ? state.bookings.find((entry) => entry.lessonId === item.lessonId && entry.parentId === parent.id) : null;
        return "<li class=\"request\" data-request=\"" + ui.esc(item.id) + "\" data-status=\"" + ui.esc(item.status) + "\"><div>" +
          "<p class=\"booking-when\">" + ui.dateTime(item.startsAt) + "</p>" +
          "<p><strong>" + ui.esc(r.KIND[item.kind]) + "</strong> · " + ui.esc(r.TOPIC[item.topic || "hoca-karar"]) + " · " + ui.esc(teacher ? teacher.name : "") + " · " + item.credits + " kredi</p>" +
          "<p><span class=\"badge" + (tone === "ok" ? " badge-ok" : tone) + "\">" + ui.esc(r.STATUS[item.status]) + "</span></p>" +
          (item.status === "bekliyor" ? "<p class=\"muted small\">Son cevap: " + ui.dateTime(item.expiresAt) + ". Cevap gelmezse kredi geri gelir.</p>" : "") +
          (item.status === "reddedildi" || item.status === "zaman-asimi" ? "<p class=\"muted small\">" + item.credits + " kredi geri geldi.</p>" : "") +
          (booking ? "<p><a href=\"#onay-" + ui.esc(booking.id) + "\">Ders ayrıntısı</a></p>" : "") + "</div></li>";
      }

      const list = mine.length ? "<section class=\"block\"><h2>Talepleriniz</h2><ul class=\"requests\">" + mine.map(requestRow).join("") + "</ul></section>" : "";

      if (!offering.length) {
        main.setAttribute("data-state", "talep:bos");
        main.innerHTML = back + head + creditLine + ui.empty("Uygun hoca yok", "Hocalar uygun saatlerini girince burada görünür.", ui.button("Derslere bak", { href: "#dersler" })) + list;
        return;
      }
      if (!pick.teacherId || !offering.some((teacher) => teacher.id === pick.teacherId)) pick.teacherId = offering[0].id;
      const teacher = offering.find((item) => item.id === pick.teacherId);
      const availability = rules.availabilityOf(state, teacher.id);
      const slots = rules.requestSlots(state, teacher.id, now, 7);
      const days = new Map();
      slots.forEach((iso) => {
        const day = rules.istanbulDay(iso);
        if (!days.has(day)) days.set(day, []);
        days.get(day).push(iso);
      });
      const kinds = rules.REQUEST_KINDS.filter((kind) => availability.kinds.indexOf(kind) !== -1);
      const sent = pick.sent ? mine.find((item) => item.id === pick.sent) : null;
      const steps = ui.steps(["saat", "konu", "tur"], sent ? "tur" : pick.step, {});

      if (sent) {
        main.setAttribute("data-state", sent.status === "bekliyor" ? "talep:gonderildi" : "talep:" + sent.status);
        main.innerHTML = back + steps + head + creditLine +
          "<div class=\"success\" data-test=\"talep-gonderildi\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Talep gönderildi</p>" +
          "<p class=\"muted\">" + sent.credits + " kredi ayrıldı. Hoca " + rules.REQUEST_HOURS + " saat içinde cevap verir. Onaylarsa kredi düşer, reddederse ya da cevap gelmezse geri gelir.</p></div></div>" +
          "<div class=\"actions\">" + ui.button("Başka saat iste", { id: "request-more", kind: "ghost" }) + ui.button("Bildirimler", { href: "#bildirimler" }) + "</div>" + list;
        main.querySelector("#request-more").addEventListener("click", () => {
          restart();
          App.router.render();
        });
        return;
      }

      if (pick.startsAt && slots.indexOf(pick.startsAt) === -1) pick.startsAt = null;
      if (pick.startsAt) pick.day = rules.istanbulDay(pick.startsAt);
      if (!pick.day || !days.has(pick.day)) pick.day = days.size ? days.keys().next().value : null;
      if (!pick.startsAt) pick.step = "saat";
      if (!pick.kind || kinds.indexOf(pick.kind) === -1) pick.kind = kinds[0];
      const reasons = {
        saat: "Bir saat seçin.",
        konu: "Bir konu seçin.",
        aralik: "Bu saat hocanın uygun aralığında değil.",
        cakisma: "Bu saat dolu. Başka bir saat seçin.",
        kredi: "Krediniz yetmiyor. Önce paket alın.",
        tur: "Hoca bu ders türünü vermiyor.",
        gecmis: "Bu saat geçti.",
      };
      const error = pick.error;
      const radio = (name, value, label, extra) => "<label class=\"slot" + (extra || "") + "\"><input type=\"radio\" name=\"" + name + "\" value=\"" + ui.esc(value) + "\"" + (pick[name] === value ? " checked" : "") + "><span>" + label + "</span></label>";
      const back2 = ui.button("Geri", { id: "request-back", kind: "ghost" });
      let inner = "";
      if (pick.step === "saat") {
        const short = (day) => new Intl.DateTimeFormat("tr-TR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
        const dayBlocks = days.size
          ? "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Gün</legend><div class=\"slots\" data-test=\"talep-gunler\">" + Array.from(days.keys()).map((day) => radio("day", day, ui.esc(short(day)))).join("") + "</div></fieldset>" +
            "<p class=\"slot-day-title\">" + ui.dayLabel(pick.day) + " saatleri</p>" +
            rules.slotGroups(days.get(pick.day)).map((group) => "<fieldset class=\"slot-day slot-group\" data-slot-group=\"" + group.id + "\"><legend>" + ui.esc(group.label) + "</legend><div class=\"slots\">" + group.slots.map((iso) => radio("startsAt", iso, ui.time(iso))).join("") + "</div></fieldset>").join("")
          : "";
        inner = (offering.length > 1 ? ui.field("Hoca", "<select name=\"teacherId\" id=\"request-teacher\">" + offering.map((item) => "<option value=\"" + ui.esc(item.id) + "\"" + (item.id === teacher.id ? " selected" : "") + ">" + ui.esc(item.name) + "</option>").join("") + "</select>") : "<p data-test=\"talep-hoca\"><strong>" + ui.esc(teacher.name) + "</strong></p>") +
          ui.infoLine("Uygun saatleri: " + r.rangesText(availability) + " (Türkiye saati)") +
          (dayBlocks || ui.empty("Bu hafta boş saat yok", "Başka bir hoca seçin.")) +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          "<div class=\"submit-row\">" + ui.button("İleri", { type: "submit", id: "request-next" }) + "</div>";
      } else if (pick.step === "konu") {
        inner = "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Konu</legend><div class=\"topic-grid\" data-test=\"talep-konular\">" +
          rules.REQUEST_TOPICS.map((topic) => radio("topic", topic, ui.esc(r.TOPIC[topic]), " slot-big")).join("") + "</div></fieldset>" +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          "<div class=\"submit-row submit-pair\">" + back2 + ui.button("İleri", { type: "submit", id: "request-next" }) + "</div>";
      } else {
        inner = "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Ders türü</legend><div class=\"topic-grid\">" +
          kinds.map((kind) => radio("kind", kind, ui.esc(r.KIND[kind]) + "<small>" + rules.requestCost(kind) + " kredi</small>", " slot-big slot-kind")).join("") + "</div></fieldset>" +
          "<dl class=\"request-summary\" data-test=\"talep-ozet\"><div><dt>Saat</dt><dd>" + ui.dateTime(pick.startsAt) + "</dd></div>" +
          "<div><dt>Konu</dt><dd data-test=\"ozet-konu\">" + ui.esc(r.TOPIC[pick.topic]) + "</dd></div><div><dt>Tür</dt><dd data-test=\"ozet-tur\">" + ui.esc(r.KIND[pick.kind]) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd data-test=\"ozet-kredi\">" + rules.requestCost(pick.kind) + " kredi</dd></div></dl>" +
          "<p class=\"muted small\">Hoca " + rules.REQUEST_HOURS + " saat içinde onaylarsa ders açılır.</p>" +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          (error === "kredi" ? "<p>" + ui.button("Paket al", { href: "#magaza-kredi", kind: "ghost" }) + "</p>" : "") +
          "<div class=\"submit-row submit-pair\">" + back2 + ui.button("Talep gönder", { type: "submit", id: "request-submit" }) + "</div>";
      }
      main.setAttribute("data-state", error ? "talep:hata" : mine.some((item) => item.status === "bekliyor") ? "talep:bekliyor" : "talep:form");
      const stepHead = ui.pageHead({ saat: "Ne zaman olsun?", konu: "Derste ne çalışılsın?", tur: "Bire bir mi, grup mu?" }[pick.step], null);
      main.innerHTML = steps + stepHead + (pick.step === "tur" ? creditLine : "") +
        "<form id=\"request-form\" class=\"request-form\" data-step=\"" + pick.step + "\" novalidate>" + inner + "</form>" + list;
      pick.error = null;
      const form = main.querySelector("#request-form");
      form.addEventListener("change", (event) => {
        if (event.target.name === "day") {
          pick.day = event.target.value;
          pick.startsAt = null;
          App.router.render();
          return;
        }
        if (["startsAt", "topic", "kind"].indexOf(event.target.name) === -1) return;
        pick[event.target.name] = event.target.value;
        main.setAttribute("data-state", "talep:form");
        main.querySelector("#request-error").textContent = "";
        if (event.target.name === "kind") {
          main.querySelector("[data-test=ozet-tur]").textContent = r.KIND[pick.kind];
          main.querySelector("[data-test=ozet-kredi]").textContent = rules.requestCost(pick.kind) + " kredi";
        }
      });
      const teacherSelect = main.querySelector("#request-teacher");
      if (teacherSelect) teacherSelect.addEventListener("change", (event) => {
        pick.teacherId = event.target.value;
        pick.day = null;
        pick.startsAt = null;
        App.router.render();
      });
      const backButton = main.querySelector("#request-back");
      if (backButton) backButton.addEventListener("click", () => {
        pick.step = pick.step === "tur" ? "konu" : "saat";
        App.router.render();
      });
      const saatReasons = ["saat", "aralik", "cakisma", "gecmis"];
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (pick.step === "saat") {
          if (!pick.startsAt) pick.error = "saat";
          else pick.step = "konu";
          App.router.render();
          return;
        }
        if (pick.step === "konu") {
          if (!pick.topic) pick.error = "konu";
          else pick.step = "tur";
          App.router.render();
          return;
        }
        const children = App.store.state().children.filter((child) => child.parentId === parent.id);
        const result = rules.requestLesson(App.store.state(), { parentId: parent.id, childId: children[0].id, teacherId: teacher.id, startsAt: pick.startsAt, kind: pick.kind, topic: pick.topic }, App.store.now());
        if (!result.ok) {
          pick.error = result.reason;
          if (saatReasons.indexOf(result.reason) !== -1) {
            pick.step = "saat";
            pick.startsAt = null;
          }
          App.router.render();
          return;
        }
        App.store.save(result.state);
        restart();
        pick.sent = result.request.id;
        ui.toast("Talep gönderildi, " + result.request.credits + " kredi ayrıldı.");
        App.router.render();
      });
    },
  });
})();
