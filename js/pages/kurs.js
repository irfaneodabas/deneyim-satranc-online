globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "kurs-:id",
  role: "genel",
  menu: "kurslar",
  title: "Kurs",
  sample(state) {
    return state.courseProducts && state.courseProducts[0] ? state.courseProducts[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const c = App.courseUi;
    const state = App.store.state();
    const item = c.product(state, id);
    const back = "<p class=\"back\"><a href=\"#kurslar\">Kurslara dön</a></p>";
    if (!item) {
      main.setAttribute("data-state", "kurs:bos");
      main.innerHTML = back + ui.empty("Kurs bulunamadı", "Bu kurs kaldırılmış ya da hiç açılmamış.", ui.button("Kurslara dön", { href: "#kurslar" }));
      return;
    }
    main.setAttribute("data-state", "kurs:ayrinti");
    const groups = c.groupsOf(state, item.id);
    main.innerHTML = back + ui.pageHead(item.name + ", " + item.weeks + " hafta", item.summary) +
      "<div class=\"help-row\">" + c.temsili() + ui.infoLine("Ürün içeriği ve fiyat temsili. Fatih Hoca dolduracak.") + "</div>" +
      "<div class=\"split\"><div>" +
      ui.card(c.facts(item)) +
      ui.card("<h2>Kurs sonunda çocuk</h2><ul class=\"check-list\" data-test=\"ciktilar\">" + item.outcomes.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul>") +
      ui.card("<h2>Haftalık müfredat</h2><p class=\"tag tag-warn\" data-test=\"mufredat-etiket\">Temsili, Fatih Hoca dolduracak</p><ol class=\"weeks\" data-test=\"mufredat\">" +
        item.weeksPlan.map((line, index) => "<li><span class=\"muted\">Hafta " + (index + 1) + "</span> " + ui.esc(line) + "</li>").join("") + "</ol>") +
      "</div><div>" +
      ui.card("<h2>Gruplar ve başlangıç</h2>" + (groups.length ? "<ul class=\"course-groups\">" + groups.map((group) => c.groupRow(state, group)).join("") + "</ul>" : ui.empty("Açık grup yok", "Kulüp yeni grup açınca burada görünür.")) +
        ui.infoLine("Giriş, grup seçtikten sonra e-posta koduyla yapılır."), "course-groups-card") +
      "</div></div>";
    c.bindGroups(main);
  },
});
