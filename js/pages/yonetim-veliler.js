globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "yonetim-veliler",
  role: "yonetici",
  title: "Veliler",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const rows = state.parents
      .map((parent) => {
        const view = rules.creditView(state, parent.id, now);
        const children = state.children.filter((child) => child.parentId === parent.id).map((child) => child.name).join(", ");
        const haystack = [parent.name, parent.email, parent.phone, children].join(" ").toLocaleLowerCase("tr-TR");
        return "<tr data-search=\"" + ui.esc(haystack) + "\"><th scope=\"row\"><a href=\"#yonetim-veli-" + ui.esc(parent.id) + "\">" + ui.esc(parent.name || parent.email) + "</a><span class=\"muted small line\">" + ui.esc(parent.email) + "</span></th>" +
          "<td>" + ui.esc(children || "-") + "</td><td>" + view.balance + (view.endingSoon ? " <span class=\"badge badge-warn\">" + view.daysLeft + " gün</span>" : "") + "</td></tr>";
      })
      .join("");
    const statusNames = { yeni: "Yeni", arandi: "Arandı", kayit: "Kayıt oldu", vazgecti: "Vazgeçti" };
    const eventNames = { "tanışma_istegi": "Tanışma isteği", piyon_kayit: "Piyon kaydı", ayirma_basladi: "Ayırma başladı", ayirma_bitti: "Ayırma bitti", odeme_basarili: "Başarılı ödeme", seviye_basladi: "Seviye testi başladı", seviye_basamak: "Seviye basamağı bitti", seviye_sonuc: "Seviye sonucu görüldü", seviye_tanisma: "Sonuçtan tanışma düğmesi" };
    const funnel = rules.funnel(state);
    const funnelCard = ui.card(
      "<h2>Huni</h2><dl class=\"funnel\" data-test=\"huni\">" +
      rules.EVENT_NAMES.map((name) => "<div><dt>" + ui.esc(eventNames[name]) + "</dt><dd data-event=\"" + ui.esc(name) + "\">" + funnel.counts[name] + "</dd></div>").join("") +
      "<div><dt>Ayırma tamamlanma</dt><dd data-test=\"tamamlanma\">" + (funnel.completionPercent === null ? "-" : "%" + funnel.completionPercent) + "</dd></div></dl>" +
      "<p class=\"muted small\">Olaylar yalnız bu tarayıcıdaki demo günlüğünden sayılır. Ziyaret sayısı bu demoda tutulmuyor; tanışma oranı için gerçek ölçüm gerekir.</p>" +
      "<p class=\"small\">Piyon haber listesi: <strong data-test=\"piyon-sayisi\">" + rules.piyonCount(state) + "</strong> kişi</p>",
      "funnel-card",
    );
    const leads = (state.leads || []).slice().reverse();
    const picks = App.offerPicks || (App.offerPicks = {});
    const offerChoices = (state.courseGroups || []).filter((group) => rules.groupSeatsLeft(state, group.id) > 0).map((group) => {
      const item = App.courseUi.product(state, group.productId);
      return { value: "kurs|" + group.id, label: item.name + " kursu, " + App.courseUi.groupName(group) };
    }).concat(state.plans.filter((plan) => plan.active).map((plan) => ({ value: "paket|" + plan.id, label: plan.name + " paketi" })));
    const offerOptions = (leadId) => offerChoices.map((choice) => "<option value=\"" + ui.esc(choice.value) + "\"" + (picks[leadId] === choice.value ? " selected" : "") + ">" + ui.esc(choice.label) + "</option>").join("");
    const lastOffer = App.offerMemo && App.offerMemo.id ? (state.offers || []).find((item) => item.id === App.offerMemo.id) : null;
    let offerBox = "";
    if (lastOffer) {
      const lead = state.leads.find((item) => item.id === lastOffer.leadId);
      const url = globalThis.location.href.split("#")[0] + "#oneri-" + lastOffer.id;
      const text = "Merhaba, tanışma sonrası önerimiz: " + url;
      offerBox = ui.card("<h3>Öneri linki hazır</h3>" + ui.notice((lead ? lead.name : "") + " için öneri oluşturuldu.", "ok") + ui.copyLink(url) +
        "<p>" + ui.button("WhatsApp'ta gönder", { href: "https://wa.me/" + String(lead ? lead.phone : "").replace(/\D/g, "") + "?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener", "data-test": "oneri-wa" }) + "</p>" +
        "<p class=\"muted small\">Demo: mesaj gönderilmez; düğme WhatsApp'ı açar.</p>", "offer-card");
    }
    const levelLine = (level) => level
      ? "<span class=\"small line\" data-test=\"lead-seviye\">Seviye: " + ui.esc(ui.levelLabel(level.level)) + (level.path === "hic" ? " · test yok, hiç oynamadı" : " · " + level.correct + "/" + level.total + " doğru · Eksik: " + ui.esc(level.weakAreas.length ? level.weakAreas.map((id) => App.levelUi.areaName(id)).join(", ") : "yok")) + "</span>"
      : "<span class=\"muted small line\" data-test=\"lead-seviye\">Seviye tespiti yok</span>";
    const ukdNames = { yok: "Yok", var: "Var", bilmiyorum: "Bilmiyor" };
    const suggestionTags = { "birebir-oneri": "Bire bir önerilebilir", degerlendirme: "Hoca değerlendirecek" };
    const intakeLine = (lead) => {
      const parts = [
        lead.city ? ui.esc(lead.city) : "",
        lead.tournament ? "Turnuva: " + (lead.tournament === "evet" ? "Evet" : "Hayır") : "",
        lead.ukd ? "UKD: " + ui.esc(ukdNames[lead.ukd]) + (lead.ukdRating ? " (" + lead.ukdRating + ")" : "") : "",
      ].filter(Boolean);
      return (parts.length ? "<span class=\"small line\" data-test=\"lead-bilgi\">" + parts.join(" · ") + "</span>" : "") +
        (suggestionTags[lead.suggestion] ? "<span class=\"tag\" data-test=\"lead-oneri\">" + suggestionTags[lead.suggestion] + "</span>" : "");
    };
    const leadRows = leads.map((lead) =>
      "<tr data-lead=\"" + ui.esc(lead.id) + "\"><th scope=\"row\">" + ui.esc(lead.name) + "<span class=\"muted small line\">" + ui.esc(ui.dateTime(lead.createdAt)) + "</span>" + intakeLine(lead) + levelLine(lead.level) + "</th>" +
      "<td data-label=\"Telefon\">" + ui.esc(rules.formatPhone(lead.phone)) + "</td><td data-label=\"Yaş\">" + ui.esc(lead.ageBand || lead.childAge) + "</td><td data-label=\"Tanışma\">" + ui.esc(lead.introAt ? ui.dateTime(lead.introAt) : lead.note || "-") + "</td>" +
      "<td data-label=\"Durum\"><label><span class=\"sr-only\">Durum</span><select data-lead-status=\"" + ui.esc(lead.id) + "\">" +
      rules.LEAD_STATUSES.map((status) => "<option value=\"" + status + "\"" + (status === lead.status ? " selected" : "") + ">" + statusNames[status] + "</option>").join("") +
      "</select></label></td>" +
      "<td data-label=\"Hoca notu\"><label><span class=\"sr-only\">Hoca notu</span><textarea class=\"lead-note\" rows=\"2\" maxlength=\"500\" data-lead-note=\"" + ui.esc(lead.id) + "\" placeholder=\"Veliye görünen tek cümle\">" + ui.esc(lead.teacherNote || "") + "</textarea></label></td>" +
      "<td class=\"cell-actions\"><label><span class=\"sr-only\">Önerilecek ürün</span><select data-offer-pick=\"" + ui.esc(lead.id) + "\">" + offerOptions(lead.id) + "</select></label>" +
      ui.button("Öneri gönder", { kind: "ghost", "data-offer": lead.id }) + "</td></tr>").join("");
    const leadBlock = "<section class=\"block\"><h2>Tanışma başvuruları</h2>" + (leads.length
      ? "<div class=\"table-wrap\"><table class=\"data table-cards\" data-test=\"basvurular\"><thead><tr><th scope=\"col\">Veli</th><th scope=\"col\">Telefon</th><th scope=\"col\">Yaş</th><th scope=\"col\">Tanışma</th><th scope=\"col\">Durum</th><th scope=\"col\">Hoca notu</th><th scope=\"col\">Öneri</th></tr></thead><tbody>" + leadRows + "</tbody></table></div>"
      : ui.empty("Henüz başvuru yok", "Ziyaretçiler tanışma formunu gönderince burada görünür.")) + offerBox + "</section>";
    const preStatus = { bekliyor: "Bekliyor", olustu: "Oluştu" };
    const preSummary = rules.preEnrollmentSummary(state);
    const preRows = preSummary.map((row) => {
      const group = App.courseUi.group(state, row.groupId);
      const item = App.courseUi.product(state, row.productId);
      const people = row.parents.map((entry) => "<span class=\"small line\" data-test=\"on-kayit-veli\">" + ui.esc(entry.name || "-") + " · " + ui.esc(rules.formatPhone(entry.phone) || "-") + "</span>").join("");
      return "<tr data-pre-group=\"" + ui.esc(row.groupId) + "\"><th scope=\"row\">" + ui.esc(group ? App.courseUi.groupName(group) : row.groupId) + "</th>" +
        "<td data-label=\"Kurs\">" + ui.esc(item ? item.name : "-") + "</td><td data-label=\"Ön kayıt\">" + row.preEnrolled + "</td><td data-label=\"Kayıtlı\">" + row.enrolled + "</td>" +
        "<td data-label=\"Durum\">" + preStatus[row.status] + "</td>" +
        "<td data-label=\"Veli\">" + people + (row.status === "olustu" ? "<span class=\"tag\" data-test=\"haber-verilecek\">Veliye haber verilecek</span>" : "") + "</td></tr>";
    }).join("");
    const preBlock = "<section class=\"block\"><h2>Ön kayıtlar</h2>" + (preSummary.length
      ? "<div class=\"table-wrap\"><table class=\"data table-cards\" data-test=\"on-kayitlar\"><thead><tr><th scope=\"col\">Grup</th><th scope=\"col\">Kurs</th><th scope=\"col\">Ön kayıt</th><th scope=\"col\">Kayıtlı</th><th scope=\"col\">Durum</th><th scope=\"col\">Veli</th></tr></thead><tbody>" + preRows + "</tbody></table></div>"
      : ui.empty("Henüz ön kayıt yok", "Veliler bekleyen bir gruba ön kayıt olunca burada görünür.")) + "</section>";
    main.innerHTML = ui.pageHead("Veliler", state.parents.length + " veli") + funnelCard + leadBlock + preBlock +
      "<h2 class=\"section-title\">Veli listesi</h2>" +
      (state.parents.length
        ? "<form class=\"search\" id=\"parent-search\" role=\"search\">" + ui.field("Veli ara", "<input name=\"q\" type=\"search\" placeholder=\"Ad, e-posta, telefon ya da çocuk adı\" autocomplete=\"off\">") + "</form>" +
          "<p class=\"muted small\" id=\"search-count\" role=\"status\"></p>" +
          "<div class=\"table-wrap\"><table class=\"data\"><thead><tr><th scope=\"col\">Veli</th><th scope=\"col\">Çocuk</th><th scope=\"col\">Kredi</th></tr></thead><tbody>" + rows + "</tbody></table></div>"
        : ui.empty("Henüz veli yok", "Veliler giriş yapınca burada görünür."));
    main.querySelectorAll("[data-offer-pick]").forEach((select) => {
      select.addEventListener("change", () => {
        picks[select.getAttribute("data-offer-pick")] = select.value;
      });
    });
    main.querySelectorAll("[data-lead-status]").forEach((select) => {
      select.addEventListener("change", () => {
        const result = rules.setLeadStatus(App.store.state(), select.getAttribute("data-lead-status"), select.value);
        if (!result.ok) return;
        App.store.save(result.state);
        ui.toast("Başvuru durumu: " + statusNames[select.value] + ".");
        App.router.render();
      });
    });
    main.querySelectorAll("[data-lead-note]").forEach((input) => {
      input.addEventListener("change", () => {
        const result = rules.setLeadTeacherNote(App.store.state(), input.getAttribute("data-lead-note"), input.value);
        if (!result.ok) {
          ui.toast("Not kaydedilemedi.", "warn");
          return;
        }
        App.store.save(result.state);
        ui.toast("Hoca notu kaydedildi. Kayıt olan veli notu Sıradaki adım kartında görür.");
      });
    });
    main.querySelectorAll("[data-offer]").forEach((button) => {
      button.addEventListener("click", () => {
        const leadId = button.getAttribute("data-offer");
        const pick = main.querySelector("[data-offer-pick=\"" + leadId + "\"]").value.split("|");
        const result = rules.createOffer(App.store.state(), { leadId, kind: pick[0], refId: pick[1] }, App.store.now());
        if (!result.ok) {
          ui.toast("Öneri oluşturulamadı.", "warn");
          return;
        }
        App.store.save(result.state);
        App.offerMemo = { id: result.offer.id };
        App.router.render();
        const copy = main.querySelector(".offer-card [data-copy]");
        if (copy) copy.click();
      });
    });
    const search = main.querySelector("#parent-search");
    if (search) {
      search.addEventListener("submit", (event) => event.preventDefault());
      search.querySelector("input").addEventListener("input", (event) => {
        const query = event.target.value.trim().toLocaleLowerCase("tr-TR");
        let shown = 0;
        main.querySelectorAll("tr[data-search]").forEach((row) => {
          const hit = !query || row.getAttribute("data-search").indexOf(query) !== -1;
          row.hidden = !hit;
          if (hit) shown += 1;
        });
        main.querySelector("#search-count").textContent = query ? shown + " veli bulundu" : "";
      });
    }
  },
});
