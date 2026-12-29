globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "odeme-:id",
  role: "veli",
  menu: "magaza",
  title: "Ödeme",
  sample(state) {
    const found = state.plans.find((plan) => plan.recommended) || state.plans[0];
    return found ? found.id : null;
  },
  render(main, planId) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const plans = state.plans.filter((item) => item.active).sort((a, b) => a.sortOrder - b.sortOrder);
    const plan = plans.find((item) => item.id === planId);
    const routeName = "odeme-" + planId;
    if (!plan) {
      main.setAttribute("data-state", "odeme:bos");
      main.innerHTML = ui.empty("Paket bulunamadı", "Bu paket satışta değil.", ui.button("Paketlere dön", { href: "#magaza-kredi" }));
      return;
    }
    const parent = App.auth.currentParent();
    const back = "<p class=\"back\"><a href=\"#magaza-kredi\">Paketlere dön</a></p>";
    if (!parent || !rules.isComplete(state, parent.id)) {
      main.setAttribute("data-state", "odeme:giris-yok");
      main.innerHTML = back + ui.pageHead("Ödeme", plan.name + " · " + ui.money(plan.priceKurus)) +
        ui.card("<p>Ödeme için önce e-postanızla giriş yapın.</p>" + ui.button("Giriş yap", { id: "pay-login" }));
      main.querySelector("#pay-login").addEventListener("click", () => {
        const flow = App.store.session().flow;
        if (!flow) App.shell.startFlow({ kind: "paket", planId: plan.id, needsLogin: true, returnTo: "dersler" });
        App.router.go("giris");
      });
      return;
    }

    function flow() {
      return App.store.session().flow;
    }

    function validUntil() {
      return ui.date(new Date(App.store.now().getTime() + rules.PERIOD_DAYS * rules.DAY_MS).toISOString());
    }

    const current = flow();
    const forLesson = current && current.kind === "ders" ? state.lessons.find((item) => item.id === current.lessonId) : null;

    function summaryHtml() {
      const choices = plans.map((item) =>
        "<label class=\"plan-choice" + (item.id === plan.id ? " is-on" : "") + "\"><input type=\"radio\" name=\"planId\" value=\"" + ui.esc(item.id) + "\"" + (item.id === plan.id ? " checked" : "") + ">" +
        "<span class=\"plan-choice-name\">" + ui.esc(item.name) + (item.recommended ? " <span class=\"tag tag-small\">Önerilen</span>" : "") + "</span>" +
        "<span class=\"plan-choice-price\">" + ui.money(item.priceKurus) + "</span>" +
        "<span class=\"plan-choice-weeks\" data-test=\"hafta-karsilik\">" + ui.esc(rules.planWeeksText(item)) + "</span></label>").join("");
      return ui.card("<h2>Paket</h2><fieldset class=\"plan-choices\"><legend class=\"sr-only\">Paket seç</legend>" + choices + "</fieldset>" +
          ui.infoLine("Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.")) +
        ui.card(
          "<h2>Özet</h2><div data-test=\"ozet\"><dl class=\"facts\">" +
          "<div><dt>Paket</dt><dd>" + ui.esc(plan.name) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd>" + plan.credits + "</dd></div>" +
          "<div><dt>Geçerlilik</dt><dd>" + rules.PERIOD_DAYS + " gün, " + validUntil() + " tarihine kadar</dd></div></dl>" +
          upsell() +
          "<dl class=\"facts\"><div><dt>Toplam</dt><dd class=\"total\" data-test=\"toplam\">" + ui.money(plan.priceKurus) + "</dd></div></dl></div>" +
          ui.infoLine("Paket kendiliğinden yenilenmez."),
          "summary-card",
        );
    }

    function upsell() {
      const offer = rules.upgradeOffer(plans, plan.id);
      if (!offer) return "";
      return "<div class=\"upsell-line\" data-test=\"ust-paket\"><p><strong>" + ui.money(offer.addKurus) + " ekleyin, " + offer.moreGroupLessons + " grup dersi daha gelsin.</strong> Ders başı " + ui.money(offer.perNow) + " yerine " + ui.money(offer.perTop) + ".</p>" +
        ui.button(offer.top.credits + " krediye geç", { kind: "ghost", "data-upgrade": offer.top.id, "data-test": "ust-paket-gec" }) + "</div>";
    }

    function switchPlan(planIdNext) {
      const running = flow();
      if (running) App.store.setSession({ flow: Object.assign({}, running, { planId: planIdNext }) });
      globalThis.location.replace("#odeme-" + planIdNext);
    }

    function bindSummary(root) {
      root.querySelectorAll("[data-upgrade]").forEach((button) => {
        button.addEventListener("click", () => switchPlan(button.getAttribute("data-upgrade")));
      });
      root.querySelectorAll("input[name=planId]").forEach((input) => {
        input.addEventListener("change", () => switchPlan(input.value));
      });
    }

    function target() {
      const running = flow();
      if (running && running.kind === "ders") return running.returnTo || "ders-" + running.lessonId;
      return App.store.session().returnTo || "dersler";
    }

    App.checkout.mount(main, {
      routeName,
      statePrefix: "odeme",
      title: "Ödeme",
      lead: forLesson ? "Kredi yüklenince " + forLesson.title + " dersine dönüp yerinizi ayırırsınız." : "Paketi seçin, ön bilgilendirmeyi onaylayın, ödemeyi " + App.rules.PAY_PAGE_LABEL + " üzerinden yapın.",
      back,
      itemName: plan.name + " paketi, " + plan.credits + " kredi, " + rules.PERIOD_DAYS + " gün geçerli",
      amountKurus: plan.priceKurus,
      pending: App.checkout.pendingOrder(state, parent.id, "paket", plan.id),
      doneLine: plan.credits + " kredi hesabınıza yüklenir.",
      waitNote: "Krediler yalnız kulüp ödemeyi onaylayınca yüklenir.",
      waitActions: () => (target().indexOf("ders-") === 0 ? ui.button("Seçtiğiniz derse dön", { href: "#" + target(), kind: "ghost", "data-test": "derse-don" }) : ui.button("Derslere bak", { href: "#dersler", kind: "ghost" })),
      summaryHtml,
      bindSummary,
      orderInput: () => ({ parentId: App.auth.currentParent().id, kind: "paket", refId: plan.id }),
      orderError: () => "Bu paket satışta değil.",
      afterLink() {
        const running = flow();
        if (running && running.kind === "ders") App.store.setSession({ flow: Object.assign({}, running, { paid: true, planId: plan.id }) });
        else App.shell.endFlow();
      },
    });
  },
});
