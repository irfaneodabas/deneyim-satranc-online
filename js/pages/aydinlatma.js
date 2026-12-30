globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "aydinlatma",
  role: "genel",
  title: "Aydınlatma metni",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const club = App.data.club;
    main.innerHTML = ui.pageHead("Aydınlatma metni", "Kişisel verileriniz hakkında kısa bilgi.") +
      "<p>" + ui.draftTag() + "</p>" +
      ui.card(
        "<h2>Veri sorumlusu</h2><p>" + ui.esc(club.name) + ", " + ui.esc(club.contact.address) + ".</p>" +
        "<h2>Hangi verileri alıyoruz?</h2><ul class=\"rules-list\">" +
        "<li>Ön başvuru: adınız soyadınız, cep telefonunuz, çocuğunuzun doğum yılı, satranç seviyesi ve grup ya da bire bir tercihiniz.</li>" +
        "<li>Çocuğunuzun adını istemiyoruz. Kart ya da ödeme bilgisi almıyoruz.</li></ul>" +
        "<h2>Ne için kullanıyoruz?</h2><ul class=\"rules-list\">" +
        "<li>Sizi aramak, uygun grubu belirlemek ve antrenman gününü sizinle konuşmak için.</li>" +
        "<li>Reklam ya da tanıtım mesajı göndermek için kullanmıyoruz.</li></ul>" +
        "<h2>Kimler görür?</h2><p>Yalnız başvurunuzla ilgilenen kulüp ekibi ve antrenör. Başka kimseyle paylaşmıyoruz.</p>" +
        "<h2>Nerede saklıyoruz?</h2><p>Başvurunuz, yalnız kulüp ekibinin açabildiği bir Google tablosunda durur. Tablo Google'ın sunucularındadır.</p>" +
        "<h2>Ne kadar saklıyoruz?</h2><p>Kayıt olmazsanız başvurunuzu 6 ay içinde sileriz. İsterseniz daha önce sileriz.</p>" +
        "<h2>Haklarınız</h2><p>Verinize erişmeyi, düzeltilmesini ya da silinmesini isteyebilirsiniz. Kulübe e-postayla yazın: " + ui.esc(club.contact.email) + ".</p>",
      ) +
      (App.data.applyEndpoint ? "" : ui.notice("Taslak: başvurular henüz kaydedilmiyor, yalnız bu tarayıcıda duruyor.", "info"));
  },
});
