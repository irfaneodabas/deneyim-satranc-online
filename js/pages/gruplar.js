globalThis.App = globalThis.App || {};

globalThis.App.groupUi = (function () {
  const App = globalThis.App;

  function levelOf(group) {
    return App.data.groupLevels.find((item) => item.id === group.level);
  }

  function label(group) {
    return levelOf(group).name + " · " + group.day + " " + group.start;
  }

  function byId(id) {
    return App.data.groups.find((item) => item.id === id) || null;
  }

  function years(level) {
    const year = App.store.now().getFullYear();
    return (year - level.maxAge) + "-" + (year - level.minAge) + " doğumlu";
  }

  function slot(group) {
    const ui = App.ui;
    return "<li><a class=\"mvp-slot\" href=\"#basvuru\" data-group=\"" + group.id + "\"><strong>" + ui.esc(group.day) + "</strong><span>" + ui.esc(group.start) + "</span><em>Başvur</em></a></li>";
  }

  function levelCard(level, index) {
    const ui = App.ui;
    const first = App.data.firstGroup;
    const slots = App.data.groups.filter((item) => item.level === level.id);
    return "<section class=\"card mvp-levelcard\" data-test=\"seviye-karti\"><p class=\"mvp-step\">" + (index + 1) + ". seviye</p>" +
      "<h2>" + ui.esc(level.name) + "</h2><p class=\"mvp-who\">" + ui.esc(level.who) + "</p>" +
      "<ul class=\"mvp-chips\"><li>Genelde " + level.minAge + "-" + level.maxAge + " yaş</li><li>" + years(level) + "</li><li>" + level.minutes + " dakika</li><li>" + first.minSize + "-" + first.maxSize + " çocuk</li></ul>" +
      "<p class=\"muted small\">Gün ve saat seçin</p><ul class=\"mvp-slots\">" + slots.map(slot).join("") + "</ul></section>";
  }

  function bind(root) {
    root.querySelectorAll("[data-group]").forEach((link) => {
      link.addEventListener("click", () => {
        App.store.setSession({ applyFormat: "grup", applyGroup: link.getAttribute("data-group") });
      });
    });
  }

  function levels() {
    return "<div class=\"mvp-levelgrid\">" + App.data.groupLevels.map(levelCard).join("") + "</div>";
  }

  function price() {
    const ui = App.ui;
    const first = App.data.firstGroup;
    return "<p class=\"mvp-priceline\" data-test=\"ucret\"><strong>" + ui.money(first.monthlyKurus) + " / ay</strong> · bütün seviyelerde aynı · haftada 1 ders, ayda " + first.lessonsPerMonth + " ders</p>";
  }

  return { levelOf, label, byId, levels, price, bind };
})();

globalThis.App.router.register({
  name: "gruplar",
  role: "genel",
  title: "Gruplar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    main.setAttribute("data-state", "gruplar");
    main.innerHTML = "<header class=\"page-head mvp-head\"><h1>Gruplar</h1><p class=\"lead\">Grupları çocuğun bilgisine göre kuruyoruz. Yaş yalnız yol gösterir.</p></header>" +
      App.groupUi.price() + App.groupUi.levels() +
      "<div class=\"mvp-help\"><p><strong>Hangi seviye, emin değil misiniz?</strong> 3 dakikalık ücretsiz test seviyeyi gösterir.</p>" +
      ui.button("Ücretsiz seviye tespiti", { href: "#seviye", kind: "ghost" }) + "</div>";
    App.groupUi.bind(main);
  },
});

globalThis.App.router.register({
  name: "antrenorler",
  role: "genel",
  title: "Antrenörler",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const cards = App.data.coaches.map((coach) => {
      const photo = coach.photo
        ? "<img src=\"" + ui.esc(coach.photo) + "\" alt=\"" + ui.esc(coach.name) + "\" loading=\"lazy\" width=\"240\" height=\"240\">"
        : "<span class=\"avatar avatar-big\" aria-hidden=\"true\">" + ui.esc(coach.name.slice(0, 1)) + "</span>";
      return "<li class=\"coach-card\" data-test=\"antrenor\">" + photo + "<p class=\"coach-name\">" + ui.esc(coach.name) + "</p><p class=\"muted small\">" + ui.esc(coach.title) + "</p></li>";
    }).join("");
    main.setAttribute("data-state", "antrenorler");
    main.innerHTML = "<header class=\"page-head mvp-head\"><h1>Antrenörler</h1><p class=\"lead\">Dersleri " + ui.esc(App.data.club.name) + " antrenörleri verir.</p></header>" +
      "<ul class=\"coach-grid mvp-coaches\">" + cards + "</ul>" +
      "<div class=\"actions\">" + ui.button("Grupları gör", { href: "#gruplar" }) + ui.button("Ön başvuru yap", { href: "#basvuru", kind: "ghost" }) + "</div>";
  },
});
