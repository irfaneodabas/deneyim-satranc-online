globalThis.App = globalThis.App || {};

globalThis.App.data = (function () {
  const SCHEMA = 8;

  const club = {
    name: "Deneyim Satranç Spor Kulübü",
    since: 2006,
    city: "Bursa",
    trust: [
      "2006'dan beri Bursa'da",
      "Gençlik ve Spor Bakanlığı tesis ruhsatı",
      "Satranç Federasyonu faaliyet belgesi",
      "Milli Takım antrenörü ve 4 usta unvanlı antrenör",
    ],
    aim: "Zeki, çevik ve ahlaklı sporcular yetiştirmek",
    counters: [
      { value: "20 yıl", label: "deneyim" },
      { value: "16", label: "antrenör" },
      { value: "34", label: "milli sporcu" },
      { value: "1071+", label: "aktif sporcu" },
    ],
    trustLine: ["2006'dan beri Bursa'da", "Bakanlık ruhsatlı tesis", "Kadroda Milli Takım antrenörü"],
    contact: {
      address: "29 Ekim Mahallesi Ümit Kaftancıoğlu Cad. No:1/C, Özlüce, Bursa",
      phone: "0224 240 0 240",
      phoneHref: "tel:+902242400240",
      whatsapp: "0537 475 37 57",
      whatsappHref: "https://wa.me/905374753757",
      email: "deneyimsatranc@gmail.com",
      instagram: "instagram.com/deneyimsatranc",
      instagramHref: "https://instagram.com/deneyimsatranc",
      youtube: "youtube.com/@deneyimsatranc",
      youtubeHref: "https://youtube.com/@deneyimsatranc",
    },
    faq: [
      { q: "Kaç yaşında başlanmalı?", a: "Kulüp, anasınıfı hazırlık yaşından itibaren başlamayı öneriyor." },
      { q: "Çocuğumun seviyesi nasıl anlaşılır?", a: "Kulüp görüşmede seviyeye bakar ve gruba göre plan yapar." },
    ],
  };

  const levels = [
    { id: "baslangic", name: "Başlangıç", canDo: "Taşların hareketini bilir, tek hamlelik tehdidi görür." },
    { id: "orta", name: "Orta", canDo: "Çatal ve açmazı tanır, açılışta merkezi tutar." },
    { id: "ileri", name: "İleri", canDo: "İki hamle ileriyi hesaplar, temel oyunsonlarını bilir." },
  ];

  const courses = [
    { id: "kur-1", name: "İlk adımlar", level: "baslangic" },
    { id: "kur-2", name: "İlk taktikler", level: "orta" },
    { id: "kur-3", name: "Oyun planı", level: "ileri" },
  ];

  function plans() {
    return [
      { id: "kredi-6", name: "6 kredi", priceKurus: 500000, credits: 6, active: true, sortOrder: 1 },
      { id: "kredi-10", name: "10 kredi", priceKurus: 700000, credits: 10, active: true, sortOrder: 2, recommended: true },
      { id: "kredi-20", name: "20 kredi", priceKurus: 900000, credits: 20, active: true, sortOrder: 3 },
    ];
  }

  function teachers() {
    return [
      { id: "h1", name: "Ceferli Babek", title: "CM, antrenör", years: 8, photo: "img/kadro/1786282797347_zhs5tw.jpeg", meetUrl: "https://meet.google.com/ornek-babek" },
      { id: "h2", name: "Mustafa Yelken", title: "CM, antrenör", years: 9, photo: "img/kadro/1786281963693_5y61ea.jpeg", meetUrl: "https://meet.google.com/ornek-yelken" },
      { id: "h3", name: "Yakup Eryiğit", title: "Antrenör", years: 6, photo: "img/kadro/1784884038080_rik858.jpg", meetUrl: "" },
      { id: "h4", name: "İsa Orhan Gülerer", title: "Alt yapı sorumlusu", years: 9, photo: "img/kadro/1786462621992_zchqx3.jpeg", meetUrl: "https://meet.google.com/ornek-gulerer" },
      { id: "h5", name: "Çağdaş Karadağ", title: "Antrenör", years: 10, photo: "img/kadro/1786557635482_tzilao.jpeg", meetUrl: "https://meet.google.com/ornek-karadag" },
    ];
  }

  function courseProducts() {
    return [
      {
        id: "kurs-baslangic", name: "Başlangıç", weeks: 8, perWeek: 1, minutes: 60, groupSize: 6, priceKurus: 480000, level: "baslangic", areas: ["taktik", "acilis"], ages: "6-9 yaş",
        summary: "Taşların hareketinden ilk mat kalıplarına, 8 haftalık sabit grup.",
        outcomes: ["Bütün taşların hareketini ve değerini bilir.", "Rok, piyon terfisi ve geçerken almayı uygular.", "Şah ve vezirle tek başına mat eder.", "Notasyonla kendi oyununu yazar."],
        weeksPlan: ["Tahta, taşlar, kale ve fil", "Vezir, şah, at", "Piyon, terfi, geçerken alma", "Rok ve şah", "Taşların değeri, değişim", "Tek hamlede mat", "Vezir ve şahla mat", "Notasyon ve ilk turnuva oyunu"],
      },
      {
        id: "kurs-orta", name: "Orta", weeks: 8, perWeek: 1, minutes: 60, groupSize: 6, priceKurus: 520000, level: "orta", areas: ["taktik", "acilis", "hesaplama"], ages: "8-12 yaş",
        summary: "Taktik motifleri ve açılış ilkeleri, 8 haftalık sabit grup.",
        outcomes: ["Çatal, şiş ve açmaz motiflerini oyunda görür.", "Açılışta merkez, gelişim ve şah güvenliğini uygular.", "İki hamlelik kombinasyon hesaplar.", "Temel piyon oyunsonlarını kazanır."],
        weeksPlan: ["Açılış ilkeleri", "Çatal", "Şiş ve açmaz", "Açık saldırı", "İki hamlelik kombinasyon", "Şah saldırısı", "Piyon oyunsonu", "Turnuva oyunu ve analiz"],
      },
      {
        id: "kurs-turnuva", name: "Turnuva hazırlık", weeks: 12, perWeek: 2, minutes: 90, groupSize: 4, priceKurus: 1200000, level: "ileri", areas: ["acilis", "hesaplama", "oyunsonu"], ages: "9-15 yaş",
        summary: "Lisanslı turnuvaya hazırlık: repertuvar, hesap ve saat yönetimi, 12 hafta.",
        outcomes: ["Beyaz ve siyahla kendi açılış repertuvarını kurar.", "Orta oyunda plan seçer ve hesap yapar.", "Kale oyunsonlarının temel durumlarını bilir.", "Saat yönetimiyle uzun oyun oynar.", "Kendi oyunlarını analiz eder."],
        weeksPlan: ["Repertuvar: beyaz", "Repertuvar: siyah", "Hesap ve aday hamle", "Orta oyun planı", "Kale oyunsonu 1", "Kale oyunsonu 2", "Saldırı ve savunma", "Pozisyon değerlendirme", "Saat yönetimi", "Uzun oyun ve analiz", "Turnuva provası", "Turnuva sonrası analiz"],
      },
      {
        id: "kurs-birebir", name: "Bire bir koçluk", weeks: 4, perWeek: 1, minutes: 60, groupSize: 1, priceKurus: 900000, level: "hepsi", areas: ["taktik", "acilis", "oyunsonu", "hesaplama"], ages: "6-17 yaş",
        summary: "Hoca çocuğun seviyesine göre plan yapar, 4 bire bir ders.",
        outcomes: ["İlk derste seviye ve hedef belirlenir.", "Çocuğun oyunlarından eksik konular çıkarılır.", "Her dersten sonra veliye kısa not gider."],
        weeksPlan: ["Seviye ve hedef", "Eksik konu 1", "Eksik konu 2", "Oyun analizi ve sonraki plan"],
      },
    ];
  }

  function nextWeekday(now, weekday, weeksLater) {
    const local = new Date(now.getTime() + 3 * 3600 * 1000);
    const ahead = (weekday - local.getUTCDay() + 7) % 7 || 7;
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + ahead + 7 * (weeksLater || 0))).toISOString().slice(0, 10);
  }

  function courseGroups(now) {
    return [
      { id: "g-bas-sali", productId: "kurs-baslangic", teacherId: "h4", day: 2, time: "17:00", startsOn: nextWeekday(now, 2, 0), capacity: 6, enrolled: 4 },
      { id: "g-bas-cmt", productId: "kurs-baslangic", teacherId: "h1", day: 6, time: "11:00", startsOn: nextWeekday(now, 6, 0), capacity: 6, enrolled: 6 },
      { id: "g-orta-crs", productId: "kurs-orta", teacherId: "h2", day: 3, time: "18:00", startsOn: nextWeekday(now, 3, 1), capacity: 6, enrolled: 2 },
      { id: "g-orta-paz", productId: "kurs-orta", teacherId: "h5", day: 0, time: "14:00", startsOn: nextWeekday(now, 0, 1), capacity: 6, enrolled: 5 },
      { id: "g-tur-sali", productId: "kurs-turnuva", teacherId: "h5", day: 2, time: "19:00", startsOn: nextWeekday(now, 2, 2), capacity: 4, enrolled: 1 },
      { id: "g-bir-per", productId: "kurs-birebir", teacherId: "h1", day: 4, time: "18:00", startsOn: nextWeekday(now, 4, 0), capacity: 1, enrolled: 0 },
      { id: "g-bir-cum", productId: "kurs-birebir", teacherId: "h2", day: 5, time: "17:00", startsOn: nextWeekday(now, 5, 0), capacity: 1, enrolled: 1 },
    ];
  }

  function slot(now, dayOffset, hour, minute) {
    const local = new Date(now.getTime() + 3 * 3600 * 1000);
    const utc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset, hour - 3, minute || 0);
    return new Date(utc).toISOString();
  }

  function shift(now, minutes) {
    return new Date(now.getTime() + minutes * 60 * 1000);
  }

  function must(result) {
    if (!result.ok) throw new Error("seed: " + (result.reason || (result.errors || []).join(",")));
    return result;
  }

  function seed(now) {
    const r = globalThis.App.rules;
    let state = {
      schema: SCHEMA,
      nextId: 100,
      plans: plans(),
      teachers: teachers(),
      lessons: [],
      parents: [
        { id: "v1", email: "ayse@ornek.com", name: "Ayşe Demir", phone: "+905321112233", createdAt: shift(now, -30 * 24 * 60).toISOString() },
        { id: "v2", email: "mehmet@ornek.com", name: "Mehmet Kaya", phone: "+905334445566", createdAt: shift(now, -30 * 24 * 60).toISOString() },
        { id: "v3", email: "selin@ornek.com", name: "Selin Arslan", phone: "+905347778899", createdAt: shift(now, -4 * 24 * 60).toISOString(), levelProfile: { level: "orta", correct: 8, total: 10, weakAreas: ["oyunsonu", "hesaplama"], focusAreas: ["hesaplama"], path: "test" } },
      ],
      children: [
        { id: "c1", parentId: "v1", name: "Deniz", age: 10, createdAt: shift(now, -30 * 24 * 60).toISOString() },
        { id: "c2", parentId: "v2", name: "Ece", age: 9, createdAt: shift(now, -30 * 24 * 60).toISOString() },
        { id: "c3", parentId: "v3", name: "Kerem", age: 9, createdAt: shift(now, -4 * 24 * 60).toISOString() },
      ],
      bookings: [],
      periods: [],
      creditEntries: [],
      notifications: [],
      leads: [],
      piyonList: [],
      interests: [],
      events: [],
      availability: [],
      requests: [],
      orders: [],
      courseProducts: courseProducts(),
      courseGroups: courseGroups(now),
      enrollments: [],
    };

    const past = shift(now, -21 * 24 * 60);
    [["v1", "kredi-10"], ["v2", "kredi-6"]].forEach((pair) => {
      const bought = shift(now, -26 * 24 * 60);
      const order = must(r.createOrder(state, { parentId: pair[0], kind: "paket", refId: pair[1], consent: true }, bought));
      state = must(r.notifyPayment(order.state, order.order.id, "basarili", bought)).state;
    });
    state = must(r.setAvailability(state, "h1", { slots: [{ days: [1, 3], startTime: "16:00", endTime: "20:00" }, { days: [6], startTime: "10:00", endTime: "13:00" }], kinds: ["birebir", "grup", "kurs"], levels: ["baslangic", "orta"] })).state;

    const lessonPlan = [
      { teacherId: "h1", course: 0, capacity: 6, at: [-2, 17, 0], booked: [["v1", "c1", true]] },
      { teacherId: "h2", course: 1, capacity: 4, at: [0, 0, 0], startedMinutesAgo: 10, booked: [["v1", "c1", null], ["v2", "c2", null]] },
      { teacherId: "h1", course: 0, capacity: 6, at: [1, 17, 0], booked: [["v2", "c2", null]] },
      { teacherId: "h5", course: 1, capacity: 1, at: [1, 19, 0], booked: [] },
      { teacherId: "h2", course: 1, capacity: 6, at: [2, 18, 0], booked: [["v1", "c1", null]] },
      { teacherId: "h2", course: 1, capacity: 6, at: [4, 18, 0], booked: [] },
      { teacherId: "h4", course: 0, capacity: 4, at: [3, 11, 0], booked: [["v1", "c1", null]], parentCancels: true },
      { teacherId: "h5", course: 2, capacity: 6, at: [3, 19, 30], booked: [["v1", "c1", null]], teacherCancels: true },
      { teacherId: "h1", course: 2, capacity: 1, at: [4, 16, 0], booked: [] },
      { teacherId: "h4", course: 0, capacity: 6, at: [5, 10, 0], booked: [] },
      { teacherId: "h2", course: 2, capacity: 6, at: [6, 18, 0], booked: [] },
      { teacherId: "h5", course: 1, capacity: 4, at: [7, 17, 0], booked: [] },
      { teacherId: "h4", course: 0, capacity: 1, at: [8, 11, 0], booked: [] },
    ];

    lessonPlan.forEach((row) => {
      const course = courses[row.course];
      const startsAt = row.startedMinutesAgo ? shift(now, -row.startedMinutesAgo).toISOString() : slot(now, row.at[0], row.at[1], row.at[2]);
      const opened = must(r.openLesson(state, {
        teacherId: row.teacherId,
        title: course.name,
        level: course.level,
        capacity: row.capacity,
        startsAt,
        durationMinutes: 60,
      }, past));
      state = opened.state;
      row.booked.forEach((entry) => {
        state = must(r.book(state, { parentId: entry[0], childId: entry[1], lessonId: opened.lesson.id }, shift(now, -19 * 24 * 60))).state;
        if (entry[2] !== null) {
          const booking = state.bookings[state.bookings.length - 1];
          state = must(r.markAttendance(state, booking.id, entry[2], now)).state;
        }
        if (row.parentCancels) {
          const booking = state.bookings[state.bookings.length - 1];
          state = must(r.cancelByParent(state, booking.id, shift(now, -2 * 24 * 60))).state;
        }
      });
      if (row.teacherCancels) state = must(r.cancelByTeacher(state, opened.lesson.id, shift(now, -24 * 60))).state;
    });
    state.leads.push({
      id: "b-tanisma", name: "Selin Arslan", phone: "+905347778899", childAge: null, ageBand: "7-9",
      introAt: shift(now, -2 * 24 * 60).toISOString(), teacherId: "h1", note: "", status: "kayit", parentId: "v3",
      level: { level: "orta", correct: 4, total: 6, weakAreas: ["hesaplama"] },
      teacherNote: "Kerem taktikte hızlı. Haftada bir Orta grup dersiyle başlasın.",
      createdAt: shift(now, -3 * 24 * 60).toISOString(),
    });
    state = must(r.createOffer(state, { leadId: "b-tanisma", kind: "paket", refId: "kredi-10" }, shift(now, -2 * 24 * 60))).state;
    return state;
  }

  const piyon = {
    status: "TestFlight'ta deneniyor. App Store başvurusu planlandı. Henüz App Store'da yok.",
    audience: "Çocuklar için tasarlandı.",
    platforms: "iPhone ve iPad (iOS)",
    instagram: "@deneyimsatranc",
    instagramHref: "https://instagram.com/deneyimsatranc",
    characters: [
      { id: "piyon", name: "Piyon", role: "Kahraman, hikâyeyi anlatır", move: "İleri bir kare gider, ilk hamlesinde iki kare gidebilir.", image: "img/piyon/karakter/piyon.png" },
      { id: "kale", name: "Kale", role: "Truva dünyasının karakteri", move: "Düz çizgide ileri, geri ve yana gider.", image: "img/piyon/karakter/kale.png" },
      { id: "fil", name: "Fil", role: "Nemrut Dağı dünyasının karakteri", move: "Çapraz gider.", image: "img/piyon/karakter/fil.png" },
      { id: "vezir", name: "Vezir", role: "İstanbul dünyasının karakteri", move: "Düz ve çapraz, her yöne gider.", image: "img/piyon/karakter/vezir.png" },
      { id: "sah", name: "Şah", role: "Satranç taşı karakteri", move: "Her yöne bir kare gider.", image: "img/piyon/karakter/sah.png" },
      { id: "tay", name: "Tay", role: "At taşı karakteri", move: "L biçiminde atlar.", image: "img/piyon/karakter/tay.png" },
    ],
    steps: [
      { title: "Taşı seç", text: "Her karakter kendi taşının gerçek satranç hamlesiyle gider. Çocuk hamleyi oynayarak öğrenir.", image: "img/piyon/t07-balloons-start.jpg", alt: "Kale ile balon görevi" },
      { title: "Görevi bitir", text: "5x5 ya da 6x6 küçük tahtada hedefe ulaş, balonları patlat. Duvarlar ve su yolu keser.", image: "img/piyon/t10-t11-truva-4-walls-and-band.jpg", alt: "Duvarlı görev" },
      { title: "Haritada ilerle", text: "Truva, Nemrut Dağı ve İstanbul dünyaları açık. Diğer dünyalar yakında.", image: "img/piyon/t12-t13-truva-map.jpg", alt: "Truva haritası" },
    ],
    features: [
      "Takılınca ipucu var. Deneme hiç bitmez: hamle sınırı ceza değil, ipucu teklifi.",
      "Yıldız toplama ve yeni bölümlerde \"Yeni\" etiketi.",
      "Ses ve titreşim geri bildirimi, hareketi azaltma ayarı.",
    ],
  };

  const areas = [
    { id: "taktik", name: "Taktik" },
    { id: "acilis", name: "Açılış" },
    { id: "oyunsonu", name: "Oyunsonu" },
    { id: "hesaplama", name: "Hesaplama" },
  ];

  const quiz = [
    { id: "yas", step: "veli", text: "Çocuğunuz kaç yaşında?", options: [["5-6", "5-6 yaş"], ["7-9", "7-9 yaş"], ["10-12", "10-12 yaş"], ["13+", "13 yaş ve üstü"]] },
    { id: "oyun", step: "veli", text: "Çocuğunuz satranç oynuyor mu?", options: [["hic", "Hiç oynamadı"], ["biraz", "Kuralları biliyor, ara sıra oynuyor"], ["kulup", "Düzenli oynuyor (kulüp ya da online)"]] },
    { id: "b1", step: "baslangic", area: "taktik", text: "Şaha saldırı var ve şah hiçbir yolla kurtulamıyor. Buna ne denir?", options: [["a", "Pat"], ["b", "Mat"], ["c", "Rok"], ["d", "Terfi"]], answer: "b" },
    { id: "b2", step: "baslangic", area: "acilis", text: "Bir piyon ilk hamlesinde en çok kaç kare ilerleyebilir?", options: [["a", "Bir"], ["b", "İki"], ["c", "Üç"], ["d", "İstediği kadar"]], answer: "b" },
    { id: "b3", step: "baslangic", area: "oyunsonu", text: "Piyon son sıraya ulaşınca ne olur?", options: [["a", "Oyundan çıkar"], ["b", "Geri döner"], ["c", "Vezir, kale, fil ya da ata dönüşür"], ["d", "Şah olur"]], answer: "c" },
    { id: "b4", step: "baslangic", area: "hesaplama", text: "Yaygın sayımla vezir kaç piyon değerindedir?", options: [["a", "3"], ["b", "9"], ["c", "5"], ["d", "1"]], answer: "b" },
    { id: "o1", step: "orta", area: "taktik", text: "Bir taş aynı anda rakibin iki taşına saldırıyor. Bu motifin adı ne?", options: [["a", "Çatal"], ["b", "Rok"], ["c", "Terfi"], ["d", "Pat"]], answer: "a" },
    { id: "o2", step: "orta", area: "acilis", text: "Açılışta ilk hedeflerden hangisi doğrudur?", options: [["a", "Veziri erkenden oyuna sokmak"], ["b", "Merkezi piyon ve taşlarla tutmak"], ["c", "Kale piyonlarını sürmek"], ["d", "Şahı ortada bırakmak"]], answer: "b" },
    { id: "o3", step: "orta", area: "hesaplama", text: "Hamle yapmadan önce rakibin en iyi cevabını düşünmeye ne denir?", options: [["a", "Hesap yapmak"], ["b", "Rok yapmak"], ["c", "Pat etmek"], ["d", "Gelişim"]], answer: "a" },
    { id: "i1", step: "ileri", area: "taktik", text: "Arkasındaki daha değerli taşı koruduğu için kaçamayan taşın durumu nedir?", options: [["a", "Çatal"], ["b", "Terfi"], ["c", "Geçerken alma"], ["d", "Açmaz"]], answer: "d" },
    { id: "i2", step: "ileri", area: "oyunsonu", text: "Taşlar azalınca, oyunsonunda şah nasıl kullanılır?", options: [["a", "Köşede saklanır"], ["b", "Etkin bir taş gibi merkeze gelir"], ["c", "Hiç oynatılmaz"], ["d", "Yalnız rok için kullanılır"]], answer: "b" },
    { id: "i3", step: "ileri", area: "hesaplama", text: "Hesap yaparken önce hangi hamlelere bakılır?", options: [["a", "En uzaktaki piyon hamlelerine"], ["b", "Şah çeken, taş alan ve tehdit eden hamlelere"], ["c", "Geri çekilen hamlelere"], ["d", "Kale piyonu hamlelerine"]], answer: "b" },
  ];

  const shop = {
    videos: [
      { id: "video-taslar", name: "Taşlar ve ilk mat", lessons: 8, level: "Başlangıç", text: "Kayıtlı video dersler, evde istediğiniz saatte." },
      { id: "video-taktik", name: "Taktik motifleri", lessons: 10, level: "Orta", text: "Çatal, şiş ve açmaz, kısa videolar ve bulmacalar." },
      { id: "video-oyunsonu", name: "Temel oyunsonları", lessons: 6, level: "Orta", text: "Şah ve vezirle mattan piyon oyunsonuna." },
    ],
    program: { id: "ders-programi", name: "Ders programı", text: "Hoca çocuğunuzun oyunlarına bakar, 4 haftalık kişisel çalışma programı yazar.", detail: "Program kulüp derslerine ya da evde çalışmaya uyar." },
  };

  const piyonQuota = null;

  const firstGroup = {
    name: "Cumartesi 10:00 grubu",
    when: "Her Cumartesi 10:00",
    minAge: 5,
    maxAge: 7,
    levelName: "Yeni başlayan",
    day: "Cumartesi",
    start: "10:00",
    end: "10:40",
    minutes: 40,
    minSize: 2,
    maxSize: 4,
    monthlyKurus: 450000,
    lessonsPerMonth: 4,
    coach: "Deneyim Satranç antrenörü",
    firstMonth: ["Tahta ve taşlar", "Piyon ve kale", "Fil ve vezir", "At ve şah"],
    firstMonthGoal: "Ay sonunda bütün taşları kendi başına doğru oynatır.",
  };

  const groupLevels = [
    { id: "yeni", name: "Yeni başlayan", who: "Hiç oynamadı, taşları yeni tanıyacak", minAge: 5, maxAge: 7, minutes: 40 },
    { id: "taslar", name: "Taşları bilen", who: "Taşların nasıl gittiğini biliyor", minAge: 6, maxAge: 9, minutes: 50 },
    { id: "oyun", name: "Oyun oynayan", who: "Kuralları biliyor, oyunu bitirebiliyor", minAge: 7, maxAge: 10, minutes: 50 },
  ];

  const groups = [
    { id: "yeni-cmt", level: "yeni", day: "Cumartesi", start: "10:00" },
    { id: "yeni-paz", level: "yeni", day: "Pazar", start: "10:00" },
    { id: "taslar-cmt", level: "taslar", day: "Cumartesi", start: "11:00" },
    { id: "taslar-sal", level: "taslar", day: "Salı", start: "18:30" },
    { id: "oyun-paz", level: "oyun", day: "Pazar", start: "11:00" },
    { id: "oyun-per", level: "oyun", day: "Perşembe", start: "18:30" },
  ];

  const coaches = [
    { name: "Fatih Türk", title: "Antrenör", photo: "" },
    { name: "Ceferli Babek", title: "CM, antrenör", photo: "img/kadro/1786282797347_zhs5tw.jpeg" },
    { name: "Mustafa Yelken", title: "CM, antrenör", photo: "img/kadro/1786281963693_5y61ea.jpeg" },
    { name: "Yakup Eryiğit", title: "Antrenör", photo: "img/kadro/1784884038080_rik858.jpg" },
    { name: "İsa Orhan Gülerer", title: "Alt yapı sorumlusu", photo: "img/kadro/1786462621992_zchqx3.jpeg" },
    { name: "Çağdaş Karadağ", title: "Antrenör", photo: "img/kadro/1786557635482_tzilao.jpeg" },
  ];

  const applyEndpoint = "https://script.google.com/macros/s/AKfycbwV8h7ubShzl_awQbiR0TpSidMKrsqmvVVEsv30zbnv2fs7dHgNa0Q8X4dd9eYcOjgoYQ/exec";

  return { SCHEMA, club, levels, areas, quiz, courses, piyon, shop, piyonQuota, seed, firstGroup, groupLevels, groups, coaches, applyEndpoint };
})();
