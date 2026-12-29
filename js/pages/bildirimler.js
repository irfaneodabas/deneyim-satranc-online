globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "bildirimler",
  role: "veli",
  title: "Bildirimler",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    const label = "<p class=\"tag tag-demo\" data-test=\"demo-etiket\">Demo: gerçek sitede e-posta ile gelir</p>";
    if (!parent) {
      main.innerHTML = ui.pageHead("Bildirimler") + label + ui.empty("Giriş yapmadınız", "Size gelecek e-postaları görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const state = App.store.state();
    const now = App.store.now();
    const list = rules.notificationsFor(state, parent.id, now);

    function lessonParts(item) {
      const lesson = state.lessons.find((entry) => entry.id === item.lessonId);
      const teacher = lesson ? state.teachers.find((entry) => entry.id === lesson.teacherId) : null;
      const booking = state.bookings.find((entry) => entry.id === item.bookingId);
      const child = booking ? state.children.find((entry) => entry.id === booking.childId) : null;
      return { lesson, teacher, booking, child };
    }

    function lessonLine(parts) {
      return "<p><strong>" + ui.esc(parts.lesson.title) + "</strong>, " + ui.dateTime(parts.lesson.startsAt) + " (Türkiye saati)</p>" +
        "<p class=\"muted small\">Hoca: " + ui.esc(parts.teacher ? parts.teacher.name : "") + (parts.child ? " · Çocuk: " + ui.esc(parts.child.name) : "") + "</p>";
    }

    function meet(parts) {
      return parts.teacher && parts.teacher.meetUrl ? "<p class=\"muted small\">Ders linki</p>" + ui.copyLink(parts.teacher.meetUrl) : "";
    }

    function mail(item) {
      const parts = item.lessonId ? lessonParts(item) : null;
      let subject = "";
      let body = "";
      if (item.kind === "ders-onayi" && parts && parts.lesson) {
        subject = "Ders onayı: " + parts.lesson.title;
        body = "<p>Yeriniz ayrıldı. " + rules.creditsOf(parts.lesson) + " kredi düştü.</p>" + lessonLine(parts) +
          "<p>" + ui.esc(ui.dateTime(rules.freeCancelUntil(parts.lesson))) + " saatine kadar ücretsiz iptal.</p>" + meet(parts);
      } else if (item.kind === "hatirlatma" && parts && parts.lesson) {
        subject = "Hatırlatma: dersiniz 24 saat sonra";
        body = lessonLine(parts) + "<p>Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce Derslerim sayfasında açılır.</p>" + meet(parts);
      } else if (item.kind === "veli-iptali" && parts && parts.lesson) {
        const refunded = parts.booking && parts.booking.cancelled && parts.booking.cancelled.refunded;
        subject = "İptal onayı: " + parts.lesson.title;
        body = lessonLine(parts) + "<p>" + (refunded ? rules.creditsOf(parts.lesson) + " kredi hesabınıza geri geldi." : "Ücretsiz iptal süresi geçtiği için kredi geri gelmedi.") + "</p>";
      } else if (item.kind === "hoca-iptali" && parts && parts.lesson) {
        subject = "Hoca dersi iptal etti: " + parts.lesson.title;
        body = lessonLine(parts) + "<p>" + rules.creditsOf(parts.lesson) + " kredi hesabınıza geri geldi. Takvimden başka bir ders seçebilirsiniz.</p>";
      } else if (item.kind === "paket-bitiyor") {
        const view = rules.creditView(state, parent.id, now);
        subject = "Paketiniz " + ui.date(item.endsAt) + " tarihinde bitiyor";
        body = "<p>Bitiş tarihinde kalan kredi yanar." + (view.balance ? " Şu an " + view.balance + " krediniz var." : "") + "</p><p>Paket kendiliğinden yenilenmez.</p>" + App.shell.renewButton(parent.id, view, "ghost");
      } else if ((item.kind === "odeme-onaylandi" || item.kind === "odeme-iptal") && item.orderId) {
        const order = (state.orders || []).find((entry) => entry.id === item.orderId);
        if (!order) return "";
        const done = item.kind === "odeme-onaylandi";
        subject = done ? "Ödemeniz onaylandı: " + order.name : "Siparişiniz iptal edildi: " + order.name;
        body = "<p>Sipariş no " + ui.esc(order.id) + ", " + ui.money(order.amountKurus) + ".</p>" +
          (done
            ? "<p>" + (order.kind === "kurs" ? "Kurs kaydınız kesinleşti. Derslerim sayfasında görünür." : "Krediler hesabınıza yüklendi. Dersler sayfasından ders ayırabilirsiniz.") + "</p>"
            : "<p>" + (order.failReason === "sure" ? "Ödeme 24 saat içinde onaylanmadı." : "Kulüp ödemeyi göremedi.") + " Ödediyseniz kulübe WhatsApp'tan yazın.</p>");
      } else if (item.kind.indexOf("talep-") === 0 && item.requestId) {
        const request = (state.requests || []).find((entry) => entry.id === item.requestId);
        if (!request) return "";
        const teacher = state.teachers.find((entry) => entry.id === request.teacherId);
        const when = "<p><strong>" + ui.esc(App.requestUi.KIND[request.kind]) + "</strong>, " + ui.dateTime(request.startsAt) + " (Türkiye saati)</p><p class=\"muted small\">Hoca: " + ui.esc(teacher ? teacher.name : "") + "</p>";
        const texts = {
          "talep-gonderildi": ["Ders talebiniz hocaya gitti", "<p>" + request.credits + " kredi ayrıldı. Hoca " + rules.REQUEST_HOURS + " saat içinde cevap verir.</p>"],
          "talep-onaylandi": ["Ders talebiniz onaylandı", "<p>Ders açıldı, " + request.credits + " kredi düştü.</p>" + (parts && parts.teacher ? meet(parts) : "")],
          "talep-reddedildi": ["Ders talebiniz reddedildi", "<p>" + request.credits + " kredi hesabınıza geri geldi.</p>"],
          "talep-dustu": ["Ders talebinize 24 saatte cevap gelmedi", "<p>Talep düştü. " + request.credits + " kredi hesabınıza geri geldi.</p>"],
        };
        if (!texts[item.kind]) return "";
        subject = texts[item.kind][0];
        body = when + texts[item.kind][1];
      } else {
        return "";
      }
      return "<li class=\"mail\" data-kind=\"" + ui.esc(item.kind) + "\"><details" + (item === list[0] ? " open" : "") + "><summary>" +
        "<span class=\"mail-from\">Deneyim Satranç Online</span><span class=\"mail-subject\">" + ui.esc(subject) + "</span>" +
        "<span class=\"mail-date muted small\">" + ui.dateTime(item.at) + "</span></summary>" +
        "<div class=\"mail-body\"><p class=\"muted small\">Kime: " + ui.esc(parent.email) + "</p>" + body + "</div></details></li>";
    }

    const items = list.map(mail).join("");
    main.innerHTML = ui.pageHead("Bildirimler", "Size gidecek e-postaların kopyası.") + label +
      "<div class=\"help-row\">" + ui.infoLine("Ders onayı, iptal ve hoca iptali işlem anında; hatırlatma dersten 24 saat önce; paket uyarısı bitişten " + rules.RENEW_WARNING_DAYS + " gün önce gelir.") + "</div>" +
      (items ? "<ul class=\"mails\">" + items + "</ul>" : ui.empty("Henüz bildirim yok", "Ders ayırdığınızda onay e-postası burada görünür.", ui.button("Dersleri gör", { href: "#dersler" })));
  },
});
