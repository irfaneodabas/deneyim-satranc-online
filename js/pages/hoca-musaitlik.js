globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const memo = { error: null, saved: false };
  const KIND_NAMES = { birebir: "Bire bir", grup: "Küçük grup", kurs: "Kurs grubu" };

  App.router.register({
    name: "hoca-musaitlik",
    role: "hoca",
    title: "Müsaitlik",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const days = App.courseUi.DAYS;
      const state = App.store.state();
      const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
      const current = rules.availabilityOf(state, teacher.id);
      const order = [1, 2, 3, 4, 5, 6, 0];
      const reasons = {
        saat: "Bitiş saati başlangıçtan sonra olmalı.",
        cakisma: "Bu aralık aynı gündeki başka bir aralıkla çakışıyor.",
        gun: "En az bir gün seçin.",
        tur: "En az bir ders türü seçin.",
      };
      const rows = current.slots.map((slot, index) =>
        "<li class=\"booking\" data-slot=\"" + index + "\"><div><p><strong>" + ui.esc(slot.days.map((day) => days[day]).join(", ")) + "</strong></p><p class=\"muted\">" + slot.startTime + "-" + slot.endTime + " (Türkiye saati)</p></div>" +
        "<div class=\"actions\">" + ui.button("Sil", { kind: "ghost", "data-remove": String(index), "aria-label": slot.startTime + "-" + slot.endTime + " aralığını sil" }) + "</div></li>").join("");
      const state0 = memo.error ? "hata" : memo.saved ? "kaydedildi" : current.slots.length ? "liste" : "bos";
      main.setAttribute("data-state", "musaitlik:" + state0);
      const levelBoxes = App.data.levels.map((level) => "<label class=\"slot slot-wide\"><input type=\"checkbox\" name=\"level\" value=\"" + level.id + "\"" + (current.levels.indexOf(level.id) !== -1 ? " checked" : "") + "><span>" + ui.esc(level.name) + "</span></label>").join("");
      const kindBoxes = rules.TEACH_KINDS.map((kind) => "<label class=\"slot slot-wide\"><input type=\"checkbox\" name=\"kind\" value=\"" + kind + "\"" + (current.kinds.indexOf(kind) !== -1 ? " checked" : "") + "><span>" + KIND_NAMES[kind] + "</span></label>").join("");
      const dayBoxes = order.map((day) => "<label class=\"slot\"><input type=\"checkbox\" name=\"day\" value=\"" + day + "\"><span>" + App.courseUi.SHORT[day] + "</span><span class=\"sr-only\">" + days[day] + "</span></label>").join("");
      main.innerHTML = ui.pageHead("Müsaitlik", teacher.name + ": velilerin ders isteyebileceği haftalık saatler.") +
        (memo.saved ? ui.notice("Kaydedildi. Veliler bu saatlerden ders isteyebilir.", "ok") : "") +
        "<section class=\"block\"><h2>Haftalık aralıklar</h2>" +
        (rows ? "<ul class=\"bookings\" data-test=\"araliklar\">" + rows + "</ul>" : ui.empty("Henüz aralık yok", "Aşağıdan gün ve saat ekleyin. Aralık yoksa veliler sizden ders isteyemez.")) + "</section>" +
        "<form id=\"availability-form\" class=\"card\" novalidate>" +
        "<fieldset class=\"slot-day\"><legend>Verdiğim ders türleri</legend><div class=\"slots\">" + kindBoxes + "</div></fieldset>" +
        "<fieldset class=\"slot-day\"><legend>Seviyeler</legend><div class=\"slots\">" + levelBoxes + "</div></fieldset>" +
        "<h2>Aralık ekle</h2>" +
        "<fieldset class=\"slot-day\"><legend>Günler</legend><div class=\"slots\">" + dayBoxes + "</div></fieldset>" +
        "<div class=\"field-row\">" + ui.field("Başlangıç", "<input type=\"time\" name=\"startTime\" step=\"1800\">") + ui.field("Bitiş", "<input type=\"time\" name=\"endTime\" step=\"1800\">") + "</div>" +
        "<p class=\"form-error\" id=\"availability-error\" role=\"alert\">" + (memo.error ? ui.esc(reasons[memo.error] || "Kaydedilemedi.") : "") + "</p>" +
        ui.button("Kaydet", { type: "submit", id: "availability-save" }) + "</form>" +
        ui.infoLine("Kendi dersinizi ve grubunuzu açmaya devam edebilirsiniz.", " <a href=\"#hoca-ders-ac\">Ders aç</a>");
      memo.error = null;
      memo.saved = false;

      function save(slots, kinds, levels) {
        const result = rules.setAvailability(App.store.state(), teacher.id, { slots, kinds, levels });
        if (!result.ok) {
          memo.error = result.reason;
          App.router.render();
          return;
        }
        App.store.save(result.state);
        memo.saved = true;
        App.router.render();
      }

      main.querySelectorAll("[data-remove]").forEach((button) => {
        button.addEventListener("click", () => {
          const index = Number(button.getAttribute("data-remove"));
          save(current.slots.filter((slot, position) => position !== index), current.kinds.length ? current.kinds : ["birebir"], current.levels);
        });
      });
      main.querySelector("#availability-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const form = event.target;
        const pickAll = (name) => Array.from(form.querySelectorAll("input[name=" + name + "]:checked")).map((input) => input.value);
        const chosenDays = pickAll("day").map(Number);
        const start = form.querySelector("input[name=startTime]").value;
        const end = form.querySelector("input[name=endTime]").value;
        const adding = chosenDays.length || start || end;
        const slots = adding ? current.slots.concat([{ days: chosenDays, startTime: start, endTime: end }]) : current.slots;
        save(slots, pickAll("kind"), pickAll("level"));
      });
    },
  });
})();
