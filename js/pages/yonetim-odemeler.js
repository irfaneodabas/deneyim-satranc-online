globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const LABELS = { bekliyor: "Link açılmadı", basarili: "Başarılı", basarisiz: "Başarısız", iade: "İade edildi", "odeme-bekliyor": "Onay bekliyor", onaylandi: "Onaylandı", iptal: "İptal" };
  const memo = { refunded: null, error: null, done: null };
  const ERRORS = { sure: "Bu siparişin 24 saati doldu, sipariş düştü.", durum: "Bu sipariş artık onay beklemiyor.", dolu: "Grup dolu, kayıt yapılamadı.", zaten: "Çocuk bu gruba zaten kayıtlı." };

  App.router.register({
    name: "yonetim-odemeler",
    role: "yonetici",
    title: "Ödemeler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      const orders = (state.orders || []).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const waiting = orders.filter((order) => order.status === "odeme-bekliyor");
      const head = ui.pageHead("Ödemeler", orders.length + " kayıt") +
        "<p class=\"wait-count\" data-test=\"onay-sayisi\"><strong>" + waiting.length + "</strong> ödeme onay bekliyor</p>" +
        ui.infoLine("Ödeme panelinde ödemeyi görünce 'Ödeme geldi' deyin. Kredi ya da kurs kaydı yalnız bu düğmeyle yüklenir.") +
        ui.infoLine("Demo: İade düğmesi yalnız durumu 'İade edildi' yapar. Kredi ve kurs kaydı değişmez.");
      if (!orders.length) {
        main.setAttribute("data-state", "odemeler:bos");
        main.innerHTML = head + ui.empty("Ödeme kaydı yok", "Veli paket ya da kurs aldığında burada görünür.");
        return;
      }
      main.setAttribute("data-state", memo.error ? "odemeler:hata" : memo.done ? "odemeler:" + memo.done.kind : memo.refunded ? "odemeler:iade" : "odemeler:liste");
      const flash = memo.error ? ui.notice(ERRORS[memo.error] || "Bu ödeme iade edilemez. Yalnız başarılı ödeme iade edilir.", "warn") : memo.done ? ui.notice(memo.done.text, "ok") : memo.refunded ? ui.notice(memo.refunded + " iade edildi.", "ok") : "";
      memo.refunded = null;
      memo.error = null;
      memo.done = null;
      const rows = orders.map((order) => {
        const parent = state.parents.find((item) => item.id === order.parentId);
        return "<tr data-order=\"" + ui.esc(order.id) + "\" data-status=\"" + ui.esc(order.status) + "\"><th scope=\"row\">" + ui.esc(order.id) + "<span class=\"muted small line\">" + ui.esc(ui.shortDate(order.createdAt)) + "</span></th>" +
          "<td data-label=\"Ürün\">" + ui.esc(order.name) + "<span class=\"muted small line\">" + ui.esc(parent ? parent.name || parent.email : "") + "</span></td>" +
          "<td data-label=\"Tutar\">" + ui.money(order.amountKurus) + "</td>" +
          "<td data-label=\"Durum\"><span class=\"badge" + (order.status === "basarili" || order.status === "onaylandi" ? " badge-ok" : order.status === "odeme-bekliyor" ? " badge-wait" : order.status === "bekliyor" ? "" : " badge-full") + "\" data-test=\"odeme-durum\">" + LABELS[order.status] + "</span>" +
          (order.status === "odeme-bekliyor" ? "<span class=\"muted small line\">Son onay " + ui.esc(ui.dateTime(order.holdUntil)) + "</span>" : "") + "</td>" +
          "<td>" + (order.status === "basarili" || order.status === "onaylandi" ? ui.button("İade et", { kind: "ghost", "data-refund": order.id, "aria-label": order.id + " iade et" }) : "") +
          (order.status === "odeme-bekliyor" ? "<span class=\"muted small\">Üstteki kartta onaylayın</span>" : "") + "</td></tr>";
      }).join("");
      const pendingCards = waiting.length
        ? "<section class=\"approve-list\" data-test=\"onay-listesi\"><h2>Onay bekleyenler</h2><ul class=\"approve-cards\">" + waiting.map((order) => {
          const parent = state.parents.find((item) => item.id === order.parentId);
          return "<li class=\"approve-card\" data-pending=\"" + ui.esc(order.id) + "\"><p><strong>" + ui.esc(order.id) + "</strong> · " + ui.esc(order.name) + "</p>" +
            "<p class=\"muted small\">" + ui.esc(parent ? parent.name || parent.email : "") + " · " + ui.money(order.amountKurus) + " · Son onay " + ui.esc(ui.dateTime(order.holdUntil)) + "</p>" +
            "<div class=\"approve\">" + ui.button(order.kind === "kurs" ? "Ödeme geldi, kaydı onayla" : "Ödeme geldi, krediyi yükle", { "data-confirm": order.id, "data-test": "odeme-geldi" }) +
            ui.button("Ödeme gelmedi, iptal et", { kind: "ghost", "data-cancel": order.id, "data-test": "odeme-gelmedi" }) + "</div></li>";
        }).join("") + "</ul></section>"
        : "";
      main.innerHTML = head + flash + pendingCards +
        "<div class=\"table-wrap\"><table class=\"data table-cards\" data-test=\"odemeler\"><thead><tr><th scope=\"col\">Sipariş no</th><th scope=\"col\">Ürün</th><th scope=\"col\">Tutar</th><th scope=\"col\">Durum</th><th scope=\"col\"><span class=\"sr-only\">İşlem</span></th></tr></thead><tbody>" + rows + "</tbody></table></div>";
      main.querySelectorAll("[data-confirm]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-confirm");
          const result = rules.confirmPayment(App.store.state(), id, App.store.now());
          if (!result.ok) memo.error = result.reason;
          else {
            App.store.save(result.state);
            App.store.track("odeme_basarili");
            memo.done = { kind: "onaylandi", text: id + " onaylandı. " + (result.order.kind === "kurs" ? "Kurs kaydı yapıldı." : "Kredi veliye yüklendi.") + " Veliye bildirim düştü." };
          }
          App.router.render();
        });
      });
      main.querySelectorAll("[data-cancel]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-cancel");
          ui.dialog({
            title: "Ödeme gelmedi",
            text: id + " siparişi iptal edilir. Kredi yüklenmez, tutulan yer boşalır. Veliye bildirim düşer.",
            confirmLabel: "İptal et",
            danger: true,
            onConfirm() {
              const result = rules.cancelPayment(App.store.state(), id, App.store.now());
              if (!result.ok) memo.error = result.reason;
              else {
                App.store.save(result.state);
                memo.done = { kind: "iptal", text: id + " iptal edildi." };
              }
              App.router.render();
            },
          });
        });
      });
      main.querySelectorAll("[data-refund]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-refund");
          ui.dialog({
            title: "İade et",
            text: id + " siparişinin durumu 'İade edildi' olur.",
            confirmLabel: "İade et",
            danger: true,
            onConfirm() {
              const result = rules.refundOrder(App.store.state(), id, App.store.now());
              if (!result.ok) memo.error = result.reason;
              else {
                App.store.save(result.state);
                memo.refunded = id;
              }
              App.router.render();
            },
          });
        });
      });
    },
  });
})();
