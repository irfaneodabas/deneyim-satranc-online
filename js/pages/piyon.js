globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "piyon",
  role: "genel",
  title: "Piyon: çocuklar için satranç bulmaca oyunu",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const piyon = App.data.piyon;
    const who = (id) => piyon.characters.find((item) => item.id === id);
    const stops = [
      { place: "Truva", id: "kale", text: "Kale'yle düz çizgide gitmeyi öğrenir: ileri, geri ve yana." },
      { place: "Nemrut Dağı", id: "fil", text: "Fil'le çapraz gitmeyi öğrenir." },
      { place: "İstanbul", id: "vezir", text: "Vezir'le ikisini birleştirir: düz ve çapraz, her yöne." },
    ];
    const journey = stops.map((stop) =>
      "<li class=\"journey-stop reveal\" data-test=\"yolculuk-durak\"><img src=\"" + ui.esc(who(stop.id).image) + "\" alt=\"" + ui.esc(who(stop.id).name) + "\" loading=\"lazy\" width=\"150\" height=\"176\">" +
      "<div><h3>" + ui.esc(stop.place) + "</h3><p>" + ui.esc(stop.text) + "</p></div></li>").join("");

    function quota() {
      const limit = App.data.piyonQuota;
      if (typeof limit !== "number") return "<p class=\"piyon-join-lead\" data-test=\"erken-erisim\">Erken erişim listesindeki aileler sırayla TestFlight daveti alır.</p>";
      const joined = (App.store.state().piyonList || []).filter((item) => item.active).length;
      return "<p class=\"piyon-join-lead\" data-test=\"erken-erisim\">İlk test grubu " + limit + " aileyle sınırlı. " + joined + " aile katıldı.</p>" +
        "<div class=\"quota-bar\" role=\"img\" aria-label=\"" + joined + " / " + limit + "\"><span style=\"width:" + Math.min(100, Math.round((100 * joined) / limit)) + "%\"></span></div>";
    }

    main.innerHTML =
      "<section class=\"piyon-hero\" data-test=\"piyon-kahraman\"><div class=\"piyon-hero-text\">" +
      "<h1>Piyon tahtanın sonuna ulaşırsa vezir olur.</h1>" +
      "<p class=\"piyon-lead\">Çocuğunuz bu yolculuğu oyunda yaşar, her dünyada yeni bir taş öğrenir.</p>" +
      ui.button("Erken erişime katıl", { "data-test": "piyon-hero-cta", "data-scroll": "piyon-katil" }) +
      "<p class=\"piyon-proof\" data-test=\"piyon-testflight\">TestFlight'ta deneniyor, App Store'a başvuru planlandı. " + ui.esc(piyon.platforms) + ".</p></div>" +
      "<div class=\"piyon-hero-art\">" + ui.video({ name: "piyon", ratio: "wide", label: "Piyon videosu: taç takmış Piyon karakteri, konfeti altında satranç tahtasında", caption: "Piyon tahtanın sonuna ulaştı, vezir oldu." }) + "</div></section>" +
      "<section class=\"journey-block\" data-test=\"yolculuk\"><h2>Piyon'un yolculuğu</h2><ol class=\"journey\">" + journey + "</ol></section>" +
      "<section class=\"piyon-parent reveal\" data-test=\"veliye\"><h2>Derste hocayla, evde Piyon'la</h2>" +
      "<div class=\"piyon-parent-row\"><p>Hoca derste hamlenin neden doğru olduğunu anlatır. Çocuk aynı hamleyi evde Piyon'da oynayarak pekiştirir.</p>" +
      "<figure class=\"phone-shot\"><img src=\"img/piyon/t07-balloons-start.jpg\" alt=\"Oyundan ekran: Kale ile balon görevi\" loading=\"lazy\" width=\"160\" height=\"348\"><figcaption>Oyundan gerçek ekran</figcaption></figure></div></section>" +
      "<section class=\"piyon-join-band\" id=\"piyon-katil\" data-test=\"katilim\"><div class=\"piyon-join-inner\">" +
      "<h2 id=\"erken-erisim\">İlk oynayanlardan biri olun</h2>" + quota() + App.shell.piyonForm("piyon") +
      "<p class=\"piyon-join-follow\">Instagram'dan takip edin: <a href=\"" + ui.esc(piyon.instagramHref) + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(piyon.instagram) + "</a></p></div></section>";

    App.shell.bindPiyonForm(main, "piyon");
    const cta = main.querySelector("[data-scroll]");
    function jump() {
      const target = main.querySelector("#" + cta.getAttribute("data-scroll"));
      target.setAttribute("data-hedef", "");
      target.scrollIntoView({ behavior: App.router.calmMotion() ? "auto" : "smooth", block: "start" });
      const input = target.querySelector("input[name=email]:not([readonly])") || target.querySelector("button[type=submit]");
      if (input) input.focus({ preventScroll: true });
    }
    cta.addEventListener("click", jump);
    if (App.piyonJump) {
      App.piyonJump = false;
      requestAnimationFrame(jump);
    }
  },
});

globalThis.App.router.register({
  name: "piyon-sira",
  role: "genel",
  menu: "piyon",
  title: "Piyon erken erişim: sıranız",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const email = parent ? parent.email : App.store.session().piyonEmail;
    const list = (state.piyonList || []).filter((item) => item.active);
    const index = email ? list.findIndex((item) => item.email === email) : -1;
    if (index === -1) {
      main.setAttribute("data-state", "piyon-sira:yok");
      main.innerHTML = ui.pageHead("Piyon erken erişim", null) +
        ui.empty("Henüz listede değilsiniz", "Erken erişim listesine katılınca sıranız burada görünür.", ui.button("Listeye katıl", { href: "#piyon" }));
      return;
    }
    main.setAttribute("data-state", "piyon-sira:listede");
    main.innerHTML = ui.pageHead("Listedesiniz", "Piyon erken erişim listesine katıldınız.") +
      "<div data-test=\"piyon-katildi\"><section class=\"queue\" data-test=\"sira\"><p class=\"muted\">Listedeki sıranız</p><p class=\"queue-big\" data-test=\"sira-no\">" + (index + 1) + "</p>" +
      "<p>Sıra, listeye katılış sırasıdır. Davet e-postası TestFlight hazır olunca " + ui.esc(email) + " adresine gelir.</p>" +
      "<p class=\"muted small\">Bu demoda kimseye e-posta gönderilmez. Listeden Hesabım'dan çıkabilirsiniz.</p></section></div>" +
      "<p class=\"actions\">" + ui.button("Piyon sayfasına dön", { href: "#piyon", kind: "ghost" }) + "<a href=\"#magaza\">Kulübün canlı derslerine bakın</a></p>";
  },
});
