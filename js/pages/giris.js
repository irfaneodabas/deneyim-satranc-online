globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "giris",
  role: "veli",
  title: "Giriş",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const session = App.store.session();
    const parent = App.auth.currentParent();
    const messages = {
      ad: "Adınızı ve soyadınızı yazın.",
      telefon: "05xx ile başlayan cep telefonu yazın ya da boş bırakın.",
      cocuk: "Çocuğunuzun adını yazın.",
      yas: "Yaş " + rules.MIN_AGE + " ile " + rules.MAX_AGE + " arasında olmalı.",
    };

    function nextRoute() {
      const flow = App.store.session().flow;
      const state = App.store.state();
      const me = App.auth.currentParent();
      if (flow && flow.kind === "ders") {
        const lesson = state.lessons.find((item) => item.id === flow.lessonId);
        if (lesson && rules.balance(state, me.id, App.store.now()) < rules.creditsOf(lesson)) {
          const planId = flow.planId || App.shell.recommendedPlanId();
          App.store.setSession({ flow: Object.assign({}, flow, { planId }) });
          return "odeme-" + planId;
        }
        return flow.returnTo || "ders-" + flow.lessonId;
      }
      if (flow && flow.kind === "paket") return "odeme-" + flow.planId;
      if (flow && flow.kind === "kurs") return "kurs-kayit-" + flow.groupId;
      const target = App.store.session().returnTo;
      return target || "derslerim";
    }

    const stepper = App.shell.stepper("giris");
    const lead = ui.infoLine("Şifre yok. E-postanıza tek kullanımlık kod gelir.", ui.hint("Demo: e-posta gönderilmez, kod ekranda görünür. Yeni hesapta yalnız adınızı ve çocuğunuzun adını ve yaşını isteriz. Telefonu sonra Hesabım'dan ekleyebilirsiniz."));

    if (parent && rules.isComplete(App.store.state(), parent.id)) {
      main.innerHTML = stepper + ui.pageHead("Giriş") + ui.card(
        "<p>" + ui.esc(parent.email) + " ile giriş yaptınız.</p>" +
        "<div class=\"actions\">" + ui.button("Devam et", { id: "continue" }) + "<button type=\"button\" class=\"link\" id=\"other-email\">Başka e-postayla gir</button></div>",
      );
      main.querySelector("#continue").addEventListener("click", () => App.router.go(nextRoute()));
      main.querySelector("#other-email").addEventListener("click", () => {
        App.auth.signOut();
        App.router.render();
      });
      return;
    }

    if (parent) {
      main.innerHTML = stepper + ui.pageHead("Giriş", parent.email) +
        ui.card(
          "<p class=\"stage-done\">E-posta doğrulandı.</p>" +
          "<h2>Hesabınızı açalım</h2><p class=\"muted\">Hoca derste çocuğunuzu adıyla tanısın diye bu üç bilgiyi istiyoruz.</p>" +
          "<form id=\"account-form\" novalidate>" +
          ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" value=\"" + ui.esc(parent.name) + "\" required>") +
          ui.field("Çocuğunuzun adı", "<input name=\"childName\" required>") +
          ui.field("Çocuğunuzun yaşı", "<input name=\"childAge\" type=\"number\" min=\"" + rules.MIN_AGE + "\" max=\"" + rules.MAX_AGE + "\" inputmode=\"numeric\" required>") +
          "<p class=\"muted small\">Telefon isteğe bağlı. Sonra Hesabım'dan ekleyebilirsiniz.</p>" +
          "<ul class=\"form-error\" id=\"account-errors\" role=\"alert\"></ul>" +
          ui.button("Kaydet ve devam et", { type: "submit" }) + "</form>",
        );
      main.querySelector("#account-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const values = ui.formValues(event.target);
        const result = rules.completeAccount(App.store.state(), parent.id, { name: values.name, phone: parent.phone, childName: values.childName, childAge: values.childAge }, App.store.now());
        if (!result.ok) {
          main.querySelector("#account-errors").innerHTML = result.errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
          return;
        }
        App.store.save(result.state);
        ui.toast("Hesabınız hazır.");
        App.router.go(nextRoute());
      });
      return;
    }

    const email = session.pendingEmail;
    const code = email ? App.auth.shownCode(email) : null;
    const emailPart = email && code
      ? "<p class=\"stage-done\">Kod gönderildi: <strong>" + ui.esc(email) + "</strong> <button type=\"button\" class=\"link\" id=\"change-email\">Değiştir</button></p>"
      : "<form id=\"email-form\" novalidate>" +
        ui.field("E-posta", "<input name=\"email\" type=\"email\" autocomplete=\"email\" required>") +
        "<p class=\"form-error\" id=\"email-error\" role=\"alert\"></p>" +
        ui.button("Kod gönder", { type: "submit" }) + "</form>";
    const codePart = email && code
      ? ui.notice("Demo: e-posta gönderilmez. Kodunuz: " + code, "info") +
        "<form id=\"code-form\" novalidate>" +
        ui.field("6 haneli kod", "<input name=\"code\" inputmode=\"numeric\" autocomplete=\"one-time-code\" maxlength=\"6\" required>") +
        "<p class=\"form-error\" id=\"code-error\" role=\"alert\"></p>" +
        ui.button("Kodu onayla", { type: "submit" }) + "</form>"
      : "";

    main.innerHTML = stepper + ui.pageHead("Giriş yapın", "E-postanıza gelen kodla girin. Hesabınız yoksa otomatik açılır.") + lead + ui.card(emailPart + codePart, "login-card") +
      "<p class=\"browse-link\" data-test=\"goz-at\">Önce bakmak mı istiyorsunuz? <a href=\"#dersler\">Girmeden göz atın</a></p>";

    const shown = main.querySelector(".notice");
    if (shown && code) shown.setAttribute("data-code", code);
    const change = main.querySelector("#change-email");
    if (change) {
      change.addEventListener("click", () => {
        App.store.setSession({ pendingEmail: null });
        App.router.render();
      });
    }
    const emailForm = main.querySelector("#email-form");
    if (emailForm) {
      emailForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = App.auth.requestCode(ui.formValues(event.target).email);
        if (!result.ok) {
          main.querySelector("#email-error").textContent = "Geçerli bir e-posta yazın.";
          return;
        }
        App.router.render();
        const input = document.querySelector("#code-form input[name=code]");
        if (input) input.focus();
      });
    }
    const codeForm = main.querySelector("#code-form");
    if (codeForm) {
      codeForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = App.auth.verify(email, ui.formValues(event.target).code);
        if (!result.ok) {
          main.querySelector("#code-error").textContent = "Kod yanlış. Ekrandaki kodu yazın.";
          return;
        }
        if (!rules.isComplete(App.store.state(), result.parent.id)) {
          App.router.render();
          return;
        }
        ui.toast("Giriş yaptınız.");
        App.router.go(nextRoute());
      });
    }
  },
});
