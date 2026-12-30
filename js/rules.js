globalThis.App = globalThis.App || {};

globalThis.App.rules = (function () {
  const CANCEL_HOURS = 24;
  const MIN_GROUP = 2;
  const MAX_GROUP = 6;
  const GROUP_CREDITS = 2;
  const ONE_TO_ONE_CREDITS = 4;
  const PERIOD_DAYS = 30;
  const BOOK_AFTER_PERIOD_DAYS = 7;
  const RENEW_WARNING_DAYS = 5;
  const DURATIONS = [30, 45, 60, 90];
  const MIN_AGE = 4;
  const MAX_AGE = 17;
  const MIN_NAME = 2;
  const JOIN_EARLY_MINUTES = 10;
  const REMINDER_HOURS = 24;

  const HOUR_MS = 3600 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  const ISTANBUL_OFFSET_MS = 3 * HOUR_MS;

  function copy(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function nextId(state, prefix) {
    state.nextId += 1;
    return prefix + state.nextId;
  }

  function capacityFits(capacity) {
    if (capacity === 1) return true;
    return Number.isInteger(capacity) && capacity >= MIN_GROUP && capacity <= MAX_GROUP;
  }

  function validLink(link) {
    return /^https:\/\/\S+\.\S+/.test(String(link || "").trim());
  }

  function findTeacher(state, teacherId) {
    return state.teachers.find((item) => item.id === teacherId) || null;
  }

  function setMeetUrl(state, teacherId, meetUrl) {
    if (!findTeacher(state, teacherId)) return { ok: false, reason: "yok" };
    if (!validLink(meetUrl)) return { ok: false, reason: "link" };
    const next = copy(state);
    findTeacher(next, teacherId).meetUrl = meetUrl.trim();
    return { ok: true, state: next };
  }

  function openLesson(state, draft, now) {
    const owner = findTeacher(state, draft.teacherId);
    if (!owner) return { ok: false, reason: "yok" };
    if (!validLink(owner.meetUrl)) return { ok: false, reason: "link" };
    if (!capacityFits(draft.capacity)) return { ok: false, reason: "kapasite" };
    if (DURATIONS.indexOf(draft.durationMinutes) === -1) return { ok: false, reason: "sure" };
    const start = Date.parse(draft.startsAt);
    if (!Number.isFinite(start) || start <= now.getTime()) return { ok: false, reason: "gecmis" };
    const next = copy(state);
    const lesson = {
      id: nextId(next, "d"),
      teacherId: draft.teacherId,
      title: draft.title,
      level: draft.level,
      capacity: draft.capacity,
      startsAt: draft.startsAt,
      durationMinutes: draft.durationMinutes,
      cancelledAt: null,
      createdAt: now.toISOString(),
    };
    next.lessons.push(lesson);
    return { ok: true, state: next, lesson };
  }

  function isLive(entry, now) {
    return Date.parse(entry.expiresAt) > now.getTime();
  }

  function balance(state, parentId, now) {
    return state.creditEntries
      .filter((entry) => entry.parentId === parentId && isLive(entry, now))
      .reduce((sum, entry) => sum + entry.amount, 0);
  }

  function addEntry(state, fields, now) {
    const entry = {
      id: nextId(state, "k"),
      parentId: fields.parentId,
      periodId: fields.periodId || null,
      amount: fields.amount,
      reason: fields.reason,
      bookingId: fields.bookingId || null,
      note: fields.note || null,
      expiresAt: fields.expiresAt,
      createdAt: now.toISOString(),
    };
    state.creditEntries.push(entry);
    return entry;
  }

  function addNotice(state, fields, now) {
    if (!state.notifications) state.notifications = [];
    const notice = {
      id: nextId(state, "b"),
      parentId: fields.parentId,
      kind: fields.kind,
      lessonId: fields.lessonId || null,
      bookingId: fields.bookingId || null,
      requestId: fields.requestId || null,
      orderId: fields.orderId || null,
      at: now.toISOString(),
    };
    state.notifications.push(notice);
    return notice;
  }

  function notificationsFor(state, parentId, now) {
    const time = now.getTime();
    const events = (state.notifications || []).filter((item) => item.parentId === parentId && Date.parse(item.at) <= time);
    const reminders = state.bookings
      .filter((booking) => booking.parentId === parentId)
      .map((booking) => {
        const lesson = state.lessons.find((item) => item.id === booking.lessonId);
        const due = lesson ? Date.parse(lesson.startsAt) - REMINDER_HOURS * HOUR_MS : Infinity;
        const stillOn = !booking.cancelled || Date.parse(booking.cancelled.at) > due;
        return lesson && stillOn && time >= due && Date.parse(booking.createdAt) <= due
          ? { id: "hatirlatma-" + booking.id, parentId, kind: "hatirlatma", lessonId: lesson.id, bookingId: booking.id, at: new Date(due).toISOString() }
          : null;
      })
      .filter(Boolean);
    const ending = state.periods
      .filter((period) => period.parentId === parentId)
      .map((period) => {
        const due = Date.parse(period.endsAt) - RENEW_WARNING_DAYS * DAY_MS;
        return time >= due ? { id: "paket-bitiyor-" + period.id, parentId, kind: "paket-bitiyor", periodId: period.id, endsAt: period.endsAt, at: new Date(due).toISOString() } : null;
      })
      .filter(Boolean);
    return events.concat(reminders, ending).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }

  function buyPlan(state, parentId, planId, now) {
    const plan = state.plans.find((item) => item.id === planId && item.active);
    if (!plan) return { ok: false, reason: "yok" };
    const next = copy(state);
    const period = {
      id: nextId(next, "e"),
      parentId,
      planId: plan.id,
      credits: plan.credits,
      startsAt: now.toISOString(),
      endsAt: new Date(now.getTime() + PERIOD_DAYS * DAY_MS).toISOString(),
    };
    next.periods.push(period);
    addEntry(next, { parentId, periodId: period.id, amount: plan.credits, reason: "period_grant", expiresAt: period.endsAt }, now);
    return { ok: true, state: next, period };
  }

  function roundLira(kurus) {
    return Math.round(kurus / 100) * 100;
  }

  const WEEKS_PER_PERIOD = 4.3;

  function planWeeksText(plan) {
    const value = planValue(plan);
    return value.groupLessons + " grup dersi, " + PERIOD_DAYS + " günde haftada " + (value.weeklyLessons === 1 ? "1" : "yaklaşık " + value.weeklyLessons);
  }

  function planValue(plan) {
    const oneToOneLessons = Math.floor(plan.credits / ONE_TO_ONE_CREDITS);
    const groupLessons = Math.floor(plan.credits / GROUP_CREDITS);
    return {
      weeklyLessons: Math.max(1, Math.round(groupLessons / WEEKS_PER_PERIOD)),
      groupKurus: roundLira((plan.priceKurus * GROUP_CREDITS) / plan.credits),
      oneToOneKurus: roundLira((plan.priceKurus * ONE_TO_ONE_CREDITS) / plan.credits),
      groupLessons,
      oneToOneLessons,
      extraGroupLessons: Math.floor((plan.credits - oneToOneLessons * ONE_TO_ONE_CREDITS) / GROUP_CREDITS),
    };
  }

  function creditsOf(lesson) {
    return lesson.capacity === 1 ? ONE_TO_ONE_CREDITS : GROUP_CREDITS;
  }

  function bucketsOf(state, parentId, now) {
    const buckets = new Map();
    state.creditEntries
      .filter((entry) => entry.parentId === parentId && isLive(entry, now))
      .forEach((entry) => {
        const key = entry.expiresAt + "|" + (entry.periodId || "");
        const bucket = buckets.get(key) || { expiresAt: entry.expiresAt, periodId: entry.periodId, amount: 0 };
        bucket.amount += entry.amount;
        buckets.set(key, bucket);
      });
    return Array.from(buckets.values())
      .filter((bucket) => bucket.amount > 0)
      .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  }

  function spend(state, parentId, bookingId, credits, now) {
    let left = credits;
    bucketsOf(state, parentId, now).forEach((bucket) => {
      const take = Math.min(left, bucket.amount);
      if (take > 0) {
        addEntry(state, { parentId, periodId: bucket.periodId, amount: -take, reason: "booking", bookingId, expiresAt: bucket.expiresAt }, now);
      }
      left -= take;
    });
  }

  function creditView(state, parentId, now) {
    const first = bucketsOf(state, parentId, now)[0] || null;
    const left = first ? Date.parse(first.expiresAt) - now.getTime() : 0;
    return {
      balance: balance(state, parentId, now),
      expiresAt: first ? first.expiresAt : null,
      daysLeft: first ? Math.ceil(left / DAY_MS) : 0,
      endingSoon: first !== null && left <= RENEW_WARNING_DAYS * DAY_MS,
    };
  }

  function istanbulDay(iso) {
    return new Date(Date.parse(iso) + ISTANBUL_OFFSET_MS).toISOString().slice(0, 10);
  }

  function istanbulIso(day, clock) {
    const dayParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
    const clockParts = /^(\d{2}):(\d{2})$/.exec(String(clock || ""));
    if (!dayParts || !clockParts) return null;
    const utc = Date.UTC(Number(dayParts[1]), Number(dayParts[2]) - 1, Number(dayParts[3]), Number(clockParts[1]), Number(clockParts[2])) - ISTANBUL_OFFSET_MS;
    return new Date(utc).toISOString();
  }

  function seatsOf(lesson) {
    return lesson.capacity === 1 ? "birebir" : "grup";
  }

  function lessonsByDay(state, filter, now) {
    const days = new Map();
    state.lessons
      .filter((lesson) => !lesson.cancelledAt && Date.parse(lesson.startsAt) > now.getTime())
      .filter((lesson) => filter.seats === "hepsi" || seatsOf(lesson) === filter.seats)
      .filter((lesson) => filter.level === "hepsi" || lesson.level === filter.level)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .forEach((lesson) => {
        const day = istanbulDay(lesson.startsAt);
        if (!days.has(day)) days.set(day, []);
        days.get(day).push(lesson);
      });
    return Array.from(days.entries()).map((pair) => ({ day: pair[0], lessons: pair[1] }));
  }

  function activeBookings(state, lessonId) {
    return state.bookings.filter((item) => item.lessonId === lessonId && !item.cancelled);
  }

  function seatsLeft(state, lesson) {
    return Math.max(0, lesson.capacity - activeBookings(state, lesson.id).length);
  }

  function lastBookableAt(state, parentId, now) {
    const buckets = bucketsOf(state, parentId, now);
    if (buckets.length === 0) return null;
    const latest = Math.max.apply(null, buckets.map((bucket) => Date.parse(bucket.expiresAt)));
    return new Date(latest + BOOK_AFTER_PERIOD_DAYS * DAY_MS).toISOString();
  }

  function book(state, request, now) {
    const lesson = state.lessons.find((item) => item.id === request.lessonId);
    if (!lesson || lesson.cancelledAt) return { ok: false, reason: "yok" };
    if (Date.parse(lesson.startsAt) <= now.getTime()) return { ok: false, reason: "basladi" };
    const active = activeBookings(state, lesson.id);
    if (active.some((item) => item.childId === request.childId)) return { ok: false, reason: "zaten" };
    if (active.length >= lesson.capacity) return { ok: false, reason: "dolu" };
    const cost = creditsOf(lesson);
    if (balance(state, request.parentId, now) < cost) return { ok: false, reason: "kredi" };
    const limit = lastBookableAt(state, request.parentId, now);
    if (!limit || Date.parse(lesson.startsAt) > Date.parse(limit)) return { ok: false, reason: "donem" };
    const next = copy(state);
    const booking = {
      id: nextId(next, "r"),
      lessonId: lesson.id,
      parentId: request.parentId,
      childId: request.childId,
      createdAt: now.toISOString(),
      cancelled: null,
      attended: null,
    };
    next.bookings.push(booking);
    spend(next, request.parentId, booking.id, cost, now);
    addNotice(next, { parentId: request.parentId, kind: "ders-onayi", lessonId: lesson.id, bookingId: booking.id }, now);
    return { ok: true, state: next, booking };
  }

  function cancelDeadline(lesson) {
    return new Date(Date.parse(lesson.startsAt) - CANCEL_HOURS * HOUR_MS).toISOString();
  }

  function isRefundable(lesson, now) {
    return now.getTime() <= Date.parse(cancelDeadline(lesson));
  }

  function refund(state, booking, reason, now) {
    state.creditEntries
      .filter((entry) => entry.bookingId === booking.id && entry.reason === "booking")
      .forEach((debit) => {
        const expiresAt = isLive(debit, now)
          ? debit.expiresAt
          : new Date(now.getTime() + PERIOD_DAYS * DAY_MS).toISOString();
        addEntry(state, { parentId: booking.parentId, periodId: debit.periodId, amount: -debit.amount, reason, bookingId: booking.id, expiresAt }, now);
      });
  }

  function cancelByParent(state, bookingId, now) {
    const found = state.bookings.find((item) => item.id === bookingId);
    if (!found || found.cancelled) return { ok: false, reason: "yok" };
    const lesson = state.lessons.find((item) => item.id === found.lessonId);
    if (!lesson || Date.parse(lesson.startsAt) <= now.getTime()) return { ok: false, reason: "basladi" };
    const refunded = isRefundable(lesson, now);
    const next = copy(state);
    const booking = next.bookings.find((item) => item.id === bookingId);
    booking.cancelled = { at: now.toISOString(), by: "veli", refunded };
    if (refunded) refund(next, booking, "refund_parent_cancel", now);
    addNotice(next, { parentId: booking.parentId, kind: "veli-iptali", lessonId: lesson.id, bookingId: booking.id }, now);
    return { ok: true, state: next, refunded };
  }

  const RESCHEDULE_REASONS = ["Okul sınavı", "Hastalık", "Aile programı"];

  const RESCHEDULE_DAYS = 7;

  function rescheduleOptions(state, bookingId, now) {
    const found = state.bookings.find((item) => item.id === bookingId);
    if (!found || found.cancelled) return [];
    const lesson = state.lessons.find((item) => item.id === found.lessonId);
    if (!lesson || lesson.cancelledAt || lesson.capacity === 1 || Date.parse(lesson.startsAt) <= now.getTime()) return [];
    return state.lessons
      .filter((item) => item.id !== lesson.id && !item.cancelledAt && item.capacity > 1)
      .filter((item) => item.teacherId === lesson.teacherId && item.level === lesson.level)
      .filter((item) => Date.parse(item.startsAt) > now.getTime() + CANCEL_HOURS * HOUR_MS && Date.parse(item.startsAt) <= now.getTime() + RESCHEDULE_DAYS * DAY_MS)
      .filter((item) => seatsLeft(state, item) > 0 && !activeBookings(state, item.id).some((other) => other.childId === found.childId))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  }

  function rescheduleBooking(state, bookingId, targetLessonId, reason, now) {
    const found = state.bookings.find((item) => item.id === bookingId);
    if (!found || found.cancelled) return { ok: false, reason: "yok" };
    const lesson = state.lessons.find((item) => item.id === found.lessonId);
    if (!lesson || lesson.cancelledAt) return { ok: false, reason: "yok" };
    if (lesson.capacity === 1) return { ok: false, reason: "birebir" };
    if (!isRefundable(lesson, now)) return { ok: false, reason: "suresi" };
    if (!rescheduleOptions(state, bookingId, now).some((item) => item.id === targetLessonId)) return { ok: false, reason: "hedef" };
    const next = copy(state);
    const booking = next.bookings.find((item) => item.id === bookingId);
    booking.lessonId = targetLessonId;
    booking.rescheduled = { from: lesson.id, reason: String(reason || ""), at: now.toISOString() };
    return { ok: true, state: next, booking };
  }

  function lessonEnd(lesson) {
    return Date.parse(lesson.startsAt) + lesson.durationMinutes * 60 * 1000;
  }

  function joinOpensAt(lesson) {
    return new Date(Date.parse(lesson.startsAt) - JOIN_EARLY_MINUTES * 60 * 1000).toISOString();
  }

  function joinState(lesson, now) {
    const time = now.getTime();
    if (time >= lessonEnd(lesson)) return "bitti";
    if (time >= Date.parse(joinOpensAt(lesson))) return "acik";
    return "bekliyor";
  }

  function calendarStamp(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  }

  function calendarUrl(lesson, teacher) {
    const start = Date.parse(lesson.startsAt);
    const link = teacher && teacher.meetUrl ? teacher.meetUrl : "";
    const parts = [
      ["action", "TEMPLATE"],
      ["text", "Satranç dersi: " + lesson.title],
      ["dates", calendarStamp(start) + "/" + calendarStamp(lessonEnd(lesson))],
      ["details", "Hoca: " + (teacher ? teacher.name : "") + "\nDers linki: " + link],
      ["location", link],
    ];
    return "https://calendar.google.com/calendar/render?" + parts.map((pair) => pair[0] + "=" + encodeURIComponent(pair[1])).join("&");
  }

  function nextLesson(state, parentId, now) {
    const rows = state.bookings
      .filter((booking) => booking.parentId === parentId && !booking.cancelled)
      .map((booking) => ({ booking, lesson: state.lessons.find((item) => item.id === booking.lessonId) }))
      .filter((row) => row.lesson && !row.lesson.cancelledAt && lessonEnd(row.lesson) > now.getTime())
      .sort((a, b) => Date.parse(a.lesson.startsAt) - Date.parse(b.lesson.startsAt));
    return rows[0] || null;
  }

  function markAttendance(state, bookingId, attended, now) {
    const found = state.bookings.find((item) => item.id === bookingId);
    const lesson = found ? state.lessons.find((item) => item.id === found.lessonId) : null;
    if (!found || !lesson || found.cancelled || lesson.cancelledAt) return { ok: false, reason: "yok" };
    if (Date.parse(lesson.startsAt) > now.getTime()) return { ok: false, reason: "erken" };
    const next = copy(state);
    next.bookings.find((item) => item.id === bookingId).attended = attended;
    return { ok: true, state: next };
  }

  function flowSteps(flow) {
    if (flow.kind === "kurs") return flow.needsLogin ? ["grup", "giris", "odeme", "kayit"] : ["grup", "odeme", "kayit"];
    const steps = flow.kind === "ders" ? ["ders"] : [];
    if (flow.needsLogin) steps.push("giris");
    if (flow.kind === "paket" || flow.needsCredit) steps.push("paket");
    if (flow.kind === "ders") steps.push("onay");
    return steps;
  }

  function normalizeEmail(input) {
    const email = String(input || "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
  }

  function normalizePhone(input) {
    let digits = String(input || "").replace(/\D/g, "");
    if (digits.startsWith("90") && digits.length === 12) digits = digits.slice(2);
    if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
    return /^5\d{9}$/.test(digits) ? "+90" + digits : null;
  }

  function formatPhone(input) {
    const normalized = normalizePhone(input);
    if (!normalized) return input ? String(input) : "";
    const d = "0" + normalized.slice(3);
    return d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7, 9) + " " + d.slice(9);
  }

  function signInParent(state, input, now) {
    const email = normalizeEmail(input);
    if (!email) return { ok: false, reason: "eposta" };
    const found = state.parents.find((item) => item.email === email);
    if (found) return { ok: true, state, parent: found };
    const next = copy(state);
    const parent = { id: nextId(next, "v"), email, name: "", phone: "", createdAt: now.toISOString() };
    next.parents.push(parent);
    return { ok: true, state: next, parent };
  }

  function isComplete(state, parentId) {
    const parent = state.parents.find((item) => item.id === parentId);
    return Boolean(parent && parent.name && state.children.some((item) => item.parentId === parentId));
  }

  function completeAccount(state, parentId, fields, now) {
    const name = String(fields.name || "").trim();
    const childName = String(fields.childName || "").trim();
    const age = Number(fields.childAge);
    const rawPhone = String(fields.phone || "").trim();
    const phone = rawPhone ? normalizePhone(rawPhone) : "";
    const errors = [];
    if (name.length < MIN_NAME) errors.push("ad");
    if (phone === null) errors.push("telefon");
    if (childName.length < MIN_NAME) errors.push("cocuk");
    if (!Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) errors.push("yas");
    if (!state.parents.some((item) => item.id === parentId)) errors.push("yok");
    if (errors.length) return { ok: false, errors };
    const next = copy(state);
    const parent = next.parents.find((item) => item.id === parentId);
    parent.name = name;
    parent.phone = phone;
    next.children.push({ id: nextId(next, "c"), parentId, name: childName, age, createdAt: now.toISOString() });
    return { ok: true, state: next };
  }

  function updateParent(state, parentId, fields) {
    const name = String(fields.name || "").trim();
    const rawPhone = String(fields.phone || "").trim();
    const phone = rawPhone ? normalizePhone(rawPhone) : "";
    const errors = [];
    if (name.length < MIN_NAME) errors.push("ad");
    if (phone === null) errors.push("telefon");
    if (!state.parents.some((item) => item.id === parentId)) errors.push("yok");
    if (errors.length) return { ok: false, errors };
    const next = copy(state);
    const parent = next.parents.find((item) => item.id === parentId);
    parent.name = name;
    parent.phone = phone;
    return { ok: true, state: next };
  }

  function addTeacher(state, fields, now) {
    const name = String(fields.name || "").trim();
    if (name.length < 2) return { ok: false, reason: "ad" };
    const next = copy(state);
    const teacher = {
      id: nextId(next, "h"),
      name,
      title: String(fields.title || "").trim(),
      years: fields.years || null,
      photo: fields.photo || null,
      meetUrl: "",
      createdAt: now.toISOString(),
    };
    next.teachers.push(teacher);
    return { ok: true, state: next, teacher };
  }

  function adjustCredit(state, parentId, amount, note, now) {
    if (!Number.isInteger(amount) || amount === 0) return { ok: false, reason: "miktar" };
    if (!state.parents.some((item) => item.id === parentId)) return { ok: false, reason: "yok" };
    if (balance(state, parentId, now) + amount < 0) return { ok: false, reason: "eksi" };
    const next = copy(state);
    if (amount > 0) {
      const buckets = bucketsOf(next, parentId, now);
      const last = buckets[buckets.length - 1];
      const expiresAt = last ? last.expiresAt : new Date(now.getTime() + PERIOD_DAYS * DAY_MS).toISOString();
      addEntry(next, { parentId, periodId: last ? last.periodId : null, amount, reason: "admin_adjust", note, expiresAt }, now);
    } else {
      let left = -amount;
      bucketsOf(next, parentId, now).forEach((bucket) => {
        const take = Math.min(left, bucket.amount);
        if (take > 0) addEntry(next, { parentId, periodId: bucket.periodId, amount: -take, reason: "admin_adjust", note, expiresAt: bucket.expiresAt }, now);
        left -= take;
      });
    }
    return { ok: true, state: next };
  }

  function cancelByTeacher(state, lessonId, now) {
    const found = state.lessons.find((item) => item.id === lessonId);
    if (!found || found.cancelledAt) return { ok: false, reason: "yok" };
    const next = copy(state);
    next.lessons.find((item) => item.id === lessonId).cancelledAt = now.toISOString();
    const active = next.bookings.filter((item) => item.lessonId === lessonId && !item.cancelled);
    active.forEach((booking) => {
      booking.cancelled = { at: now.toISOString(), by: "hoca", refunded: true };
      refund(next, booking, "refund_teacher_cancel", now);
      addNotice(next, { parentId: booking.parentId, kind: "hoca-iptali", lessonId, bookingId: booking.id }, now);
    });
    return { ok: true, state: next, refundedCount: active.length };
  }

  const AGE_BANDS = ["5-6", "7-9", "10-12", "13+"];
  const LEAD_STATUSES = ["yeni", "arandi", "kayit", "vazgecti"];
  const EVENT_NAMES = ["tanışma_istegi", "piyon_kayit", "ayirma_basladi", "ayirma_bitti", "odeme_basarili", "seviye_basladi", "seviye_basamak", "seviye_sonuc", "seviye_tanisma"];
  const MAX_NOTE = 500;

  function planCards(plans) {
    const active = plans.filter((plan) => plan.active).sort((a, b) => a.sortOrder - b.sortOrder);
    if (!active.length) return [];
    const smallest = active.reduce((low, plan) => (plan.credits < low.credits ? plan : low), active[0]);
    const basePerCredit = smallest.priceKurus / smallest.credits;
    return active.map((plan) => {
      const value = planValue(plan);
      const weeklyGroup = Math.floor((value.groupLessons * 7) / PERIOD_DAYS);
      return {
        id: plan.id,
        name: plan.name,
        credits: plan.credits,
        priceKurus: plan.priceKurus,
        recommended: Boolean(plan.recommended),
        groupLessons: value.groupLessons,
        weeksText: planWeeksText(plan),
        oneToOneLessons: value.oneToOneLessons,
        groupKurus: value.groupKurus,
        oneToOneKurus: value.oneToOneKurus,
        savePercent: Math.round((1 - plan.priceKurus / plan.credits / basePerCredit) * 100),
        weeklyGroup,
        fit: weeklyGroup === 0 ? "deneme" : weeklyGroup === 1 ? "haftalik" : "yogun",
      };
    });
  }

  function logInto(state, name, now) {
    if (!state.events) state.events = [];
    state.events.push({ name, at: now.toISOString() });
  }

  function logEvent(state, name, now) {
    if (EVENT_NAMES.indexOf(name) === -1) return { ok: false, reason: "olay" };
    const next = copy(state);
    logInto(next, name, now);
    return { ok: true, state: next };
  }

  function trDay(now) {
    return new Date(now.getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  }

  function levelOffer(state, parentId, profile, now) {
    if (!profile || !profile.level) return null;
    const today = trDay(now);
    const products = (state.courseProducts || []).filter((item) => item.level === profile.level && item.groupSize > 1);
    const group = (state.courseGroups || [])
      .filter((item) => products.some((product) => product.id === item.productId) && item.startsOn >= today && groupSeatsLeft(state, item.id) > 0)
      .sort((a, b) => (a.startsOn === b.startsOn ? a.time.localeCompare(b.time) : a.startsOn.localeCompare(b.startsOn)))[0];
    if (!group) return null;
    const mine = parentId ? (state.children || []).filter((item) => item.parentId === parentId) : [];
    const child = mine.find((item) => profile.childId && item.id === profile.childId) ||
      mine.find((item) => profile.childName && item.name === profile.childName) || mine[0] || null;
    const left = groupSeatsLeft(state, group.id);
    return {
      group,
      product: products.find((item) => item.id === group.productId),
      child,
      seatsLeft: left,
      taken: group.capacity - left,
      enrolled: group.enrolled,
      daysLeft: Math.round((Date.parse(group.startsOn) - Date.parse(today)) / DAY_MS),
    };
  }

  function noteInterest(state, input, now) {
    const productId = String(input.productId || "");
    if (!productId) return { ok: false, reason: "urun" };
    const next = copy(state);
    if (!next.interests) next.interests = [];
    const who = input.parentId || null;
    const found = next.interests.find((item) => item.productId === productId && item.parentId === who);
    if (found) return { ok: true, state: next, added: false };
    next.interests.push({ productId, parentId: who, at: now.toISOString() });
    logInto(next, "haber_ver", now);
    return { ok: true, state: next, added: true };
  }

  function hasInterest(state, productId, parentId) {
    return (state.interests || []).some((item) => item.productId === productId && item.parentId === (parentId || null));
  }

  function upgradeOffer(plans, planId) {
    const active = plans.filter((item) => item.active).sort((a, b) => a.sortOrder - b.sortOrder);
    const top = active[active.length - 1];
    const plan = active.find((item) => item.id === planId);
    if (!plan || !top || plan.id === top.id) return null;
    const per = (item) => Math.round(item.priceKurus / (item.credits / GROUP_CREDITS));
    return { plan, top, addKurus: top.priceKurus - plan.priceKurus, moreGroupLessons: (top.credits - plan.credits) / GROUP_CREDITS, perNow: per(plan), perTop: per(top) };
  }

  function funnel(state) {
    const counts = {};
    EVENT_NAMES.forEach((name) => {
      counts[name] = 0;
    });
    (state.events || []).forEach((event) => {
      if (counts[event.name] !== undefined) counts[event.name] += 1;
    });
    const started = counts.ayirma_basladi;
    return { counts, completionPercent: started ? Math.round((counts.ayirma_bitti / started) * 100) : null };
  }

  function levelSummary(profile) {
    if (!profile || !profile.level) return null;
    const summary = { level: profile.level, correct: profile.correct, total: profile.total, weakAreas: (profile.weakAreas || []).slice() };
    if (profile.path === "hic") summary.path = "hic";
    return summary;
  }

  const MIN_CITY = 2;
  const LEAD_SUGGESTIONS = { var: "birebir-oneri", bilmiyorum: "degerlendirme", yok: "grup" };

  function leadIntake(fields, errors) {
    const city = String(fields.city || "").trim();
    const tournament = fields.tournament || null;
    const ukd = fields.ukd || null;
    if (city && city.length < MIN_CITY) errors.push("sehir");
    if (tournament !== null && ["evet", "hayir"].indexOf(tournament) === -1) errors.push("turnuva");
    const known = ukd !== null && Object.prototype.hasOwnProperty.call(LEAD_SUGGESTIONS, ukd);
    if (ukd !== null && !known) errors.push("ukd");
    const raw = ukd === "var" ? String(fields.ukdRating || "").trim() : "";
    if (raw && !/^[1-9][0-9]{0,3}$/.test(raw)) errors.push("ukdPuan");
    return { city: city || null, tournament, ukd, ukdRating: raw ? Number(raw) : null, suggestion: known ? LEAD_SUGGESTIONS[ukd] : null };
  }

  function submitLead(state, fields, now) {
    const name = String(fields.name || "").trim();
    const phone = normalizePhone(fields.phone);
    const age = Number(fields.childAge);
    const band = fields.ageBand === undefined ? null : String(fields.ageBand);
    const note = String(fields.note || "").trim();
    const errors = [];
    if (name.length < MIN_NAME) errors.push("ad");
    if (!phone) errors.push("telefon");
    if (band !== null ? AGE_BANDS.indexOf(band) === -1 : !Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) errors.push("yas");
    if (note.length > MAX_NOTE) errors.push("not");
    if (fields.consent !== true) errors.push("onay");
    const intake = leadIntake(fields, errors);
    if (errors.length) return { ok: false, errors };
    const next = copy(state);
    if (!next.leads) next.leads = [];
    const lead = Object.assign({ id: nextId(next, "b"), name, phone, childAge: band !== null ? null : age, ageBand: band, introAt: fields.introAt || null, teacherId: fields.teacherId || null, note, level: levelSummary(fields.levelProfile), status: "yeni", createdAt: now.toISOString() }, intake);
    next.leads.push(lead);
    logInto(next, "tanışma_istegi", now);
    return { ok: true, state: next, lead };
  }

  function setLeadStatus(state, leadId, status) {
    if (LEAD_STATUSES.indexOf(status) === -1) return { ok: false, reason: "durum" };
    if (!(state.leads || []).some((item) => item.id === leadId)) return { ok: false, reason: "yok" };
    const next = copy(state);
    next.leads.find((item) => item.id === leadId).status = status;
    return { ok: true, state: next };
  }

  function setLeadTeacherNote(state, leadId, note) {
    const text = String(note || "").trim();
    if (text.length > MAX_NOTE) return { ok: false, reason: "not" };
    if (!(state.leads || []).some((item) => item.id === leadId)) return { ok: false, reason: "yok" };
    const next = copy(state);
    next.leads.find((item) => item.id === leadId).teacherNote = text;
    return { ok: true, state: next };
  }

  const APPLY_LEVELS = ["hic", "taslar", "oyun", "bilmiyorum"];
  const APPLY_FORMATS = ["grup", "birebir"];
  const APPLY_TOURNAMENT = ["evet", "hayir"];
  const APPLY_UKD = ["yok", "var", "bilmiyorum"];
  const APPLY_MAX_CITY = 40;
  const APPLY_MAX_GROUP = 60;
  const APPLY_MIN_AGE = 4;
  const APPLY_MAX_AGE = 12;

  function applyBirthYears(now) {
    const year = now.getUTCFullYear();
    const years = [];
    for (let age = APPLY_MIN_AGE; age <= APPLY_MAX_AGE; age += 1) years.push(year - age);
    return years;
  }

  function checkApplication(fields, now) {
    const name = String(fields.name || "").trim();
    const phone = normalizePhone(fields.phone);
    const birthYear = Number(fields.birthYear);
    const level = String(fields.level || "");
    const format = String(fields.format || "");
    const errors = [];
    if (name.length < MIN_NAME) errors.push("ad");
    if (!phone) errors.push("telefon");
    if (applyBirthYears(now).indexOf(birthYear) === -1) errors.push("dogum");
    if (APPLY_LEVELS.indexOf(level) === -1) errors.push("seviye");
    if (APPLY_FORMATS.indexOf(format) === -1) errors.push("tur");
    const city = String(fields.city || "").trim();
    const group = format === "grup" ? String(fields.group || "").slice(0, APPLY_MAX_GROUP) : "";
    const tournament = APPLY_TOURNAMENT.indexOf(fields.tournament) === -1 ? "" : fields.tournament;
    const ukd = tournament === "evet" && APPLY_UKD.indexOf(fields.ukd) !== -1 ? fields.ukd : "";
    const ukdRating = ukd === "var" ? String(fields.ukdRating || "").trim() : "";
    if (city.length > APPLY_MAX_CITY) errors.push("sehir");
    if (ukdRating && !/^\d{3,4}$/.test(ukdRating)) errors.push("ukdPuan");
    if (errors.length) return { ok: false, errors };
    return { ok: true, application: { name, phone, birthYear, level, format, group, city, tournament, ukd, ukdRating, createdAt: now.toISOString() } };
  }

  function applicationFits(application, group, now) {
    const age = now.getUTCFullYear() - application.birthYear;
    return application.format === "grup" && age >= group.minAge && age <= group.maxAge;
  }

  function nextStepFor(state, parentId, profile) {
    if (!parentId) return null;
    const lead = (state.leads || []).filter((item) => item.parentId === parentId && item.status === "kayit").pop();
    if (!lead) return null;
    const offer = (state.offers || []).filter((item) => item.leadId === lead.id).pop() || null;
    const steps = [
      { id: "seviye", done: Boolean(profile && profile.level) },
      { id: "tanisma", done: true },
      { id: "paket", done: (state.periods || []).some((period) => period.parentId === parentId) },
    ];
    return { lead, note: lead.teacherNote || "", offer, steps, allDone: steps.every((item) => item.done) };
  }


  function piyonEntry(state, parentId, email) {
    return (state.piyonList || []).find((item) => (parentId && item.parentId === parentId) || item.email === email) || null;
  }

  function joinPiyon(state, fields, now) {
    const parent = fields.parentId ? (state.parents || []).find((item) => item.id === fields.parentId) : null;
    if (fields.parentId && !parent) return { ok: false, reason: "yok" };
    const email = parent ? parent.email : normalizeEmail(fields.email);
    if (!email) return { ok: false, reason: "eposta" };
    if (fields.consent !== true) return { ok: false, reason: "onay" };
    const next = copy(state);
    if (!next.piyonList) next.piyonList = [];
    const found = piyonEntry(next, parent ? parent.id : null, email);
    if (found && found.active) return { ok: true, state: next, added: false };
    if (found) {
      found.active = true;
      found.changedAt = now.toISOString();
    } else {
      next.piyonList.push({ email, parentId: parent ? parent.id : null, active: true, consentAt: now.toISOString(), changedAt: now.toISOString() });
    }
    logInto(next, "piyon_kayit", now);
    return { ok: true, state: next, added: true };
  }

  function piyonNewsOn(state, parentId) {
    const parent = (state.parents || []).find((item) => item.id === parentId);
    const found = parent ? piyonEntry(state, parentId, parent.email) : null;
    return Boolean(found && found.active);
  }

  function setPiyonNews(state, parentId, on, now) {
    if (!(state.parents || []).some((item) => item.id === parentId)) return { ok: false, reason: "yok" };
    if (on) return joinPiyon(state, { parentId, consent: true }, now);
    const next = copy(state);
    const parent = next.parents.find((item) => item.id === parentId);
    const found = piyonEntry(next, parentId, parent.email);
    if (found) {
      found.active = false;
      found.changedAt = now.toISOString();
    }
    return { ok: true, state: next };
  }

  function piyonCount(state) {
    return (state.piyonList || []).filter((item) => item.active).length;
  }

  function knightCanReach(from, to) {
    const cols = Math.abs(from.col - to.col);
    const rows = Math.abs(from.row - to.row);
    return (cols === 1 && rows === 2) || (cols === 2 && rows === 1);
  }

  function isVisitor(session) {
    return Boolean(session) && session.role === "veli" && !session.parentId;
  }

  const REQUEST_KINDS = ["birebir", "grup"];
  const REQUEST_TOPICS = ["acilislar", "taktik", "orta-oyun", "oyun-sonu", "turnuva", "hoca-karar"];
  const TEACH_KINDS = ["birebir", "grup", "kurs"];

  function minutesOf(clock) {
    const parts = /^(\d{2}):(\d{2})$/.exec(String(clock || ""));
    if (!parts) return null;
    const value = Number(parts[1]) * 60 + Number(parts[2]);
    return value >= 0 && value <= 24 * 60 ? value : null;
  }

  function availabilityOf(state, teacherId) {
    const found = (state.availability || []).find((item) => item.teacherId === teacherId);
    return found ? { slots: found.slots, kinds: found.kinds, levels: found.levels || [] } : { slots: [], kinds: [], levels: [] };
  }

  function setAvailability(state, teacherId, input) {
    if (!findTeacher(state, teacherId)) return { ok: false, reason: "yok" };
    const kinds = (input.kinds || []).filter((kind) => TEACH_KINDS.indexOf(kind) !== -1);
    if (!kinds.length) return { ok: false, reason: "tur" };
    const slots = [];
    for (const slot of input.slots || []) {
      const days = Array.from(new Set((slot.days || []).map(Number))).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
      if (!days.length) return { ok: false, reason: "gun" };
      const start = minutesOf(slot.startTime);
      const end = minutesOf(slot.endTime);
      if (start === null || end === null || end <= start) return { ok: false, reason: "saat" };
      const clash = slots.some((other) => other.days.some((day) => days.indexOf(day) !== -1) && minutesOf(other.startTime) < end && start < minutesOf(other.endTime));
      if (clash) return { ok: false, reason: "cakisma" };
      slots.push({ days, startTime: slot.startTime, endTime: slot.endTime });
    }
    const next = copy(state);
    if (!next.availability) next.availability = [];
    next.availability = next.availability.filter((item) => item.teacherId !== teacherId);
    next.availability.push({ teacherId, slots, kinds, levels: (input.levels || []).slice() });
    return { ok: true, state: next };
  }

  function istanbulParts(iso) {
    const local = new Date(Date.parse(iso) + ISTANBUL_OFFSET_MS);
    return { day: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
  }

  function fitsAvailability(state, teacherId, startsAt, durationMinutes) {
    if (!Number.isFinite(Date.parse(startsAt))) return false;
    const at = istanbulParts(startsAt);
    const end = at.minutes + durationMinutes;
    return availabilityOf(state, teacherId).slots.some((slot) => slot.days.indexOf(at.day) !== -1 && minutesOf(slot.startTime) <= at.minutes && end <= minutesOf(slot.endTime));
  }

  const REQUEST_HOURS = 24;
  const REQUEST_MINUTES = 60;
  const SMALL_GROUP = 4;

  function requestCost(kind) {
    return kind === "birebir" ? ONE_TO_ONE_CREDITS : GROUP_CREDITS;
  }

  function overlaps(startA, minutesA, startB, minutesB) {
    const a = Date.parse(startA);
    const b = Date.parse(startB);
    return a < b + minutesB * 60000 && b < a + minutesA * 60000;
  }

  function teacherBusy(state, teacherId, startsAt, minutes) {
    const lessons = state.lessons.some((lesson) => lesson.teacherId === teacherId && !lesson.cancelledAt && overlaps(lesson.startsAt, lesson.durationMinutes, startsAt, minutes));
    const asked = (state.requests || []).some((item) => item.teacherId === teacherId && item.status === "bekliyor" && overlaps(item.startsAt, item.durationMinutes, startsAt, minutes));
    return lessons || asked;
  }

  function reservedCredits(state, parentId) {
    return (state.requests || []).filter((item) => item.parentId === parentId && item.status === "bekliyor").reduce((sum, item) => sum + item.credits, 0);
  }

  function addTeacherNotice(state, fields, now) {
    if (!state.notifications) state.notifications = [];
    const notice = { id: nextId(state, "b"), teacherId: fields.teacherId, kind: fields.kind, requestId: fields.requestId || null, at: now.toISOString() };
    state.notifications.push(notice);
    return notice;
  }

  function holdCredits(state, parentId, requestId, credits, now) {
    let left = credits;
    bucketsOf(state, parentId, now).forEach((bucket) => {
      const take = Math.min(left, bucket.amount);
      if (take > 0) addEntry(state, { parentId, periodId: bucket.periodId, amount: -take, reason: "request_hold", bookingId: requestId, expiresAt: bucket.expiresAt }, now);
      left -= take;
    });
  }

  function requestLesson(state, input, now) {
    const teacher = findTeacher(state, input.teacherId);
    if (!teacher) return { ok: false, reason: "yok" };
    if (REQUEST_KINDS.indexOf(input.kind) === -1) return { ok: false, reason: "tur" };
    const topic = input.topic || "hoca-karar";
    if (REQUEST_TOPICS.indexOf(topic) === -1) return { ok: false, reason: "konu" };
    const start = Date.parse(input.startsAt);
    if (!Number.isFinite(start) || start <= now.getTime()) return { ok: false, reason: "gecmis" };
    if (availabilityOf(state, input.teacherId).kinds.indexOf(input.kind) === -1) return { ok: false, reason: "tur" };
    if (!fitsAvailability(state, input.teacherId, input.startsAt, REQUEST_MINUTES)) return { ok: false, reason: "aralik" };
    if (teacherBusy(state, input.teacherId, input.startsAt, REQUEST_MINUTES)) return { ok: false, reason: "cakisma" };
    const credits = requestCost(input.kind);
    if (balance(state, input.parentId, now) < credits) return { ok: false, reason: "kredi" };
    const next = copy(state);
    if (!next.requests) next.requests = [];
    const request = {
      id: nextId(next, "t"),
      parentId: input.parentId,
      childId: input.childId,
      teacherId: input.teacherId,
      kind: input.kind,
      topic,
      startsAt: new Date(start).toISOString(),
      durationMinutes: REQUEST_MINUTES,
      credits,
      status: "bekliyor",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + REQUEST_HOURS * HOUR_MS).toISOString(),
      lessonId: null,
      closedAt: null,
    };
    next.requests.push(request);
    holdCredits(next, input.parentId, request.id, credits, now);
    addNotice(next, { parentId: input.parentId, kind: "talep-gonderildi", requestId: request.id }, now);
    addTeacherNotice(next, { teacherId: input.teacherId, kind: "talep-geldi", requestId: request.id }, now);
    return { ok: true, state: next, request };
  }

  function releaseHold(state, request, reason, now) {
    state.creditEntries
      .filter((entry) => entry.bookingId === request.id && entry.reason === "request_hold")
      .forEach((hold) => {
        const expiresAt = isLive(hold, now) ? hold.expiresAt : new Date(now.getTime() + PERIOD_DAYS * DAY_MS).toISOString();
        addEntry(state, { parentId: request.parentId, periodId: hold.periodId, amount: -hold.amount, reason, bookingId: request.id, expiresAt }, now);
      });
  }

  function openRequest(state, requestId, now) {
    const found = (state.requests || []).find((item) => item.id === requestId);
    if (!found) return { ok: false, reason: "yok" };
    if (found.status !== "bekliyor") return { ok: false, reason: "durum" };
    if (now.getTime() >= Date.parse(found.expiresAt)) return { ok: false, reason: "sure" };
    return { ok: true, request: found };
  }

  function approveRequest(state, requestId, now) {
    const open = openRequest(state, requestId, now);
    if (!open.ok) return open;
    const request = open.request;
    const opened = openLesson(state, {
      teacherId: request.teacherId,
      title: request.kind === "birebir" ? "Bire bir ders" : "Küçük grup dersi",
      level: request.level || "baslangic",
      capacity: request.kind === "birebir" ? 1 : SMALL_GROUP,
      startsAt: request.startsAt,
      durationMinutes: request.durationMinutes,
    }, now);
    if (!opened.ok) return opened;
    const next = opened.state;
    const target = next.requests.find((item) => item.id === requestId);
    const booking = { id: nextId(next, "r"), lessonId: opened.lesson.id, parentId: request.parentId, childId: request.childId, createdAt: now.toISOString(), cancelled: null, attended: null };
    next.bookings.push(booking);
    releaseHold(next, request, "request_release", now);
    spend(next, request.parentId, booking.id, request.credits, now);
    target.status = "onaylandi";
    target.lessonId = opened.lesson.id;
    target.closedAt = now.toISOString();
    addNotice(next, { parentId: request.parentId, kind: "talep-onaylandi", requestId, lessonId: opened.lesson.id, bookingId: booking.id }, now);
    return { ok: true, state: next, lesson: opened.lesson, booking };
  }

  function closeRequest(state, requestId, status, kinds, now) {
    const next = copy(state);
    const target = next.requests.find((item) => item.id === requestId);
    target.status = status;
    target.closedAt = now.toISOString();
    releaseHold(next, target, "request_return", now);
    addNotice(next, { parentId: target.parentId, kind: kinds[0], requestId }, now);
    if (kinds[1]) addTeacherNotice(next, { teacherId: target.teacherId, kind: kinds[1], requestId }, now);
    return next;
  }

  function rejectRequest(state, requestId, now) {
    const open = openRequest(state, requestId, now);
    if (!open.ok) return open;
    return { ok: true, state: closeRequest(state, requestId, "reddedildi", ["talep-reddedildi"], now) };
  }

  function expireRequests(state, now) {
    const due = (state.requests || []).filter((item) => item.status === "bekliyor" && now.getTime() >= Date.parse(item.expiresAt));
    let next = state;
    due.forEach((item) => {
      next = closeRequest(next, item.id, "zaman-asimi", ["talep-dustu", "talep-dustu"], new Date(Date.parse(item.expiresAt)));
    });
    return { state: next, changed: due.length };
  }

  function courseLessons(product) {
    return product.weeks * product.perWeek;
  }

  function perLessonKurus(product) {
    return roundLira(product.priceKurus / courseLessons(product));
  }

  function findGroup(state, groupId) {
    return (state.courseGroups || []).find((item) => item.id === groupId) || null;
  }

  function heldSeats(state, groupId) {
    return (state.orders || []).filter((item) => item.kind === "kurs" && item.refId === groupId && item.status === "odeme-bekliyor").length;
  }

  function preEnrollCount(state, groupId) {
    return (state.preEnrollments || []).filter((item) => item.groupId === groupId).length;
  }

  function groupSeatsLeft(state, groupId) {
    const group = findGroup(state, groupId);
    return group ? Math.max(0, group.capacity - group.enrolled - heldSeats(state, groupId) - preEnrollCount(state, groupId)) : 0;
  }

  function studentsNeeded(state, groupId) {
    const group = findGroup(state, groupId);
    if (!group || group.capacity <= 1) return 0;
    return Math.max(0, MIN_GROUP - group.enrolled - preEnrollCount(state, groupId));
  }

  function groupStatus(state, groupId) {
    if (!findGroup(state, groupId)) return null;
    return studentsNeeded(state, groupId) > 0 ? "bekliyor" : "olustu";
  }

  function preEnroll(state, input, now) {
    const group = findGroup(state, input.groupId);
    if (!group) return { ok: false, reason: "yok" };
    if (group.capacity <= 1) return { ok: false, reason: "birebir" };
    const same = (item) => item.groupId === group.id && item.childId === input.childId;
    if ((state.enrollments || []).some(same) || (state.preEnrollments || []).some(same)) return { ok: false, reason: "zaten" };
    if (groupSeatsLeft(state, group.id) <= 0) return { ok: false, reason: "dolu" };
    const next = copy(state);
    if (!next.preEnrollments) next.preEnrollments = [];
    const preEnrollment = { id: nextId(next, "on"), groupId: group.id, productId: group.productId, parentId: input.parentId, childId: input.childId, createdAt: now.toISOString() };
    next.preEnrollments.push(preEnrollment);
    return { ok: true, state: next, preEnrollment, formed: groupStatus(next, group.id) === "olustu" };
  }

  function preEnrollmentsFor(state, parentId) {
    return (state.preEnrollments || []).filter((item) => item.parentId === parentId).map((item) => ({
      id: item.id,
      groupId: item.groupId,
      productId: item.productId,
      childId: item.childId,
      status: groupStatus(state, item.groupId),
      studentsNeeded: studentsNeeded(state, item.groupId),
    }));
  }

  function preEnrollmentSummary(state) {
    const rows = [];
    (state.preEnrollments || []).forEach((item) => {
      const group = findGroup(state, item.groupId);
      if (!group) return;
      let row = rows.find((entry) => entry.groupId === group.id);
      if (!row) {
        row = { groupId: group.id, productId: group.productId, preEnrolled: preEnrollCount(state, group.id), enrolled: group.enrolled, status: groupStatus(state, group.id), parents: [] };
        rows.push(row);
      }
      const parent = (state.parents || []).find((entry) => entry.id === item.parentId) || {};
      row.parents.push({ parentId: item.parentId, name: parent.name || null, phone: parent.phone || null, childId: item.childId });
    });
    return rows;
  }

  function enroll(state, input, now) {
    const group = findGroup(state, input.groupId);
    if (!group) return { ok: false, reason: "yok" };
    const same = (item) => item.groupId === group.id && item.childId === input.childId;
    if ((state.enrollments || []).some(same)) return { ok: false, reason: "zaten" };
    const ownPreEnrollment = (state.preEnrollments || []).some(same);
    if (!ownPreEnrollment && groupSeatsLeft(state, group.id) <= 0) return { ok: false, reason: "dolu" };
    const next = copy(state);
    if (ownPreEnrollment) next.preEnrollments = next.preEnrollments.filter((item) => !same(item));
    if (!next.enrollments) next.enrollments = [];
    findGroup(next, group.id).enrolled += 1;
    const enrollment = { id: nextId(next, "y"), groupId: group.id, productId: group.productId, parentId: input.parentId, childId: input.childId, orderId: input.orderId || null, createdAt: now.toISOString() };
    next.enrollments.push(enrollment);
    return { ok: true, state: next, enrollment };
  }

  const ORDER_STATUSES = ["bekliyor", "basarili", "basarisiz", "iade", "odeme-bekliyor", "onaylandi", "iptal"];
  const PAY_HOLD_HOURS = 24;
  const PAY_PAGE_LABEL = "güvenli ödeme sayfası";

  function orderItem(state, kind, refId) {
    if (kind === "paket") {
      const plan = state.plans.find((item) => item.id === refId && item.active);
      return plan ? { name: plan.name + " paketi", amountKurus: plan.priceKurus } : null;
    }
    if (kind === "kurs") {
      const group = findGroup(state, refId);
      const product = group ? (state.courseProducts || []).find((item) => item.id === group.productId) : null;
      return product ? { name: product.name + " kursu", amountKurus: product.priceKurus } : null;
    }
    return null;
  }

  function createOrder(state, input, now) {
    if (input.consent !== true) return { ok: false, reason: "onay" };
    const item = orderItem(state, input.kind, input.refId);
    if (!item) return { ok: false, reason: "yok" };
    if (input.kind === "kurs") {
      if ((state.enrollments || []).some((row) => row.groupId === input.refId && row.childId === input.childId)) return { ok: false, reason: "zaten" };
      if ((state.orders || []).some((row) => row.kind === "kurs" && row.refId === input.refId && row.childId === input.childId && row.status === "odeme-bekliyor")) return { ok: false, reason: "bekliyor" };
      if (groupSeatsLeft(state, input.refId) <= 0) return { ok: false, reason: "dolu" };
    }
    const next = copy(state);
    if (!next.orders) next.orders = [];
    next.nextId += 1;
    const order = {
      id: "SIP" + next.nextId,
      parentId: input.parentId,
      childId: input.childId || null,
      kind: input.kind,
      refId: input.refId,
      name: item.name,
      amountKurus: item.amountKurus,
      status: "bekliyor",
      consentAt: now.toISOString(),
      createdAt: now.toISOString(),
      notifiedAt: null,
      refundedAt: null,
      failReason: null,
    };
    next.orders.push(order);
    return { ok: true, state: next, order };
  }

  function notifyPayment(state, orderId, status, now) {
    const found = (state.orders || []).find((item) => item.id === orderId);
    if (!found) return { ok: false, reason: "yok" };
    if (status !== "basarili" && status !== "basarisiz") return { ok: false, reason: "durum" };
    if (found.status !== "bekliyor") return { ok: true, state, duplicate: true, order: found };
    let next = state;
    let finalStatus = status;
    let failReason = status === "basarisiz" ? "odeme" : null;
    if (status === "basarili") {
      const applied = found.kind === "paket"
        ? buyPlan(state, found.parentId, found.refId, now)
        : enroll(state, { parentId: found.parentId, childId: found.childId, groupId: found.refId, orderId: found.id }, now);
      if (applied.ok) next = applied.state;
      else {
        finalStatus = "basarisiz";
        failReason = applied.reason;
      }
    }
    next = copy(next);
    const order = next.orders.find((item) => item.id === orderId);
    order.status = finalStatus;
    order.notifiedAt = now.toISOString();
    order.failReason = failReason;
    return { ok: true, state: next, duplicate: false, order };
  }

  function refundOrder(state, orderId, now) {
    const found = (state.orders || []).find((item) => item.id === orderId);
    if (!found) return { ok: false, reason: "yok" };
    if (found.status !== "basarili" && found.status !== "onaylandi") return { ok: false, reason: "durum" };
    const next = copy(state);
    const order = next.orders.find((item) => item.id === orderId);
    order.status = "iade";
    order.refundedAt = now.toISOString();
    return { ok: true, state: next, order };
  }

  function openPaymentLink(state, orderId, now) {
    const found = (state.orders || []).find((item) => item.id === orderId);
    if (!found) return { ok: false, reason: "yok" };
    if (found.status === "odeme-bekliyor") return { ok: true, state, order: found, duplicate: true };
    if (found.status !== "bekliyor") return { ok: false, reason: "durum" };
    if (found.kind === "kurs" && groupSeatsLeft(state, found.refId) <= 0) return { ok: false, reason: "dolu" };
    const next = copy(state);
    const order = next.orders.find((item) => item.id === orderId);
    order.status = "odeme-bekliyor";
    order.linkOpenedAt = now.toISOString();
    order.holdUntil = new Date(now.getTime() + PAY_HOLD_HOURS * HOUR_MS).toISOString();
    return { ok: true, state: next, order, duplicate: false };
  }

  function waitingOrder(state, orderId, now) {
    const found = (state.orders || []).find((item) => item.id === orderId);
    if (!found) return { ok: false, reason: "yok" };
    if (found.status !== "odeme-bekliyor") return { ok: false, reason: "durum" };
    if (now.getTime() >= Date.parse(found.holdUntil)) return { ok: false, reason: "sure" };
    return { ok: true, order: found };
  }

  function confirmPayment(state, orderId, now) {
    const open = waitingOrder(state, orderId, now);
    if (!open.ok) return open;
    const found = open.order;
    let next = copy(state);
    next.orders.find((item) => item.id === orderId).status = "onaylandi";
    const applied = found.kind === "paket"
      ? buyPlan(next, found.parentId, found.refId, now)
      : enroll(next, { parentId: found.parentId, childId: found.childId, groupId: found.refId, orderId: found.id }, now);
    if (!applied.ok) return { ok: false, reason: applied.reason };
    next = copy(applied.state);
    const order = next.orders.find((item) => item.id === orderId);
    order.notifiedAt = now.toISOString();
    order.confirmedAt = now.toISOString();
    order.celebratedAt = null;
    addNotice(next, { parentId: found.parentId, kind: "odeme-onaylandi", orderId }, now);
    return { ok: true, state: next, order };
  }

  function closeOrder(state, orderId, reason, at) {
    const next = copy(state);
    const order = next.orders.find((item) => item.id === orderId);
    order.status = "iptal";
    order.failReason = reason;
    order.notifiedAt = at.toISOString();
    addNotice(next, { parentId: order.parentId, kind: "odeme-iptal", orderId }, at);
    return { state: next, order };
  }

  function cancelPayment(state, orderId, now) {
    const open = waitingOrder(state, orderId, now);
    if (!open.ok) return open;
    const closed = closeOrder(state, orderId, "gelmedi", now);
    return { ok: true, state: closed.state, order: closed.order };
  }

  function expireOrders(state, now) {
    const due = (state.orders || []).filter((item) => item.status === "odeme-bekliyor" && now.getTime() >= Date.parse(item.holdUntil));
    let next = state;
    due.forEach((item) => {
      next = closeOrder(next, item.id, "sure", new Date(Date.parse(item.holdUntil))).state;
    });
    return { state: next, changed: due.length };
  }

  function uncelebrated(state, parentId) {
    return (state.orders || []).find((item) => item.parentId === parentId && item.status === "onaylandi" && !item.celebratedAt) || null;
  }

  function markCelebrated(state, orderId, now) {
    const found = (state.orders || []).find((item) => item.id === orderId);
    if (!found || found.status !== "onaylandi") return { ok: false, reason: "yok" };
    if (found.celebratedAt) return { ok: true, state, duplicate: true };
    const next = copy(state);
    next.orders.find((item) => item.id === orderId).celebratedAt = now.toISOString();
    return { ok: true, state: next, duplicate: false };
  }

  const START_AGES = ["5-6", "7-9", "10-12", "13+"];
  const START_HISTORY = ["hic", "biraz", "kulup"];
  const START_FORMATS = ["grup", "birebir", "bilmiyorum"];

  function recommendStart(answers) {
    const age = answers && answers.age;
    const history = answers && answers.history;
    const format = answers && answers.format;
    if (START_AGES.indexOf(age) === -1 || START_HISTORY.indexOf(history) === -1 || START_FORMATS.indexOf(format) === -1) return { ok: false, reason: "eksik" };
    if (age === "5-6") return { ok: true, benefit: "yol", target: "tanisma", route: "tanisma", label: "Ücretsiz tanışma iste", title: "Ücretsiz tanışma", reason: "5-6 yaşta ilk adım, hocanın çocuğu tanıdığı ücretsiz bir derstir." };
    if (history === "hic") return { ok: true, benefit: "yol", target: "tanisma", route: "tanisma", label: "Ücretsiz tanışma iste", title: "Ücretsiz tanışma", reason: "Hiç oynamayan çocuk için ilk adım, hocayla ücretsiz tanışmadır." };
    if (history === "biraz") return { ok: true, benefit: "sorun", target: "seviye", route: "seviye", label: "Seviye testine başla", title: "Ücretsiz seviye tespiti", reason: "Biraz biliyorsa önce seviyesini ölçelim, sonra uygun dersi önerelim." };
    if (format === "bilmiyorum") return { ok: true, benefit: "sorun", target: "seviye", route: "seviye", label: "Seviye testine başla", title: "Ücretsiz seviye tespiti", reason: "Biçimden emin değilseniz seviye testi grup mu bire bir mi olduğunu gösterir." };
    if (format === "grup") return { ok: true, benefit: "kalite", target: "kurs", route: "kurslar", label: "Yaşına uygun kurslara bak", title: "Kurslar", ageFilter: age, reason: "Kulüpte oynayan çocuk için sabit günlü grup kursu düzenli ilerletir." };
    return { ok: true, benefit: "plan", target: "paket", route: "fiyatlar", label: "Paketlere bak", title: "Paketler", reason: "Bire bir ders krediyle alınır, paketle istediğiniz saate ders ayırırsınız." };
  }

  function ageFits(ages, band) {
    const range = String(ages || "").match(/(\d+)\s*-\s*(\d+)/);
    if (!range) return true;
    const low = Number(range[1]);
    const high = Number(range[2]);
    const bands = { "5-6": [5, 6], "7-9": [7, 9], "10-12": [10, 12], "13+": [13, 17] };
    const wanted = bands[band];
    if (!wanted) return true;
    return wanted[0] <= high && wanted[1] >= low;
  }

  function teacherNotificationsFor(state, teacherId, now) {
    const time = now.getTime();
    return (state.notifications || [])
      .filter((item) => item.teacherId === teacherId && Date.parse(item.at) <= time)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (b.id < a.id ? -1 : 1));
  }

  function requestSlots(state, teacherId, now, days) {
    const slots = availabilityOf(state, teacherId).slots;
    const list = [];
    const today = istanbulDay(now.toISOString());
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date(Date.parse(today + "T00:00:00Z") + offset * DAY_MS);
      const key = date.toISOString().slice(0, 10);
      const weekday = date.getUTCDay();
      slots.filter((slot) => slot.days.indexOf(weekday) !== -1).forEach((slot) => {
        for (let minute = Math.ceil(minutesOf(slot.startTime) / 60) * 60; minute + REQUEST_MINUTES <= minutesOf(slot.endTime); minute += 60) {
          const clock = String(Math.floor(minute / 60)).padStart(2, "0") + ":00";
          const iso = istanbulIso(key, clock);
          if (Date.parse(iso) > now.getTime() && !teacherBusy(state, teacherId, iso, REQUEST_MINUTES)) list.push(iso);
        }
      });
    }
    return list.sort((a, b) => Date.parse(a) - Date.parse(b));
  }

  const SLOT_GROUPS = [
    { id: "okul", label: "Okuldan sonra" },
    { id: "aksam", label: "Akşam" },
    { id: "haftasonu", label: "Hafta sonu" },
  ];
  const EVENING_HOUR = 18;

  function slotGroupOf(iso) {
    const local = new Date(Date.parse(iso) + ISTANBUL_OFFSET_MS);
    const weekday = local.getUTCDay();
    if (weekday === 0 || weekday === 6) return "haftasonu";
    return local.getUTCHours() < EVENING_HOUR ? "okul" : "aksam";
  }

  function slotGroups(slots) {
    return SLOT_GROUPS
      .map((group) => ({ id: group.id, label: group.label, slots: slots.filter((iso) => slotGroupOf(iso) === group.id) }))
      .filter((group) => group.slots.length);
  }

  function introSlot(state, now) {
    let best = null;
    state.teachers.forEach((teacher) => {
      const first = requestSlots(state, teacher.id, now, 14)[0];
      if (first && (!best || Date.parse(first) < Date.parse(best.startsAt))) best = { teacherId: teacher.id, startsAt: first };
    });
    return best;
  }

  function lastPlanOf(state, parentId) {
    const mine = state.periods.filter((period) => period.parentId === parentId).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
    return mine.length ? mine[0].planId : null;
  }

  function createOffer(state, input, now) {
    if (!(state.leads || []).some((item) => item.id === input.leadId)) return { ok: false, reason: "yok" };
    if (!orderItem(state, input.kind, input.refId)) return { ok: false, reason: "urun" };
    if (input.kind === "kurs" && groupSeatsLeft(state, input.refId) <= 0) return { ok: false, reason: "dolu" };
    const next = copy(state);
    if (!next.offers) next.offers = [];
    const offer = { id: nextId(next, "o"), leadId: input.leadId, kind: input.kind, refId: input.refId, createdAt: now.toISOString() };
    next.offers.push(offer);
    return { ok: true, state: next, offer };
  }

  const AREAS = ["taktik", "acilis", "oyunsonu", "hesaplama"];

  const LEVEL_STEPS = ["baslangic", "orta", "ileri"];

  function stepPassed(questions, answers) {
    const correct = questions.filter((question) => answers[question.id] === question.answer).length;
    return correct * 2 >= questions.length;
  }

  function levelWalk(quiz, answers) {
    const parent = quiz.filter((question) => question.step === "veli");
    if (parent.some((question) => !answers[question.id])) return { path: "test", asked: [], passed: [], stoppedAt: null, next: "veli" };
    if (answers.oyun === "hic") return { path: "hic", asked: [], passed: [], stoppedAt: null, next: null };
    const asked = [];
    const passed = [];
    for (const step of LEVEL_STEPS) {
      const questions = quiz.filter((question) => question.step === step);
      if (!questions.length) continue;
      if (questions.some((question) => !answers[question.id])) return { path: "test", asked, passed, stoppedAt: null, next: step };
      asked.push(step);
      if (!stepPassed(questions, answers)) return { path: "test", asked, passed, stoppedAt: step, next: null };
      passed.push(step);
    }
    return { path: "test", asked, passed, stoppedAt: null, next: null };
  }

  function assessLevel(quiz, answers) {
    const walk = levelWalk(quiz, answers);
    const asked = quiz.filter((question) => walk.asked.indexOf(question.step) !== -1);
    const wrong = new Set();
    let correct = 0;
    asked.forEach((question) => {
      if (answers[question.id] === question.answer) correct += 1;
      else wrong.add(question.area);
    });
    const level = walk.passed.length ? walk.passed[walk.passed.length - 1] : "baslangic";
    return { level, correct, total: asked.length, weakAreas: AREAS.filter((area) => wrong.has(area)), path: walk.path };
  }

  function levelRunEvents(quiz, answers) {
    const walk = levelWalk(quiz, answers);
    return ["seviye_basladi"].concat(walk.asked.map(() => "seviye_basamak"), ["seviye_sonuc"]);
  }

  const DONT_KNOW = "bilmiyorum";

  function unansweredCount(questions, answers) {
    return questions.filter((question) => !answers[question.id]).length;
  }

  function wantedAreas(profile) {
    return Array.from(new Set((profile.focusAreas || []).concat(profile.weakAreas || [])));
  }

  function fitsProfile(item, profile) {
    if (!profile || !profile.level) return false;
    if (item.level === "hepsi" || item.level === profile.level) return true;
    const wanted = wantedAreas(profile);
    return (item.areas || []).some((area) => wanted.indexOf(area) !== -1);
  }

  function recommendCourse(products, profile) {
    if (!profile || !profile.level) return null;
    const wanted = wantedAreas(profile);
    const score = (item) => (item.areas || []).filter((area) => wanted.indexOf(area) !== -1).length;
    const same = products.filter((item) => item.level === profile.level).sort((a, b) => score(b) - score(a));
    return same[0] || products.find((item) => item.level === "hepsi") || null;
  }

  function progressOf(state, parentId, profile) {
    const completed = (state.bookings || []).filter((item) => item.parentId === parentId && item.attended === true && !item.cancelled).length;
    return { level: profile ? profile.level : null, areas: profile ? wantedAreas(profile).sort((a, b) => AREAS.indexOf(a) - AREAS.indexOf(b)) : [], completed };
  }

  return {
    AREAS,
    assessLevel,
    levelWalk,
    levelRunEvents,
    LEVEL_STEPS,
    DONT_KNOW,
    unansweredCount,
    fitsProfile,
    recommendCourse,
    progressOf,
    createOffer,
    AGE_BANDS,
    introSlot,
    lastPlanOf,
    requestSlots,
    slotGroups,
    teacherNotificationsFor,
    ORDER_STATUSES,
    PAY_HOLD_HOURS,
    PAY_PAGE_LABEL,
    openPaymentLink,
    confirmPayment,
    cancelPayment,
    expireOrders,
    uncelebrated,
    markCelebrated,
    START_AGES,
    START_HISTORY,
    START_FORMATS,
    recommendStart,
    ageFits,
    createOrder,
    notifyPayment,
    refundOrder,
    courseLessons,
    perLessonKurus,
    groupSeatsLeft,
    enroll,
    preEnroll,
    preEnrollCount,
    preEnrollmentsFor,
    preEnrollmentSummary,
    studentsNeeded,
    groupStatus,
    approveRequest,
    rejectRequest,
    expireRequests,
    REQUEST_HOURS,
    REQUEST_MINUTES,
    SMALL_GROUP,
    requestCost,
    reservedCredits,
    requestLesson,
    REQUEST_KINDS,
    REQUEST_TOPICS,
    TEACH_KINDS,
    availabilityOf,
    setAvailability,
    fitsAvailability,
    LEAD_STATUSES,
    EVENT_NAMES,
    planCards,
    logEvent,
    funnel,
    levelOffer,
    noteInterest,
    hasInterest,
    upgradeOffer,
    submitLead,
    setLeadStatus,
    setLeadTeacherNote,
    APPLY_LEVELS,
    APPLY_FORMATS,
    APPLY_TOURNAMENT,
    APPLY_UKD,
    applyBirthYears,
    checkApplication,
    applicationFits,
    nextStepFor,
    joinPiyon,
    piyonNewsOn,
    setPiyonNews,
    piyonCount,
    knightCanReach,
    isVisitor,
    CANCEL_HOURS,
    MIN_GROUP,
    MAX_GROUP,
    GROUP_CREDITS,
    ONE_TO_ONE_CREDITS,
    PERIOD_DAYS,
    BOOK_AFTER_PERIOD_DAYS,
    RENEW_WARNING_DAYS,
    JOIN_EARLY_MINUTES,
    DURATIONS,
    MIN_AGE,
    MAX_AGE,
    HOUR_MS,
    DAY_MS,
    validLink,
    setMeetUrl,
    openLesson,
    balance,
    buyPlan,
    creditsOf,
    planValue,
    planWeeksText,
    lastBookableAt,
    book,
    cancelDeadline,
    freeCancelUntil: cancelDeadline,
    isRefundable,
    cancelByParent,
    RESCHEDULE_REASONS,
    RESCHEDULE_DAYS,
    rescheduleOptions,
    rescheduleBooking,
    cancelByTeacher,
    joinOpensAt,
    joinState,
    lessonEnd,
    calendarUrl,
    nextLesson,
    markAttendance,
    flowSteps,
    normalizeEmail,
    normalizePhone,
    formatPhone,
    signInParent,
    isComplete,
    completeAccount,
    updateParent,
    addTeacher,
    adjustCredit,
    creditView,
    istanbulDay,
    istanbulIso,
    seatsOf,
    lessonsByDay,
    activeBookings,
    notificationsFor,
    seatsLeft,
  };
})();
