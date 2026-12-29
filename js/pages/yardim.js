globalThis.App = globalThis.App || {};

globalThis.App.startWizard = { step: 0, answers: {} };

globalThis.App.router.register({
  name: "yardim",
  role: "genel",
  title: "Yardım",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const c = App.data.club.contact;

    const wizard = App.startWizard;
    const QUESTIONS = [
      { key: "age", ask: "Çocuğunuz kaç yaşında?", options: rules.START_AGES.map((band) => [band, band + " yaş"]) },
      { key: "history", ask: "Daha önce satranç oynadı mı?", options: [["hic", "Hiç oynamadı"], ["biraz", "Biraz biliyor"], ["kulup", "Kulüpte oynuyor"]] },
      { key: "format", ask: "Grup mu, bire bir mi?", options: [["grup", "Grup dersi"], ["birebir", "Bire bir ders"], ["bilmiyorum", "Bilmiyorum"]] },
    ];

    function benefitLine(id) {
      const found = (App.whyOnline || []).find((item) => item.id === id);
      return found ? "<p class=\"wizard-benefit\" data-test=\"sihirbaz-fayda\"><strong>" + ui.esc(found.title) + ":</strong> " + ui.esc(found.text) + "</p>" : "";
    }

    function wizardHtml() {
      const dots = "<ol class=\"wizard-dots\" aria-hidden=\"true\">" + QUESTIONS.map((q, index) => "<li class=\"" + (index < wizard.step ? "is-done" : index === wizard.step ? "is-now" : "") + "\"></li>").join("") + "</ol>";
      if (wizard.step >= QUESTIONS.length) {
        const pick = rules.recommendStart(wizard.answers);
        if (pick.ok) {
          return "<section class=\"wizard\" id=\"sihirbaz\" data-test=\"sihirbaz\" data-step=\"sonuc\">" + "<p class=\"wizard-count\">Önerimiz</p>" + dots +
            "<div class=\"wizard-result\" data-test=\"sihirbaz-sonuc\" data-target=\"" + ui.esc(pick.target) + "\"><p class=\"wizard-pick\">" + ui.esc(pick.title) + "</p>" +
            "<p data-test=\"sihirbaz-neden\">" + ui.esc(pick.reason) + "</p>" + benefitLine(pick.benefit) +
            ui.button(pick.label, { href: "#" + pick.route, id: "wizard-go", "data-test": "sihirbaz-git" }) + "</div>" +
            "<p class=\"wizard-foot\"><button type=\"button\" class=\"link\" id=\"wizard-back\">Geri</button><button type=\"button\" class=\"link\" id=\"wizard-reset\">Baştan başla</button></p></section>";
        }
        wizard.step = 0;
      }
      const q = QUESTIONS[wizard.step];
      return "<section class=\"wizard\" id=\"sihirbaz\" data-test=\"sihirbaz\" data-step=\"" + (wizard.step + 1) + "\">" +
        "<p class=\"wizard-count\" data-test=\"sihirbaz-adim\">Soru " + (wizard.step + 1) + "/" + QUESTIONS.length + "</p>" + dots +
        "<h3 class=\"wizard-ask\">" + ui.esc(q.ask) + "</h3><div class=\"wizard-options\" role=\"group\" aria-label=\"" + ui.esc(q.ask) + "\">" +
        q.options.map((option) => "<button type=\"button\" class=\"wizard-option" + (wizard.answers[q.key] === option[0] ? " is-on" : "") + "\" data-answer=\"" + option[0] + "\" aria-pressed=\"" + (wizard.answers[q.key] === option[0]) + "\">" + ui.esc(option[1]) + "</button>").join("") +
        "</div>" + (wizard.step > 0 ? "<p class=\"wizard-foot\"><button type=\"button\" class=\"link\" id=\"wizard-back\">Geri</button></p>" : "") + "</section>";
    }

    const steps = [
      { icon: "icon-card", title: "Paket alın", text: "Kredi paketi " + rules.PERIOD_DAYS + " gün geçerli.", action: ["Paketlere bak", "#magaza-kredi"] },
      { icon: "icon-calendar", title: "Ders ayırın", text: "Grup dersi " + rules.GROUP_CREDITS + ", bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.", action: ["Derslere bak", "#dersler"] },
      { icon: "icon-video", title: "Derse katılın", text: "Ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce Derslerim'de Derse katıl düğmesi açılır.", action: ["Derslerim", "#derslerim"] },
    ].map((step, index) =>
      "<li class=\"how-step\"><span class=\"how-icon " + step.icon + "\" aria-hidden=\"true\"></span><p class=\"how-num\">" + (index + 1) + "</p>" +
      "<p class=\"how-title\">" + ui.esc(step.title) + "</p><p class=\"muted small\">" + ui.esc(step.text) + "</p>" +
      ui.button(step.action[0], { href: step.action[1], kind: "ghost", "data-test": "kart-eylem" }) + "</li>").join("");

    const topics = [
      {
        id: "kredi",
        q: "Kredi nedir?",
        action: ["Paketlere bak", "#magaza-kredi"],
        a: [
          "Kredi, ders ayırmak için kullandığınız birimdir.",
          "Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredidir.",
          "Kredi paketle gelir ve " + rules.PERIOD_DAYS + " gün geçerlidir. Süre bitince kalan kredi yanar.",
          "Bitişten " + rules.RENEW_WARNING_DAYS + " gün önce hatırlatma e-postası gelir.",
        ],
      },
      {
        id: "iptal",
        q: "Nasıl iptal ederim?",
        action: ["Derslerim'e git", "#derslerim"],
        a: [
          "Derslerim sayfasında dersin yanındaki İptal'e basın.",
          "Derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken iptal ederseniz kredi geri gelir.",
          "Daha geç iptal ederseniz kredi yanar. Derse gelmezseniz de kredi geri gelmez.",
          "Hoca dersi iptal ederse herkesin kredisi geri gelir ve size e-posta gider.",
        ],
      },
      {
        id: "katil",
        q: "Derse nasıl katılırım?",
        action: ["Derslerim'e git", "#derslerim"],
        a: [
          "Ders Google Meet'te yapılır. Ders linki onay e-postasında, ders sayfasında ve Derslerim'de durur.",
          "Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır. Sayfayı yenilemenize gerek yok.",
          "Linki kopyala düğmesiyle linki başka bir cihaza da gönderebilirsiniz.",
        ],
      },
      {
        id: "baglanamiyorum",
        q: "Bağlanamıyorum",
        action: ["WhatsApp'tan yazın", c.whatsappHref, true],
        a: [
          "1. Saati kontrol edin. Sitedeki bütün saatler Türkiye saatidir. Düğme ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.",
          "2. Tarayıcıyı kontrol edin. Güncel Chrome, Edge, Safari ya da Firefox kullanın. Kameraya ve mikrofona izin verin.",
          "3. Meet'i kontrol edin. Telefonda ya da tablette Google Meet uygulaması linki açar. Linki kopyalayıp tarayıcıya yapıştırmayı deneyin.",
          "Hâlâ olmuyorsa aşağıdaki WhatsApp numarasından kulübe yazın.",
        ],
      },
      {
        id: "teknik",
        q: "Teknik olarak ne gerekir?",
        action: ["Ücretsiz tanışmada deneyin", "#tanisma"],
        a: [
          "İnternet bağlantısı olan bir bilgisayar, tablet ya da telefon.",
          "Kamera ve mikrofon. Kulaklık sesi daha net yapar.",
          "Güncel bir tarayıcı ya da Google Meet uygulaması.",
        ],
      },
    ].map((topic) =>
      "<details class=\"topic\" id=\"yardim-" + topic.id + "\"><summary>" + ui.esc(topic.q) + "</summary><ul class=\"plain\">" +
      topic.a.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul>" +
      "<p>" + ui.button(topic.action[0], Object.assign({ href: topic.action[1], kind: "ghost", "data-test": "kart-eylem" }, topic.action[2] ? { target: "_blank", rel: "noopener" } : {})) + "</p></details>").join("");

    main.innerHTML = ui.pageHead("Yardım", "3 soruda size uygun ilk adımı bulalım. Sorular ve iletişim aşağıda.") +
      "<section class=\"block wizard-block\"><h2>Nereden başlamalıyım?</h2><div id=\"wizard-host\">" + wizardHtml() + "</div></section>" +
      "<section class=\"block\"><h2>Nasıl çalışır?</h2><ol class=\"how\">" + steps + "</ol></section>" +
      "<section class=\"block\"><h2>Sık sorulanlar</h2><div class=\"faq topics\">" + topics + "</div></section>" +
      "<section class=\"block\" id=\"iletisim\"><h2>İletişim</h2>" +
      ui.card("<ul class=\"contact-list\">" +
        "<li><span class=\"muted small\">WhatsApp</span><a href=\"" + ui.esc(c.whatsappHref) + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a><span class=\"plain-text\">" + ui.esc(c.whatsapp) + "</span></li>" +
        "<li><span class=\"muted small\">Telefon</span><a href=\"" + ui.esc(c.phoneHref) + "\">" + ui.esc(c.phone) + "</a><span class=\"plain-text\">" + ui.esc(c.phone) + "</span></li>" +
        "<li><span class=\"muted small\">E-posta</span><a href=\"mailto:" + ui.esc(c.email) + "\">" + ui.esc(c.email) + "</a><span class=\"plain-text\">" + ui.esc(c.email) + "</span></li>" +
        "<li><span class=\"muted small\">Adres</span><span>" + ui.esc(c.address) + "</span></li></ul>" +
        "<p class=\"muted small\">Bağlantı açılmazsa numarayı ya da adresi kopyalayın.</p>" +
        "<p>" + ui.button("WhatsApp'tan yazın", { href: c.whatsappHref, target: "_blank", rel: "noopener", kind: "ghost", "data-test": "kart-eylem" }) + "</p>") +
      "</section>";
    main.setAttribute("data-state", "yardim:" + (wizard.step >= QUESTIONS.length ? "sonuc" : "s" + (wizard.step + 1)));

    function bindWizard() {
      const host = main.querySelector("#wizard-host");
      host.querySelectorAll("[data-answer]").forEach((button) => {
        button.addEventListener("click", () => {
          wizard.answers[QUESTIONS[wizard.step].key] = button.getAttribute("data-answer");
          wizard.step += 1;
          redraw(true);
        });
      });
      const back = host.querySelector("#wizard-back");
      if (back) back.addEventListener("click", () => {
        wizard.step = Math.max(0, wizard.step - 1);
        redraw(true);
      });
      const reset = host.querySelector("#wizard-reset");
      if (reset) reset.addEventListener("click", () => {
        wizard.step = 0;
        wizard.answers = {};
        redraw(true);
      });
      const go = host.querySelector("#wizard-go");
      if (go) go.addEventListener("click", () => {
        const pick = rules.recommendStart(wizard.answers);
        if (pick.target === "kurs") App.courseFilter = { level: "hepsi", areas: [], age: pick.ageFilter };
        if (pick.target === "tanisma") App.store.setSession({ introAge: wizard.answers.age });
      });
    }

    function redraw(focus) {
      const host = main.querySelector("#wizard-host");
      host.innerHTML = wizardHtml();
      main.setAttribute("data-state", "yardim:" + (wizard.step >= QUESTIONS.length ? "sonuc" : "s" + (wizard.step + 1)));
      bindWizard();
      if (focus) {
        const first = host.querySelector(".wizard-option.is-on, .wizard-option, #wizard-go");
        if (first) first.focus({ preventScroll: true });
      }
    }

    bindWizard();
  },
});
