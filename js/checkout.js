globalThis.App = globalThis.App || {};

globalThis.App.checkout = (function () {
  const App = globalThis.App;
  const WAIT_MS = 1200;
  const PAY_STEPS = ["Özet ve ön bilgilendirme", "Ödeme linki", "Yönetici onayı", "Sonuç"];

  function payStepper(index) {
    const ui = App.ui;
    const items = PAY_STEPS.map((name, position) => {
      const state = position < index ? "done" : position === index ? "now" : "next";
      return "<li class=\"step step-" + state + "\"" + (state === "now" ? " aria-current=\"step\"" : "") + "><span>" + ui.esc(name) + "</span></li>";
    }).join("");
    const outer = App.shell.flowSteps();
    const at = outer.findIndex((step) => step === "paket" || step === "odeme");
    const lead = at !== -1 && outer.length > 1 ? "Adım " + (at + 1) + "/" + outer.length + " · " : "";
    return "<nav class=\"stepper stepper-pay\" aria-label=\"Ödeme adımları\"><p class=\"stepper-count\" data-test=\"odeme-adim\">" + lead + "Ödeme adımı " + (index + 1) + "/" + PAY_STEPS.length + "</p><ol>" + items + "</ol></nav>";
  }

  function waitingHtml(order, note, actions) {
    const ui = App.ui;
    return "<div class=\"status-screen status-wait\" data-test=\"onay-bekliyor\"><span class=\"wait-mark\" aria-hidden=\"true\"></span>" +
      "<p class=\"status-title\">Ödeme yönetici onayı bekliyor</p>" +
      "<p>" + ui.esc(note) + "</p>" +
      "<dl class=\"facts facts-tight wait-facts\"><div><dt>Sipariş no</dt><dd data-test=\"siparis-no\">" + ui.esc(order.id) + "</dd></div>" +
      "<div><dt>Tutar</dt><dd>" + ui.money(order.amountKurus) + "</dd></div>" +
      "<div><dt>Son onay</dt><dd>" + ui.esc(ui.dateTime(order.holdUntil)) + "</dd></div></dl>" +
      "<p class=\"muted small\">Kulüp ödemeyi ödeme panelinde görünce onaylar. " + App.rules.PAY_HOLD_HOURS + " saat içinde onaylanmazsa sipariş düşer. Onaylanınca size bildirim düşer.</p>" +
      "<div class=\"actions\">" + (actions || "") + "<a class=\"btn btn-ghost\" href=\"" + ui.esc(App.pay.linkFor(order.id)) + "\" data-test=\"linki-yeniden-ac\">Ödeme sayfasını yeniden aç</a></div></div>";
  }

  function preInfo(config) {
    const ui = App.ui;
    const club = App.data.club;
    return "<section class=\"card preinfo\" data-test=\"on-bilgi\"><h2>Ön bilgilendirme</h2>" + ui.draftTag() +
      "<dl class=\"facts facts-tight\">" +
      "<div><dt>Satıcı</dt><dd>" + ui.esc(club.name) + "</dd></div>" +
      "<div><dt>Adres</dt><dd>" + ui.esc(club.contact.address) + "</dd></div>" +
      "<div><dt>Hizmet</dt><dd>" + ui.esc(config.itemName) + "</dd></div>" +
      "<div><dt>Toplam</dt><dd>" + ui.money(config.amountKurus) + "</dd></div></dl>" +
      "<details class=\"legal\"><summary>Ön bilgilendirme formu ve mesafeli satış sözleşmesi</summary>" +
      "<p>Metin henüz yazılmadı. Kulüp bu metni hukukçuya yazdıracak. Cayma hakkı ve iade kuralı bu metinde yer alacak.</p></details>" +
      "<label class=\"consent consent-strong\"><input type=\"checkbox\" name=\"preinfo\" data-test=\"on-bilgi-kutusu\"><span>Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.</span></label>" +
      "<p class=\"form-error\" id=\"preinfo-error\" role=\"alert\"></p></section>";
  }

  function mount(main, config) {
    const ui = App.ui;
    const rules = App.rules;
    let order = config.pending || null;

    function summary() {
      return config.back +
        ui.pageHead(config.title, config.lead) + payStepper(0) +
        "<div class=\"split\"><div>" + config.summaryHtml() + "</div><div>" +
        "<form id=\"preinfo-form\" novalidate>" + preInfo(config) +
        ui.infoLine("Sonraki adımda " + App.rules.PAY_PAGE_LABEL + " açılır. Kart bilgisi bu sitede girilmez.") +
        ui.button("Ödeme linkine geç", { type: "submit", id: "to-gateway" }) + "</form>" +
        "</div></div>";
    }

    function linkStep() {
      return config.back + payStepper(1) +
        "<div class=\"link-page\" id=\"gateway\" data-test=\"odeme-linki\">" +
        "<div class=\"link-head\"><span class=\"gateway-lock\" aria-hidden=\"true\"></span><div><p class=\"link-brand\">Ödeme linki</p></div></div>" +
        "<dl class=\"facts facts-tight\"><div><dt>Sipariş no</dt><dd class=\"gateway-order\" data-test=\"siparis-no\">" + ui.esc(order.id) + "</dd></div>" +
        "<div><dt>Satıcı</dt><dd>" + ui.esc(App.data.club.name) + "</dd></div>" +
        "<div><dt>Ürün</dt><dd>" + ui.esc(order.name) + "</dd></div>" +
        "<div><dt>Tutar</dt><dd class=\"gateway-amount\">" + ui.money(order.amountKurus) + "</dd></div></dl>" +
        "<ol class=\"link-how\"><li>Linki açın, ödemeyi " + ui.esc(App.rules.PAY_PAGE_LABEL) + " üzerinden yapın.</li><li>Kulüp ödemeyi görünce onaylar.</li><li>" + ui.esc(config.doneLine) + "</li></ol>" +
        ui.button("Ödeme linkini aç", { id: "pay-now" }) +
        ui.notice("Demo: link bu demonun içinde sahte bir sayfadır, para çekilmez. Gerçek sitede " + App.rules.PAY_PAGE_LABEL + " açılır, kart bilgisi orada girilir.", "info") +
        "<p><button type=\"button\" class=\"link\" id=\"pay-cancel\">Vazgeç, özete dön</button></p>" +
        "</div>";
    }

    function draw(stage) {
      main.setAttribute("data-state", config.statePrefix + ":" + stage);
      if (stage === "ozet" || stage === "onay-eksik") {
        main.innerHTML = summary();
        if (config.bindSummary) config.bindSummary(main);
        if (stage === "onay-eksik") main.querySelector("#preinfo-error").textContent = "Devam etmek için ön bilgilendirme kutusunu işaretleyin.";
        main.querySelector("#preinfo-form").addEventListener("submit", (event) => {
          event.preventDefault();
          const consent = main.querySelector("input[name=preinfo]").checked;
          const made = rules.createOrder(App.store.state(), Object.assign({ consent }, config.orderInput()), App.store.now());
          if (!made.ok) {
            if (made.reason === "onay") {
              draw("onay-eksik");
              return;
            }
            main.setAttribute("data-state", config.statePrefix + ":hata");
            main.querySelector("#preinfo-error").textContent = config.orderError(made.reason);
            return;
          }
          App.store.save(made.state);
          order = made.order;
          draw("link");
        });
      } else if (stage === "link") {
        main.innerHTML = linkStep();
        main.querySelector("#pay-now").addEventListener("click", openLink);
        main.querySelector("#pay-cancel").addEventListener("click", () => draw("ozet"));
      } else if (stage === "bekliyor") {
        main.innerHTML = payStepper(2) + waitingHtml(order, config.waitNote, config.waitActions ? config.waitActions(order) : "");
        App.shell.render(App.router.match(config.routeName).route);
      } else if (stage === "hata") {
        main.innerHTML = payStepper(1) + "<div class=\"status-screen\" data-test=\"tamamlanmadi\"><span class=\"fail-mark\" aria-hidden=\"true\"></span>" +
          "<p class=\"status-title\">Link açılamadı</p><p class=\"muted\">" + ui.esc(config.orderError("dolu")) + "</p>" +
          "<p><button type=\"button\" class=\"link\" id=\"pay-back\">Özete dön</button></p></div>";
        main.querySelector("#pay-back").addEventListener("click", () => draw("ozet"));
      }
      globalThis.scrollTo(0, 0);
    }

    function openLink() {
      const opened = rules.openPaymentLink(App.store.state(), order.id, App.store.now());
      if (!opened.ok) {
        draw("hata");
        return;
      }
      App.store.save(opened.state);
      order = opened.order;
      if (config.afterLink) config.afterLink(order);
      globalThis.open(App.pay.linkFor(order.id), "_blank", "noopener");
      draw("bekliyor");
    }

    draw(order ? "bekliyor" : "ozet");
  }

  function pendingOrder(state, parentId, kind, refId) {
    return (state.orders || []).filter((item) => item.parentId === parentId && item.kind === kind && item.status === "odeme-bekliyor" && (!refId || item.refId === refId))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;
  }

  return { mount, payStepper, waitingHtml, pendingOrder, WAIT_MS };
})();
