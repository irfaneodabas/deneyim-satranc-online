globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const SIZE = 5;
  const COLS = ["a", "b", "c", "d", "e"];
  const KNIGHT = { col: 2, row: 2 };
  const STAR = { col: 3, row: 0 };

  function squareName(col, row) {
    return COLS[col] + (SIZE - row);
  }

  function heroVideo() {
    return globalThis.App.ui.video({ name: "ekrandan-tahtaya", ratio: "wide", test: "hero-video", label: "Tanıtım videosu: satranç tahtasının başında gülümseyen çocuk", caption: "Hoca ekranda, tahta evinizde." });
  }

  function puzzle(solved, message) {
    const cells = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const isKnight = solved ? col === STAR.col && row === STAR.row : col === KNIGHT.col && row === KNIGHT.row;
        const isStar = !solved && col === STAR.col && row === STAR.row;
        const content = isKnight
          ? "<svg class=\"piece\" viewBox=\"0 0 100 100\" aria-hidden=\"true\"><use href=\"#sym-knight\"/></svg>"
          : isStar ? "<svg class=\"piece piece-star\" viewBox=\"0 0 100 100\" aria-hidden=\"true\"><use href=\"#sym-star\"/></svg>" : "";
        const label = "Kare " + squareName(col, row) + (isKnight ? ", at" : isStar ? ", yıldız" : "");
        cells.push("<button type=\"button\" class=\"cell " + ((row + col) % 2 ? "cell-d" : "cell-l") + "\" data-col=\"" + col + "\" data-row=\"" + row + "\" tabindex=\"" + (isKnight ? 0 : -1) + "\" aria-label=\"" + label + "\">" + content + "</button>");
      }
    }
    return "<div class=\"puzzle" + (solved ? " is-solved" : "") + "\" data-test=\"bulmaca\">" +
      "<p class=\"puzzle-ask\"><strong>Mini bulmaca:</strong> Atı tek hamlede yıldıza götürün.</p>" +
      "<div class=\"board\" role=\"group\" aria-label=\"5x5 satranç tahtası. Ok tuşlarıyla gezin, Enter ile seçin.\">" + cells.join("") + "</div>" +
      "<p class=\"puzzle-msg\" role=\"status\" data-test=\"bulmaca-mesaj\">" + App.ui.esc(message || "") + "</p>" +
      (solved ? "<p class=\"puzzle-cheer\" data-test=\"kutlama\">Doğru! At L çizdi.</p><button type=\"button\" class=\"link\" id=\"puzzle-reset\">Yeniden dene</button>" : "") +
      "</div>";
  }

  function bindPuzzle(root) {
    const host = root.querySelector("[data-puzzle]");
    if (!host) return;
    function draw(solved, message, focusCell) {
      host.innerHTML = puzzle(solved, message);
      const reset = host.querySelector("#puzzle-reset");
      if (reset) {
        reset.addEventListener("click", () => draw(false, "", true));
        if (solved) reset.focus({ preventScroll: true });
      }
      if (focusCell) host.querySelector(".cell[tabindex='0']").focus({ preventScroll: true });
      const board = host.querySelector(".board");
      board.addEventListener("keydown", (event) => {
        const cell = event.target.closest(".cell");
        if (!cell) return;
        const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        const col = Math.min(SIZE - 1, Math.max(0, Number(cell.getAttribute("data-col")) + move[0]));
        const row = Math.min(SIZE - 1, Math.max(0, Number(cell.getAttribute("data-row")) + move[1]));
        const target = board.querySelector(".cell[data-col='" + col + "'][data-row='" + row + "']");
        board.querySelectorAll(".cell").forEach((item) => item.setAttribute("tabindex", "-1"));
        target.setAttribute("tabindex", "0");
        target.focus();
      });
      board.addEventListener("click", (event) => {
        const cell = event.target.closest(".cell");
        if (!cell || solved) return;
        const to = { col: Number(cell.getAttribute("data-col")), row: Number(cell.getAttribute("data-row")) };
        if (to.col === KNIGHT.col && to.row === KNIGHT.row) {
          host.querySelector(".puzzle-msg").textContent = "Bu at. Gideceği kareyi seçin.";
          return;
        }
        if (to.col === STAR.col && to.row === STAR.row && App.rules.knightCanReach(KNIGHT, to)) {
          draw(true, "", false);
          return;
        }
        host.querySelector(".puzzle-msg").textContent = App.rules.knightCanReach(KNIGHT, to)
          ? "At oraya gidebilir, ama yıldız orada değil."
          : "İpucu: at iki kare düz gider, sonra bir kare yana döner.";
      });
    }
    draw(false, "", false);
  }

  const WHY = [
    { id: "yol", icon: "ev", title: "Yol yok", text: "Servis ve trafik yok. Çocuğunuz evden derse girer." },
    { id: "sorun", icon: "hedef", title: "Sorun odaklı", text: "Seviye testi eksik alanı bulur, ders o soruna çalışır: taktik, açılış ya da oyunsonu." },
    { id: "plan", icon: "plan", title: "Çocuğa özel plan", text: "Hoca, çocuğunuzun eksiklerine göre ne çalışacağını seçer. Gelişimini panelden izlersiniz." },
    { id: "kalite", icon: "video", title: "Yüz yüze kalitesinde", text: "Aynı lisanslı hocalar, en çok " + App.rules.MAX_GROUP + " kişilik grup, canlı ders." },
  ];
  App.whyOnline = WHY;

  function whyCards() {
    const ui = App.ui;
    return "<ul class=\"why-grid\">" + WHY.map((item) => "<li class=\"why-card\" data-why=\"" + item.id + "\">" +
      "<span class=\"why-icon\">" + App.shell.icon(item.icon) + "</span>" +
      "<h3>" + ui.esc(item.title) + "</h3><p>" + ui.esc(item.text) + "</p></li>").join("") + "</ul>";
  }

  function whySection() {
    const ui = App.ui;
    if (App.store.session().levelProfile) {
      return "<section class=\"home-block why why-with-video\" data-test=\"neden-online\"><h2>Neden online ders?</h2><div class=\"why-split\">" + heroVideo() + whyCards() + "</div></section>";
    }
    return "<section class=\"home-block why reveal\" data-test=\"neden-online\"><h2>Neden online ders?</h2>" + whyCards() +
      "<p class=\"why-cta\">" + ui.button("Ücretsiz seviye tespiti", { href: "#seviye", "data-test": "neden-cta" }) + "</p></section>";
  }



  function visitorPage() {
    const ui = App.ui;
    const club = App.data.club;
    const state = App.store.state();
    const trust = club.trustLine.map((item) => "<li>" + ui.esc(item) + "</li>").join("");
    const levels = App.data.courses.map((course) =>
      "<li><span class=\"level-name\">" + ui.esc(ui.levelLabel(course.level)) + "</span><span>" + ui.esc(course.name) + "</span></li>").join("");
    const offer = App.store.session().levelProfile ? App.shopUi.offer() : null;
    if (App.store.session().levelProfile) {
      return "<section class=\"home-leveled\" data-test=\"hero\" data-hero=\"seviyeli\">" +
        (offer ? App.shopUi.band(offer, "<a class=\"shop-band-link\" href=\"#piyon\" data-test=\"hero-ikincil\">Piyon'u tanı</a>") : "<header class=\"page-head\"><h1 data-test=\"hero-baslik\">Çocuğunuzun seviyesi belli, şimdi doğru grubu seçin</h1></header><p class=\"hero-actions\">" + ui.button("Mağazada kurslara bak", { href: "#magaza", "data-test": "hero-cta" }) + "</p>") +
        (offer ? "" : "<p class=\"home-leveled-next\"><a class=\"hero-link\" href=\"#piyon\" data-test=\"hero-ikincil\">Piyon'u tanı</a><span class=\"muted small\">Evde satranç bulmaca oyunu, erken erişimde.</span></p>") + "</section>" + whySection() + rest(state, levels);
    }
    return "<section class=\"home-hero\" data-test=\"hero\">" +
      "<div class=\"home-hero-text\">" +
      "<h1 data-test=\"hero-baslik\">Önce seviyesini öğrenin, sonra doğru dersi seçin</h1>" +
      "<p class=\"hero-sub\" data-test=\"hero-alt\">6 kısa soru: seviye, eksik alanlar ve önerilen kurs.</p>" +
      "<div class=\"hero-actions\">" + ui.button("Ücretsiz seviye tespiti", { href: "#seviye", "data-test": "hero-cta" }) +
      "<a class=\"hero-link\" href=\"#tanisma\" data-test=\"hero-ikincil\">Hocayla tanışma iste</a></div>" +
      "<ul class=\"hero-trust\" data-test=\"guven\">" + trust + "</ul></div>" +
      "<div class=\"home-hero-art\">" + heroVideo() + "</div></section>" + whySection() + rest(state, levels);
  }

  function rest(state, levels) {
    return "<section class=\"home-block reveal\" data-test=\"pazarlama\"><div class=\"learn\"><div>" +
      "<h2>Çocuğunuz ne öğrenir?</h2><p class=\"muted\">Kulübün her yaş ve seviyeye bir yıllık müfredatı var. Online dersler üç seviyede:</p>" +
      "<ul class=\"levels\">" + levels + "</ul>" +
      "<p class=\"small muted\">Seviyeyi ilk görüşmede hoca belirler.</p></div>" +
      "<div data-puzzle></div></div></section>" +
      "<section class=\"home-block reveal\" data-test=\"pazarlama\"><div class=\"block-head\"><h2>Paketler</h2><a href=\"#magaza-kredi\">Bütün fiyat ayrıntısı</a></div>" +
      App.shell.planCards(state.plans) + "</section>" +
      "<section class=\"home-block piyon-strip-wrap\" data-test=\"pazarlama\"><div class=\"piyon-strip reveal\" data-test=\"piyon-serit\">" +
      "<div class=\"piyon-strip-text\"><p class=\"piyon-strip-kicker\">Evde satranç oyunu: Piyon</p><h2>Piyon tahtanın sonuna ulaşırsa vezir olur</h2>" +
      "<p class=\"piyon-strip-lead\">Çocuğunuz her dünyada yeni bir taşla tanışır: Kale, Fil, Vezir.</p>" +
      App.ui.button("Erken erişime katıl", { href: "#piyon", "data-test": "piyon-serit-cta", "data-piyon-katil": "" }) +
      "<p class=\"piyon-strip-note\" data-test=\"piyon-serit-not\">iPhone ve iPad. TestFlight'ta deneniyor, henüz App Store'da yok.</p></div>" +
      "<div class=\"piyon-strip-art\" aria-hidden=\"true\"><img class=\"piyon-strip-shot\" src=\"img/piyon/t12-t13-truva-map.jpg\" alt=\"\" width=\"184\" height=\"400\" loading=\"lazy\">" +
      "<img class=\"piyon-strip-hero\" src=\"img/piyon/karakter/piyon.png\" alt=\"\" width=\"168\" height=\"200\" loading=\"lazy\"></div></div></section>";
  }

  function parentPanel(parent) {
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const view = rules.creditView(state, parent.id, now);
    const next = rules.nextLesson(state, parent.id, now);
    const teacher = next ? state.teachers.find((item) => item.id === next.lesson.teacherId) : null;
    const nextCard = next
      ? "<section class=\"card next-card\" data-test=\"panel-siradaki\"><p class=\"eyebrow-dark\">Sıradaki ders</p><h2>" + ui.esc(next.lesson.title) + "</h2>" +
        "<p class=\"next-when\">" + ui.dateTime(next.lesson.startsAt) + " (Türkiye saati)</p>" +
        "<p class=\"countdown\" data-countdown=\"" + ui.esc(next.lesson.startsAt) + "\">" + ui.countdown(Date.parse(next.lesson.startsAt) - now.getTime()) + "</p>" +
        "<p class=\"muted\">" + ui.esc(teacher ? teacher.name : "") + " · " + ui.seatsLabel(next.lesson) + "</p>" +
        (teacher && teacher.meetUrl ? ui.joinButton(next.lesson, teacher.meetUrl) : ui.notice("Hocanın ders linki yok.", "warn")) +
        ui.button("Derslerim", { href: "#derslerim", kind: "ghost" }) + "</section>"
      : ui.card(ui.empty("Yaklaşan dersiniz yok", "Takvimden bir ders seçin."), "next-card is-empty");
    const credit = ui.card(
      "<div class=\"credit-head\"><div><p class=\"muted\">Kalan kredi</p><p class=\"credit-big\" data-test=\"panel-kredi\">" + view.balance + "</p></div>" +
      "<div>" + (view.expiresAt ? "<p class=\"muted\">Bitiş</p><p data-test=\"panel-bitis\">" + ui.date(view.expiresAt) + " (" + view.daysLeft + " gün)</p>" : "<p class=\"muted\">Paketiniz yok</p>") + "</div></div>" +
      (view.endingSoon ? ui.notice("Paketinizin bitmesine " + view.daysLeft + " gün kaldı.", "warn") : "") +
      ui.button("Ders ayır", { href: "#dersler", "data-test": "panel-ayir" }) +
      App.shell.renewButton(parent.id, view, "ghost"),
      "credit-card",
    );
    const offer = App.store.session().levelProfile ? App.shopUi.offer() : null;
    return "<section class=\"panel\" data-test=\"panel\">" + (offer ? App.shopUi.band(offer, "<a class=\"shop-band-link\" href=\"#piyon\" data-test=\"hero-ikincil\">Piyon'u tanı</a>") : "") + ui.pageHead("Merhaba " + (parent.name || parent.email), "Dersleriniz ve krediniz burada.") +
      App.nextStepUi.card(parent.id) +
      "<div class=\"split\"><div>" + nextCard + "</div><div>" + credit + "</div></div>" + App.levelUi.progressCard(parent.id) + "</section>";
  }

  App.router.register({
    name: "tanitim",
    role: "genel",
    title: "Online satranç dersleri",
    render(main) {
      const parent = App.auth.currentParent();
      const session = App.store.session();
      if (parent && session.role === "veli") {
        main.innerHTML = parentPanel(parent);
        App.courseUi.bindGroups(main);
        return;
      }
      main.innerHTML = visitorPage();
      bindPuzzle(main);
      App.shell.bindBuy(main);
      main.querySelector("[data-piyon-katil]").addEventListener("click", () => {
        App.piyonJump = true;
      });
      App.courseUi.bindGroups(main);
    },
  });
})();
