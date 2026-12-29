globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const view = { stage: "form", lead: null };

  const messages = {
    ad: "Adınızı ve soyadınızı yazın.",
    telefon: "05xx ile başlayan cep telefonu yazın.",
    yas: "Çocuğun yaşını seçin.",
    onay: "Göndermek için onay kutusunu işaretleyin.",
    sehir: "Şehir adı en az 2 harf olmalı.",
    ukdPuan: "UKD puanını yalnız rakamla yazın.",
  };

  const suggestionLines = {
    "birebir-oneri": "UKD puanı olan çocuklar için hoca bire bir ders önerebilir. Grubu beklemek isterseniz gruba da katılabilirsiniz. Tanışmada birlikte karar veririz.",
    degerlendirme: "UKD puanını bilmiyorsanız sorun değil. Hoca tanışmada çocuğun seviyesine bakar.",
  };

  App.router.register({
    name: "tanisma",
    role: "genel",
    title: "Ücretsiz tanışma iste",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      if (view.stage === "onay") {
        view.stage = "form";
        const lead = view.lead;
        const teacher = lead && lead.teacherId ? state.teachers.find((item) => item.id === lead.teacherId) : null;
        const when = lead && lead.introAt
          ? (teacher ? ui.esc(teacher.name) + " " : "Kulüp ") + ui.esc(ui.dateTime(lead.introAt)) + " (Türkiye saati) WhatsApp'tan arayacak."
          : "1 iş günü içinde WhatsApp'tan döneriz.";
        main.innerHTML = "<div class=\"status-screen tanisma-done\" data-test=\"tanisma-onay\"><span class=\"success-mark\" aria-hidden=\"true\"></span>" +
          "<h1 class=\"status-title\">Başvurunuz alındı</h1>" +
          "<p data-test=\"donus-suresi\">" + when + " <span class=\"tag tag-warn\">Taslak: süre kulüple netleşecek</span></p>" +
          (lead && suggestionLines[lead.suggestion] ? "<p data-test=\"tanisma-oneri\">" + ui.esc(suggestionLines[lead.suggestion]) + "</p>" : "") +
          "<p class=\"muted small\">Demo: başvuru yalnız bu tarayıcıda saklanır, kimseye gönderilmez.</p>" +
          "<div class=\"actions actions-center\">" + ui.button("Kurslara bak", { href: "#kurslar" }) + ui.button("Ana sayfa", { href: "#tanitim", kind: "ghost" }) + "</div></div>";
        main.setAttribute("data-state", "tanisma:onay");
        return;
      }
      const chosenAge = App.store.session().introAge || null;
      const slot = rules.introSlot(state, App.store.now());
      const slots = slot ? rules.requestSlots(state, slot.teacherId, App.store.now(), 14).slice(0, 4) : [];
      const teacher = slot ? state.teachers.find((item) => item.id === slot.teacherId) : null;
      main.setAttribute("data-state", "tanisma:form");
      const ages = "<fieldset class=\"slot-day\"><legend>Çocuğunuzun yaşı</legend><div class=\"slots\">" +
        rules.AGE_BANDS.map((band) => "<label class=\"slot\"><input type=\"radio\" name=\"ageBand\" value=\"" + band + "\"" + (band === chosenAge ? " checked" : "") + "><span>" + band + "</span></label>").join("") + "</div></fieldset>";
      const choice = (name, legend, options) => "<fieldset class=\"slot-day\" data-test=\"soru-" + name + "\"><legend>" + ui.esc(legend) + "</legend><div class=\"slots\">" +
        options.map(([value, label]) => "<label class=\"slot\"><input type=\"radio\" name=\"" + name + "\" value=\"" + value + "\"><span>" + ui.esc(label) + "</span></label>").join("") + "</div></fieldset>";
      const intake = ui.field("Şehir (isteğe bağlı)", "<input name=\"city\" autocomplete=\"address-level2\">") +
        choice("tournament", "Çocuğunuz daha önce satranç turnuvasına katıldı mı? (isteğe bağlı)", [["evet", "Evet"], ["hayir", "Hayır"]]) +
        choice("ukd", "Çocuğunuzun UKD puanı var mı? (isteğe bağlı)", [["yok", "Yok"], ["var", "Var"], ["bilmiyorum", "Bilmiyorum"]]) +
        "<div data-test=\"ukd-puan\" hidden>" + ui.field("UKD puanı (isteğe bağlı)", "<input name=\"ukdRating\" inputmode=\"numeric\" maxlength=\"4\">") + "</div>";
      const times = slot
        ? "<fieldset class=\"slot-day\" data-test=\"tanisma-saat\"><legend>Tanışma saati (" + ui.esc(teacher ? teacher.name : "") + ")</legend><div class=\"slots\">" +
          slots.map((iso, index) => "<label class=\"slot slot-wide\"><input type=\"radio\" name=\"introAt\" value=\"" + ui.esc(iso) + "\"" + (index === 0 ? " checked" : "") + "><span>" + ui.esc(ui.dateTime(iso)) + "</span></label>").join("") +
          "</div><p class=\"muted small\">En yakın boş saat seçili. Görüşme 15-20 dk, telefonla ya da WhatsApp'tan.</p></fieldset>"
        : ui.infoLine("Şu an boş saat yok. Kulüp size döner.");
      main.innerHTML = ui.pageHead("Ücretsiz tanışma iste", "Hoca çocuğunuzla kısaca tanışır, seviyesine bakar, uygun kursu ya da paketi önerir.") +
        "<div class=\"split split-video\">" + ui.video({ name: "sahmat", ratio: "wide", className: "split-clip", label: "Tanışma videosu: satranç tahtasının başında annesine sarılan çocuk", caption: "İlk görüşme ücretsiz, 15-20 dakika." }) + "<div class=\"split-form\">" + ui.card(
          "<form id=\"lead-form\" novalidate>" + ages + times +
          ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" required>") +
          ui.field("Cep telefonu (WhatsApp)", "<input name=\"phone\" type=\"tel\" autocomplete=\"tel\" inputmode=\"tel\" placeholder=\"05xx xxx xx xx\" required>") +
          intake +
          "<p class=\"small muted\" data-test=\"seviye-notu\">Seviyeyi hoca belirler. Seviye sormuyoruz.</p>" +
          App.shell.consentBox("consent", "Başvurum için kulübün benimle telefon ve WhatsApp'tan iletişime geçmesini kabul ediyorum.") +
          "<p>" + ui.draftTag() + "</p>" +
          "<ul class=\"form-error\" id=\"lead-errors\" role=\"alert\"></ul>" +
          "<div class=\"submit-row\">" + ui.button("Tanışma iste", { type: "submit", id: "lead-submit" }) + "</div></form>",
        ) + "</div><div class=\"split-side\">" + ui.card(
          "<h2>Nasıl ilerler?</h2><ol class=\"steps-list\"><li>Formu gönderirsiniz.</li><li>Hoca seçili saatte sizi arar ya da WhatsApp'tan yazar.</li><li>Hoca çocuğun seviyesine bakar, uygun kursu ya da paketi önerir.</li><li data-test=\"odeme-yok\"><strong>Ödeme yok, kart bilgisi istemiyoruz.</strong></li></ol>" +
          "<p class=\"small muted\">Çocuğunuzun adını istemiyoruz.</p>",
        ) + "</div></div>";
      const rating = main.querySelector("[data-test=ukd-puan]");
      main.querySelectorAll("#lead-form [name=ukd]").forEach((input) => {
        input.addEventListener("change", () => {
          rating.hidden = input.value !== "var";
        });
      });
      main.querySelector("#lead-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const values = ui.formValues(event.target);
        const result = rules.submitLead(App.store.state(), {
          name: values.name,
          phone: values.phone,
          ageBand: values.ageBand || "",
          introAt: values.introAt || null,
          teacherId: values.introAt && slot ? slot.teacherId : null,
          consent: values.consent === "on",
          city: values.city || "",
          tournament: values.tournament || "",
          ukd: values.ukd || "",
          ukdRating: values.ukd === "var" ? values.ukdRating || "" : "",
          levelProfile: App.levelUi.profile(),
        }, App.store.now());
        if (!result.ok) {
          main.setAttribute("data-state", "tanisma:red");
          main.querySelector("#lead-errors").innerHTML = result.errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
          return;
        }
        App.store.save(result.state);
        App.store.setSession({ introAge: null });
        view.stage = "onay";
        view.lead = result.lead;
        App.router.render();
      });
    },
  });
})();
