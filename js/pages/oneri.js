globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "oneri-:id",
  role: "genel",
  menu: "kurslar",
  title: "Hocanın önerisi",
  sample(state) {
    return state.offers && state.offers[0] ? state.offers[0].id : "yok";
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const c = App.courseUi;
    const state = App.store.state();
    const offer = (state.offers || []).find((item) => item.id === id);
    if (!offer) {
      main.setAttribute("data-state", "oneri:bos");
      main.innerHTML = ui.pageHead("Hocanın önerisi") + ui.empty("Öneri bulunamadı", "Bağlantı eski olabilir. Kulübe WhatsApp'tan yazın.", ui.button("Kurslara bak", { href: "#kurslar" }));
      return;
    }
    const lead = (state.leads || []).find((item) => item.id === offer.leadId);
    let body = "";
    let full = false;
    if (offer.kind === "kurs") {
      const group = c.group(state, offer.refId);
      const item = c.product(state, group.productId);
      full = rules.groupSeatsLeft(state, group.id) <= 0;
      body = "<h2>" + ui.esc(item.name) + " kursu</h2><p>Her " + ui.esc(c.groupName(group)) + " · Başlangıç " + ui.esc(c.startDate(group)) + "</p>" + c.facts(item) +
        "<p data-test=\"kontenjan\">Kontenjan " + group.capacity + ", kayıtlı " + group.enrolled + ", boş " + rules.groupSeatsLeft(state, group.id) + "</p>";
    } else {
      const plan = state.plans.find((item) => item.id === offer.refId);
      const value = rules.planValue(plan);
      body = "<h2>" + ui.esc(plan.name) + " paketi</h2><dl class=\"facts\"><div><dt>Fiyat</dt><dd>" + ui.money(plan.priceKurus) + "</dd></div>" +
        "<div><dt>30 günde</dt><dd>" + value.groupLessons + " grup ya da " + value.oneToOneLessons + " bire bir ders</dd></div></dl>";
    }
    main.setAttribute("data-state", full ? "oneri:dolu" : "oneri:hazir");
    main.innerHTML = ui.pageHead("Hocanın önerisi", (lead ? "Merhaba " + lead.name + ". " : "") + "Tanışmada konuştuğumuz öneri aşağıda seçili.") +
      ui.card("<p class=\"tag tag-warn\">Temsili</p>" + body, "offer") +
      (full ? ui.notice("Bu grup doldu. Kulübe yazın, başka grup önerelim.", "warn") : "<div class=\"sticky-submit\">" + ui.button("Onayla ve öde", { id: "offer-accept" }) + "</div>");
    const accept = main.querySelector("#offer-accept");
    if (!accept) return;
    accept.addEventListener("click", () => {
      const me = App.auth.currentParent();
      const ready = Boolean(me && rules.isComplete(App.store.state(), me.id));
      if (offer.kind === "kurs") {
        App.shell.startFlow({ kind: "kurs", groupId: offer.refId, needsLogin: !ready, returnTo: "kurs-kayit-" + offer.refId });
        App.router.go(ready ? "kurs-kayit-" + offer.refId : "giris");
      } else {
        App.shell.startFlow({ kind: "paket", planId: offer.refId, needsLogin: !ready, returnTo: "dersler" });
        App.router.go(ready ? "odeme-" + offer.refId : "giris");
      }
    });
  },
});
