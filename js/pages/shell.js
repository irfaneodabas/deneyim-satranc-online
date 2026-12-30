globalThis.App = globalThis.App || {};

globalThis.App.shell = (function () {
  const App = globalThis.App;
  const MVP = true;

  const menus = {
    veli: [
      { href: "dersler", label: "Dersler" },
      { href: "kurslar", label: "Kurslar" },
      { href: "hocalar", label: "Hocalar" },
      { href: "magaza", label: "Mağaza" },
      { href: "derslerim", label: "Derslerim", signedIn: true },
      { href: "bildirimler", label: "Bildirimler", signedIn: true, phoneOnly: true },
      { href: "piyon", label: "Piyon" },
      { href: "yardim", label: "Yardım" },
    ],
    hoca: [
      { href: "hoca-dersler", label: "Derslerim" },
      { href: "hoca-ders-ac", label: "Ders aç" },
      { href: "hoca-talepler", label: "Talepler" },
      { href: "hoca-musaitlik", label: "Müsaitlik" },
      { href: "hoca-profil", label: "Profil" },
    ],
    yonetici: [
      { href: "yonetim-hocalar", label: "Hocalar" },
      { href: "yonetim-veliler", label: "Veliler" },
      { href: "yonetim-odemeler", label: "Ödemeler" },
    ],
  };

  const ICONS = {
    ev: "<path d=\"M3 11.5 12 4l9 7.5\"/><path d=\"M5.5 10v10h5v-6h3v6h5V10\"/>",
    takvim: "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15.5\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/>",
    kitap: "<path d=\"M12 6.5C10 5 7 4.5 3.5 5v14c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5z\"/><path d=\"M12 6.5v14\"/>",
    kisi: "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 20.5c1.2-4 4.3-6 8-6s6.8 2 8 6\"/>",
    arti: "<rect x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"3\"/><path d=\"M12 8v8M8 12h8\"/>",
    gelen: "<path d=\"M3.5 13.5 6 5h12l2.5 8.5v6h-17z\"/><path d=\"M3.5 13.5H9l1 2.5h4l1-2.5h5.5\"/>",
    grup: "<circle cx=\"9\" cy=\"8.5\" r=\"3.5\"/><path d=\"M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5\"/><path d=\"M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.8.8 3 2.6 3.5 5.2\"/>",
    hedef: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
    plan: "<rect x=\"4.5\" y=\"3.5\" width=\"15\" height=\"17\" rx=\"2\"/><path d=\"M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4\"/>",
    video: "<rect x=\"2.5\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m15.5 10.5 6-3.5v10l-6-3.5\"/>",
    kart: "<rect x=\"2.5\" y=\"5\" width=\"19\" height=\"14\" rx=\"2\"/><path d=\"M2.5 9.5h19M6 15h4\"/>",
  };

  const tabs = {
    veli: [
      { href: "tanitim", label: "Ana sayfa", icon: "ev", routes: ["tanitim"] },
      { href: "dersler", label: "Dersler", icon: "takvim", routes: ["dersler", "ders-:id", "talep"] },
      { href: "magaza", label: "Mağaza", icon: "kitap", routes: ["magaza", "magaza-:id", "kurslar", "kurs-:id"] },
      { href: "hesap", label: "Hesabım", icon: "kisi", routes: ["hesap", "giris", "derslerim", "bildirimler", "odeme-:id", "odeme-linki-:id", "kurs-kayit-:id", "onay-:id", "iptal-:id", "ertele-:id"] },
    ],
    hoca: [
      { href: "hoca-dersler", label: "Derslerim", icon: "takvim", routes: ["hoca-dersler", "hoca-ders-:id"] },
      { href: "hoca-ders-ac", label: "Ders aç", icon: "arti", routes: ["hoca-ders-ac"] },
      { href: "hoca-talepler", label: "Talepler", icon: "gelen", routes: ["hoca-talepler"] },
      { href: "hoca-profil", label: "Profil", icon: "kisi", routes: ["hoca-profil", "hoca-musaitlik"] },
    ],
    yonetici: [
      { href: "yonetim-hocalar", label: "Hocalar", icon: "kisi", routes: ["yonetim-hocalar"] },
      { href: "yonetim-veliler", label: "Veliler", icon: "grup", routes: ["yonetim-veliler", "yonetim-veli-:id"] },
      { href: "yonetim-odemeler", label: "Ödemeler", icon: "kart", routes: ["yonetim-odemeler"] },
    ],
  };

  function icon(name) {
    return "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + ICONS[name] + "</svg>";
  }

  function tabBar(route) {
    const session = App.store.session();
    const name = route ? route.name : "";
    const signedIn = Boolean(App.auth.currentParent());
    const items = (tabs[session.role] || tabs.veli).map((tab) => {
      const on = tab.routes.indexOf(name) !== -1;
      const href = tab.href === "hesap" && !signedIn ? "giris" : tab.href;
      return "<a href=\"#" + href + "\" data-tab=\"" + tab.href + "\"" + (on ? " aria-current=\"page\"" : "") + ">" + icon(tab.icon) + "<span>" + tab.label + "</span></a>";
    }).join("");
    return "<div class=\"tabbar-inner tabs-" + (tabs[session.role] || tabs.veli).length + "\">" + items + "</div>";
  }

  const roles = [
    { id: "veli", label: "Veli" },
    { id: "hoca", label: "Hoca" },
    { id: "yonetici", label: "Yönetici" },
  ];

  function roleBar() {
    const session = App.store.session();
    const state = App.store.state();
    const ui = App.ui;
    const buttons = roles
      .map((role) => "<button type=\"button\" class=\"role" + (session.role === role.id ? " is-on" : "") + "\" data-role=\"" + role.id + "\" aria-pressed=\"" + (session.role === role.id) + "\">" + role.label + "</button>")
      .join("");
    const teacherPick = session.role === "hoca"
      ? "<label class=\"role-teacher\"><span class=\"sr-only\">Hoca</span><select id=\"role-teacher\">" +
        state.teachers.map((teacher) => "<option value=\"" + ui.esc(teacher.id) + "\"" + (teacher.id === session.teacherId ? " selected" : "") + ">" + ui.esc(teacher.name) + "</option>").join("") +
        "</select></label>"
      : "";
    return "<div class=\"rolebar-inner\"><span class=\"rolebar-label\">Demo</span><div class=\"roles\" role=\"group\" aria-label=\"Rol seç\">" + buttons + "</div>" + teacherPick +
      (session.role === "veli" && session.levelProfile ? "<button type=\"button\" class=\"role role-fresh\" id=\"demo-fresh\">Yeni veli<span class=\"role-long\"> gibi bak</span></button>" : "") +
      "<a class=\"role role-flows\" href=\"flows.html\" target=\"_blank\" rel=\"noopener\">Tüm akışlar</a>" +
      "<button type=\"button\" class=\"role role-reset\" id=\"demo-reset\">Demoyu sıfırla</button></div>";
  }

  function nav(route) {
    const session = App.store.session();
    const ui = App.ui;
    const active = route ? route.name : "";
    const signedIn = Boolean(App.auth.currentParent());
    const links = menus[session.role]
      .filter((item) => !item.signedIn || signedIn)
      .map((item) => "<a href=\"#" + item.href + "\"" + (item.phoneOnly ? " class=\"menu-phone\"" : "") + (active === item.href || (route && route.menu === item.href) ? " aria-current=\"page\"" : "") + ">" + item.label + "</a>")
      .join("");
    let account = "";
    if (session.role === "veli") {
      const parent = App.auth.currentParent();
      const view = parent ? App.rules.creditView(App.store.state(), parent.id, App.store.now()) : null;
      account = parent
        ? "<a class=\"nav-credit" + (view.endingSoon ? " is-warn" : "") + "\" href=\"#hesap\" data-test=\"kredi-rozeti\" aria-label=\"" + view.balance + " kredi, Hesabım\">" + ui.creditBadge(view.balance) +
          "<span class=\"nav-expiry\" data-test=\"bitis\">" + (view.expiresAt ? "Bitiş " + ui.shortDate(view.expiresAt) : "Paket yok") + "</span></a>" +
          "<a class=\"nav-bell\" href=\"#bildirimler\" data-test=\"zil\"" + (route && route.name === "bildirimler" ? " aria-current=\"page\"" : "") + "><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3a6 6 0 0 0-6 6v3.6L4.3 16h15.4L18 12.6V9a6 6 0 0 0-6-6zm-2.2 15a2.3 2.3 0 0 0 4.4 0z\"/></svg><span class=\"sr-only\">Bildirimler</span></a>" +
          "<a class=\"nav-account\" href=\"#hesap\">Hesabım</a><button type=\"button\" class=\"link\" id=\"sign-out\">Çıkış</button>"
        : "<a class=\"btn btn-small btn-ghost\" href=\"#giris\" data-test=\"ust-giris\">Giriş</a>";
    }
    return "<nav class=\"menu\" aria-label=\"Ana menü\">" + links + "</nav><div class=\"account\">" + account + "</div>";
  }

  function panelFooter() {
    const ui = App.ui;
    return "<div class=\"footer-inner footer-panel\"><p>" + ui.esc(App.data.club.name) + " · Demo panel. Veriler yalnız bu tarayıcıda durur.</p></div>";
  }

  function footer() {
    const ui = App.ui;
    const c = App.data.club.contact;
    return "<div class=\"footer-inner\">" +
      "<div><p class=\"logo logo-small\">DENEYİM <span>SATRANÇ</span></p><p>" + ui.esc(App.data.club.name) + "</p><p>" + ui.esc(c.address) + "</p>" +
      "<ul class=\"footer-links\"><li><a href=\"#magaza\" data-test=\"alt-magaza\">Mağaza</a></li><li><a href=\"#yardim\" data-test=\"alt-yardim\">Yardım</a></li><li><a href=\"#piyon\">Piyon</a></li><li><a href=\"#dersler\">Dersler</a></li><li><a href=\"#kurslar\">Kurslar</a></li><li><a href=\"#hocalar\">Hocalar</a></li><li><a href=\"#seviye\">Seviye tespiti</a></li><li><a href=\"#tanisma\">Ücretsiz tanışma</a></li><li><a href=\"#aydinlatma\">Aydınlatma metni</a></li><li><a href=\"flows.html\">Akış haritası</a></li></ul></div>" +
      "<ul class=\"contact\">" +
      "<li>Telefon: <a href=\"" + c.phoneHref + "\">" + ui.esc(c.phone) + "</a></li>" +
      "<li>WhatsApp: <a href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a></li>" +
      "<li>E-posta: <a href=\"mailto:" + c.email + "\">" + ui.esc(c.email) + "</a></li>" +
      "<li>Instagram: <a href=\"" + c.instagramHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.instagram) + "</a></li>" +
      "<li>YouTube: <a href=\"" + c.youtubeHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.youtube) + "</a></li>" +
      "</ul></div><p class=\"footer-note\">Bu sayfa bir demodur. Ödeme ve giriş gerçek değildir; veriler yalnız bu tarayıcıda durur.</p>";
  }

  function bind() {
    document.querySelectorAll("[data-role]").forEach((button) => {
      button.addEventListener("click", () => {
        const role = button.getAttribute("data-role");
        App.store.setSession({ role });
        App.router.go(App.router.home(role));
      });
    });
    const teacher = document.getElementById("role-teacher");
    if (teacher) {
      teacher.addEventListener("change", () => {
        App.store.setSession({ teacherId: teacher.value });
        App.router.render();
      });
    }
    const fresh = document.getElementById("demo-fresh");
    if (fresh) {
      fresh.addEventListener("click", () => {
        App.store.setSession({ levelProfile: null, parentId: null, flow: null });
        App.ui.toast("Yeni gelen veli gibi bakıyorsunuz. Seviye testiyle başlayın.");
        App.router.go("tanitim");
      });
    }
    document.getElementById("demo-reset").addEventListener("click", () => {
      App.ui.dialog({
        title: "Demoyu sıfırla",
        text: "Bu tarayıcıdaki bütün demo verisi silinir ve başlangıç verisi geri gelir.",
        confirmLabel: "Sıfırla",
        danger: true,
        onConfirm() {
          App.store.reset();
          App.ui.toast("Demo başlangıç haline döndü.");
          App.router.go("tanitim");
        },
      });
    });
    const signOut = document.getElementById("sign-out");
    if (signOut) {
      signOut.addEventListener("click", () => {
        App.auth.signOut();
        App.store.setSession({ flow: null, returnTo: null });
        App.router.go("tanitim");
      });
    }
  }

  const stickyRoutes = ["tanitim", "kurslar", "kurs-:id", "ders-:id", "hocalar", "magaza", "magaza-:id", "piyon", "yardim", "derslerim"];

  function stickyAction(route, parent) {
    const ui = App.ui;
    const c = App.data.club.contact;
    if (route.name === "yardim") return "<a class=\"btn btn-primary btn-wa\" href=\"" + ui.esc(c.whatsappHref) + "\" target=\"_blank\" rel=\"noopener\" data-test=\"sabit-cta\">WhatsApp'tan sorun</a>";
    if (route.name === "ders-:id") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"ayir\">Dersi ayır</button>";
    if (route.name === "piyon") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"piyon\">Erken erişime katıl</button>";
    if (route.name === "kurs-:id") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"gruplar\">Bu kursa kaydol</button>";
    if (parent) return "<a class=\"btn btn-primary\" href=\"#dersler\" data-test=\"sabit-cta\">Ders ayır</a>";
    return "<a class=\"btn btn-primary\" href=\"#tanisma\" data-test=\"sabit-cta\">Ücretsiz tanışma iste</a>";
  }

  function sticky(route) {
    const host = document.getElementById("sabit");
    if (!host) return;
    const session = App.store.session();
    const leveled = Boolean(route) && route.name === "tanitim" && Boolean(session.levelProfile) && Boolean(App.shopUi && App.shopUi.offer());
    const action = Boolean(route) && !leveled && session.role === "veli" && stickyRoutes.indexOf(route.name) !== -1 ? stickyAction(route, App.auth.currentParent()) : "";
    if (!action) {
      host.hidden = true;
      host.innerHTML = "";
      document.body.classList.remove("has-sabit");
      return;
    }
    host.innerHTML = "<div class=\"sabit-inner\">" + action + "</div>";
    host.hidden = false;
    document.body.classList.add("has-sabit");
    const toJoin = host.querySelector("[data-sabit=piyon]");
    if (toJoin) toJoin.addEventListener("click", () => {
      const cta = document.querySelector("#app [data-scroll]");
      if (cta) cta.click();
    });
    const toGroups = host.querySelector("[data-sabit=gruplar]");
    if (toGroups) toGroups.addEventListener("click", showGroups);
    const toBook = host.querySelector("[data-sabit=ayir]");
    if (toBook) {
      toBook.addEventListener("click", startBooking);
      globalThis.requestAnimationFrame(() => {
        if (!document.querySelector("#app [data-test=ayir]")) {
          host.hidden = true;
          document.body.classList.remove("has-sabit");
        }
      });
    }
  }

  function startBooking() {
    const target = document.querySelector("#app [data-test=ayir]");
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: App.router.calmMotion() ? "auto" : "smooth" });
    target.click();
  }

  function showGroups() {
    const target = document.querySelector("#app .course-groups-card");
    if (!target) return;
    target.classList.add("is-hedef");
    target.scrollIntoView({ block: "start", behavior: App.router.calmMotion() ? "auto" : "smooth" });
    const first = target.querySelector("[data-group]");
    if (first) first.focus({ preventScroll: true });
  }

  function bandAction(order) {
    const ui = App.ui;
    const flow = App.store.session().flow;
    if (order.kind === "kurs") return ui.button("Derslerim", { href: "#derslerim", kind: "ghost", "data-test": "onay-bandi-git" });
    if (flow && flow.kind === "ders" && flow.lessonId) return ui.button("Seçtiğiniz derse dönün", { href: "#ders-" + flow.lessonId, "data-test": "onay-bandi-git" });
    return ui.button("Ders ayır", { href: "#dersler", kind: "ghost", "data-test": "onay-bandi-git" });
  }

  function celebrate(main) {
    const session = App.store.session();
    const parent = App.auth.currentParent();
    if (session.role !== "veli" || !parent) return;
    const order = App.rules.uncelebrated(App.store.state(), parent.id);
    if (!order) return;
    const marked = App.rules.markCelebrated(App.store.state(), order.id, App.store.now());
    if (!marked.ok) return;
    App.store.save(marked.state);
    const ui = App.ui;
    const band = document.createElement("section");
    band.className = "approved-band";
    band.setAttribute("data-test", "onay-bandi");
    band.setAttribute("role", "status");
    band.innerHTML = ui.video({ name: "onay", ratio: "square", className: "clip-small", label: "Onay videosu: satranç tahtasının başında gülümseyen çocuk" }) + "<div><p class=\"success-title\">Kaydınız onaylandı</p>" +
      "<p>" + ui.esc(order.name) + " · Sipariş no " + ui.esc(order.id) + ". " + (order.kind === "kurs" ? "Kurs yeriniz kesinleşti." : "Krediler hesabınızda.") + "</p></div>" +
      bandAction(order);
    main.prepend(band);
    if (App.fx && App.fx.confetti) App.fx.confetti(band);
  }

  function isField(target) {
    return Boolean(target && target.matches && target.matches("input:not([type=checkbox]):not([type=radio]), textarea, select"));
  }

  document.addEventListener("focusin", (event) => {
    if (isField(event.target)) document.body.classList.add("is-typing");
  });
  function settleTyping() {
    const active = document.activeElement;
    if (!active || !active.closest || !active.closest("form")) document.body.classList.remove("is-typing");
  }

  document.addEventListener("focusout", () => {
    setTimeout(settleTyping, 0);
  });

  function consentBox(name, text) {
    return "<label class=\"consent\"><input type=\"checkbox\" name=\"" + name + "\" data-test=\"onay-kutusu\"><span>" + text +
      "</span></label><p class=\"small consent-link\">Ayrıntı: <a href=\"#aydinlatma\">Aydınlatma metni</a></p>";
  }

  function piyonForm(prefix) {
    const ui = App.ui;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    if (parent && App.rules.piyonNewsOn(state, parent.id)) {
      return "<div class=\"piyon-join\" data-test=\"piyon-katildi\">" + ui.notice("Piyon haber listesindesiniz (" + parent.email + "). Hesabım'dan kapatabilirsiniz. Bu demoda kimseye e-posta gönderilmez.", "ok") + (prefix === "piyon" ? "<p><a href=\"#piyon-sira\" data-test=\"sira-git\">Sıranızı görün</a></p>" : "") + "</div>";
    }
    const mine = App.store.session().piyonEmail;
    if (!parent && mine && (state.piyonList || []).some((item) => item.email === mine && item.active)) {
      return "<div class=\"piyon-join\" data-test=\"piyon-katildi\">" + ui.notice("Listeye eklendi (" + mine + "). Bu demoda kimseye e-posta gönderilmedi.", "ok") + (prefix === "piyon" ? "<p><a href=\"#piyon-sira\" data-test=\"sira-git\">Sıranızı görün</a></p>" : "") + "</div>";
    }
    if (parent) {
      return "<form class=\"piyon-join\" id=\"" + prefix + "-form\" data-mode=\"veli\" novalidate>" +
        ui.field("E-posta", "<input name=\"email\" type=\"email\" value=\"" + ui.esc(parent.email) + "\" readonly>") +
        "<p class=\"small\">Düğmeye basınca Piyon çıkış haberleri için ticari ileti onayı vermiş olursunuz. İstediğiniz an Hesabım'dan kapatırsınız. <a href=\"#aydinlatma\">Aydınlatma metni</a></p>" +
        "<p class=\"form-error\" role=\"alert\"></p>" +
        ui.button(prefix === "piyon" ? "Erken erişime katıl" : "Onaylıyorum, haber ver", { type: "submit", "data-test": "piyon-tek-tik" }) + (prefix === "piyon" ? draftLine() : ui.draftTag()) + "</form>";
    }
    return "<form class=\"piyon-join\" id=\"" + prefix + "-form\" data-mode=\"ziyaretci\" novalidate>" +
      ui.field("E-posta", "<input name=\"email\" type=\"email\" autocomplete=\"email\" required>") +
      consentBox("consent", "Piyon çıkınca bana e-postayla haber verilmesini kabul ediyorum (ticari ileti).") +
      "<p class=\"form-error\" role=\"alert\"></p>" +
      ui.button(prefix === "piyon" ? "Erken erişime katıl" : "Çıkınca haber ver", { type: "submit", "data-test": "piyon-katil" }) + (prefix === "piyon" ? draftLine() : ui.draftTag()) +
      "<p class=\"muted small\">Demo: e-posta yalnız bu tarayıcıda saklanır, kimseye gönderilmez.</p></form>";
  }

  function draftLine() {
    return "<p class=\"draft-line\" data-test=\"taslak\">Taslak, avukat onayı bekliyor</p>";
  }

  function bindPiyonForm(root, prefix) {
    const form = root.querySelector("#" + prefix + "-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const parent = App.auth.currentParent();
      const values = App.ui.formValues(form);
      const fields = form.getAttribute("data-mode") === "veli" && parent
        ? { parentId: parent.id, consent: true }
        : { email: values.email, consent: values.consent === "on" };
      const result = App.rules.joinPiyon(App.store.state(), fields, App.store.now());
      if (!result.ok) {
        form.querySelector(".form-error").textContent = result.reason === "onay" ? "Göndermek için onay kutusunu işaretleyin." : "Geçerli bir e-posta yazın.";
        return;
      }
      App.store.save(result.state);
      if (!fields.parentId) App.store.setSession({ piyonEmail: App.rules.normalizeEmail(values.email) });
      App.ui.toast("Listeye eklendi, bu demoda kimseye gönderilmedi.");
      if (prefix === "piyon") App.router.go("piyon-sira");
      else App.router.render();
    });
  }

  function fitText(card) {
    if (card.fit === "deneme") return "Denemek isteyene";
    if (card.fit === "haftalik") return "Haftada " + card.weeklyGroup + " grup dersi";
    return "Haftada " + card.weeklyGroup + " ders ya da bire bir";
  }

  function planCards(plans) {
    const ui = App.ui;
    const cards = App.rules.planCards(plans);
    const base = cards.find((card) => card.savePercent === 0) || cards[0];
    const items = cards.map((card) =>
      "<li class=\"plan" + (card.recommended ? " is-recommended" : "") + "\" data-plan=\"" + ui.esc(card.id) + "\">" +
      (card.recommended ? "<p class=\"plan-tag\">Önerilen</p>" : "") +
      "<h3 class=\"plan-name\">" + ui.esc(card.name) + "</h3>" +
      "<p class=\"plan-price\">" + ui.money(card.priceKurus) + "</p>" +
      "<p class=\"plan-fit\" data-test=\"kime\">" + ui.esc(fitText(card)) + "</p>" +
      "<p class=\"plan-mix\" data-test=\"karsilik\">30 günde " + card.groupLessons + " grup ya da " + card.oneToOneLessons + " bire bir ders</p>" +
      "<p class=\"plan-weeks\" data-test=\"hafta-karsilik\">" + ui.esc(card.weeksText) + "</p>" +
      "<p class=\"plan-unit\" data-test=\"ders-basi\">Ders başı <strong>" + ui.money(card.groupKurus) + "</strong></p>" +
      "<p class=\"plan-save" + (card.savePercent > 0 ? " is-save" : "") + "\" data-test=\"fark\">" +
      (card.savePercent > 0 ? "%" + card.savePercent + " daha ucuz" : "") + "</p>" +
      ui.button("Paketi al", { "data-buy": card.id, kind: card.recommended ? "primary" : "ghost", "aria-label": card.name + " paketini al" }) + "</li>").join("");
    return "<ul class=\"plans\">" + items + "</ul>" +
      "<p class=\"refund-line\" data-test=\"iade-satiri\">İlk alımda: 14 gün içinde ve hiç derse girilmediyse tam iade. " + ui.draftTag() + "</p>";
  }

  function bindBuy(root) {
    root.querySelectorAll("[data-buy]").forEach((button) => {
      button.addEventListener("click", () => {
        const planId = button.getAttribute("data-buy");
        const me = App.auth.currentParent();
        const ready = me && App.rules.isComplete(App.store.state(), me.id);
        const current = App.store.session().flow;
        if (current && current.kind === "ders" && ready) {
          App.store.setSession({ flow: Object.assign({}, current, { planId }) });
        } else {
          startFlow({ kind: "paket", planId, needsLogin: !ready, returnTo: "dersler" });
        }
        App.router.go(ready ? "odeme-" + planId : "giris");
      });
    });
  }

  function mvpFooter() {
    const ui = App.ui;
    const c = App.data.club.contact;
    return "<div class=\"footer-inner\">" +
      "<div><p class=\"logo logo-small\">DENEYİM <span>SATRANÇ</span></p><p>" + ui.esc(App.data.club.name) + "</p><p>" + ui.esc(c.address) + "</p>" +
      "<ul class=\"footer-links\"><li><a href=\"#gruplar\">Gruplar</a></li><li><a href=\"#antrenorler\">Antrenörler</a></li><li><a href=\"#seviye\">Seviye tespiti</a></li><li><a href=\"#basvuru\">Ön başvuru</a></li><li><a href=\"#aydinlatma\">Aydınlatma metni</a></li></ul></div>" +
      "<ul class=\"contact\">" +
      "<li>Telefon: <a href=\"" + c.phoneHref + "\">" + ui.esc(c.phone) + "</a></li>" +
      "<li>WhatsApp: <a href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a></li>" +
      "</ul></div>" + (App.data.applyEndpoint ? "" : "<p class=\"footer-note\">Taslak: başvurular henüz kaydedilmiyor, yalnız bu tarayıcıda duruyor.</p>");
  }

  function renderMvp(route) {
    const name = route ? route.name : "";
    const applying = name === "basvuru" || name === "basvuru-alindi";
    document.body.classList.add("is-mvp");
    document.getElementById("rolebar").innerHTML = "";
    const links = [["ana", "Ana sayfa"], ["gruplar", "Gruplar"], ["antrenorler", "Antrenörler"], ["seviye", "Seviye tespiti"]];
    document.getElementById("nav").innerHTML = "<div class=\"mvp-nav\" data-test=\"menu\">" +
      links.map(([id, text]) => "<a href=\"#" + id + "\"" + (id === name ? " aria-current=\"page\"" : "") + ">" + text + "</a>").join("") + "</div>" +
      (applying ? "" : "<div class=\"account\"><a class=\"btn btn-small btn-primary\" href=\"#basvuru\" data-test=\"ust-basvuru\">Ön başvuru</a></div>");
    const bar = document.getElementById("tabbar");
    if (bar) bar.innerHTML = "";
    const foot = document.getElementById("footer");
    if (foot.getAttribute("data-kind") !== "mvp") {
      foot.setAttribute("data-kind", "mvp");
      foot.innerHTML = mvpFooter();
    }
    const host = document.getElementById("sabit");
    host.innerHTML = "";
    host.hidden = true;
    document.body.classList.remove("has-sabit");
  }

  function render(route) {
    if (MVP) {
      settleTyping();
      renderMvp(route);
      return;
    }
    sticky(route);
    settleTyping();
    document.getElementById("rolebar").innerHTML = roleBar();
    document.getElementById("nav").innerHTML = nav(route);
    const bar = document.getElementById("tabbar");
    if (bar) bar.innerHTML = tabBar(route);
    const current = document.querySelector(".menu [aria-current=page]");
    if (current) {
      const menu = current.parentElement;
      menu.scrollLeft = Math.max(0, current.offsetLeft - (menu.clientWidth - current.offsetWidth) / 2);
    }
    const foot = document.getElementById("footer");
    const panel = App.store.session().role !== "veli";
    const kind = panel ? "panel" : "site";
    if (foot.getAttribute("data-kind") !== kind) {
      foot.setAttribute("data-kind", kind);
      foot.innerHTML = panel ? panelFooter() : footer();
    }
    bind();
  }

  function flowSteps(lessonId) {
    const session = App.store.session();
    const flow = session.flow;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const ready = Boolean(parent && App.rules.isComplete(state, parent.id));
    const targetId = flow && flow.kind === "ders" ? flow.lessonId : lessonId;
    const lesson = targetId ? state.lessons.find((item) => item.id === targetId) : null;
    const lacks = () => !parent || !lesson || App.rules.balance(state, parent.id, App.store.now()) < App.rules.creditsOf(lesson);
    if (flow && (!lessonId || flow.kind !== "ders" || flow.lessonId === lessonId)) {
      const needsCredit = flow.kind === "paket" || flow.paid || lacks();
      return App.rules.flowSteps({ kind: flow.kind, needsLogin: flow.needsLogin, needsCredit });
    }
    if (!lessonId) return [];
    return App.rules.flowSteps({ kind: "ders", needsLogin: !ready, needsCredit: lacks() });
  }

  function stepLinks(lessonId) {
    const flow = App.store.session().flow;
    const id = lessonId || (flow && flow.lessonId);
    const links = { giris: "#giris", paket: "#odeme-" + ((flow && flow.planId) || recommendedPlanId()) };
    if (flow && flow.kind === "kurs") {
      links.grup = "#kurslar";
      links.odeme = "#kurs-kayit-" + flow.groupId;
    }
    if (id) links.ders = "#ders-" + id;
    if (flow && flow.paid) delete links.paket;
    return links;
  }

  function stepper(current, lessonId) {
    return App.ui.steps(flowSteps(lessonId), current, stepLinks(lessonId));
  }

  function recommendedPlanId() {
    const plans = App.store.state().plans.filter((plan) => plan.active);
    const found = plans.find((plan) => plan.recommended) || plans[0];
    return found ? found.id : null;
  }

  function startFlow(flow) {
    App.store.setSession({ flow, returnTo: flow.returnTo });
  }

  function endFlow() {
    App.store.setSession({ flow: null, returnTo: null });
  }

  function renewButton(parentId, view, kind) {
    const ui = App.ui;
    if (!view.expiresAt) return ui.button("Paket al", { href: "#magaza-kredi", kind });
    if (!view.endingSoon) return "";
    const planId = App.rules.lastPlanOf(App.store.state(), parentId);
    const plan = planId ? App.store.state().plans.find((item) => item.id === planId && item.active) : null;
    if (!plan) return ui.button("Paketi yenile", { href: "#magaza-kredi", kind });
    return ui.button("Aynı paketi yenile", { href: "#odeme-" + plan.id, kind: "primary", "data-test": "ayni-paket", "aria-label": "Aynı paketi yenile: " + plan.name + ", " + ui.money(plan.priceKurus) }) +
      "<p class=\"muted small renew-detail\" data-test=\"ayni-paket-detay\">" + ui.esc(plan.name) + ", " + ui.money(plan.priceKurus) + ". Paket kendiliğinden yenilenmez.</p>";
  }

  return { mvp: MVP, celebrate, icon, renewButton, render, flowSteps, stepper, recommendedPlanId, startFlow, endFlow, consentBox, piyonForm, bindPiyonForm, planCards, bindBuy };
})();
