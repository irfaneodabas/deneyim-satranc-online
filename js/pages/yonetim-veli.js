globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "yonetim-veli-:id",
  role: "yonetici",
  menu: "yonetim-veliler",
  title: "Veli detayı",
  sample(state) {
    return state.parents.length ? state.parents[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const parent = state.parents.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#yonetim-veliler\">Velilere dön</a></p>";
    if (!parent) {
      main.innerHTML = back + ui.empty("Veli bulunamadı", "Bu veli yok.");
      return;
    }
    const view = rules.creditView(state, parent.id, now);
    const children = state.children.filter((child) => child.parentId === parent.id);
    const reasons = {
      period_grant: "Paket",
      booking: "Ders ayırma",
      refund_parent_cancel: "Veli iptali, iade",
      refund_teacher_cancel: "Hoca iptali, iade",
      admin_adjust: "Yönetici düzeltmesi",
    };
    const entries = state.creditEntries
      .filter((entry) => entry.parentId === parent.id)
      .slice()
      .reverse()
      .map((entry) =>
        "<tr><td>" + ui.date(entry.createdAt) + "</td><td>" + ui.esc(reasons[entry.reason] || entry.reason) + (entry.note ? "<span class=\"muted small line\">" + ui.esc(entry.note) + "</span>" : "") + "</td>" +
        "<td class=\"num\">" + (entry.amount > 0 ? "+" : "") + entry.amount + "</td><td>" + (Date.parse(entry.expiresAt) > now.getTime() ? ui.date(entry.expiresAt) : "Yandı") + "</td></tr>")
      .join("");
    const messages = {
      miktar: "Sıfırdan farklı bir tam sayı yazın. Düşmek için eksi yazın.",
      eksi: "Bakiye eksiye düşemez.",
      yok: "Veli bulunamadı.",
    };

    main.innerHTML = back + ui.pageHead(parent.name || parent.email, parent.email) +
      "<div class=\"split\"><div>" +
      ui.card("<dl class=\"facts\"><div><dt>Telefon</dt><dd>" + ui.esc(parent.phone || "-") + "</dd></div>" +
        "<div><dt>Çocuk</dt><dd>" + ui.esc(children.map((child) => child.name + " (" + child.age + ")").join(", ") || "-") + "</dd></div>" +
        "<div><dt>Kredi</dt><dd data-test=\"veli-bakiye\">" + view.balance + "</dd></div>" +
        "<div><dt>En yakın bitiş</dt><dd>" + (view.expiresAt ? ui.date(view.expiresAt) : "-") + "</dd></div></dl>") +
      "</div><div>" +
      ui.card("<h2>Kredi düzelt</h2><form id=\"adjust-form\" novalidate>" +
        ui.field("Miktar", "<input name=\"amount\" type=\"number\" step=\"1\" inputmode=\"numeric\" placeholder=\"2 ya da -2\" required>") +
        ui.field("Not", "<input name=\"note\" placeholder=\"Neden?\">") +
        "<p class=\"form-error\" id=\"adjust-error\" role=\"alert\"></p>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>") +
      "</div></div>" +
      "<section class=\"block\"><h2>Kredi hareketleri</h2>" +
      (entries ? "<div class=\"table-wrap\"><table class=\"data\"><thead><tr><th scope=\"col\">Tarih</th><th scope=\"col\">Neden</th><th scope=\"col\" class=\"num\">Kredi</th><th scope=\"col\">Bitiş</th></tr></thead><tbody>" + entries + "</tbody></table></div>" : ui.empty("Hareket yok", "Bu velinin kredi hareketi yok.")) +
      "</section>";

    main.querySelector("#adjust-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(event.target);
      const note = String(values.note || "").trim() || "Yönetici düzeltmesi";
      const result = rules.adjustCredit(App.store.state(), parent.id, Number(values.amount), note, App.store.now());
      if (!result.ok) {
        main.querySelector("#adjust-error").textContent = messages[result.reason] || "Kaydedilemedi.";
        return;
      }
      App.store.save(result.state);
      ui.toast("Kredi güncellendi.");
      App.router.render();
    });
  },
});
