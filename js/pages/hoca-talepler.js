globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const memo = { result: null, error: null };

  App.router.register({
    name: "hoca-talepler",
    role: "hoca",
    title: "Talepler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const r = App.requestUi;
      const state = App.store.state();
      const now = App.store.now();
      const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
      const all = (state.requests || []).filter((item) => item.teacherId === teacher.id).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const pending = all.filter((item) => item.status === "bekliyor");
      const closed = all.filter((item) => item.status !== "bekliyor").sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt));
      const notices = rules.teacherNotificationsFor(state, teacher.id, now);
      const reasons = { link: "Meet bağlantınız yok. Profilden ekleyince onaylayabilirsiniz.", sure: "24 saat geçti, talep düştü.", durum: "Bu talep artık açık değil.", gecmis: "Ders saati geçti." };

      function who(item) {
        const parent = state.parents.find((entry) => entry.id === item.parentId);
        const child = state.children.find((entry) => entry.id === item.childId);
        return (child ? child.name + " (" + child.age + ")" : "") + (parent ? " · Veli: " + (parent.name || parent.email) : "");
      }

      function card(item, open) {
        return "<li class=\"request\" data-request=\"" + ui.esc(item.id) + "\" data-status=\"" + ui.esc(item.status) + "\"><div>" +
          "<p class=\"booking-when\">" + ui.dateTime(item.startsAt) + " · " + item.durationMinutes + " dk</p>" +
          "<p><strong>" + ui.esc(r.KIND[item.kind]) + "</strong> · " + ui.esc(who(item)) + "</p>" +
          "<p data-test=\"talep-konu\">Konu: <strong>" + ui.esc(r.TOPIC[item.topic || "hoca-karar"]) + "</strong></p>" +
          "<p><span class=\"badge\">" + ui.esc(r.STATUS[item.status]) + "</span> <span class=\"muted small\">" + item.credits + " kredi " + (item.status === "bekliyor" ? "ayrıldı" : item.status === "onaylandi" ? "düştü" : "geri döndü") + "</span></p>" +
          (open ? "<p class=\"muted small\">Son cevap: " + ui.dateTime(item.expiresAt) + "</p>" : "") + "</div>" +
          (open ? "<div class=\"actions\">" + ui.button("Onayla", { "data-approve": item.id }) + ui.button("Reddet", { kind: "ghost", "data-reject": item.id }) + "</div>" : "") + "</li>";
      }

      const noticeLabels = { "talep-geldi": "Yeni ders talebi", "talep-dustu": "Talep 24 saatte cevapsız kaldı, düştü" };
      const noticeList = notices.length
        ? "<section class=\"block\"><h2>Bildirimler</h2><ul class=\"mails\" data-test=\"hoca-bildirim\">" + notices.slice(0, 8).map((item) => {
          const request = all.find((entry) => entry.id === item.requestId);
          return "<li class=\"mail\" data-kind=\"" + ui.esc(item.kind) + "\"><p><strong>" + ui.esc(noticeLabels[item.kind] || item.kind) + "</strong>" + (request ? ": " + ui.dateTime(request.startsAt) + ", " + ui.esc(r.KIND[request.kind]) : "") + "</p><p class=\"muted small\">" + ui.dateTime(item.at) + "</p></li>";
        }).join("") + "</ul><p class=\"tag tag-demo\">Demo: gerçek sitede e-posta ile gelir</p></section>"
        : "";

      let stateName = all.length ? (pending.length ? "bekliyor" : "liste") : "bos";
      if (memo.error) stateName = "hata";
      else if (memo.result) stateName = memo.result;
      main.setAttribute("data-state", "talepler:" + stateName);
      const flash = memo.error ? ui.notice(reasons[memo.error] || "İşlem yapılamadı.", "warn") : memo.result === "onaylandi" ? ui.notice("Onaylandı. Ders açıldı, velinin kredisi düştü.", "ok") : memo.result === "reddedildi" ? ui.notice("Reddedildi. Velinin kredisi geri döndü.", "ok") : "";
      memo.error = null;
      memo.result = null;
      main.innerHTML = ui.pageHead("Ders talepleri", teacher.name) + flash +
        ui.infoLine("Cevap süresi " + rules.REQUEST_HOURS + " saat. Cevap vermezseniz talep düşer, velinin kredisi geri döner.", " <a href=\"#hoca-musaitlik\">Müsaitlik</a>") +
        "<section class=\"block\"><h2>Cevap bekleyen</h2>" + (pending.length ? "<ul class=\"requests\" data-test=\"bekleyen\">" + pending.map((item) => card(item, true)).join("") + "</ul>" : ui.empty("Bekleyen talep yok", "Veliler müsaitlik saatlerinizden ders isteyince burada görünür.")) + "</section>" +
        (closed.length ? "<section class=\"block\"><h2>Geçmiş</h2><ul class=\"requests\">" + closed.map((item) => card(item, false)).join("") + "</ul></section>" : "") + noticeList;

      function act(fn, ok) {
        return (event) => {
          const id = event.currentTarget.getAttribute(ok === "onaylandi" ? "data-approve" : "data-reject");
          const result = fn(App.store.state(), id, App.store.now());
          if (!result.ok) memo.error = result.reason;
          else {
            App.store.save(result.state);
            memo.result = ok;
          }
          App.router.render();
        };
      }
      main.querySelectorAll("[data-approve]").forEach((button) => button.addEventListener("click", act(rules.approveRequest, "onaylandi")));
      main.querySelectorAll("[data-reject]").forEach((button) => button.addEventListener("click", act(rules.rejectRequest, "reddedildi")));
    },
  });
})();
