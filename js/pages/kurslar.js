globalThis.App = globalThis.App || {};

globalThis.App.courseUi = (function () {
  const App = globalThis.App;
  const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

  function product(state, id) {
    return (state.courseProducts || []).find((item) => item.id === id) || null;
  }

  function group(state, id) {
    return (state.courseGroups || []).find((item) => item.id === id) || null;
  }

  function groupsOf(state, productId) {
    return (state.courseGroups || []).filter((item) => item.productId === productId);
  }

  function levelText(item) {
    return item.level === "hepsi" ? "Her seviye" : App.ui.levelLabel(item.level);
  }

  function sizeText(item) {
    return item.groupSize === 1 ? "Bire bir" : "En çok " + item.groupSize + " çocuk";
  }

  function groupName(item) {
    return DAYS[item.day] + " " + item.time;
  }

  function startDate(item) {
    return App.ui.date(item.startsOn + "T09:00:00.000Z");
  }

  function temsili() {
    return "<span class=\"tag tag-warn\" data-test=\"temsili\">Temsili</span>";
  }

  function groupRow(state, item) {
    const ui = App.ui;
    const left = App.rules.groupSeatsLeft(state, item.id);
    const teacher = state.teachers.find((entry) => entry.id === item.teacherId);
    const need = App.rules.studentsNeeded(state, item.id);
    const action = left > 0 && need > 0
      ? ui.button("Ön kayıt ol", { "data-group": item.id, kind: "primary", "aria-label": groupName(item) + " grubuna ön kayıt ol" })
      : left > 0
      ? ui.button("Kaydol: " + groupName(item), { "data-group": item.id, kind: "primary", "aria-label": groupName(item) + " grubuna kaydol" })
      : "<button type=\"button\" class=\"btn btn-ghost\" disabled data-full=\"" + ui.esc(item.id) + "\">Dolu</button>";
    return "<li class=\"course-group" + (left > 0 ? "" : " is-full") + "\" data-group-row=\"" + ui.esc(item.id) + "\">" +
      "<p class=\"course-group-when\"><strong>Her " + ui.esc(groupName(item)) + "</strong><span class=\"muted small\">Başlangıç " + ui.esc(startDate(item)) + (teacher ? " · " + ui.esc(teacher.name) : "") + "</span></p>" +
      "<p class=\"course-group-seats\" data-test=\"kontenjan\">Kontenjan " + item.capacity + ", kayıtlı " + item.enrolled + (App.rules.preEnrollCount(state, item.id) ? ", ön kayıt " + App.rules.preEnrollCount(state, item.id) : "") + ", boş " + left + "</p>" +
      (left > 0 && need > 0 ? "<p class=\"tag\" data-test=\"grup-bekliyor\">Başlaması için " + need + " öğrenci daha gerekiyor</p>" : "") + action + "</li>";
  }

  function facts(item) {
    const ui = App.ui;
    const rules = App.rules;
    return "<dl class=\"facts facts-grid\" data-test=\"kurs-bilgi\">" +
      "<div><dt>Seviye</dt><dd>" + ui.esc(levelText(item)) + "</dd></div>" +
      "<div><dt>Yaş</dt><dd>" + ui.esc(item.ages) + "</dd></div>" +
      "<div><dt>Süre</dt><dd>" + item.weeks + " hafta</dd></div>" +
      "<div><dt>Haftada</dt><dd>" + item.perWeek + " ders</dd></div>" +
      "<div><dt>Ders süresi</dt><dd>" + item.minutes + " dk</dd></div>" +
      "<div><dt>Grup</dt><dd>" + ui.esc(sizeText(item)) + "</dd></div>" +
      "<div><dt>Fiyat</dt><dd>" + ui.money(item.priceKurus) + "</dd></div>" +
      "<div><dt>Ders başı</dt><dd data-test=\"kurs-ders-basi\">" + ui.money(rules.perLessonKurus(item)) + " (" + rules.courseLessons(item) + " ders)</dd></div></dl>";
  }

  function bindGroups(root) {
    root.querySelectorAll("[data-group]").forEach((button) => {
      button.addEventListener("click", () => {
        const groupId = button.getAttribute("data-group");
        const me = App.auth.currentParent();
        const ready = Boolean(me && App.rules.isComplete(App.store.state(), me.id));
        App.shell.startFlow({ kind: "kurs", groupId, needsLogin: !ready, returnTo: "kurs-kayit-" + groupId });
        App.router.go(ready ? "kurs-kayit-" + groupId : "giris");
      });
    });
  }

  return { DAYS, SHORT, product, group, groupsOf, groupRow, groupName, startDate, facts, levelText, sizeText, temsili, bindGroups };
})();

globalThis.App.router.register({
  name: "kurslar",
  role: "genel",
  title: "Kurslar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const c = App.courseUi;
    const rules = App.rules;
    const state = App.store.state();
    const list = state.courseProducts || [];
    const head = ui.pageHead("Kurslar", "Belli günde başlayan, haftada sabit gün ve saatte buluşan gruplar. Kurs krediden ayrı, sabit fiyatlıdır.") +
      "<div class=\"help-row\">" + ui.infoLine("Tek tek ders almak için krediyle Dersler sayfasını kullanın.") + c.temsili() + "</div>";
    if (!list.length) {
      main.setAttribute("data-state", "kurslar:bos");
      main.innerHTML = head + ui.empty("Şu an açık kurs yok", "Kulüp yeni kurs açınca burada görünür.", ui.button("Derslere bak", { href: "#dersler" }));
      return;
    }
    const lv = App.levelUi;
    const profile = lv.profile();
    const filter = App.courseFilter || (App.courseFilter = { level: profile ? profile.level : "hepsi", areas: profile ? (profile.focusAreas || []).slice() : [], age: null });
    const shown = list.filter((item) => (filter.level === "hepsi" || item.level === filter.level || item.level === "hepsi") &&
      (!filter.areas.length || (item.areas || []).some((area) => filter.areas.indexOf(area) !== -1)) &&
      (!filter.age || rules.ageFits(item.ages, filter.age)));
    const chipRow = (name, label, list, value) => "<fieldset class=\"chip-row\"><legend>" + ui.esc(label) + "</legend><div class=\"chips-scroll\">" +
      list.map((option) => "<label class=\"chip" + (option.id === value ? " is-on" : "") + "\"><input type=\"radio\" class=\"sr-only\" name=\"" + name + "\" value=\"" + ui.esc(option.id) + "\"" + (option.id === value ? " checked" : "") + "><span>" + ui.esc(option.name) + "</span></label>").join("") + "</div></fieldset>";
    const levelChips = chipRow("level", "Seviye", [{ id: "hepsi", name: "Hepsi" }].concat(App.data.levels), filter.level);
    const ageChips = chipRow("age", "Yaş", [{ id: "", name: "Her yaş" }].concat(rules.AGE_BANDS.map((band) => ({ id: band, name: band + " yaş" }))), filter.age || "");
    const areaBoxes = App.data.areas.map((area) => "<label class=\"chip\"><input type=\"checkbox\" class=\"sr-only\" name=\"area\" value=\"" + area.id + "\"" + (filter.areas.indexOf(area.id) !== -1 ? " checked" : "") + "><span>" + ui.esc(area.name) + "</span></label>").join("");
    const filters = "<form class=\"filters course-filters\" id=\"course-filter\" novalidate>" + levelChips + ageChips +
      "<fieldset class=\"chip-row area-filter\"><legend>Alan</legend><div class=\"chips-scroll\">" + areaBoxes + "</div></fieldset></form>" +
      (profile ? "" : "<p class=\"muted small\" data-test=\"seviye-davet\">Hangisi uygun bilmiyor musunuz? <a href=\"#seviye\">Ücretsiz seviye tespiti</a> yapın, uygun kurslar işaretlensin.</p>");
    const bindFilter = () => {
      const form = main.querySelector("#course-filter");
      form.addEventListener("submit", (event) => event.preventDefault());
      form.addEventListener("change", () => {
        filter.level = form.querySelector("[name=level]:checked").value;
        filter.age = form.querySelector("[name=age]:checked").value || null;
        filter.areas = Array.from(form.querySelectorAll("input[name=area]:checked")).map((item) => item.value);
        App.router.render();
      });
    };
    if (!shown.length) {
      main.setAttribute("data-state", "kurslar:filtre-bos");
      main.innerHTML = head + filters + ui.empty("Bu süzgeçle kurs yok", "Seviyeyi ya da alanı değiştirin.", ui.button("Süzgeci temizle", { id: "filter-clear", kind: "ghost" }));
      bindFilter();
      main.querySelector("#filter-clear").addEventListener("click", () => {
        filter.level = "hepsi";
        filter.age = null;
        filter.areas = [];
        App.router.render();
      });
      return;
    }
    main.setAttribute("data-state", "kurslar:liste");
    const cards = shown.map((item) =>
      "<li class=\"course-card\" data-course=\"" + ui.esc(item.id) + "\">" +
      "<div class=\"course-card-head\"><h2>" + ui.esc(item.name) + " <span class=\"muted\">" + item.weeks + " hafta</span></h2><div class=\"course-tags\">" + lv.fitTag(item) + c.temsili() + "</div></div>" +
      "<p class=\"course-areas\" data-test=\"kurs-alanlar\">" + (item.areas || []).map((area) => "<span class=\"tag\">" + ui.esc(lv.areaName(area)) + "</span>").join(" ") + "</p>" +
      "<p>" + ui.esc(item.summary) + "</p>" + c.facts(item) +
      "<h3 class=\"sub\">Gruplar</h3><ul class=\"course-groups\">" + c.groupsOf(state, item.id).map((group) => c.groupRow(state, group)).join("") + "</ul>" +
      "<p><a class=\"btn btn-ghost\" href=\"#kurs-" + ui.esc(item.id) + "\" data-test=\"kurs-ayrinti\">Müfredat ve çıktılar</a></p></li>").join("");
    main.innerHTML = head + filters + "<p class=\"muted small\" data-test=\"kurs-sayisi\">" + shown.length + "/" + list.length + " kurs gösteriliyor.</p><ul class=\"course-list\">" + cards + "</ul>";
    bindFilter();
    c.bindGroups(main);
  },
});
