globalThis.App = globalThis.App || {};

globalThis.App.levelUi = (function () {
  const App = globalThis.App;

  function areaName(id) {
    const area = App.data.areas.find((item) => item.id === id);
    return area ? area.name : id;
  }

  function profile() {
    const parent = App.auth && App.auth.currentParent ? App.auth.currentParent() : null;
    return App.store.session().levelProfile || (parent && parent.levelProfile) || null;
  }

  function fitTag(item) {
    return App.rules.fitsProfile(item, profile()) ? "<span class=\"tag tag-ok\" data-test=\"sana-uygun\">Size uygun</span>" : "";
  }

  function progressCard(parentId) {
    const ui = App.ui;
    const view = App.rules.progressOf(App.store.state(), parentId, profile());
    const level = view.level
      ? "<p class=\"progress-level\" data-test=\"ilerleme-seviye\">Seviye: <strong>" + ui.esc(ui.levelLabel(view.level)) + "</strong></p>" +
        "<p data-test=\"ilerleme-alan\">Çalışılan alanlar: " + (view.areas.length ? view.areas.map((id) => "<span class=\"tag\">" + ui.esc(areaName(id)) + "</span>").join(" ") : "seçilmedi") + "</p>"
      : "<p data-test=\"ilerleme-seviye\">Seviye tespiti yapılmadı.</p>";
    return ui.card(
      "<h2 class=\"card-title\">İlerleme</h2>" + level +
      "<p data-test=\"ilerleme-ders\">Tamamlanan ders: <strong>" + view.completed + "</strong></p>" +
      (view.level ? "" : "<p>" + ui.button("Ücretsiz seviye tespiti", { href: "#seviye", kind: "ghost" }) + "</p>"),
      "progress-card",
    ).replace("class=\"card progress-card\"", "class=\"card progress-card\" data-test=\"ilerleme\"");
  }

  return { areaName, profile, fitTag, progressCard };
})();

(function () {
  const App = globalThis.App;
  const draft = { answers: {}, view: "giris", error: false, retake: false, saved: false, fresh: false, bar: 0 };
  const STEP_NAMES = { baslangic: "Başlangıç", orta: "Orta", ileri: "İleri" };
  const SECONDS_PER_QUESTION = 15;

  function reset() {
    draft.answers = {};
    draft.view = "giris";
    draft.error = false;
    draft.saved = false;
    draft.bar = 0;
  }

  function barPercent(quiz) {
    const parent = quiz.filter((item) => item.step === "veli");
    const child = quiz.filter((item) => item.step !== "veli");
    const parentDone = parent.filter((item) => draft.answers[item.id]).length;
    const childDone = child.filter((item) => draft.answers[item.id]).length;
    const value = Math.round((parent.length ? (parentDone / parent.length) * 30 : 30) + (child.length ? (childDone / child.length) * 70 : 0));
    draft.bar = Math.max(draft.bar, Math.min(value, 99));
    return draft.bar;
  }

  App.router.register({
    name: "seviye",
    role: "genel",
    title: "Seviye tespiti",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const lv = App.levelUi;
      const quiz = App.data.quiz;
      const current = lv.profile();
      const minutes = Math.max(1, Math.round((quiz.length * SECONDS_PER_QUESTION) / 60));
      const mvp = App.shell.mvp;
      const draftRow = "<div class=\"help-row\"><span class=\"tag tag-warn\" data-test=\"temsili\">Taslak sorular, Fatih Hoca onaylayacak</span>" + (mvp ? "" : ui.infoLine("Sorular örnektir. Gerçek testi kulüp hocaları hazırlar.")) + "</div>";
      const stepper = (active) => "<ol class=\"mvp-stepper\" data-test=\"seviye-adimlar\">" +
        [["1", "Siz"], ["2", "Çocuğunuz"], ["3", "Sonuç"]].map((item, index) => "<li class=\"" + (index + 1 < active ? "is-done" : index + 1 === active ? "is-now" : "") + "\"" + (index + 1 === active ? " aria-current=\"step\"" : "") + "><span>" + item[0] + "</span>" + item[1] + "</li>").join("") + "</ol>";
      const active = current && !draft.retake ? 3 : draft.view === "veli" ? 1 : draft.view === "giris" ? 0 : 2;
      const head = mvp
        ? ui.pageHead("Ücretsiz seviye tespiti", "") + stepper(active) + (active === 0 ? draftRow : "")
        : ui.pageHead("Ücretsiz seviye tespiti", "Seviye, eksik alanlar ve hocayla ilk adım.") + draftRow;

      if (!quiz.length) {
        main.setAttribute("data-state", "seviye:bos");
        main.innerHTML = head + ui.empty("Test hazır değil", "Seviyeyi hocayla tanışmada ölçeriz.", ui.button(mvp ? "Ön başvuru yap" : "Hocayla tanışma iste", { href: mvp ? "#basvuru" : "#tanisma" }));
        return;
      }

      function canDo(levelId) {
        const level = App.data.levels.find((item) => item.id === levelId);
        if (!level || !level.canDo) return "";
        return "<p class=\"level-can\" data-test=\"ne-yapabilir\">" + ui.esc(level.canDo) + " " + ui.draftTag("Fatih Hoca netleştirecek") + "</p>";
      }

      function offerBand() {
        const parent = App.auth.currentParent();
        const offer = rules.levelOffer(App.store.state(), parent ? parent.id : null, current, App.store.now());
        return offer ? App.shopUi.band(offer, null, "ghost-light") : "";
      }

      function finish() {
        const result = rules.assessLevel(quiz, draft.answers);
        App.store.setSession({ levelProfile: { level: result.level, correct: result.correct, total: result.total, weakAreas: result.weakAreas, focusAreas: result.weakAreas.slice(), path: result.path } });
        App.store.track("seviye_sonuc");
        draft.error = false;
        draft.retake = false;
        draft.saved = false;
        draft.fresh = true;
        App.router.render();
      }

      function bar(percent) {
        return "<div class=\"level-bar\" data-test=\"seviye-cubuk\" role=\"progressbar\" aria-label=\"Test ilerlemesi\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"" + percent + "\"><span style=\"width:" + percent + "%\"></span></div>";
      }

      function questionHtml(question, withDontKnow) {
        const options = withDontKnow ? question.options.concat([[rules.DONT_KNOW, "Bilmiyorum"]]) : question.options;
        return "<fieldset class=\"quiz-question\" data-question=\"" + question.id + "\"><legend>" + ui.esc(question.text) + "</legend><div class=\"slots\">" +
          options.map((option) => "<label class=\"slot" + (option[0] === rules.DONT_KNOW ? " slot-dontknow" : "") + "\"><input type=\"radio\" name=\"" + question.id + "\" value=\"" + option[0] + "\"" + (draft.answers[question.id] === option[0] ? " checked" : "") + "><span>" + ui.esc(option[1]) + "</span></label>").join("") +
          "</div></fieldset>";
      }

      if (current && !draft.retake) {
        const hic = current.path === "hic";
        const products = App.store.state().courseProducts || [];
        const pick = rules.recommendCourse(products, current);
        main.setAttribute("data-state", draft.saved ? "seviye:kaydedildi" : "seviye:sonuc");
        const weak = current.weakAreas.length
          ? "<ul class=\"area-list\" data-test=\"eksik-alanlar\">" + current.weakAreas.map((id) => "<li>" + ui.esc(lv.areaName(id)) + "</li>").join("") + "</ul>"
          : "<p data-test=\"eksik-alanlar\">Bu sorularda eksik alan çıkmadı.</p>";
        const scoreLine = hic
          ? "<p class=\"small\" data-test=\"seviye-hic\">Hiç oynamadığı için seviye Başlangıç. Hoca tanışmada ilk adımı gösterir.</p>"
          : "<p class=\"muted small\" data-test=\"seviye-skor\">" + current.correct + "/" + current.total + " doğru</p>";
        const areaBoxes = App.data.areas.map((area) =>
          "<label class=\"slot\"><input type=\"checkbox\" name=\"focus\" value=\"" + area.id + "\"" + ((current.focusAreas || []).indexOf(area.id) !== -1 ? " checked" : "") + "><span>" + ui.esc(area.name) + "</span></label>").join("");
        const introCard = "<section class=\"card level-intro\" data-test=\"seviye-tanisma\"><h2 class=\"card-title\">Seviyeyi hocayla netleştirin</h2>" +
          "<p>Bu test kısa bir ön bakış. Hoca ücretsiz tanışma dersinde seviyeyi netleştirir ve ilk adımı gösterir.</p>" +
          "<p class=\"muted small\">Sonucunuz tanışma başvurunuza kendiliğinden eklenir.</p>" +
          "<p>" + ui.button("Ücretsiz tanışma iste", { href: "#tanisma", id: "level-intro", "data-test": "tanisma-iste" }) + "</p></section>";
        if (mvp) {
          const topics = current.weakAreas.length
            ? "<p class=\"muted\">Çalışılacak konular</p><ul class=\"mvp-chips\" data-test=\"eksik-alanlar\">" + current.weakAreas.map((id) => "<li>" + ui.esc(lv.areaName(id)) + "</li>").join("") + "</ul>"
            : "";
          const score = hic
            ? "<p data-test=\"seviye-hic\">Hiç oynamadığı için baştan başlar.</p>"
            : "<p data-test=\"seviye-skor\">" + current.total + " sorudan " + current.correct + " doğru</p>";
          main.innerHTML = head +
            "<section class=\"card mvp-result\" data-test=\"seviye-sonuc\">" +
            "<p class=\"muted\">Çocuğunuzun seviyesi</p><p class=\"mvp-level\" data-test=\"seviye\">" + ui.esc(ui.levelLabel(current.level)) + "</p>" + score +
            (hic ? "" : topics) +
            "<p class=\"mvp-next\">Antrenör sizi aradığında seviyeyi netleştirir. Bu sonuç başvurunuza eklenir.</p>" +
            ui.button("Ön başvuru yap", { href: "#basvuru", "data-test": "seviye-basvur" }) +
            "</section><p class=\"actions\">" + ui.button("Testi yeniden çöz", { id: "level-retake", kind: "ghost" }) + "</p>";
          main.querySelector("#level-retake").addEventListener("click", () => {
            draft.retake = true;
            reset();
            App.router.render();
          });
          return;
        }
        main.innerHTML = head +
          "<div class=\"level-split\">" + ui.video({ name: "seviye", ratio: "square", label: "Seviye sonucu videosu: satranç tahtasının başında sevinen çocuk", caption: "Seviyesi belli, sıra doğru grupta." }) +
          "<section class=\"level-result\" data-test=\"seviye-sonuc\">" +
          ui.card("<p class=\"muted\">Seviye</p><p class=\"level-big\" data-test=\"seviye\">" + ui.esc(ui.levelLabel(current.level)) + "</p>" + canDo(current.level) + scoreLine, "level-card") +
          introCard +
          (hic ? "" : ui.card("<h2 class=\"card-title\">Eksik alanlar</h2>" + weak, "level-card")) +
          (pick ? ui.card("<h2 class=\"card-title\">Önerilen kurs</h2><p data-test=\"onerilen-kurs\"><strong>" + ui.esc(pick.name) + "</strong> · " + pick.weeks + " hafta · " + ui.money(pick.priceKurus) + "</p>" +
            "<p>" + ui.button("Kursa bak", { href: "#kurs-" + pick.id, kind: "ghost", "data-test": "onerilen-kurs-git" }) + "</p>", "level-card") : "") +
          "</section></div>" + offerBand() +
          "<form id=\"focus-form\" class=\"block\" novalidate><fieldset><legend>Uzmanlaşmak istediği alanlar (birden çok seçebilirsiniz)</legend><div class=\"slots\" data-test=\"alan-secimi\">" + areaBoxes + "</div></fieldset>" +
          (draft.saved ? ui.notice("Alanlar kaydedildi. Dersler ve kurslar bu alanlara göre süzülür.", "ok") : "") +
          "<div class=\"actions\">" + ui.button("Alanları kaydet", { type: "submit", id: "focus-save", kind: "ghost" }) + ui.button("Size uygun kurslar", { href: "#kurslar", kind: "ghost", "data-test": "uygun-kurslar" }) + "</div></form>" +
          "<p class=\"actions\">" + ui.button("Testi yeniden çöz", { id: "level-retake", kind: "ghost" }) + "</p>";
        if (draft.fresh) {
          draft.fresh = false;
          if (App.fx && App.fx.confetti) App.fx.confetti(main.querySelector(".level-big"));
        }
        App.courseUi.bindGroups(main);
        main.querySelector("#level-intro").addEventListener("click", () => {
          App.store.track("seviye_tanisma");
        });
        main.querySelector("#focus-form").addEventListener("submit", (event) => {
          event.preventDefault();
          const focusAreas = Array.from(main.querySelectorAll("input[name=focus]:checked")).map((item) => item.value);
          App.store.setSession({ levelProfile: Object.assign({}, current, { focusAreas }) });
          draft.saved = true;
          App.router.render();
        });
        main.querySelector("#level-retake").addEventListener("click", () => {
          draft.retake = true;
          reset();
          App.router.render();
        });
        return;
      }

      if (draft.view === "basamak" && rules.levelWalk(quiz, draft.answers).next === null) reset();
      const parentQuestions = quiz.filter((item) => item.step === "veli");
      const childCount = quiz.length - parentQuestions.length;

      if (draft.view === "giris") {
        main.setAttribute("data-state", "seviye:giris");
        main.innerHTML = head + ui.card(
          "<h2 class=\"card-title\">Nasıl işler?</h2>" +
          "<ul class=\"level-facts\" data-test=\"seviye-giris\">" +
          (mvp
            ? "<li><strong>Yaklaşık " + minutes + " dakika, ücretsiz</strong></li>" +
              "<li>1. adım: " + parentQuestions.length + " soruyu siz cevaplarsınız</li>" +
              "<li data-test=\"cocuk-kendisi\">2. adım: en çok " + childCount + " soruyu çocuğunuz cevaplar</li>" +
              "<li>3. adım: seviyeyi görürsünüz</li></ul>"
            : "<li><strong>Yaklaşık " + minutes + " dakika</strong></li>" +
              "<li>Önce " + parentQuestions.length + " soru size, sonra en çok " + childCount + " soru çocuğunuza</li>" +
              "<li>Ücretsiz, iletişim bilgisi istemez</li>" +
              "<li>Sorular kolaydan zora gider. Çocuk zorlanınca test erken biter.</li>" +
              "<li data-test=\"cocuk-kendisi\">Çocuk soruları ders alacak çocuk kendisi çözsün.</li></ul>") +
          "<p>" + ui.button("Teste başla", { id: "level-start" }) + "</p>", "level-start-card");
        main.querySelector("#level-start").addEventListener("click", () => {
          App.store.track("seviye_basladi");
          draft.view = "veli";
          App.router.render();
        });
        return;
      }

      if (draft.view === "sira") {
        main.setAttribute("data-state", "seviye:sira");
        main.innerHTML = head + bar(barPercent(quiz)) + ui.card(
          "<h2 class=\"card-title\" data-test=\"sira-cocukta\">Sıra çocuğunuzda</h2>" +
          "<p>Şimdi soruları çocuğunuz cevaplasın. Yardım etmeyin, bilmediği soruda Bilmiyorum seçsin.</p>" +
          "<p class=\"muted small\">" + (mvp ? "Sorular kolaydan zora gider. Zorlanınca test erken biter." : "Sorular üç basamakta, kolaydan zora gider.") + "</p>" +
          "<p>" + ui.button("Çocuğum hazır", { id: "level-child" }) + "</p>", "level-start-card");
        main.querySelector("#level-child").addEventListener("click", () => {
          draft.view = "basamak";
          App.router.render();
        });
        return;
      }

      const walk = rules.levelWalk(quiz, draft.answers);
      const stepId = draft.view === "veli" ? "veli" : walk.next;
      const shown = quiz.filter((item) => item.step === stepId);
      const isParent = stepId === "veli";
      const pending = shown.filter((item) => !draft.answers[item.id]);
      const visible = mvp ? [pending[0] || shown[shown.length - 1]] : shown;
      const position = shown.indexOf(visible[0]) + 1;
      const missing = rules.unansweredCount(shown, draft.answers);
      const counterText = (answered) => mvp
        ? "Soru " + position + " / " + shown.length
        : isParent
        ? "Size sorular"
        : STEP_NAMES[stepId] + " basamak, " + Math.min(answered + 1, shown.length) + "/" + shown.length;
      const answeredNow = () => shown.filter((item) => draft.answers[item.id]).length;
      main.setAttribute("data-state", draft.error ? "seviye:hata" : isParent ? "seviye:veli" : "seviye:soru");
      main.innerHTML = head + bar(barPercent(quiz)) +
        "<p class=\"level-counter\" data-test=\"seviye-sayac\" role=\"status\">" + ui.esc(counterText(answeredNow())) + "</p>" +
        (isParent || mvp ? "" : "<p class=\"teacher-line\" data-test=\"hoca-satiri\">Hocanız bu cevaplarla tanışma dersini hazırlar.</p>") +
        "<form id=\"level-form\" data-step=\"" + stepId + "\" novalidate>" + visible.map((question) => questionHtml(question, !isParent)).join("") +
        (draft.error ? "<p class=\"field-error\" id=\"level-error\" role=\"alert\">" + (mvp ? "Bir seçenek seçin." : missing + " soru boş.") + (isParent ? "" : " Cevabı bilmiyorsa Bilmiyorum seçin.") + "</p>" : "") +
        "<div class=\"submit-row\">" + ui.button(isParent ? "Devam" : "Sonraki", { type: "submit", id: "level-submit" }) + "</div></form>";
      const form = main.querySelector("#level-form");
      form.addEventListener("change", (event) => {
        if (event.target.type !== "radio") return;
        draft.answers[event.target.name] = event.target.value;
        draft.error = false;
        const warning = main.querySelector("#level-error");
        if (warning) warning.remove();
        const percent = barPercent(quiz);
        const fill = main.querySelector(".level-bar");
        fill.setAttribute("aria-valuenow", String(percent));
        fill.querySelector("span").style.width = percent + "%";
        main.querySelector(".level-counter").textContent = counterText(answeredNow());
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (mvp && draft.answers[visible[0].id] && rules.unansweredCount(shown, draft.answers) > 0) {
          draft.error = false;
          App.router.render();
          window.scrollTo(0, 0);
          return;
        }
        if (rules.unansweredCount(shown, draft.answers) > 0) {
          draft.error = true;
          App.router.render();
          return;
        }
        draft.error = false;
        if (isParent) {
          App.store.setSession({ introAge: draft.answers.yas });
          if (draft.answers.oyun === "hic") {
            finish();
            return;
          }
          draft.view = "sira";
          App.router.render();
          return;
        }
        App.store.track("seviye_basamak");
        if (rules.levelWalk(quiz, draft.answers).next === null) {
          finish();
          return;
        }
        App.router.render();
        window.scrollTo(0, 0);
      });
    },
  });
})();
