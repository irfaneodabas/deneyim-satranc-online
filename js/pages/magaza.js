globalThis.App = globalThis.App || {};

globalThis.App.shopUi = (function () {
  const App = globalThis.App;
  const TABS = [
    { id: "kurs", label: "Canlı kurslar" },
    { id: "video", label: "Video ve müfredat" },
    { id: "program", label: "Ders programı" },
    { id: "kredi", label: "Kredi paketleri" },
  ];
  const CHAIR = "<path class=\"seat-back\" d=\"M5 6h5v24H5z\"/><path class=\"seat-top\" d=\"M5 26h28v4H5z\"/><path class=\"seat-back\" d=\"M6 30h3v14H6zM29 30h3v14h-3z\"/>";
  const CHILD = "<g class=\"seat-kid\"><circle cx=\"18\" cy=\"7.5\" r=\"5.5\"/><path d=\"M12 17c0-2.8 2.2-4 5-4h1c2.8 0 5 1.2 5 4v9H12z\"/><path d=\"M14 21h17v5H14z\"/><path d=\"M27 21h4v17h-4z\"/><path d=\"M27 36h8v3h-8z\"/><path d=\"M20 17l6 4-2 2-6-3z\"/></g>";
  const PAWN = "<svg class=\"shop-band-art\" viewBox=\"0 0 100 100\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M28 90h44v-8l-8-5c-3-10-4-19-3-27h6v-7h-7a13 13 0 1 0-20 0h-7v7h6c1 8 0 17-3 27l-8 5z\"/></svg>";

  function startText(group) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(new Date(group.startsOn + "T12:00:00Z"));
  }

  function seatIcons(capacity, taken) {
    let out = "";
    for (let i = 0; i < capacity; i += 1) {
      const full = i < taken;
      out += "<svg class=\"seat-ic" + (full ? " is-taken" : " is-free") + "\" viewBox=\"0 0 40 44\" aria-hidden=\"true\" focusable=\"false\">" + CHAIR + (full ? CHILD : "") + "</svg>";
    }
    return "<span class=\"seat-row\" role=\"img\" aria-label=\"" + capacity + " koltuktan " + taken + " dolu, " + (capacity - taken) + " boş\">" + out + "</span>";
  }

  function band(offer, second, ctaKind) {
    const ui = App.ui;
    const teacher = App.store.state().teachers.find((item) => item.id === offer.group.teacherId);
    const who = offer.child ? offer.child.name : "Çocuğunuz";
    const forWho = offer.child ? offer.child.name + " için yeri ayır" : "Çocuğunuz için yeri ayır";
    const level = ui.levelLabel(offer.product.level);
    const days = offer.daysLeft === 0 ? "Bugün başlıyor" : "Başlangıca " + offer.daysLeft + " gün";
    return "<section class=\"shop-band\" data-test=\"seviye-blok\">" + PAWN + "<div class=\"shop-band-body\">" +
      "<p class=\"shop-band-label\"><span class=\"shop-badge\">Size özel</span><span>Seviye sonucunuza göre</span></p>" +
      "<h2 class=\"shop-band-title\" data-test=\"seviye-blok-baslik\">" + ui.esc(who) + " " + ui.esc(level) + " seviyesinde.</h2>" +
      (teacher ? "<div class=\"shop-band-teacher\"><img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"56\" height=\"56\"><div><p><strong>" + ui.esc(teacher.name) + "</strong></p><p>" + ui.esc(teacher.title) + ", grubun hocası</p></div></div>" : "") +
      "<div class=\"shop-band-facts\">" +
      "<div class=\"shop-fact\"><p class=\"shop-fact-big\" data-test=\"seviye-blok-yer\">" + offer.seatsLeft + " yer boş</p>" + seatIcons(offer.group.capacity, offer.taken) +
      "<p class=\"shop-fact-sub\">" + offer.enrolled + " çocuk kayıtlı, " + offer.group.capacity + " kişilik grup.</p></div>" +
      "<div class=\"shop-fact\"><p class=\"shop-fact-big\" data-test=\"seviye-blok-gun\">" + days + "</p><p class=\"shop-fact-sub\">" + ui.esc(startText(offer.group)) + ", " + ui.esc(offer.group.time) + ". " + offer.product.weeks + " hafta, haftada " + offer.product.perWeek + " ders.</p></div>" +
      "</div>" +
      "<div class=\"shop-band-cta\"><button type=\"button\" class=\"btn btn-" + (ctaKind || "hot") + "\" data-group=\"" + ui.esc(offer.group.id) + "\" data-test=\"seviye-blok-cta\">" + ui.esc(forWho) + "</button>" +
      (second || "<a class=\"shop-band-link\" href=\"#magaza-program\">Önce ders programı al</a>") + "</div>" +
      "</div></section>";
  }

  function askLevel() {
    const ui = App.ui;
    return "<section class=\"shop-ask\" data-test=\"seviye-cagri\"><div><h2>Önce seviyesini öğrenin</h2><p class=\"muted\">6 kısa soru. Sonuca göre uygun grubu ve boş yerleri burada görürsünüz.</p></div>" +
      ui.button("Ücretsiz seviye tespiti", { href: "#seviye", kind: "ghost" }) + "</section>";
  }

  function levelBlock() {
    const found = offer();
    if (found) return band(found);
    return App.store.session().levelProfile ? "" : askLevel();
  }

  function courseCard(state, group) {
    const ui = App.ui;
    const rules = App.rules;
    const product = state.courseProducts.find((item) => item.id === group.productId);
    const teacher = state.teachers.find((item) => item.id === group.teacherId);
    const left = rules.groupSeatsLeft(state, group.id);
    const seats = left === 0 ? "Grup dolu" : group.capacity + " kişilik grupta " + left + " yer boş";
    const parent = App.auth.currentParent();
    const asked = rules.hasInterest(state, group.id, parent ? parent.id : null);
    const action = left === 0
      ? (asked ? "<p class=\"shop-asked\" data-test=\"haber-verilecek\">Yer açılınca haber vereceğiz</p>" : ui.button("Yer açılınca haber ver", { kind: "ghost", "data-interest": group.id }))
      : ui.button("Bu gruba katıl", { kind: "primary", "data-group": group.id });
    return "<li class=\"shop-card\" data-test=\"kurs-karti\">" +
      "<h3>" + ui.esc(product.name) + " <span class=\"muted\">· " + ui.esc(product.ages) + "</span></h3>" +
      "<p class=\"muted\">" + ui.esc(product.summary) + "</p>" +
      "<p>" + product.weeks + " hafta, haftada " + product.perWeek + " ders, " + product.minutes + " dk</p>" +
      (teacher ? "<div class=\"shop-row\"><img class=\"shop-avatar\" src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"40\" height=\"40\"><div><p><strong>" + ui.esc(teacher.name) + "</strong></p><p class=\"muted small\">" + ui.esc(teacher.title) + "</p></div></div>" : "") +
      "<p><strong>" + ui.esc(App.courseUi.groupName(group)) + "</strong>, başlangıç " + ui.esc(startText(group)) + "</p>" +
      "<p class=\"shop-seat" + (left === 0 ? " is-full" : "") + "\" data-test=\"kontenjan\">" + seats + "</p>" +
      "<p class=\"shop-price\">" + ui.money(product.priceKurus) + "</p><p class=\"shop-unit\">Ders başı " + ui.money(rules.perLessonKurus(product)) + "</p>" +
      action + "</li>";
  }

  function soonCard(item, extra) {
    const ui = App.ui;
    const parent = App.auth.currentParent();
    const asked = App.rules.hasInterest(App.store.state(), item.id, parent ? parent.id : null);
    return "<li class=\"shop-card\" data-test=\"yakinda-karti\">" +
      "<p><span class=\"tag tag-warn\" data-test=\"yakinda\">Yakında</span></p>" +
      "<h3>" + ui.esc(item.name) + "</h3>" + extra +
      "<p class=\"muted small\" data-test=\"fiyat-karar\">Fiyat karar bekliyor</p>" +
      (asked ? "<p class=\"shop-asked\" data-test=\"haber-verilecek\">Çıkınca haber vereceğiz</p>" : ui.button("Haber ver", { kind: "ghost", "data-interest": item.id, "aria-label": item.name + ": çıkınca haber ver" })) +
      "</li>";
  }

  function panel(tab) {
    const ui = App.ui;
    const state = App.store.state();
    const shop = App.data.shop;
    if (tab === "kredi") return App.priceShelf();
    if (tab === "video") {
      return "<ul class=\"shop-grid\">" + shop.videos.map((item) => soonCard(item, "<p class=\"muted\">" + item.lessons + " kayıtlı ders · " + ui.esc(item.level) + "</p><p>" + ui.esc(item.text) + "</p>")).join("") + "</ul>";
    }
    if (tab === "program") {
      return "<ul class=\"shop-grid\">" + soonCard(shop.program, "<p>" + ui.esc(shop.program.text) + "</p><p class=\"muted\">" + ui.esc(shop.program.detail) + "</p>") + "</ul>";
    }
    const groups = (state.courseGroups || []).filter((item) => item.capacity > 1).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    return "<ul class=\"shop-grid\">" + groups.map((item) => courseCard(state, item)).join("") + "</ul>" +
      "<p class=\"muted small\">Bire bir koçluk için <a href=\"#kurs-kurs-birebir\">kurs sayfasına</a> bakın.</p>";
  }

  function bindInterest(root) {
    root.querySelectorAll("[data-interest]").forEach((button) => {
      button.addEventListener("click", () => {
        const parent = App.auth.currentParent();
        const result = App.rules.noteInterest(App.store.state(), { productId: button.getAttribute("data-interest"), parentId: parent ? parent.id : null }, App.store.now());
        if (!result.ok) return;
        App.store.save(result.state);
        App.ui.toast("Kaydedildi. Bu demoda kimseye e-posta gönderilmez.");
        App.router.render();
      });
    });
  }

  function render(main, tabId) {
    const ui = App.ui;
    const tab = TABS.find((item) => item.id === tabId) || TABS[0];
    main.setAttribute("data-state", "magaza:" + tab.id);
    const tabs = "<nav class=\"shop-tabs\" aria-label=\"Raflar\">" + TABS.map((item) =>
      (item.id === tab.id
        ? "<span data-shop-tab=\"" + item.id + "\" aria-current=\"page\">" + ui.esc(item.label) + "</span>"
        : "<a href=\"#magaza-" + item.id + "\" data-shop-tab=\"" + item.id + "\">" + ui.esc(item.label) + "</a>")).join("") + "</nav>";
    main.innerHTML = ui.pageHead("Mağaza", "Kulübün hocalarından canlı kurs ve kredi paketi. Video ders ve program yakında.") +
      (tab.id === "kurs" ? levelBlock() : "") + tabs + "<div class=\"shop-panel\" data-test=\"raf-" + tab.id + "\">" + panel(tab.id) + "</div>";
    App.courseUi.bindGroups(main);
    App.shell.bindBuy(main);
    bindInterest(main);
  }

  function offer() {
    const parent = App.auth.currentParent();
    return App.rules.levelOffer(App.store.state(), parent ? parent.id : null, App.store.session().levelProfile || null, App.store.now());
  }

  return { TABS, band, levelBlock, offer, render, startText };
})();

globalThis.App.router.register({
  name: "magaza",
  role: "genel",
  title: "Mağaza",
  render(main) {
    globalThis.App.shopUi.render(main, "kurs");
  },
});

globalThis.App.router.register({
  name: "magaza-:id",
  role: "genel",
  menu: "magaza",
  title: "Mağaza",
  sample() {
    return "kredi";
  },
  render(main, tabId) {
    globalThis.App.shopUi.render(main, tabId);
  },
});
