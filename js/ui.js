globalThis.App = globalThis.App || {};

globalThis.App.ui = (function () {
  const ZONE = "Europe/Istanbul";

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function money(kurus) {
    return new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(kurus / 100) + " TL";
  }

  function dayLabel(dayKey) {
    const date = new Date(dayKey + "T12:00:00Z");
    return new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(date);
  }

  function dateTime(iso) {
    return new Intl.DateTimeFormat("tr-TR", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: ZONE }).format(new Date(iso));
  }

  function date(iso) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: ZONE }).format(new Date(iso));
  }

  function time(iso) {
    return new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: ZONE }).format(new Date(iso));
  }

  function button(label, attrs) {
    const options = attrs || {};
    const kind = options.kind || "primary";
    const extra = Object.keys(options)
      .filter((key) => key !== "kind" && key !== "href")
      .map((key) => " " + key + "=\"" + esc(options[key]) + "\"")
      .join("");
    if (options.href) return "<a class=\"btn btn-" + kind + "\" href=\"" + esc(options.href) + "\"" + extra + ">" + esc(label) + "</a>";
    return "<button type=\"" + (options.type || "button") + "\" class=\"btn btn-" + kind + "\"" + extra + ">" + esc(label) + "</button>";
  }

  function card(inner, extraClass) {
    return "<section class=\"card " + (extraClass || "") + "\">" + inner + "</section>";
  }

  function empty(title, text, action) {
    return "<div class=\"empty\"><p class=\"empty-title\">" + esc(title) + "</p><p>" + esc(text) + "</p>" + (action || "") + "</div>";
  }

  function creditBadge(balance) {
    return "<span class=\"badge badge-credit\" data-test=\"kredi\">" + esc(balance) + " kredi</span>";
  }

  function pageHead(title, lead) {
    return "<header class=\"page-head\"><h1>" + esc(title) + "</h1>" + (lead ? "<p class=\"lead\">" + esc(lead) + "</p>" : "") + "</header>";
  }

  function field(label, input, error) {
    return "<label class=\"field\"><span>" + esc(label) + "</span>" + input + (error ? "<small class=\"field-error\">" + esc(error) + "</small>" : "") + "</label>";
  }

  function notice(text, kind) {
    return "<p class=\"notice notice-" + (kind || "info") + "\" role=\"status\">" + esc(text) + "</p>";
  }

  const flash = { fresh: false };

  function toast(text, kind) {
    const host = document.getElementById("flash");
    if (!host) return;
    const item = document.createElement("p");
    item.className = "flash-msg flash-" + (kind || "ok");
    item.textContent = text;
    host.replaceChildren(item);
    flash.fresh = true;
  }

  function settleFlash() {
    const host = document.getElementById("flash");
    if (!host) return;
    if (flash.fresh) flash.fresh = false;
    else host.replaceChildren();
  }

  function dialog(options) {
    const host = document.getElementById("dialog");
    host.innerHTML =
      "<div class=\"dialog-backdrop\"><div class=\"dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"dialog-title\">" +
      "<h2 id=\"dialog-title\">" + esc(options.title) + "</h2><p>" + esc(options.text) + "</p>" +
      "<div class=\"actions\">" +
      button(options.cancelLabel || "Vazgeç", { kind: "ghost", "data-dialog": "no" }) +
      button(options.confirmLabel || "Onayla", { kind: options.danger ? "danger" : "primary", "data-dialog": "yes" }) +
      "</div></div></div>";
    host.hidden = false;
    host.querySelector("[data-dialog=yes]").focus();
    host.onclick = (event) => {
      const choice = event.target.closest("[data-dialog]");
      if (!choice) return;
      host.hidden = true;
      host.innerHTML = "";
      if (choice.getAttribute("data-dialog") === "yes") options.onConfirm();
    };
  }

  function shortDate(iso) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: ZONE }).format(new Date(iso));
  }

  function hint(text) {
    return "<details class=\"hint\"><summary><span aria-hidden=\"true\">?</span><span class=\"sr-only\">Bilgi</span></summary><p>" + esc(text) + "</p></details>";
  }

  function infoLine(text, extra) {
    return "<p class=\"info-line\">" + esc(text) + (extra || "") + "</p>";
  }

  const stepNames = { ders: "Ders", giris: "Giriş", paket: "Paket ve ödeme", onay: "Onay", grup: "Grup", odeme: "Ödeme", kayit: "Kayıt", saat: "Saat", konu: "Konu", tur: "Tür", hoca: "Hoca onayı" };
  const stepLinks = { giris: "#giris" };

  function steps(list, current, links) {
    if (!list || list.length < 2) return "";
    const index = list.indexOf(current);
    const targets = links || stepLinks;
    const items = list
      .map((step, position) => {
        const state = position < index ? "done" : position === index ? "now" : "next";
        const label = esc(stepNames[step] || step);
        const inner = state === "done" && targets[step] ? "<a href=\"" + esc(targets[step]) + "\">" + label + "</a>" : "<span>" + label + "</span>";
        return "<li class=\"step step-" + state + "\"" + (state === "now" ? " aria-current=\"step\"" : "") + ">" + inner + "</li>";
      })
      .join("");
    return "<nav class=\"stepper\" aria-label=\"Adımlar\"><p class=\"stepper-count\" data-test=\"adim\">Adım " + (index + 1) + "/" + list.length + "</p><ol>" + items + "</ol></nav>";
  }

  function copyLink(url) {
    return "<div class=\"link-box\"><a class=\"link-text\" href=\"" + esc(url) + "\" target=\"_blank\" rel=\"noopener\">" + esc(url) + "</a>" +
      "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-copy=\"" + esc(url) + "\">Linki kopyala</button>" +
      "<span class=\"copy-msg\" role=\"status\"></span></div>";
  }

  function countdown(ms) {
    if (ms <= 0) return "Ders sürüyor";
    const minutes = Math.ceil(ms / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const rest = minutes % 60;
    if (days > 0) return "Başlamasına " + days + " gün " + hours + " sa";
    if (hours > 0) return "Başlamasına " + hours + " sa " + rest + " dk";
    return "Başlamasına " + rest + " dk";
  }

  function joinButton(lesson, meetUrl) {
    const rules = globalThis.App.rules;
    return "<div class=\"join\" data-join-opens=\"" + esc(rules.joinOpensAt(lesson)) + "\" data-join-ends=\"" + esc(new Date(rules.lessonEnd(lesson)).toISOString()) + "\" data-meet=\"" + esc(meetUrl) + "\">" +
      "<a class=\"btn btn-primary btn-join\" data-test=\"katil\" target=\"_blank\" rel=\"noopener\">Derse katıl</a>" +
      "<p class=\"join-note muted small\">Ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır</p></div>";
  }

  function refreshLive() {
    const now = Date.now();
    let ended = false;
    document.querySelectorAll("[data-join-opens]").forEach((box) => {
      const opens = Date.parse(box.getAttribute("data-join-opens"));
      const ends = Date.parse(box.getAttribute("data-join-ends"));
      const link = box.querySelector(".btn-join");
      const note = box.querySelector(".join-note");
      if (now >= ends) {
        ended = true;
        return;
      }
      const open = now >= opens;
      if (open) {
        link.setAttribute("href", box.getAttribute("data-meet"));
        link.removeAttribute("aria-disabled");
        link.classList.remove("is-off");
        note.hidden = true;
      } else {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
        link.classList.add("is-off");
        note.hidden = false;
      }
    });
    document.querySelectorAll("[data-countdown]").forEach((item) => {
      item.textContent = countdown(Date.parse(item.getAttribute("data-countdown")) - now);
    });
    if (ended) globalThis.App.router.render();
  }

  function copyText(button) {
    const url = button.getAttribute("data-copy");
    const message = button.parentElement.querySelector(".copy-msg");
    const done = (text) => {
      if (message) message.textContent = text;
    };
    const failed = () => done("Kopyalanamadı. Linki seçip kopyalayın.");
    try {
      const clipboard = globalThis.navigator && globalThis.navigator.clipboard;
      if (!clipboard || !clipboard.writeText) {
        failed();
        return;
      }
      clipboard.writeText(url).then(() => done("Kopyalandı."), failed);
    } catch (error) {
      failed();
    }
  }

  function startLive() {
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-copy]");
      if (button) copyText(button);
      const off = event.target.closest(".btn-join.is-off");
      if (off) event.preventDefault();
    });
    setInterval(refreshLive, 1000);
  }

  function seatsLabel(lesson) {
    return lesson.capacity === 1 ? "Bire bir" : "Grup";
  }

  function levelLabel(levelId) {
    const found = globalThis.App.data.levels.find((item) => item.id === levelId);
    return found ? found.name : levelId;
  }

  function reveal(root) {
    const html = document.documentElement;
    const calm = globalThis.App.router.calmMotion();
    const items = root.querySelectorAll(".reveal");
    if (calm || typeof globalThis.IntersectionObserver !== "function") {
      html.classList.remove("reveal-on");
      return;
    }
    html.classList.add("reveal-on");
    const observer = new globalThis.IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach((item) => observer.observe(item));
  }

  function video(options) {
    const calm = globalThis.App.router.calmMotion();
    return "<figure class=\"clip clip-" + options.ratio + (options.className ? " " + options.className : "") + "\" data-test=\"" + esc(options.test || "video-" + options.name) + "\">" +
      "<video src=\"media/" + esc(options.name) + ".mp4\" poster=\"media/" + esc(options.name) + ".jpg\" muted loop playsinline preload=\"metadata\"" + (calm ? "" : " autoplay") +
      " aria-label=\"" + esc(options.label) + "\"></video>" +
      (calm ? "<button type=\"button\" class=\"btn btn-ghost clip-play\" data-video-play data-test=\"video-oynat\">Videoyu oynat</button>" : "") +
      (options.caption ? "<figcaption>" + esc(options.caption) + "</figcaption>" : "") + "</figure>";
  }

  function bindVideos(root) {
    root.querySelectorAll("[data-video-play]").forEach((play) => {
      play.addEventListener("click", () => {
        const film = play.closest("figure").querySelector("video");
        film.controls = true;
        film.play().catch(() => null);
        play.remove();
      });
    });
  }

  function draftTag(text) {
    return "<span class=\"tag tag-warn\" data-test=\"taslak\">" + esc(text || "Taslak, avukat onayı bekliyor") + "</span>";
  }

  function formValues(form) {
    const values = {};
    new FormData(form).forEach((value, key) => {
      values[key] = value;
    });
    return values;
  }

  function capital(value) {
    const textValue = String(value || "");
    return textValue.charAt(0).toLocaleUpperCase("tr-TR") + textValue.slice(1);
  }

  return {
    capital,
    esc,
    money,
    dayLabel,
    dateTime,
    date,
    time,
    button,
    card,
    empty,
    creditBadge,
    pageHead,
    field,
    notice,
    toast,
    dialog,
    shortDate,
    hint,
    infoLine,
    steps,
    copyLink,
    countdown,
    joinButton,
    refreshLive,
    startLive,
    settleFlash,
    seatsLabel,
    levelLabel,
    formValues,
    reveal,
    draftTag,
    video,
    bindVideos,
  };
})();
