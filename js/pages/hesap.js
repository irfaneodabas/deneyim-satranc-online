globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hesap",
  role: "veli",
  title: "Hesabım",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    if (!parent) {
      main.innerHTML = ui.pageHead("Hesabım") + ui.empty("Giriş yapmadınız", "Hesabınızı görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    if (!rules.isComplete(App.store.state(), parent.id)) {
      main.innerHTML = ui.pageHead("Hesabım") + ui.empty("Hesabınız yarım kaldı", "Adınızı ve çocuğunuzu giriş ekranında ekleyin.", ui.button("Devam et", { href: "#giris" }));
      return;
    }
    const messages = {
      ad: "Adınızı ve soyadınızı yazın.",
      telefon: "05xx ile başlayan cep telefonu yazın ya da boş bırakın.",
      cocuk: "Çocuğunuzun adını yazın.",
      yas: "Yaş " + rules.MIN_AGE + " ile " + rules.MAX_AGE + " arasında olmalı.",
    };
    const children = App.store.state().children.filter((item) => item.parentId === parent.id);
    const view = rules.creditView(App.store.state(), parent.id, App.store.now());
    main.innerHTML = ui.pageHead("Hesabım", parent.email) +
      "<div class=\"account-quick\" data-test=\"hesap-hizli\"><p class=\"credit-strip\">" + ui.creditBadge(view.balance) +
      "<span>" + (view.expiresAt ? "Bitiş " + ui.esc(ui.shortDate(view.expiresAt)) : "Paket yok") + "</span></p>" +
      ui.button("Derslerim", { href: "#derslerim", kind: "ghost" }) + ui.button("Bildirimler", { href: "#bildirimler", kind: "ghost" }) +
      ui.button("Çıkış", { id: "account-sign-out", kind: "ghost" }) + "</div>" +
      ui.infoLine("Telefon isteğe bağlı. Yazarsanız hoca gerektiğinde size ulaşır.") +
      ui.card(
        "<h2>Bilgileriniz</h2><form id=\"profile-form\" novalidate>" +
        ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" value=\"" + ui.esc(parent.name) + "\" required>") +
        ui.field("Cep telefonu (isteğe bağlı)", "<input name=\"phone\" type=\"tel\" autocomplete=\"tel\" placeholder=\"05xx xxx xx xx\" value=\"" + ui.esc(parent.phone) + "\">") +
        "<ul class=\"form-error\" id=\"profile-errors\" role=\"alert\"></ul>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>",
      ) +
      ui.card(
        "<h2>Çocuklar</h2><ul class=\"plain\">" + children.map((child) => "<li>" + ui.esc(child.name) + " (" + child.age + ")</li>").join("") + "</ul>" +
        "<form id=\"child-form\" novalidate>" +
        "<div class=\"row-2\">" +
        ui.field("Çocuğun adı", "<input name=\"childName\" required>") +
        ui.field("Yaşı", "<input name=\"childAge\" type=\"number\" min=\"" + rules.MIN_AGE + "\" max=\"" + rules.MAX_AGE + "\" inputmode=\"numeric\" required>") +
        "</div><ul class=\"form-error\" id=\"child-errors\" role=\"alert\"></ul>" +
        ui.button("Çocuk ekle", { type: "submit", kind: "ghost" }) + "</form>",
      ) +
      ui.card(
        "<h2>Bildirim tercihleri</h2><label class=\"switch\"><input type=\"checkbox\" role=\"switch\" id=\"piyon-news\" data-test=\"piyon-anahtar\"" +
        (rules.piyonNewsOn(App.store.state(), parent.id) ? " checked" : "") + "><span class=\"switch-track\" aria-hidden=\"true\"></span>" +
        "<span><strong>Piyon haberleri</strong><span class=\"muted small line\">Piyon çıkınca " + ui.esc(parent.email) + " adresine haber (ticari ileti). Açık olması sizin onayınızdır.</span></span></label>" +
        "<p class=\"small\"><a href=\"#aydinlatma\">Aydınlatma metni</a> " + ui.draftTag() + "</p>",
      ) +
      "<p><button type=\"button\" class=\"link\" id=\"account-sign-out-end\">Çıkış yap</button></p>";

    function showErrors(target, errors) {
      main.querySelector(target).innerHTML = errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
    }

    main.querySelector("#piyon-news").addEventListener("change", (event) => {
      const result = rules.setPiyonNews(App.store.state(), parent.id, event.target.checked, App.store.now());
      if (!result.ok) return;
      App.store.save(result.state);
      ui.toast(event.target.checked ? "Piyon haberleri açıldı." : "Piyon haberleri kapatıldı.");
      App.router.render();
    });
    main.querySelectorAll("#account-sign-out, #account-sign-out-end").forEach((button) => {
      button.addEventListener("click", () => {
        App.auth.signOut();
        App.store.setSession({ flow: null, returnTo: null });
        App.router.go("tanitim");
      });
    });
    main.querySelector("#profile-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = rules.updateParent(App.store.state(), parent.id, ui.formValues(event.target));
      if (!result.ok) {
        showErrors("#profile-errors", result.errors);
        return;
      }
      App.store.save(result.state);
      ui.toast("Bilgileriniz kaydedildi.");
      App.router.render();
    });
    main.querySelector("#child-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(event.target);
      const me = App.auth.currentParent();
      const result = rules.completeAccount(App.store.state(), me.id, { name: me.name, phone: me.phone, childName: values.childName, childAge: values.childAge }, App.store.now());
      if (!result.ok) {
        showErrors("#child-errors", result.errors);
        return;
      }
      App.store.save(result.state);
      ui.toast("Çocuk eklendi.");
      App.router.render();
    });
  },
});
