globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const filter = { seats: "hepsi", level: "hepsi", day: null, fit: false };

  function dayChip(group, selected) {
    const ui = App.ui;
    const parts = ui.dayLabel(group.day).split(" ");
    return "<button type=\"button\" class=\"day-tab" + (selected ? " is-on" : "") + "\" role=\"tab\" aria-selected=\"" + selected + "\" data-day=\"" + ui.esc(group.day) + "\" data-test=\"gun-sekmesi\">" +
      "<span class=\"day-tab-name\">" + ui.esc(parts.slice(2).join(" ") || parts[0]) + "</span><span class=\"day-tab-date\">" + ui.esc(parts.slice(0, 2).join(" ")) + "</span>" +
      "<span class=\"day-tab-count\">" + group.lessons.length + " ders</span></button>";
  }

  function lessonCard(state, lesson, fit) {
    const ui = App.ui;
    const rules = App.rules;
    const teacher = state.teachers.find((item) => item.id === lesson.teacherId);
    const left = rules.seatsLeft(state, lesson);
    const kind = rules.seatsOf(lesson);
    const seats = left === 0 ? "<span class=\"badge badge-full\">Dolu</span>" : "<span class=\"badge badge-seats\">" + left + " yer</span>";
    const action = left === 0
      ? "<span class=\"btn btn-ghost btn-off\" aria-disabled=\"true\">Dolu</span>"
      : "<a class=\"btn btn-primary lesson-book\" href=\"#ders-" + ui.esc(lesson.id) + "\" data-test=\"yer-ayir\" aria-label=\"Yer ayır: " + ui.esc(lesson.title) + ", " + ui.time(lesson.startsAt) + "\">Yer ayır</a>";
    return "<li class=\"lesson-card" + (fit ? " is-fit" : "") + "\" data-lesson=\"" + ui.esc(lesson.id) + "\">" +
      "<div class=\"lesson-card-top\"><span class=\"lesson-time\">" + ui.time(lesson.startsAt) + "</span>" +
      "<span class=\"badge badge-" + kind + "\">" + (kind === "birebir" ? "Bire bir" : "Grup") + " · " + rules.creditsOf(lesson) + " kredi</span></div>" +
      "<p class=\"lesson-title\"><strong>" + ui.esc(lesson.title) + "</strong></p>" +
      "<p class=\"muted small\">" + ui.esc(teacher ? teacher.name : "") + " · " + lesson.durationMinutes + " dk</p>" +
      "<p class=\"lesson-tags\"><span class=\"badge badge-level\">" + ui.levelLabel(lesson.level) + "</span>" +
      (fit ? "<span class=\"badge badge-fit\" data-test=\"sana-uygun\">Size uygun</span>" : "") + seats + "</p>" +
      action + "</li>";
  }

  function fitBand(profile) {
    const ui = App.ui;
    if (profile) {
      return "<section class=\"fit-band\" data-test=\"uygun-bant\"><div><p class=\"fit-band-title\">Size uygun dersler: " + ui.esc(ui.levelLabel(profile.level)) + "</p>" +
        "<p class=\"small\">Seviye testinize göre uygun dersler işaretli.</p></div>" +
        "<button type=\"button\" class=\"chip" + (filter.fit ? " is-on" : "") + "\" id=\"fit-only\" aria-pressed=\"" + filter.fit + "\">Yalnız uygun olanlar</button></section>";
    }
    return "<section class=\"fit-band is-ask\" data-test=\"uygun-bant\"><div><p class=\"fit-band-title\">Önce seviyesini öğrenin</p>" +
      "<p class=\"small\">6 kısa soru, ücretsiz. Sonra size uygun dersler burada işaretlenir.</p></div>" +
      ui.button("Ücretsiz seviye tespiti", { href: "#seviye", "data-test": "uygun-cagri" }) + "</section>";
  }

  App.router.register({
    name: "dersler",
    role: "genel",
    title: "Dersler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      const now = App.store.now();
      const profile = App.levelUi.profile();
      const parent = App.auth.currentParent();
      const isFit = (lesson) => rules.fitsProfile({ level: lesson.level, areas: [] }, profile);
      const days = rules.lessonsByDay(state, filter, now)
        .map((group) => ({ day: group.day, lessons: filter.fit && profile ? group.lessons.filter(isFit) : group.lessons }))
        .filter((group) => group.lessons.length);
      if (!days.some((group) => group.day === filter.day)) filter.day = days.length ? days[0].day : null;
      const current = days.find((group) => group.day === filter.day);
      const kinds = [
        { id: "hepsi", name: "Hepsi" },
        { id: "grup", name: "Grup" },
        { id: "birebir", name: "Bire bir" },
      ];
      const credit = parent
        ? "<div class=\"credit-strip\" data-test=\"ders-kredi\"><span>Krediniz</span>" + ui.creditBadge(rules.balance(state, parent.id, now)) + "<a href=\"#magaza-kredi\">Kredi al</a></div>"
        : "";
      const list = current
        ? "<section class=\"day-panel\" role=\"tabpanel\" aria-label=\"" + ui.esc(ui.dayLabel(current.day)) + "\"><h2 class=\"day-title\">" + ui.dayLabel(current.day) + "</h2><ul class=\"lesson-cards\">" +
          current.lessons.map((lesson) => lessonCard(state, lesson, isFit(lesson))).join("") + "</ul></section>"
        : ui.empty("Bu süzgeçle ders yok", "Ders türünü değiştirip yeniden bakın.", "<button type=\"button\" class=\"btn btn-ghost\" id=\"filter-clear\">Süzgeci temizle</button>");

      main.innerHTML = ui.pageHead("Dersler") +
        credit +
        fitBand(profile) +
        "<div class=\"kind-chips\" role=\"group\" aria-label=\"Ders türü\">" + kinds.map((item) =>
          "<button type=\"button\" class=\"chip" + (filter.seats === item.id ? " is-on" : "") + "\" data-kind=\"" + item.id + "\" aria-pressed=\"" + (filter.seats === item.id) + "\">" + item.name + "</button>").join("") + "</div>" +
        (days.length ? "<div class=\"day-tabs\" role=\"tablist\" aria-label=\"Günler\">" + days.map((group) => dayChip(group, group.day === filter.day)).join("") + "</div>" : "") +
        list +
        "<section class=\"block\" data-test=\"ders-iste-giris\"><h2>Uygun saat yok mu?</h2><p>Hocanın boş saatinden bire bir ya da küçük grup ders isteyin. Hoca onaylarsa ders açılır.</p>" + ui.button("Hocadan ders iste", { href: "#talep", kind: "ghost" }) + "</section>";

      main.querySelectorAll("[data-day]").forEach((button) => {
        button.addEventListener("click", () => {
          filter.day = button.getAttribute("data-day");
          App.router.render();
        });
      });
      main.querySelectorAll("[data-kind]").forEach((button) => {
        button.addEventListener("click", () => {
          filter.seats = button.getAttribute("data-kind");
          App.router.render();
        });
      });
      const fitOnly = main.querySelector("#fit-only");
      if (fitOnly) {
        fitOnly.addEventListener("click", () => {
          filter.fit = !filter.fit;
          App.router.render();
        });
      }
      const clear = main.querySelector("#filter-clear");
      if (clear) {
        clear.addEventListener("click", () => {
          filter.seats = "hepsi";
          filter.fit = false;
          App.router.render();
        });
      }
      const tabs = main.querySelector(".day-tabs");
      const on = tabs ? tabs.querySelector(".is-on") : null;
      if (on) tabs.scrollLeft = Math.max(0, on.offsetLeft - tabs.offsetLeft - 16);
    },
  });
})();
