globalThis.App = globalThis.App || {};

globalThis.App.priceShelf = function priceShelf() {
  const App = globalThis.App;
  const ui = App.ui;
  const rules = App.rules;
  const state = App.store.state();
  const parent = App.auth.currentParent();
  const view = parent ? rules.creditView(state, parent.id, App.store.now()) : null;

  const status = view && view.balance > 0
    ? ui.notice("Şu an " + view.balance + " krediniz var. En yakın bitiş: " + ui.date(view.expiresAt) + ". Yeni paket aldığınızda krediler eklenir.", view.endingSoon ? "warn" : "info")
    : "";

  const faq = [
    { q: "Kredi nedir?", a: "Kredi, ders ayırmak için kullandığınız birimdir. Grup dersi " + rules.GROUP_CREDITS + ", bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredidir." },
    { q: "Paketim biterse ne olur?", a: "Paket " + rules.PERIOD_DAYS + " gün geçerlidir. Süre bitince kalan kredi yanar. Bitişten " + rules.RENEW_WARNING_DAYS + " gün önce size hatırlatma e-postası gelir." },
    { q: "İki paket alırsam krediler birleşir mi?", a: "Evet. Yeni paketin kredisi hesabınıza eklenir. Ayırmada önce bitişi en yakın kredi kullanılır." },
    { q: "Hoca dersi iptal ederse?", a: "Derse kayıtlı herkesin kredisi geri gelir." },
  ].map((item) => "<details><summary>" + ui.esc(item.q) + "</summary><p>" + ui.esc(item.a) + "</p></details>").join("");

  return "<p class=\"lead\">Kredi alın, istediğiniz derse ayırın. Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.</p>" +
    status +
    App.shell.planCards(state.plans) +
    "<section class=\"block\"><h2>Neler dahil</h2><ul class=\"check-list\">" +
    "<li>Kulübün antrenörleriyle canlı ders, Google Meet üzerinden.</li>" +
    "<li>Kredi hem grup hem bire bir derste geçer. Grupta en çok " + rules.MAX_GROUP + " çocuk olur.</li>" +
    "<li>Ders onayı ve dersten " + rules.CANCEL_HOURS + " saat önce ders linkiyle hatırlatma e-postası.</li></ul></section>" +
    "<section class=\"block\"><h2>Kurallar</h2><ul class=\"rules-list\">" +
    "<li><strong>" + rules.PERIOD_DAYS + " gün kuralı.</strong> Kredi alındığı günden " + rules.PERIOD_DAYS + " gün geçerlidir. Bitişten sonraki en çok " + rules.BOOK_AFTER_PERIOD_DAYS + " gün içindeki derse önceden yer ayırabilirsiniz.</li>" +
    "<li><strong>İptal.</strong> Derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken iptal ederseniz kredi geri gelir. Sonra iptal ederseniz kredi yanar. Derse gelmezseniz kredi geri gelmez.</li>" +
    "<li><strong>Yenileme hatırlatması.</strong> Paket bitmeden " + rules.RENEW_WARNING_DAYS + " gün önce e-posta ile hatırlatırız. Paket kendiliğinden yenilenmez.</li></ul></section>" +
    "<section class=\"block\"><h2>İade ve cayma</h2><p class=\"tag tag-warn\">Taslak, avukat onayı bekliyor</p>" +
    "<ul class=\"rules-list\"><li>Mesafeli satış ve cayma hakkı metni henüz yazılmadı. Kulüp bu metni hukukçuya yazdıracak.</li>" +
    "<li>İlk alımda iade taslağı: 14 gün içinde ve hiç derse girilmediyse tam iade. Kısmen kullanılmış paketin iadesi bu sürümde yok.</li>" +
    "<li>Sorunuz varsa kulübe yazın: Yardım sayfasında iletişim bilgisi var.</li></ul></section>" +
    "<section class=\"block\"><h2>Sık sorulanlar</h2><div class=\"faq\">" + faq + "</div></section>";
};
