globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "kurs-kayit-:id",
  role: "veli",
  menu: "kurslar",
  title: "Kurs kaydı",
  sample(state) {
    const open = (state.courseGroups || []).find((item) => item.capacity > item.enrolled);
    return open ? open.id : null;
  },
  render(main, groupId) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const c = App.courseUi;
    const state = App.store.state();
    const group = c.group(state, groupId);
    const item = group ? c.product(state, group.productId) : null;
    const routeName = "kurs-kayit-" + groupId;
    const back = "<p class=\"back\"><a href=\"#" + (item ? "kurs-" + ui.esc(item.id) : "kurslar") + "\">Kursa dön</a></p>";
    if (!group || !item) {
      main.setAttribute("data-state", "kayit:bos");
      main.innerHTML = back + ui.empty("Grup bulunamadı", "Bu grup kaldırılmış ya da hiç açılmamış.", ui.button("Kurslara dön", { href: "#kurslar" }));
      return;
    }
    const parent = App.auth.currentParent();
    if (!parent || !rules.isComplete(state, parent.id)) {
      main.setAttribute("data-state", "kayit:giris-yok");
      main.innerHTML = back + ui.pageHead("Kurs kaydı", item.name + " · " + c.groupName(group)) +
        ui.card("<p>Kayıt için önce e-postanızla giriş yapın.</p>" + ui.button("Giriş yap", { id: "enroll-login" }));
      main.querySelector("#enroll-login").addEventListener("click", () => {
        App.shell.startFlow({ kind: "kurs", groupId, needsLogin: true, returnTo: routeName });
        App.router.go("giris");
      });
      return;
    }
    const children = state.children.filter((child) => child.parentId === parent.id);
    const mine = (state.enrollments || []).find((row) => row.groupId === groupId && row.parentId === parent.id);
    if (mine) {
      main.setAttribute("data-state", "kayit:zaten");
      const last = App.store.session().lastFlow;
      main.innerHTML = back + (last && last.kind === "kurs" ? ui.steps(last.steps, "kayit", {}) : "") + ui.pageHead("Kurs kaydı", item.name + " · " + c.groupName(group)) +
        "<div class=\"success\" data-test=\"kayit-tamam\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Kayıt tamam</p><p class=\"muted\">Bu gruba kaydınız var. Ödeme kulüp tarafından onaylandı.</p></div></div>" +
        ui.card("<dl class=\"facts\"><div><dt>Başlangıç</dt><dd>" + ui.esc(c.startDate(group)) + "</dd></div><div><dt>Kontenjan</dt><dd data-test=\"kayit-kontenjan\">" + group.capacity + ", kayıtlı " + group.enrolled + "</dd></div></dl>") +
        ui.button("Derslerim'e git", { href: "#derslerim" });
      return;
    }
    const joinNote = ["Birinci", "İkinci", "Üçüncü", "Dördüncü", "Beşinci", "Altıncı"][rules.MIN_GROUP - 1] + " öğrenci katılınca size haber veririz.";
    const pre = (state.preEnrollments || []).find((row) => row.groupId === groupId && row.parentId === parent.id);
    if (pre) {
      const formed = rules.groupStatus(state, groupId) === "olustu";
      main.setAttribute("data-state", "kayit:on-kayit-tamam");
      main.innerHTML = back + ui.pageHead("Kurs ön kaydı", item.name + " · Her " + c.groupName(group)) +
        "<div class=\"success\" data-test=\"on-kayit-tamam\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Ön kaydınız alındı.</p><p class=\"muted\">" +
        (formed ? "Grup tamamlandı. Ödeme için size haber veririz." : joinNote + " Şimdi ödeme yok.") + "</p>" + ui.draftTag("Taslak: ödeme adımı netleşecek") + "</div></div>" +
        "<div class=\"actions\">" + ui.button("Derslerim'e git", { href: "#derslerim" }) + ui.button("Kurslara dön", { href: "#kurslar", kind: "ghost" }) + "</div>";
      return;
    }
    const pending = App.checkout.pendingOrder(state, parent.id, "kurs", groupId);
    if (!pending && rules.groupSeatsLeft(state, groupId) <= 0) {
      main.setAttribute("data-state", "kayit:dolu");
      main.innerHTML = back + ui.pageHead("Kurs kaydı", item.name + " · " + c.groupName(group)) +
        ui.notice("Bu grup dolu. Kontenjan " + group.capacity + ", kayıtlı " + group.enrolled + ". Başka bir grup seçin.", "warn") + ui.button("Diğer gruplara bak", { href: "#kurs-" + item.id });
      return;
    }

    function chosenChild() {
      const select = main.querySelector("select[name=childId]");
      return select ? select.value : children[0].id;
    }

    if (!pending && rules.groupStatus(state, groupId) === "bekliyor") {
      const now = group.enrolled + rules.preEnrollCount(state, groupId);
      main.setAttribute("data-state", "kayit:on-kayit");
      const childField = children.length > 1
        ? ui.field("Çocuk", "<select name=\"childId\">" + children.map((child) => "<option value=\"" + ui.esc(child.id) + "\">" + ui.esc(child.name) + " (" + child.age + ")</option>").join("") + "</select>")
        : "<p class=\"muted small\">Çocuk: " + ui.esc(children[0].name) + "</p>";
      main.innerHTML = back + ui.pageHead("Kurs ön kaydı", item.name + " · Her " + c.groupName(group)) +
        ui.card("<dl class=\"facts\" data-test=\"on-kayit-ozet\">" +
          "<div><dt>Kurs</dt><dd>" + ui.esc(item.name) + ", " + item.weeks + " hafta</dd></div>" +
          "<div><dt>Grup</dt><dd>Her " + ui.esc(c.groupName(group)) + "</dd></div>" +
          "<div><dt>Başlangıç</dt><dd>" + ui.esc(c.startDate(group)) + "</dd></div></dl>" +
          "<p data-test=\"on-kayit-aciklama\">Grup en az " + rules.MIN_GROUP + " öğrenciyle başlar. Şu an " + now + " öğrenci var. " + joinNote + " Ödemeyi o zaman alırız. Şimdi ödeme yok.</p>" +
          "<p>" + ui.draftTag("Taslak: ödeme adımı netleşecek") + "</p>" +
          childField + "<p class=\"form-error\" id=\"pre-error\" role=\"alert\"></p>" + ui.button("Ön kayıt ol", { id: "pre-enroll", kind: "primary" }), "summary-card");
      main.querySelector("#pre-enroll").addEventListener("click", () => {
        const select = main.querySelector("select[name=childId]");
        const result = rules.preEnroll(App.store.state(), { parentId: parent.id, childId: select ? select.value : children[0].id, groupId }, App.store.now());
        if (!result.ok) {
          const error = main.querySelector("#pre-error");
          error.textContent = result.reason === "dolu" ? "Bu grup doldu. Başka bir grup seçin." : result.reason === "zaten" ? "Bu çocuğun bu grupta ön kaydı var." : "Ön kayıt alınamadı.";
          return;
        }
        App.store.save(result.state);
        App.shell.endFlow();
        App.router.render();
      });
      return;
    }

    function summaryHtml() {
      const childField = children.length > 1
        ? ui.field("Çocuk", "<select name=\"childId\">" + children.map((child) => "<option value=\"" + ui.esc(child.id) + "\">" + ui.esc(child.name) + " (" + child.age + ")</option>").join("") + "</select>")
        : "<p class=\"muted small\">Çocuk: " + ui.esc(children[0].name) + "</p>";
      return ui.card(
        "<h2>Sepet</h2><dl class=\"facts\" data-test=\"ozet\">" +
        "<div><dt>Kurs</dt><dd>" + ui.esc(item.name) + ", " + item.weeks + " hafta</dd></div>" +
        "<div><dt>Grup</dt><dd>Her " + ui.esc(c.groupName(group)) + "</dd></div>" +
        "<div><dt>Başlangıç</dt><dd>" + ui.esc(c.startDate(group)) + "</dd></div>" +
        "<div><dt>Ders</dt><dd>" + rules.courseLessons(item) + " ders, " + item.minutes + " dk</dd></div>" +
        "<div><dt>Ders başı</dt><dd>" + ui.money(rules.perLessonKurus(item)) + "</dd></div>" +
        "<div><dt>Toplam</dt><dd class=\"total\">" + ui.money(item.priceKurus) + "</dd></div></dl>" + childField +
        "<div class=\"help-row\">" + c.temsili() + ui.infoLine("Kurs krediden ayrıdır. Kredi düşmez.") + "</div>",
        "summary-card",
      );
    }

    App.checkout.mount(main, {
      routeName,
      statePrefix: "kayit",
      title: "Kurs kaydı",
      lead: item.name + " · Her " + c.groupName(group),
      back,
      itemName: item.name + " kursu, " + item.weeks + " hafta, her " + c.groupName(group),
      amountKurus: item.priceKurus,
      pending,
      doneLine: "Kaydınız onaylanır, yeriniz kesinleşir.",
      waitNote: "Yeriniz " + rules.PAY_HOLD_HOURS + " saat sizin için tutuluyor. Kayıt, kulüp ödemeyi onaylayınca kesinleşir.",
      waitActions: () => ui.button("Kurslara dön", { href: "#kurslar", kind: "ghost" }),
      summaryHtml,
      orderInput: () => ({ parentId: parent.id, childId: chosenChild(), kind: "kurs", refId: groupId }),
      orderError: (reason) => (reason === "dolu" ? "Bu grup doldu. Başka bir grup seçin." : reason === "zaten" ? "Bu çocuk bu gruba zaten kayıtlı." : reason === "bekliyor" ? "Bu çocuk için onay bekleyen bir ödeme var." : "Kayıt açılamadı."),
      afterLink() {
        App.store.setSession({ lastFlow: { steps: App.shell.flowSteps(), kind: "kurs" } });
        App.shell.endFlow();
      },
    });
  },
});
