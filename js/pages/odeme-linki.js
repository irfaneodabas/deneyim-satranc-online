globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "odeme-linki-:id",
  role: "genel",
  menu: "hesap",
  title: "Ödeme linki (demo)",
  sample(state) {
    const list = (state.orders || []).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list.length ? list[0].id : null;
  },
  render(main, orderId) {
    const App = globalThis.App;
    const ui = App.ui;
    const order = (App.store.state().orders || []).find((item) => item.id === orderId);
    if (!order) {
      main.setAttribute("data-state", "link:bos");
      main.innerHTML = ui.empty("Ödeme linki bulunamadı", "Bu sipariş numarasıyla bir ödeme yok.", ui.button("Ana sayfaya dön", { href: "#tanitim" }));
      return;
    }
    const states = {
      "bekliyor": ["Link henüz açılmadı", "Sitedeki ödeme adımından linki açın."],
      "basarili": ["Ödeme alındı", "Kulüp ödemeyi onayladı."],
      "basarisiz": ["Ödeme tamamlanmadı", "Sitedeki ödeme adımından yeniden deneyin."],
      "iade": ["Ödeme iade edildi", "Kulüp bu ödemeyi iade etti."],
      "odeme-bekliyor": ["Ödeme kulübün onayını bekliyor", "Kulüp ödemeyi görünce onaylar. Siteye dönebilirsiniz."],
      "onaylandi": ["Ödeme onaylandı", "Kulüp ödemeyi onayladı."],
      "iptal": ["Sipariş kapandı", order.failReason === "sure" ? "24 saat içinde onaylanmadığı için sipariş düştü." : "Kulüp ödemeyi görmediği için siparişi iptal etti."],
    };
    const view = states[order.status] || ["Sipariş", ""];
    main.setAttribute("data-state", "link:" + order.status);
    main.innerHTML = "<div class=\"link-demo\" data-test=\"link-sayfasi\">" +
      "<p class=\"tag tag-demo\" data-test=\"demo-etiket\">Demo: gerçek sitede burada " + ui.esc(App.rules.PAY_PAGE_LABEL) + " açılır</p>" +
      "<div class=\"link-head\"><span class=\"gateway-lock\" aria-hidden=\"true\"></span><div><h1 class=\"link-brand\">" + ui.esc(ui.capital(App.rules.PAY_PAGE_LABEL)) + "</h1><p class=\"muted small\">" + ui.esc(App.data.club.name) + "</p></div></div>" +
      "<dl class=\"facts facts-tight\"><div><dt>Sipariş no</dt><dd>" + ui.esc(order.id) + "</dd></div>" +
      "<div><dt>Ürün</dt><dd>" + ui.esc(order.name) + "</dd></div>" +
      "<div><dt>Tutar</dt><dd class=\"gateway-amount\">" + ui.money(order.amountKurus) + "</dd></div></dl>" +
      ui.notice(view[0] + ". " + view[1], order.status === "onaylandi" ? "ok" : order.status === "iptal" ? "warn" : "info") +
      "<p class=\"muted small\">Kart bilgisi bu demoda istenmez. Gerçek sitede kart bilgisi bu sayfada girilir.</p>" +
      "<div class=\"actions\">" + ui.button("Siteye dön", { href: "#hesap", "data-test": "siteye-don" }) + "</div></div>";
  },
});
