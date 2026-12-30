globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  const levelLabels = {
    hic: ["Hiç oynamadı", "Taşları yeni tanıyacak"],
    taslar: ["Taşları tanıyor", "Nasıl gittiklerini biliyor"],
    oyun: ["Oyun oynuyor", "Kuralları biliyor, oyunu bitirebiliyor"],
    bilmiyorum: ["Emin değilim", "Antrenör telefonda sorar"],
  };

  const tournamentLabels = { evet: "Evet", hayir: "Hayır" };
  const ukdLabels = { yok: "Yok", var: "Var", bilmiyorum: "Bilmiyorum" };

  function levelCards() {
    const ui = App.ui;
    return "<fieldset class=\"slot-day mvp-levels\" data-test=\"soru-level\"><legend>Çocuğunuz satrançta nerede?</legend><div class=\"slots\">" +
      App.rules.APPLY_LEVELS.map((id) => "<label class=\"slot\"><input type=\"radio\" name=\"level\" value=\"" + id + "\"><span><strong>" + ui.esc(levelLabels[id][0]) + "</strong><small>" + ui.esc(levelLabels[id][1]) + "</small></span></label>").join("") +
      "</div></fieldset>";
  }

  function month(group) {
    const ui = App.ui;
    return "<section class=\"card\" data-test=\"ilk-ay\"><h2>Yeni başlayan ilk ayda ne öğrenir?</h2><ol class=\"mvp-weeks\">" +
      group.firstMonth.map((topic, index) => "<li><span>" + (index + 1) + ". hafta</span><strong>" + ui.esc(topic) + "</strong></li>").join("") + "</ol>" +
      "<p class=\"mvp-goal\">" + ui.esc(group.firstMonthGoal) + "</p><p>" + ui.draftTag("Taslak, Fatih Hoca onaylayacak") + "</p></section>";
  }

  const formatLabels = {
    grup: "Grup",
    birebir: "Bire bir",
  };

  const messages = {
    ad: "Adınızı ve soyadınızı yazın.",
    telefon: "05xx ile başlayan cep telefonu yazın.",
    dogum: "Çocuğunuzun doğum yılını seçin.",
    seviye: "Çocuğunuzun seviyesini seçin.",
    sehir: "Şehir adı çok uzun.",
    ukdPuan: "UKD puanını yalnız rakamla yazın.",
    tur: "Grup ya da bire bir seçin.",
  };

  function hero() {
    const ui = App.ui;
    const calm = App.router.calmMotion();
    return "<section class=\"mvp-hero\"><h1>Online satranç dersi</h1>" +
      "<p class=\"lead\">Haftada bir canlı ders, evinizden.</p>" +
      "<figure class=\"mvp-film\"><video src=\"media/ekrandan-tahtaya.mp4\" poster=\"media/ekrandan-tahtaya.jpg\" muted loop playsinline preload=\"metadata\"" + (calm ? "" : " autoplay") +
      " aria-label=\"Satranç tahtasının başında gülümseyen çocuk\"></video></figure>" +
      "<ul class=\"mvp-ticks\" data-test=\"guven\">" + App.data.club.trust.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul></section>";
  }

  function steps(group) {
    const items = [
      ["Ön başvuru yaparsınız", "2 dakika sürer."],
      ["Sizi ararız, tanışırız", "Antrenör bir iş günü içinde arar. Görüşme ücretsiz."],
      ["Grup kurulunca ödersiniz", "Grup en az " + group.minSize + " çocukla başlar. Ödeme linki o zaman gelir."],
    ];
    return "<section class=\"card\"><h2>Nasıl işler?</h2><ol class=\"mvp-steps\">" +
      items.map(([title, text]) => "<li><strong>" + title + "</strong><span>" + text + "</span></li>").join("") + "</ol></section>";
  }

  App.router.register({
    name: "ana",
    role: "genel",
    title: "Online satranç dersi",
    render(main) {
      const ui = App.ui;
      const group = App.data.firstGroup;
      main.setAttribute("data-state", "ana");
      main.innerHTML = hero() +
        "<section class=\"mvp-block\"><h2>Gruplar</h2>" + App.groupUi.price() + App.groupUi.levels() +
        "<div class=\"actions\">" + ui.button("Ön başvuru yap", { href: "#basvuru", "data-test": "basvur" }) + ui.button("Önce ücretsiz seviye tespiti", { href: "#seviye", kind: "ghost", "data-test": "seviye-git" }) + "</div>" +
        "<p class=\"mvp-quiet\" data-test=\"odeme-yok\">Kart istenmez. Şimdi ödeme yok.</p></section>" +
        "<div class=\"mvp-grid\"><div class=\"mvp-side\">" + steps(group) + "</div>" +
        "<div class=\"mvp-side\">" + month(group) +
        ui.card(
          "<h2>Bire bir ders</h2><p>Bire bir isterseniz formda işaretleyin. Sizi arar, gün ve saati birlikte belirleriz.</p>" +
          ui.button("Bire bir için başvur", { href: "#basvuru", kind: "ghost", "data-test": "birebir" }),
        ) +
        "</div></div>";
      main.querySelector("[data-test=birebir]").addEventListener("click", () => {
        App.store.setSession({ applyFormat: "birebir" });
      });
      main.querySelector("[data-test=basvur]").addEventListener("click", () => {
        App.store.setSession({ applyFormat: "grup", applyGroup: null });
      });
      App.groupUi.bind(main);
    },
  });

  function choice(name, legend, options, chosen) {
    const ui = App.ui;
    return "<fieldset class=\"slot-day\" data-test=\"soru-" + name + "\"><legend>" + ui.esc(legend) + "</legend><div class=\"slots\">" +
      options.map(([value, label]) => "<label class=\"slot slot-wide\"><input type=\"radio\" name=\"" + name + "\" value=\"" + value + "\"" + (value === chosen ? " checked" : "") + "><span>" + ui.esc(label) + "</span></label>").join("") +
      "</div></fieldset>";
  }

  function levelFromTest(profile) {
    if (profile.path === "hic") return "hic";
    return profile.level === "baslangic" ? "taslar" : "oyun";
  }

  function groupSelect(chosen) {
    const ui = App.ui;
    const options = App.data.groupLevels.map((level) => "<optgroup label=\"" + ui.esc(level.name) + "\">" +
      App.data.groups.filter((item) => item.level === level.id).map((item) => "<option value=\"" + item.id + "\"" + (item.id === chosen ? " selected" : "") + ">" + ui.esc(item.day + " " + item.start) + "</option>").join("") + "</optgroup>").join("");
    return "<div data-test=\"grup-sec\">" + ui.field("Hangi grup?", "<select name=\"group\"><option value=\"\">Antrenör önersin</option>" + options + "</select>") + "</div>";
  }

  App.router.register({
    name: "basvuru",
    role: "genel",
    title: "Ön başvuru",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const group = App.data.firstGroup;
      const format = App.store.session().applyFormat === "birebir" ? "birebir" : "grup";
      const years = rules.applyBirthYears(App.store.now());
      const profile = App.levelUi.profile();
      const levelBlock = profile
        ? "<p class=\"mvp-tested\" data-test=\"test-sonucu\">Seviye testi: <strong>" + ui.esc(ui.levelLabel(profile.level)) + "</strong></p>"
        : levelCards();
      main.setAttribute("data-state", "basvuru:form");
      main.innerHTML = "<header class=\"page-head mvp-head\"><h1>Ön başvuru</h1><p class=\"mvp-open\">Kart istenmez · 2 dakika</p></header>" +
        "<div class=\"mvp-form\"><ul class=\"mvp-chips mvp-strip\" data-test=\"grup-ozet\"><li>" + ui.money(group.monthlyKurus) + " / ay</li><li>Haftada 1 ders</li><li>" + group.minSize + "-" + group.maxSize + " çocuk</li></ul>" + ui.card(
          "<form id=\"apply-form\" novalidate>" +
          ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" required>") +
          ui.field("Cep telefonu", "<input name=\"phone\" type=\"tel\" autocomplete=\"tel\" inputmode=\"tel\" placeholder=\"05xx xxx xx xx\" required>") +
          ui.field("Çocuğunuzun doğum yılı", "<select name=\"birthYear\" required><option value=\"\">Seçin</option>" +
            years.map((year) => "<option value=\"" + year + "\">" + year + "</option>").join("") + "</select>") +
          levelBlock +
          "<div class=\"mvp-two\">" + choice("format", "Ders türü", rules.APPLY_FORMATS.map((id) => [id, formatLabels[id]]), format) + "</div>" +
          groupSelect(App.store.session().applyGroup || "") +
          ui.field("Şehir (isteğe bağlı)", "<input name=\"city\" autocomplete=\"address-level2\" maxlength=\"40\">") +
          "<div class=\"mvp-two\">" + choice("tournament", "Turnuvaya katıldı mı? (isteğe bağlı)", rules.APPLY_TOURNAMENT.map((id) => [id, tournamentLabels[id]]), null) + "</div>" +
          "<div data-test=\"ukd\" hidden><div class=\"mvp-three\">" + choice("ukd", "UKD puanı var mı?", rules.APPLY_UKD.map((id) => [id, ukdLabels[id]]), null) + "</div>" +
          "<div data-test=\"ukd-puan\" hidden>" + ui.field("UKD puanı", "<input name=\"ukdRating\" inputmode=\"numeric\" maxlength=\"4\">") + "</div></div>" +
          "<ul class=\"form-error\" id=\"apply-errors\" role=\"alert\"></ul>" +
          "<div class=\"submit-row\">" + ui.button("Başvuruyu gönder", { type: "submit", "data-test": "gonder" }) + "</div>" +
          "<p class=\"mvp-quiet\"><a href=\"#aydinlatma\">Aydınlatma metni</a></p>" +
          "</form>",
        ) + "</div>";
      const groupBox = main.querySelector("[data-test=grup-sec]");
      groupBox.hidden = format !== "grup";
      main.querySelectorAll("[name=format]").forEach((input) => {
        input.addEventListener("change", () => {
          groupBox.hidden = input.value !== "grup";
        });
      });
      const ukdBox = main.querySelector("[data-test=ukd]");
      const ratingBox = main.querySelector("[data-test=ukd-puan]");
      main.querySelectorAll("[name=tournament]").forEach((input) => {
        input.addEventListener("change", () => {
          ukdBox.hidden = input.value !== "evet";
        });
      });
      main.querySelectorAll("[name=ukd]").forEach((input) => {
        input.addEventListener("change", () => {
          ratingBox.hidden = input.value !== "var";
        });
      });
      main.querySelector("#apply-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const values = ui.formValues(event.target);
        const result = rules.checkApplication({
          name: values.name,
          phone: values.phone,
          birthYear: values.birthYear,
          level: profile ? levelFromTest(profile) : values.level || "",
          format: values.format || "",
          group: App.groupUi.byId(values.group) ? App.groupUi.label(App.groupUi.byId(values.group)) : "Antrenör önersin",
          city: values.city || "",
          tournament: values.tournament || "",
          ukd: values.ukd || "",
          ukdRating: values.ukdRating || "",
        }, App.store.now());
        if (!result.ok) {
          main.setAttribute("data-state", "basvuru:red");
          main.querySelector("#apply-errors").innerHTML = result.errors.map((key) => "<li>" + ui.esc(messages[key]) + "</li>").join("");
          return;
        }
        if (profile) result.application.test = ui.levelLabel(profile.level) + (profile.path === "hic" ? "" : ", " + profile.correct + "/" + profile.total);
        const done = () => {
          App.store.setSession({ application: result.application, applyFormat: null, applyGroup: null });
          App.router.go("basvuru-alindi");
        };
        const endpoint = App.data.applyEndpoint;
        if (!endpoint) {
          done();
          return;
        }
        const button = main.querySelector("[data-test=gonder]");
        button.disabled = true;
        button.textContent = "Gönderiliyor";
        globalThis.fetch(endpoint, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(result.application) })
          .then(done, () => {
            button.disabled = false;
            button.textContent = "Başvuruyu gönder";
            main.setAttribute("data-state", "basvuru:gonderilemedi");
            main.querySelector("#apply-errors").innerHTML = "<li>Başvuru gönderilemedi. Yeniden deneyin ya da WhatsApp'tan yazın: " + ui.esc(App.data.club.contact.whatsapp) + "</li>";
          });
      });
    },
  });

  function summary(application) {
    if (application.format === "birebir") return "Bire bir ders";
    if (application.group && application.group !== "Antrenör önersin") return application.group;
    return "Size uygun grubu birlikte konuşacağız";
  }

  App.router.register({
    name: "basvuru-alindi",
    role: "genel",
    title: "Başvurunuz alındı",
    render(main) {
      const ui = App.ui;
      const application = App.store.session().application;
      if (!application) {
        globalThis.location.replace("#basvuru");
        return;
      }
      const group = App.data.firstGroup;
      const c = App.data.club.contact;
      main.setAttribute("data-state", "basvuru:alindi");
      main.innerHTML = "<div class=\"mvp-done\" data-test=\"basvuru-alindi\">" +
        "<h1>Başvurunuz alındı</h1>" +
        "<p class=\"lead\">Bir iş günü içinde sizi arayacağız.</p>" +
        "<ul class=\"mvp-chips mvp-strip\"><li data-test=\"ozet\">" + ui.esc(summary(application)) + "</li><li data-test=\"odeme-yok\">Henüz ödeme yok</li></ul>" +
        "<ol class=\"mvp-steps mvp-track\">" +
        "<li class=\"is-done\"><strong>Başvuru</strong><span>Tamam</span></li>" +
        "<li><strong>Telefonla tanışma</strong><span>Ücretsiz</span></li>" +
        "<li><strong>Ödeme</strong><span>Grup " + group.minSize + " çocukla kurulunca</span></li></ol>" +
        "<div class=\"actions actions-center\">" + ui.button("WhatsApp'tan yazın", { href: c.whatsappHref, kind: "ghost", target: "_blank", rel: "noopener" }) + ui.button("Ana sayfa", { href: "#ana", kind: "ghost" }) + "</div></div>";
    },
  });
})();
