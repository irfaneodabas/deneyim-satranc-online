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
  const APPLY_CALL_TIMES = ["oglen", "aksamustu", "aksam"];
  const APPLY_PATHS = ["yer", "sira", "saat-yok", "gun", "birebir"];
  const APPLY_CALL_DAYS = ["haftaici", "haftasonu"];
  const APPLY_PRODUCTS = ["mufredat", "ders", "birebir"];
  const APPLY_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const APPLY_MAX_EMAIL = 80;
  const APPLY_MAX_CHILD = 40;
  const APPLY_MAX_NAME = 80;
  const APPLY_MAX_GROUP = 1000;
  const APPLY_MIN_AGE = 4;
  const APPLY_MAX_AGE = 12;

  const NO_SLOT = "saat-yok";
  const DAY_CHOICES = [
    { id: "gun-cumartesi", label: "Cumartesi" },
    { id: "gun-pazar", label: "Pazar" },
    { id: "gun-aksam", label: "Hafta içi akşam" },
  ];
  const TOPICS_PER_LESSON = 4;
  const CLUB_COACH = "Deneyim Satranç antrenörü";

  const SHOWN_APPROVALS = ["onayli", "acilis"];
  const LISTED_STATUSES = ["acik", "dolu"];

  function shownOnly(items) {
    return items.filter((item) => SHOWN_APPROVALS.indexOf(item.approval) !== -1);
  }

  function firstLessonDay(rounds, group, now) {
    const round = rounds.find((item) => Date.parse(istanbulIso(item.days[group.day], group.start)) > now.getTime());
    return round ? round.days[group.day] : null;
  }

  function slotExtras(group) {
    const coach = String((group.coach || {}).name || "").trim();
    return Object.assign({}, coach ? { coach, coachDraft: !shownOnly([group.coach]).length } : {}, group.kids > 0 ? { kids: group.kids } : {});
  }

  function openSlots(data, offerId, now) {
    return shownOnly(data.groups)
      .filter((group) => group.offer === offerId && LISTED_STATUSES.indexOf(group.status) !== -1)
      .map((group) => Object.assign({ id: group.id, label: group.day + " " + group.start, day: group.day, start: group.start, firstLesson: firstLessonDay(data.startRounds, group, now), full: group.status === "dolu" }, slotExtras(group)))
      .filter((slot) => slot.firstLesson !== null);
  }

  function lessonCatalog(data, now) {
    return shownOnly(data.lessonOffers).map((offer) => {
      const level = data.groupLevels.find((item) => item.id === offer.level);
      const slots = openSlots(data, offer.id, now);
      return {
        id: offer.id,
        type: offer.type,
        name: offer.name || level.name,
        minAge: level.minAge,
        maxAge: level.maxAge,
        minutes: level.minutes,
        applyLevel: level.applyLevel,
        minSize: offer.minSize,
        maxSize: offer.maxSize,
        lessonsPerMonth: offer.lessonsPerMonth,
        monthlyKurus: offer.monthlyKurus,
        slots,
        days: offer.type === "ders" && !slots.length ? DAY_CHOICES : [],
        hasDetail: Boolean(offer.detail),
      };
    });
  }

  function firstStart(offers) {
    return offers.flatMap((offer) => offer.slots.map((slot) => slot.firstLesson)).sort()[0] || null;
  }

  function monthlyLessonKurus(offer) {
    return Math.round(offer.monthlyKurus / offer.lessonsPerMonth);
  }

  function lessonDetail(data, offerId, now) {
    const lesson = lessonCatalog(data, now).find((item) => item.id === offerId && item.hasDetail);
    if (!lesson) return null;
    const detail = data.lessonOffers.find((item) => item.id === offerId).detail;
    const free = lesson.slots.filter((slot) => !slot.full);
    const days = (free.length ? free : lesson.slots).map((slot) => slot.firstLesson).sort();
    return { lesson, detail, coach: shownOnly([detail.coach || {}]).map((item) => item.name)[0] || CLUB_COACH, firstLesson: days[0] || null };
  }

  function detailGaps(detail) {
    const topics = detail.topics || [];
    const example = detail.example || {};
    const gaps = [];
    if (!detail.who) gaps.push("kime");
    if (!(detail.before || []).length) gaps.push("on-sart");
    if (topics.length !== TOPICS_PER_LESSON || !topics.every((topic) => topic.title && topic.text)) gaps.push("konu");
    if (!example.fen || !example.question || !example.answer) gaps.push("ornek");
    if (!(detail.outcomes || []).length) gaps.push("kazanim");
    return gaps;
  }

  const PLAN_MONTHS = [1, 3, 6, 12];
  const LESSONS_PER_MONTH = 4;

  function curriculumGaps(data) {
    const plan = data.curriculumPlan;
    if (!plan.open) return [];
    const missing = data.groupLevels.filter((level) => {
      const outcomes = plan.outcomes[level.id] || [];
      return PLAN_MONTHS.some((months, index) => !outcomes[index] || outcomes[index].months !== months || !outcomes[index].text);
    }).map((level) => level.id + ": ay-sonu");
    if (data.curriculum.chapters.length + plan.later.length !== data.curriculum.total) missing.push("sonraki-bolumler");
    return missing.concat(data.curriculum.chapters.flatMap((chapter) => {
      const detail = plan.chapters.find((item) => item.no === chapter.no) || { lessons: [], months: 1 };
      const example = detail.example || {};
      const gaps = [];
      if (detail.lessons.length !== TOPICS_PER_LESSON * detail.months || !detail.lessons.every(Boolean)) gaps.push("konu");
      if (!example.fen || !example.question || !example.answer) gaps.push("ornek");
      if (!chapter.goal) gaps.push("kazanim");
      return gaps.map((gap) => "bolum-" + chapter.no + ": " + gap);
    }));
  }

  function lessonGaps(data, now) {
    return curriculumGaps(data).concat(shownOnly(data.lessonOffers).flatMap((offer) => {
      const level = data.groupLevels.find((item) => item.id === offer.level) || {};
      const groups = shownOnly(data.groups).filter((group) => group.offer === offer.id && LISTED_STATUSES.indexOf(group.status) !== -1);
      const gaps = offer.type === "ders" ? detailGaps(offer.detail || {}) : [];
      if (!level.minAge || !level.maxAge) gaps.push("yas");
      if (!level.minutes) gaps.push("dakika");
      if (!offer.monthlyKurus) gaps.push("fiyat");
      if (!groups.every((group) => data.startRounds.some((round) => round.days[group.day]))) gaps.push("tarih");
      if (offer.type === "mufredat" && !openSlots(data, offer.id, now).length) gaps.push("saat");
      return gaps.map((gap) => offer.id + ": " + gap);
    }));
  }

  function boardOf(fen) {
    return fen.split(" ")[0].split("/").flatMap((row, rowIndex) => row.replace(/\d/g, (count) => ".".repeat(Number(count))).split("").map((letter, column) => ({
      square: "abcdefgh"[column] + (8 - rowIndex),
      dark: (rowIndex + column) % 2 === 1,
      white: letter !== "." && letter === letter.toUpperCase(),
      piece: letter === "." ? null : letter.toLowerCase(),
    })));
  }

  function choiceOf(offer, slots, wish, times) {
    const name = offer.type === "ders" ? offer.name + " (kurs)" : offer.name;
    return { ok: true, choice: { offer: offer.id, product: offer.type, start: offer.name, times, slots, wish, text: name + " · " + (wish === NO_SLOT ? "uygun saat yok" : times), applyLevel: offer.applyLevel } };
  }

  function pickLesson(catalog, pick) {
    const offer = catalog.find((item) => item.id === (pick && pick.offer));
    if (!offer) return { ok: false, errors: ["seviye"] };
    const wanted = Array.isArray(pick.slots) ? pick.slots : [];
    if (offer.days.length) {
      const days = offer.days.filter((item) => wanted.indexOf(item.id) !== -1);
      if (!days.length) return { ok: false, errors: ["gun"] };
      return choiceOf(offer, days.map((item) => item.id), "gun", days.map((item) => item.label).join(", "));
    }
    const slots = offer.slots.filter((item) => wanted.indexOf(item.id) !== -1);
    const none = wanted.indexOf(NO_SLOT) !== -1;
    if (!none && !slots.length) return { ok: false, errors: ["saat"] };
    if (none) return choiceOf(offer, [NO_SLOT], NO_SLOT, "Uygun saat yok");
    const times = slots.map((item) => item.label + (item.full ? " (dolu, haber bekliyor)" : "")).join(", ");
    return choiceOf(offer, slots.map((item) => item.id), slots.every((item) => item.full) ? "sira" : "yer", times);
  }

  const WEEK = ["Cumartesi", "Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"];

  function timetable(catalog) {
    const all = catalog.flatMap((offer) => offer.slots.map((slot) => Object.assign({}, slot, { offer: offer.id, name: offer.name, minAge: offer.minAge, maxAge: offer.maxAge, minutes: offer.minutes })));
    return WEEK.map((day) => ({ day, slots: all.filter((slot) => slot.day === day).sort((a, b) => a.start.localeCompare(b.start)) })).filter((item) => item.slots.length);
  }

  function pickOffer(catalog, pick, id) {
    if (!id || id === pick.offer) return pick;
    const offer = catalog.find((item) => item.id === id);
    const keepsNone = !pick.offer && offer && !offer.days.length && pick.slots.indexOf(NO_SLOT) !== -1;
    return { offer: id, slots: keepsNone ? [NO_SLOT] : [] };
  }

  function shortName(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return parts.join("");
    return parts.slice(0, -1).map((part) => part.charAt(0) + ".").join(" ") + " " + parts[parts.length - 1];
  }

  const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost|.+\.test)$/;

  function draftsOn(place) {
    const host = String((place && place.hostname) || "");
    const off = /[?&]taslak=0(&|$)/.test(String((place && place.search) || ""));
    return LOCAL_HOST.test(host) && !off;
  }

  function shownFaq(home, drafts) {
    return ((home && home.faq) || []).filter((item) => item.shown && item.question && item.answer && (drafts || !item.draft));
  }

  function proof(club, drafts) {
    const open = drafts || !(club && club.proofDraft);
    const wins = open ? ((club && club.wins) || []).filter(Boolean) : [];
    const quotes = open ? ((club && club.quotes) || []).filter((item) => item && item.text && item.by) : [];
    return { wins, quotes, any: wins.length + quotes.length > 0 };
  }

  function slotCoach(slot, drafts) {
    if (!slot || !slot.coach) return "";
    return drafts || !slot.coachDraft ? slot.coach : "";
  }

  function guaranteeLine(home, drafts) {
    const line = home && home.guarantee;
    if (!line || !line.shown || !line.text) return "";
    return drafts || !line.draft ? line.text : "";
  }

  const COACH_WINS = 3;

  function coachFile(coach) {
    const part = (label, value, text, sample) => ({ label, text: value ? text : sample, sample: !value });
    const wins = (coach.wins || []).filter(Boolean).slice(0, COACH_WINS);
    const file = {
      facts: [
        part("Deneyim", coach.years, coach.years + " yıl deneyim", "__ yıl deneyim"),
        part("Unvan ya da puan", coach.rank, coach.rank, "Unvan ya da puan"),
        part("Seviye", coach.levels, "Seviye: " + coach.levels, "Seviye: __"),
      ],
      line: part("Kısaca", coach.line, coach.line, "Tek cümle: nasıl ders verir"),
      wins: wins.length ? wins.map((text) => part("Başarılar", text, text, "")) : Array.from({ length: COACH_WINS }, () => part("Başarılar", "", "", "Yıl, turnuva, derece")),
      education: part("Eğitim", coach.education, coach.education, "Okul, bölüm"),
    };
    const missing = file.facts.concat(file.line, file.wins, file.education).filter((item) => item.sample).map((item) => item.label);
    return Object.assign(file, { missing: [...new Set(missing)] });
  }

  const KEPT_APPLICATIONS = 8;

  function keptApplications(session, added) {
    const kept = session.applications || (session.application ? [session.application] : []);
    return (added ? [added].concat(kept) : kept).slice(0, KEPT_APPLICATIONS);
  }

  function trustLines(club) {
    return (club.trust || []).map((line) => (typeof line === "string" ? line : line.approved ? line.text : line.until)).filter(Boolean);
  }

  const DAY = 24 * 60 * 60 * 1000;
  const TURKEY_OFFSET = 3 * 60 * 60 * 1000;

  function enrollmentOpen(period, now) {
    const today = new Date(now.getTime() + TURKEY_OFFSET).toISOString().slice(0, 10);
    const { opensAt, closesAt } = period || {};
    return !(opensAt && today < opensAt) && !(closesAt && today > closesAt);
  }

  function callOverdue(arrivedAt, now) {
    let deadline = Date.parse(arrivedAt);
    if (!Number.isFinite(deadline)) return false;
    let weekday;
    do {
      deadline += DAY;
      weekday = new Date(deadline + TURKEY_OFFSET).getUTCDay();
    } while (weekday === 0 || weekday === 6);
    return now.getTime() > deadline;
  }

  function clubAlerts(data, now) {
    const time = now.getTime();
    const list = [];
    const add = (tab, key, title, text) => list.push({ tab, key, title, text });
    const coachOf = (group) => data.coaches.find((coach) => coach.groups.indexOf(group) !== -1);
    data.calls.filter((call) => ["kabul", "vazgecti"].indexOf(call.result) === -1 && callOverdue(call.arrivedAt, now)).forEach((call) => add("basvurular", call.id, (call.child || "Adsız") + ": velisini arayın", "Başvurudan sonra bir iş günü geçti"));
    data.students.filter((child) => child.taken > 0 && !child.paid).forEach((child) => add("ogrenciler", child.id, child.name + ": ödemesini isteyin", child.taken + " ders aldı, ödeme işaretli değil"));
    data.lessons.filter((lesson) => lesson.status === "planlandi" && lesson.children.length).forEach((lesson) => {
      const start = Date.parse(lesson.startsAt);
      const coach = coachOf(lesson.group);
      if (!coach) return;
      if (Date.parse(lesson.endsAt) <= time) add("antrenorler", coach.email, coach.name + ": ders notu eksik", lesson.group);
      else if (start - time <= DAY && !lesson.link) add("antrenorler", coach.email, coach.name + ": ders linki eksik", lesson.group);
    });
    data.groups.filter((group) => group.taken > 0 && !coachOf(group.name)).forEach((group) => add("antrenorler", "yeni", group.name, "Bu grubun antrenörü yok"));
    data.students.filter((child) => child.total > 0 && child.total - child.taken <= 1).forEach((child) => add("ogrenciler", child.id, child.name + ": devam edecek mi, sorun", child.total === child.taken ? "Dersleri bitti" : "Son dersi kaldı"));
    return list;
  }

  function coachHasDetail(coach) {
    return Boolean(coach.levels || coach.line || (coach.wins || []).filter(Boolean).length || coach.education);
  }

  function draftList(data) {
    const home = data.home || {};
    const club = data.club || {};
    const list = [];
    if (home.guarantee && home.guarantee.shown && home.guarantee.draft) list.push("Güvence satırı");
    (club.counters || []).filter((item) => !item.approved).forEach((item) => list.push("Kulüp sayısı: " + item.value + " " + item.label));
    (home.faq || []).filter((item) => item.shown && item.draft).forEach((item) => list.push("Sık sorulan: " + item.question));
    if (club.proofDraft && ((club.wins || []).length || (club.quotes || []).length)) list.push("Kulüp başarıları ve veli sözleri");
    if ((data.groups || []).some((group) => group.coach && !shownOnly([group.coach]).length)) list.push("Saat kutusundaki antrenör adları");
    if (data.coachDetails && data.coachDetails.open) {
      shownOnly(data.coaches || []).forEach((coach) => {
        const missing = coachFile(coach).missing;
        if (missing.length) list.push("Antrenör kartı, " + coach.name + ": " + missing.join(", "));
      });
    }
    return list;
  }

  function pickSlot(catalog, pick, id, on) {
    const now = { offer: (pick && pick.offer) || null, slots: Array.isArray(pick && pick.slots) ? pick.slots : [] };
    if (id === NO_SLOT) return { offer: now.offer, slots: toggleSlot(now.slots, id, on) };
    const owner = catalog.find((offer) => offer.id === now.offer && offer.days.some((day) => day.id === id)) || catalog.find((offer) => offer.slots.some((slot) => slot.id === id));
    if (!owner) return now;
    if (owner.id !== now.offer) return on ? { offer: owner.id, slots: [id] } : now;
    return { offer: owner.id, slots: toggleSlot(now.slots, id, on) };
  }

  function toggleSlot(slots, id, on) {
    const kept = (slots || []).filter((item) => item !== id && item !== NO_SLOT);
    if (!on) return kept;
    return id === NO_SLOT ? [NO_SLOT] : kept.concat([id]);
  }

  function lessonPrice(catalog, offerId) {
    const chosen = catalog.find((item) => item.id === offerId);
    if (chosen) return chosen;
    return catalog.length && catalog.every((item) => item.monthlyKurus === catalog[0].monthlyKurus && item.lessonsPerMonth === catalog[0].lessonsPerMonth) ? catalog[0] : null;
  }

  function applyBirthYears(now) {
    const year = now.getUTCFullYear();
    const years = [];
    for (let age = APPLY_MIN_AGE; age <= APPLY_MAX_AGE; age += 1) years.push(year - age);
    return years;
  }

  function checkChild(fields, now) {
    const childName = String(fields.childName || "").trim().slice(0, APPLY_MAX_CHILD);
    const birthYear = Number(fields.birthYear);
    const errors = [];
    if (childName.length < MIN_NAME) errors.push("cocuk");
    if (applyBirthYears(now).indexOf(birthYear) === -1) errors.push("dogum");
    if (!fields.childConsent) errors.push("onay");
    if (errors.length) return { ok: false, errors };
    return { ok: true, child: { childName, birthYear, consentVersion: String(fields.childConsent) } };
  }

  function checkApplication(fields, now) {
    const child = checkChild(fields, now);
    const name = String(fields.name || "").trim().slice(0, APPLY_MAX_NAME);
    const phone = normalizePhone(fields.phone);
    const email = String(fields.email || "").trim().toLowerCase();
    const level = String(fields.level || "");
    const format = String(fields.format || "");
    const errors = child.ok ? [] : child.errors.slice();
    if (name.length < MIN_NAME) errors.push("ad");
    if (!phone) errors.push("telefon");
    if (email.length > APPLY_MAX_EMAIL || !APPLY_EMAIL.test(email)) errors.push("eposta");
    if (APPLY_LEVELS.indexOf(level) === -1) errors.push("seviye");
    if (APPLY_FORMATS.indexOf(format) === -1) errors.push("tur");
    if (errors.length) return { ok: false, errors };
    const callTime = APPLY_CALL_TIMES.indexOf(fields.callTime) === -1 ? "" : fields.callTime;
    const group = format === "grup" ? String(fields.group || "").slice(0, APPLY_MAX_GROUP) : "";
    const path = APPLY_PATHS.indexOf(fields.path) === -1 ? "" : fields.path;
    const callDay = APPLY_CALL_DAYS.indexOf(fields.callDay) === -1 ? {} : { callDay: fields.callDay };
    const product = APPLY_PRODUCTS.indexOf(fields.product) === -1 ? "" : fields.product;
    const start = String(fields.start || "").slice(0, APPLY_MAX_NAME);
    const times = String(fields.times || "").slice(0, APPLY_MAX_GROUP);
    return { ok: true, application: Object.assign({ childName: child.child.childName, birthYear: child.child.birthYear, consentVersion: child.child.consentVersion, whatsapp: fields.whatsappConsent ? "evet" : "", name, phone, email, callTime, level, format, group, product, start, times, path, createdAt: now.toISOString() }, callDay) };
  }

  function applyStart(catalog, session) {
    if (session.format === "birebir") return { ok: true, format: "birebir", level: session.profile ? levelFromTest(session.profile) : "bilmiyorum", path: "birebir", text: "Bire bir ders", offer: null, product: "birebir", start: "", times: "" };
    const picked = pickLesson(catalog, session.choice);
    if (!picked.ok) return { ok: false };
    return { ok: true, format: "grup", level: picked.choice.applyLevel, path: picked.choice.wish, text: picked.choice.text, offer: picked.choice.offer, product: picked.choice.product, start: picked.choice.start, times: picked.choice.times };
  }

  function levelFromTest(profile) {
    return START_LEVELS[startLevel(profile)];
  }

  function siblingForm(application) {
    return Object.assign({ name: application.name, phone: formatPhone(application.phone), email: application.email, callTime: application.callTime }, application.callDay ? { callDay: application.callDay } : {});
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
    return { level, correct, total: asked.length, weakAreas: AREAS.filter((area) => wrong.has(area)), path: walk.path, passed: walk.passed };
  }

  const START_LEVELS = { yeni: "hic", taslar: "taslar", oyun: "oyun" };

  function startLevel(profile) {
    if (profile.path === "hic") return "yeni";
    const passed = profile.passed || (profile.level === "baslangic" ? [] : [profile.level]);
    if (!passed.length) return "yeni";
    return passed[passed.length - 1] === "baslangic" ? "taslar" : "oyun";
  }

  function earlyAccess(values) {
    const email = String((values && values.email) || "").trim();
    if (email.length > APPLY_MAX_EMAIL || !APPLY_EMAIL.test(email)) return { ok: false, errors: ["eposta"] };
    return { ok: true, request: { path: "piyon", email } };
  }

  function testNote(profile, levels) {
    const level = levels.find((item) => item.id === startLevel(profile));
    return level.name + (profile.path === "hic" ? "" : ", " + profile.correct + "/" + profile.total);
  }

  function quizPath(quiz, answers) {
    const questions = quiz.filter((question) => question.step === "veli");
    const walk = levelWalk(quiz, answers);
    if (walk.next === "veli" || walk.path === "hic") return { questions, done: walk.next === null };
    const open = walk.next ? [walk.next] : [];
    walk.asked.concat(open).forEach((step) => {
      quiz.filter((question) => question.step === step).forEach((question) => questions.push(question));
    });
    return { questions, done: walk.next === null };
  }

  function storeLink(href) {
    return /^https:\/\/apps\.apple\.com\/[^\s]+$/.test(String(href || "")) ? href : null;
  }

  function curriculumRoad(curriculum, plan) {
    const stops = curriculum.road.stops.map((item, index) => {
      const no = index + 1;
      const chapter = curriculum.chapters.find((one) => one.no === no);
      const detail = plan.chapters.find((one) => one.no === no);
      return Object.assign({ no, title: chapter ? chapter.title : plan.later[no - curriculum.chapters.length - 1], lessons: detail ? detail.lessons.length : 0, topics: detail ? detail.lessons : item.tags, example: detail ? detail.example : null }, item, { goal: chapter ? chapter.goal : "" });
    });
    return { stops, courses: curriculum.road.courses, milestones: curriculum.road.milestones };
  }

  function curriculumPath(curriculum, plan, level) {
    let month = 1;
    const chapters = curriculum.chapters.filter((chapter) => chapter.no >= level.startChapter).map((chapter) => {
      const detail = plan.chapters.find((item) => item.no === chapter.no);
      const from = month;
      month += detail.months;
      return Object.assign({}, chapter, detail, { from, to: month - 1 });
    });
    const first = curriculum.chapters.length + 1;
    return { chapters, later: plan.later.map((title, index) => ({ no: first + index, title })), outcomes: plan.outcomes[level.id] };
  }

  function packMonths(packages, sale) {
    return sale.type === "ders" ? packages.months.filter((months) => months === 1) : packages.months;
  }

  function packBoxes(packages, prices, sale, outcomes) {
    const month = prices.total(sale.format, LESSONS_PER_MONTH);
    return packMonths(packages, sale).map((months) => {
      const lessons = months * LESSONS_PER_MONTH;
      const total = prices.total(sale.format, lessons);
      const outcome = outcomes.find((item) => item.months === months);
      return { months, lessons, total, monthly: months === 1 ? null : Math.round(total / months), saved: month * months - total, outcome: outcome ? outcome.text : "" };
    }).filter((box) => box.total !== null);
  }

  function planOffer(offers, session) {
    const byId = (id) => offers.find((offer) => offer.id === id);
    const tested = session.levelProfile ? levelFromTest(session.levelProfile) : null;
    return byId(session.planOffer) || byId((session.applyDraft || {}).offer) || offers.find((offer) => offer.applyLevel === tested) || offers[0];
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
    startLevel,
    earlyAccess,
    testNote,
    quizPath,
    curriculumPath,
    curriculumRoad,
    planOffer,
    packMonths,
    packBoxes,
    storeLink,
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
    APPLY_CALL_TIMES,
    APPLY_CALL_DAYS,
    APPLY_MAX_CHILD,
    APPLY_MAX_EMAIL,
    APPLY_MAX_NAME,
    checkChild,
    applyStart,
    siblingForm,
    applyBirthYears,
    NO_SLOT,
    shownOnly,
    lessonCatalog,
    lessonDetail,
    lessonGaps,
    boardOf,
    DAY_CHOICES,
    CLUB_COACH,
    pickLesson,
    timetable,
    pickOffer,
    shownFaq,
    draftsOn,
    slotCoach,
    guaranteeLine,
    monthlyLessonKurus,
    firstStart,
    draftList,
    coachFile,
    coachHasDetail,
    enrollmentOpen,
    callOverdue,
    clubAlerts,
    trustLines,
    keptApplications,
    shortName,
    proof,
    pickSlot,
    toggleSlot,
    lessonPrice,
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

;
globalThis.App = globalThis.App || {};

globalThis.App.data = (function () {
  const SCHEMA = 8;

  const club = {
    name: "Deneyim Satranç Spor Kulübü",
    since: 2006,
    city: "Bursa",
    wins: [],
    quotes: [],
    trust: [
      "Gençlik ve Spor Bakanlığı tesis ruhsatı",
      "Satranç Federasyonu faaliyet belgesi",
      { text: "Milli Takım antrenörü ve 4 usta unvanlı antrenör", until: "Milli Takım antrenörü", approved: false },
      "Birinci Lig'de takım",
      "12 ve 18 yaş altında Bursa şampiyonlukları",
    ],
    trustIcons: ["tesis", "belge", "milli", "lig", "tac"],
    headline: "20 yıldır Bursa'dayız",
    aim: "Zeki, çevik ve ahlaklı sporcular yetiştirmek",
    counters: [
      { value: "20 yıl", label: "2006'dan beri", badge: "kalkan", piece: "king", approved: true },
      { value: "1.071+", label: "aktif sporcu", badge: "altigen", piece: "pawn", approved: true },
      { value: "34", label: "milli sporcu", badge: "madalya", piece: "queen", approved: true },
      { value: "16", label: "antrenör", badge: "yildiz", piece: "knight", approved: true },
      { value: "2.000+", label: "Instagram takipçisi", badge: "altigen", piece: "rook", approved: false },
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
      { id: "h1", name: "Ceferli Babek", title: "Usta adayı (CM), antrenör", years: 8, photo: "img/kadro/1786282797347_zhs5tw.jpeg", meetUrl: "https://meet.google.com/ornek-babek" },
      { id: "h2", name: "Mustafa Yelken", title: "Usta adayı (CM), antrenör", years: 9, photo: "img/kadro/1786281963693_5y61ea.jpeg", meetUrl: "https://meet.google.com/ornek-yelken" },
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
    lead: "Dersten sonra evde satranç.",
    about: "Deneyim Satranç ekibinin hazırladığı satranç oyununu deneyin.",
    hero: "img/piyon/karakter/piyon.png",
    tags: ["Erken erişim"],
    shot: { src: "media/piyon.jpg", alt: "Piyon oyunundan görüntü: taç takmış Piyon karakteri satranç tahtasında" },
    highlights: ["Yapay zekâ destekli bölümler", "Öğrenimi takip edin", "Öğrenmeyi eğlenceli hale getirin"],
    appStoreHref: "",
    android: "Android'de henüz yok.",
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
    { id: "yas", step: "veli", text: "Çocuğunuz kaç yaşında?", options: [["5-7", "5-7 yaş"], ["8-10", "8-10 yaş"], ["11+", "11 yaş ve üstü"]] },
    { id: "oyun", step: "veli", text: "Çocuğunuz satrançta nerede?", options: [["hic", "Hiç oynamadı"], ["biraz", "Taşların nasıl gittiğini biliyor"], ["kulup", "Baştan sona oyun oynuyor"]] },
    { id: "b1", step: "baslangic", area: "taktik", text: "Beyaz at hangi siyah taşı alabilir?", fen: "7k/8/3br3/3p4/3N4/8/8/7K w - - 0 1", options: [["a", "Kale"], ["b", "Fil"], ["c", "Piyon"], ["d", "Hiçbiri"]], answer: "a" },
    { id: "b2", step: "baslangic", area: "taktik", text: "Beyaz fil hangi siyah taşı alabilir?", fen: "7k/2r5/8/4p1n1/8/8/8/2B4K w - - 0 1", options: [["a", "Kale"], ["b", "At"], ["c", "Piyon"], ["d", "Hiçbiri"]], answer: "b" },
    { id: "b3", step: "baslangic", area: "taktik", text: "Beyaz piyon hangi siyah taşı alabilir?", fen: "7k/8/8/3nb3/4P3/8/8/7K w - - 0 1", options: [["a", "At"], ["b", "Fil"], ["c", "İkisini de"], ["d", "Hiçbirini"]], answer: "a" },
    { id: "o1", step: "orta", area: "oyunsonu", text: "Sıra siyahta. Ne oldu?", fen: "7k/8/6Q1/8/8/8/8/6K1 b - - 0 1", options: [["a", "Mat, siyah kaybetti"], ["b", "Pat, berabere"], ["c", "Oyun sürüyor"]], answer: "b" },
    { id: "o2", step: "orta", area: "hesaplama", text: "Beyaz vezir hangi taşı alırsa geri alınmaz?", fen: "r5k1/5ppp/3p4/2b4n/8/4B3/PPP2PPP/3Q2K1 w - - 0 1", options: [["a", "At"], ["b", "Fil"], ["c", "Ortadaki piyon"], ["d", "Kale"]], answer: "a" },
    { id: "o3", step: "orta", area: "hesaplama", text: "Beyaz tek hamlede mat eder. Hangi taşla?", fen: "6k1/5ppp/8/6N1/8/3B4/5PPP/4R1K1 w - - 0 1", options: [["a", "Kale"], ["b", "Fil"], ["c", "At"], ["d", "Şah"]], answer: "a" },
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
    levelName: "Başlangıç",
    day: "Cumartesi",
    start: "10:00",
    end: "10:40",
    minutes: 40,
    minSize: 2,
    maxSize: 4,
    monthlyKurus: 450000,
    lessonsPerMonth: 4,
    coach: "Deneyim Satranç antrenörü",
    firstMonth: ["Tahta ve taşların adı", "Piyon", "Kale", "Fil"],
    firstMonthGoal: "Ay sonunda tahtayı tanır, piyon, kale ve fille oynar.",
  };

  const groupLevels = [
    { id: "yeni", name: "Başlangıç", outcome: "Kuralları bilir, bir oyunu baştan sona oynar.", who: "Hiç oynamadı, taşları yeni tanıyacak", minAge: 5, maxAge: 7, minutes: 40, applyLevel: "hic", answer: "Hiç oynamadı", startChapter: 1 },
    { id: "taslar", name: "Orta", outcome: "Taşını korur, tam oyun oynar, öndeyken mat etmeyi dener.", who: "Taşların nasıl gittiğini biliyor", minAge: 6, maxAge: 9, minutes: 50, applyLevel: "taslar", answer: "Taşları tanıyor", startChapter: 2 },
    { id: "oyun", name: "İleri", outcome: "Öndeyken mat etmeyi bilir, çatal ve açmazı oyunda arar.", who: "Kuralları biliyor, oyunu bitirebiliyor", minAge: 7, maxAge: 10, minutes: 50, applyLevel: "oyun", answer: "Oyun oynuyor", startChapter: 5 },
  ];

  const home = {
    startShown: false,
    title: "Çocuklar için online satranç",
    facts: [
      { icon: "live", value: "Canlı" },
      { icon: "group", value: "" },
      { icon: "note", value: "Ders notu" },
    ],
    test: { title: "Ücretsiz seviye testi", note: "Emin değilseniz buradan başlayın" },
    payNote: "Şimdi ödeme yok.",
    how: [
      { title: "Başvurun", short: "2 dakika", text: "Formu doldurursunuz. Şimdi ödeme yok." },
      { title: "Tanışın", short: "10 dk, ücretsiz", text: "Antrenör bir iş günü içinde arar. Saati birlikte seçersiniz." },
      { title: "Başlayın", short: "Canlı ders", text: "Ödeme bağlantınız WhatsApp'tan gelir. Ödersiniz, ders başlar." },
    ],
    monthApproved: false,
    guarantee: { shown: false, text: "" },
    video: { src: "", poster: "", title: "Örnek dersten bir bölüm" },
    faq: [
      { shown: true, question: "Çocuğum hiç bilmiyor, olur mu?", answer: "Olur. 5-7 yaş için başlangıç grubumuz var. Daha büyükse uygun dersi antrenör söyler." },
      { shown: true, question: "Grupta kaç çocuk var?", answer: "En çok 4. Gruba başka çocuk gelmezse de ders aynı ücretle yapılır." },
      { shown: true, question: "Bir ders ne kadar sürer?", answer: "Başlangıç grubu 40 dakika, diğerleri 50 dakika." },
      { shown: true, question: "Derse hangi cihazla girilir?", answer: "Bilgisayar, tablet ya da telefonla. Kamera ve mikrofon yeterli." },
      { shown: true, question: "Ne öğrendiğini nereden bileceğim?", answer: "Her dersten sonra aynı gün WhatsApp'tan yazarız." },
      { shown: true, question: "Ne zaman ödeyeceğim?", answer: "Şimdi değil. Antrenörle konuşup saati seçtikten sonra." },
      { shown: true, question: "Kaç yaş için?", answer: "5-10 yaş. Yaş yol gösterir, uygun grubu antrenör söyler." },
    ],
    formats: [
      { id: "grup", name: "Grup dersi", who: "Birlikte öğrenmek isteyene", say: "Küçük grupta, birlikte öğrenir.", points: ["En çok 4 çocuk, hepsi aynı seviyede", "Hazır saatlerden size uyanı seçersiniz", "Her hafta aynı gün, aynı saat"] },
      { id: "birebir", name: "Bire bir ders", who: "Özel ilgi isteyene", say: "Antrenörün bütün ilgisi çocuğunuzda.", points: ["Ders çocuğunuzun hızında ilerler", "Örnekler onun seviyesine göre seçilir", "Gün ve saati antrenörle belirlersiniz"] },
    ],
    question: "Çocuğunuz satrançta nerede?",
    art: "img/piyon/karakter/piyon.png",
  };

  const curriculum = {
    approved: true,
    quizApproved: false,
    stages: [
      { title: "Oyunu öğrenir", learns: "Taşlar, kurallar, taşını korumak, oyunu kazanarak bitirmek", goal: "Baştan sona yardımsız oyun oynar" },
      { title: "Fırsatı görür", learns: "Rakibin açığından taş kazanmak, iki hamlede mat", goal: "İlk turnuvasına hazır olur" },
      { title: "Plan kurar", learns: "Tahtada kimin iyi durumda olduğunu anlamak", goal: "Planını kendi sözüyle anlatır" },
      { title: "Kendi oyununu inceler", learns: "Hamleden önce birkaç hamle ilerisini düşünmek", goal: "Hatasını ve daha iyi hamleyi bulur" },
    ],
    notes: [
      "Yeni başlayanın ilk ayı: tahta, piyon, kale ve fil. Diğer taşlar ikinci ayda.",
      "Her bölümün sonunda antrenör kısa bir kontrol yapar.",
      "Her çocuğun hızı farklıdır. Basamakların süresi çocuğa göre değişir.",
      "Evde oynanan oyunlar ilerlemeyi destekler.",
    ],
    steps: [
      { title: "Seviye tespiti yapılır", text: "Kısa bir testle ya da antrenörle görüşerek." },
      { title: "Müfredat ve konular eşleştirilir", text: "Çocuğunuz bildiği yerden başlar." },
      { title: "Seviyesi takip edilir", text: "Müfredata ve derslerdeki performansına göre." },
    ],
    road: {
      courses: [
        { from: 1, to: 6, name: "Oyunu öğrenir", goal: "Baştan sona yardımsız oyun oynar", adds: "Taşlar, kurallar, temel matlar", tone: "yesil" },
        { from: 7, to: 12, name: "Fırsatı görür", goal: "İlk turnuvasına hazırlanır", adds: "Taş kazanmak, iki hamlede mat", tone: "sari" },
        { from: 13, to: 18, name: "Plan kurar", goal: "Planını kendi sözüyle anlatır", adds: "Kimin iyi durumda olduğunu anlamak", tone: "mor" },
        { from: 19, to: 24, name: "Kendi oyununu inceler", goal: "Hatasını ve daha iyi hamleyi bulur", adds: "Birkaç hamle ilerisini düşünmek", tone: "gece" },
      ],
      stops: [
        { name: "Tahta ve taşlar", tags: ["Altı taş", "Diziliş"] },
        { name: "Al ve koru", tags: ["Taşını koru", "Taşların değeri"] },
        { name: "Şah ve mat", tags: ["Şah çekmek", "Tek hamlede mat"] },
        { name: "Özel kurallar", tags: ["Rok", "Terfi", "Pat"], terms: ["Rok: şah ile kalenin aynı hamlede oynadığı, şahı güvene alan özel hamle.", "Terfi: son sıraya varan piyon vezir, kale, fil ya da at olur.", "Pat: şah tehdit altında değil ama oynayacak hamle yok. Oyun berabere."] },
        { name: "Kazandıran matlar", tags: ["Vezirle mat", "Çoban matı"] },
        { name: "Oyuna iyi başlamak", tags: ["Şahı güvene almak"], terms: ["Küçük yaşta yalnız kare adı ve saate basmak yeter."] },
        { name: "Çatal", tags: ["Vezirle çatal", "Atla çatal"], terms: ["Çatal: tek taşla iki hedefe birden saldırmak."] },
        { name: "Açmaz ve şiş", tags: ["Açmazdan kurtulmak"], terms: ["Açmaz: taş çekilirse arkasındaki daha değerli taş açıkta kalır. Arkadaki şahsa taş o çizgiden çıkamaz.", "Şiş: öndeki değerli taş kaçınca arkasındaki alınabilir."] },
        { name: "Savunmayı bozmak", tags: ["Koruyanı yok etmek"] },
        { name: "İki hamlede mat", tags: ["Mat kalıpları"] },
        { name: "Piyon oyunsonu", tags: ["Kazanır mı, berabere mi"], terms: ["Opozisyon: iki şahın, arada tek kare kalacak şekilde karşı karşıya durması."] },
        { name: "İlk turnuva", tags: ["Kurallar", "Uzun oyun"] },
        { name: "Saptırma ve çekme", tags: ["Saptırma", "Çekme", "Engelleme"] },
        { name: "Son sıra zayıflığı", tags: ["Sürekli şah"] },
        { name: "Plan kurmak", tags: ["Oyun ortası"] },
        { name: "Piyon yapıları", tags: [] },
        { name: "Mat ve feda", tags: ["Tipik matlar", "Feda"] },
        { name: "Konum değerlendirmek", tags: [] },
        { name: "Hamle hesabı", tags: ["Aday hamleler"] },
        { name: "Açılışlar 1", tags: ["Açık oyunlar"] },
        { name: "Açılışlar 2", tags: ["Yarı açık oyunlar", "Kapalı oyunlar"] },
        { name: "Güçlü kare", tags: ["İyi fil", "Kötü fil"] },
        { name: "Şaha saldırı", tags: [] },
        { name: "Oyunsonu ve analiz", tags: ["Oyunsonu ilkeleri", "Oyun analizi"] },
      ],
      milestones: [
        { after: 4, name: "İlk tam oyunum", text: "Bir oyunu yardımsız bitirir.", art: "tay" },
        { after: 6, name: "Oyunu öğrendim", text: "Amaçla başlar, öndeyken mat etmeyi bilir.", art: "fil" },
        { after: 12, name: "Oyunumu yazıyorum", text: "Oyununu yazar, hatasını arar.", art: "kale" },
        { after: 18, name: "Planım var", text: "Planını kendi sözüyle anlatır.", art: "vezir" },
        { after: 24, name: "Kendi oyunumu inceliyorum", text: "Hatasını ve daha iyi hamleyi bulur.", art: "sah" },
      ],
    },
    total: 24,
    chapters: [
      { no: 1, title: "Tahta ve taşlar", goal: "Taşları dizer, altı taşı yürütür." },
      { no: 2, title: "Taş almak ve korumak", goal: "Taşını kurtarır, değişimi sayar." },
      { no: 3, title: "Şah ve mat", goal: "Şah ile matı ayırır, tek hamlede mat bulur." },
      { no: 4, title: "Özel kurallar", goal: "Temel kuralları bilir, oyununu bitirir." },
      { no: 5, title: "Kazandıran matlar", goal: "Öndeyken mat etmeyi bilir." },
      { no: 6, title: "Oyuna iyi başlamak", goal: "İlk 10 hamleyi amaçla oynar." },
      { no: 7, title: "Çatal", goal: "Çatalı bulur, rakibin çatal tehdidini de söyler." },
      { no: 8, title: "Açmaz ve şiş", goal: "Açmaz ile şişi ayırır." },
      { no: 9, title: "Savunmayı bozmak", goal: "İki hamlelik kazancı anlatır." },
      { no: 10, title: "İki hamlede mat", goal: "İki hamlede mat bulur." },
      { no: 11, title: "Piyon oyunsonu", goal: "Oyun kazanılır mı, berabere mi, sebebiyle söyler." },
      { no: 12, title: "İlk turnuva", goal: "Oyununu yazar, bir hatasını bulur." },
    ],
  };

  const packages = {
    open: false,
    privatePriceApproved: true,
    months: [1, 3, 6, 12],
    art: { 1: "piyon", 3: "tay", 6: "kale", 12: "vezir" },
  };

  const privateLesson = { open: true };

  const curriculumPlan = {
    open: false,
    chapters: [
      { no: 1, months: 2, lessons: ["Tahta, kareler, taşların adı", "Piyon ve terfi", "Kale", "Fil", "Vezir", "At", "Şah ve tam diziliş", "Hepsi birlikte, tekrar ve kontrol"], example: { fen: "k7/8/8/3pp3/4P3/8/8/7K w - - 0 1", question: "Beyaz piyon hangi taşı alabilir?", answer: "d5'teki piyonu (exd5). e5 önünde durur, onu alamaz." } },
      { no: 2, months: 1, lessons: ["Tehdit ve bedava taş", "Kaç, koru, araya gir, al", "Taşların değeri", "Kârlı ve zararlı değişim"], example: { fen: "r5k1/5ppp/3p4/2b4n/8/4B3/PPP2PPP/3Q2K1 w - - 0 1", question: "Hangi siyah taş bedava? Hangisi korumalı?", answer: "h5'teki at bedava (Vxh5). c5'teki fili d6 piyonu koruyor." } },
      { no: 3, months: 1, lessons: ["Şah çekmek", "Şahtan kurtulmak", "Mat nedir", "Tek hamlede mat"], example: { fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", question: "Tek hamlede mat.", answer: "Ke8#." } },
      { no: 4, months: 1, lessons: ["Rok", "Terfi, geçerken alma", "Pat ve beraberlik", "İlk yardımsız oyun"], example: { fen: "7k/8/6Q1/8/8/8/8/6K1 b - - 0 1", question: "Sıra siyahta. Mat mı, pat mı?", answer: "Pat. Şaha vuran yok, gidecek kare de yok." } },
      { no: 5, months: 1, lessons: ["Merdiven matı", "Şah ve vezirle mat", "Koridor matı", "Çoban matı ve savunması"], example: { fen: "7k/1Q6/5K2/8/8/8/8/8 w - - 0 1", question: "Tek hamlede mat. Bir de tuzak hamleyi bul.", answer: "Vg7#. Tuzak: Vf7 pat olur." } },
      { no: 6, months: 1, lessons: ["Merkez", "Taşları çıkarmak", "Şahı güvene almak", "Yazmak ve saat"], example: { fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", question: "Af3 mü, Ah3 mü? Hangisi merkeze bakar?", answer: "Af3. d4 ve e5'e bakar. Ah3 hiçbir merkez karesine bakmaz." } },
      { no: 7, months: 1, lessons: ["Korumasız taş", "Vezirle çatal", "Atla çatal", "Diğer taşlarla çatal, savunma"], example: { fen: "2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1", question: "Beyaz at tek hamlede şaha ve vezire birden nasıl saldırır?", answer: "1. Ae7+. Şah kaçar, at veziri alır: 1... Şf8 2. Axc8." } },
      { no: 8, months: 1, lessons: ["Açmaz", "Açmazdaki taşa saldırmak", "Şiş", "Açmazdan kurtulmak, karışık soru"], example: { fen: "4k3/3q1ppp/8/8/8/2N5/5PPP/5BK1 w - - 0 1", question: "Beyaz hangi hamleyle siyah veziri kazanır?", answer: "1. Fb5. Vezir çizgiden çıkamaz. En iyisi 1... Vxb5 2. Axb5, beyaz fil verip vezir alır." } },
      { no: 9, months: 1, lessons: ["Koruyanı yok etmek", "Açarak saldırı", "Tehdide savunma", "İki fikri birleştirmek"], example: { fen: "6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1", question: "Siyah fil korunuyor. Beyaz onu nasıl kazanır?", answer: "1. Fxf6. Koruyan at gider. 1... gxf6 2. Kxd5. Hemen 1. Kxd5 yanlış, çünkü 1... Axd5." } },
      { no: 10, months: 1, lessons: ["Şah çekerek", "Sessiz hamleyle", "Mat kalıpları", "Şah ve kaleyle mat"], example: { fen: "r2r2k1/5ppp/8/8/3Q4/8/5PPP/3R2K1 w - - 0 1", question: "Beyaz iki hamlede mat eder. İlk hamle ne?", answer: "1. Vxd8+ Kxd8 2. Kxd8#. Siyah şahı kendi piyonları kapatıyor." } },
      { no: 11, months: 1, lessons: ["Geçer piyon ve kare", "Opozisyon", "Anahtar kareler", "Kazanır mı, berabere mi"], example: { fen: "8/5k2/8/3K4/4P3/8/8/8 w - - 0 1", question: "Beyazın kazanan tek hamlesi hangisi?", answer: "1. Şd6. Şah anahtar kareye girer. Diğer bütün hamleler, 1. e5 dahil, berabere." } },
      { no: 12, months: 1, lessons: ["Turnuva günü, kurallar", "Hamle seçmek", "Uzun oyun", "Kendi oyununu incelemek"], example: { fen: "3r2k1/1n3ppp/8/8/8/1Q6/5PPP/6K1 w - - 0 1", question: "İki aday var: 1. Vxb7 ve 1. h3. Hangisi?", answer: "1. h3. Vezir atı alırsa d1'i bırakır ve 1... Kd1# olur. 1. h3 şaha kaçış karesi açar." } },
    ],
    later: ["Saptırma, çekme, engelleme", "Son sıra zayıflığı ve sürekli şah", "Oyun ortası: plan kurmak", "Piyon yapıları", "Tipik matlar ve feda", "Konum değerlendirmek", "Hesap: aday hamleler", "Açılışlar: açık oyunlar", "Açılışlar: yarı açık ve kapalı oyunlar", "Güçlü kare, iyi fil, kötü fil", "Şaha saldırı", "Oyunsonu ilkeleri ve oyun analizi"],
    outcomes: {
      yeni: [{ months: 1, text: "Tahtayı tanır, piyon, kale ve fille oynar" }, { months: 3, text: "Taşını korur, kârlı değişir" }, { months: 6, text: "Tam oyun oynar, önde olduğu oyunu mat eder" }, { months: 12, text: "11. bölümü bitirir" }],
      taslar: [{ months: 1, text: "Taşını korur, kârlı değişir" }, { months: 3, text: "Baştan sona tam oyun oynar" }, { months: 6, text: "Çatal yapar, çataldan korunur" }, { months: 12, text: "İlk turnuva bölümünü ve 13. bölümü bitirir" }],
      oyun: [{ months: 1, text: "Önde olduğu oyunu mat eder" }, { months: 3, text: "Oyuna iyi başlar, çatal yapar" }, { months: 6, text: "Taktik ve iki hamlede mat bilir" }, { months: 12, text: "Plan kurar, 16. bölümü bitirir" }],
    },
  };

  const waitingCoach = { name: "", approval: "bekliyor" };

  const monthLessons = [
    {
      id: "ders-acilis",
      name: "Açılışa sağlam başla",
      detail: {
        coach: waitingCoach,
        who: "Bütün kuralları bilen, ilk hamlelerde ne yapacağını bilemeyen çocuk.",
        before: ["Bütün taşların yürüyüşünü ve matı bilir.", "Baştan sona oyun bitirir.", "Rokun ne zaman yapılamayacağını söyler."],
        topics: [
          { title: "Üç altın kural", text: "Merkez, taş çıkarmak, rok. Vezir neden erken çıkmaz." },
          { title: "Beyazla İtalyan Açılışı", text: "1. e4 e5 2. Af3 Ac6 3. Fc4 ve her hamlenin sebebi." },
          { title: "Siyahla oynamak", text: "1. e4 ve 1. d4'e cevap. Çoban matını durdurmak." },
          { title: "Rakip başka oynarsa", text: "\"Tehdit var mı?\" sorusu, üç sık hata." },
        ],
        example: { fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", question: "Bir atı ya da fili öyle çıkar ki korumasız bir taşa saldırsın.", answer: "2. Af3. Bunu yapan tek at ya da fil hamlesi budur." },
        outcomes: ["Beyazla ilk 5 hamlesini oynar ve sebebini söyler.", "Siyahla 1. e4'e ve 1. d4'e merkezden cevap verir.", "Çoban matı denemesini durdurur.", "Oyunlarının çoğunda rokunu ilk 10 hamlede yapar."],
      },
    },
    {
      id: "ders-taktik",
      name: "Taktik avcısı",
      detail: {
        coach: waitingCoach,
        who: "Taşını çoğu zaman koruyan ama fırsatı kaçıran çocuk.",
        before: ["Baştan sona oyun oynar.", "Taşların değerini bilir, taşını çoğu zaman korur.", "Tehdit altındaki taşını kurtarır."],
        term: "Taktik: birkaç hamlede taş kazandıran ya da mat eden fikir.",
        topics: [
          { title: "Korumasız taş ve çatal", text: "Önce hedef, sonra hamle. Çatal: tek taşla iki hedefe saldırmak." },
          { title: "Açmaz ve şiş", text: "Aynı çizgide iki taş. Önde küçük: açmaz. Önde büyük: şiş." },
          { title: "Açarak saldırı", text: "Öndeki taş çekilir, arkadakinin yolu açılır." },
          { title: "Karışık av ve savunma", text: "Rakip ne istiyor? Hedef var mı? Sonra ne olur?" },
        ],
        example: { fen: "6k1/pp1r1p1p/6p1/8/4N3/8/PP3PPP/6K1 w - - 0 1", question: "At nereye giderse şaha ve kaleye birden saldırır?", answer: "1. Af6+ Şg7 2. Axd7. At kaleyi kazanır." },
        outcomes: ["Dört taktiği tahtada gösterir ve adını söyler.", "Bir ya da iki hamlelik sorularda taş kazandıran hamleyi arar.", "Rakibin çatal tehdidini söyler ve bir savunma bulur."],
      },
    },
    {
      id: "ders-turnuva",
      name: "İlk turnuvam",
      detail: {
        coach: waitingCoach,
        who: "Baştan sona oyun oynayan, hiç turnuvaya girmemiş çocuk.",
        before: ["Son oyununu yardım almadan bitirdi.", "Mat ile pat arasındaki farkı söyler.", "Karelerin adını bilir."],
        withCurriculum: "Turnuvanız yaklaşıyorsa grup dersi sürerken de alabilirsiniz.",
        topics: [
          { title: "Dokunduysan oynarsın", text: "Dokunulan taş kuralı, hamle yazma." },
          { title: "Oyna, bas, yaz", text: "Saat, kurala aykırı hamle, hakem çağırma, beraberlik." },
          { title: "Prova turu", text: "Bugün antrenör yok, hakem var." },
          { title: "İnceleme ve turnuva günü", text: "Tur arası, kaybedince ne yapılır." },
        ],
        example: { fen: "rn1qkbnr/ppp2ppp/3p4/4p3/4P1b1/3P1N2/PPP2PPP/RNBQKB1R w KQkq - 1 4", question: "Beyaz f3'teki ata dokundu. Şimdi ne olur?", answer: "At oynamak zorunda. Hangi hamleyi yaparsa yapsın siyah Fxd1 ile veziri alabilir. Önce bak, sonra dokun." },
        outcomes: ["Dokunulan taş kuralını kendi oyununda uygular.", "\"Oyna, bas, yaz\" sırasını hatırlatmasız sürdürür.", "Provada en az ilk 20 hamlesini okunur yazar.", "Sorun olunca saati durdurur ve hakemi çağırır."],
        needs: ["Gerçek satranç takımı", "Hamle kağıdı ve kalem", "Satranç saati ya da saat uygulaması", "Tahtayı gören ikinci kamera"],
        note: "Resmi turnuva için bu sezonun vizesi yapılmış lisans gerekir. Lisans: çocuğun federasyon kaydı. İşlemi ilk hafta başlatın.",
      },
    },
  ].map((lesson) => Object.assign({ type: "ders", level: "oyun", approval: "bekliyor", monthlyKurus: firstGroup.monthlyKurus, lessonsPerMonth: firstGroup.lessonsPerMonth, minSize: firstGroup.minSize, maxSize: firstGroup.maxSize }, lesson));

  const lessonOffers = [
    { id: "mufredat-yeni", type: "mufredat", level: "yeni", approval: "acilis", monthlyKurus: firstGroup.monthlyKurus, lessonsPerMonth: firstGroup.lessonsPerMonth, minSize: firstGroup.minSize, maxSize: firstGroup.maxSize },
    { id: "mufredat-taslar", type: "mufredat", level: "taslar", approval: "acilis", monthlyKurus: firstGroup.monthlyKurus, lessonsPerMonth: firstGroup.lessonsPerMonth, minSize: firstGroup.minSize, maxSize: firstGroup.maxSize },
    { id: "mufredat-oyun", type: "mufredat", level: "oyun", approval: "acilis", monthlyKurus: firstGroup.monthlyKurus, lessonsPerMonth: firstGroup.lessonsPerMonth, minSize: firstGroup.minSize, maxSize: firstGroup.maxSize },
  ].concat(monthLessons);

  const startRounds = [
    { id: "tur-1", days: { Cumartesi: "2027-01-16", Pazar: "2027-01-17" } },
    { id: "tur-2", days: { Cumartesi: "2027-03-06", Pazar: "2027-03-07" } },
    { id: "tur-3", days: { Cumartesi: "2027-04-03", Pazar: "2027-04-04", Salı: "2027-04-06", Perşembe: "2027-04-08" } },
  ];

  const groups = [
    { id: "yeni-cmt", offer: "mufredat-yeni", level: "yeni", day: "Cumartesi", start: "10:00", status: "acik", approval: "acilis", coach: null, kids: 0 },
    { id: "yeni-paz", offer: "mufredat-yeni", level: "yeni", day: "Pazar", start: "10:00", status: "acik", approval: "acilis", coach: null, kids: 0 },
    { id: "taslar-cmt", offer: "mufredat-taslar", level: "taslar", day: "Cumartesi", start: "11:00", status: "acik", approval: "acilis", coach: null, kids: 0 },
    { id: "taslar-sal", offer: "mufredat-taslar", level: "taslar", day: "Salı", start: "18:30", status: "kapali", approval: "bekliyor", coach: null, kids: 0 },
    { id: "oyun-paz", offer: "mufredat-oyun", level: "oyun", day: "Pazar", start: "11:00", status: "acik", approval: "acilis", coach: null, kids: 0 },
    { id: "oyun-per", offer: "mufredat-oyun", level: "oyun", day: "Perşembe", start: "18:30", status: "kapali", approval: "bekliyor", coach: null, kids: 0 },
  ];

  const coachDetails = { open: true };

  const coaches = [
    { name: "Fatih Türk", title: "Kulüp başkanı, antrenör", photo: "", years: 0, rank: "", levels: "", line: "", wins: [], education: "", approval: "acilis" },
    { name: "Ceferli Babek", title: "Usta adayı (CM), antrenör", photo: "img/kadro/kart/ceferli-babek.jpg", years: 8, rank: "Usta adayı (CM)", levels: "", line: "", wins: [], education: "", approval: "acilis" },
    { name: "Mustafa Yelken", title: "Usta adayı (CM), antrenör", photo: "img/kadro/kart/mustafa-yelken.jpg", years: 9, rank: "Usta adayı (CM)", levels: "", line: "", wins: [], education: "", approval: "acilis" },
    { name: "Yakup Eryiğit", title: "Antrenör", photo: "img/kadro/kart/yakup-eryigit.jpg", years: 6, rank: "", levels: "", line: "", wins: [], education: "", approval: "acilis" },
    { name: "İsa Orhan Gülerer", title: "Alt yapı sorumlusu", photo: "img/kadro/kart/isa-orhan-gulerer.jpg", years: 9, rank: "", levels: "", line: "", wins: [], education: "", approval: "acilis" },
    { name: "Çağdaş Karadağ", title: "Antrenör", photo: "img/kadro/kart/cagdas-karadag.jpg", years: 10, rank: "", levels: "", line: "", wins: [], education: "", approval: "acilis" },
  ];

  const applyEndpoint = "";

  const account = { open: false };

  const enrollment = { opensAt: "", closesAt: "" };

  return { account, enrollment, SCHEMA, club, levels, areas, quiz, courses, piyon, shop, piyonQuota, seed, firstGroup, groupLevels, home, curriculum, curriculumPlan, packages, privateLesson, lessonOffers, startRounds, groups, coaches, coachDetails, applyEndpoint };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.store = (function () {
  const KEY = "deneyim-ders-demo";
  const memory = {};
  const listeners = [];
  let current = null;

  function now() {
    return new Date(Date.now());
  }

  function readRaw() {
    try {
      return globalThis.localStorage.getItem(KEY);
    } catch (error) {
      return memory[KEY] || null;
    }
  }

  function writeRaw(text) {
    memory[KEY] = text;
    try {
      globalThis.localStorage.setItem(KEY, text);
    } catch (error) {
      memory[KEY] = text;
    }
  }

  function freshSession() {
    return { role: "veli", parentId: null, teacherId: "h1", pendingEmail: null, flow: null, returnTo: null, lastFlow: null, piyonEmail: null };
  }

  function fresh() {
    return { state: globalThis.App.data.seed(now()), session: freshSession() };
  }

  function load() {
    if (current) return current;
    let parsed = null;
    try {
      parsed = JSON.parse(readRaw() || "null");
    } catch (error) {
      parsed = null;
    }
    current = parsed && parsed.state && parsed.state.schema === globalThis.App.data.SCHEMA ? parsed : fresh();
    writeRaw(JSON.stringify(current));
    return current;
  }

  function persist() {
    writeRaw(JSON.stringify(current));
    listeners.slice().forEach((listener) => listener());
  }

  return {
    now,
    state() {
      return load().state;
    },
    session() {
      return load().session;
    },
    save(nextState) {
      load().state = nextState;
      persist();
    },
    setSession(patch) {
      const session = load().session;
      Object.keys(patch).forEach((key) => {
        session[key] = patch[key];
      });
      persist();
    },
    track(name) {
      const result = globalThis.App.rules.logEvent(load().state, name, now());
      if (result.ok) {
        load().state = result.state;
        persist();
      }
    },
    sweep() {
      const result = globalThis.App.rules.expireRequests(load().state, now());
      const orders = globalThis.App.rules.expireOrders(result.state, now());
      const changed = result.changed + orders.changed;
      if (changed) {
        load().state = orders.state;
        writeRaw(JSON.stringify(current));
      }
      return changed;
    },
    reset() {
      current = fresh();
      persist();
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.records = (function () {
  const WAIT_MS = 20000;
  let attempt = null;

  function newId() {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function idFor(application) {
    const content = JSON.stringify(Object.assign({}, application, { createdAt: "" }));
    if (!attempt || attempt.content !== content) attempt = { content, id: newId() };
    return attempt.id;
  }

  async function ask(body) {
    const control = new AbortController();
    const timer = globalThis.setTimeout(() => control.abort(), WAIT_MS);
    try {
      const response = await globalThis.fetch(globalThis.App.data.applyEndpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(body),
        signal: control.signal,
      });
      return await response.json();
    } catch (error) {
      return null;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  async function sendApplication(application) {
    if (!globalThis.App.data.applyEndpoint) return { ok: true };
    const answer = await ask(Object.assign({ id: idFor(application) }, application));
    const saved = Boolean(answer && answer.ok === true);
    if (saved) attempt = null;
    return { ok: saved };
  }

  function openPayment(id) {
    return ask({ type: "odeme-bak", id });
  }

  function approvePayment(approval) {
    return ask(Object.assign({ type: "odeme-onay" }, approval));
  }

  async function sendEarlyAccess(request) {
    if (!globalThis.App.data.applyEndpoint) return { ok: true };
    const answer = await ask(Object.assign({ id: newId() }, request));
    return { ok: Boolean(answer && answer.ok === true) };
  }

  return { ask, sendApplication, sendEarlyAccess, openPayment, approvePayment };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.auth = (function () {
  const pending = {};

  function store() {
    return globalThis.App.store;
  }

  function requestCode(input) {
    const email = globalThis.App.rules.normalizeEmail(input);
    if (!email) return { ok: false, reason: "eposta" };
    const code = String(100000 + Math.floor(Math.random() * 900000));
    pending[email] = code;
    store().setSession({ pendingEmail: email });
    return { ok: true, email, code };
  }

  function shownCode(email) {
    return pending[email] || null;
  }

  function verify(email, code) {
    if (!email || !pending[email] || pending[email] !== String(code || "").trim()) return { ok: false, reason: "kod" };
    const result = globalThis.App.rules.signInParent(store().state(), email, store().now());
    if (!result.ok) return result;
    delete pending[email];
    store().save(result.state);
    store().setSession({ role: "veli", parentId: result.parent.id, pendingEmail: null });
    return { ok: true, parent: result.parent };
  }

  function signOut() {
    store().setSession({ parentId: null, pendingEmail: null });
  }

  function currentParent() {
    const id = store().session().parentId;
    return id ? store().state().parents.find((item) => item.id === id) || null : null;
  }

  return { requestCode, shownCode, verify, signOut, currentParent };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.pay = (function () {
  const OUTCOMES = ["basarili", "basarisiz"];

  function charge(request) {
    if (request.outcome !== "basarili") return { ok: false, reason: "odeme" };
    return { ok: true, receiptId: "demo-" + Date.now(), planId: request.planId, amountKurus: request.amountKurus };
  }

  function linkFor(orderId) {
    return "#odeme-linki-" + orderId;
  }

  return { OUTCOMES, charge, linkFor };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.checkout = (function () {
  const App = globalThis.App;
  const WAIT_MS = 1200;
  const PAY_STEPS = ["Özet ve ön bilgilendirme", "Ödeme linki", "Yönetici onayı", "Sonuç"];

  function payStepper(index) {
    const ui = App.ui;
    const items = PAY_STEPS.map((name, position) => {
      const state = position < index ? "done" : position === index ? "now" : "next";
      return "<li class=\"step step-" + state + "\"" + (state === "now" ? " aria-current=\"step\"" : "") + "><span>" + ui.esc(name) + "</span></li>";
    }).join("");
    const outer = App.shell.flowSteps();
    const at = outer.findIndex((step) => step === "paket" || step === "odeme");
    const lead = at !== -1 && outer.length > 1 ? "Adım " + (at + 1) + "/" + outer.length + " · " : "";
    return "<nav class=\"stepper stepper-pay\" aria-label=\"Ödeme adımları\"><p class=\"stepper-count\" data-test=\"odeme-adim\">" + lead + "Ödeme adımı " + (index + 1) + "/" + PAY_STEPS.length + "</p><ol>" + items + "</ol></nav>";
  }

  function waitingHtml(order, note, actions) {
    const ui = App.ui;
    return "<div class=\"status-screen status-wait\" data-test=\"onay-bekliyor\"><span class=\"wait-mark\" aria-hidden=\"true\"></span>" +
      "<p class=\"status-title\">Ödeme yönetici onayı bekliyor</p>" +
      "<p>" + ui.esc(note) + "</p>" +
      "<dl class=\"facts facts-tight wait-facts\"><div><dt>Sipariş no</dt><dd data-test=\"siparis-no\">" + ui.esc(order.id) + "</dd></div>" +
      "<div><dt>Tutar</dt><dd>" + ui.money(order.amountKurus) + "</dd></div>" +
      "<div><dt>Son onay</dt><dd>" + ui.esc(ui.dateTime(order.holdUntil)) + "</dd></div></dl>" +
      "<p class=\"muted small\">Kulüp ödemeyi ödeme panelinde görünce onaylar. " + App.rules.PAY_HOLD_HOURS + " saat içinde onaylanmazsa sipariş düşer. Onaylanınca size bildirim düşer.</p>" +
      "<div class=\"actions\">" + (actions || "") + "<a class=\"btn btn-ghost\" href=\"" + ui.esc(App.pay.linkFor(order.id)) + "\" data-test=\"linki-yeniden-ac\">Ödeme sayfasını yeniden aç</a></div></div>";
  }

  function preInfo(config) {
    const ui = App.ui;
    const club = App.data.club;
    return "<section class=\"card preinfo\" data-test=\"on-bilgi\"><h2>Ön bilgilendirme</h2>" + ui.draftTag() +
      "<dl class=\"facts facts-tight\">" +
      "<div><dt>Satıcı</dt><dd>" + ui.esc(club.name) + "</dd></div>" +
      "<div><dt>Adres</dt><dd>" + ui.esc(club.contact.address) + "</dd></div>" +
      "<div><dt>Hizmet</dt><dd>" + ui.esc(config.itemName) + "</dd></div>" +
      "<div><dt>Toplam</dt><dd>" + ui.money(config.amountKurus) + "</dd></div></dl>" +
      "<details class=\"legal\"><summary>Ön bilgilendirme formu ve mesafeli satış sözleşmesi</summary>" +
      "<p>Metin henüz yazılmadı. Kulüp bu metni hukukçuya yazdıracak. Cayma hakkı ve iade kuralı bu metinde yer alacak.</p></details>" +
      "<label class=\"consent consent-strong\"><input type=\"checkbox\" name=\"preinfo\" data-test=\"on-bilgi-kutusu\"><span>Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.</span></label>" +
      "<p class=\"form-error\" id=\"preinfo-error\" role=\"alert\"></p></section>";
  }

  function mount(main, config) {
    const ui = App.ui;
    const rules = App.rules;
    let order = config.pending || null;

    function summary() {
      return config.back +
        ui.pageHead(config.title, config.lead) + payStepper(0) +
        "<div class=\"split\"><div>" + config.summaryHtml() + "</div><div>" +
        "<form id=\"preinfo-form\" novalidate>" + preInfo(config) +
        ui.infoLine("Sonraki adımda " + App.rules.PAY_PAGE_LABEL + " açılır. Kart bilgisi bu sitede girilmez.") +
        ui.button("Ödeme linkine geç", { type: "submit", id: "to-gateway" }) + "</form>" +
        "</div></div>";
    }

    function linkStep() {
      return config.back + payStepper(1) +
        "<div class=\"link-page\" id=\"gateway\" data-test=\"odeme-linki\">" +
        "<div class=\"link-head\"><span class=\"gateway-lock\" aria-hidden=\"true\"></span><div><p class=\"link-brand\">Ödeme linki</p></div></div>" +
        "<dl class=\"facts facts-tight\"><div><dt>Sipariş no</dt><dd class=\"gateway-order\" data-test=\"siparis-no\">" + ui.esc(order.id) + "</dd></div>" +
        "<div><dt>Satıcı</dt><dd>" + ui.esc(App.data.club.name) + "</dd></div>" +
        "<div><dt>Ürün</dt><dd>" + ui.esc(order.name) + "</dd></div>" +
        "<div><dt>Tutar</dt><dd class=\"gateway-amount\">" + ui.money(order.amountKurus) + "</dd></div></dl>" +
        "<ol class=\"link-how\"><li>Linki açın, ödemeyi " + ui.esc(App.rules.PAY_PAGE_LABEL) + " üzerinden yapın.</li><li>Kulüp ödemeyi görünce onaylar.</li><li>" + ui.esc(config.doneLine) + "</li></ol>" +
        ui.button("Ödeme linkini aç", { id: "pay-now" }) +
        ui.notice("Demo: link bu demonun içinde sahte bir sayfadır, para çekilmez. Gerçek sitede " + App.rules.PAY_PAGE_LABEL + " açılır, kart bilgisi orada girilir.", "info") +
        "<p><button type=\"button\" class=\"link\" id=\"pay-cancel\">Vazgeç, özete dön</button></p>" +
        "</div>";
    }

    function draw(stage) {
      main.setAttribute("data-state", config.statePrefix + ":" + stage);
      if (stage === "ozet" || stage === "onay-eksik") {
        main.innerHTML = summary();
        if (config.bindSummary) config.bindSummary(main);
        if (stage === "onay-eksik") main.querySelector("#preinfo-error").textContent = "Devam etmek için ön bilgilendirme kutusunu işaretleyin.";
        main.querySelector("#preinfo-form").addEventListener("submit", (event) => {
          event.preventDefault();
          const consent = main.querySelector("input[name=preinfo]").checked;
          const made = rules.createOrder(App.store.state(), Object.assign({ consent }, config.orderInput()), App.store.now());
          if (!made.ok) {
            if (made.reason === "onay") {
              draw("onay-eksik");
              return;
            }
            main.setAttribute("data-state", config.statePrefix + ":hata");
            main.querySelector("#preinfo-error").textContent = config.orderError(made.reason);
            return;
          }
          App.store.save(made.state);
          order = made.order;
          draw("link");
        });
      } else if (stage === "link") {
        main.innerHTML = linkStep();
        main.querySelector("#pay-now").addEventListener("click", openLink);
        main.querySelector("#pay-cancel").addEventListener("click", () => draw("ozet"));
      } else if (stage === "bekliyor") {
        main.innerHTML = payStepper(2) + waitingHtml(order, config.waitNote, config.waitActions ? config.waitActions(order) : "");
        App.shell.render(App.router.match(config.routeName).route);
      } else if (stage === "hata") {
        main.innerHTML = payStepper(1) + "<div class=\"status-screen\" data-test=\"tamamlanmadi\"><span class=\"fail-mark\" aria-hidden=\"true\"></span>" +
          "<p class=\"status-title\">Link açılamadı</p><p class=\"muted\">" + ui.esc(config.orderError("dolu")) + "</p>" +
          "<p><button type=\"button\" class=\"link\" id=\"pay-back\">Özete dön</button></p></div>";
        main.querySelector("#pay-back").addEventListener("click", () => draw("ozet"));
      }
      globalThis.scrollTo(0, 0);
    }

    function openLink() {
      const opened = rules.openPaymentLink(App.store.state(), order.id, App.store.now());
      if (!opened.ok) {
        draw("hata");
        return;
      }
      App.store.save(opened.state);
      order = opened.order;
      if (config.afterLink) config.afterLink(order);
      globalThis.open(App.pay.linkFor(order.id), "_blank", "noopener");
      draw("bekliyor");
    }

    draw(order ? "bekliyor" : "ozet");
  }

  function pendingOrder(state, parentId, kind, refId) {
    return (state.orders || []).filter((item) => item.parentId === parentId && item.kind === kind && item.status === "odeme-bekliyor" && (!refId || item.refId === refId))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;
  }

  return { mount, payStepper, waitingHtml, pendingOrder, WAIT_MS };
})();

;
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

  function dayMonth(dayKey) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(dayKey + "T12:00:00Z"));
  }

  function onDayMonth(dayKey) {
    const text = dayMonth(dayKey);
    const back = "aıou".includes(text.match(/[aeıioöuü](?=[^aeıioöuü]*$)/)[0]);
    return text + "'" + ("fstkçşhp".includes(text.slice(-1)) ? "t" : "d") + (back ? "a" : "e");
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

  function sampleStamp(approved) {
    return approved ? "" : "<strong class=\"sample-stamp\" data-test=\"temsili\">Temsili</strong>";
  }

  function sampleHead(heading, approved) {
    if (approved) return heading;
    return "<div class=\"sample-head\">" + heading + "<p class=\"sample-mark\">" + sampleStamp(false) + " <span>Fatih Hoca'yla netleşecek</span></p></div>";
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
    dayMonth,
    onDayMonth,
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
    draftTag, sampleHead, sampleStamp,
    video,
    bindVideos,
  };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.prices = (function () {
  const LIRA = { grup: { 4: 4500, 12: 12000, 24: 21000, 48: 38400 }, birebir: { 4: 7000, 12: 19800 } };

  function total(format, lessons) {
    const packs = Object.hasOwn(LIRA, format) ? LIRA[format] : {};
    return Object.hasOwn(packs, lessons) ? packs[lessons] : null;
  }

  function single(format) {
    const month = total(format, 4);
    return month === null ? null : month / 4;
  }

  function refundEnd(format, lessons) {
    const end = Math.ceil(total(format, lessons) / single(format));
    return end < lessons ? end : null;
  }

  function money(lira) {
    return String(lira).replace(/\B(?=(\d{3})+$)/g, ".") + " TL";
  }

  return { total, single, refundEnd, money };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.legal = (function () {
  const settings = {
    seller: { name: "", taxNo: "", address: "", phone: "", email: "" },
    reviewed: { aydinlatma: false, "on-bilgi": false, sozlesme: false, iade: false },
    lessonTool: "",
  };
  const CLUB = "Deneyim Satranç Spor Kulübü";
  const CLUB_ADDRESS = "29 Ekim Mahallesi Ümit Kaftancıoğlu Cad. No:1/C, Özlüce, Bursa";
  const CLUB_PHONE = "0224 240 0 240";
  const CLUB_EMAIL = "deneyimsatranc@gmail.com";
  const WHATSAPP = "0537 475 37 57";
  const PAYMENT_TEXTS = ["on-bilgi", "sozlesme", "iade"];

  const SELLER = {
    "satıcının adı soyadı ya da unvanı": "name",
    "satıcının vergi numarası ya da MERSİS numarası": "taxNo",
    "satıcının açık adresi": "address",
    "satıcının telefonu": "phone",
    "satıcının e-postası": "email",
  };
  const FORMAT_NAMES = { grup: "grup dersi, en çok 4 çocuk", birebir: "bire bir ders" };
  const FACTS = {
    "çocuğunuzun adı": (facts) => facts.child,
    "ders": (facts) => facts.product,
    "ders biçimi": (facts) => FORMAT_NAMES[facts.format],
    "ders sayısı": (facts) => facts.lessons,
    "gün ve saat": (facts) => facts.when,
    "ders süresi": (facts) => facts.minutes,
    "ilk ders tarihi": (facts) => facts.firstLesson,
    "son ders tarihi": (facts) => facts.lastLesson,
    "son ödeme anı": (facts) => facts.dueAt,
    "toplam tutar": (facts) => {
      const total = globalThis.App.prices.total(facts.format, facts.lessons);
      return total === null ? "" : globalThis.App.prices.money(total);
    },
  };
  const PRIVATE_FACTS = {
    "veli": { read: (facts) => facts.parent, otherwise: "ön başvuruda adını yazan veli" },
    "veli e-postası": { read: (facts) => facts.email, otherwise: "ön başvurudaki e-posta" },
    "veli telefonu": { read: (facts) => facts.phone, otherwise: "ön başvurudaki telefon" },
    "onay tarihi": { read: (facts) => facts.approvedAt, otherwise: "ödeme düğmesine bastığınız an" },
  };

  const TEXTS = {
    aydinlatma: {
      title: "Aydınlatma metni",
      lead: "Hangi bilginizi neden aldığımız ve kimin gördüğü.",
      version: "30.12.2026",
      sections: () => [
        { title: "Veri sorumlusu", items: [CLUB + ", " + CLUB_ADDRESS + "."] },
        { title: "Hangi bilgileri alıyoruz?", items: [
          "Ön başvuruda: çocuğunuzun adı ve doğum yılı, sizin adınız soyadınız, cep telefonunuz, e-posta adresiniz, hangi gün ve saatte aranmak istediğiniz.",
          "Seçtiğiniz ders, seviye ve saatler. Seviye testini çözdüyseniz sonucu.",
          "WhatsApp'tan bilgi mesajı isteyip istemediğiniz.",
          "Piyon oyununun erken erişim sırasına girdiyseniz: yalnız e-posta adresiniz.",
          "Telefonda: şehriniz, çocuğunuzun turnuvaya katılıp katılmadığı ve varsa UKD puanı.",
          "Ders başlayınca: hangi derslere katıldığı.",
          "Ödemede: seçtiğiniz paket, tutar, onay verdiğiniz tarih ve saat.",
          "Çocuğunuzun soyadını ve kimlik numarasını istemiyoruz.",
          "Kart bilginizi görmüyoruz. Onu yalnız ödeme firması iyzico alır.",
        ] },
        { title: "Ne için kullanıyoruz?", items: [
          "Sizi aramak, uygun grubu bulmak ve dersi yapmak için.",
          "Giriş kodu, ders hatırlatması ve ders sonrası bilgi göndermek için.",
          "Ödeme, sözleşme ve iade işlemleri için.",
          "Piyon'un erken erişim sırasına girdiyseniz, oyun App Store'a çıkınca size e-posta göndermek için.",
          "Bunun dışında reklam ya da tanıtım mesajı göndermiyoruz.",
        ] },
        { title: "Hukuki sebep", items: [
          "Sizin bilgileriniz: sözleşmenin kurulması ve yürütülmesi (6698 sayılı Kanun md. 5/2-c).",
          "Çocuğunuzun bilgileri: formda verdiğiniz onay (md. 5/1).",
          "WhatsApp bilgi mesajları: formda verdiğiniz isteğe bağlı izin (md. 5/1). İzin vermeseniz de başvurunuz geçerlidir.",
          "Ödeme ve sözleşme kayıtları: yasal saklama yükümlülüğü.",
        ] },
        { title: "Nasıl topluyoruz?", items: ["Sitedeki form, telefon görüşmesi ve WhatsApp yazışması."] },
        { title: "Kimler görür?", items: [
          "Kulüp ekibi ve dersi veren antrenör. Antrenör telefonunuzu ancak sizi araması gerekiyorsa görür.",
          "Google: başvurular Google tablosunda durur, e-postalar oradan gider. Sunucuları yurt dışında olabilir.",
          "iyzico: ödemeyi alır.",
          "WhatsApp (Meta): sizinle yazışmak için. İzin verdiyseniz otomatik bilgi mesajları da buradan gider: adınız, çocuğunuzun adı, telefonunuz, ders saati, kalan ders bilgisi ve ders linki. Sunucuları yurt dışında olabilir.",
          "Ders aracı" + (settings.lessonTool ? " (" + settings.lessonTool + ")" : "") + ": çocuğunuz derse takma adla girer. Şirketi yurt dışında olabilir.",
          "Bunların dışında kimseyle paylaşmıyoruz.",
        ] },
        { title: "Ne kadar saklıyoruz?", items: [
          "Kayıt olmazsanız başvurunuzu 6 ay içinde sileriz.",
          "Ders katılım bilgisini, son dersten sonra 6 ay içinde sileriz.",
          "Erken erişim için verdiğiniz e-postayı, istediğiniz an sileriz. Yazmanız yeterli.",
          "Ödeme ve sözleşme kayıtlarını en az üç yıl saklarız. Yönetmelik bunu istiyor.",
        ] },
        { title: "Haklarınız", items: [
          "Bilgilerinizi görmeyi, düzeltilmesini, silinmesini ve kime aktarıldığını öğrenmeyi isteyebilirsiniz (md. 11).",
          "Verdiğiniz onayı istediğiniz an geri alabilirsiniz.",
          "Yazın: " + CLUB_EMAIL,
        ] },
      ],
    },
    "on-bilgi": {
      title: "Ön bilgilendirme",
      lead: "Ödemeden önce bilmeniz gerekenler.",
      version: "30.12.2026",
      sections: () => [
        { title: "Satıcı", items: ["{satıcının adı soyadı ya da unvanı}, {satıcının vergi numarası ya da MERSİS numarası}.", "{satıcının açık adresi}.", "{satıcının telefonu}, {satıcının e-postası}."] },
        { title: "Dersi veren", items: [CLUB + ", " + CLUB_PHONE + ", " + CLUB_EMAIL + "."] },
        { title: "Hizmet", items: ["{ders}, canlı online satranç dersi, {ders biçimi}.", "{ders sayısı} ders. {gün ve saat}, {ders süresi} dakika.", "İlk ders {ilk ders tarihi}, son ders {son ders tarihi}.", { only: "grup", text: "Grupta tek çocuk olsa da dersler aynı saatte ve aynı ücretle yapılır." }] },
        { title: "Gereken", items: ["İnternet, kamerası ve mikrofonu olan bilgisayar ya da tablet."] },
        { title: "Toplam ve ödeme", items: ["{toplam tutar}, vergiler dahil. Tek ödeme, ek ücret yok.", "Paket kendiliğinden yenilenmez.", "Ödeme kartla, iyzico'nun sayfasında yapılır. Son ödeme anı: {son ödeme anı}."] },
        { title: "Cayma hakkı", items: [
          "Sözleşme gününden başlayarak 14 gün içinde sebep göstermeden cayabilirsiniz.",
          "Dersin 14 gün dolmadan başlamasını onaylarsanız, ders başlayınca cayma hakkınız biter. İade metnindeki kurallar yine geçerlidir.",
          "Cayma ve iade için {satıcının e-postası} adresine ya da WhatsApp'tan " + WHATSAPP + " numarasına \"Vazgeçiyorum\" yazmanız yeterli.",
          "Paranız, bildiriminizden sonra en geç 14 gün içinde aynı karta, kesintisiz döner.",
        ] },
        { title: "Şikâyet", items: ["Önce bize yazın. Tüketici hakem heyetine başvurabilirsiniz.", "Tüketici mahkemesinden önce arabulucuya gitmek gerekir."] },
      ],
    },
    sozlesme: {
      title: "Sözleşme",
      lead: "Mesafeli satış sözleşmesi.",
      version: "30.12.2026",
      sections: () => [
        { title: "1. Taraflar", items: [
          "Satıcı: {satıcının adı soyadı ya da unvanı}, {satıcının vergi numarası ya da MERSİS numarası}, {satıcının açık adresi}, {satıcının telefonu}, {satıcının e-postası}.",
          "Alıcı: {veli}, {veli e-postası}, {veli telefonu}.",
          "Dersi alacak çocuk: {çocuğunuzun adı}.",
        ] },
        { title: "2. Konu", items: [
          "{ders}, {ders biçimi}, {ders sayısı} ders. İlk ders {ilk ders tarihi}, son ders {son ders tarihi}.",
          "Ön bilgilendirme bu sözleşmenin parçasıdır.",
          "Dersi satıcı adına " + CLUB + " verir. Satıcı, alıcıya karşı sorumlu kalır.",
        ] },
        { title: "3. Dersler", items: [
          "Dersler canlıdır ve kaydedilmez.",
          "Çocuk derse gelmezse ders yapılmış sayılır. Aynı gün konu özeti ve iki soru gönderilir.",
          "Çocuk, kulüpten kaynaklanan bir sorunla giremezse ücretsiz telafi yapılır.",
          "Kulüp dersi iptal ederse o ders sayılmaz, yeni tarih verilir. Veli yeni tarihi kabul etmezse o dersin parası iade edilir.",
          "Antrenör değişebilir. Değişirse veliye önceden haber verilir.",
        ] },
        { title: "4. Grup", only: "grup", items: [
          "Grup en çok 4 çocuktur.",
          "Grupta tek çocuk olsa da dersler aynı saatte ve aynı ücretle yapılır.",
          "Gruba sonradan çocuk eklenebilir. Ücret değişmez.",
        ] },
        { title: "5. Ücret ve ödeme", items: ["Toplam {toplam tutar}, vergiler dahil. Tek seferde ödenir. Ödeme gelince yer kesinleşir.", "Son ders yapılınca sözleşme sona erer, kendiliğinden uzamaz."] },
        { title: "6. Cayma ve iade", items: ["Ön bilgilendirmedeki cayma hakkı ve iade metnindeki kurallar geçerlidir. İkisi de bu sözleşmenin parçasıdır."] },
        { title: "7. Veli onayı", items: ["Alıcı, çocuğun velisi olduğunu ve canlı derse katılmasına izin verdiğini kabul eder."] },
        { title: "8. Uyuşmazlık", items: ["Alıcı, tüketici hakem heyetine ya da arabulucudan sonra tüketici mahkemesine başvurabilir."] },
        { title: "9. Onay", items: ["Onay tarihi: {onay tarihi}.", "Bir örneği alıcıya e-postayla ya da WhatsApp'tan gönderilir."] },
      ],
    },
    iade: {
      title: "İade",
      lead: "Vazgeçerseniz ne kadar para döner?",
      version: "30.12.2026",
      sections: () => [
        { title: "İlk dersten önce", items: ["Paranızın tamamı döner."] },
        { title: "İlk ders güvencesi: ilk dersten sonraki 24 saat içinde", items: ["Paranızın tamamı döner."] },
        { title: "Daha sonra siz bırakırsanız", items: ["Ödediğiniz tutardan, yapılan dersler tek ders fiyatıyla düşülür. Kalan iade edilir."].concat(singlePrices()) },
        { title: "Dersi biz yapamazsak", items: ["Kalan her ders için ödediğiniz ders başı tutar döner."] },
        { title: "Nasıl ve ne zaman?", items: ["WhatsApp'tan " + WHATSAPP + " numarasına ya da {satıcının e-postası} adresine yazın.", "İade, bildiriminizden sonra en geç 14 gün içinde aynı karta yapılır."] },
      ],
    },
  };

  function singlePrices() {
    const prices = globalThis.App.prices;
    return [
      "Tek ders fiyatı, 4 derslik paketin ders başı fiyatıdır.",
      { only: "grup", text: "Grupta tek ders " + prices.money(prices.single("grup")) + "." },
      { only: "birebir", text: "Bire birde tek ders " + prices.money(prices.single("birebir")) + "." },
      { only: "grup", text: "Uzun grup paketlerinde bir noktadan sonra iade kalmaz: " + [12, 24, 48].map((lessons) => lessons + " derste " + prices.refundEnd("grup", lessons) + ".").join(", ") + " dersten sonra." },
    ];
  }

  function valueOf(name, facts) {
    if (Object.hasOwn(SELLER, name)) return settings.seller[SELLER[name]];
    if (Object.hasOwn(PRIVATE_FACTS, name)) return PRIVATE_FACTS[name].read(facts) || PRIVATE_FACTS[name].otherwise;
    return FACTS[name](facts);
  }

  function fill(line, facts, gaps) {
    return line.replace(/\{([^}]+)\}/g, (whole, name) => {
      const value = valueOf(name, facts);
      if (value !== undefined && value !== null && String(value).trim()) return String(value);
      gaps.push(name);
      return "[" + name + "]";
    });
  }

  function fits(part, facts) {
    return !part.only || !facts.format || part.only === facts.format;
  }

  function compose(id, facts) {
    const known = facts || {};
    const gaps = [];
    const sections = TEXTS[id].sections()
      .filter((section) => fits(section, known))
      .map((section) => ({
        title: section.title,
        items: section.items.filter((item) => fits(item, known)).map((item) => fill(item.text || item, known, gaps)),
      }));
    return { sections, gaps: gaps.filter((name, index) => gaps.indexOf(name) === index) };
  }

  function text(id, facts) {
    const source = TEXTS[id];
    return { id, title: source.title, lead: source.lead, version: source.version, reviewed: settings.reviewed[id] === true, sections: compose(id, facts).sections };
  }

  function gaps(id, facts) {
    return compose(id, facts).gaps;
  }

  function published(id) {
    return settings.reviewed[id] === true && !gaps(id).some((name) => Object.hasOwn(SELLER, name));
  }

  function payable(facts) {
    return PAYMENT_TEXTS.every((id) => published(id) && gaps(id, facts).length === 0);
  }

  function versions() {
    return PAYMENT_TEXTS.map((id) => TEXTS[id].title + " " + TEXTS[id].version).join(", ");
  }

  function versionOf(id) {
    return TEXTS[id].version;
  }

  return { settings, text, gaps, published, payable, versions, versionOf, PAYMENT_TEXTS };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.payment = (function () {
  const SIZES = [4, 12, 24, 48];
  const BOXES = ["sozlesme", "erken"];
  const ID = /^[0-9a-f]{32}$/;
  const LINK = /^https:\/\/(?:[a-z0-9-]+\.)*(?:iyzi\.link|iyzico\.com|iyzipay\.com)\/\S+$/i;
  const MOMENT = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/;
  const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const TURKEY_MS = 3 * 60 * 60 * 1000;
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const GROUP = /^(.+?)\s*·\s*(\S+)\s+(\d{1,2})[:.](\d{2})$/;
  const PRIVATE = /^(\S+)\s+(\d{1,2})[:.](\d{2})\s*,?\s*(\d{2,3})\s*(?:dk|dakika)\.?$/i;
  const GROUP_LEVELS = ["başlangıç", "orta", "ileri"];
  const SHORT_LEVEL = "başlangıç";
  const SHORT_MINUTES = 40;
  const LONG_MINUTES = 50;

  function moment(text, needsTime) {
    const found = MOMENT.exec(String(text || "").trim());
    if (!found || (needsTime && found[4] === undefined)) return null;
    const [day, month, year, hour, minute] = found.slice(1).map((part) => Number(part || 0));
    const local = new Date(Date.UTC(year, month - 1, day, hour, minute));
    if (local.getUTCDate() !== day || local.getUTCMonth() !== month - 1 || hour > 23 || minute > 59) return null;
    return local.getTime() - TURKEY_MS;
  }

  function dayText(at) {
    const local = new Date(at + TURKEY_MS);
    return local.getUTCDate() + " " + MONTHS[local.getUTCMonth()] + " " + local.getUTCFullYear();
  }

  function momentText(at) {
    const local = new Date(at + TURKEY_MS);
    return dayText(at) + " " + [local.getUTCHours(), local.getUTCMinutes()].map((part) => String(part).padStart(2, "0")).join(":");
  }

  function lessonAt(day, hour, minute, minutes) {
    if (day === -1 || Number(hour) > 23 || Number(minute) > 59) return null;
    const time = hour.padStart(2, "0") + ":" + minute;
    return { day, time, when: "Her " + DAYS[day] + " " + time, minutes };
  }

  function lower(text) {
    return String(text || "").trim().toLocaleLowerCase("tr");
  }

  function dayOf(name) {
    return DAYS.map(lower).indexOf(lower(name));
  }

  function kindOf(child) {
    if (child.format === "birebir") return "birebir";
    const product = lower(child.product);
    if (product.indexOf("grup dersi") === 0) return "grup";
    return product.indexOf("kurs") === 0 ? "kurs" : "";
  }

  function sizesOf(child) {
    return kindOf(child) === "kurs" ? [4] : SIZES.filter((lessons) => globalThis.App.prices.total(child.format, lessons) !== null);
  }

  function schedule(child) {
    if (child.format === "birebir") {
      const found = PRIVATE.exec(child.privateTime || "");
      return found ? lessonAt(dayOf(found[1]), found[2], found[3], Number(found[4])) : null;
    }
    const found = GROUP.exec(String(child.group || "").trim());
    if (!found || (kindOf(child) === "grup" && GROUP_LEVELS.indexOf(lower(found[1])) === -1)) return null;
    return lessonAt(dayOf(found[2]), found[3], found[4], kindOf(child) === "grup" && lower(found[1]) === SHORT_LEVEL ? SHORT_MINUTES : LONG_MINUTES);
  }

  function startsOnDay(child) {
    const first = moment(child.firstLesson);
    const lesson = schedule(child);
    return first !== null && (!lesson || new Date(first + TURKEY_MS).getUTCDay() === lesson.day);
  }

  function isLink(value) {
    return LINK.test(String(value || "").trim());
  }

  function packs(child) {
    const first = moment(child.firstLesson);
    return sizesOf(child).filter((lessons) => isLink(child.links[lessons])).map((lessons) => {
      const total = globalThis.App.prices.total(child.format, lessons);
      return { lessons, total, each: total / lessons, lastLesson: first === null ? "" : dayText(first + (lessons - 1) * WEEK_MS) };
    });
  }

  function missing(child) {
    const empty = [];
    if (!child.name) empty.push("Çocuk");
    if (!child.format) empty.push("Tür");
    if (!child.product || !kindOf(child)) empty.push("Ürün");
    if (!schedule(child)) empty.push(child.format === "birebir" ? "Bire bir gün ve saat" : "Teyitli grup");
    if (!startsOnDay(child)) empty.push("İlk ders tarihi");
    if (moment(child.dueAt, true) === null) empty.push("Son ödeme");
    const sold = sizesOf(child);
    const seen = [];
    SIZES.forEach((lessons) => {
      const link = child.links[lessons];
      if (!link) return;
      if (!isLink(link) || seen.indexOf(link) !== -1 || (kindOf(child) && sold.indexOf(lessons) === -1)) empty.push("Link " + lessons + " ders");
      seen.push(link);
    });
    if (!empty.length && !packs(child).length) empty.push("Link 4 ders");
    return empty;
  }

  function state(child, approved, now) {
    if (!child) return "unknown";
    const status = lower(child.status);
    if (status === "kapandı") return "closed";
    if (status === "aktif") return "paid";
    if (missing(child).length) return "preparing";
    if (now >= moment(child.dueAt, true)) return "expired";
    return approved ? "approved" : "open";
  }

  function terms(facts, total) {
    return [facts.lessons + " ders", total + " TL", facts.child, facts.product, facts.format, facts.when, facts.minutes + " dk", facts.firstLesson, facts.lastLesson].join(" | ");
  }

  function unchecked(checked) {
    return BOXES.filter((name) => checked.indexOf(name) === -1);
  }

  return { ID, moment, dayText, momentText, isLink, schedule, packs, missing, state, terms, SIZES, BOXES, unchecked };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.board = (function () {
  const App = globalThis.App;
  const symbols = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  const names = { p: "piyon", n: "at", b: "fil", r: "kale", q: "vezir", k: "şah" };

  function board(fen) {
    const cells = App.rules.boardOf(fen);
    const side = (white) => cells.filter((cell) => cell.piece && cell.white === white).map((cell) => names[cell.piece] + " " + cell.square).join(", ");
    return "<div class=\"chess-board\" role=\"img\" data-fen=\"" + App.ui.esc(fen) + "\" aria-label=\"" + App.ui.esc("Satranç tahtası. Beyaz: " + side(true) + ". Siyah: " + side(false) + ".") + "\">" +
      cells.map((cell) => "<span class=\"" + (cell.dark ? "is-dark" : "is-light") + "\">" + (cell.piece ? "<svg class=\"" + (cell.white ? "is-white" : "is-black") + "\" viewBox=\"0 0 100 100\" aria-hidden=\"true\"><use href=\"#sym-" + symbols[cell.piece] + "\"/></svg>" : "") + "</span>").join("") + "</div>";
  }

  function example(item) {
    return board(item.fen) + "<div><p>" + App.ui.esc(item.question) + "</p><details class=\"board-answer\"><summary>Cevabı gör</summary><p>" + App.ui.esc(item.answer) + "</p></details></div>";
  }

  return { board, example };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.classScene = (function () {
  const FACES = {
    grup: ["kivircik", "gozluklu", "sarisin", "kizil"],
    birebir: ["antrenor", "kivircik"],
  };
  const calm = globalThis.matchMedia ? globalThis.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };

  function face(name) {
    const image = (pose) => "<img class=\"is-" + pose + "\" src=\"img/ders/" + name + "-" + pose + ".webp\" alt=\"\" width=\"240\" height=\"240\" loading=\"lazy\" draggable=\"false\">";
    return "<i>" + image("sakin") + image("sevinc") + "</i>";
  }

  function draw(id) {
    return "<span class=\"scene is-" + id + "\" data-scene=\"" + id + "\" data-test=\"ders-ekrani\" aria-hidden=\"true\">" + FACES[id].map(face).join("") + "</span>";
  }

  function wave(node) {
    if (calm.matches || node.classList.contains("is-playing")) return;
    const faces = Array.from(node.children);
    node.classList.add("is-playing");
    faces.forEach((item, index) => setTimeout(() => item.classList.add("is-up"), index * 220));
    setTimeout(() => {
      faces.forEach((item) => item.classList.remove("is-up"));
      node.classList.remove("is-playing");
    }, 2600);
  }

  function bind(main) {
    const seen = new IntersectionObserver((entries) => entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
      seen.unobserve(entry.target);
      wave(entry.target);
    }), { threshold: 1 });
    main.querySelectorAll("[data-scene]").forEach((node) => {
      node.addEventListener("click", () => wave(node));
      seen.observe(node);
    });
  }

  return { draw, bind };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.sitemap = (function () {
  const HOME = "ana";
  const OPEN = ["ana", "dersler", "dersler/:id", "mufredat", "antrenorler", "piyon", "seviye", "basvuru", "basvuru-veli", "basvuru-alindi", "profil", "aydinlatma", "iletisim", "odeme/:id"];
  const WHEN_PUBLISHED = ["on-bilgi", "sozlesme", "iade"];
  const MOVED = { gruplar: "dersler" };
  const MENU = [
    { label: "Ana sayfa", to: "ana" },
    { label: "Dersler", to: "dersler" },
    { label: "Müfredat", to: "mufredat" },
    { label: "Antrenörler", to: "antrenorler" },
    { label: "Piyon", to: "piyon" },
    { label: "Profil", to: "profil" },
  ];
  const TABS = ["dersler", "mufredat", "antrenorler", "piyon"];
  const TABS_ON = ["ana", "dersler", "mufredat", "antrenorler", "piyon", "profil", "iletisim"];
  const LEGAL = [
    { label: "İletişim", to: "iletisim" },
    { label: "Aydınlatma metni", to: "aydinlatma" },
    { label: "Sözleşme", to: "sozlesme" },
    { label: "İade", to: "iade" },
  ];

  function isOpen(name) {
    if (WHEN_PUBLISHED.indexOf(name) !== -1) return globalThis.App.legal.published(name);
    if (name === "deneme") return Boolean(globalThis.App.trial);
    return OPEN.indexOf(name) !== -1;
  }

  function ready(items) {
    return items.filter((item) => item.to && isOpen(item.to));
  }

  function redirect(address, routeName) {
    if (Object.hasOwn(MOVED, address)) return MOVED[address];
    if (routeName && !isOpen(routeName)) return HOME;
    return null;
  }

  function tabs(routeName) {
    return TABS_ON.indexOf(routeName) === -1 ? [] : ready(MENU).filter((item) => TABS.indexOf(item.to) !== -1);
  }

  return { menu: () => ready(MENU), tabs, legal: () => ready(LEGAL), redirect };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router = (function () {
  const routes = [];
  const homes = { veli: "ana", hoca: "hoca-dersler", yonetici: "yonetim-hocalar" };
  const aliases = { paketler: "magaza-kredi", fiyatlar: "magaza-kredi" };
  const ROLES = ["veli", "hoca", "yonetici", "genel"];

  function register(route) {
    if (ROLES.indexOf(route.role) === -1) throw new Error("rota rolü eksik: " + route.name);
    routes.push(route);
  }

  function roles() {
    return routes.map((route) => ({ name: route.name, role: route.role }));
  }

  function list() {
    return routes.map((route) => route.name);
  }

  function prefixOf(route) {
    return route.name.slice(0, route.name.length - 3);
  }

  function isParam(route) {
    return route.name.slice(-3) === ":id";
  }

  function match(hash) {
    const exact = routes.find((route) => !isParam(route) && route.name === hash);
    if (exact) return { route: exact, param: null };
    const param = routes
      .filter((route) => isParam(route) && hash.indexOf(prefixOf(route)) === 0 && hash.length > prefixOf(route).length)
      .sort((x, y) => prefixOf(y).length - prefixOf(x).length)[0];
    if (param) return { route: param, param: hash.slice(prefixOf(param).length) };
    return null;
  }

  function example(name) {
    const route = routes.find((item) => item.name === name);
    if (!route) return null;
    if (!isParam(route)) return route.name;
    const id = route.sample(globalThis.App.store.state());
    return id ? prefixOf(route) + id : null;
  }

  function current() {
    return decodeURIComponent((globalThis.location.hash || "").replace(/^#/, ""));
  }

  function go(name) {
    if (current() === name) render();
    else globalThis.location.hash = name;
  }

  function home(role) {
    return homes[role] || homes.veli;
  }

  function render() {
    const main = document.getElementById("app");
    if (globalThis.App.fx) globalThis.App.fx.clear();
    globalThis.App.store.sweep();
    const hash = current() || home(globalThis.App.store.session().role);
    const closed = globalThis.App.shell.mvp;
    const alias = Object.hasOwn(aliases, hash) ? aliases[hash] : null;
    if (alias && !closed) {
      globalThis.location.replace("#" + alias);
      return;
    }
    const found = match(alias || hash);
    const target = closed ? globalThis.App.sitemap.redirect(hash, found ? found.route.name : null) : null;
    if (target) {
      globalThis.location.replace("#" + target);
      return;
    }
    if (found && found.route.role !== "genel" && found.route.role !== globalThis.App.store.session().role) {
      globalThis.App.store.setSession({ role: found.route.role });
    }
    globalThis.App.ui.settleFlash();
    globalThis.App.shell.render(found ? found.route : null);
    if (!found) {
      main.innerHTML = globalThis.App.ui.empty("Sayfa bulunamadı", "Bu adreste bir sayfa yok.", globalThis.App.ui.button("Ana sayfaya dön", { href: "#ana" }));
      main.setAttribute("data-route", "yok");
      return;
    }
    main.setAttribute("data-route", found.route.name);
    main.removeAttribute("data-state");
    document.title = found.route.title + " · Deneyim Satranç Online";
    found.route.render(main, found.param);
    globalThis.App.shell.celebrate(main);
    globalThis.App.ui.bindVideos(main);
    globalThis.App.ui.refreshLive();
    globalThis.App.ui.reveal(main);
    main.focus({ preventScroll: true });
    globalThis.scrollTo(0, 0);
    if (globalThis.App.fx) globalThis.App.fx.mount();
  }

  function calmMotion() {
    return Boolean(globalThis.matchMedia && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  const FLOW = ["ana", "dersler", "basvuru"];

  function flowStep() {
    const found = match(current() || home(globalThis.App.store.session().role));
    return found ? FLOW.indexOf(found.route.name) : -1;
  }

  function direction(from, to) {
    if (from === -1 || to === -1 || from === to) return "on";
    return to > from ? "ileri" : "geri";
  }

  let shownStep = -1;
  let turns = 0;

  function renderWithTransition() {
    const from = shownStep;
    shownStep = flowStep();
    const root = document.documentElement;
    if (calmMotion() || typeof document.startViewTransition !== "function") {
      render();
      return;
    }
    root.setAttribute("data-vt", direction(from, shownStep));
    turns += 1;
    const turn = turns;
    const transition = document.startViewTransition(render);
    const done = () => {
      if (turn === turns) root.removeAttribute("data-vt");
    };
    const quiet = () => null;
    transition.ready.catch(quiet);
    transition.updateCallbackDone.catch(quiet);
    transition.finished.then(done, done);
  }

  function start() {
    globalThis.addEventListener("hashchange", renderWithTransition);
    globalThis.App.ui.startLive();
    shownStep = flowStep();
    render();
  }

  document.addEventListener("DOMContentLoaded", start);

  return { register, list, roles, example, match, go, home, render, current, aliases, calmMotion };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.shell = (function () {
  const App = globalThis.App;
  const MVP = true;

  const menus = {
    veli: [
      { href: "dersler", label: "Dersler" },
      { href: "kurslar", label: "Kurslar" },
      { href: "hocalar", label: "Hocalar" },
      { href: "magaza", label: "Mağaza" },
      { href: "derslerim", label: "Derslerim", signedIn: true },
      { href: "bildirimler", label: "Bildirimler", signedIn: true, phoneOnly: true },
      { href: "piyon", label: "Piyon" },
      { href: "yardim", label: "Yardım" },
    ],
    hoca: [
      { href: "hoca-dersler", label: "Derslerim" },
      { href: "hoca-ders-ac", label: "Ders aç" },
      { href: "hoca-talepler", label: "Talepler" },
      { href: "hoca-musaitlik", label: "Müsaitlik" },
      { href: "hoca-profil", label: "Profil" },
    ],
    yonetici: [
      { href: "yonetim-hocalar", label: "Hocalar" },
      { href: "yonetim-veliler", label: "Veliler" },
      { href: "yonetim-odemeler", label: "Ödemeler" },
    ],
  };

  const ICONS = {
    ev: "<path d=\"M3 11.5 12 4l9 7.5\"/><path d=\"M5.5 10v10h5v-6h3v6h5V10\"/>",
    takvim: "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15.5\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/>",
    kitap: "<path d=\"M12 6.5C10 5 7 4.5 3.5 5v14c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5z\"/><path d=\"M12 6.5v14\"/>",
    kisi: "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 20.5c1.2-4 4.3-6 8-6s6.8 2 8 6\"/>",
    arti: "<rect x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"3\"/><path d=\"M12 8v8M8 12h8\"/>",
    gelen: "<path d=\"M3.5 13.5 6 5h12l2.5 8.5v6h-17z\"/><path d=\"M3.5 13.5H9l1 2.5h4l1-2.5h5.5\"/>",
    grup: "<circle cx=\"9\" cy=\"8.5\" r=\"3.5\"/><path d=\"M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5\"/><path d=\"M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.8.8 3 2.6 3.5 5.2\"/>",
    hedef: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
    plan: "<rect x=\"4.5\" y=\"3.5\" width=\"15\" height=\"17\" rx=\"2\"/><path d=\"M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4\"/>",
    video: "<rect x=\"2.5\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m15.5 10.5 6-3.5v10l-6-3.5\"/>",
    kart: "<rect x=\"2.5\" y=\"5\" width=\"19\" height=\"14\" rx=\"2\"/><path d=\"M2.5 9.5h19M6 15h4\"/>",
  };

  const tabs = {
    veli: [
      { href: "tanitim", label: "Ana sayfa", icon: "ev", routes: ["tanitim"] },
      { href: "dersler", label: "Dersler", icon: "takvim", routes: ["dersler", "ders-:id", "talep"] },
      { href: "magaza", label: "Mağaza", icon: "kitap", routes: ["magaza", "magaza-:id", "kurslar", "kurs-:id"] },
      { href: "hesap", label: "Hesabım", icon: "kisi", routes: ["hesap", "giris", "derslerim", "bildirimler", "odeme-:id", "odeme-linki-:id", "kurs-kayit-:id", "onay-:id", "iptal-:id", "ertele-:id"] },
    ],
    hoca: [
      { href: "hoca-dersler", label: "Derslerim", icon: "takvim", routes: ["hoca-dersler", "hoca-ders-:id"] },
      { href: "hoca-ders-ac", label: "Ders aç", icon: "arti", routes: ["hoca-ders-ac"] },
      { href: "hoca-talepler", label: "Talepler", icon: "gelen", routes: ["hoca-talepler"] },
      { href: "hoca-profil", label: "Profil", icon: "kisi", routes: ["hoca-profil", "hoca-musaitlik"] },
    ],
    yonetici: [
      { href: "yonetim-hocalar", label: "Hocalar", icon: "kisi", routes: ["yonetim-hocalar"] },
      { href: "yonetim-veliler", label: "Veliler", icon: "grup", routes: ["yonetim-veliler", "yonetim-veli-:id"] },
      { href: "yonetim-odemeler", label: "Ödemeler", icon: "kart", routes: ["yonetim-odemeler"] },
    ],
  };

  function icon(name) {
    return "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + ICONS[name] + "</svg>";
  }

  function tabBar(route) {
    const session = App.store.session();
    const name = route ? route.name : "";
    const signedIn = Boolean(App.auth.currentParent());
    const items = (tabs[session.role] || tabs.veli).map((tab) => {
      const on = tab.routes.indexOf(name) !== -1;
      const href = tab.href === "hesap" && !signedIn ? "giris" : tab.href;
      return "<a href=\"#" + href + "\" data-tab=\"" + tab.href + "\"" + (on ? " aria-current=\"page\"" : "") + ">" + icon(tab.icon) + "<span>" + tab.label + "</span></a>";
    }).join("");
    return "<div class=\"tabbar-inner tabs-" + (tabs[session.role] || tabs.veli).length + "\">" + items + "</div>";
  }

  const roles = [
    { id: "veli", label: "Veli" },
    { id: "hoca", label: "Hoca" },
    { id: "yonetici", label: "Yönetici" },
  ];

  function roleBar() {
    const session = App.store.session();
    const state = App.store.state();
    const ui = App.ui;
    const buttons = roles
      .map((role) => "<button type=\"button\" class=\"role" + (session.role === role.id ? " is-on" : "") + "\" data-role=\"" + role.id + "\" aria-pressed=\"" + (session.role === role.id) + "\">" + role.label + "</button>")
      .join("");
    const teacherPick = session.role === "hoca"
      ? "<label class=\"role-teacher\"><span class=\"sr-only\">Hoca</span><select id=\"role-teacher\">" +
        state.teachers.map((teacher) => "<option value=\"" + ui.esc(teacher.id) + "\"" + (teacher.id === session.teacherId ? " selected" : "") + ">" + ui.esc(teacher.name) + "</option>").join("") +
        "</select></label>"
      : "";
    return "<div class=\"rolebar-inner\"><span class=\"rolebar-label\">Demo</span><div class=\"roles\" role=\"group\" aria-label=\"Rol seç\">" + buttons + "</div>" + teacherPick +
      (session.role === "veli" && session.levelProfile ? "<button type=\"button\" class=\"role role-fresh\" id=\"demo-fresh\">Yeni veli<span class=\"role-long\"> gibi bak</span></button>" : "") +
      "<a class=\"role role-flows\" href=\"flows.html\" target=\"_blank\" rel=\"noopener\">Tüm akışlar</a>" +
      "<button type=\"button\" class=\"role role-reset\" id=\"demo-reset\">Demoyu sıfırla</button></div>";
  }

  function nav(route) {
    const session = App.store.session();
    const ui = App.ui;
    const active = route ? route.name : "";
    const signedIn = Boolean(App.auth.currentParent());
    const links = menus[session.role]
      .filter((item) => !item.signedIn || signedIn)
      .map((item) => "<a href=\"#" + item.href + "\"" + (item.phoneOnly ? " class=\"menu-phone\"" : "") + (active === item.href || (route && route.menu === item.href) ? " aria-current=\"page\"" : "") + ">" + item.label + "</a>")
      .join("");
    let account = "";
    if (session.role === "veli") {
      const parent = App.auth.currentParent();
      const view = parent ? App.rules.creditView(App.store.state(), parent.id, App.store.now()) : null;
      account = parent
        ? "<a class=\"nav-credit" + (view.endingSoon ? " is-warn" : "") + "\" href=\"#hesap\" data-test=\"kredi-rozeti\" aria-label=\"" + view.balance + " kredi, Hesabım\">" + ui.creditBadge(view.balance) +
          "<span class=\"nav-expiry\" data-test=\"bitis\">" + (view.expiresAt ? "Bitiş " + ui.shortDate(view.expiresAt) : "Paket yok") + "</span></a>" +
          "<a class=\"nav-bell\" href=\"#bildirimler\" data-test=\"zil\"" + (route && route.name === "bildirimler" ? " aria-current=\"page\"" : "") + "><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3a6 6 0 0 0-6 6v3.6L4.3 16h15.4L18 12.6V9a6 6 0 0 0-6-6zm-2.2 15a2.3 2.3 0 0 0 4.4 0z\"/></svg><span class=\"sr-only\">Bildirimler</span></a>" +
          "<a class=\"nav-account\" href=\"#hesap\">Hesabım</a><button type=\"button\" class=\"link\" id=\"sign-out\">Çıkış</button>"
        : "<a class=\"btn btn-small btn-ghost\" href=\"#giris\" data-test=\"ust-giris\">Giriş</a>";
    }
    return "<nav class=\"menu\" aria-label=\"Ana menü\">" + links + "</nav><div class=\"account\">" + account + "</div>";
  }

  function panelFooter() {
    const ui = App.ui;
    return "<div class=\"footer-inner footer-panel\"><p>" + ui.esc(App.data.club.name) + " · Demo panel. Veriler yalnız bu tarayıcıda durur.</p></div>";
  }

  function footer() {
    const ui = App.ui;
    const c = App.data.club.contact;
    return "<div class=\"footer-inner\">" +
      "<div><p class=\"logo logo-small\">DENEYİM <span>SATRANÇ</span></p><p>" + ui.esc(App.data.club.name) + "</p><p>" + ui.esc(c.address) + "</p>" +
      "<ul class=\"footer-links\"><li><a href=\"#magaza\" data-test=\"alt-magaza\">Mağaza</a></li><li><a href=\"#yardim\" data-test=\"alt-yardim\">Yardım</a></li><li><a href=\"#piyon\">Piyon</a></li><li><a href=\"#dersler\">Dersler</a></li><li><a href=\"#kurslar\">Kurslar</a></li><li><a href=\"#hocalar\">Hocalar</a></li><li><a href=\"#seviye\">Seviye tespiti</a></li><li><a href=\"#tanisma\">Ücretsiz tanışma</a></li><li><a href=\"#aydinlatma\">Aydınlatma metni</a></li><li><a href=\"flows.html\">Akış haritası</a></li></ul></div>" +
      "<ul class=\"contact\">" +
      "<li>Telefon: <a href=\"" + c.phoneHref + "\">" + ui.esc(c.phone) + "</a></li>" +
      "<li>WhatsApp: <a href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a></li>" +
      "<li>E-posta: <a href=\"mailto:" + c.email + "\">" + ui.esc(c.email) + "</a></li>" +
      "<li>Instagram: <a href=\"" + c.instagramHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.instagram) + "</a></li>" +
      "<li>YouTube: <a href=\"" + c.youtubeHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.youtube) + "</a></li>" +
      "</ul></div><p class=\"footer-note\">Bu sayfa bir demodur. Ödeme ve giriş gerçek değildir; veriler yalnız bu tarayıcıda durur.</p>";
  }

  function bind() {
    document.querySelectorAll("[data-role]").forEach((button) => {
      button.addEventListener("click", () => {
        const role = button.getAttribute("data-role");
        App.store.setSession({ role });
        App.router.go(App.router.home(role));
      });
    });
    const teacher = document.getElementById("role-teacher");
    if (teacher) {
      teacher.addEventListener("change", () => {
        App.store.setSession({ teacherId: teacher.value });
        App.router.render();
      });
    }
    const fresh = document.getElementById("demo-fresh");
    if (fresh) {
      fresh.addEventListener("click", () => {
        App.store.setSession({ levelProfile: null, parentId: null, flow: null });
        App.ui.toast("Yeni gelen veli gibi bakıyorsunuz. Seviye testiyle başlayın.");
        App.router.go("tanitim");
      });
    }
    document.getElementById("demo-reset").addEventListener("click", () => {
      App.ui.dialog({
        title: "Demoyu sıfırla",
        text: "Bu tarayıcıdaki bütün demo verisi silinir ve başlangıç verisi geri gelir.",
        confirmLabel: "Sıfırla",
        danger: true,
        onConfirm() {
          App.store.reset();
          App.ui.toast("Demo başlangıç haline döndü.");
          App.router.go("tanitim");
        },
      });
    });
    const signOut = document.getElementById("sign-out");
    if (signOut) {
      signOut.addEventListener("click", () => {
        App.auth.signOut();
        App.store.setSession({ flow: null, returnTo: null });
        App.router.go("tanitim");
      });
    }
  }

  const stickyRoutes = ["tanitim", "kurslar", "kurs-:id", "ders-:id", "hocalar", "magaza", "magaza-:id", "piyon", "yardim", "derslerim"];

  function stickyAction(route, parent) {
    const ui = App.ui;
    const c = App.data.club.contact;
    if (route.name === "yardim") return "<a class=\"btn btn-primary btn-wa\" href=\"" + ui.esc(c.whatsappHref) + "\" target=\"_blank\" rel=\"noopener\" data-test=\"sabit-cta\">WhatsApp'tan sorun</a>";
    if (route.name === "ders-:id") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"ayir\">Dersi ayır</button>";
    if (route.name === "piyon") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"piyon\">Erken erişime katıl</button>";
    if (route.name === "kurs-:id") return "<button type=\"button\" class=\"btn btn-primary\" data-test=\"sabit-cta\" data-sabit=\"gruplar\">Bu kursa kaydol</button>";
    if (parent) return "<a class=\"btn btn-primary\" href=\"#dersler\" data-test=\"sabit-cta\">Ders ayır</a>";
    return "<a class=\"btn btn-primary\" href=\"#tanisma\" data-test=\"sabit-cta\">Ücretsiz tanışma iste</a>";
  }

  function sticky(route) {
    const host = document.getElementById("sabit");
    if (!host) return;
    const session = App.store.session();
    const leveled = Boolean(route) && route.name === "tanitim" && Boolean(session.levelProfile) && Boolean(App.shopUi && App.shopUi.offer());
    const action = Boolean(route) && !leveled && session.role === "veli" && stickyRoutes.indexOf(route.name) !== -1 ? stickyAction(route, App.auth.currentParent()) : "";
    if (!action) {
      host.hidden = true;
      host.innerHTML = "";
      document.body.classList.remove("has-sabit");
      return;
    }
    host.innerHTML = "<div class=\"sabit-inner\">" + action + "</div>";
    host.hidden = false;
    document.body.classList.add("has-sabit");
    const toJoin = host.querySelector("[data-sabit=piyon]");
    if (toJoin) toJoin.addEventListener("click", () => {
      const cta = document.querySelector("#app [data-scroll]");
      if (cta) cta.click();
    });
    const toGroups = host.querySelector("[data-sabit=gruplar]");
    if (toGroups) toGroups.addEventListener("click", showGroups);
    const toBook = host.querySelector("[data-sabit=ayir]");
    if (toBook) {
      toBook.addEventListener("click", startBooking);
      globalThis.requestAnimationFrame(() => {
        if (!document.querySelector("#app [data-test=ayir]")) {
          host.hidden = true;
          document.body.classList.remove("has-sabit");
        }
      });
    }
  }

  function startBooking() {
    const target = document.querySelector("#app [data-test=ayir]");
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: App.router.calmMotion() ? "auto" : "smooth" });
    target.click();
  }

  function showGroups() {
    const target = document.querySelector("#app .course-groups-card");
    if (!target) return;
    target.classList.add("is-hedef");
    target.scrollIntoView({ block: "start", behavior: App.router.calmMotion() ? "auto" : "smooth" });
    const first = target.querySelector("[data-group]");
    if (first) first.focus({ preventScroll: true });
  }

  function bandAction(order) {
    const ui = App.ui;
    const flow = App.store.session().flow;
    if (order.kind === "kurs") return ui.button("Derslerim", { href: "#derslerim", kind: "ghost", "data-test": "onay-bandi-git" });
    if (flow && flow.kind === "ders" && flow.lessonId) return ui.button("Seçtiğiniz derse dönün", { href: "#ders-" + flow.lessonId, "data-test": "onay-bandi-git" });
    return ui.button("Ders ayır", { href: "#dersler", kind: "ghost", "data-test": "onay-bandi-git" });
  }

  function celebrate(main) {
    const session = App.store.session();
    const parent = App.auth.currentParent();
    if (session.role !== "veli" || !parent) return;
    const order = App.rules.uncelebrated(App.store.state(), parent.id);
    if (!order) return;
    const marked = App.rules.markCelebrated(App.store.state(), order.id, App.store.now());
    if (!marked.ok) return;
    App.store.save(marked.state);
    const ui = App.ui;
    const band = document.createElement("section");
    band.className = "approved-band";
    band.setAttribute("data-test", "onay-bandi");
    band.setAttribute("role", "status");
    band.innerHTML = ui.video({ name: "onay", ratio: "square", className: "clip-small", label: "Onay videosu: satranç tahtasının başında gülümseyen çocuk" }) + "<div><p class=\"success-title\">Kaydınız onaylandı</p>" +
      "<p>" + ui.esc(order.name) + " · Sipariş no " + ui.esc(order.id) + ". " + (order.kind === "kurs" ? "Kurs yeriniz kesinleşti." : "Krediler hesabınızda.") + "</p></div>" +
      bandAction(order);
    main.prepend(band);
    if (App.fx && App.fx.confetti) App.fx.confetti(band);
  }

  function isField(target) {
    return Boolean(target && target.matches && target.matches("input:not([type=checkbox]):not([type=radio]), textarea, select"));
  }

  document.addEventListener("focusin", (event) => {
    if (isField(event.target)) document.body.classList.add("is-typing");
  });
  function settleTyping() {
    const active = document.activeElement;
    if (!active || !active.closest || !active.closest("form")) document.body.classList.remove("is-typing");
  }

  document.addEventListener("focusout", () => {
    setTimeout(settleTyping, 0);
  });

  function consentBox(name, text) {
    return "<label class=\"consent\"><input type=\"checkbox\" name=\"" + name + "\" data-test=\"onay-kutusu\"><span>" + text +
      "</span></label><p class=\"small consent-link\">Ayrıntı: <a href=\"#aydinlatma\">Aydınlatma metni</a></p>";
  }

  function piyonForm(prefix) {
    const ui = App.ui;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    if (parent && App.rules.piyonNewsOn(state, parent.id)) {
      return "<div class=\"piyon-join\" data-test=\"piyon-katildi\">" + ui.notice("Piyon haber listesindesiniz (" + parent.email + "). Hesabım'dan kapatabilirsiniz. Bu demoda kimseye e-posta gönderilmez.", "ok") + (prefix === "piyon" ? "<p><a href=\"#piyon-sira\" data-test=\"sira-git\">Sıranızı görün</a></p>" : "") + "</div>";
    }
    const mine = App.store.session().piyonEmail;
    if (!parent && mine && (state.piyonList || []).some((item) => item.email === mine && item.active)) {
      return "<div class=\"piyon-join\" data-test=\"piyon-katildi\">" + ui.notice("Listeye eklendi (" + mine + "). Bu demoda kimseye e-posta gönderilmedi.", "ok") + (prefix === "piyon" ? "<p><a href=\"#piyon-sira\" data-test=\"sira-git\">Sıranızı görün</a></p>" : "") + "</div>";
    }
    if (parent) {
      return "<form class=\"piyon-join\" id=\"" + prefix + "-form\" data-mode=\"veli\" novalidate>" +
        ui.field("E-posta", "<input name=\"email\" type=\"email\" value=\"" + ui.esc(parent.email) + "\" readonly>") +
        "<p class=\"small\">Düğmeye basınca Piyon çıkış haberleri için ticari ileti onayı vermiş olursunuz. İstediğiniz an Hesabım'dan kapatırsınız. <a href=\"#aydinlatma\">Aydınlatma metni</a></p>" +
        "<p class=\"form-error\" role=\"alert\"></p>" +
        ui.button(prefix === "piyon" ? "Erken erişime katıl" : "Onaylıyorum, haber ver", { type: "submit", "data-test": "piyon-tek-tik" }) + (prefix === "piyon" ? draftLine() : ui.draftTag()) + "</form>";
    }
    return "<form class=\"piyon-join\" id=\"" + prefix + "-form\" data-mode=\"ziyaretci\" novalidate>" +
      ui.field("E-posta", "<input name=\"email\" type=\"email\" autocomplete=\"email\" required>") +
      consentBox("consent", "Piyon çıkınca bana e-postayla haber verilmesini kabul ediyorum (ticari ileti).") +
      "<p class=\"form-error\" role=\"alert\"></p>" +
      ui.button(prefix === "piyon" ? "Erken erişime katıl" : "Çıkınca haber ver", { type: "submit", "data-test": "piyon-katil" }) + (prefix === "piyon" ? draftLine() : ui.draftTag()) +
      "<p class=\"muted small\">Demo: e-posta yalnız bu tarayıcıda saklanır, kimseye gönderilmez.</p></form>";
  }

  function draftLine() {
    return "<p class=\"draft-line\" data-test=\"taslak\">Taslak, avukat onayı bekliyor</p>";
  }

  function bindPiyonForm(root, prefix) {
    const form = root.querySelector("#" + prefix + "-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const parent = App.auth.currentParent();
      const values = App.ui.formValues(form);
      const fields = form.getAttribute("data-mode") === "veli" && parent
        ? { parentId: parent.id, consent: true }
        : { email: values.email, consent: values.consent === "on" };
      const result = App.rules.joinPiyon(App.store.state(), fields, App.store.now());
      if (!result.ok) {
        form.querySelector(".form-error").textContent = result.reason === "onay" ? "Göndermek için onay kutusunu işaretleyin." : "Geçerli bir e-posta yazın.";
        return;
      }
      App.store.save(result.state);
      if (!fields.parentId) App.store.setSession({ piyonEmail: App.rules.normalizeEmail(values.email) });
      App.ui.toast("Listeye eklendi, bu demoda kimseye gönderilmedi.");
      if (prefix === "piyon") App.router.go("piyon-sira");
      else App.router.render();
    });
  }

  function fitText(card) {
    if (card.fit === "deneme") return "Denemek isteyene";
    if (card.fit === "haftalik") return "Haftada " + card.weeklyGroup + " grup dersi";
    return "Haftada " + card.weeklyGroup + " ders ya da bire bir";
  }

  function planCards(plans) {
    const ui = App.ui;
    const cards = App.rules.planCards(plans);
    const base = cards.find((card) => card.savePercent === 0) || cards[0];
    const items = cards.map((card) =>
      "<li class=\"plan" + (card.recommended ? " is-recommended" : "") + "\" data-plan=\"" + ui.esc(card.id) + "\">" +
      (card.recommended ? "<p class=\"plan-tag\">Önerilen</p>" : "") +
      "<h3 class=\"plan-name\">" + ui.esc(card.name) + "</h3>" +
      "<p class=\"plan-price\">" + ui.money(card.priceKurus) + "</p>" +
      "<p class=\"plan-fit\" data-test=\"kime\">" + ui.esc(fitText(card)) + "</p>" +
      "<p class=\"plan-mix\" data-test=\"karsilik\">30 günde " + card.groupLessons + " grup ya da " + card.oneToOneLessons + " bire bir ders</p>" +
      "<p class=\"plan-weeks\" data-test=\"hafta-karsilik\">" + ui.esc(card.weeksText) + "</p>" +
      "<p class=\"plan-unit\" data-test=\"ders-basi\">Ders başı <strong>" + ui.money(card.groupKurus) + "</strong></p>" +
      "<p class=\"plan-save" + (card.savePercent > 0 ? " is-save" : "") + "\" data-test=\"fark\">" +
      (card.savePercent > 0 ? "%" + card.savePercent + " daha ucuz" : "") + "</p>" +
      ui.button("Paketi al", { "data-buy": card.id, kind: card.recommended ? "primary" : "ghost", "aria-label": card.name + " paketini al" }) + "</li>").join("");
    return "<ul class=\"plans\">" + items + "</ul>" +
      "<p class=\"refund-line\" data-test=\"iade-satiri\">İlk alımda: 14 gün içinde ve hiç derse girilmediyse tam iade. " + ui.draftTag() + "</p>";
  }

  function bindBuy(root) {
    root.querySelectorAll("[data-buy]").forEach((button) => {
      button.addEventListener("click", () => {
        const planId = button.getAttribute("data-buy");
        const me = App.auth.currentParent();
        const ready = me && App.rules.isComplete(App.store.state(), me.id);
        const current = App.store.session().flow;
        if (current && current.kind === "ders" && ready) {
          App.store.setSession({ flow: Object.assign({}, current, { planId }) });
        } else {
          startFlow({ kind: "paket", planId, needsLogin: !ready, returnTo: "dersler" });
        }
        App.router.go(ready ? "odeme-" + planId : "giris");
      });
    });
  }

  const MENU_ICON = "<svg class=\"icon-open\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M5 7h14M5 12h14M5 17h14\"/></svg>" +
    "<svg class=\"icon-close\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M6 6l12 12M18 6L6 18\"/></svg>";
  const WIDE = "(min-width: 900px)";

  function pageLinks(items, current) {
    return items.map((item) => "<li><a href=\"#" + item.to + "\"" + (item.to === current ? " aria-current=\"page\"" : "") + ">" + item.label + "</a></li>").join("");
  }

  function menuToggle() {
    return document.querySelector("[data-menu-toggle]");
  }

  function menuIsOpen() {
    const toggle = menuToggle();
    return Boolean(toggle) && toggle.getAttribute("aria-expanded") === "true";
  }

  function setMenu(open) {
    const panel = document.getElementById("menu-panel");
    const toggle = menuToggle();
    if (!toggle) return;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("menu-open", open);
    ["app", "footer"].forEach((id) => {
      document.getElementById(id).inert = open;
    });
    if (!open) return;
    panel.style.top = document.querySelector(".topbar").getBoundingClientRect().bottom + "px";
    panel.scrollTop = 0;
    panel.querySelector("a").focus();
  }

  if (MVP) {
    document.addEventListener("click", (event) => {
      if (event.target.closest("[data-menu-toggle]")) setMenu(!menuIsOpen());
      else if (event.target.closest("#menu-panel a")) {
        setMenu(false);
        menuToggle().focus();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !menuIsOpen()) return;
      setMenu(false);
      menuToggle().focus();
    });
    globalThis.matchMedia(WIDE).addEventListener("change", (event) => {
      if (event.matches) setMenu(false);
    });
  }

  function mvpFooter() {
    const ui = App.ui;
    const c = App.data.club.contact;
    return "<div class=\"footer-inner\">" +
      "<div><p class=\"logo logo-small\">DENEYİM <span>SATRANÇ</span></p><p>" + ui.esc(App.data.club.name) + "</p><p>" + ui.esc(c.address) + "</p>" +
      "<ul class=\"footer-links\">" + pageLinks(App.sitemap.legal(), null) + "</ul></div>" +
      "<ul class=\"contact\">" +
      "<li>Telefon: <a href=\"" + c.phoneHref + "\">" + ui.esc(c.phone) + "</a></li>" +
      "<li>WhatsApp: <a href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a></li>" +
      "</ul></div>" + (App.data.applyEndpoint ? "" : "<p class=\"footer-note\">Taslak: başvurular henüz kaydedilmiyor, yalnız bu tarayıcıda duruyor.</p>");
  }

  function contactBar(label, href, stays, offer) {
    const c = App.data.club.contact;
    return "<aside class=\"page-bar" + (stays ? " page-bar-stays" : "") + "\" aria-label=\"Kulübe ulaşın\" data-fixed-bottom data-test=\"alt-cubuk\">" +
      "<a class=\"btn btn-ghost\" href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\" aria-label=\"WhatsApp'tan yaz\">Yaz</a>" +
      "<a class=\"btn btn-ghost\" href=\"" + c.phoneHref + "\" aria-label=\"Kulübü ara\">Ara</a>" +
      "<a class=\"btn btn-primary\" href=\"" + href + "\"" + (offer ? " data-offer=\"" + App.ui.esc(offer) + "\"" : "") + ">" + label + "</a></aside>";
  }

  function renderMvp(route) {
    const name = route ? route.name : "";
    const applying = ["dersler", "basvuru", "basvuru-veli", "basvuru-alindi", "odeme/:id"].indexOf(name) !== -1;
    const pages = pageLinks(App.sitemap.menu(), name);
    const apply = "<a class=\"btn btn-primary\" href=\"#dersler\" data-test=\"ust-basvuru\">Ön başvuru yap</a>";
    document.body.classList.add("is-mvp");
    document.getElementById("rolebar").innerHTML = "";
    document.getElementById("nav").innerHTML = "<nav class=\"site-menu\" aria-label=\"Sayfalar\" data-test=\"menu\"><ul>" + pages + "</ul>" + (applying ? "" : apply) + "</nav>" +
      "<a class=\"menu-toggle\" href=\"#profil\" aria-label=\"Profil\" data-test=\"profil-simge\"" + (name === "profil" ? " aria-current=\"page\"" : "") + "><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\">" + ICONS.kisi + "</svg></a>" +
      "<button type=\"button\" class=\"menu-toggle\" data-menu-toggle aria-label=\"Menü\" aria-expanded=\"false\" aria-controls=\"menu-panel\">" + MENU_ICON + "</button>";
    document.getElementById("menu-panel").innerHTML = "<div class=\"menu-body\"><ul class=\"menu-list\">" + pages + "</ul>" +
      "<div class=\"menu-actions\">" + (applying ? "" : "<a class=\"btn btn-primary\" href=\"#dersler\">Ön başvuru yap</a>") +
      "<a class=\"btn btn-ghost\" href=\"" + App.data.club.contact.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">WhatsApp'tan yazın</a></div>" +
      "<ul class=\"menu-legal\">" + pageLinks(App.sitemap.legal(), name) + "</ul></div>";
    const tabs = App.sitemap.tabs(name);
    const strip = document.getElementById("page-tabs");
    strip.hidden = !tabs.length;
    strip.innerHTML = tabs.length ? "<ul>" + pageLinks(tabs, name) + "</ul>" : "";
    setMenu(false);
    const bar = document.getElementById("tabbar");
    if (bar) bar.innerHTML = "";
    const foot = document.getElementById("footer");
    if (foot.getAttribute("data-kind") !== "mvp") {
      foot.setAttribute("data-kind", "mvp");
      foot.innerHTML = mvpFooter();
    }
    const host = document.getElementById("sabit");
    host.innerHTML = "";
    host.hidden = true;
    document.body.classList.remove("has-sabit");
  }

  function render(route) {
    if (MVP) {
      settleTyping();
      renderMvp(route);
      return;
    }
    sticky(route);
    settleTyping();
    document.getElementById("rolebar").innerHTML = roleBar();
    document.getElementById("nav").innerHTML = nav(route);
    const bar = document.getElementById("tabbar");
    if (bar) bar.innerHTML = tabBar(route);
    const current = document.querySelector(".menu [aria-current=page]");
    if (current) {
      const menu = current.parentElement;
      menu.scrollLeft = Math.max(0, current.offsetLeft - (menu.clientWidth - current.offsetWidth) / 2);
    }
    const foot = document.getElementById("footer");
    const panel = App.store.session().role !== "veli";
    const kind = panel ? "panel" : "site";
    if (foot.getAttribute("data-kind") !== kind) {
      foot.setAttribute("data-kind", kind);
      foot.innerHTML = panel ? panelFooter() : footer();
    }
    bind();
  }

  function flowSteps(lessonId) {
    const session = App.store.session();
    const flow = session.flow;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const ready = Boolean(parent && App.rules.isComplete(state, parent.id));
    const targetId = flow && flow.kind === "ders" ? flow.lessonId : lessonId;
    const lesson = targetId ? state.lessons.find((item) => item.id === targetId) : null;
    const lacks = () => !parent || !lesson || App.rules.balance(state, parent.id, App.store.now()) < App.rules.creditsOf(lesson);
    if (flow && (!lessonId || flow.kind !== "ders" || flow.lessonId === lessonId)) {
      const needsCredit = flow.kind === "paket" || flow.paid || lacks();
      return App.rules.flowSteps({ kind: flow.kind, needsLogin: flow.needsLogin, needsCredit });
    }
    if (!lessonId) return [];
    return App.rules.flowSteps({ kind: "ders", needsLogin: !ready, needsCredit: lacks() });
  }

  function stepLinks(lessonId) {
    const flow = App.store.session().flow;
    const id = lessonId || (flow && flow.lessonId);
    const links = { giris: "#giris", paket: "#odeme-" + ((flow && flow.planId) || recommendedPlanId()) };
    if (flow && flow.kind === "kurs") {
      links.grup = "#kurslar";
      links.odeme = "#kurs-kayit-" + flow.groupId;
    }
    if (id) links.ders = "#ders-" + id;
    if (flow && flow.paid) delete links.paket;
    return links;
  }

  function stepper(current, lessonId) {
    return App.ui.steps(flowSteps(lessonId), current, stepLinks(lessonId));
  }

  function recommendedPlanId() {
    const plans = App.store.state().plans.filter((plan) => plan.active);
    const found = plans.find((plan) => plan.recommended) || plans[0];
    return found ? found.id : null;
  }

  function startFlow(flow) {
    App.store.setSession({ flow, returnTo: flow.returnTo });
  }

  function endFlow() {
    App.store.setSession({ flow: null, returnTo: null });
  }

  function renewButton(parentId, view, kind) {
    const ui = App.ui;
    if (!view.expiresAt) return ui.button("Paket al", { href: "#magaza-kredi", kind });
    if (!view.endingSoon) return "";
    const planId = App.rules.lastPlanOf(App.store.state(), parentId);
    const plan = planId ? App.store.state().plans.find((item) => item.id === planId && item.active) : null;
    if (!plan) return ui.button("Paketi yenile", { href: "#magaza-kredi", kind });
    return ui.button("Aynı paketi yenile", { href: "#odeme-" + plan.id, kind: "primary", "data-test": "ayni-paket", "aria-label": "Aynı paketi yenile: " + plan.name + ", " + ui.money(plan.priceKurus) }) +
      "<p class=\"muted small renew-detail\" data-test=\"ayni-paket-detay\">" + ui.esc(plan.name) + ", " + ui.money(plan.priceKurus) + ". Paket kendiliğinden yenilenmez.</p>";
  }

  return { mvp: MVP, contactBar, celebrate, icon, renewButton, render, flowSteps, stepper, recommendedPlanId, startFlow, endFlow, consentBox, piyonForm, bindPiyonForm, planCards, bindBuy };
})();

;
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

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  const reasons = {
    kredi: "Krediniz bu ders için yetmiyor.",
    donem: "Bu ders paket döneminizin izin verdiği tarihten sonra.",
    dolu: "Bu derste boş yer kalmadı.",
    zaten: "Bu çocuk bu derse zaten kayıtlı.",
    basladi: "Bu ders başladı ya da bitti.",
    yok: "Bu ders artık açık değil.",
  };

  function teacherCard(teacher) {
    const ui = App.ui;
    if (!teacher) return "";
    const photo = teacher.photo
      ? "<img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"64\" height=\"64\">"
      : "<span class=\"avatar\" aria-hidden=\"true\">" + ui.esc(teacher.name.slice(0, 1)) + "</span>";
    return "<div class=\"teacher-card\">" + photo + "<div><p class=\"teacher-name\">" + ui.esc(teacher.name) + "</p><p class=\"muted small\">" +
      ui.esc(teacher.title) + (teacher.years ? ", " + teacher.years + " yıl" : "") + "</p></div></div>";
  }

  function cancelLine(lesson) {
    const ui = App.ui;
    const rules = App.rules;
    if (!rules.isRefundable(lesson, App.store.now())) {
      return ui.infoLine("İptal: ücretsiz iptal süresi geçti. İptal ederseniz kredi yanar.");
    }
    return ui.infoLine("Ücretsiz iptal: " + ui.dateTime(rules.freeCancelUntil(lesson)) + " saatine kadar. Sonra iptalde kredi yanar.");
  }

  function bookingBox(state, lesson, teacher) {
    const ui = App.ui;
    const rules = App.rules;
    const now = App.store.now();
    const parent = App.auth.currentParent();
    const cost = rules.creditsOf(lesson);
    const flow = App.store.session().flow;
    const inFlow = flow && flow.kind === "ders" && flow.lessonId === lesson.id;
    const mine = parent ? rules.activeBookings(state, lesson.id).find((item) => item.parentId === parent.id) : null;
    if (mine) {
      return ui.card(
        "<h2>Yeriniz ayrıldı</h2>" +
        ui.notice("Bu derste yeriniz var. Ders linki aşağıda.", "ok") +
        (teacher && teacher.meetUrl ? "<p class=\"muted small\">Ders linki (Google Meet)</p>" + ui.copyLink(teacher.meetUrl) : "") +
        ui.button("Ayırma ayrıntısı", { href: "#onay-" + mine.id, kind: "ghost" }),
        "booking-box",
      );
    }
    const head = "<h2>Yer ayır</h2><dl class=\"facts facts-tight\"><div><dt>Bu ders</dt><dd>" + cost + " kredi</dd></div>" +
      (parent ? "<div><dt>Krediniz</dt><dd>" + ui.creditBadge(rules.balance(state, parent.id, now)) + "</dd></div>" : "") + "</dl>";
    const paid = inFlow && flow.paid ? ui.notice("Krediler yüklendi. Ayırmayı onaylayın.", "ok") : "";
    if (!parent || !rules.isComplete(state, parent.id)) {
      return ui.card(head + cancelLine(lesson) + ui.button("Dersi ayır", { id: "book-start", "data-test": "ayir" }) +
        "<p class=\"muted small\">Ayırırken e-postanızla giriş yaparsınız. Şifre yok.</p>", "booking-box");
    }
    const balance = rules.balance(state, parent.id, now);
    if (balance < cost) {
      return ui.card(head + ui.notice("Krediniz bu ders için yetmiyor. Paket alınca bu derse geri dönersiniz.", "warn") + cancelLine(lesson) +
        ui.button("Paket seç ve ayır", { id: "book-pay", "data-test": "ayir" }), "booking-box");
    }
    const children = state.children.filter((item) => item.parentId === parent.id);
    const childField = children.length > 1
      ? ui.field("Çocuk", "<select name=\"childId\">" + children.map((child) => "<option value=\"" + ui.esc(child.id) + "\">" + ui.esc(child.name) + " (" + child.age + ")</option>").join("") + "</select>")
      : "<input type=\"hidden\" name=\"childId\" value=\"" + ui.esc(children[0].id) + "\"><p class=\"muted small\">Çocuk: " + ui.esc(children[0].name) + "</p>";
    return ui.card(
      head + paid +
      "<form id=\"book-form\" novalidate>" + childField + cancelLine(lesson) +
      "<p class=\"form-error\" id=\"book-error\" role=\"alert\"></p>" +
      ui.button("Dersi ayır (" + cost + " kredi)", { type: "submit", id: "book-submit", "data-test": "ayir" }) + "</form>",
      "booking-box",
    );
  }

  App.router.register({
    name: "ders-:id",
    role: "genel",
    menu: "dersler",
    title: "Ders",
    sample(state) {
      const first = state.lessons.find((item) => !item.cancelledAt && Date.parse(item.startsAt) > App.store.now().getTime());
      return first ? first.id : null;
    },
    render(main, id) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      const lesson = state.lessons.find((item) => item.id === id);
      if (!lesson) {
        main.innerHTML = ui.empty("Ders bulunamadı", "Bu ders silinmiş ya da hiç açılmamış.", ui.button("Derslere dön", { href: "#dersler" }));
        return;
      }
      const teacher = state.teachers.find((item) => item.id === lesson.teacherId);
      const left = rules.seatsLeft(state, lesson);
      const closed = lesson.cancelledAt || Date.parse(lesson.startsAt) <= App.store.now().getTime();
      const flow = App.store.session().flow;
      const inFlow = flow && flow.kind === "ders" && flow.lessonId === lesson.id;
      main.innerHTML =
        "<p class=\"back\"><a href=\"#dersler\">Derslere dön</a></p>" +
        (closed ? "" : App.shell.stepper(inFlow && (flow.paid || (flow.needsLogin && App.auth.currentParent())) ? "onay" : "ders", lesson.id)) +
        ui.pageHead(lesson.title, ui.dateTime(lesson.startsAt) + " (Türkiye saati)") +
        "<div class=\"split\"><div>" +
        ui.card(
          teacherCard(teacher) +
          "<dl class=\"facts\">" +
          "<div><dt>Seviye</dt><dd>" + ui.levelLabel(lesson.level) + "</dd></div>" +
          "<div><dt>Süre</dt><dd>" + lesson.durationMinutes + " dakika</dd></div>" +
          "<div><dt>Ders türü</dt><dd data-test=\"tur\">" + ui.seatsLabel(lesson) + "</dd></div>" +
          "<div><dt>Boş yer</dt><dd>" + (lesson.capacity === 1 ? (left ? "Tek çocuk, boş" : "Dolu") : left + " / " + lesson.capacity) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd>" + rules.creditsOf(lesson) + " kredi</dd></div>" +
          "<div><dt>Nerede</dt><dd>Online, Google Meet</dd></div></dl>" +
          "<div class=\"help-row\">" + ui.infoLine("Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.") +
          ui.hint("Kredi paketle gelir ve " + rules.PERIOD_DAYS + " gün geçerlidir. Ayırdığınızda dersin kredisi düşer. Ayrıntı Yardım ve Mağaza sayfasında.") + "</div>",
        ) +
        "</div><div>" +
        (closed ? ui.card(ui.notice(lesson.cancelledAt ? "Bu ders iptal edildi." : "Bu ders başladı ya da bitti.", "warn") + ui.button("Diğer derslere bak", { href: "#dersler" })) : bookingBox(state, lesson, teacher)) +
        "</div></div>";

      const start = main.querySelector("#book-start");
      if (start) {
        start.addEventListener("click", () => {
          App.store.track("ayirma_basladi");
          App.shell.startFlow({ kind: "ders", lessonId: lesson.id, needsLogin: true, paid: false, planId: null, returnTo: "ders-" + lesson.id });
          App.router.go("giris");
        });
      }
      const pay = main.querySelector("#book-pay");
      if (pay) {
        pay.addEventListener("click", () => {
          const current = App.store.session().flow;
          const keep = current && current.kind === "ders" && current.lessonId === lesson.id;
          if (!keep) App.store.track("ayirma_basladi");
          const planId = (keep && current.planId) || App.shell.recommendedPlanId();
          App.shell.startFlow({ kind: "ders", lessonId: lesson.id, needsLogin: keep ? current.needsLogin : false, paid: false, planId, returnTo: "ders-" + lesson.id });
          App.router.go("odeme-" + planId);
        });
      }
      const form = main.querySelector("#book-form");
      if (form) {
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const parent = App.auth.currentParent();
          const running = App.store.session().flow;
          if (!running || running.kind !== "ders" || running.lessonId !== lesson.id) App.store.track("ayirma_basladi");
          const result = rules.book(App.store.state(), { parentId: parent.id, childId: ui.formValues(form).childId, lessonId: lesson.id }, App.store.now());
          if (!result.ok) {
            main.querySelector("#book-error").textContent = reasons[result.reason] || "Ayırma yapılamadı.";
            return;
          }
          App.store.save(result.state);
          App.store.track("ayirma_bitti");
          App.store.setSession({ lastFlow: { bookingId: result.booking.id, steps: App.shell.flowSteps(lesson.id) } });
          App.shell.endFlow();
          App.router.go("onay-" + result.booking.id);
        });
      }
    },
  });
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "giris",
  role: "veli",
  title: "Giriş",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const session = App.store.session();
    const parent = App.auth.currentParent();
    const messages = {
      ad: "Adınızı ve soyadınızı yazın.",
      telefon: "05xx ile başlayan cep telefonu yazın ya da boş bırakın.",
      cocuk: "Çocuğunuzun adını yazın.",
      yas: "Yaş " + rules.MIN_AGE + " ile " + rules.MAX_AGE + " arasında olmalı.",
    };

    function nextRoute() {
      const flow = App.store.session().flow;
      const state = App.store.state();
      const me = App.auth.currentParent();
      if (flow && flow.kind === "ders") {
        const lesson = state.lessons.find((item) => item.id === flow.lessonId);
        if (lesson && rules.balance(state, me.id, App.store.now()) < rules.creditsOf(lesson)) {
          const planId = flow.planId || App.shell.recommendedPlanId();
          App.store.setSession({ flow: Object.assign({}, flow, { planId }) });
          return "odeme-" + planId;
        }
        return flow.returnTo || "ders-" + flow.lessonId;
      }
      if (flow && flow.kind === "paket") return "odeme-" + flow.planId;
      if (flow && flow.kind === "kurs") return "kurs-kayit-" + flow.groupId;
      const target = App.store.session().returnTo;
      return target || "derslerim";
    }

    const stepper = App.shell.stepper("giris");
    const lead = ui.infoLine("Şifre yok. E-postanıza tek kullanımlık kod gelir.", ui.hint("Demo: e-posta gönderilmez, kod ekranda görünür. Yeni hesapta yalnız adınızı ve çocuğunuzun adını ve yaşını isteriz. Telefonu sonra Hesabım'dan ekleyebilirsiniz."));

    if (parent && rules.isComplete(App.store.state(), parent.id)) {
      main.innerHTML = stepper + ui.pageHead("Giriş") + ui.card(
        "<p>" + ui.esc(parent.email) + " ile giriş yaptınız.</p>" +
        "<div class=\"actions\">" + ui.button("Devam et", { id: "continue" }) + "<button type=\"button\" class=\"link\" id=\"other-email\">Başka e-postayla gir</button></div>",
      );
      main.querySelector("#continue").addEventListener("click", () => App.router.go(nextRoute()));
      main.querySelector("#other-email").addEventListener("click", () => {
        App.auth.signOut();
        App.router.render();
      });
      return;
    }

    if (parent) {
      main.innerHTML = stepper + ui.pageHead("Giriş", parent.email) +
        ui.card(
          "<p class=\"stage-done\">E-posta doğrulandı.</p>" +
          "<h2>Hesabınızı açalım</h2><p class=\"muted\">Hoca derste çocuğunuzu adıyla tanısın diye bu üç bilgiyi istiyoruz.</p>" +
          "<form id=\"account-form\" novalidate>" +
          ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" value=\"" + ui.esc(parent.name) + "\" required>") +
          ui.field("Çocuğunuzun adı", "<input name=\"childName\" required>") +
          ui.field("Çocuğunuzun yaşı", "<input name=\"childAge\" type=\"number\" min=\"" + rules.MIN_AGE + "\" max=\"" + rules.MAX_AGE + "\" inputmode=\"numeric\" required>") +
          "<p class=\"muted small\">Telefon isteğe bağlı. Sonra Hesabım'dan ekleyebilirsiniz.</p>" +
          "<ul class=\"form-error\" id=\"account-errors\" role=\"alert\"></ul>" +
          ui.button("Kaydet ve devam et", { type: "submit" }) + "</form>",
        );
      main.querySelector("#account-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const values = ui.formValues(event.target);
        const result = rules.completeAccount(App.store.state(), parent.id, { name: values.name, phone: parent.phone, childName: values.childName, childAge: values.childAge }, App.store.now());
        if (!result.ok) {
          main.querySelector("#account-errors").innerHTML = result.errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
          return;
        }
        App.store.save(result.state);
        ui.toast("Hesabınız hazır.");
        App.router.go(nextRoute());
      });
      return;
    }

    const email = session.pendingEmail;
    const code = email ? App.auth.shownCode(email) : null;
    const emailPart = email && code
      ? "<p class=\"stage-done\">Kod gönderildi: <strong>" + ui.esc(email) + "</strong> <button type=\"button\" class=\"link\" id=\"change-email\">Değiştir</button></p>"
      : "<form id=\"email-form\" novalidate>" +
        ui.field("E-posta", "<input name=\"email\" type=\"email\" autocomplete=\"email\" required>") +
        "<p class=\"form-error\" id=\"email-error\" role=\"alert\"></p>" +
        ui.button("Kod gönder", { type: "submit" }) + "</form>";
    const codePart = email && code
      ? ui.notice("Demo: e-posta gönderilmez. Kodunuz: " + code, "info") +
        "<form id=\"code-form\" novalidate>" +
        ui.field("6 haneli kod", "<input name=\"code\" inputmode=\"numeric\" autocomplete=\"one-time-code\" maxlength=\"6\" required>") +
        "<p class=\"form-error\" id=\"code-error\" role=\"alert\"></p>" +
        ui.button("Kodu onayla", { type: "submit" }) + "</form>"
      : "";

    main.innerHTML = stepper + ui.pageHead("Giriş yapın", "E-postanıza gelen kodla girin. Hesabınız yoksa otomatik açılır.") + lead + ui.card(emailPart + codePart, "login-card") +
      "<p class=\"browse-link\" data-test=\"goz-at\">Önce bakmak mı istiyorsunuz? <a href=\"#dersler\">Girmeden göz atın</a></p>";

    const shown = main.querySelector(".notice");
    if (shown && code) shown.setAttribute("data-code", code);
    const change = main.querySelector("#change-email");
    if (change) {
      change.addEventListener("click", () => {
        App.store.setSession({ pendingEmail: null });
        App.router.render();
      });
    }
    const emailForm = main.querySelector("#email-form");
    if (emailForm) {
      emailForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = App.auth.requestCode(ui.formValues(event.target).email);
        if (!result.ok) {
          main.querySelector("#email-error").textContent = "Geçerli bir e-posta yazın.";
          return;
        }
        App.router.render();
        const input = document.querySelector("#code-form input[name=code]");
        if (input) input.focus();
      });
    }
    const codeForm = main.querySelector("#code-form");
    if (codeForm) {
      codeForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = App.auth.verify(email, ui.formValues(event.target).code);
        if (!result.ok) {
          main.querySelector("#code-error").textContent = "Kod yanlış. Ekrandaki kodu yazın.";
          return;
        }
        if (!rules.isComplete(App.store.state(), result.parent.id)) {
          App.router.render();
          return;
        }
        ui.toast("Giriş yaptınız.");
        App.router.go(nextRoute());
      });
    }
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hesap",
  role: "veli",
  title: "Hesabım",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    if (!parent) {
      main.innerHTML = ui.pageHead("Hesabım") + ui.empty("Giriş yapmadınız", "Hesabınızı görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    if (!rules.isComplete(App.store.state(), parent.id)) {
      main.innerHTML = ui.pageHead("Hesabım") + ui.empty("Hesabınız yarım kaldı", "Adınızı ve çocuğunuzu giriş ekranında ekleyin.", ui.button("Devam et", { href: "#giris" }));
      return;
    }
    const messages = {
      ad: "Adınızı ve soyadınızı yazın.",
      telefon: "05xx ile başlayan cep telefonu yazın ya da boş bırakın.",
      cocuk: "Çocuğunuzun adını yazın.",
      yas: "Yaş " + rules.MIN_AGE + " ile " + rules.MAX_AGE + " arasında olmalı.",
    };
    const children = App.store.state().children.filter((item) => item.parentId === parent.id);
    const view = rules.creditView(App.store.state(), parent.id, App.store.now());
    main.innerHTML = ui.pageHead("Hesabım", parent.email) +
      "<div class=\"account-quick\" data-test=\"hesap-hizli\"><p class=\"credit-strip\">" + ui.creditBadge(view.balance) +
      "<span>" + (view.expiresAt ? "Bitiş " + ui.esc(ui.shortDate(view.expiresAt)) : "Paket yok") + "</span></p>" +
      ui.button("Derslerim", { href: "#derslerim", kind: "ghost" }) + ui.button("Bildirimler", { href: "#bildirimler", kind: "ghost" }) +
      ui.button("Çıkış", { id: "account-sign-out", kind: "ghost" }) + "</div>" +
      ui.infoLine("Telefon isteğe bağlı. Yazarsanız hoca gerektiğinde size ulaşır.") +
      ui.card(
        "<h2>Bilgileriniz</h2><form id=\"profile-form\" novalidate>" +
        ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" value=\"" + ui.esc(parent.name) + "\" required>") +
        ui.field("Cep telefonu (isteğe bağlı)", "<input name=\"phone\" type=\"tel\" autocomplete=\"tel\" placeholder=\"05xx xxx xx xx\" value=\"" + ui.esc(parent.phone) + "\">") +
        "<ul class=\"form-error\" id=\"profile-errors\" role=\"alert\"></ul>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>",
      ) +
      ui.card(
        "<h2>Çocuklar</h2><ul class=\"plain\">" + children.map((child) => "<li>" + ui.esc(child.name) + " (" + child.age + ")</li>").join("") + "</ul>" +
        "<form id=\"child-form\" novalidate>" +
        "<div class=\"row-2\">" +
        ui.field("Çocuğun adı", "<input name=\"childName\" required>") +
        ui.field("Yaşı", "<input name=\"childAge\" type=\"number\" min=\"" + rules.MIN_AGE + "\" max=\"" + rules.MAX_AGE + "\" inputmode=\"numeric\" required>") +
        "</div><ul class=\"form-error\" id=\"child-errors\" role=\"alert\"></ul>" +
        ui.button("Çocuk ekle", { type: "submit", kind: "ghost" }) + "</form>",
      ) +
      ui.card(
        "<h2>Bildirim tercihleri</h2><label class=\"switch\"><input type=\"checkbox\" role=\"switch\" id=\"piyon-news\" data-test=\"piyon-anahtar\"" +
        (rules.piyonNewsOn(App.store.state(), parent.id) ? " checked" : "") + "><span class=\"switch-track\" aria-hidden=\"true\"></span>" +
        "<span><strong>Piyon haberleri</strong><span class=\"muted small line\">Piyon çıkınca " + ui.esc(parent.email) + " adresine haber (ticari ileti). Açık olması sizin onayınızdır.</span></span></label>" +
        "<p class=\"small\"><a href=\"#aydinlatma\">Aydınlatma metni</a> " + ui.draftTag() + "</p>",
      ) +
      "<p><button type=\"button\" class=\"link\" id=\"account-sign-out-end\">Çıkış yap</button></p>";

    function showErrors(target, errors) {
      main.querySelector(target).innerHTML = errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
    }

    main.querySelector("#piyon-news").addEventListener("change", (event) => {
      const result = rules.setPiyonNews(App.store.state(), parent.id, event.target.checked, App.store.now());
      if (!result.ok) return;
      App.store.save(result.state);
      ui.toast(event.target.checked ? "Piyon haberleri açıldı." : "Piyon haberleri kapatıldı.");
      App.router.render();
    });
    main.querySelectorAll("#account-sign-out, #account-sign-out-end").forEach((button) => {
      button.addEventListener("click", () => {
        App.auth.signOut();
        App.store.setSession({ flow: null, returnTo: null });
        App.router.go("tanitim");
      });
    });
    main.querySelector("#profile-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = rules.updateParent(App.store.state(), parent.id, ui.formValues(event.target));
      if (!result.ok) {
        showErrors("#profile-errors", result.errors);
        return;
      }
      App.store.save(result.state);
      ui.toast("Bilgileriniz kaydedildi.");
      App.router.render();
    });
    main.querySelector("#child-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(event.target);
      const me = App.auth.currentParent();
      const result = rules.completeAccount(App.store.state(), me.id, { name: me.name, phone: me.phone, childName: values.childName, childAge: values.childAge }, App.store.now());
      if (!result.ok) {
        showErrors("#child-errors", result.errors);
        return;
      }
      App.store.save(result.state);
      ui.toast("Çocuk eklendi.");
      App.router.render();
    });
  },
});

;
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

;
globalThis.App = globalThis.App || {};

globalThis.App.shopUi = (function () {
  const App = globalThis.App;
  const TABS = [
    { id: "kurs", label: "Canlı kurslar" },
    { id: "video", label: "Video ve müfredat" },
    { id: "program", label: "Ders programı" },
    { id: "kredi", label: "Kredi paketleri" },
  ];
  const CHAIR = "<path class=\"seat-back\" d=\"M5 6h5v24H5z\"/><path class=\"seat-top\" d=\"M5 26h28v4H5z\"/><path class=\"seat-back\" d=\"M6 30h3v14H6zM29 30h3v14h-3z\"/>";
  const CHILD = "<g class=\"seat-kid\"><circle cx=\"18\" cy=\"7.5\" r=\"5.5\"/><path d=\"M12 17c0-2.8 2.2-4 5-4h1c2.8 0 5 1.2 5 4v9H12z\"/><path d=\"M14 21h17v5H14z\"/><path d=\"M27 21h4v17h-4z\"/><path d=\"M27 36h8v3h-8z\"/><path d=\"M20 17l6 4-2 2-6-3z\"/></g>";
  const PAWN = "<svg class=\"shop-band-art\" viewBox=\"0 0 100 100\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M28 90h44v-8l-8-5c-3-10-4-19-3-27h6v-7h-7a13 13 0 1 0-20 0h-7v7h6c1 8 0 17-3 27l-8 5z\"/></svg>";

  function startText(group) {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(new Date(group.startsOn + "T12:00:00Z"));
  }

  function seatIcons(capacity, taken) {
    let out = "";
    for (let i = 0; i < capacity; i += 1) {
      const full = i < taken;
      out += "<svg class=\"seat-ic" + (full ? " is-taken" : " is-free") + "\" viewBox=\"0 0 40 44\" aria-hidden=\"true\" focusable=\"false\">" + CHAIR + (full ? CHILD : "") + "</svg>";
    }
    return "<span class=\"seat-row\" role=\"img\" aria-label=\"" + capacity + " koltuktan " + taken + " dolu, " + (capacity - taken) + " boş\">" + out + "</span>";
  }

  function band(offer, second, ctaKind) {
    const ui = App.ui;
    const teacher = App.store.state().teachers.find((item) => item.id === offer.group.teacherId);
    const who = offer.child ? offer.child.name : "Çocuğunuz";
    const forWho = offer.child ? offer.child.name + " için yeri ayır" : "Çocuğunuz için yeri ayır";
    const level = ui.levelLabel(offer.product.level);
    const days = offer.daysLeft === 0 ? "Bugün başlıyor" : "Başlangıca " + offer.daysLeft + " gün";
    return "<section class=\"shop-band\" data-test=\"seviye-blok\">" + PAWN + "<div class=\"shop-band-body\">" +
      "<p class=\"shop-band-label\"><span class=\"shop-badge\">Size özel</span><span>Seviye sonucunuza göre</span></p>" +
      "<h2 class=\"shop-band-title\" data-test=\"seviye-blok-baslik\">" + ui.esc(who) + " " + ui.esc(level) + " seviyesinde.</h2>" +
      (teacher ? "<div class=\"shop-band-teacher\"><img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"56\" height=\"56\"><div><p><strong>" + ui.esc(teacher.name) + "</strong></p><p>" + ui.esc(teacher.title) + ", grubun hocası</p></div></div>" : "") +
      "<div class=\"shop-band-facts\">" +
      "<div class=\"shop-fact\"><p class=\"shop-fact-big\" data-test=\"seviye-blok-yer\">" + offer.seatsLeft + " yer boş</p>" + seatIcons(offer.group.capacity, offer.taken) +
      "<p class=\"shop-fact-sub\">" + offer.enrolled + " çocuk kayıtlı, " + offer.group.capacity + " kişilik grup.</p></div>" +
      "<div class=\"shop-fact\"><p class=\"shop-fact-big\" data-test=\"seviye-blok-gun\">" + days + "</p><p class=\"shop-fact-sub\">" + ui.esc(startText(offer.group)) + ", " + ui.esc(offer.group.time) + ". " + offer.product.weeks + " hafta, haftada " + offer.product.perWeek + " ders.</p></div>" +
      "</div>" +
      "<div class=\"shop-band-cta\"><button type=\"button\" class=\"btn btn-" + (ctaKind || "hot") + "\" data-group=\"" + ui.esc(offer.group.id) + "\" data-test=\"seviye-blok-cta\">" + ui.esc(forWho) + "</button>" +
      (second || "<a class=\"shop-band-link\" href=\"#magaza-program\">Önce ders programı al</a>") + "</div>" +
      "</div></section>";
  }

  function askLevel() {
    const ui = App.ui;
    return "<section class=\"shop-ask\" data-test=\"seviye-cagri\"><div><h2>Önce seviyesini öğrenin</h2><p class=\"muted\">6 kısa soru. Sonuca göre uygun grubu ve boş yerleri burada görürsünüz.</p></div>" +
      ui.button("Ücretsiz seviye tespiti", { href: "#seviye", kind: "ghost" }) + "</section>";
  }

  function levelBlock() {
    const found = offer();
    if (found) return band(found);
    return App.store.session().levelProfile ? "" : askLevel();
  }

  function courseCard(state, group) {
    const ui = App.ui;
    const rules = App.rules;
    const product = state.courseProducts.find((item) => item.id === group.productId);
    const teacher = state.teachers.find((item) => item.id === group.teacherId);
    const left = rules.groupSeatsLeft(state, group.id);
    const seats = left === 0 ? "Grup dolu" : group.capacity + " kişilik grupta " + left + " yer boş";
    const parent = App.auth.currentParent();
    const asked = rules.hasInterest(state, group.id, parent ? parent.id : null);
    const action = left === 0
      ? (asked ? "<p class=\"shop-asked\" data-test=\"haber-verilecek\">Yer açılınca haber vereceğiz</p>" : ui.button("Yer açılınca haber ver", { kind: "ghost", "data-interest": group.id }))
      : ui.button("Bu gruba katıl", { kind: "primary", "data-group": group.id });
    return "<li class=\"shop-card\" data-test=\"kurs-karti\">" +
      "<h3>" + ui.esc(product.name) + " <span class=\"muted\">· " + ui.esc(product.ages) + "</span></h3>" +
      "<p class=\"muted\">" + ui.esc(product.summary) + "</p>" +
      "<p>" + product.weeks + " hafta, haftada " + product.perWeek + " ders, " + product.minutes + " dk</p>" +
      (teacher ? "<div class=\"shop-row\"><img class=\"shop-avatar\" src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"40\" height=\"40\"><div><p><strong>" + ui.esc(teacher.name) + "</strong></p><p class=\"muted small\">" + ui.esc(teacher.title) + "</p></div></div>" : "") +
      "<p><strong>" + ui.esc(App.courseUi.groupName(group)) + "</strong>, başlangıç " + ui.esc(startText(group)) + "</p>" +
      "<p class=\"shop-seat" + (left === 0 ? " is-full" : "") + "\" data-test=\"kontenjan\">" + seats + "</p>" +
      "<p class=\"shop-price\">" + ui.money(product.priceKurus) + "</p><p class=\"shop-unit\">Ders başı " + ui.money(rules.perLessonKurus(product)) + "</p>" +
      action + "</li>";
  }

  function soonCard(item, extra) {
    const ui = App.ui;
    const parent = App.auth.currentParent();
    const asked = App.rules.hasInterest(App.store.state(), item.id, parent ? parent.id : null);
    return "<li class=\"shop-card\" data-test=\"yakinda-karti\">" +
      "<p><span class=\"tag tag-warn\" data-test=\"yakinda\">Yakında</span></p>" +
      "<h3>" + ui.esc(item.name) + "</h3>" + extra +
      "<p class=\"muted small\" data-test=\"fiyat-karar\">Fiyat karar bekliyor</p>" +
      (asked ? "<p class=\"shop-asked\" data-test=\"haber-verilecek\">Çıkınca haber vereceğiz</p>" : ui.button("Haber ver", { kind: "ghost", "data-interest": item.id, "aria-label": item.name + ": çıkınca haber ver" })) +
      "</li>";
  }

  function panel(tab) {
    const ui = App.ui;
    const state = App.store.state();
    const shop = App.data.shop;
    if (tab === "kredi") return App.priceShelf();
    if (tab === "video") {
      return "<ul class=\"shop-grid\">" + shop.videos.map((item) => soonCard(item, "<p class=\"muted\">" + item.lessons + " kayıtlı ders · " + ui.esc(item.level) + "</p><p>" + ui.esc(item.text) + "</p>")).join("") + "</ul>";
    }
    if (tab === "program") {
      return "<ul class=\"shop-grid\">" + soonCard(shop.program, "<p>" + ui.esc(shop.program.text) + "</p><p class=\"muted\">" + ui.esc(shop.program.detail) + "</p>") + "</ul>";
    }
    const groups = (state.courseGroups || []).filter((item) => item.capacity > 1).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    return "<ul class=\"shop-grid\">" + groups.map((item) => courseCard(state, item)).join("") + "</ul>" +
      "<p class=\"muted small\">Bire bir koçluk için <a href=\"#kurs-kurs-birebir\">kurs sayfasına</a> bakın.</p>";
  }

  function bindInterest(root) {
    root.querySelectorAll("[data-interest]").forEach((button) => {
      button.addEventListener("click", () => {
        const parent = App.auth.currentParent();
        const result = App.rules.noteInterest(App.store.state(), { productId: button.getAttribute("data-interest"), parentId: parent ? parent.id : null }, App.store.now());
        if (!result.ok) return;
        App.store.save(result.state);
        App.ui.toast("Kaydedildi. Bu demoda kimseye e-posta gönderilmez.");
        App.router.render();
      });
    });
  }

  function render(main, tabId) {
    const ui = App.ui;
    const tab = TABS.find((item) => item.id === tabId) || TABS[0];
    main.setAttribute("data-state", "magaza:" + tab.id);
    const tabs = "<nav class=\"shop-tabs\" aria-label=\"Raflar\">" + TABS.map((item) =>
      (item.id === tab.id
        ? "<span data-shop-tab=\"" + item.id + "\" aria-current=\"page\">" + ui.esc(item.label) + "</span>"
        : "<a href=\"#magaza-" + item.id + "\" data-shop-tab=\"" + item.id + "\">" + ui.esc(item.label) + "</a>")).join("") + "</nav>";
    main.innerHTML = ui.pageHead("Mağaza", "Kulübün hocalarından canlı kurs ve kredi paketi. Video ders ve program yakında.") +
      (tab.id === "kurs" ? levelBlock() : "") + tabs + "<div class=\"shop-panel\" data-test=\"raf-" + tab.id + "\">" + panel(tab.id) + "</div>";
    App.courseUi.bindGroups(main);
    App.shell.bindBuy(main);
    bindInterest(main);
  }

  function offer() {
    const parent = App.auth.currentParent();
    return App.rules.levelOffer(App.store.state(), parent ? parent.id : null, App.store.session().levelProfile || null, App.store.now());
  }

  return { TABS, band, levelBlock, offer, render, startText };
})();

globalThis.App.router.register({
  name: "magaza",
  role: "genel",
  title: "Mağaza",
  render(main) {
    globalThis.App.shopUi.render(main, "kurs");
  },
});

globalThis.App.router.register({
  name: "magaza-:id",
  role: "genel",
  menu: "magaza",
  title: "Mağaza",
  sample() {
    return "kredi";
  },
  render(main, tabId) {
    globalThis.App.shopUi.render(main, tabId);
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "odeme-:id",
  role: "veli",
  menu: "magaza",
  title: "Ödeme",
  sample(state) {
    const found = state.plans.find((plan) => plan.recommended) || state.plans[0];
    return found ? found.id : null;
  },
  render(main, planId) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const plans = state.plans.filter((item) => item.active).sort((a, b) => a.sortOrder - b.sortOrder);
    const plan = plans.find((item) => item.id === planId);
    const routeName = "odeme-" + planId;
    if (!plan) {
      main.setAttribute("data-state", "odeme:bos");
      main.innerHTML = ui.empty("Paket bulunamadı", "Bu paket satışta değil.", ui.button("Paketlere dön", { href: "#magaza-kredi" }));
      return;
    }
    const parent = App.auth.currentParent();
    const back = "<p class=\"back\"><a href=\"#magaza-kredi\">Paketlere dön</a></p>";
    if (!parent || !rules.isComplete(state, parent.id)) {
      main.setAttribute("data-state", "odeme:giris-yok");
      main.innerHTML = back + ui.pageHead("Ödeme", plan.name + " · " + ui.money(plan.priceKurus)) +
        ui.card("<p>Ödeme için önce e-postanızla giriş yapın.</p>" + ui.button("Giriş yap", { id: "pay-login" }));
      main.querySelector("#pay-login").addEventListener("click", () => {
        const flow = App.store.session().flow;
        if (!flow) App.shell.startFlow({ kind: "paket", planId: plan.id, needsLogin: true, returnTo: "dersler" });
        App.router.go("giris");
      });
      return;
    }

    function flow() {
      return App.store.session().flow;
    }

    function validUntil() {
      return ui.date(new Date(App.store.now().getTime() + rules.PERIOD_DAYS * rules.DAY_MS).toISOString());
    }

    const current = flow();
    const forLesson = current && current.kind === "ders" ? state.lessons.find((item) => item.id === current.lessonId) : null;

    function summaryHtml() {
      const choices = plans.map((item) =>
        "<label class=\"plan-choice" + (item.id === plan.id ? " is-on" : "") + "\"><input type=\"radio\" name=\"planId\" value=\"" + ui.esc(item.id) + "\"" + (item.id === plan.id ? " checked" : "") + ">" +
        "<span class=\"plan-choice-name\">" + ui.esc(item.name) + (item.recommended ? " <span class=\"tag tag-small\">Önerilen</span>" : "") + "</span>" +
        "<span class=\"plan-choice-price\">" + ui.money(item.priceKurus) + "</span>" +
        "<span class=\"plan-choice-weeks\" data-test=\"hafta-karsilik\">" + ui.esc(rules.planWeeksText(item)) + "</span></label>").join("");
      return ui.card("<h2>Paket</h2><fieldset class=\"plan-choices\"><legend class=\"sr-only\">Paket seç</legend>" + choices + "</fieldset>" +
          ui.infoLine("Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.")) +
        ui.card(
          "<h2>Özet</h2><div data-test=\"ozet\"><dl class=\"facts\">" +
          "<div><dt>Paket</dt><dd>" + ui.esc(plan.name) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd>" + plan.credits + "</dd></div>" +
          "<div><dt>Geçerlilik</dt><dd>" + rules.PERIOD_DAYS + " gün, " + validUntil() + " tarihine kadar</dd></div></dl>" +
          upsell() +
          "<dl class=\"facts\"><div><dt>Toplam</dt><dd class=\"total\" data-test=\"toplam\">" + ui.money(plan.priceKurus) + "</dd></div></dl></div>" +
          ui.infoLine("Paket kendiliğinden yenilenmez."),
          "summary-card",
        );
    }

    function upsell() {
      const offer = rules.upgradeOffer(plans, plan.id);
      if (!offer) return "";
      return "<div class=\"upsell-line\" data-test=\"ust-paket\"><p><strong>" + ui.money(offer.addKurus) + " ekleyin, " + offer.moreGroupLessons + " grup dersi daha gelsin.</strong> Ders başı " + ui.money(offer.perNow) + " yerine " + ui.money(offer.perTop) + ".</p>" +
        ui.button(offer.top.credits + " krediye geç", { kind: "ghost", "data-upgrade": offer.top.id, "data-test": "ust-paket-gec" }) + "</div>";
    }

    function switchPlan(planIdNext) {
      const running = flow();
      if (running) App.store.setSession({ flow: Object.assign({}, running, { planId: planIdNext }) });
      globalThis.location.replace("#odeme-" + planIdNext);
    }

    function bindSummary(root) {
      root.querySelectorAll("[data-upgrade]").forEach((button) => {
        button.addEventListener("click", () => switchPlan(button.getAttribute("data-upgrade")));
      });
      root.querySelectorAll("input[name=planId]").forEach((input) => {
        input.addEventListener("change", () => switchPlan(input.value));
      });
    }

    function target() {
      const running = flow();
      if (running && running.kind === "ders") return running.returnTo || "ders-" + running.lessonId;
      return App.store.session().returnTo || "dersler";
    }

    App.checkout.mount(main, {
      routeName,
      statePrefix: "odeme",
      title: "Ödeme",
      lead: forLesson ? "Kredi yüklenince " + forLesson.title + " dersine dönüp yerinizi ayırırsınız." : "Paketi seçin, ön bilgilendirmeyi onaylayın, ödemeyi " + App.rules.PAY_PAGE_LABEL + " üzerinden yapın.",
      back,
      itemName: plan.name + " paketi, " + plan.credits + " kredi, " + rules.PERIOD_DAYS + " gün geçerli",
      amountKurus: plan.priceKurus,
      pending: App.checkout.pendingOrder(state, parent.id, "paket", plan.id),
      doneLine: plan.credits + " kredi hesabınıza yüklenir.",
      waitNote: "Krediler yalnız kulüp ödemeyi onaylayınca yüklenir.",
      waitActions: () => (target().indexOf("ders-") === 0 ? ui.button("Seçtiğiniz derse dön", { href: "#" + target(), kind: "ghost", "data-test": "derse-don" }) : ui.button("Derslere bak", { href: "#dersler", kind: "ghost" })),
      summaryHtml,
      bindSummary,
      orderInput: () => ({ parentId: App.auth.currentParent().id, kind: "paket", refId: plan.id }),
      orderError: () => "Bu paket satışta değil.",
      afterLink() {
        const running = flow();
        if (running && running.kind === "ders") App.store.setSession({ flow: Object.assign({}, running, { paid: true, planId: plan.id }) });
        else App.shell.endFlow();
      },
    });
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "odeme-linki-:id",
  role: "genel",
  menu: "hesap",
  title: "Ödeme linki (demo)",
  sample(state) {
    const list = (state.orders || []).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list.length ? list[0].id : null;
  },
  render(main, orderId) {
    const App = globalThis.App;
    const ui = App.ui;
    const order = (App.store.state().orders || []).find((item) => item.id === orderId);
    if (!order) {
      main.setAttribute("data-state", "link:bos");
      main.innerHTML = ui.empty("Ödeme linki bulunamadı", "Bu sipariş numarasıyla bir ödeme yok.", ui.button("Ana sayfaya dön", { href: "#tanitim" }));
      return;
    }
    const states = {
      "bekliyor": ["Link henüz açılmadı", "Sitedeki ödeme adımından linki açın."],
      "basarili": ["Ödeme alındı", "Kulüp ödemeyi onayladı."],
      "basarisiz": ["Ödeme tamamlanmadı", "Sitedeki ödeme adımından yeniden deneyin."],
      "iade": ["Ödeme iade edildi", "Kulüp bu ödemeyi iade etti."],
      "odeme-bekliyor": ["Ödeme kulübün onayını bekliyor", "Kulüp ödemeyi görünce onaylar. Siteye dönebilirsiniz."],
      "onaylandi": ["Ödeme onaylandı", "Kulüp ödemeyi onayladı."],
      "iptal": ["Sipariş kapandı", order.failReason === "sure" ? "24 saat içinde onaylanmadığı için sipariş düştü." : "Kulüp ödemeyi görmediği için siparişi iptal etti."],
    };
    const view = states[order.status] || ["Sipariş", ""];
    main.setAttribute("data-state", "link:" + order.status);
    main.innerHTML = "<div class=\"link-demo\" data-test=\"link-sayfasi\">" +
      "<p class=\"tag tag-demo\" data-test=\"demo-etiket\">Demo: gerçek sitede burada " + ui.esc(App.rules.PAY_PAGE_LABEL) + " açılır</p>" +
      "<div class=\"link-head\"><span class=\"gateway-lock\" aria-hidden=\"true\"></span><div><h1 class=\"link-brand\">" + ui.esc(ui.capital(App.rules.PAY_PAGE_LABEL)) + "</h1><p class=\"muted small\">" + ui.esc(App.data.club.name) + "</p></div></div>" +
      "<dl class=\"facts facts-tight\"><div><dt>Sipariş no</dt><dd>" + ui.esc(order.id) + "</dd></div>" +
      "<div><dt>Ürün</dt><dd>" + ui.esc(order.name) + "</dd></div>" +
      "<div><dt>Tutar</dt><dd class=\"gateway-amount\">" + ui.money(order.amountKurus) + "</dd></div></dl>" +
      ui.notice(view[0] + ". " + view[1], order.status === "onaylandi" ? "ok" : order.status === "iptal" ? "warn" : "info") +
      "<p class=\"muted small\">Kart bilgisi bu demoda istenmez. Gerçek sitede kart bilgisi bu sayfada girilir.</p>" +
      "<div class=\"actions\">" + ui.button("Siteye dön", { href: "#hesap", "data-test": "siteye-don" }) + "</div></div>";
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "onay-:id",
  role: "veli",
  menu: "derslerim",
  title: "Ders onayı",
  sample(state) {
    const parentId = globalThis.App.store.session().parentId;
    const now = globalThis.App.store.now().getTime();
    const found = state.bookings.find((booking) => {
      const lesson = state.lessons.find((item) => item.id === booking.lessonId);
      return booking.parentId === parentId && !booking.cancelled && lesson && Date.parse(lesson.startsAt) > now;
    });
    return found ? found.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.innerHTML = ui.pageHead("Ders onayı") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi ayırmalarınızı görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    const teacher = state.teachers.find((item) => item.id === lesson.teacherId) || { name: "", meetUrl: "" };
    const child = state.children.find((item) => item.id === booking.childId);
    const now = App.store.now();
    const view = rules.creditView(state, parent.id, now);
    const refundable = rules.isRefundable(lesson, now);
    const status = booking.cancelled || lesson.cancelledAt
      ? ui.notice("Bu ayırma iptal edildi.", "warn")
      : "<div class=\"success\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Yeriniz ayrıldı</p><p class=\"muted\">Onay e-postası Bildirimler sayfasında. Gerçek sitede e-posta ile gelir.</p></div></div>";

    const last = App.store.session().lastFlow;
    const stepper = last && last.bookingId === booking.id ? ui.steps(last.steps, "onay", { ders: "#ders-" + lesson.id }) : "";
    main.innerHTML =
      stepper + ui.pageHead("Ders onayı") + status +
      ui.card(
        "<h2>" + ui.esc(lesson.title) + "</h2>" +
        "<dl class=\"facts\">" +
        "<div><dt>Tarih ve saat</dt><dd data-test=\"onay-saat\">" + ui.dateTime(lesson.startsAt) + " (Türkiye saati)</dd></div>" +
        "<div><dt>Hoca</dt><dd>" + ui.esc(teacher.name) + "</dd></div>" +
        "<div><dt>Çocuk</dt><dd>" + ui.esc(child ? child.name : "") + "</dd></div>" +
        "<div><dt>Düşen kredi</dt><dd>" + rules.creditsOf(lesson) + " kredi</dd></div>" +
        "<div><dt>Kalan kredi</dt><dd data-test=\"kalan\">" + view.balance + " kredi</dd></div></dl>" +
        (refundable
          ? "<div class=\"guarantee\" data-test=\"guvence\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"guarantee-title\" data-test=\"iptal-son\">" + ui.esc(ui.dateTime(rules.freeCancelUntil(lesson)) + " saatine kadar ücretsiz iptal.") + "</p>" +
            "<p class=\"small\">İptal ederseniz " + rules.creditsOf(lesson) + " kredi hesabınıza geri gelir. Sonrasında iptalde kredi yanar.</p></div></div>"
          : "<p class=\"info-line\" data-test=\"iptal-son\">Ücretsiz iptal süresi geçti. İptal ederseniz kredi yanar.</p>") +
        "<h3 class=\"sub\">Ders linki</h3>" +
        (teacher.meetUrl ? ui.copyLink(teacher.meetUrl) : ui.notice("Hocanın ders linki yok. Kulüp size ulaşacak.", "warn")) +
        "<p class=\"muted small\">Derse katıl düğmesi Derslerim sayfasında, ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.</p>" +
        "<details class=\"prep\" data-test=\"derse-hazirlan\"><summary class=\"btn btn-ghost\">Derse hazırlan</summary><ul class=\"prep-list\">" +
          "<li>Tahta ve taşlar masada.</li><li>Kamera tahtayı görsün.</li><li>Dersten " + rules.JOIN_EARLY_MINUTES + " dk önce bağlanın.</li></ul></details>" +
        "<p><a class=\"calendar-link\" data-test=\"takvim\" href=\"" + ui.esc(rules.calendarUrl(lesson, teacher)) + "\" target=\"_blank\" rel=\"noopener\">Google Takvim'e ekle</a></p>",
        "confirm-card",
      ) +
      "<div class=\"actions\">" + ui.button("Derslerim'e git", { href: "#derslerim", id: "to-mine" }) + "</div>";
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.nextStepUi = (function () {
  const App = globalThis.App;
  const LABELS = { seviye: "Seviye tespiti", tanisma: "Tanışma dersi", paket: "İlk paket" };

  function offerLabel(state, offer) {
    if (offer.kind === "kurs") {
      const group = App.courseUi.group(state, offer.refId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      return item ? item.name + " kursu, " + App.courseUi.groupName(group) : "Kurs";
    }
    const plan = state.plans.find((item) => item.id === offer.refId);
    return plan ? plan.name + " paketi" : "Paket";
  }

  function card(parentId) {
    const ui = App.ui;
    const state = App.store.state();
    const step = App.rules.nextStepFor(state, parentId, App.levelUi.profile());
    if (!step) return "";
    if (step.allDone && !step.note && !step.offer) return "";
    const teacher = state.teachers.find((item) => item.id === step.lead.teacherId);
    const items = step.steps.map((item) => "<li class=\"step " + (item.done ? "step-done" : "step-now") + "\" data-step=\"" + item.id + "\" data-done=\"" + item.done + "\">" +
      "<span>" + ui.esc(LABELS[item.id]) + (item.done ? " (tamam)" : "") + "</span></li>").join("");
    const needsLevel = !step.steps[0].done;
    const action = needsLevel
      ? ui.button("Seviye tespiti yap", { href: "#seviye", "data-test": "siradaki-adim-git" })
      : step.offer
        ? ui.button("Hocanın önerisine bak", { href: "#oneri-" + step.offer.id, "data-test": "siradaki-adim-git" })
        : ui.button("Derslere bak", { href: "#dersler", "data-test": "siradaki-adim-git" });
    return "<section class=\"card next-step\" data-test=\"siradaki-adim\"><p class=\"eyebrow-dark\">" + (step.allDone ? "Hocanızın notu" : "Sıradaki adım") + "</p>" +
      (step.allDone ? "" : "<nav class=\"stepper\" aria-label=\"Başlangıç adımları\"><ol>" + items + "</ol></nav>") +
      (step.note ? "<p class=\"teacher-note\" data-test=\"hoca-notu\">\u201C" + ui.esc(step.note) + "\u201D <span class=\"muted small\">" + ui.esc(teacher ? teacher.name : "Hoca") + "</span> " + ui.draftTag("Taslak: örnek not") + "</p>" : "") +
      "<p data-test=\"hoca-onerisi\">Önerilen: <strong>" + ui.esc(step.offer ? offerLabel(state, step.offer) : "hoca henüz öneri göndermedi") + "</strong></p>" +
      "<p>" + action + "</p></section>";
  }

  return { card };
})();

globalThis.App.router.register({
  name: "derslerim",
  role: "veli",
  title: "Derslerim",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    if (!parent) {
      main.innerHTML = ui.pageHead("Derslerim") + ui.empty("Giriş yapmadınız", "Derslerinizi görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const state = App.store.state();
    const now = App.store.now();
    const view = rules.creditView(state, parent.id, now);
    const next = rules.nextLesson(state, parent.id, now);
    const mine = state.bookings
      .filter((booking) => booking.parentId === parent.id)
      .map((booking) => ({ booking, lesson: state.lessons.find((item) => item.id === booking.lessonId), child: state.children.find((item) => item.id === booking.childId) }))
      .filter((row) => row.lesson)
      .sort((a, b) => Date.parse(a.lesson.startsAt) - Date.parse(b.lesson.startsAt));
    const enrolled = (state.enrollments || []).filter((row) => row.parentId === parent.id).map((row) => {
      const group = App.courseUi.group(state, row.groupId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      return item ? "<li class=\"booking\" data-enrollment=\"" + ui.esc(row.id) + "\"><div><p class=\"booking-when\">Her " + ui.esc(App.courseUi.groupName(group)) + "</p><p><strong>" + ui.esc(item.name) + "</strong> · " + item.weeks + " hafta · Başlangıç " + ui.esc(App.courseUi.startDate(group)) + "</p></div></li>" : "";
    }).join("");
    const preRows = rules.preEnrollmentsFor(state, parent.id).map((row) => {
      const group = App.courseUi.group(state, row.groupId);
      const item = group ? App.courseUi.product(state, group.productId) : null;
      if (!item) return "";
      const status = row.status === "olustu"
        ? "Grup tamamlandı. Ödeme için size haber veririz."
        : "Grubun başlaması için " + row.studentsNeeded + " öğrenci daha gerekiyor. Şimdi ödeme yok.";
      return "<li class=\"booking\" data-pre=\"" + ui.esc(row.id) + "\"><div><p class=\"booking-when\" data-test=\"on-kayit-grup\">Her " + ui.esc(App.courseUi.groupName(group)) + "</p>" +
        "<p><strong data-test=\"on-kayit-kurs\">" + ui.esc(item.name) + "</strong></p><p class=\"muted\" data-test=\"on-kayit-durum\">" + status + "</p>" + (row.status === "olustu" ? ui.draftTag("Taslak: ödeme adımı netleşecek") : "") + "</div></li>";
    }).join("");
    const isUpcoming = (row) => !row.booking.cancelled && !row.lesson.cancelledAt && rules.lessonEnd(row.lesson) > now.getTime();
    const upcoming = mine.filter((row) => isUpcoming(row) && (!next || row.booking.id !== next.booking.id));
    const rest = mine.filter((row) => !isUpcoming(row)).reverse();

    function teacherOf(lesson) {
      return state.teachers.find((item) => item.id === lesson.teacherId) || { name: "", meetUrl: "" };
    }

    function nextCard() {
      if (!next) {
        return ui.card(ui.empty("Yaklaşan dersiniz yok", "Takvimden bir ders seçin.", ui.button("Dersleri gör", { href: "#dersler" })), "next-card is-empty");
      }
      const teacher = teacherOf(next.lesson);
      const child = state.children.find((item) => item.id === next.booking.childId);
      return "<section class=\"card next-card\" data-test=\"siradaki\" data-booking=\"" + ui.esc(next.booking.id) + "\">" +
        "<p class=\"eyebrow-dark\">Sıradaki ders</p>" +
        "<h2>" + ui.esc(next.lesson.title) + "</h2>" +
        "<p class=\"next-when\">" + ui.dateTime(next.lesson.startsAt) + " (Türkiye saati) · " + next.lesson.durationMinutes + " dk</p>" +
        "<p class=\"countdown\" data-countdown=\"" + ui.esc(next.lesson.startsAt) + "\">" + ui.countdown(Date.parse(next.lesson.startsAt) - now.getTime()) + "</p>" +
        "<p class=\"muted\">" + ui.esc(teacher.name) + " · " + ui.seatsLabel(next.lesson) + " · " + ui.esc(child ? child.name : "") + "</p>" +
        (teacher.meetUrl ? ui.joinButton(next.lesson, teacher.meetUrl) + "<p class=\"muted small\">Ders linki</p>" + ui.copyLink(teacher.meetUrl) : ui.notice("Hocanın ders linki yok.", "warn")) +
        (Date.parse(next.lesson.startsAt) > now.getTime() ? "<p class=\"next-cancel\"><a href=\"#iptal-" + ui.esc(next.booking.id) + "\">Bu dersi iptal et</a>" + moveLink(next) + "</p>" : "") +
        "</section>";
    }

    function moveLink(row) {
      if (row.lesson.capacity === 1) return "";
      if (!rules.isRefundable(row.lesson, now)) return "<span class=\"move-off\" data-test=\"ertele-pasif\" aria-disabled=\"true\">Başka saate al (" + rules.CANCEL_HOURS + " saatten az kaldı)</span>";
      return "<a href=\"#ertele-" + ui.esc(row.booking.id) + "\" data-test=\"ertele\">Başka saate al</a>";
    }

    function upcomingRow(row) {
      const teacher = teacherOf(row.lesson);
      return "<li class=\"booking\" data-booking=\"" + ui.esc(row.booking.id) + "\"><div><p class=\"booking-when\">" + ui.dateTime(row.lesson.startsAt) + "</p>" +
        "<p><strong>" + ui.esc(row.lesson.title) + "</strong> · " + ui.seatsLabel(row.lesson) + " · " + ui.esc(teacher.name) + "</p><p class=\"muted\">" + ui.esc(row.child ? row.child.name : "") + "</p></div>" +
        "<div class=\"actions\">" + (row.lesson.capacity === 1 ? "" : rules.isRefundable(row.lesson, now)
          ? ui.button("Başka saate al", { href: "#ertele-" + row.booking.id, kind: "ghost btn-small", "data-test": "ertele" })
          : ui.button("Başka saate al", { kind: "ghost btn-small", disabled: "", title: "Derse " + rules.CANCEL_HOURS + " saatten az kaldı", "data-test": "ertele-pasif" })) +
        ui.button("İptal", { href: "#iptal-" + row.booking.id, kind: "ghost btn-small" }) + "</div></li>";
    }

    function pastRow(row) {
      let status = "Ders yapıldı";
      let tone = "";
      if (row.booking.cancelled) {
        status = row.booking.cancelled.by === "hoca" ? "Hoca iptal etti, kredi geri geldi" : row.booking.cancelled.refunded ? "İptal ettiniz, kredi geri geldi" : "Geç iptal, kredi yandı";
        tone = row.booking.cancelled.refunded ? "ok" : "warn";
      } else if (row.lesson.cancelledAt) status = "Ders iptal edildi";
      else if (row.booking.attended === true) {
        status = "Geldi";
        tone = "ok";
      } else if (row.booking.attended === false) {
        status = "Gelmedi, kredi geri gelmez";
        tone = "warn";
      }
      return "<li class=\"booking is-past\"><div><p class=\"booking-when\">" + ui.dateTime(row.lesson.startsAt) + "</p><p>" + ui.esc(row.lesson.title) + " · " + ui.esc(row.child ? row.child.name : "") + "</p></div>" +
        "<p class=\"status status-" + (tone || "plain") + "\">" + status + "</p></li>";
    }

    const credit = ui.card(
      "<div class=\"credit-head\"><div><p class=\"muted\">Kalan kredi</p><p class=\"credit-big\" data-test=\"bakiye\">" + view.balance + "</p></div>" +
      "<div>" + (view.expiresAt ? "<p class=\"muted\">En yakın bitiş</p><p>" + ui.date(view.expiresAt) + " (" + view.daysLeft + " gün)</p>" : "<p class=\"muted\">Paketiniz yok</p>") + "</div></div>" +
      (rules.reservedCredits(state, parent.id) ? "<p class=\"muted small\" data-test=\"ayrilmis-derslerim\">Ayrılmış " + rules.reservedCredits(state, parent.id) + " kredi: hoca onayı bekleyen talep. <a href=\"#talep\">Talepler</a></p>" : "") +
      (view.endingSoon ? ui.notice("Paketinizin bitmesine " + view.daysLeft + " gün kaldı. Kalan krediniz o gün yanar.", "warn") : "") +
      App.shell.renewButton(parent.id, view, "ghost btn-small"),
      "credit-card",
    );

    main.innerHTML = ui.pageHead("Derslerim", parent.name ? "Merhaba " + parent.name + "." : parent.email) +
      "<div class=\"help-row\">" + ui.infoLine("Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.") +
        ui.hint("Bağlanamazsanız önce saati kontrol edin: saatler Türkiye saatidir. Sonra tarayıcınızı ve Meet'i deneyin. Ayrıntı Yardım sayfasında.") + "</div>" +
      "<div class=\"split\"><div>" + nextCard() + "</div><div>" + credit + "</div></div>" +
      App.nextStepUi.card(parent.id) +
      App.levelUi.progressCard(parent.id) +
      "<p>" + ui.button("Hocadan ders iste", { href: "#talep", kind: "ghost" }) + "</p>" +
      (preRows ? "<section class=\"block\"><h2>Ön kayıtlarınız</h2><ul class=\"bookings\" data-test=\"on-kayitlarim\">" + preRows + "</ul></section>" : "") +
      (enrolled ? "<section class=\"block\"><h2>Kurslarım</h2><ul class=\"bookings\" data-test=\"kurslarim\">" + enrolled + "</ul></section>" : "") +
      (upcoming.length ? "<section class=\"block\"><h2>Diğer yaklaşan dersler</h2><ul class=\"bookings\">" + upcoming.map(upcomingRow).join("") + "</ul></section>" : "") +
      (rest.length ? "<section class=\"block\"><h2>Geçmiş ve iptal</h2><ul class=\"bookings\">" + rest.map(pastRow).join("") + "</ul></section>" : "");
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "bildirimler",
  role: "veli",
  title: "Bildirimler",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const parent = App.auth.currentParent();
    const label = "<p class=\"tag tag-demo\" data-test=\"demo-etiket\">Demo: gerçek sitede e-posta ile gelir</p>";
    if (!parent) {
      main.innerHTML = ui.pageHead("Bildirimler") + label + ui.empty("Giriş yapmadınız", "Size gelecek e-postaları görmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const state = App.store.state();
    const now = App.store.now();
    const list = rules.notificationsFor(state, parent.id, now);

    function lessonParts(item) {
      const lesson = state.lessons.find((entry) => entry.id === item.lessonId);
      const teacher = lesson ? state.teachers.find((entry) => entry.id === lesson.teacherId) : null;
      const booking = state.bookings.find((entry) => entry.id === item.bookingId);
      const child = booking ? state.children.find((entry) => entry.id === booking.childId) : null;
      return { lesson, teacher, booking, child };
    }

    function lessonLine(parts) {
      return "<p><strong>" + ui.esc(parts.lesson.title) + "</strong>, " + ui.dateTime(parts.lesson.startsAt) + " (Türkiye saati)</p>" +
        "<p class=\"muted small\">Hoca: " + ui.esc(parts.teacher ? parts.teacher.name : "") + (parts.child ? " · Çocuk: " + ui.esc(parts.child.name) : "") + "</p>";
    }

    function meet(parts) {
      return parts.teacher && parts.teacher.meetUrl ? "<p class=\"muted small\">Ders linki</p>" + ui.copyLink(parts.teacher.meetUrl) : "";
    }

    function mail(item) {
      const parts = item.lessonId ? lessonParts(item) : null;
      let subject = "";
      let body = "";
      if (item.kind === "ders-onayi" && parts && parts.lesson) {
        subject = "Ders onayı: " + parts.lesson.title;
        body = "<p>Yeriniz ayrıldı. " + rules.creditsOf(parts.lesson) + " kredi düştü.</p>" + lessonLine(parts) +
          "<p>" + ui.esc(ui.dateTime(rules.freeCancelUntil(parts.lesson))) + " saatine kadar ücretsiz iptal.</p>" + meet(parts);
      } else if (item.kind === "hatirlatma" && parts && parts.lesson) {
        subject = "Hatırlatma: dersiniz 24 saat sonra";
        body = lessonLine(parts) + "<p>Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce Derslerim sayfasında açılır.</p>" + meet(parts);
      } else if (item.kind === "veli-iptali" && parts && parts.lesson) {
        const refunded = parts.booking && parts.booking.cancelled && parts.booking.cancelled.refunded;
        subject = "İptal onayı: " + parts.lesson.title;
        body = lessonLine(parts) + "<p>" + (refunded ? rules.creditsOf(parts.lesson) + " kredi hesabınıza geri geldi." : "Ücretsiz iptal süresi geçtiği için kredi geri gelmedi.") + "</p>";
      } else if (item.kind === "hoca-iptali" && parts && parts.lesson) {
        subject = "Hoca dersi iptal etti: " + parts.lesson.title;
        body = lessonLine(parts) + "<p>" + rules.creditsOf(parts.lesson) + " kredi hesabınıza geri geldi. Takvimden başka bir ders seçebilirsiniz.</p>";
      } else if (item.kind === "paket-bitiyor") {
        const view = rules.creditView(state, parent.id, now);
        subject = "Paketiniz " + ui.date(item.endsAt) + " tarihinde bitiyor";
        body = "<p>Bitiş tarihinde kalan kredi yanar." + (view.balance ? " Şu an " + view.balance + " krediniz var." : "") + "</p><p>Paket kendiliğinden yenilenmez.</p>" + App.shell.renewButton(parent.id, view, "ghost");
      } else if ((item.kind === "odeme-onaylandi" || item.kind === "odeme-iptal") && item.orderId) {
        const order = (state.orders || []).find((entry) => entry.id === item.orderId);
        if (!order) return "";
        const done = item.kind === "odeme-onaylandi";
        subject = done ? "Ödemeniz onaylandı: " + order.name : "Siparişiniz iptal edildi: " + order.name;
        body = "<p>Sipariş no " + ui.esc(order.id) + ", " + ui.money(order.amountKurus) + ".</p>" +
          (done
            ? "<p>" + (order.kind === "kurs" ? "Kurs kaydınız kesinleşti. Derslerim sayfasında görünür." : "Krediler hesabınıza yüklendi. Dersler sayfasından ders ayırabilirsiniz.") + "</p>"
            : "<p>" + (order.failReason === "sure" ? "Ödeme 24 saat içinde onaylanmadı." : "Kulüp ödemeyi göremedi.") + " Ödediyseniz kulübe WhatsApp'tan yazın.</p>");
      } else if (item.kind.indexOf("talep-") === 0 && item.requestId) {
        const request = (state.requests || []).find((entry) => entry.id === item.requestId);
        if (!request) return "";
        const teacher = state.teachers.find((entry) => entry.id === request.teacherId);
        const when = "<p><strong>" + ui.esc(App.requestUi.KIND[request.kind]) + "</strong>, " + ui.dateTime(request.startsAt) + " (Türkiye saati)</p><p class=\"muted small\">Hoca: " + ui.esc(teacher ? teacher.name : "") + "</p>";
        const texts = {
          "talep-gonderildi": ["Ders talebiniz hocaya gitti", "<p>" + request.credits + " kredi ayrıldı. Hoca " + rules.REQUEST_HOURS + " saat içinde cevap verir.</p>"],
          "talep-onaylandi": ["Ders talebiniz onaylandı", "<p>Ders açıldı, " + request.credits + " kredi düştü.</p>" + (parts && parts.teacher ? meet(parts) : "")],
          "talep-reddedildi": ["Ders talebiniz reddedildi", "<p>" + request.credits + " kredi hesabınıza geri geldi.</p>"],
          "talep-dustu": ["Ders talebinize 24 saatte cevap gelmedi", "<p>Talep düştü. " + request.credits + " kredi hesabınıza geri geldi.</p>"],
        };
        if (!texts[item.kind]) return "";
        subject = texts[item.kind][0];
        body = when + texts[item.kind][1];
      } else {
        return "";
      }
      return "<li class=\"mail\" data-kind=\"" + ui.esc(item.kind) + "\"><details" + (item === list[0] ? " open" : "") + "><summary>" +
        "<span class=\"mail-from\">Deneyim Satranç Online</span><span class=\"mail-subject\">" + ui.esc(subject) + "</span>" +
        "<span class=\"mail-date muted small\">" + ui.dateTime(item.at) + "</span></summary>" +
        "<div class=\"mail-body\"><p class=\"muted small\">Kime: " + ui.esc(parent.email) + "</p>" + body + "</div></details></li>";
    }

    const items = list.map(mail).join("");
    main.innerHTML = ui.pageHead("Bildirimler", "Size gidecek e-postaların kopyası.") + label +
      "<div class=\"help-row\">" + ui.infoLine("Ders onayı, iptal ve hoca iptali işlem anında; hatırlatma dersten 24 saat önce; paket uyarısı bitişten " + rules.RENEW_WARNING_DAYS + " gün önce gelir.") + "</div>" +
      (items ? "<ul class=\"mails\">" + items + "</ul>" : ui.empty("Henüz bildirim yok", "Ders ayırdığınızda onay e-postası burada görünür.", ui.button("Dersleri gör", { href: "#dersler" })));
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.startWizard = { step: 0, answers: {} };

globalThis.App.router.register({
  name: "yardim",
  role: "genel",
  title: "Yardım",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const c = App.data.club.contact;

    const wizard = App.startWizard;
    const QUESTIONS = [
      { key: "age", ask: "Çocuğunuz kaç yaşında?", options: rules.START_AGES.map((band) => [band, band + " yaş"]) },
      { key: "history", ask: "Daha önce satranç oynadı mı?", options: [["hic", "Hiç oynamadı"], ["biraz", "Biraz biliyor"], ["kulup", "Kulüpte oynuyor"]] },
      { key: "format", ask: "Grup mu, bire bir mi?", options: [["grup", "Grup dersi"], ["birebir", "Bire bir ders"], ["bilmiyorum", "Bilmiyorum"]] },
    ];

    function benefitLine(id) {
      const found = (App.whyOnline || []).find((item) => item.id === id);
      return found ? "<p class=\"wizard-benefit\" data-test=\"sihirbaz-fayda\"><strong>" + ui.esc(found.title) + ":</strong> " + ui.esc(found.text) + "</p>" : "";
    }

    function wizardHtml() {
      const dots = "<ol class=\"wizard-dots\" aria-hidden=\"true\">" + QUESTIONS.map((q, index) => "<li class=\"" + (index < wizard.step ? "is-done" : index === wizard.step ? "is-now" : "") + "\"></li>").join("") + "</ol>";
      if (wizard.step >= QUESTIONS.length) {
        const pick = rules.recommendStart(wizard.answers);
        if (pick.ok) {
          return "<section class=\"wizard\" id=\"sihirbaz\" data-test=\"sihirbaz\" data-step=\"sonuc\">" + "<p class=\"wizard-count\">Önerimiz</p>" + dots +
            "<div class=\"wizard-result\" data-test=\"sihirbaz-sonuc\" data-target=\"" + ui.esc(pick.target) + "\"><p class=\"wizard-pick\">" + ui.esc(pick.title) + "</p>" +
            "<p data-test=\"sihirbaz-neden\">" + ui.esc(pick.reason) + "</p>" + benefitLine(pick.benefit) +
            ui.button(pick.label, { href: "#" + pick.route, id: "wizard-go", "data-test": "sihirbaz-git" }) + "</div>" +
            "<p class=\"wizard-foot\"><button type=\"button\" class=\"link\" id=\"wizard-back\">Geri</button><button type=\"button\" class=\"link\" id=\"wizard-reset\">Baştan başla</button></p></section>";
        }
        wizard.step = 0;
      }
      const q = QUESTIONS[wizard.step];
      return "<section class=\"wizard\" id=\"sihirbaz\" data-test=\"sihirbaz\" data-step=\"" + (wizard.step + 1) + "\">" +
        "<p class=\"wizard-count\" data-test=\"sihirbaz-adim\">Soru " + (wizard.step + 1) + "/" + QUESTIONS.length + "</p>" + dots +
        "<h3 class=\"wizard-ask\">" + ui.esc(q.ask) + "</h3><div class=\"wizard-options\" role=\"group\" aria-label=\"" + ui.esc(q.ask) + "\">" +
        q.options.map((option) => "<button type=\"button\" class=\"wizard-option" + (wizard.answers[q.key] === option[0] ? " is-on" : "") + "\" data-answer=\"" + option[0] + "\" aria-pressed=\"" + (wizard.answers[q.key] === option[0]) + "\">" + ui.esc(option[1]) + "</button>").join("") +
        "</div>" + (wizard.step > 0 ? "<p class=\"wizard-foot\"><button type=\"button\" class=\"link\" id=\"wizard-back\">Geri</button></p>" : "") + "</section>";
    }

    const steps = [
      { icon: "icon-card", title: "Paket alın", text: "Kredi paketi " + rules.PERIOD_DAYS + " gün geçerli.", action: ["Paketlere bak", "#magaza-kredi"] },
      { icon: "icon-calendar", title: "Ders ayırın", text: "Grup dersi " + rules.GROUP_CREDITS + ", bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredi.", action: ["Derslere bak", "#dersler"] },
      { icon: "icon-video", title: "Derse katılın", text: "Ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce Derslerim'de Derse katıl düğmesi açılır.", action: ["Derslerim", "#derslerim"] },
    ].map((step, index) =>
      "<li class=\"how-step\"><span class=\"how-icon " + step.icon + "\" aria-hidden=\"true\"></span><p class=\"how-num\">" + (index + 1) + "</p>" +
      "<p class=\"how-title\">" + ui.esc(step.title) + "</p><p class=\"muted small\">" + ui.esc(step.text) + "</p>" +
      ui.button(step.action[0], { href: step.action[1], kind: "ghost", "data-test": "kart-eylem" }) + "</li>").join("");

    const topics = [
      {
        id: "kredi",
        q: "Kredi nedir?",
        action: ["Paketlere bak", "#magaza-kredi"],
        a: [
          "Kredi, ders ayırmak için kullandığınız birimdir.",
          "Grup dersi " + rules.GROUP_CREDITS + " kredi, bire bir ders " + rules.ONE_TO_ONE_CREDITS + " kredidir.",
          "Kredi paketle gelir ve " + rules.PERIOD_DAYS + " gün geçerlidir. Süre bitince kalan kredi yanar.",
          "Bitişten " + rules.RENEW_WARNING_DAYS + " gün önce hatırlatma e-postası gelir.",
        ],
      },
      {
        id: "iptal",
        q: "Nasıl iptal ederim?",
        action: ["Derslerim'e git", "#derslerim"],
        a: [
          "Derslerim sayfasında dersin yanındaki İptal'e basın.",
          "Derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken iptal ederseniz kredi geri gelir.",
          "Daha geç iptal ederseniz kredi yanar. Derse gelmezseniz de kredi geri gelmez.",
          "Hoca dersi iptal ederse herkesin kredisi geri gelir ve size e-posta gider.",
        ],
      },
      {
        id: "katil",
        q: "Derse nasıl katılırım?",
        action: ["Derslerim'e git", "#derslerim"],
        a: [
          "Ders Google Meet'te yapılır. Ders linki onay e-postasında, ders sayfasında ve Derslerim'de durur.",
          "Derse katıl düğmesi ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır. Sayfayı yenilemenize gerek yok.",
          "Linki kopyala düğmesiyle linki başka bir cihaza da gönderebilirsiniz.",
        ],
      },
      {
        id: "baglanamiyorum",
        q: "Bağlanamıyorum",
        action: ["WhatsApp'tan yazın", c.whatsappHref, true],
        a: [
          "1. Saati kontrol edin. Sitedeki bütün saatler Türkiye saatidir. Düğme ders saatinden " + rules.JOIN_EARLY_MINUTES + " dk önce açılır.",
          "2. Tarayıcıyı kontrol edin. Güncel Chrome, Edge, Safari ya da Firefox kullanın. Kameraya ve mikrofona izin verin.",
          "3. Meet'i kontrol edin. Telefonda ya da tablette Google Meet uygulaması linki açar. Linki kopyalayıp tarayıcıya yapıştırmayı deneyin.",
          "Hâlâ olmuyorsa aşağıdaki WhatsApp numarasından kulübe yazın.",
        ],
      },
      {
        id: "teknik",
        q: "Teknik olarak ne gerekir?",
        action: ["Ücretsiz tanışmada deneyin", "#tanisma"],
        a: [
          "İnternet bağlantısı olan bir bilgisayar, tablet ya da telefon.",
          "Kamera ve mikrofon. Kulaklık sesi daha net yapar.",
          "Güncel bir tarayıcı ya da Google Meet uygulaması.",
        ],
      },
    ].map((topic) =>
      "<details class=\"topic\" id=\"yardim-" + topic.id + "\"><summary>" + ui.esc(topic.q) + "</summary><ul class=\"plain\">" +
      topic.a.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul>" +
      "<p>" + ui.button(topic.action[0], Object.assign({ href: topic.action[1], kind: "ghost", "data-test": "kart-eylem" }, topic.action[2] ? { target: "_blank", rel: "noopener" } : {})) + "</p></details>").join("");

    main.innerHTML = ui.pageHead("Yardım", "3 soruda size uygun ilk adımı bulalım. Sorular ve iletişim aşağıda.") +
      "<section class=\"block wizard-block\"><h2>Nereden başlamalıyım?</h2><div id=\"wizard-host\">" + wizardHtml() + "</div></section>" +
      "<section class=\"block\"><h2>Nasıl çalışır?</h2><ol class=\"how\">" + steps + "</ol></section>" +
      "<section class=\"block\"><h2>Sık sorulanlar</h2><div class=\"faq topics\">" + topics + "</div></section>" +
      "<section class=\"block\" id=\"iletisim\"><h2>İletişim</h2>" +
      ui.card("<ul class=\"contact-list\">" +
        "<li><span class=\"muted small\">WhatsApp</span><a href=\"" + ui.esc(c.whatsappHref) + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.whatsapp) + "</a><span class=\"plain-text\">" + ui.esc(c.whatsapp) + "</span></li>" +
        "<li><span class=\"muted small\">Telefon</span><a href=\"" + ui.esc(c.phoneHref) + "\">" + ui.esc(c.phone) + "</a><span class=\"plain-text\">" + ui.esc(c.phone) + "</span></li>" +
        "<li><span class=\"muted small\">E-posta</span><a href=\"mailto:" + ui.esc(c.email) + "\">" + ui.esc(c.email) + "</a><span class=\"plain-text\">" + ui.esc(c.email) + "</span></li>" +
        "<li><span class=\"muted small\">Adres</span><span>" + ui.esc(c.address) + "</span></li></ul>" +
        "<p class=\"muted small\">Bağlantı açılmazsa numarayı ya da adresi kopyalayın.</p>" +
        "<p>" + ui.button("WhatsApp'tan yazın", { href: c.whatsappHref, target: "_blank", rel: "noopener", kind: "ghost", "data-test": "kart-eylem" }) + "</p>") +
      "</section>";
    main.setAttribute("data-state", "yardim:" + (wizard.step >= QUESTIONS.length ? "sonuc" : "s" + (wizard.step + 1)));

    function bindWizard() {
      const host = main.querySelector("#wizard-host");
      host.querySelectorAll("[data-answer]").forEach((button) => {
        button.addEventListener("click", () => {
          wizard.answers[QUESTIONS[wizard.step].key] = button.getAttribute("data-answer");
          wizard.step += 1;
          redraw(true);
        });
      });
      const back = host.querySelector("#wizard-back");
      if (back) back.addEventListener("click", () => {
        wizard.step = Math.max(0, wizard.step - 1);
        redraw(true);
      });
      const reset = host.querySelector("#wizard-reset");
      if (reset) reset.addEventListener("click", () => {
        wizard.step = 0;
        wizard.answers = {};
        redraw(true);
      });
      const go = host.querySelector("#wizard-go");
      if (go) go.addEventListener("click", () => {
        const pick = rules.recommendStart(wizard.answers);
        if (pick.target === "kurs") App.courseFilter = { level: "hepsi", areas: [], age: pick.ageFilter };
        if (pick.target === "tanisma") App.store.setSession({ introAge: wizard.answers.age });
      });
    }

    function redraw(focus) {
      const host = main.querySelector("#wizard-host");
      host.innerHTML = wizardHtml();
      main.setAttribute("data-state", "yardim:" + (wizard.step >= QUESTIONS.length ? "sonuc" : "s" + (wizard.step + 1)));
      bindWizard();
      if (focus) {
        const first = host.querySelector(".wizard-option.is-on, .wizard-option, #wizard-go");
        if (first) first.focus({ preventScroll: true });
      }
    }

    bindWizard();
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "piyon",
  role: "genel",
  title: "Piyon: çocuklar için satranç bulmaca oyunu",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const piyon = App.data.piyon;
    if (App.shell.mvp) {
      const link = App.rules.storeLink(piyon.appStoreHref);
      const joined = App.store.session().piyonEarly;
      const typed = (App.store.session().applyForm || {}).email || (App.store.session().application || {}).email || "";
      const icons = [
        "<path d=\"M12 3l2.2 5.3L20 10l-5.8 1.7L12 17l-2.2-5.3L4 10l5.8-1.7z\"/><path d=\"M19 16v4M17 18h4\"/>",
        "<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\"/>",
        "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 14c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4M9 9.5v.5M15 9.5v.5\"/>",
      ];
      const store = link
        ? ui.button("App Store'dan indir", { href: link, target: "_blank", rel: "noopener", "data-test": "app-store" })
        : "<p class=\"app-soon\" data-test=\"app-yakinda\">Yakında App Store'da</p>";
      const early = joined
        ? "<p class=\"app-joined\" data-test=\"erken-tamam\" role=\"status\">Sıradasınız. App Store'a çıkınca " + ui.esc(joined) + " adresine yazarız.</p>"
        : "<form class=\"app-early\" id=\"early-form\" novalidate><label class=\"sr-only\" for=\"early-email\">E-posta adresiniz</label>" +
          "<input id=\"early-email\" name=\"email\" type=\"email\" autocomplete=\"email\" inputmode=\"email\" maxlength=\"" + App.rules.APPLY_MAX_EMAIL + "\" placeholder=\"ornek@eposta.com\" value=\"" + ui.esc(typed) + "\" aria-describedby=\"early-note\">" +
          ui.button("Sıraya gir", { type: "submit", "data-test": "erken-gonder" }) +
          "<p class=\"apply-note\" id=\"early-note\" role=\"alert\" data-early-note></p></form>";
      main.setAttribute("data-state", "piyon");
      main.innerHTML = "<section class=\"app-hero\" data-test=\"piyon-sayfa\"><div class=\"app-stage\"><img src=\"" + ui.esc(piyon.hero) + "\" alt=\"\" width=\"337\" height=\"400\"></div>" +
        "<ul class=\"app-tags\" data-test=\"piyon-etiket\">" + piyon.tags.map((tag) => "<li>" + ui.esc(tag) + "</li>").join("") + "</ul>" +
        "<h1>Piyon</h1><p class=\"lead\">" + ui.esc(piyon.about) + "</p>" +
        "<ul class=\"app-points\">" + piyon.highlights.map((line, index) =>
          "<li><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + icons[index % icons.length] + "</svg><span>" + ui.esc(line) + "</span></li>").join("") + "</ul>" +
        store + early + "</section>" +
        App.shell.contactBar("Dersleri gör", "#dersler", true);
      const form = main.querySelector("#early-form");
      if (!form) return;
      const note = main.querySelector("[data-early-note]");
      const button = main.querySelector("[data-test=erken-gonder]");
      form.addEventListener("input", () => {
        note.textContent = "";
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = App.rules.earlyAccess(ui.formValues(form));
        if (!result.ok) {
          note.textContent = "E-postanızı ornek@eposta.com biçiminde yazın.";
          return;
        }
        button.disabled = true;
        App.records.sendEarlyAccess(result.request).then((sent) => {
          if (!sent.ok) {
            button.disabled = false;
            note.textContent = "Kaydedemedik. Bir daha deneyin.";
            return;
          }
          App.store.setSession({ piyonEarly: result.request.email });
          App.router.render();
        });
      });
      return;
    }
    const who = (id) => piyon.characters.find((item) => item.id === id);
    const stops = [
      { place: "Truva", id: "kale", text: "Kale'yle düz çizgide gitmeyi öğrenir: ileri, geri ve yana." },
      { place: "Nemrut Dağı", id: "fil", text: "Fil'le çapraz gitmeyi öğrenir." },
      { place: "İstanbul", id: "vezir", text: "Vezir'le ikisini birleştirir: düz ve çapraz, her yöne." },
    ];
    const journey = stops.map((stop) =>
      "<li class=\"journey-stop reveal\" data-test=\"yolculuk-durak\"><img src=\"" + ui.esc(who(stop.id).image) + "\" alt=\"" + ui.esc(who(stop.id).name) + "\" loading=\"lazy\" width=\"150\" height=\"176\">" +
      "<div><h3>" + ui.esc(stop.place) + "</h3><p>" + ui.esc(stop.text) + "</p></div></li>").join("");

    function quota() {
      const limit = App.data.piyonQuota;
      if (typeof limit !== "number") return "<p class=\"piyon-join-lead\" data-test=\"erken-erisim\">Erken erişim listesindeki aileler sırayla TestFlight daveti alır.</p>";
      const joined = (App.store.state().piyonList || []).filter((item) => item.active).length;
      return "<p class=\"piyon-join-lead\" data-test=\"erken-erisim\">İlk test grubu " + limit + " aileyle sınırlı. " + joined + " aile katıldı.</p>" +
        "<div class=\"quota-bar\" role=\"img\" aria-label=\"" + joined + " / " + limit + "\"><span style=\"width:" + Math.min(100, Math.round((100 * joined) / limit)) + "%\"></span></div>";
    }

    main.innerHTML =
      "<section class=\"piyon-hero\" data-test=\"piyon-kahraman\"><div class=\"piyon-hero-text\">" +
      "<h1>Piyon tahtanın sonuna ulaşırsa vezir olur.</h1>" +
      "<p class=\"piyon-lead\">Çocuğunuz bu yolculuğu oyunda yaşar, her dünyada yeni bir taş öğrenir.</p>" +
      ui.button("Erken erişime katıl", { "data-test": "piyon-hero-cta", "data-scroll": "piyon-katil" }) +
      "<p class=\"piyon-proof\" data-test=\"piyon-testflight\">TestFlight'ta deneniyor, App Store'a başvuru planlandı. " + ui.esc(piyon.platforms) + ".</p></div>" +
      "<div class=\"piyon-hero-art\">" + ui.video({ name: "piyon", ratio: "wide", label: "Piyon videosu: taç takmış Piyon karakteri, konfeti altında satranç tahtasında", caption: "Piyon tahtanın sonuna ulaştı, vezir oldu." }) + "</div></section>" +
      "<section class=\"journey-block\" data-test=\"yolculuk\"><h2>Piyon'un yolculuğu</h2><ol class=\"journey\">" + journey + "</ol></section>" +
      "<section class=\"piyon-parent reveal\" data-test=\"veliye\"><h2>Derste hocayla, evde Piyon'la</h2>" +
      "<div class=\"piyon-parent-row\"><p>Hoca derste hamlenin neden doğru olduğunu anlatır. Çocuk aynı hamleyi evde Piyon'da oynayarak pekiştirir.</p>" +
      "<figure class=\"phone-shot\"><img src=\"img/piyon/t07-balloons-start.jpg\" alt=\"Oyundan ekran: Kale ile balon görevi\" loading=\"lazy\" width=\"160\" height=\"348\"><figcaption>Oyundan gerçek ekran</figcaption></figure></div></section>" +
      "<section class=\"piyon-join-band\" id=\"piyon-katil\" data-test=\"katilim\"><div class=\"piyon-join-inner\">" +
      "<h2 id=\"erken-erisim\">İlk oynayanlardan biri olun</h2>" + quota() + App.shell.piyonForm("piyon") +
      "<p class=\"piyon-join-follow\">Instagram'dan takip edin: <a href=\"" + ui.esc(piyon.instagramHref) + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(piyon.instagram) + "</a></p></div></section>";

    App.shell.bindPiyonForm(main, "piyon");
    const cta = main.querySelector("[data-scroll]");
    function jump() {
      const target = main.querySelector("#" + cta.getAttribute("data-scroll"));
      target.setAttribute("data-hedef", "");
      target.scrollIntoView({ behavior: App.router.calmMotion() ? "auto" : "smooth", block: "start" });
      const input = target.querySelector("input[name=email]:not([readonly])") || target.querySelector("button[type=submit]");
      if (input) input.focus({ preventScroll: true });
    }
    cta.addEventListener("click", jump);
    if (App.piyonJump) {
      App.piyonJump = false;
      requestAnimationFrame(jump);
    }
  },
});

globalThis.App.router.register({
  name: "piyon-sira",
  role: "genel",
  menu: "piyon",
  title: "Piyon erken erişim: sıranız",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const email = parent ? parent.email : App.store.session().piyonEmail;
    const list = (state.piyonList || []).filter((item) => item.active);
    const index = email ? list.findIndex((item) => item.email === email) : -1;
    if (index === -1) {
      main.setAttribute("data-state", "piyon-sira:yok");
      main.innerHTML = ui.pageHead("Piyon erken erişim", null) +
        ui.empty("Henüz listede değilsiniz", "Erken erişim listesine katılınca sıranız burada görünür.", ui.button("Listeye katıl", { href: "#piyon" }));
      return;
    }
    main.setAttribute("data-state", "piyon-sira:listede");
    main.innerHTML = ui.pageHead("Listedesiniz", "Piyon erken erişim listesine katıldınız.") +
      "<div data-test=\"piyon-katildi\"><section class=\"queue\" data-test=\"sira\"><p class=\"muted\">Listedeki sıranız</p><p class=\"queue-big\" data-test=\"sira-no\">" + (index + 1) + "</p>" +
      "<p>Sıra, listeye katılış sırasıdır. Davet e-postası TestFlight hazır olunca " + ui.esc(email) + " adresine gelir.</p>" +
      "<p class=\"muted small\">Bu demoda kimseye e-posta gönderilmez. Listeden Hesabım'dan çıkabilirsiniz.</p></section></div>" +
      "<p class=\"actions\">" + ui.button("Piyon sayfasına dön", { href: "#piyon", kind: "ghost" }) + "<a href=\"#magaza\">Kulübün canlı derslerine bakın</a></p>";
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hocalar",
  role: "genel",
  title: "Hocalar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const cards = state.teachers.map((teacher) => {
      const upcoming = state.lessons.filter((lesson) => lesson.teacherId === teacher.id && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now).length;
      const photo = teacher.photo
        ? "<img src=\"" + ui.esc(teacher.photo) + "\" alt=\"" + ui.esc(teacher.name) + "\" loading=\"lazy\" width=\"240\" height=\"240\">"
        : "<span class=\"avatar avatar-big\" aria-hidden=\"true\">" + ui.esc(teacher.name.slice(0, 1)) + "</span>";
      return "<li class=\"coach-card\" data-test=\"hoca-karti\">" + photo + "<div><p class=\"coach-name\">" + ui.esc(teacher.name) + "</p>" +
        "<p class=\"muted small\">" + ui.esc(teacher.title) + (teacher.years ? ", " + teacher.years + " yıl" : "") + "</p>" +
        "<p class=\"small\">" + (upcoming ? upcoming + " yaklaşan online ders" : "Yaklaşan online dersi yok") + "</p></div></li>";
    }).join("");
    main.innerHTML = ui.pageHead("Hocalar", "Kulübün antrenörleri.") +
      "<ul class=\"coach-grid\">" + cards + "</ul>" +
      "<div class=\"actions\">" + ui.button("Ücretsiz tanışma iste", { href: "#tanisma" }) + ui.button("Dersleri gör", { href: "#dersler", kind: "ghost" }) + "</div>";
  },
});

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const view = { stage: "form", lead: null };

  const messages = {
    ad: "Adınızı ve soyadınızı yazın.",
    telefon: "05xx ile başlayan cep telefonu yazın.",
    yas: "Çocuğun yaşını seçin.",
    onay: "Göndermek için onay kutusunu işaretleyin.",
    sehir: "Şehir adı en az 2 harf olmalı.",
    ukdPuan: "UKD puanını yalnız rakamla yazın.",
  };

  const suggestionLines = {
    "birebir-oneri": "UKD puanı olan çocuklar için hoca bire bir ders önerebilir. Grubu beklemek isterseniz gruba da katılabilirsiniz. Tanışmada birlikte karar veririz.",
    degerlendirme: "UKD puanını bilmiyorsanız sorun değil. Hoca tanışmada çocuğun seviyesine bakar.",
  };

  App.router.register({
    name: "tanisma",
    role: "genel",
    title: "Ücretsiz tanışma iste",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      if (view.stage === "onay") {
        view.stage = "form";
        const lead = view.lead;
        const teacher = lead && lead.teacherId ? state.teachers.find((item) => item.id === lead.teacherId) : null;
        const when = lead && lead.introAt
          ? (teacher ? ui.esc(teacher.name) + " " : "Kulüp ") + ui.esc(ui.dateTime(lead.introAt)) + " (Türkiye saati) WhatsApp'tan arayacak."
          : "1 iş günü içinde WhatsApp'tan döneriz.";
        main.innerHTML = "<div class=\"status-screen tanisma-done\" data-test=\"tanisma-onay\"><span class=\"success-mark\" aria-hidden=\"true\"></span>" +
          "<h1 class=\"status-title\">Başvurunuz alındı</h1>" +
          "<p data-test=\"donus-suresi\">" + when + " <span class=\"tag tag-warn\">Taslak: süre kulüple netleşecek</span></p>" +
          (lead && suggestionLines[lead.suggestion] ? "<p data-test=\"tanisma-oneri\">" + ui.esc(suggestionLines[lead.suggestion]) + "</p>" : "") +
          "<p class=\"muted small\">Demo: başvuru yalnız bu tarayıcıda saklanır, kimseye gönderilmez.</p>" +
          "<div class=\"actions actions-center\">" + ui.button("Kurslara bak", { href: "#kurslar" }) + ui.button("Ana sayfa", { href: "#tanitim", kind: "ghost" }) + "</div></div>";
        main.setAttribute("data-state", "tanisma:onay");
        return;
      }
      const chosenAge = App.store.session().introAge || null;
      const slot = rules.introSlot(state, App.store.now());
      const slots = slot ? rules.requestSlots(state, slot.teacherId, App.store.now(), 14).slice(0, 4) : [];
      const teacher = slot ? state.teachers.find((item) => item.id === slot.teacherId) : null;
      main.setAttribute("data-state", "tanisma:form");
      const ages = "<fieldset class=\"slot-day\"><legend>Çocuğunuzun yaşı</legend><div class=\"slots\">" +
        rules.AGE_BANDS.map((band) => "<label class=\"slot\"><input type=\"radio\" name=\"ageBand\" value=\"" + band + "\"" + (band === chosenAge ? " checked" : "") + "><span>" + band + "</span></label>").join("") + "</div></fieldset>";
      const choice = (name, legend, options) => "<fieldset class=\"slot-day\" data-test=\"soru-" + name + "\"><legend>" + ui.esc(legend) + "</legend><div class=\"slots\">" +
        options.map(([value, label]) => "<label class=\"slot\"><input type=\"radio\" name=\"" + name + "\" value=\"" + value + "\"><span>" + ui.esc(label) + "</span></label>").join("") + "</div></fieldset>";
      const intake = ui.field("Şehir (isteğe bağlı)", "<input name=\"city\" autocomplete=\"address-level2\">") +
        choice("tournament", "Çocuğunuz daha önce satranç turnuvasına katıldı mı? (isteğe bağlı)", [["evet", "Evet"], ["hayir", "Hayır"]]) +
        choice("ukd", "Çocuğunuzun UKD puanı var mı? (isteğe bağlı)", [["yok", "Yok"], ["var", "Var"], ["bilmiyorum", "Bilmiyorum"]]) +
        "<div data-test=\"ukd-puan\" hidden>" + ui.field("UKD puanı (isteğe bağlı)", "<input name=\"ukdRating\" inputmode=\"numeric\" maxlength=\"4\">") + "</div>";
      const times = slot
        ? "<fieldset class=\"slot-day\" data-test=\"tanisma-saat\"><legend>Tanışma saati (" + ui.esc(teacher ? teacher.name : "") + ")</legend><div class=\"slots\">" +
          slots.map((iso, index) => "<label class=\"slot slot-wide\"><input type=\"radio\" name=\"introAt\" value=\"" + ui.esc(iso) + "\"" + (index === 0 ? " checked" : "") + "><span>" + ui.esc(ui.dateTime(iso)) + "</span></label>").join("") +
          "</div><p class=\"muted small\">En yakın boş saat seçili. Görüşme 15-20 dk, telefonla ya da WhatsApp'tan.</p></fieldset>"
        : ui.infoLine("Şu an boş saat yok. Kulüp size döner.");
      main.innerHTML = ui.pageHead("Ücretsiz tanışma iste", "Hoca çocuğunuzla kısaca tanışır, seviyesine bakar, uygun kursu ya da paketi önerir.") +
        "<div class=\"split split-video\">" + ui.video({ name: "sahmat", ratio: "wide", className: "split-clip", label: "Tanışma videosu: satranç tahtasının başında annesine sarılan çocuk", caption: "İlk görüşme ücretsiz, 15-20 dakika." }) + "<div class=\"split-form\">" + ui.card(
          "<form id=\"lead-form\" novalidate>" + ages + times +
          ui.field("Adınız soyadınız", "<input name=\"name\" autocomplete=\"name\" required>") +
          ui.field("Cep telefonu (WhatsApp)", "<input name=\"phone\" type=\"tel\" autocomplete=\"tel\" inputmode=\"tel\" placeholder=\"05xx xxx xx xx\" required>") +
          intake +
          "<p class=\"small muted\" data-test=\"seviye-notu\">Seviyeyi hoca belirler. Seviye sormuyoruz.</p>" +
          App.shell.consentBox("consent", "Başvurum için kulübün benimle telefon ve WhatsApp'tan iletişime geçmesini kabul ediyorum.") +
          "<p>" + ui.draftTag() + "</p>" +
          "<ul class=\"form-error\" id=\"lead-errors\" role=\"alert\"></ul>" +
          "<div class=\"submit-row\">" + ui.button("Tanışma iste", { type: "submit", id: "lead-submit" }) + "</div></form>",
        ) + "</div><div class=\"split-side\">" + ui.card(
          "<h2>Nasıl ilerler?</h2><ol class=\"steps-list\"><li>Formu gönderirsiniz.</li><li>Hoca seçili saatte sizi arar ya da WhatsApp'tan yazar.</li><li>Hoca çocuğun seviyesine bakar, uygun kursu ya da paketi önerir.</li><li data-test=\"odeme-yok\"><strong>Ödeme yok, kart bilgisi istemiyoruz.</strong></li></ol>" +
          "<p class=\"small muted\">Çocuğunuzun adını istemiyoruz.</p>",
        ) + "</div></div>";
      const rating = main.querySelector("[data-test=ukd-puan]");
      main.querySelectorAll("#lead-form [name=ukd]").forEach((input) => {
        input.addEventListener("change", () => {
          rating.hidden = input.value !== "var";
        });
      });
      main.querySelector("#lead-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const values = ui.formValues(event.target);
        const result = rules.submitLead(App.store.state(), {
          name: values.name,
          phone: values.phone,
          ageBand: values.ageBand || "",
          introAt: values.introAt || null,
          teacherId: values.introAt && slot ? slot.teacherId : null,
          consent: values.consent === "on",
          city: values.city || "",
          tournament: values.tournament || "",
          ukd: values.ukd || "",
          ukdRating: values.ukd === "var" ? values.ukdRating || "" : "",
          levelProfile: App.levelUi.profile(),
        }, App.store.now());
        if (!result.ok) {
          main.setAttribute("data-state", "tanisma:red");
          main.querySelector("#lead-errors").innerHTML = result.errors.map((key) => "<li>" + ui.esc(messages[key] || "Bilgileri kontrol edin.") + "</li>").join("");
          return;
        }
        App.store.save(result.state);
        App.store.setSession({ introAge: null });
        view.stage = "onay";
        view.lead = result.lead;
        App.router.render();
      });
    },
  });
})();

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  function section(part) {
    const ui = App.ui;
    return "<h2>" + ui.esc(part.title) + "</h2><ul class=\"rules-list\">" + part.items.map((item) => "<li>" + ui.esc(item) + "</li>").join("") + "</ul>";
  }

  App.legalUi = { sections: (text) => text.sections.map(section).join("") + "<p data-test=\"surum\">Son güncelleme: " + App.ui.esc(text.version) + "</p>" };

  function page(id, note) {
    return (main) => {
      const ui = App.ui;
      const text = App.legal.text(id);
      main.innerHTML = ui.pageHead(text.title, text.lead) +
        (text.reviewed ? "" : "<p>" + ui.draftTag() + "</p>") +
        ui.card((note ? "<p>" + ui.esc(note) + "</p>" : "") + App.legalUi.sections(text), "legal-text");
    };
  }

  const TEMPLATE_NOTE = "Köşeli parantez içindeki yerler, ödeme sayfanızda sizin dersinizle dolar.";

  App.router.register({ name: "aydinlatma", role: "genel", title: "Aydınlatma metni", render: page("aydinlatma") });
  App.router.register({ name: "on-bilgi", role: "genel", title: "Ön bilgilendirme", render: page("on-bilgi", TEMPLATE_NOTE) });
  App.router.register({ name: "sozlesme", role: "genel", title: "Sözleşme", render: page("sozlesme", TEMPLATE_NOTE) });
  App.router.register({ name: "iade", role: "genel", title: "İade", render: page("iade") });
})();

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const ROUTE = "odeme/:id";
  const TEXT_LABELS = { "on-bilgi": "Ön bilgilendirme", sozlesme: "Sözleşme", iade: "İade" };
  const BOX_LABELS = {
    sozlesme: "Ön bilgileri ve sözleşmeyi okudum, kabul ediyorum.",
    erken: "Dersin 14 gün dolmadan başlamasını istiyorum. Ders başlayınca cayma hakkımın biteceğini biliyorum.",
  };
  const visits = {};

  const money = (lira) => App.prices.money(lira);
  const address = (id, step) => "odeme/" + id + (step ? "/" + step : "");

  function visitOf(id) {
    if (!visits[id]) visits[id] = { page: null, failed: false, loading: false, lessons: null, checked: [], notice: "", again: false, going: false };
    return visits[id];
  }

  function isHere(id) {
    return App.router.current().indexOf(address(id)) === 0;
  }

  function take(id, page) {
    const visit = visitOf(id);
    visit.page = page;
    visit.checked = [];
    const packs = page.packs || [];
    if (!packs.some((pack) => pack.lessons === visit.lessons)) {
      const chosen = packs.find((pack) => pack.lessons === page.chosen) || (packs.length === 1 ? packs[0] : null);
      visit.lessons = chosen ? chosen.lessons : null;
    }
  }

  async function load(id) {
    const visit = visitOf(id);
    if (visit.loading) return;
    visit.loading = true;
    visit.failed = false;
    const answer = await App.records.openPayment(id);
    visit.loading = false;
    if (answer && answer.ok === true && answer.page) take(id, answer.page);
    else visit.failed = true;
    if (isHere(id)) App.router.render();
  }

  function whatsapp(kind) {
    return App.ui.button("WhatsApp'tan yazın", { href: App.data.club.contact.whatsappHref, kind, target: "_blank", rel: "noopener" });
  }

  function message(main, state, title, lines, actions) {
    const ui = App.ui;
    main.setAttribute("data-state", "odeme:" + state);
    main.innerHTML = "<div class=\"mvp-done\" data-test=\"odeme-durumu\"><h1>" + ui.esc(title) + "</h1>" +
      lines.filter(Boolean).map((line) => "<p class=\"lead\">" + ui.esc(line) + "</p>").join("") + "<div class=\"actions actions-center\">" + (actions || whatsapp()) + "</div></div>";
  }

  function lessonLine(page) {
    return page.firstLesson ? "İlk ders: " + page.firstLesson + " " + page.time + "." : "";
  }

  const MESSAGES = {
    unknown: () => ["Bu bağlantı geçerli değil", ["WhatsApp'taki bağlantıyı yeniden açın ya da bize yazın."]],
    preparing: (page) => page.approved
      ? ["Ödemenizi kontrol ediyoruz", ["Ödediyseniz yeniden ödemeyin. Sorunuz varsa bize yazın."]]
      : ["Ödeme bağlantınız hazırlanıyor", ["Hazır olunca WhatsApp'tan yazacağız."]],
    expired: (page) => page.approved
      ? ["Ödeme süresi doldu", ["Ödediyseniz bize yazın, hemen bakalım.", "Ödemediyseniz yeni süre isteyebilirsiniz."]]
      : ["Ödeme süresi doldu", ["Yeriniz için bize yazın."]],
    paid: (page) => ["Ödemeniz alındı", [lessonLine(page)]],
    closed: () => ["Bu başvuru kapandı", ["Yeniden başlamak için bize yazın."]],
  };

  function approvedMessage(main, id, visit) {
    message(main, "approved", "Onayınız kaydedildi", ["Ödediyseniz yeniden ödemeyin. Ödemenizi en geç ertesi gün işleriz."],
      App.ui.button("Henüz ödemedim, devam et", { type: "button", "data-test": "devam-et" }) + whatsapp("ghost"));
    main.querySelector("[data-test=devam-et]").addEventListener("click", () => {
      visit.again = true;
      App.router.render();
    });
  }

  function stepBar(id, current) {
    const back = current === 1 ? "<li class=\"is-done\"><a href=\"#" + address(id) + "\"><i>1</i>Paket</a></li>" : "<li aria-current=\"step\"><span><i>1</i>Paket</span></li>";
    return "<ol class=\"flow-steps\" aria-label=\"Ödeme adımları\">" + back + "<li" + (current === 1 ? " aria-current=\"step\"" : "") + "><span><i>2</i>Kontrol</span></li><li><span><i>3</i>Ödeme</span></li></ol>";
  }

  function heading(page) {
    return page.format === "birebir" ? "Ders gününüz belli oldu" : "Ders saatiniz hazır";
  }

  function packScreen(main, id, visit) {
    const ui = App.ui;
    const page = visit.page;
    main.setAttribute("data-state", "odeme:paket");
    main.innerHTML = stepBar(id, 0) + "<form class=\"lesson-pick pay-form\" id=\"pay-form\" novalidate><div class=\"lesson-main\"><h1>" + heading(page) + "</h1>" +
      "<ul class=\"pay-lines\" data-test=\"odeme-ders\"><li><strong>" + ui.esc(page.child) + "</strong> · " + ui.esc(page.product) + (page.format === "birebir" ? " · Bire bir" : "") + "</li><li>" + ui.esc(page.when) + ", " + ui.esc(page.minutes) + " dakika</li><li>İlk ders: " + ui.esc(page.firstLesson) + "</li></ul>" +
      "<fieldset class=\"pay-packs\"><legend class=\"sr-only\">Paket seçin</legend>" + page.packs.map((pack) =>
        "<label class=\"pick\"><input type=\"radio\" name=\"lessons\" value=\"" + pack.lessons + "\"" + (visit.lessons === pack.lessons ? " checked" : "") + "><span><strong>" + pack.lessons + " ders · " + money(pack.total) + "</strong><small>Ders başı " + money(pack.each) + ". Son ders " + ui.esc(pack.lastLesson) + ".</small></span></label>").join("") + "</fieldset>" +
      "<p class=\"lesson-facts\">Haftada 1 canlı ders. Kendiliğinden yenilenmez." + (page.format === "grup" ? " Grupta tek çocuk olsa da fiyat değişmez." : "") + "</p></div>" +
      "<aside class=\"lesson-summary pay-summary\" aria-label=\"Özet\" data-fixed-bottom><h2>Özet</h2><p class=\"pay-total\"><small>Son ödeme</small><strong data-test=\"son-odeme\">" + ui.esc(page.dueAt) + "</strong></p>" +
      ui.button("Kontrole geç", { type: "submit" }) + "<p class=\"form-error\" role=\"alert\"></p></aside></form>";
    const form = main.querySelector("#pay-form");
    form.addEventListener("change", (event) => {
      visit.lessons = Number(event.target.value);
      visit.checked = [];
      form.querySelector("[role=alert]").textContent = "";
    });
    form.querySelector("[role=alert]").textContent = visit.notice;
    visit.notice = "";
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (visit.lessons) App.router.go(address(id, "kontrol"));
      else form.querySelector("[role=alert]").textContent = "Önce paketi seçin.";
    });
  }

  function factsOf(page, pack) {
    return { child: page.child, product: page.product, format: page.format, lessons: pack.lessons, when: page.when, minutes: page.minutes, firstLesson: page.firstLesson, lastLesson: pack.lastLesson, dueAt: page.dueAt };
  }

  function box(name, visit) {
    return "<div class=\"apply-field\" data-box=\"" + name + "\"><label class=\"apply-check\"><input type=\"checkbox\" name=\"" + name + "\" aria-describedby=\"pay-" + name + "\"" + (visit.checked.indexOf(name) === -1 ? "" : " checked") + "><span>" + BOX_LABELS[name] + "</span></label><p class=\"apply-note\" id=\"pay-" + name + "\" aria-live=\"polite\"></p></div>";
  }

  function markBox(form, name, wrong) {
    const holder = form.querySelector("[data-box=" + name + "]");
    holder.classList.toggle("has-error", wrong);
    holder.querySelector(".apply-note").textContent = wrong ? "Devam etmek için bu kutuyu işaretleyin." : "";
    if (wrong) holder.querySelector("input").setAttribute("aria-invalid", "true");
    else holder.querySelector("input").removeAttribute("aria-invalid");
  }

  function leaveLine(page, pack) {
    const end = App.prices.refundEnd(page.format, pack.lessons);
    return "Daha sonra: ders başı " + money(App.prices.single(page.format)) + " düşülür, kalan döner." + (end ? " " + end + ". dersten sonra iade yok." : "");
  }

  function checkScreen(main, id, visit, pack) {
    const ui = App.ui;
    const page = visit.page;
    const label = "Onayla ve " + money(pack.total) + " öde";
    main.setAttribute("data-state", "odeme:kontrol");
    main.innerHTML = stepBar(id, 1) + "<form class=\"lesson-pick pay-form\" id=\"pay-form\" novalidate><div class=\"lesson-main\"><h1>Ödeme öncesi kontrol</h1>" +
      "<ul class=\"pay-lines\" data-test=\"odeme-ozet\"><li><strong>" + ui.esc(page.child) + "</strong> · " + ui.esc(page.product) + " · " + pack.lessons + " ders</li><li>" + ui.esc(page.firstLesson) + " - " + ui.esc(pack.lastLesson) + "</li><li>Satıcı: " + ui.esc(App.legal.settings.seller.name) + "</li><li>Dersi veren: " + ui.esc(App.data.club.name) + "</li></ul>" +
      "<ul class=\"pay-refund\" aria-label=\"İade özeti\"><li>İlk dersten önce ya da ilk dersten sonraki 24 saatte vazgeçerseniz: tam iade.</li><li>" + leaveLine(page, pack) + "</li><li>Cayma hakkınız 14 gündür. Aşağıdaki onayla, ders başlayınca biter. 24 saatlik iade yine geçerlidir.</li></ul>" +
      App.payment.BOXES.map((name) => box(name, visit)).join("") +
      "<p class=\"pay-texts\">" + App.legal.PAYMENT_TEXTS.map((text) => "<a href=\"#" + address(id, text) + "\">" + TEXT_LABELS[text] + "</a>").join("") + "</p></div>" +
      "<aside class=\"lesson-summary pay-summary\" aria-label=\"Özet\" data-fixed-bottom><h2>Özet</h2><p class=\"pay-total\"><strong data-test=\"toplam\">" + money(pack.total) + "</strong><small>vergiler dahil</small></p>" +
      ui.button(label, { type: "submit", "data-test": "ode" }) + "<p class=\"form-error\" role=\"alert\"></p><p class=\"lesson-pay\">Kart bilgisi iyzico'nun güvenli sayfasında girilir.</p></aside></form>";
    const form = main.querySelector("#pay-form");
    const button = form.querySelector("[data-test=ode]");
    const alert = form.querySelector("[role=alert]");
    form.addEventListener("change", (event) => {
      visit.checked = Array.from(form.querySelectorAll("input:checked"), (item) => item.name);
      markBox(form, event.target.name, false);
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (visit.going) return;
      const left = App.payment.unchecked(visit.checked);
      App.payment.BOXES.forEach((name) => markBox(form, name, left.indexOf(name) !== -1));
      alert.textContent = "";
      if (left.length) {
        form.querySelector("[aria-invalid=true]").focus();
        return;
      }
      visit.going = true;
      button.disabled = true;
      button.textContent = "Açılıyor";
      const answer = await App.records.approvePayment({ id, lessons: pack.lessons, boxes: visit.checked, version: App.legal.versions(), terms: App.payment.terms(factsOf(page, pack), pack.total) });
      visit.going = false;
      if (answer && answer.ok === true && App.payment.isLink(answer.link)) {
        visit.page = null;
        visit.again = false;
        if (isHere(id)) globalThis.location.assign(answer.link);
        return;
      }
      if (answer && answer.page) {
        take(id, answer.page);
        visit.notice = "Ders bilgileri değişti. Paketinize yeniden bakın.";
        if (isHere(id)) App.router.go(address(id));
        return;
      }
      if (!main.contains(button)) return;
      button.disabled = false;
      button.textContent = label;
      if (!answer) alert.textContent = "Yanıt gelmedi, ödeme açılmadı. Yeniden deneyin.";
      else alert.textContent = answer.reason === "surum" ? "Metinler yenilendi. Sayfayı yenileyip yeniden okuyun." : "Onayınız kaydedilemedi, ödeme açılmadı. Yeniden deneyin.";
    });
  }

  function textScreen(main, id, visit, pack, name) {
    const ui = App.ui;
    const text = App.legal.text(name, factsOf(visit.page, pack));
    main.setAttribute("data-state", "odeme:metin");
    main.innerHTML = ui.pageHead(text.title, text.lead) + ui.card(App.legalUi.sections(text), "legal-text") +
      "<div class=\"actions\">" + ui.button("Kontrole dön", { href: "#" + address(id, "kontrol") }) + "</div>";
  }

  function show(main, param) {
    const [id, step] = param.split("/");
    const visit = visitOf(id);
    if (!App.payment.ID.test(id)) {
      message(main, "unknown", ...MESSAGES.unknown());
      return;
    }
    if (!visit.page) {
      if (visit.failed) {
        message(main, "ulasilamadi", "Sayfa şu an açılamadı", ["İnternetinizi kontrol edip yeniden deneyin."], App.ui.button("Yeniden dene", { type: "button", "data-test": "yeniden" }) + whatsapp("ghost"));
        main.querySelector("[data-test=yeniden]").addEventListener("click", () => {
          visit.failed = false;
          App.router.render();
        });
        return;
      }
      main.setAttribute("data-state", "odeme:bekliyor");
      main.innerHTML = "<div class=\"mvp-done\"><h1>Ödeme sayfanız açılıyor</h1><p class=\"lead\" role=\"status\">Birkaç saniye sürebilir.</p></div>";
      load(id);
      return;
    }
    const page = visit.page;
    if (Object.hasOwn(MESSAGES, page.state)) {
      message(main, page.state, ...MESSAGES[page.state](page));
      return;
    }
    if (page.state === "approved" && !visit.again) {
      approvedMessage(main, id, visit);
      return;
    }
    if (!page.packs.every((pack) => App.legal.payable(factsOf(page, pack)))) {
      message(main, "preparing", ...MESSAGES.preparing({ approved: page.approved }));
      return;
    }
    const pack = page.packs.find((item) => item.lessons === visit.lessons);
    if (pack && step === "kontrol") checkScreen(main, id, visit, pack);
    else if (pack && Object.hasOwn(TEXT_LABELS, step || "")) textScreen(main, id, visit, pack, step);
    else packScreen(main, id, visit);
  }

  globalThis.addEventListener("pageshow", (event) => {
    if (!event.persisted || App.router.current().indexOf("odeme/") !== 0) return;
    Object.keys(visits).forEach((id) => delete visits[id]);
    App.router.render();
  });

  App.router.register({ name: ROUTE, role: "genel", title: "Ödeme", sample: () => null, render: show });
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "iptal-:id",
  role: "veli",
  menu: "derslerim",
  title: "İptal",
  sample(state) {
    const now = globalThis.App.store.now().getTime();
    const first = state.bookings.find((booking) => {
      const lesson = state.lessons.find((item) => item.id === booking.lessonId);
      return !booking.cancelled && lesson && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now;
    });
    return first ? first.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#derslerim\">Derslerime dön</a></p>";
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.innerHTML = back + ui.pageHead("İptal") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi derslerinizi iptal etmek için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    const child = state.children.find((item) => item.id === booking.childId);
    if (booking.cancelled || lesson.cancelledAt || Date.parse(lesson.startsAt) <= App.store.now().getTime()) {
      main.innerHTML = back + ui.pageHead("İptal") + ui.empty("Bu ders iptal edilemez", "Ders zaten iptal edilmiş ya da başlamış.");
      return;
    }
    const refundable = rules.isRefundable(lesson, App.store.now());
    const cost = rules.creditsOf(lesson);
    main.innerHTML = back + ui.pageHead("Dersi iptal et", lesson.title + " · " + ui.dateTime(lesson.startsAt)) +
      ui.infoLine("İptal kuralı: derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken iptalde kredi geri gelir.") +
      ui.card(
        "<dl class=\"facts\"><div><dt>Çocuk</dt><dd>" + ui.esc(child ? child.name : "") + "</dd></div><div><dt>Ders türü</dt><dd>" + ui.seatsLabel(lesson) + "</dd></div>" +
        "<div><dt>Ücretsiz iptal sınırı</dt><dd>" + ui.dateTime(rules.cancelDeadline(lesson)) + "</dd></div></dl>" +
        (refundable ? ui.notice("Şimdi iptal ederseniz " + cost + " kredi geri gelir.", "ok") : ui.notice("Derse " + rules.CANCEL_HOURS + " saatten az kaldı. İptal ederseniz " + cost + " kredi yanar.", "warn")) +
        "<div class=\"actions\">" + ui.button("Dersi iptal et", { kind: "danger", id: "cancel-booking" }) +
        (lesson.capacity > 1 && refundable ? ui.button("Başka saate al", { href: "#ertele-" + booking.id, kind: "ghost", "data-test": "ertele" }) : "") + "</div>",
      );
    main.querySelector("#cancel-booking").addEventListener("click", () => {
      ui.dialog({
        title: "Dersi iptal et",
        text: refundable ? cost + " kredi hesabınıza geri gelecek." : "Kredi geri gelmeyecek.",
        confirmLabel: "İptal et",
        cancelLabel: "Vazgeç",
        danger: true,
        onConfirm() {
          const result = rules.cancelByParent(App.store.state(), booking.id, App.store.now());
          if (!result.ok) {
            ui.toast("İptal yapılamadı.", "err");
            return;
          }
          App.store.save(result.state);
          ui.toast(result.refunded ? "Ders iptal edildi. " + cost + " kredi geri geldi." : "Ders iptal edildi. Kredi yandı.");
          App.router.go("derslerim");
        },
      });
    });
  },
});

globalThis.App.router.register({
  name: "ertele-:id",
  role: "veli",
  menu: "derslerim",
  title: "Başka saate al",
  sample(state) {
    const App = globalThis.App;
    const now = App.store.now();
    const found = state.bookings.find((booking) => App.rules.rescheduleOptions(state, booking.id, now).length > 0);
    return found ? found.id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const parent = App.auth.currentParent();
    const booking = state.bookings.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#derslerim\">Derslerime dön</a></p>";
    if (!parent || !booking || booking.parentId !== parent.id) {
      main.setAttribute("data-state", "ertele:yok");
      main.innerHTML = back + ui.pageHead("Başka saate al") + ui.empty("Bu ayırma sizin hesabınızda değil", "Kendi derslerinizi taşımak için giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
      return;
    }
    const lesson = state.lessons.find((item) => item.id === booking.lessonId);
    if (booking.cancelled || !lesson || lesson.cancelledAt || Date.parse(lesson.startsAt) <= now.getTime() || lesson.capacity === 1) {
      main.setAttribute("data-state", "ertele:olmaz");
      main.innerHTML = back + ui.pageHead("Başka saate al") + ui.empty("Bu ders taşınamaz", "Yalnız başlamamış grup dersleri başka saate alınır.");
      return;
    }
    const allowed = rules.isRefundable(lesson, now);
    const options = rules.rescheduleOptions(state, booking.id, now);
    const teacher = state.teachers.find((item) => item.id === lesson.teacherId);
    const optionList = options.length
      ? "<fieldset class=\"slot-day\"><legend>Önümüzdeki " + rules.RESCHEDULE_DAYS + " gündeki telafi grupları (" + ui.esc(teacher ? teacher.name : "") + ")</legend><div class=\"slots\" data-test=\"telafi\">" +
        options.map((item, index) => "<label class=\"slot slot-wide\"><input type=\"radio\" name=\"target\" value=\"" + ui.esc(item.id) + "\"" + (index === 0 ? " checked" : "") + (allowed ? "" : " disabled") + "><span>" + ui.esc(ui.dateTime(item.startsAt)) + " · Telafi · " + rules.seatsLeft(state, item) + " boş yer</span></label>").join("") +
        "</div></fieldset>"
      : ui.empty("Önümüzdeki " + rules.RESCHEDULE_DAYS + " günde boş telafi grubu yok", "İsterseniz dersi iptal edebilirsiniz.", ui.button("İptal ekranı", { href: "#iptal-" + booking.id, kind: "ghost" }));
    const reasons = "<fieldset class=\"slot-day\"><legend>Sebep " + ui.draftTag("Taslak sebepler") + "</legend><div class=\"slots\">" +
      rules.RESCHEDULE_REASONS.map((reason, index) => "<label class=\"slot\"><input type=\"radio\" name=\"reason\" value=\"" + ui.esc(reason) + "\"" + (index === 0 ? " checked" : "") + (allowed ? "" : " disabled") + "><span>" + ui.esc(reason) + "</span></label>").join("") + "</div></fieldset>";
    main.setAttribute("data-state", !allowed ? "ertele:suresi" : options.length ? "ertele:form" : "ertele:bos");
    main.innerHTML = back + ui.pageHead("Başka saate al", lesson.title + " · " + ui.dateTime(lesson.startsAt)) +
      ui.infoLine("Kredi düşmez, iade olmaz: ayırmanız seçtiğiniz gruba taşınır. Derse " + rules.CANCEL_HOURS + " saat ya da daha fazla varken taşınır, iptalle aynı sınır.") +
      ui.card("<form id=\"move-form\" novalidate>" + optionList + (options.length ? reasons : "") +
        (allowed ? "" : ui.notice("Derse " + rules.CANCEL_HOURS + " saatten az kaldı. Bu ders artık başka saate alınamaz.", "warn")) +
        (options.length ? "<div class=\"submit-row\">" + ui.button("Başka saate al", Object.assign({ type: "submit", id: "move-submit" }, allowed ? {} : { disabled: "" })) + "</div>" : "") + "</form>");
    const form = main.querySelector("#move-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(form);
      const result = rules.rescheduleBooking(App.store.state(), booking.id, values.target, values.reason, App.store.now());
      if (!result.ok) {
        ui.toast(result.reason === "suresi" ? "Derse " + rules.CANCEL_HOURS + " saatten az kaldı, taşınamadı." : "Ders taşınamadı.", "err");
        App.router.render();
        return;
      }
      App.store.save(result.state);
      const moved = result.state.lessons.find((item) => item.id === values.target);
      ui.toast("Ders " + ui.dateTime(moved.startsAt) + " saatine alındı. Kredi değişmedi.");
      App.router.go("derslerim");
    });
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-dersler",
  role: "hoca",
  title: "Hoca derslerim",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const mine = state.lessons.filter((lesson) => lesson.teacherId === teacher.id).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const upcoming = mine.filter((lesson) => !lesson.cancelledAt && Date.parse(lesson.startsAt) + lesson.durationMinutes * 60000 > now);
    const past = mine.filter((lesson) => upcoming.indexOf(lesson) === -1).reverse();

    function row(lesson) {
      const taken = rules.activeBookings(state, lesson.id).length;
      const status = lesson.cancelledAt ? "<span class=\"badge badge-full\">İptal</span>" : "<span class=\"badge\">" + taken + " / " + lesson.capacity + "</span>";
      return "<li><a class=\"lesson-row\" href=\"#hoca-ders-" + ui.esc(lesson.id) + "\"><span class=\"lesson-time\">" + ui.time(lesson.startsAt) + "</span>" +
        "<span class=\"lesson-main\"><strong>" + ui.esc(lesson.title) + "</strong><span class=\"muted\">" + ui.dateTime(lesson.startsAt) + "</span></span>" +
        "<span class=\"lesson-meta\"><span class=\"badge badge-" + rules.seatsOf(lesson) + "\">" + ui.seatsLabel(lesson) + "</span>" + status + "</span></a></li>";
    }

    const linkWarning = rules.validLink(teacher.meetUrl) ? "" : ui.notice("Meet bağlantınız yok. Bağlantı eklemeden ders açamazsınız.", "warn") + ui.button("Profil sayfasına git", { href: "#hoca-profil" });
    main.innerHTML = ui.pageHead("Derslerim", teacher.name) + linkWarning +
      "<div class=\"actions\">" + ui.button("Ders aç", { href: "#hoca-ders-ac" }) + "</div>" +
      "<section class=\"block\"><h2>Yaklaşan</h2>" + (upcoming.length ? "<ul class=\"lessons\">" + upcoming.map(row).join("") + "</ul>" : ui.empty("Yaklaşan dersiniz yok", "Yeni bir ders açın.")) + "</section>" +
      (past.length ? "<section class=\"block\"><h2>Geçmiş ve iptal</h2><ul class=\"lessons\">" + past.map(row).join("") + "</ul></section>" : "");
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-profil",
  role: "hoca",
  title: "Hoca profili",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const state = App.store.state();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const hasLink = App.rules.validLink(teacher.meetUrl);
    main.innerHTML = ui.pageHead("Profil", teacher.name) +
      ui.card(
        (teacher.photo ? "<div class=\"teacher-mini\"><img src=\"" + ui.esc(teacher.photo) + "\" alt=\"\" width=\"56\" height=\"56\"><p>" + ui.esc(teacher.name) + "<br><span class=\"muted\">" + ui.esc(teacher.title) + "</span></p></div>" : "<p>" + ui.esc(teacher.name) + "<br><span class=\"muted\">" + ui.esc(teacher.title) + "</span></p>") +
        (hasLink ? ui.notice("Meet bağlantınız kayıtlı. Veliler derse bu bağlantıyla girer.", "ok") : ui.notice("Meet bağlantınız yok. Ders açmak için ekleyin.", "warn")) +
        "<form id=\"meet-form\" novalidate>" +
        ui.field("Google Meet bağlantısı", "<input name=\"meetUrl\" type=\"url\" inputmode=\"url\" placeholder=\"https://meet.google.com/abc-defg-hij\" value=\"" + ui.esc(teacher.meetUrl) + "\" required>") +
        "<p class=\"muted small\">Her ders için aynı bağlantı kullanılır. Bağlantı https ile başlamalı.</p>" +
        "<p class=\"form-error\" id=\"meet-error\" role=\"alert\"></p>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>",
      );
    main.querySelector("#meet-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = App.rules.setMeetUrl(App.store.state(), teacher.id, ui.formValues(event.target).meetUrl);
      if (!result.ok) {
        main.querySelector("#meet-error").textContent = "Geçerli bir bağlantı yazın. Örnek: https://meet.google.com/abc-defg-hij";
        return;
      }
      App.store.save(result.state);
      ui.toast("Meet bağlantısı kaydedildi.");
      App.router.render();
    });
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-ders-ac",
  role: "hoca",
  title: "Ders aç",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
    const tomorrow = rules.istanbulDay(new Date(App.store.now().getTime() + rules.DAY_MS).toISOString());
    const messages = {
      link: "Meet bağlantınız yok. Önce Profil sayfasından bağlantınızı ekleyin.",
      kapasite: "Grup dersi " + rules.MIN_GROUP + " ile " + rules.MAX_GROUP + " kişi arasında olmalı.",
      sure: "Süreyi listeden seçin.",
      gecmis: "Ders saati ileri bir zaman olmalı.",
      yok: "Hoca bulunamadı.",
    };
    const courses = App.data.courses.map((course) => "<option value=\"" + course.id + "\">" + ui.esc(course.name) + " (" + ui.levelLabel(course.level) + ")</option>").join("");
    const durations = rules.DURATIONS.map((minutes) => "<option value=\"" + minutes + "\"" + (minutes === 60 ? " selected" : "") + ">" + minutes + " dakika</option>").join("");

    main.innerHTML = ui.pageHead("Ders aç", teacher.name) +
      (rules.validLink(teacher.meetUrl) ? "" : ui.notice("Meet bağlantınız yok. Bağlantı eklemeden ders açılmaz.", "warn")) +
      ui.card(
        "<form id=\"open-form\" novalidate>" +
        ui.field("Konu", "<select name=\"courseId\">" + courses + "</select>") +
        "<fieldset class=\"field\"><legend>Ders türü</legend><div class=\"choice\">" +
        "<label><input type=\"radio\" name=\"seats\" value=\"grup\" checked> Grup (" + rules.GROUP_CREDITS + " kredi)</label>" +
        "<label><input type=\"radio\" name=\"seats\" value=\"birebir\"> Bire bir (" + rules.ONE_TO_ONE_CREDITS + " kredi)</label></div></fieldset>" +
        ui.field("Kişi sayısı (grup)", "<input name=\"capacity\" type=\"number\" min=\"" + rules.MIN_GROUP + "\" max=\"" + rules.MAX_GROUP + "\" value=\"" + rules.MAX_GROUP + "\" inputmode=\"numeric\">") +
        "<div class=\"row-2\">" +
        ui.field("Gün", "<input name=\"day\" type=\"date\" value=\"" + tomorrow + "\" required>") +
        ui.field("Saat", "<input name=\"clock\" type=\"time\" value=\"17:00\" required>") +
        "</div>" +
        "<p class=\"muted small day-line\" data-test=\"tarih-satiri\" aria-live=\"polite\"></p>" +
        ui.field("Süre", "<select name=\"durationMinutes\">" + durations + "</select>") +
        "<p class=\"form-error\" id=\"open-error\" role=\"alert\"></p>" +
        ui.button("Dersi aç", { type: "submit", id: "open-submit" }) + "</form>",
      );

    const form = main.querySelector("#open-form");
    const capacity = form.querySelector("[name=capacity]");
    const dayLine = form.querySelector("[data-test=tarih-satiri]");

    function showDay() {
      const values = ui.formValues(form);
      const iso = values.day && values.clock ? rules.istanbulIso(values.day, values.clock) : null;
      const when = iso ? new Date(iso) : null;
      if (!when || Number.isNaN(when.getTime())) {
        dayLine.textContent = "";
        return;
      }
      const weekday = new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "Europe/Istanbul" }).format(when);
      dayLine.textContent = ui.date(iso) + " " + weekday + ", " + ui.time(iso);
    }

    showDay();
    form.addEventListener("input", showDay);
    form.addEventListener("change", () => {
      capacity.closest(".field").hidden = ui.formValues(form).seats === "birebir";
      showDay();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(form);
      const course = App.data.courses.find((item) => item.id === values.courseId);
      const draft = {
        teacherId: teacher.id,
        title: course.name,
        level: course.level,
        capacity: values.seats === "birebir" ? 1 : Number(values.capacity),
        startsAt: rules.istanbulIso(values.day, values.clock),
        durationMinutes: Number(values.durationMinutes),
      };
      const result = rules.openLesson(App.store.state(), draft, App.store.now());
      if (!result.ok) {
        main.querySelector("#open-error").textContent = messages[result.reason] || "Ders açılamadı.";
        return;
      }
      App.store.save(result.state);
      ui.toast("Ders açıldı. Veliler takvimde görür.");
      App.router.go("hoca-ders-" + result.lesson.id);
    });
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "hoca-ders-:id",
  role: "hoca",
  menu: "hoca-dersler",
  title: "Ders detayı",
  sample(state) {
    const now = globalThis.App.store.now().getTime();
    const started = state.lessons.find((lesson) => !lesson.cancelledAt && Date.parse(lesson.startsAt) <= now && state.bookings.some((booking) => booking.lessonId === lesson.id && !booking.cancelled));
    return started ? started.id : state.lessons.length ? state.lessons[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const lesson = state.lessons.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#hoca-dersler\">Derslerime dön</a></p>";
    if (!lesson) {
      main.innerHTML = back + ui.empty("Ders bulunamadı", "Bu ders yok.");
      return;
    }
    const session = App.store.session();
    if (session.teacherId !== lesson.teacherId) {
      App.store.setSession({ teacherId: lesson.teacherId });
      App.router.render();
      return;
    }
    const now = App.store.now().getTime();
    const started = Date.parse(lesson.startsAt) <= now;
    const attendees = rules.activeBookings(state, lesson.id).map((booking) => ({
      booking,
      child: state.children.find((item) => item.id === booking.childId),
      parent: state.parents.find((item) => item.id === booking.parentId),
    }));

    function attendanceCell(row) {
      if (lesson.cancelledAt) return "";
      if (!started) return "<span class=\"muted small\">Yoklama ders başlayınca açılır</span>";
      const mark = (value, label) =>
        "<button type=\"button\" class=\"btn btn-small " + (row.booking.attended === value ? "btn-primary" : "btn-ghost") + "\" data-attend=\"" + ui.esc(row.booking.id) + "\" data-value=\"" + value + "\" aria-pressed=\"" + (row.booking.attended === value) + "\">" + label + "</button>";
      return "<div class=\"actions\">" + mark(true, "Geldi") + mark(false, "Gelmedi") + "</div>";
    }

    const teacher = state.teachers.find((item) => item.id === lesson.teacherId) || { meetUrl: "" };
    const meet = teacher.meetUrl
      ? "<section class=\"block\"><h2>Dersin Meet linki</h2>" + ui.copyLink(teacher.meetUrl) + "<p class=\"muted small\">Veliler aynı linki onay e-postasında ve Derslerim'de görür.</p></section>"
      : ui.notice("Meet linkiniz yok. Profil sayfasından ekleyin.", "warn");
    const list = attendees.length
      ? "<ul class=\"attendees\">" + attendees.map((row) =>
          "<li><div><strong>" + ui.esc(row.child ? row.child.name + " (" + row.child.age + ")" : "") + "</strong><p class=\"muted small\">" + ui.esc(row.parent ? row.parent.name : "") + " · " + (row.parent && row.parent.phone ? "<a href=\"tel:" + ui.esc(row.parent.phone) + "\">" + ui.esc(row.parent.phone) + "</a>" : "telefon yok") + "</p></div>" + attendanceCell(row) + "</li>").join("") + "</ul>"
      : ui.empty("Henüz katılan yok", "Veliler yer ayırınca burada görünür.");

    main.innerHTML = back + ui.pageHead(lesson.title, ui.dateTime(lesson.startsAt) + " · " + lesson.durationMinutes + " dakika") +
      (lesson.cancelledAt ? ui.notice("Bu dersi iptal ettiniz. Herkesin kredisi geri döndü.", "warn") : "") +
      ui.card("<dl class=\"facts\"><div><dt>Ders türü</dt><dd>" + ui.seatsLabel(lesson) + "</dd></div><div><dt>Seviye</dt><dd>" + ui.levelLabel(lesson.level) + "</dd></div>" +
        "<div><dt>Katılan</dt><dd data-test=\"katilan\">" + attendees.length + " / " + lesson.capacity + "</dd></div></dl>") +
      meet +
      "<section class=\"block\"><h2>Katılanlar ve yoklama</h2>" + list +
      (started && attendees.length ? "<p class=\"muted small\">Gelmedi işareti krediyi geri vermez. Yeni kredi de düşmez.</p>" : "") + "</section>" +
      (!lesson.cancelledAt && !started ? "<section class=\"block\">" + ui.button("Dersi iptal et", { kind: "danger", id: "teacher-cancel" }) + "<p class=\"muted small\">İptal ederseniz katılan herkesin kredisi geri gelir ve velilere e-posta gider.</p></section>" : "");

    main.querySelectorAll("[data-attend]").forEach((button) => {
      button.addEventListener("click", () => {
        const result = rules.markAttendance(App.store.state(), button.getAttribute("data-attend"), button.getAttribute("data-value") === "true", App.store.now());
        if (!result.ok) {
          ui.toast("Yoklama kaydedilemedi.", "err");
          return;
        }
        App.store.save(result.state);
        App.router.render();
      });
    });
    const cancel = main.querySelector("#teacher-cancel");
    if (cancel) {
      cancel.addEventListener("click", () => {
        ui.dialog({
          title: "Dersi iptal et",
          text: attendees.length + " çocuğun velisine kredisi geri verilecek.",
          confirmLabel: "Dersi iptal et",
          danger: true,
          onConfirm() {
            const result = rules.cancelByTeacher(App.store.state(), lesson.id, App.store.now());
            if (!result.ok) return;
            App.store.save(result.state);
            ui.toast("Ders iptal edildi. " + result.refundedCount + " veliye kredi geri döndü.");
            App.router.render();
          },
        });
      });
    }
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "yonetim-hocalar",
  role: "yonetici",
  title: "Hocalar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now().getTime();
    const rows = state.teachers
      .map((teacher) => {
        const upcoming = state.lessons.filter((lesson) => lesson.teacherId === teacher.id && !lesson.cancelledAt && Date.parse(lesson.startsAt) > now).length;
        return "<tr data-teacher=\"" + ui.esc(teacher.id) + "\"><th scope=\"row\">" + ui.esc(teacher.name) + "<span class=\"muted small line\">" + ui.esc(teacher.title) + "</span></th>" +
          "<td>" + (rules.validLink(teacher.meetUrl) ? "Var" : "<span class=\"badge badge-full\">Yok</span>") + "</td><td>" + upcoming + "</td></tr>";
      })
      .join("");
    main.innerHTML = ui.pageHead("Hocalar", state.teachers.length + " hoca") +
      "<div class=\"table-wrap\"><table class=\"data\"><thead><tr><th scope=\"col\">Hoca</th><th scope=\"col\">Meet</th><th scope=\"col\">Yaklaşan ders</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      "<section class=\"block\"><h2>Hoca ekle</h2>" +
      ui.card(
        "<form id=\"teacher-form\" novalidate>" +
        ui.field("Ad soyad", "<input name=\"name\" required>") +
        ui.field("Unvan", "<input name=\"title\" placeholder=\"Antrenör\">") +
        "<p class=\"muted small\">Hoca, Meet bağlantısını kendi profilinden ekler. O zamana kadar ders açamaz.</p>" +
        "<p class=\"form-error\" id=\"teacher-error\" role=\"alert\"></p>" +
        ui.button("Hocayı ekle", { type: "submit" }) + "</form>",
      ) + "</section>";
    main.querySelector("#teacher-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = rules.addTeacher(App.store.state(), ui.formValues(event.target), App.store.now());
      if (!result.ok) {
        main.querySelector("#teacher-error").textContent = "Hocanın adını yazın.";
        return;
      }
      App.store.save(result.state);
      ui.toast(result.teacher.name + " eklendi.");
      App.router.render();
    });
  },
});

;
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

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "yonetim-veli-:id",
  role: "yonetici",
  menu: "yonetim-veliler",
  title: "Veli detayı",
  sample(state) {
    return state.parents.length ? state.parents[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const state = App.store.state();
    const now = App.store.now();
    const parent = state.parents.find((item) => item.id === id);
    const back = "<p class=\"back\"><a href=\"#yonetim-veliler\">Velilere dön</a></p>";
    if (!parent) {
      main.innerHTML = back + ui.empty("Veli bulunamadı", "Bu veli yok.");
      return;
    }
    const view = rules.creditView(state, parent.id, now);
    const children = state.children.filter((child) => child.parentId === parent.id);
    const reasons = {
      period_grant: "Paket",
      booking: "Ders ayırma",
      refund_parent_cancel: "Veli iptali, iade",
      refund_teacher_cancel: "Hoca iptali, iade",
      admin_adjust: "Yönetici düzeltmesi",
    };
    const entries = state.creditEntries
      .filter((entry) => entry.parentId === parent.id)
      .slice()
      .reverse()
      .map((entry) =>
        "<tr><td>" + ui.date(entry.createdAt) + "</td><td>" + ui.esc(reasons[entry.reason] || entry.reason) + (entry.note ? "<span class=\"muted small line\">" + ui.esc(entry.note) + "</span>" : "") + "</td>" +
        "<td class=\"num\">" + (entry.amount > 0 ? "+" : "") + entry.amount + "</td><td>" + (Date.parse(entry.expiresAt) > now.getTime() ? ui.date(entry.expiresAt) : "Yandı") + "</td></tr>")
      .join("");
    const messages = {
      miktar: "Sıfırdan farklı bir tam sayı yazın. Düşmek için eksi yazın.",
      eksi: "Bakiye eksiye düşemez.",
      yok: "Veli bulunamadı.",
    };

    main.innerHTML = back + ui.pageHead(parent.name || parent.email, parent.email) +
      "<div class=\"split\"><div>" +
      ui.card("<dl class=\"facts\"><div><dt>Telefon</dt><dd>" + ui.esc(parent.phone || "-") + "</dd></div>" +
        "<div><dt>Çocuk</dt><dd>" + ui.esc(children.map((child) => child.name + " (" + child.age + ")").join(", ") || "-") + "</dd></div>" +
        "<div><dt>Kredi</dt><dd data-test=\"veli-bakiye\">" + view.balance + "</dd></div>" +
        "<div><dt>En yakın bitiş</dt><dd>" + (view.expiresAt ? ui.date(view.expiresAt) : "-") + "</dd></div></dl>") +
      "</div><div>" +
      ui.card("<h2>Kredi düzelt</h2><form id=\"adjust-form\" novalidate>" +
        ui.field("Miktar", "<input name=\"amount\" type=\"number\" step=\"1\" inputmode=\"numeric\" placeholder=\"2 ya da -2\" required>") +
        ui.field("Not", "<input name=\"note\" placeholder=\"Neden?\">") +
        "<p class=\"form-error\" id=\"adjust-error\" role=\"alert\"></p>" +
        ui.button("Kaydet", { type: "submit" }) + "</form>") +
      "</div></div>" +
      "<section class=\"block\"><h2>Kredi hareketleri</h2>" +
      (entries ? "<div class=\"table-wrap\"><table class=\"data\"><thead><tr><th scope=\"col\">Tarih</th><th scope=\"col\">Neden</th><th scope=\"col\" class=\"num\">Kredi</th><th scope=\"col\">Bitiş</th></tr></thead><tbody>" + entries + "</tbody></table></div>" : ui.empty("Hareket yok", "Bu velinin kredi hareketi yok.")) +
      "</section>";

    main.querySelector("#adjust-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const values = ui.formValues(event.target);
      const note = String(values.note || "").trim() || "Yönetici düzeltmesi";
      const result = rules.adjustCredit(App.store.state(), parent.id, Number(values.amount), note, App.store.now());
      if (!result.ok) {
        main.querySelector("#adjust-error").textContent = messages[result.reason] || "Kaydedilemedi.";
        return;
      }
      App.store.save(result.state);
      ui.toast("Kredi güncellendi.");
      App.router.render();
    });
  },
});

;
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

  const CHECK = "<svg class=\"quiz-check\" viewBox=\"0 0 48 48\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"24\" cy=\"24\" r=\"21\"/><path d=\"M15 25l6 6 12-14\"/></svg>";

  function offerFor(profile) {
    const level = App.data.groupLevels.find((item) => item.id === App.rules.startLevel(profile));
    return App.groupUi.curriculum().find((item) => item.applyLevel === level.applyLevel) || null;
  }

  const OLDEST = "11+";

  function verdict(profile, offer) {
    if (profile.age === OLDEST) return { title: offer.name, lead: "Gruplarımız 5-10 yaş için. Çocuğunuza uygun dersi antrenörle konuşun.", group: false };
    if (offer.applyLevel === "hic" && profile.plays === "kulup") return { title: offer.name, lead: "Cevaplarınız ile test farklı çıktı. Doğru seviyeyi antrenör telefonda belirler.", group: true };
    if (offer.applyLevel === "hic" && profile.age === "8-10") return { title: "Başlangıçtan başlar", lead: "Çocuğunuz taşları baştan öğrenir. Bu grubumuz 5-7 yaş için. Yaşına uygun grubu antrenör telefonda söyler.", group: true, newcomer: true };
    return { title: offer.name, lead: "Çocuğunuza bu seviye uygun görünüyor. Antrenör telefonda teyit eder.", group: true };
  }

  function mvpResult(main, offer, profile) {
    const ui = App.ui;
    const told = verdict(profile, offer);
    const solo = App.data.privateLesson.open && (!told.group || told.newcomer);
    main.setAttribute("data-state", "seviye:sonuc");
    main.innerHTML = "<section class=\"quiz-result\" data-test=\"seviye-sonuc\">" + CHECK +
      "<p class=\"quiz-over\">" + (told.group && !told.newcomer ? "Önerilen seviye" : "Test sonucu") + "</p><h1 data-test=\"seviye\">" + ui.esc(told.group ? told.title : "Antrenörle konuşun") + "</h1>" +
      "<p class=\"lead\">" + ui.esc(told.lead) + "</p>" +
      (told.group && !told.newcomer ? "<div class=\"quiz-facts\" data-test=\"seviye-bilgi\"><p><strong>" + offer.minAge + "-" + offer.maxAge + " yaş · " + offer.minutes + " dakika</strong></p><p>" + App.groupUi.groupSize(offer) + " · ayda " + offer.lessonsPerMonth + " ders</p></div>" : "") +
      (told.group ? ui.button(told.newcomer ? "Ön başvuru yap" : "Bu seviyenin saatlerini gör", { href: "#dersler", "data-offer": offer.id }) : "") +
      (solo ? ui.button("Bire bir ders istiyorum", { href: "#basvuru", kind: told.group ? "ghost" : "primary", id: "level-solo" }) : "") +
      (told.group ? "" : ui.button("WhatsApp'tan yazın", { href: App.data.club.contact.whatsappHref, target: "_blank", rel: "noopener", kind: "ghost" })) +
      ui.button("Testi yeniden çöz", { kind: "ghost", id: "level-retake" }) + "</section>";
    const soloLink = main.querySelector("#level-solo");
    if (soloLink) soloLink.addEventListener("click", () => {
      App.store.setSession({ applyFormat: "birebir", applyDraft: null, applyChoice: null });
    });
    App.groupUi.bind(main);
    main.querySelector("#level-retake").addEventListener("click", () => {
      App.store.setSession({ levelProfile: null, levelDraft: null });
      App.router.render();
    });
  }

  let shownPercent = 0;

  function mvpLevel(main) {
    const ui = App.ui;
    const rules = App.rules;
    const quiz = App.data.quiz;
    const profile = App.store.session().levelProfile;
    const offer = profile ? offerFor(profile) : null;
    if (offer) {
      mvpResult(main, offer, profile);
      return;
    }
    const saved = App.store.session().levelDraft;
    const answers = Object.assign({}, saved && typeof saved.answers === "object" ? saved.answers : null);
    const path = rules.quizPath(quiz, answers);
    const at = Math.min(Math.max(0, Math.floor(Number(saved && saved.at)) || 0), path.questions.length - 1);
    const question = path.questions[at];
    const child = question.step !== "veli";
    const percent = Math.round((100 * at) / quiz.length);
    const options = question.options.map((option) =>
      "<label class=\"slot\"><input type=\"radio\" name=\"answer\" value=\"" + ui.esc(option[0]) + "\"" + (answers[question.id] === option[0] ? " checked" : "") + "><span>" + ui.esc(option[1]) + "</span></label>").join("");
    main.setAttribute("data-state", child ? "seviye:soru" : "seviye:veli");
    main.innerHTML = "<header class=\"page-head mvp-head" + (question.fen ? " quiz-head-hidden" : "") + "\">" + (at === 0 ? ui.sampleHead("<h1>Seviye testi</h1>", App.data.curriculum.quizApproved) : "<h1>Seviye testi</h1>") + "</header>" +
      "<div class=\"level-bar\" data-test=\"seviye-cubuk\" role=\"progressbar\" aria-label=\"Test ilerlemesi\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"" + percent + "\"><span style=\"width:" + Math.min(shownPercent, percent) + "%\"></span></div>" +
      "<p class=\"level-counter\" data-test=\"seviye-sayac\">Soru " + (at + 1) + (child ? " · soruyu siz okuyun, çocuğunuz tahtaya bakıp söylesin" : "") + "</p>" +
      "<form id=\"level-form\" class=\"quiz\" novalidate><fieldset class=\"quiz-question\"><legend>" + ui.esc(question.text) + "</legend>" + (question.fen ? App.board.board(question.fen) : "") + "<div class=\"quiz-options\">" + options + "</div></fieldset>" +
      (child ? "<button type=\"button\" class=\"quiz-skip\" data-skip>Bilmiyorum, geç</button>" : "") +
      "<p class=\"apply-note quiz-error\" role=\"alert\" data-quiz-error></p>" +
      "<div class=\"quiz-nav\">" + (at > 0 ? ui.button("Geri", { kind: "ghost", "data-back": "" }) : "") + ui.button("Sonraki", { type: "submit" }) + "</div></form>";
    const fill = main.querySelector("[data-test=seviye-cubuk] span");
    shownPercent = percent;
    globalThis.requestAnimationFrame(() => {
      fill.style.width = percent + "%";
    });
    const form = main.querySelector("#level-form");
    const keep = (place) => App.store.setSession({ levelDraft: { answers, at: place } });

    function go() {
      const next = rules.quizPath(quiz, answers);
      if (at + 1 < next.questions.length) {
        keep(at + 1);
        App.router.render();
        window.scrollTo(0, 0);
        return;
      }
      const result = rules.assessLevel(quiz, answers);
      App.store.setSession({ levelDraft: null, planOffer: null, applyDraft: null, introAge: answers.yas, levelProfile: { level: result.level, correct: result.correct, total: result.total, weakAreas: result.weakAreas, focusAreas: result.weakAreas.slice(), path: result.path, passed: result.passed, age: answers.yas, plays: answers.oyun } });
      App.store.track("seviye_sonuc");
      App.router.render();
      window.scrollTo(0, 0);
    }

    form.addEventListener("change", (event) => {
      answers[question.id] = event.target.value;
      keep(at);
      main.querySelector("[data-quiz-error]").textContent = "";
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!answers[question.id]) {
        main.querySelector("[data-quiz-error]").textContent = child ? "Bir seçenek seçin ya da geçin." : "Bir seçenek seçin.";
        return;
      }
      go();
    });
    form.addEventListener("click", (event) => {
      if (event.target.closest("[data-back]")) {
        keep(at - 1);
        App.router.render();
      } else if (event.target.closest("[data-skip]")) {
        answers[question.id] = rules.DONT_KNOW;
        go();
      }
    });
  }

  App.router.register({
    name: "seviye",
    role: "genel",
    title: "Seviye tespiti",
    render(main) {
      if (App.shell.mvp) {
        mvpLevel(main);
        return;
      }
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
        return "<fieldset class=\"quiz-question\" data-question=\"" + question.id + "\"><legend>" + ui.esc(question.text) + "</legend>" + (question.fen ? App.board.board(question.fen) : "") + "<div class=\"slots\">" +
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
            ui.button("Ön başvuru yap", { href: "#dersler", "data-test": "seviye-basvur" }) +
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

;
globalThis.App = globalThis.App || {};

globalThis.App.courseUi = (function () {
  const App = globalThis.App;
  const DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

  function product(state, id) {
    return (state.courseProducts || []).find((item) => item.id === id) || null;
  }

  function group(state, id) {
    return (state.courseGroups || []).find((item) => item.id === id) || null;
  }

  function groupsOf(state, productId) {
    return (state.courseGroups || []).filter((item) => item.productId === productId);
  }

  function levelText(item) {
    return item.level === "hepsi" ? "Her seviye" : App.ui.levelLabel(item.level);
  }

  function sizeText(item) {
    return item.groupSize === 1 ? "Bire bir" : "En çok " + item.groupSize + " çocuk";
  }

  function groupName(item) {
    return DAYS[item.day] + " " + item.time;
  }

  function startDate(item) {
    return App.ui.date(item.startsOn + "T09:00:00.000Z");
  }

  function temsili() {
    return "<span class=\"tag tag-warn\" data-test=\"temsili\">Temsili</span>";
  }

  function groupRow(state, item) {
    const ui = App.ui;
    const left = App.rules.groupSeatsLeft(state, item.id);
    const teacher = state.teachers.find((entry) => entry.id === item.teacherId);
    const need = App.rules.studentsNeeded(state, item.id);
    const action = left > 0 && need > 0
      ? ui.button("Ön kayıt ol", { "data-group": item.id, kind: "primary", "aria-label": groupName(item) + " grubuna ön kayıt ol" })
      : left > 0
      ? ui.button("Kaydol: " + groupName(item), { "data-group": item.id, kind: "primary", "aria-label": groupName(item) + " grubuna kaydol" })
      : "<button type=\"button\" class=\"btn btn-ghost\" disabled data-full=\"" + ui.esc(item.id) + "\">Dolu</button>";
    return "<li class=\"course-group" + (left > 0 ? "" : " is-full") + "\" data-group-row=\"" + ui.esc(item.id) + "\">" +
      "<p class=\"course-group-when\"><strong>Her " + ui.esc(groupName(item)) + "</strong><span class=\"muted small\">Başlangıç " + ui.esc(startDate(item)) + (teacher ? " · " + ui.esc(teacher.name) : "") + "</span></p>" +
      "<p class=\"course-group-seats\" data-test=\"kontenjan\">Kontenjan " + item.capacity + ", kayıtlı " + item.enrolled + (App.rules.preEnrollCount(state, item.id) ? ", ön kayıt " + App.rules.preEnrollCount(state, item.id) : "") + ", boş " + left + "</p>" +
      (left > 0 && need > 0 ? "<p class=\"tag\" data-test=\"grup-bekliyor\">Başlaması için " + need + " öğrenci daha gerekiyor</p>" : "") + action + "</li>";
  }

  function facts(item) {
    const ui = App.ui;
    const rules = App.rules;
    return "<dl class=\"facts facts-grid\" data-test=\"kurs-bilgi\">" +
      "<div><dt>Seviye</dt><dd>" + ui.esc(levelText(item)) + "</dd></div>" +
      "<div><dt>Yaş</dt><dd>" + ui.esc(item.ages) + "</dd></div>" +
      "<div><dt>Süre</dt><dd>" + item.weeks + " hafta</dd></div>" +
      "<div><dt>Haftada</dt><dd>" + item.perWeek + " ders</dd></div>" +
      "<div><dt>Ders süresi</dt><dd>" + item.minutes + " dk</dd></div>" +
      "<div><dt>Grup</dt><dd>" + ui.esc(sizeText(item)) + "</dd></div>" +
      "<div><dt>Fiyat</dt><dd>" + ui.money(item.priceKurus) + "</dd></div>" +
      "<div><dt>Ders başı</dt><dd data-test=\"kurs-ders-basi\">" + ui.money(rules.perLessonKurus(item)) + " (" + rules.courseLessons(item) + " ders)</dd></div></dl>";
  }

  function bindGroups(root) {
    root.querySelectorAll("[data-group]").forEach((button) => {
      button.addEventListener("click", () => {
        const groupId = button.getAttribute("data-group");
        const me = App.auth.currentParent();
        const ready = Boolean(me && App.rules.isComplete(App.store.state(), me.id));
        App.shell.startFlow({ kind: "kurs", groupId, needsLogin: !ready, returnTo: "kurs-kayit-" + groupId });
        App.router.go(ready ? "kurs-kayit-" + groupId : "giris");
      });
    });
  }

  return { DAYS, SHORT, product, group, groupsOf, groupRow, groupName, startDate, facts, levelText, sizeText, temsili, bindGroups };
})();

globalThis.App.router.register({
  name: "kurslar",
  role: "genel",
  title: "Kurslar",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const c = App.courseUi;
    const rules = App.rules;
    const state = App.store.state();
    const list = state.courseProducts || [];
    const head = ui.pageHead("Kurslar", "Belli günde başlayan, haftada sabit gün ve saatte buluşan gruplar. Kurs krediden ayrı, sabit fiyatlıdır.") +
      "<div class=\"help-row\">" + ui.infoLine("Tek tek ders almak için krediyle Dersler sayfasını kullanın.") + c.temsili() + "</div>";
    if (!list.length) {
      main.setAttribute("data-state", "kurslar:bos");
      main.innerHTML = head + ui.empty("Şu an açık kurs yok", "Kulüp yeni kurs açınca burada görünür.", ui.button("Derslere bak", { href: "#dersler" }));
      return;
    }
    const lv = App.levelUi;
    const profile = lv.profile();
    const filter = App.courseFilter || (App.courseFilter = { level: profile ? profile.level : "hepsi", areas: profile ? (profile.focusAreas || []).slice() : [], age: null });
    const shown = list.filter((item) => (filter.level === "hepsi" || item.level === filter.level || item.level === "hepsi") &&
      (!filter.areas.length || (item.areas || []).some((area) => filter.areas.indexOf(area) !== -1)) &&
      (!filter.age || rules.ageFits(item.ages, filter.age)));
    const chipRow = (name, label, list, value) => "<fieldset class=\"chip-row\"><legend>" + ui.esc(label) + "</legend><div class=\"chips-scroll\">" +
      list.map((option) => "<label class=\"chip" + (option.id === value ? " is-on" : "") + "\"><input type=\"radio\" class=\"sr-only\" name=\"" + name + "\" value=\"" + ui.esc(option.id) + "\"" + (option.id === value ? " checked" : "") + "><span>" + ui.esc(option.name) + "</span></label>").join("") + "</div></fieldset>";
    const levelChips = chipRow("level", "Seviye", [{ id: "hepsi", name: "Hepsi" }].concat(App.data.levels), filter.level);
    const ageChips = chipRow("age", "Yaş", [{ id: "", name: "Her yaş" }].concat(rules.AGE_BANDS.map((band) => ({ id: band, name: band + " yaş" }))), filter.age || "");
    const areaBoxes = App.data.areas.map((area) => "<label class=\"chip\"><input type=\"checkbox\" class=\"sr-only\" name=\"area\" value=\"" + area.id + "\"" + (filter.areas.indexOf(area.id) !== -1 ? " checked" : "") + "><span>" + ui.esc(area.name) + "</span></label>").join("");
    const filters = "<form class=\"filters course-filters\" id=\"course-filter\" novalidate>" + levelChips + ageChips +
      "<fieldset class=\"chip-row area-filter\"><legend>Alan</legend><div class=\"chips-scroll\">" + areaBoxes + "</div></fieldset></form>" +
      (profile ? "" : "<p class=\"muted small\" data-test=\"seviye-davet\">Hangisi uygun bilmiyor musunuz? <a href=\"#seviye\">Ücretsiz seviye tespiti</a> yapın, uygun kurslar işaretlensin.</p>");
    const bindFilter = () => {
      const form = main.querySelector("#course-filter");
      form.addEventListener("submit", (event) => event.preventDefault());
      form.addEventListener("change", () => {
        filter.level = form.querySelector("[name=level]:checked").value;
        filter.age = form.querySelector("[name=age]:checked").value || null;
        filter.areas = Array.from(form.querySelectorAll("input[name=area]:checked")).map((item) => item.value);
        App.router.render();
      });
    };
    if (!shown.length) {
      main.setAttribute("data-state", "kurslar:filtre-bos");
      main.innerHTML = head + filters + ui.empty("Bu süzgeçle kurs yok", "Seviyeyi ya da alanı değiştirin.", ui.button("Süzgeci temizle", { id: "filter-clear", kind: "ghost" }));
      bindFilter();
      main.querySelector("#filter-clear").addEventListener("click", () => {
        filter.level = "hepsi";
        filter.age = null;
        filter.areas = [];
        App.router.render();
      });
      return;
    }
    main.setAttribute("data-state", "kurslar:liste");
    const cards = shown.map((item) =>
      "<li class=\"course-card\" data-course=\"" + ui.esc(item.id) + "\">" +
      "<div class=\"course-card-head\"><h2>" + ui.esc(item.name) + " <span class=\"muted\">" + item.weeks + " hafta</span></h2><div class=\"course-tags\">" + lv.fitTag(item) + c.temsili() + "</div></div>" +
      "<p class=\"course-areas\" data-test=\"kurs-alanlar\">" + (item.areas || []).map((area) => "<span class=\"tag\">" + ui.esc(lv.areaName(area)) + "</span>").join(" ") + "</p>" +
      "<p>" + ui.esc(item.summary) + "</p>" + c.facts(item) +
      "<h3 class=\"sub\">Gruplar</h3><ul class=\"course-groups\">" + c.groupsOf(state, item.id).map((group) => c.groupRow(state, group)).join("") + "</ul>" +
      "<p><a class=\"btn btn-ghost\" href=\"#kurs-" + ui.esc(item.id) + "\" data-test=\"kurs-ayrinti\">Müfredat ve çıktılar</a></p></li>").join("");
    main.innerHTML = head + filters + "<p class=\"muted small\" data-test=\"kurs-sayisi\">" + shown.length + "/" + list.length + " kurs gösteriliyor.</p><ul class=\"course-list\">" + cards + "</ul>";
    bindFilter();
    c.bindGroups(main);
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "kurs-:id",
  role: "genel",
  menu: "kurslar",
  title: "Kurs",
  sample(state) {
    return state.courseProducts && state.courseProducts[0] ? state.courseProducts[0].id : null;
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const c = App.courseUi;
    const state = App.store.state();
    const item = c.product(state, id);
    const back = "<p class=\"back\"><a href=\"#kurslar\">Kurslara dön</a></p>";
    if (!item) {
      main.setAttribute("data-state", "kurs:bos");
      main.innerHTML = back + ui.empty("Kurs bulunamadı", "Bu kurs kaldırılmış ya da hiç açılmamış.", ui.button("Kurslara dön", { href: "#kurslar" }));
      return;
    }
    main.setAttribute("data-state", "kurs:ayrinti");
    const groups = c.groupsOf(state, item.id);
    main.innerHTML = back + ui.pageHead(item.name + ", " + item.weeks + " hafta", item.summary) +
      "<div class=\"help-row\">" + c.temsili() + ui.infoLine("Ürün içeriği ve fiyat temsili. Fatih Hoca dolduracak.") + "</div>" +
      "<div class=\"split\"><div>" +
      ui.card(c.facts(item)) +
      ui.card("<h2>Kurs sonunda çocuk</h2><ul class=\"check-list\" data-test=\"ciktilar\">" + item.outcomes.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul>") +
      ui.card("<h2>Haftalık müfredat</h2><p class=\"tag tag-warn\" data-test=\"mufredat-etiket\">Temsili, Fatih Hoca dolduracak</p><ol class=\"weeks\" data-test=\"mufredat\">" +
        item.weeksPlan.map((line, index) => "<li><span class=\"muted\">Hafta " + (index + 1) + "</span> " + ui.esc(line) + "</li>").join("") + "</ol>") +
      "</div><div>" +
      ui.card("<h2>Gruplar ve başlangıç</h2>" + (groups.length ? "<ul class=\"course-groups\">" + groups.map((group) => c.groupRow(state, group)).join("") + "</ul>" : ui.empty("Açık grup yok", "Kulüp yeni grup açınca burada görünür.")) +
        ui.infoLine("Giriş, grup seçtikten sonra e-posta koduyla yapılır."), "course-groups-card") +
      "</div></div>";
    c.bindGroups(main);
  },
});

;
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

;
globalThis.App = globalThis.App || {};

globalThis.App.requestUi = (function () {
  const App = globalThis.App;
  const STATUS = { bekliyor: "Hoca onayı bekliyor", onaylandi: "Onaylandı", reddedildi: "Reddedildi", "zaman-asimi": "24 saatte cevap gelmedi, düştü" };
  const KIND = { birebir: "Bire bir", grup: "Küçük grup" };
  const TOPIC = { acilislar: "Açılışlar", taktik: "Taktik", "orta-oyun": "Orta oyun", "oyun-sonu": "Oyun sonu", turnuva: "Turnuva hazırlığı", "hoca-karar": "Hoca karar versin" };

  function rangesText(availability) {
    const days = App.courseUi.DAYS;
    return availability.slots.map((slot) => slot.days.map((day) => days[day]).join(", ") + " " + slot.startTime + "-" + slot.endTime).join(" · ");
  }

  return { STATUS, KIND, TOPIC, rangesText };
})();

(function () {
  const App = globalThis.App;
  const pick = { teacherId: null, error: null, sent: null, step: "saat", day: null, startsAt: null, topic: null, kind: null };
  function restart() {
    pick.sent = null;
    pick.step = "saat";
    pick.day = null;
    pick.startsAt = null;
    pick.topic = null;
    pick.kind = null;
  }
  globalThis.addEventListener("hashchange", restart);

  App.router.register({
    name: "talep",
    role: "veli",
    menu: "talep",
    title: "Ders iste",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const r = App.requestUi;
      const parent = App.auth.currentParent();
      const back = "<p class=\"back\"><a href=\"#dersler\">Derslere dön</a></p>";
      const head = ui.pageHead("Ders iste", "Hocanın uygun saatinden seçin. Hoca onaylarsa ders açılır.");
      if (!parent || !rules.isComplete(App.store.state(), parent.id)) {
        main.setAttribute("data-state", "talep:giris-yok");
        main.innerHTML = back + head + ui.empty("Giriş yapın", "Ders istemek için e-postanızla giriş yapın.", ui.button("Giriş yap", { href: "#giris" }));
        return;
      }
      const state = App.store.state();
      const now = App.store.now();
      const offering = state.teachers.filter((teacher) => {
        const kinds = rules.availabilityOf(state, teacher.id).kinds;
        return rules.availabilityOf(state, teacher.id).slots.length && (kinds.indexOf("birebir") !== -1 || kinds.indexOf("grup") !== -1);
      });
      const mine = (state.requests || []).filter((item) => item.parentId === parent.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const reserved = rules.reservedCredits(state, parent.id);
      const available = rules.balance(state, parent.id, now);
      const creditLine = "<p class=\"credit-line\" data-test=\"talep-kredi\">Kullanılabilir <strong>" + available + " kredi</strong> · Ayrılmış <strong data-test=\"ayrilmis\">" + reserved + " kredi</strong></p>";

      function requestRow(item) {
        const teacher = state.teachers.find((entry) => entry.id === item.teacherId);
        const tone = item.status === "onaylandi" ? "ok" : item.status === "bekliyor" ? "" : " badge-full";
        const booking = item.lessonId ? state.bookings.find((entry) => entry.lessonId === item.lessonId && entry.parentId === parent.id) : null;
        return "<li class=\"request\" data-request=\"" + ui.esc(item.id) + "\" data-status=\"" + ui.esc(item.status) + "\"><div>" +
          "<p class=\"booking-when\">" + ui.dateTime(item.startsAt) + "</p>" +
          "<p><strong>" + ui.esc(r.KIND[item.kind]) + "</strong> · " + ui.esc(r.TOPIC[item.topic || "hoca-karar"]) + " · " + ui.esc(teacher ? teacher.name : "") + " · " + item.credits + " kredi</p>" +
          "<p><span class=\"badge" + (tone === "ok" ? " badge-ok" : tone) + "\">" + ui.esc(r.STATUS[item.status]) + "</span></p>" +
          (item.status === "bekliyor" ? "<p class=\"muted small\">Son cevap: " + ui.dateTime(item.expiresAt) + ". Cevap gelmezse kredi geri gelir.</p>" : "") +
          (item.status === "reddedildi" || item.status === "zaman-asimi" ? "<p class=\"muted small\">" + item.credits + " kredi geri geldi.</p>" : "") +
          (booking ? "<p><a href=\"#onay-" + ui.esc(booking.id) + "\">Ders ayrıntısı</a></p>" : "") + "</div></li>";
      }

      const list = mine.length ? "<section class=\"block\"><h2>Talepleriniz</h2><ul class=\"requests\">" + mine.map(requestRow).join("") + "</ul></section>" : "";

      if (!offering.length) {
        main.setAttribute("data-state", "talep:bos");
        main.innerHTML = back + head + creditLine + ui.empty("Uygun hoca yok", "Hocalar uygun saatlerini girince burada görünür.", ui.button("Derslere bak", { href: "#dersler" })) + list;
        return;
      }
      if (!pick.teacherId || !offering.some((teacher) => teacher.id === pick.teacherId)) pick.teacherId = offering[0].id;
      const teacher = offering.find((item) => item.id === pick.teacherId);
      const availability = rules.availabilityOf(state, teacher.id);
      const slots = rules.requestSlots(state, teacher.id, now, 7);
      const days = new Map();
      slots.forEach((iso) => {
        const day = rules.istanbulDay(iso);
        if (!days.has(day)) days.set(day, []);
        days.get(day).push(iso);
      });
      const kinds = rules.REQUEST_KINDS.filter((kind) => availability.kinds.indexOf(kind) !== -1);
      const sent = pick.sent ? mine.find((item) => item.id === pick.sent) : null;
      const steps = ui.steps(["saat", "konu", "tur"], sent ? "tur" : pick.step, {});

      if (sent) {
        main.setAttribute("data-state", sent.status === "bekliyor" ? "talep:gonderildi" : "talep:" + sent.status);
        main.innerHTML = back + steps + head + creditLine +
          "<div class=\"success\" data-test=\"talep-gonderildi\"><span class=\"success-mark\" aria-hidden=\"true\"></span><div><p class=\"success-title\">Talep gönderildi</p>" +
          "<p class=\"muted\">" + sent.credits + " kredi ayrıldı. Hoca " + rules.REQUEST_HOURS + " saat içinde cevap verir. Onaylarsa kredi düşer, reddederse ya da cevap gelmezse geri gelir.</p></div></div>" +
          "<div class=\"actions\">" + ui.button("Başka saat iste", { id: "request-more", kind: "ghost" }) + ui.button("Bildirimler", { href: "#bildirimler" }) + "</div>" + list;
        main.querySelector("#request-more").addEventListener("click", () => {
          restart();
          App.router.render();
        });
        return;
      }

      if (pick.startsAt && slots.indexOf(pick.startsAt) === -1) pick.startsAt = null;
      if (pick.startsAt) pick.day = rules.istanbulDay(pick.startsAt);
      if (!pick.day || !days.has(pick.day)) pick.day = days.size ? days.keys().next().value : null;
      if (!pick.startsAt) pick.step = "saat";
      if (!pick.kind || kinds.indexOf(pick.kind) === -1) pick.kind = kinds[0];
      const reasons = {
        saat: "Bir saat seçin.",
        konu: "Bir konu seçin.",
        aralik: "Bu saat hocanın uygun aralığında değil.",
        cakisma: "Bu saat dolu. Başka bir saat seçin.",
        kredi: "Krediniz yetmiyor. Önce paket alın.",
        tur: "Hoca bu ders türünü vermiyor.",
        gecmis: "Bu saat geçti.",
      };
      const error = pick.error;
      const radio = (name, value, label, extra) => "<label class=\"slot" + (extra || "") + "\"><input type=\"radio\" name=\"" + name + "\" value=\"" + ui.esc(value) + "\"" + (pick[name] === value ? " checked" : "") + "><span>" + label + "</span></label>";
      const back2 = ui.button("Geri", { id: "request-back", kind: "ghost" });
      let inner = "";
      if (pick.step === "saat") {
        const short = (day) => new Intl.DateTimeFormat("tr-TR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
        const dayBlocks = days.size
          ? "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Gün</legend><div class=\"slots\" data-test=\"talep-gunler\">" + Array.from(days.keys()).map((day) => radio("day", day, ui.esc(short(day)))).join("") + "</div></fieldset>" +
            "<p class=\"slot-day-title\">" + ui.dayLabel(pick.day) + " saatleri</p>" +
            rules.slotGroups(days.get(pick.day)).map((group) => "<fieldset class=\"slot-day slot-group\" data-slot-group=\"" + group.id + "\"><legend>" + ui.esc(group.label) + "</legend><div class=\"slots\">" + group.slots.map((iso) => radio("startsAt", iso, ui.time(iso))).join("") + "</div></fieldset>").join("")
          : "";
        inner = (offering.length > 1 ? ui.field("Hoca", "<select name=\"teacherId\" id=\"request-teacher\">" + offering.map((item) => "<option value=\"" + ui.esc(item.id) + "\"" + (item.id === teacher.id ? " selected" : "") + ">" + ui.esc(item.name) + "</option>").join("") + "</select>") : "<p data-test=\"talep-hoca\"><strong>" + ui.esc(teacher.name) + "</strong></p>") +
          ui.infoLine("Uygun saatleri: " + r.rangesText(availability) + " (Türkiye saati)") +
          (dayBlocks || ui.empty("Bu hafta boş saat yok", "Başka bir hoca seçin.")) +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          "<div class=\"submit-row\">" + ui.button("İleri", { type: "submit", id: "request-next" }) + "</div>";
      } else if (pick.step === "konu") {
        inner = "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Konu</legend><div class=\"topic-grid\" data-test=\"talep-konular\">" +
          rules.REQUEST_TOPICS.map((topic) => radio("topic", topic, ui.esc(r.TOPIC[topic]), " slot-big")).join("") + "</div></fieldset>" +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          "<div class=\"submit-row submit-pair\">" + back2 + ui.button("İleri", { type: "submit", id: "request-next" }) + "</div>";
      } else {
        inner = "<fieldset class=\"slot-day\"><legend class=\"sr-only\">Ders türü</legend><div class=\"topic-grid\">" +
          kinds.map((kind) => radio("kind", kind, ui.esc(r.KIND[kind]) + "<small>" + rules.requestCost(kind) + " kredi</small>", " slot-big slot-kind")).join("") + "</div></fieldset>" +
          "<dl class=\"request-summary\" data-test=\"talep-ozet\"><div><dt>Saat</dt><dd>" + ui.dateTime(pick.startsAt) + "</dd></div>" +
          "<div><dt>Konu</dt><dd data-test=\"ozet-konu\">" + ui.esc(r.TOPIC[pick.topic]) + "</dd></div><div><dt>Tür</dt><dd data-test=\"ozet-tur\">" + ui.esc(r.KIND[pick.kind]) + "</dd></div>" +
          "<div><dt>Kredi</dt><dd data-test=\"ozet-kredi\">" + rules.requestCost(pick.kind) + " kredi</dd></div></dl>" +
          "<p class=\"muted small\">Hoca " + rules.REQUEST_HOURS + " saat içinde onaylarsa ders açılır.</p>" +
          "<p class=\"form-error\" id=\"request-error\" role=\"alert\">" + (error ? ui.esc(reasons[error] || "Talep gönderilemedi.") : "") + "</p>" +
          (error === "kredi" ? "<p>" + ui.button("Paket al", { href: "#magaza-kredi", kind: "ghost" }) + "</p>" : "") +
          "<div class=\"submit-row submit-pair\">" + back2 + ui.button("Talep gönder", { type: "submit", id: "request-submit" }) + "</div>";
      }
      main.setAttribute("data-state", error ? "talep:hata" : mine.some((item) => item.status === "bekliyor") ? "talep:bekliyor" : "talep:form");
      const stepHead = ui.pageHead({ saat: "Ne zaman olsun?", konu: "Derste ne çalışılsın?", tur: "Bire bir mi, grup mu?" }[pick.step], null);
      main.innerHTML = steps + stepHead + (pick.step === "tur" ? creditLine : "") +
        "<form id=\"request-form\" class=\"request-form\" data-step=\"" + pick.step + "\" novalidate>" + inner + "</form>" + list;
      pick.error = null;
      const form = main.querySelector("#request-form");
      form.addEventListener("change", (event) => {
        if (event.target.name === "day") {
          pick.day = event.target.value;
          pick.startsAt = null;
          App.router.render();
          return;
        }
        if (["startsAt", "topic", "kind"].indexOf(event.target.name) === -1) return;
        pick[event.target.name] = event.target.value;
        main.setAttribute("data-state", "talep:form");
        main.querySelector("#request-error").textContent = "";
        if (event.target.name === "kind") {
          main.querySelector("[data-test=ozet-tur]").textContent = r.KIND[pick.kind];
          main.querySelector("[data-test=ozet-kredi]").textContent = rules.requestCost(pick.kind) + " kredi";
        }
      });
      const teacherSelect = main.querySelector("#request-teacher");
      if (teacherSelect) teacherSelect.addEventListener("change", (event) => {
        pick.teacherId = event.target.value;
        pick.day = null;
        pick.startsAt = null;
        App.router.render();
      });
      const backButton = main.querySelector("#request-back");
      if (backButton) backButton.addEventListener("click", () => {
        pick.step = pick.step === "tur" ? "konu" : "saat";
        App.router.render();
      });
      const saatReasons = ["saat", "aralik", "cakisma", "gecmis"];
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (pick.step === "saat") {
          if (!pick.startsAt) pick.error = "saat";
          else pick.step = "konu";
          App.router.render();
          return;
        }
        if (pick.step === "konu") {
          if (!pick.topic) pick.error = "konu";
          else pick.step = "tur";
          App.router.render();
          return;
        }
        const children = App.store.state().children.filter((child) => child.parentId === parent.id);
        const result = rules.requestLesson(App.store.state(), { parentId: parent.id, childId: children[0].id, teacherId: teacher.id, startsAt: pick.startsAt, kind: pick.kind, topic: pick.topic }, App.store.now());
        if (!result.ok) {
          pick.error = result.reason;
          if (saatReasons.indexOf(result.reason) !== -1) {
            pick.step = "saat";
            pick.startsAt = null;
          }
          App.router.render();
          return;
        }
        App.store.save(result.state);
        restart();
        pick.sent = result.request.id;
        ui.toast("Talep gönderildi, " + result.request.credits + " kredi ayrıldı.");
        App.router.render();
      });
    },
  });
})();

;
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

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const memo = { result: null, error: null };

  App.router.register({
    name: "hoca-talepler",
    role: "hoca",
    title: "Talepler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const r = App.requestUi;
      const state = App.store.state();
      const now = App.store.now();
      const teacher = state.teachers.find((item) => item.id === App.store.session().teacherId) || state.teachers[0];
      const all = (state.requests || []).filter((item) => item.teacherId === teacher.id).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const pending = all.filter((item) => item.status === "bekliyor");
      const closed = all.filter((item) => item.status !== "bekliyor").sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt));
      const notices = rules.teacherNotificationsFor(state, teacher.id, now);
      const reasons = { link: "Meet bağlantınız yok. Profilden ekleyince onaylayabilirsiniz.", sure: "24 saat geçti, talep düştü.", durum: "Bu talep artık açık değil.", gecmis: "Ders saati geçti." };

      function who(item) {
        const parent = state.parents.find((entry) => entry.id === item.parentId);
        const child = state.children.find((entry) => entry.id === item.childId);
        return (child ? child.name + " (" + child.age + ")" : "") + (parent ? " · Veli: " + (parent.name || parent.email) : "");
      }

      function card(item, open) {
        return "<li class=\"request\" data-request=\"" + ui.esc(item.id) + "\" data-status=\"" + ui.esc(item.status) + "\"><div>" +
          "<p class=\"booking-when\">" + ui.dateTime(item.startsAt) + " · " + item.durationMinutes + " dk</p>" +
          "<p><strong>" + ui.esc(r.KIND[item.kind]) + "</strong> · " + ui.esc(who(item)) + "</p>" +
          "<p data-test=\"talep-konu\">Konu: <strong>" + ui.esc(r.TOPIC[item.topic || "hoca-karar"]) + "</strong></p>" +
          "<p><span class=\"badge\">" + ui.esc(r.STATUS[item.status]) + "</span> <span class=\"muted small\">" + item.credits + " kredi " + (item.status === "bekliyor" ? "ayrıldı" : item.status === "onaylandi" ? "düştü" : "geri döndü") + "</span></p>" +
          (open ? "<p class=\"muted small\">Son cevap: " + ui.dateTime(item.expiresAt) + "</p>" : "") + "</div>" +
          (open ? "<div class=\"actions\">" + ui.button("Onayla", { "data-approve": item.id }) + ui.button("Reddet", { kind: "ghost", "data-reject": item.id }) + "</div>" : "") + "</li>";
      }

      const noticeLabels = { "talep-geldi": "Yeni ders talebi", "talep-dustu": "Talep 24 saatte cevapsız kaldı, düştü" };
      const noticeList = notices.length
        ? "<section class=\"block\"><h2>Bildirimler</h2><ul class=\"mails\" data-test=\"hoca-bildirim\">" + notices.slice(0, 8).map((item) => {
          const request = all.find((entry) => entry.id === item.requestId);
          return "<li class=\"mail\" data-kind=\"" + ui.esc(item.kind) + "\"><p><strong>" + ui.esc(noticeLabels[item.kind] || item.kind) + "</strong>" + (request ? ": " + ui.dateTime(request.startsAt) + ", " + ui.esc(r.KIND[request.kind]) : "") + "</p><p class=\"muted small\">" + ui.dateTime(item.at) + "</p></li>";
        }).join("") + "</ul><p class=\"tag tag-demo\">Demo: gerçek sitede e-posta ile gelir</p></section>"
        : "";

      let stateName = all.length ? (pending.length ? "bekliyor" : "liste") : "bos";
      if (memo.error) stateName = "hata";
      else if (memo.result) stateName = memo.result;
      main.setAttribute("data-state", "talepler:" + stateName);
      const flash = memo.error ? ui.notice(reasons[memo.error] || "İşlem yapılamadı.", "warn") : memo.result === "onaylandi" ? ui.notice("Onaylandı. Ders açıldı, velinin kredisi düştü.", "ok") : memo.result === "reddedildi" ? ui.notice("Reddedildi. Velinin kredisi geri döndü.", "ok") : "";
      memo.error = null;
      memo.result = null;
      main.innerHTML = ui.pageHead("Ders talepleri", teacher.name) + flash +
        ui.infoLine("Cevap süresi " + rules.REQUEST_HOURS + " saat. Cevap vermezseniz talep düşer, velinin kredisi geri döner.", " <a href=\"#hoca-musaitlik\">Müsaitlik</a>") +
        "<section class=\"block\"><h2>Cevap bekleyen</h2>" + (pending.length ? "<ul class=\"requests\" data-test=\"bekleyen\">" + pending.map((item) => card(item, true)).join("") + "</ul>" : ui.empty("Bekleyen talep yok", "Veliler müsaitlik saatlerinizden ders isteyince burada görünür.")) + "</section>" +
        (closed.length ? "<section class=\"block\"><h2>Geçmiş</h2><ul class=\"requests\">" + closed.map((item) => card(item, false)).join("") + "</ul></section>" : "") + noticeList;

      function act(fn, ok) {
        return (event) => {
          const id = event.currentTarget.getAttribute(ok === "onaylandi" ? "data-approve" : "data-reject");
          const result = fn(App.store.state(), id, App.store.now());
          if (!result.ok) memo.error = result.reason;
          else {
            App.store.save(result.state);
            memo.result = ok;
          }
          App.router.render();
        };
      }
      main.querySelectorAll("[data-approve]").forEach((button) => button.addEventListener("click", act(rules.approveRequest, "onaylandi")));
      main.querySelectorAll("[data-reject]").forEach((button) => button.addEventListener("click", act(rules.rejectRequest, "reddedildi")));
    },
  });
})();

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  const LABELS = { bekliyor: "Link açılmadı", basarili: "Başarılı", basarisiz: "Başarısız", iade: "İade edildi", "odeme-bekliyor": "Onay bekliyor", onaylandi: "Onaylandı", iptal: "İptal" };
  const memo = { refunded: null, error: null, done: null };
  const ERRORS = { sure: "Bu siparişin 24 saati doldu, sipariş düştü.", durum: "Bu sipariş artık onay beklemiyor.", dolu: "Grup dolu, kayıt yapılamadı.", zaten: "Çocuk bu gruba zaten kayıtlı." };

  App.router.register({
    name: "yonetim-odemeler",
    role: "yonetici",
    title: "Ödemeler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const state = App.store.state();
      const orders = (state.orders || []).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const waiting = orders.filter((order) => order.status === "odeme-bekliyor");
      const head = ui.pageHead("Ödemeler", orders.length + " kayıt") +
        "<p class=\"wait-count\" data-test=\"onay-sayisi\"><strong>" + waiting.length + "</strong> ödeme onay bekliyor</p>" +
        ui.infoLine("Ödeme panelinde ödemeyi görünce 'Ödeme geldi' deyin. Kredi ya da kurs kaydı yalnız bu düğmeyle yüklenir.") +
        ui.infoLine("Demo: İade düğmesi yalnız durumu 'İade edildi' yapar. Kredi ve kurs kaydı değişmez.");
      if (!orders.length) {
        main.setAttribute("data-state", "odemeler:bos");
        main.innerHTML = head + ui.empty("Ödeme kaydı yok", "Veli paket ya da kurs aldığında burada görünür.");
        return;
      }
      main.setAttribute("data-state", memo.error ? "odemeler:hata" : memo.done ? "odemeler:" + memo.done.kind : memo.refunded ? "odemeler:iade" : "odemeler:liste");
      const flash = memo.error ? ui.notice(ERRORS[memo.error] || "Bu ödeme iade edilemez. Yalnız başarılı ödeme iade edilir.", "warn") : memo.done ? ui.notice(memo.done.text, "ok") : memo.refunded ? ui.notice(memo.refunded + " iade edildi.", "ok") : "";
      memo.refunded = null;
      memo.error = null;
      memo.done = null;
      const rows = orders.map((order) => {
        const parent = state.parents.find((item) => item.id === order.parentId);
        return "<tr data-order=\"" + ui.esc(order.id) + "\" data-status=\"" + ui.esc(order.status) + "\"><th scope=\"row\">" + ui.esc(order.id) + "<span class=\"muted small line\">" + ui.esc(ui.shortDate(order.createdAt)) + "</span></th>" +
          "<td data-label=\"Ürün\">" + ui.esc(order.name) + "<span class=\"muted small line\">" + ui.esc(parent ? parent.name || parent.email : "") + "</span></td>" +
          "<td data-label=\"Tutar\">" + ui.money(order.amountKurus) + "</td>" +
          "<td data-label=\"Durum\"><span class=\"badge" + (order.status === "basarili" || order.status === "onaylandi" ? " badge-ok" : order.status === "odeme-bekliyor" ? " badge-wait" : order.status === "bekliyor" ? "" : " badge-full") + "\" data-test=\"odeme-durum\">" + LABELS[order.status] + "</span>" +
          (order.status === "odeme-bekliyor" ? "<span class=\"muted small line\">Son onay " + ui.esc(ui.dateTime(order.holdUntil)) + "</span>" : "") + "</td>" +
          "<td>" + (order.status === "basarili" || order.status === "onaylandi" ? ui.button("İade et", { kind: "ghost", "data-refund": order.id, "aria-label": order.id + " iade et" }) : "") +
          (order.status === "odeme-bekliyor" ? "<span class=\"muted small\">Üstteki kartta onaylayın</span>" : "") + "</td></tr>";
      }).join("");
      const pendingCards = waiting.length
        ? "<section class=\"approve-list\" data-test=\"onay-listesi\"><h2>Onay bekleyenler</h2><ul class=\"approve-cards\">" + waiting.map((order) => {
          const parent = state.parents.find((item) => item.id === order.parentId);
          return "<li class=\"approve-card\" data-pending=\"" + ui.esc(order.id) + "\"><p><strong>" + ui.esc(order.id) + "</strong> · " + ui.esc(order.name) + "</p>" +
            "<p class=\"muted small\">" + ui.esc(parent ? parent.name || parent.email : "") + " · " + ui.money(order.amountKurus) + " · Son onay " + ui.esc(ui.dateTime(order.holdUntil)) + "</p>" +
            "<div class=\"approve\">" + ui.button(order.kind === "kurs" ? "Ödeme geldi, kaydı onayla" : "Ödeme geldi, krediyi yükle", { "data-confirm": order.id, "data-test": "odeme-geldi" }) +
            ui.button("Ödeme gelmedi, iptal et", { kind: "ghost", "data-cancel": order.id, "data-test": "odeme-gelmedi" }) + "</div></li>";
        }).join("") + "</ul></section>"
        : "";
      main.innerHTML = head + flash + pendingCards +
        "<div class=\"table-wrap\"><table class=\"data table-cards\" data-test=\"odemeler\"><thead><tr><th scope=\"col\">Sipariş no</th><th scope=\"col\">Ürün</th><th scope=\"col\">Tutar</th><th scope=\"col\">Durum</th><th scope=\"col\"><span class=\"sr-only\">İşlem</span></th></tr></thead><tbody>" + rows + "</tbody></table></div>";
      main.querySelectorAll("[data-confirm]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-confirm");
          const result = rules.confirmPayment(App.store.state(), id, App.store.now());
          if (!result.ok) memo.error = result.reason;
          else {
            App.store.save(result.state);
            App.store.track("odeme_basarili");
            memo.done = { kind: "onaylandi", text: id + " onaylandı. " + (result.order.kind === "kurs" ? "Kurs kaydı yapıldı." : "Kredi veliye yüklendi.") + " Veliye bildirim düştü." };
          }
          App.router.render();
        });
      });
      main.querySelectorAll("[data-cancel]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-cancel");
          ui.dialog({
            title: "Ödeme gelmedi",
            text: id + " siparişi iptal edilir. Kredi yüklenmez, tutulan yer boşalır. Veliye bildirim düşer.",
            confirmLabel: "İptal et",
            danger: true,
            onConfirm() {
              const result = rules.cancelPayment(App.store.state(), id, App.store.now());
              if (!result.ok) memo.error = result.reason;
              else {
                App.store.save(result.state);
                memo.done = { kind: "iptal", text: id + " iptal edildi." };
              }
              App.router.render();
            },
          });
        });
      });
      main.querySelectorAll("[data-refund]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-refund");
          ui.dialog({
            title: "İade et",
            text: id + " siparişinin durumu 'İade edildi' olur.",
            confirmLabel: "İade et",
            danger: true,
            onConfirm() {
              const result = rules.refundOrder(App.store.state(), id, App.store.now());
              if (!result.ok) memo.error = result.reason;
              else {
                App.store.save(result.state);
                memo.refunded = id;
              }
              App.router.render();
            },
          });
        });
      });
    },
  });
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "oneri-:id",
  role: "genel",
  menu: "kurslar",
  title: "Hocanın önerisi",
  sample(state) {
    return state.offers && state.offers[0] ? state.offers[0].id : "yok";
  },
  render(main, id) {
    const App = globalThis.App;
    const ui = App.ui;
    const rules = App.rules;
    const c = App.courseUi;
    const state = App.store.state();
    const offer = (state.offers || []).find((item) => item.id === id);
    if (!offer) {
      main.setAttribute("data-state", "oneri:bos");
      main.innerHTML = ui.pageHead("Hocanın önerisi") + ui.empty("Öneri bulunamadı", "Bağlantı eski olabilir. Kulübe WhatsApp'tan yazın.", ui.button("Kurslara bak", { href: "#kurslar" }));
      return;
    }
    const lead = (state.leads || []).find((item) => item.id === offer.leadId);
    let body = "";
    let full = false;
    if (offer.kind === "kurs") {
      const group = c.group(state, offer.refId);
      const item = c.product(state, group.productId);
      full = rules.groupSeatsLeft(state, group.id) <= 0;
      body = "<h2>" + ui.esc(item.name) + " kursu</h2><p>Her " + ui.esc(c.groupName(group)) + " · Başlangıç " + ui.esc(c.startDate(group)) + "</p>" + c.facts(item) +
        "<p data-test=\"kontenjan\">Kontenjan " + group.capacity + ", kayıtlı " + group.enrolled + ", boş " + rules.groupSeatsLeft(state, group.id) + "</p>";
    } else {
      const plan = state.plans.find((item) => item.id === offer.refId);
      const value = rules.planValue(plan);
      body = "<h2>" + ui.esc(plan.name) + " paketi</h2><dl class=\"facts\"><div><dt>Fiyat</dt><dd>" + ui.money(plan.priceKurus) + "</dd></div>" +
        "<div><dt>30 günde</dt><dd>" + value.groupLessons + " grup ya da " + value.oneToOneLessons + " bire bir ders</dd></div></dl>";
    }
    main.setAttribute("data-state", full ? "oneri:dolu" : "oneri:hazir");
    main.innerHTML = ui.pageHead("Hocanın önerisi", (lead ? "Merhaba " + lead.name + ". " : "") + "Tanışmada konuştuğumuz öneri aşağıda seçili.") +
      ui.card("<p class=\"tag tag-warn\">Temsili</p>" + body, "offer") +
      (full ? ui.notice("Bu grup doldu. Kulübe yazın, başka grup önerelim.", "warn") : "<div class=\"sticky-submit\">" + ui.button("Onayla ve öde", { id: "offer-accept" }) + "</div>");
    const accept = main.querySelector("#offer-accept");
    if (!accept) return;
    accept.addEventListener("click", () => {
      const me = App.auth.currentParent();
      const ready = Boolean(me && rules.isComplete(App.store.state(), me.id));
      if (offer.kind === "kurs") {
        App.shell.startFlow({ kind: "kurs", groupId: offer.refId, needsLogin: !ready, returnTo: "kurs-kayit-" + offer.refId });
        App.router.go(ready ? "kurs-kayit-" + offer.refId : "giris");
      } else {
        App.shell.startFlow({ kind: "paket", planId: offer.refId, needsLogin: !ready, returnTo: "dersler" });
        App.router.go(ready ? "odeme-" + offer.refId : "giris");
      }
    });
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.groupUi = (function () {
  const App = globalThis.App;

  function catalog() {
    return App.rules.lessonCatalog(App.data, App.store.now());
  }

  function curriculum() {
    return catalog().filter((offer) => offer.type === "mufredat");
  }

  const FILL_MS = 320;

  function bind(root) {
    root.querySelectorAll("[data-offer]").forEach((link) => {
      link.addEventListener("click", (event) => {
        const offer = link.getAttribute("data-offer");
        const draft = App.store.session().applyDraft || {};
        App.store.setSession({ applyFormat: "grup", applyDraft: { offer, slots: draft.offer === offer && Array.isArray(draft.slots) ? draft.slots : [] } });
        if (!link.classList.contains("tap-fill") || App.router.calmMotion()) return;
        event.preventDefault();
        if (link.classList.contains("is-going")) return;
        link.classList.add("is-going");
        globalThis.setTimeout(() => App.router.go(link.getAttribute("href").slice(1)), FILL_MS);
      });
    });
  }

  function lessonCount(offer) {
    return offer.type === "ders" ? offer.lessonsPerMonth + " ders" : "Ayda " + offer.lessonsPerMonth + " ders";
  }

  function groupSize(offer) {
    return "en çok " + offer.maxSize + " çocuk";
  }

  const STEPS = [["Seviye", "ana"], ["Saat", "dersler"], ["Ön başvuru", "basvuru"]];

  function stepBar(current, done) {
    const finished = done || STEPS.map((step, index) => index < current);
    return "<ol class=\"flow-steps\" aria-label=\"Başvuru adımları\">" + STEPS.map(([label, to], index) => {
      if (index === current) return "<li aria-current=\"step\"><span><i>" + (index + 1) + "</i>" + label + "</span></li>";
      if (index < current) return "<li" + (finished[index] ? " class=\"is-done\"" : "") + "><a href=\"#" + to + "\"><i>" + (index + 1) + "</i>" + label + "</a></li>";
      return "<li><span><i>" + (index + 1) + "</i>" + label + "</span></li>";
    }).join("") + "</ol>";
  }

  return { catalog, curriculum, bind, lessonCount, groupSize, stepBar };
})();

globalThis.App.sheet = (function () {
  const CLOSE_MS = 180;

  function bind(dialog, buttons, content) {
    let opener = null;
    const close = () => {
      if (!dialog.open || dialog.classList.contains("is-closing")) return;
      const still = globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
      dialog.classList.add("is-closing");
      setTimeout(() => {
        dialog.classList.remove("is-closing");
        dialog.close();
        if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      }, still ? 0 : CLOSE_MS);
    };
    buttons.forEach((button) => button.addEventListener("click", () => {
      opener = button;
      dialog.innerHTML = content(button);
      dialog.showModal();
    }));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog || event.target.closest("[data-close]")) close();
    });
  }

  return { bind };
})();

globalThis.App.coachCard = (function () {
  const KING = "<svg viewBox=\"0 0 160 200\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M76 48h8v9h9v8h-9v12h-8V65h-9v-8h9zM80 80c7 0 12 4 14 10 17-5 29 4 27 19-2 12-13 20-19 31H58c-6-11-17-19-19-31-2-15 10-24 27-19 2-6 7-10 14-10zM57 145h46l3 9H54zM48 159h64c3 0 5 2 5 5v6H43v-6c0-3 2-5 5-5z\"/></svg>";
  const ARROW = "<svg class=\"coach-arrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 12h13M13 6l6 6-6 6\"/></svg>";
  const CROSS = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M6 6l12 12M18 6L6 18\"/></svg>";

  function photo(coach) {
    return "<span class=\"coach-photo\">" + (coach.photo ? "<img src=\"" + globalThis.App.ui.esc(coach.photo) + "\" alt=\"\" width=\"640\" height=\"800\">" : KING) + "</span>";
  }

  function item(coach, index, open) {
    const ui = globalThis.App.ui;
    const years = globalThis.App.rules.coachFile(coach).facts[0];
    const inner = photo(coach) + "<span class=\"coach-text\"><span class=\"coach-name\">" + ui.esc(coach.name) + "</span> <span class=\"coach-title\">" + ui.esc(coach.title) + "</span>" +
      (years.sample ? "" : " <span class=\"coach-years\">" + ui.esc(years.text) + "</span>") +
      (open && globalThis.App.rules.coachHasDetail(coach) ? " <span class=\"coach-more\">Detayı gör" + ARROW + "</span>" : "") + "</span>";
    return "<li data-test=\"antrenor\">" + (open && globalThis.App.rules.coachHasDetail(coach) ? "<button type=\"button\" class=\"coach\" aria-haspopup=\"dialog\" data-coach=\"" + index + "\">" + inner + "</button>" : "<div class=\"coach\">" + inner + "</div>") + "</li>";
  }

  function cloud(part, tag) {
    return "<" + tag + " class=\"coach-cloud\">" + globalThis.App.ui.esc(part.text) + "</" + tag + ">";
  }

  function detail(coach) {
    const ui = globalThis.App.ui;
    const file = globalThis.App.rules.coachFile(coach);
    const filled = (parts) => parts.filter((part) => !part.sample);
    const row = (name, parts, body) => (parts.length ? "<div class=\"coach-row\"><h3>" + name + "</h3>" + body(parts) + "</div>" : "");
    return "<div class=\"coach-sheet\"><button type=\"button\" class=\"coach-close\" aria-label=\"Kapat\" data-close>" + CROSS + "</button>" +
      "<div class=\"coach-side\"><header>" + photo(coach) + "<div><h2 id=\"coach-dialog-name\">" + ui.esc(coach.name) + "</h2><p class=\"coach-title\">" + ui.esc(coach.title) + "</p></div></header>" +
      "<ul class=\"coach-facts\" aria-label=\"Anahtar bilgiler\">" + filled(file.facts).map((part) => cloud(part, "li")).join("") + "</ul></div>" +
      "<div class=\"coach-body\">" + row("Kısaca", filled([file.line]), (parts) => cloud(parts[0], "p")) +
      row("Başarılar", filled(file.wins), (parts) => "<ul>" + parts.map((part) => cloud(part, "li")).join("") + "</ul>") +
      row("Eğitim", filled([file.education]), (parts) => cloud(parts[0], "p")) + "</div></div>";
  }

  function bind(main, coaches) {
    const dialog = main.querySelector("[data-coach-dialog]");
    if (dialog) globalThis.App.sheet.bind(dialog, main.querySelectorAll("[data-coach]"), (button) => detail(coaches[Number(button.dataset.coach)]));
  }

  return { item, bind };
})();

globalThis.App.router.register({
  name: "antrenorler",
  role: "genel",
  title: "Antrenörler",
  render(main) {
    const App = globalThis.App;
    const coaches = App.rules.shownOnly(App.data.coaches);
    const open = App.data.coachDetails.open;
    main.setAttribute("data-state", "antrenorler");
    main.innerHTML = "<header class=\"page-head mvp-head\"><h1>Antrenörler</h1><p class=\"lead\">Dersleri kulübün antrenörleri verir.</p></header>" +
      "<ul class=\"coaches\">" + coaches.map((coach, index) => App.coachCard.item(coach, index, open)).join("") + "</ul>" +
      (open ? "<dialog class=\"coach-dialog\" aria-labelledby=\"coach-dialog-name\" data-coach-dialog data-test=\"antrenor-detay\"></dialog>" : "") + App.shell.contactBar("Dersleri gör", "#dersler", true);
    App.coachCard.bind(main, coaches);
  },
});

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  const messages = {
    seviye: "Önce seviyeyi seçin.",
    ders: "Önce kursu seçin.",
    gun: "En az bir gün işaretleyin.",
    saat: "En az bir saat işaretleyin ya da uygun saat yok deyin.",
  };

  function option(kind, name, value, title, note, checked) {
    const ui = App.ui;
    return "<label class=\"pick\"><input type=\"" + kind + "\" name=\"" + name + "\" value=\"" + ui.esc(value) + "\"" + (checked ? " checked" : "") + ">" +
      "<span><strong>" + ui.esc(title) + "</strong>" + (note ? " <small>" + ui.esc(note) + "</small>" : "") + "</span></label>";
  }

  function dayList() {
    return "<fieldset class=\"lesson-slots lesson-days\" data-days><legend>Uyan günleri işaretleyin, kulüp saat bulsun</legend>" +
      App.rules.DAY_CHOICES.map((day) => option("checkbox", "slot", day.id, day.label, "", false)).join("") + "</fieldset>";
  }

  function slotCard(slot) {
    const ui = App.ui;
    const first = App.data.home.startShown ? "İlk ders " + ui.dayMonth(slot.firstLesson) : "";
    const state = slot.full ? "Dolu, sıra var" : "Yer var";
    const coach = App.rules.slotCoach(slot, App.rules.draftsOn(globalThis.location));
    return "<label class=\"slot-card\"" + (coach && slot.coachDraft ? " data-coach-draft" : "") + " data-offer=\"" + ui.esc(slot.offer) + "\"><input type=\"checkbox\" name=\"slot\" value=\"" + ui.esc(slot.id) + "\" aria-label=\"" + ui.esc(slot.label + ", " + slot.name + ", " + slot.minAge + "-" + slot.maxAge + " yaş, " + (coach ? coach + ", " : "") + (first ? first + ", " : "") + state) + "\">" +
      "<span><strong>" + ui.esc(slot.start) + "</strong><b>" + ui.esc(slot.name) + "</b><small>" + slot.minAge + "-" + slot.maxAge + " yaş · " + (coach && !slot.full ? "<em class=\"slot-coach\" data-test=\"saat-antrenor\">" + ui.esc(App.rules.shortName(coach)) + "</em>" : ui.esc(state)) + "</small>" + (first ? "<small>" + ui.esc(first) + "</small>" : "") + "</span></label>";
  }

  function coachDraft(days) {
    const drafts = App.rules.draftsOn(globalThis.location);
    const any = days.some((day) => day.slots.some((slot) => slot.coachDraft && App.rules.slotCoach(slot, drafts)));
    return any ? "<p class=\"slot-draft\">" + App.ui.draftTag("Antrenör adları taslak") + "</p>" : "";
  }

  function facts(offer) {
    return offer.minutes + " dakika · " + App.groupUi.groupSize(offer) + " · " + (offer.type === "ders" ? "" : "ayda ") + offer.lessonsPerMonth + " ders";
  }

  const NEWCOMER = "8 yaş ve üstü, ilk kez mi başlıyor? Başlangıç'ı seçin. Uygun grubu antrenör söyler.";

  function durations(offers) {
    const byMinutes = new Map();
    offers.forEach((offer) => byMinutes.set(offer.minutes, (byMinutes.get(offer.minutes) || []).concat(offer.name)));
    return Array.from(byMinutes, ([minutes, names]) => names.join(" ve ") + " " + minutes + " dakika").join(", ");
  }

  function typeSwitch(type) {
    return "<fieldset class=\"lesson-types\"><legend class=\"sr-only\">Ders türü</legend>" +
      option("radio", "type", "mufredat", "Grup dersi", "Ay ay ilerler", type === "mufredat") +
      option("radio", "type", "ders", "Kurs", "Tek konu, 4 ders", type === "ders") + "</fieldset>";
  }

  App.router.register({
    name: "dersler",
    role: "genel",
    title: "Dersler",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const catalog = rules.lessonCatalog(App.data, App.store.now());
      const saved = App.store.session().applyDraft || App.store.session().applyChoice || {};
      const chosen = catalog.find((offer) => offer.id === saved.offer) || null;
      const hasLessons = catalog.some((offer) => offer.type === "ders");
      let type = hasLessons && (chosen ? chosen.type : saved.type) === "ders" ? "ders" : "mufredat";
      let pick = { offer: chosen ? chosen.id : null, slots: Array.isArray(saved.slots) ? saved.slots : [] };
      let filter = chosen && !(saved.all && type === "mufredat") ? chosen.id : "";
      const typeOf = (id) => catalog.find((offer) => offer.id === id).type;
      const offerList = (kind) => "<fieldset class=\"lesson-offers\" data-type=\"" + kind + "\"><legend class=\"sr-only\">" + (kind === "ders" ? "Ders" : "Seviye") + "</legend>" +
        (kind === "ders" ? "" : option("radio", "offer", "", "Hepsi", "", type === kind && !filter)) +
        catalog.filter((offer) => offer.type === kind).map((offer) => option("radio", "offer", offer.id, offer.name, "", offer.id === filter)).join("") + "</fieldset>";
      const days = rules.timetable(catalog);
      main.setAttribute("data-state", "dersler");
      main.innerHTML = App.groupUi.stepBar(1, [Boolean(pick.offer)]) +
        "<form class=\"lesson-pick\" id=\"lesson-form\" novalidate><div class=\"lesson-main\">" + (App.rules.enrollmentOpen(App.data.enrollment, App.store.now()) ? "<h1>Size uygun saati seçin</h1>" : "<h1>Yeni dönem için sıraya yazılın</h1><p class=\"lesson-newcomer\" data-test=\"kayit-kapali\">Kayıt kapalı. Saatinizi seçin, açılınca yazarız.</p>") + "" +
        (hasLessons ? typeSwitch(type) + offerList("mufredat") + offerList("ders") : offerList("mufredat")) +
        "<div class=\"lesson-about\"><p class=\"lesson-facts\" data-test=\"ders-bilgi\"></p><a class=\"lesson-detail-link\" data-detail hidden>İçerik ve ön şart</a></div>" +
        "<p class=\"lesson-newcomer\" data-test=\"yeni-baslayan\">" + ui.esc(NEWCOMER) + "</p>" +
        "<div class=\"timetable\" data-test=\"takvim\" style=\"--days:" + days.length + "\">" + days.map((day) =>
          "<section class=\"timetable-day\" data-test=\"takvim-gun\"><h2>" + ui.esc(day.day) + "</h2>" + day.slots.map(slotCard).join("") + "</section>").join("") + coachDraft(days) + "</div>" + dayList() +
        "<div class=\"lesson-other\"><span data-none>" + option("checkbox", "slot", rules.NO_SLOT, "Bana uygun saat yok", "", false) + "</span>" +
        (App.data.privateLesson.open ? "<a class=\"lesson-solo-link\" href=\"#basvuru\" data-solo>Bire bir ders istiyorum</a>" : "") + "</div>" +
        "<p class=\"lesson-priceline\" data-test=\"fiyat\"><strong data-price-line></strong><small data-price-note></small></p></div>" +
        "<aside class=\"lesson-summary\" aria-label=\"Özet\" data-fixed-bottom><h2>Özet</h2>" +
        "<dl class=\"lesson-rows\"><div><dt data-row=\"name\"></dt><dd data-row=\"minutes\"></dd></div><div><dt>Gün ve saat</dt><dd data-row=\"slot\"></dd></div><div><dt data-row=\"count\"></dt><dd class=\"lesson-total\" data-price></dd></div></dl>" +
        "<p class=\"lesson-chosen\" data-test=\"secim\"></p>" +
        "<p class=\"form-error lesson-error\" role=\"alert\"></p>" +
        ui.button("Devam", { type: "submit" }) +
        "<p class=\"lesson-pay\"></p></aside></form>";

      const form = main.querySelector("#lesson-form");
      const error = main.querySelector(".lesson-error");
      const set = (selector, text) => main.querySelectorAll(selector).forEach((node) => {
        node.textContent = text;
      });

      function paint() {
        const offer = catalog.find((item) => item.id === pick.offer) || null;
        const shown = catalog.find((item) => item.id === filter) || null;
        const picked = rules.pickLesson(catalog, pick);
        const word = type === "ders" ? "Kurs" : "Seviye";
        const byDay = Boolean(shown && shown.days.length);
        main.querySelector(".flow-steps li").classList.toggle("is-done", Boolean(pick.offer));
        const priced = rules.lessonPrice(catalog.filter((item) => item.type === type), pick.offer);
        const detail = main.querySelector("[data-detail]");
        const slotText = !picked.ok ? "" : picked.choice.wish === rules.NO_SLOT ? "Uygun saat yok" : offer.slots.concat(offer.days).filter((item) => picked.choice.slots.indexOf(item.id) !== -1).map((item) => item.label).join(", ");
        const turn = (node, on) => {
          node.hidden = !on;
          node.querySelectorAll("input").forEach((input) => {
            input.disabled = !on;
          });
        };
        main.querySelectorAll("[data-type]").forEach((list) => turn(list, list.getAttribute("data-type") === type));
        main.querySelectorAll(".slot-card").forEach((card) => {
          const owner = card.getAttribute("data-offer");
          turn(card, filter ? owner === filter : type === "mufredat" && typeOf(owner) === type);
        });
        main.querySelectorAll(".timetable-day").forEach((day) => {
          day.hidden = !day.querySelector(".slot-card:not([hidden])");
        });
        const draftNote = main.querySelector(".slot-draft");
        if (draftNote) draftNote.hidden = !main.querySelector("[data-coach-draft]:not([hidden])");
        turn(main.querySelector("[data-days]"), byDay);
        turn(main.querySelector("[data-none]"), !byDay && (type === "mufredat" || Boolean(shown)));
        form.querySelectorAll("[name=slot]").forEach((input) => {
          input.checked = pick.slots.indexOf(input.value) !== -1 && !input.disabled;
        });
        detail.hidden = !(shown && shown.hasDetail);
        if (!detail.hidden) detail.setAttribute("href", "#dersler/" + shown.id);
        set("[data-test=ders-bilgi]", shown ? shown.minAge + "-" + shown.maxAge + " yaş · " + facts(shown) : type === "ders" ? "Günleri görmek için kurs seçin." : "Uyan saatlerin hepsini işaretleyin.");
        set("[data-price]", priced ? ui.money(priced.monthlyKurus) : "");
        const monthly = Boolean(priced) && priced.type !== "ders";
        const count = priced ? (monthly ? "Ayda " + priced.lessonsPerMonth + " canlı ders" : App.groupUi.lessonCount(priced)) : "Ücret";
        const span = monthly ? (offer || shown ? (offer || shown).minutes + " dakika" : durations(catalog.filter((item) => item.type === type))) : "";
        set("[data-price-line]", priced ? count + ", " + ui.money(priced.monthlyKurus) : "");
        set("[data-price-note]", (span ? span + ". " : "") + "Şimdi ödeme yok.");
        set(".lesson-pay", (span && !offer ? span + ". " : "") + "Şimdi ödeme yok.");
        const start = catalog.find((item) => item.applyLevel === "hic" && item.type === "mufredat");
        main.querySelector(".lesson-newcomer").hidden = !(type === "mufredat" && start && (!filter || filter === start.id));
        set("[data-row=name]", offer ? offer.name : word);
        set("[data-row=minutes]", offer ? offer.minutes + " dakika" : "Seçilmedi");
        set("[data-row=slot]", slotText || "Seçilmedi");
        set("[data-row=count]", count);
        set("[data-test=secim]", slotText ? offer.name + " · " + slotText : (byDay ? "Gün" : "Saat") + " seçilmedi");
      }

      form.addEventListener("change", (event) => {
        if (event.target.name === "type") {
          type = event.target.value;
          pick = { offer: null, slots: [] };
          filter = "";
          form.querySelectorAll("[name=offer]").forEach((input) => {
            input.checked = type === "mufredat" && input.value === "";
          });
        }
        if (event.target.name === "offer") {
          filter = event.target.value;
          pick = rules.pickOffer(catalog, pick, filter);
        }
        if (event.target.name === "slot") pick = rules.pickSlot(catalog, pick, event.target.value, event.target.checked);
        error.textContent = "";
        App.store.setSession({ planOffer: null, applyDraft: { type, offer: pick.offer, slots: pick.slots, all: !filter } });
        paint();
      });

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = rules.pickLesson(catalog, pick);
        if (!result.ok) {
          error.textContent = messages[result.errors[0] === "seviye" && type === "ders" ? "ders" : result.errors[0]];
          return;
        }
        App.store.setSession({ applyFormat: "grup", applyDraft: null, applyChoice: { offer: result.choice.offer, slots: result.choice.slots } });
        App.router.go("basvuru");
      });

      main.querySelectorAll("[data-solo]").forEach((link) => {
        link.addEventListener("click", () => {
          App.store.setSession({ applyFormat: "birebir", applyDraft: null, applyChoice: null });
        });
      });

      paint();
    },
  });
})();

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;
  function list(items) {
    return "<ul class=\"lesson-list\">" + items.map((item) => "<li>" + App.ui.esc(item) + "</li>").join("") + "</ul>";
  }

  function row(name, value) {
    return "<div><dt>" + name + "</dt><dd>" + App.ui.esc(value) + "</dd></div>";
  }

  App.router.register({
    name: "dersler/:id",
    role: "genel",
    title: "Kurs içeriği",
    sample: () => App.rules.shownOnly(App.data.lessonOffers).filter((offer) => offer.detail).map((offer) => offer.id)[0] || null,
    render(main, id) {
      const ui = App.ui;
      const found = App.rules.lessonDetail(App.data, id, App.store.now());
      if (!found) {
        globalThis.location.replace("#dersler");
        return;
      }
      const lesson = found.lesson;
      const detail = found.detail;
      main.setAttribute("data-state", "dersler:icerik");
      main.innerHTML = "<article class=\"lesson-detail\"><p class=\"back\"><a class=\"lesson-detail-link\" href=\"#dersler\">Derslere dön</a></p>" +
        "<header><p class=\"lesson-kind\">Kurs · tek konu, 1 ay</p><h1>" + ui.esc(lesson.name) + "</h1><p class=\"lead\">" + ui.esc(detail.who) + "</p>" + (detail.term ? "<p class=\"lesson-facts\">" + ui.esc(detail.term) + "</p>" : "") + "</header>" +
        "<dl class=\"lesson-table\" data-test=\"ders-kunye\">" + row("Yaş", lesson.minAge + "-" + lesson.maxAge) + row("Süre", lesson.lessonsPerMonth + " ders, " + lesson.minutes + " dakika") +
        row("Grup", App.groupUi.groupSize(lesson)) + row("İlk ders", found.firstLesson ? ui.dayMonth(found.firstLesson) : "Kulüp saat bulunca belli olur") + row("Antrenör", found.coach) + row("Fiyat", ui.money(lesson.monthlyKurus)) + "</dl>" +
        "<section><h2>Önce bilmesi gerekenler</h2><p>Çocuğunuz:</p><div data-test=\"on-sart\">" + list(detail.before) + "</div><p class=\"lesson-facts\">Emin değilseniz <a class=\"lesson-detail-link\" href=\"#seviye\">seviye testine girin</a>.</p></section>" +
        "<section><h2>Dört derste ne var?</h2><ol class=\"lesson-topics\" data-test=\"konular\">" + detail.topics.map((topic) => "<li><strong>" + ui.esc(topic.title) + "</strong><span>" + ui.esc(topic.text) + "</span></li>").join("") + "</ol></section>" +
        "<section class=\"lesson-example\"><h2>Dersten bir örnek</h2>" + App.board.example(detail.example) + "</section>" +
        "<section><h2>Bu kursun sonunda</h2><p>Çocuğunuz:</p>" + list(detail.outcomes) + "</section>" +
        (detail.needs ? "<section><h2>Evde gerekenler</h2>" + list(detail.needs) + "</section>" : "") +
        (detail.note ? "<p class=\"lesson-note\" data-test=\"ders-notu\">" + ui.esc(detail.note) + "</p>" : "") +
        "<p class=\"lesson-note\" data-test=\"mufredat-notu\">Grup dersine devam ediyorsanız bu konu orada var. Ayrıca almanız gerekmez." + (detail.withCurriculum ? " " + ui.esc(detail.withCurriculum) : "") + "</p>" +
        "<div class=\"actions\">" + ui.button("Bu kursu seç", { href: "#dersler", "data-test": "dersi-sec" }) + "</div></article>";
      main.querySelector("[data-test=dersi-sec]").addEventListener("click", () => {
        const session = App.store.session();
        const now = session.applyDraft || session.applyChoice || {};
        App.store.setSession({ applyDraft: { type: lesson.type, offer: lesson.id, slots: now.offer === lesson.id ? now.slots : [] } });
      });
    },
  });
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.planUi = (function () {
  const App = globalThis.App;

  function chapter(item, index) {
    const ui = App.ui;
    const when = item.from === item.to ? item.from + ". ay" : item.from + ". ve " + item.to + ". ay";
    return "<details class=\"plan-chapter\" data-test=\"bolum\"" + (index === 0 ? " open" : "") + "><summary><span><small>" + when + " · " + item.lessons.length + " ders</small>" + item.no + ". " + ui.esc(item.title) + "</span></summary>" +
      "<ol class=\"lesson-list\">" + item.lessons.map((lesson) => "<li>" + ui.esc(lesson) + "</li>").join("") + "</ol>" +
      "<p class=\"lesson-note\"><strong>Sonunda çocuğunuz:</strong> " + ui.esc(item.goal) + "</p>" +
      "<h3>Bu bölümden bir örnek</h3>" + App.board.example(item.example) + "</details>";
  }

  function outcomes(items) {
    return "<dl class=\"plan-outcomes\" data-test=\"ay-sonu\">" + items.map((item) => "<div><dt>" + item.months + " ay sonunda</dt><dd>" + App.ui.esc(item.text) + "</dd></div>").join("") + "</dl>";
  }

  function packBox(box) {
    const money = App.prices.money;
    return "<li class=\"pack-box\" data-test=\"sure\"><img src=\"img/piyon/karakter/" + App.data.packages.art[box.months] + ".png\" alt=\"\" loading=\"lazy\"><h3>" + box.months + " ay</h3><p class=\"pack-count\">" + box.lessons + " ders</p>" +
      "<p class=\"pack-price\">" + money(box.total) + "</p><p>Ayda " + money(box.monthly === null ? box.total : box.monthly) + "</p>" + (box.saved > 0 ? "<p class=\"pack-saved\">" + money(box.saved) + " daha az</p>" : "") +
      "<p class=\"pack-goal\"><b>Sonunda:</b> " + App.ui.esc(box.outcome) + "</p></li>";
  }

  function privateCard() {
    const ui = App.ui;
    if (!App.data.privateLesson.open) return "";
    const price = App.data.packages.privatePriceApproved ? "<p class=\"pack-price\">Ayda " + App.prices.money(App.prices.total("birebir", 4)) + "</p>" : "";
    return "<article class=\"pack-card\" data-test=\"birebir-karti\"><h3>Bire bir ders</h3><p>Konu ve hız çocuğa göre. Gün ve saat antrenörle seçilir.</p>" + price +
      ui.button("Bire bir ders istiyorum", { href: "#basvuru", kind: "ghost", "data-private": "" }) + "</article>";
  }

  function packages(offer, outcomes) {
    const ui = App.ui;
    const settings = App.data.packages;
    if (!settings.open) return "";
    const boxes = App.rules.packBoxes(settings, App.prices, { type: offer.type, format: "grup" }, outcomes);
    return "<section data-test=\"paketler\"><h2>Grup dersi paketleri</h2><p>En çok " + offer.maxSize + " çocuk, aynı seviye. Her hafta aynı gün ve saat, ayda " + offer.lessonsPerMonth + " ders. Hepsi tek ödeme.</p>" +
      "<ul class=\"pack-boxes\">" + boxes.map(packBox).join("") + "</ul>" +
      "<div class=\"actions\">" + ui.button("Saatleri gör", { href: "#dersler", "data-offer": offer.id }) + "</div>" + privateCard() + "</section>";
  }

  function render(main, top) {
    const ui = App.ui;
    const offers = App.groupUi.curriculum();
    const offer = App.rules.planOffer(offers, App.store.session());
    const level = App.data.groupLevels.find((item) => item.applyLevel === offer.applyLevel);
    const path = App.rules.curriculumPath(App.data.curriculum, App.data.curriculumPlan, level);
    main.setAttribute("data-state", "mufredat:ayrinti");
    main.innerHTML = "<div class=\"lesson-detail\"><header class=\"page-head mvp-head plan-head\"><h1>Müfredat</h1><p class=\"lead\">Her çocuk kendi seviyesinden başlar.</p></header>" +
      top +
      "<fieldset class=\"lesson-offers\"><legend class=\"lesson-facts\">Çocuğunuz satrançta nerede?</legend>" +
      offers.map((item) => "<label class=\"pick\"><input type=\"radio\" name=\"plan\" value=\"" + ui.esc(item.id) + "\"" + (item.id === offer.id ? " checked" : "") + "><span><strong>" + ui.esc(item.name) + "</strong> <small>" + item.minAge + "-" + item.maxAge + " yaş</small></span></label>").join("") + "</fieldset>" +
      "<p data-test=\"baslangic\">" + ui.esc(level.who) + ". <strong>" + level.startChapter + ". bölümden başlar.</strong> Ayda " + offer.lessonsPerMonth + " ders, her ders " + offer.minutes + " dakika.</p>" +
      "<div class=\"actions\">" + ui.button("Saatlerini gör", { href: "#dersler", "data-offer": offer.id }) + "</div>" +
      "<section><h2>Kaç ayda nereye gelir?</h2>" + outcomes(path.outcomes) + "<p class=\"lesson-facts\">Bunlar programın hedefi. Hız çocuğa göre değişir.</p></section>" + packages(offer, path.outcomes) +
      "<section><h2>Bölümler</h2>" + path.chapters.map(chapter).join("") + "</section>" +
      "<section><h2>Sonraki bölümler</h2><ol class=\"lesson-list\" start=\"" + path.later[0].no + "\" data-test=\"sonraki\">" + path.later.map((item) => "<li>" + ui.esc(item.title) + "</li>").join("") + "</ol></section></div>" +
      App.shell.contactBar("Ön başvuru yap", "#dersler", false, offer.id);
    App.groupUi.bind(main);
    main.querySelectorAll("[data-private]").forEach((link) => {
      link.addEventListener("click", () => {
        App.store.setSession({ applyFormat: "birebir", applyDraft: null, applyChoice: null });
      });
    });
    main.querySelector("fieldset").addEventListener("change", (event) => {
      App.store.setSession({ planOffer: event.target.value });
      render(main, top);
      main.querySelector("[name=plan]:checked").focus({ preventScroll: true });
    });
  }

  return { render };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.roadUi = (function () {
  const App = globalThis.App;
  const PIECE = "img/piyon/karakter/";
  const ARROW = { back: "M15 5l-7 7 7 7", on: "M9 5l7 7-7 7" };
  const CROSS = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M6 6l12 12M18 6L6 18\"/></svg>";
  const DOWN = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 5v13M6 12l6 6 6-6\"/></svg>";
  const TICK = "<svg class=\"road-tick\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg>";
  const SAMPLES = 10;
  const LINE = 0.62;

  const bend = (at) => 50 + 30 * Math.sin(at * Math.PI / 2);

  function strip(at, last) {
    const points = Array.from({ length: (last ? SAMPLES / 2 : SAMPLES) + 1 }, (item, index) => bend(at - 0.5 + index / SAMPLES).toFixed(1) + " " + (index * 100 / SAMPLES)).join(" L");
    const line = (name) => "<svg class=\"road-strip" + name + "\" viewBox=\"0 0 100 100\" preserveAspectRatio=\"none\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M" + points + "\"/><path d=\"M" + points + "\"/></svg>";
    return line("") + line(" is-walked");
  }

  const place = (at) => " style=\"--at:" + bend(at).toFixed(1) + "%\"";

  function stop(item, at) {
    const ui = App.ui;
    return "<li class=\"road-row\" data-stop=\"" + item.no + "\"" + place(at) + ">" + strip(at) +
      "<button type=\"button\" class=\"road-stop\" aria-haspopup=\"dialog\" data-open=\"" + item.no + "\" data-test=\"durak\">" +
      "<span class=\"road-dot\"><span class=\"sr-only\">Seviye </span><span class=\"road-no\">" + item.no + "</span>" + TICK + "</span>" +
      "<span class=\"road-text\"><strong>" + ui.esc(item.name) + "</strong> <span class=\"road-tags\">" + ui.esc(item.lessons ? item.tags.join(" · ") : "") + "</span><span class=\"road-skip\">" + item.no + ". seviye · Biliyor</span></span></button></li>";
  }

  function team(road, item) {
    const joined = road.milestones.filter((one) => one.after <= item.after).map((one) => one.art);
    return "<span class=\"road-team\" data-test=\"takim\">" + ["piyon"].concat(joined).map((art) => "<img src=\"" + PIECE + art + ".png\" alt=\"\" width=\"60\" height=\"60\" loading=\"lazy\">").join("") + "</span>";
  }

  function milestone(road, item, at) {
    const ui = App.ui;
    const last = item.after === road.stops.length;
    return "<li class=\"road-row road-prize\" data-after=\"" + item.after + "\"" + place(at) + " data-test=\"kilometre-tasi\">" + strip(at, last) +
      "<img src=\"" + PIECE + item.art + ".png\" alt=\"\" width=\"120\" height=\"120\" loading=\"lazy\">" +
      "<p class=\"road-text\"><small>" + item.after + ". seviyenin sonunda</small> <strong>" + ui.esc(item.name) + TICK + "</strong> <span>" + ui.esc(item.text) + "</span>" + team(road, item) + "</p></li>";
  }

  function hardness(road, item) {
    const level = road.courses.indexOf(item) + 1;
    return "<span class=\"road-hard\" role=\"img\" aria-label=\"Zorluk: " + road.courses.length + " üzerinden " + level + "\">" + road.courses.map((one, index) => "<i" + (index < level ? " class=\"is-on\"" : "") + "></i>").join("") + "</span>";
  }

  function course(item, road, start) {
    const ui = App.ui;
    const first = road.courses[0] === item;
    let at = start;
    const rows = road.stops.filter((stopItem) => stopItem.no >= item.from && stopItem.no <= item.to).map((stopItem) => {
      const prize = road.milestones.find((one) => one.after === stopItem.no);
      return stop(stopItem, at++) + (prize ? milestone(road, prize, at++) : "");
    }).join("");
    const lessons = road.stops.reduce((sum, stopItem) => sum + (stopItem.no >= item.from && stopItem.no <= item.to ? stopItem.lessons : 0), 0);
    return { next: at, html: "<section class=\"road-course\" data-tone=\"" + item.tone + "\" data-test=\"kurs\"><header class=\"road-sign\"><p>Seviye " + item.from + "-" + item.to + (lessons ? " · yaklaşık " + lessons + " ders" : "") + "</p>" + hardness(road, item) + "<h2>" + ui.esc(item.name) + "</h2><p class=\"road-adds\">" + (first ? "" : "<b>Üstüne ekler:</b> ") + ui.esc(item.adds) + "</p></header>" +
      "<ol class=\"road-rows\">" + rows + "</ol></section>" };
  }

  function map(road) {
    let at = 0;
    return "<div class=\"road\" data-test=\"yol\">" + road.courses.map((item) => {
      const part = course(item, road, at);
      at = part.next;
      return part.html;
    }).join("") + "<span class=\"road-walker\" aria-hidden=\"true\" data-test=\"yuruyen\"><img src=\"" + PIECE + "piyon.png\" alt=\"\" width=\"96\" height=\"96\"></span></div>";
  }

  function step(road, no, way) {
    const near = road.stops.find((item) => item.no === no);
    if (!near) return "<span></span>";
    return "<button type=\"button\" class=\"road-step is-" + way + "\" data-go=\"" + no + "\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"" + ARROW[way] + "\"/></svg><span><span class=\"sr-only\">" + (way === "on" ? "Sonraki" : "Önceki") + " seviye: </span>" + App.ui.esc(near.name) + "</span></button>";
  }

  function detail(road, no) {
    const ui = App.ui;
    const item = road.stops.find((one) => one.no === no);
    const tone = road.courses.find((one) => no >= one.from && no <= one.to);
    return "<div class=\"coach-sheet road-sheet" + (item.example ? " has-board" : "") + "\" data-tone=\"" + tone.tone + "\"><button type=\"button\" class=\"coach-close\" aria-label=\"Kapat\" data-close>" + CROSS + "</button>" +
      "<div class=\"road-info\"><p class=\"road-where\"><span class=\"road-dot\" aria-hidden=\"true\">" + no + "</span>" + no + ". seviye · " + ui.esc(tone.name) + "</p><h2 id=\"road-dialog-name\" tabindex=\"-1\">" + ui.esc(item.title) + "</h2>" +
      "<p class=\"road-out\"><span>" + (item.goal ? "Sonunda" : tone.to + ". seviyenin sonunda") + "</span> " + ui.esc(item.goal || tone.goal) + "</p>" +
      (item.topics.length ? "<h3>Konular" + (item.lessons ? " <small>" + item.lessons + " ders</small>" : "") + "</h3><ul class=\"road-topics\" data-test=\"durak-konular\">" + item.topics.map((topic) => "<li>" + ui.esc(topic) + "</li>").join("") + "</ul>" : "") +
      (item.terms ? "<ul class=\"road-terms\">" + item.terms.map((term) => "<li>" + ui.esc(term) + "</li>").join("") + "</ul>" : "") + "</div>" +
      (item.example ? "<div class=\"road-try\"><h3>Bir örnek soru</h3>" + App.board.example(item.example) + "</div>" : "") +
      "<nav class=\"road-steps\" aria-label=\"Seviyeler arası\">" + step(road, no - 1, "back") + step(road, no + 1, "on") + "</nav></div>";
  }

  function picker(offers, chosen) {
    const ui = App.ui;
    return "<fieldset class=\"road-start\"><legend>Çocuğunuz satrançta nerede?</legend><div>" + offers.map((offer) => {
      const level = App.data.groupLevels.find((item) => item.applyLevel === offer.applyLevel);
      return "<label class=\"pick\"><input type=\"radio\" name=\"plan\" value=\"" + ui.esc(offer.id) + "\"" + (offer.id === chosen.id ? " checked" : "") + "><span>" + ui.esc(level.answer) + "</span></label>";
    }).join("") + "</div><p data-road-answer aria-live=\"polite\" data-test=\"baslangic\"></p></fieldset>";
  }

  function jump(main) {
    const target = main.querySelector(".is-start .road-stop");
    const box = target.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + box.top + box.height / 2 - window.innerHeight * (LINE - 0.04), behavior: App.router.calmMotion() ? "auto" : "smooth" });
    return target;
  }

  function stand(main, offer) {
    const ui = App.ui;
    const level = App.data.groupLevels.find((item) => item.applyLevel === offer.applyLevel);
    main.querySelector("[data-road-answer]").innerHTML = "<button type=\"button\" class=\"road-jump\">" + level.startChapter + ". seviyeden başlar" + DOWN + "</button> " +
      "<a class=\"road-hours\" href=\"#dersler\" data-offer=\"" + ui.esc(offer.id) + "\">Ders saatlerini gör</a>";
    main.querySelectorAll("[data-stop]").forEach((row) => {
      const no = Number(row.dataset.stop);
      row.classList.toggle("is-known", no < level.startChapter);
      row.style.setProperty("--wait", no * 110 + "ms");
      row.classList.toggle("is-start", no === level.startChapter);
      row.querySelectorAll(".road-here").forEach((mark) => mark.remove());
      const dot = row.querySelector(".road-dot");
      if (no === level.startChapter) dot.insertAdjacentHTML("beforeend", "<span class=\"road-here\">Buradan başlar</span>");
    });
    main.querySelectorAll(".road-prize").forEach((row) => row.classList.toggle("is-known", Number(row.dataset.after) < level.startChapter));
    main.querySelector(".road-jump").addEventListener("click", () => jump(main).focus({ preventScroll: true }));
    const bar = main.querySelector(".page-bar .btn-primary");
    if (bar) bar.setAttribute("data-offer", offer.id);
    App.groupUi.bind(main.querySelector("[data-road-answer]"));
  }

  function walk(main) {
    const road = main.querySelector(".road");
    const rows = Array.from(road.querySelectorAll(".road-row"));
    const walker = road.querySelector(".road-walker");
    const calm = App.router.calmMotion();
    let stood = null;
    let waiting = false;

    function reachedRow() {
      const page = document.documentElement;
      const left = page.scrollHeight - window.innerHeight - window.scrollY;
      const line = Math.max(window.innerHeight * LINE, window.innerHeight - left);
      const start = rows.findIndex((row) => row.classList.contains("is-start"));
      const passed = calm ? 0 : rows.filter((row) => row.getBoundingClientRect().top + row.offsetHeight / 2 <= line).length - 1;
      return Math.max(start, passed);
    }

    function place() {
      waiting = false;
      if (!road.isConnected) return;
      const now = reachedRow();
      if (!calm) rows.forEach((row, index) => row.classList.toggle("is-reached", index <= now));
      const row = rows.slice(0, now + 1).reverse().find((one) => one.dataset.stop);
      const dot = row.querySelector(".road-dot");
      const box = dot.getBoundingClientRect();
      const base = road.getBoundingClientRect();
      walker.style.transform = "translate(" + Math.round(box.left + box.width / 2 - base.left) + "px, " + Math.round(box.top + box.height / 2 - dot.offsetHeight / 2 - base.top) + "px)";
      if (stood && stood !== row && !calm) {
        walker.classList.remove("is-hopping");
        void walker.offsetWidth;
        walker.classList.add("is-hopping");
      }
      stood = row;
    }

    function later() {
      if (!road.isConnected) {
        window.removeEventListener("scroll", later);
        return;
      }
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(place);
    }

    if (!calm) {
      road.classList.add("is-walking");
      window.addEventListener("scroll", later, { passive: true });
    }
    new ResizeObserver(later).observe(road);
    place();
    return place;
  }

  function render(main) {
    const ui = App.ui;
    const plan = App.data.curriculum;
    const road = App.rules.curriculumRoad(plan, App.data.curriculumPlan);
    const offers = App.groupUi.curriculum();
    const offer = App.rules.planOffer(offers, App.store.session());
    main.setAttribute("data-state", "mufredat");
    main.innerHTML = "<header class=\"page-head mvp-head plan-head\">" + ui.sampleHead("<h1>Müfredat</h1>", plan.approved) + "</header>" +
      picker(offers, offer) + "<p class=\"road-tip\">Konular için bir seviyeye dokunun. Başlama yerini tanışmada antrenörle netleştirirsiniz.</p>" + map(road) +
      "<dialog class=\"coach-dialog\" aria-labelledby=\"road-dialog-name\" data-road-dialog data-test=\"durak-detay\"></dialog>" +
      App.shell.contactBar("Ön başvuru yap", "#dersler", false, offer.id);
    stand(main, offer);
    const place = walk(main);
    const start = main.querySelector(".road-start");
    let tapped = false;
    App.groupUi.bind(main.querySelector(".page-bar"));
    start.addEventListener("pointerdown", () => { tapped = true; });
    start.addEventListener("keydown", () => { tapped = false; });
    start.addEventListener("change", (event) => {
      App.store.setSession({ planOffer: event.target.value });
      stand(main, offers.find((item) => item.id === event.target.value));
      main.querySelector(".road").classList.add("is-chosen");
      place();
      if (tapped) jump(main);
    });
    const dialog = main.querySelector("[data-road-dialog]");
    App.sheet.bind(dialog, main.querySelectorAll("[data-open]"), (button) => detail(road, Number(button.dataset.open)));
    dialog.addEventListener("click", (event) => {
      const go = event.target.closest("[data-go]");
      if (!go) return;
      dialog.innerHTML = detail(road, Number(go.dataset.go));
      dialog.querySelector(".road-sheet").classList.add("is-turned");
      dialog.querySelector("h2").focus({ preventScroll: true });
    });
  }

  return { render };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "mufredat",
  role: "genel",
  title: "Müfredat",
  render(main) {
    const App = globalThis.App;
    const ui = App.ui;
    const plan = App.data.curriculum;
    const stages = "<ol class=\"plan-stages\" data-test=\"mufredat-basamak\">" + plan.stages.map((stage, index) =>
      "<li><span class=\"plan-stage-no\">" + (index + 1) + ". basamak</span><h2>" + ui.esc(stage.title) + "</h2><p>" + ui.esc(stage.learns) + "</p><p class=\"plan-out\"><span>Hedef</span><strong>" + ui.esc(stage.goal) + "</strong></p></li>").join("") + "</ol>" +
      "<ul class=\"plan-notes\" data-test=\"mufredat-notlar\">" + plan.notes.map((note) => "<li>" + ui.esc(note) + "</li>").join("") + "</ul>";
    const steps = plan.steps.map((step, index) =>
      "<li><i aria-hidden=\"true\">" + (index + 1) + "</i><strong>" + ui.esc(step.title) + "</strong><span>" + ui.esc(step.text) + "</span></li>").join("");
    const top = stages + "<h2 class=\"plan-title\">Nasıl ilerler?</h2><ol class=\"plan-steps\" data-test=\"mufredat-adim\">" + steps + "</ol>";
    if (App.data.curriculumPlan.open) {
      App.planUi.render(main, top);
      return;
    }
    App.roadUi.render(main);
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.homeParts = (function () {
  const App = globalThis.App;
  const IDLE_MS = 6000;
  const NUDGE_LIMIT = 2;
  const STEP_MS = 2600;
  const calm = globalThis.matchMedia ? globalThis.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };

  const SHAPES = {
    kalkan: "<path d=\"M60 7 105 21v41c0 27-20 43-45 52C35 105 15 89 15 62V21z\"/><path class=\"honor-line\" d=\"M60 17 96 28v34c0 21-15 33-36 41-21-8-36-20-36-41V28z\"/>",
    altigen: "<path d=\"M60 6 107 33v54L60 114 13 87V33z\"/><path class=\"honor-line\" d=\"M60 17 97 39v42l-37 22-37-22V39z\"/>",
    madalya: "<path class=\"honor-ribbon\" d=\"M34 74 22 114l19-7 11 10 8-28 8 28 11-10 19 7-12-40z\"/><circle cx=\"60\" cy=\"52\" r=\"46\"/><circle class=\"honor-line\" cx=\"60\" cy=\"52\" r=\"37\"/>",
    yildiz: "<path d=\"m60 5 14 12 18-4 7 17 18 7-4 18 10 14-14 13 1 18-18 5-9 16-18-5-17 7-13-13-19-1-2-18-13-13 9-16-4-18 17-8 6-18 19 3z\"/><circle class=\"honor-line\" cx=\"60\" cy=\"61\" r=\"37\"/>",
  };

  const TRUST_ICONS = {
    tesis: "<path d=\"M3 21h18M5 21V9l7-5 7 5v12M9.5 21v-6h5v6M9.5 11h5\"/>",
    belge: "<path d=\"M6 3h12v11H6zM9 7h6M9 10h4\"/><circle cx=\"12\" cy=\"16.5\" r=\"2.7\"/><path d=\"m10.4 18.8-.9 3.2 2.5-1.3 2.5 1.3-.9-3.2\"/>",
    milli: "<path d=\"m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.5l-5.4 3.1 1.2-6.1-4.5-4.2 6.1-.7z\"/>",
    lig: "<path d=\"M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.3 5 3.8 5.3M17 6h3.5c0 3-1.3 5-3.8 5.3M12 15v4M8 20.5h8\"/>",
    tac: "<path d=\"M4 18 2.8 7.5 8 11l4-7 4 7 5.2-3.5L20 18zM4.5 21h15\"/>",
  };

  const HAND = "<svg class=\"how-hand\" viewBox=\"0 0 40 48\"><path d=\"M14 24V8a4 4 0 0 1 8 0v13l10 3c4 1 5 4 4 8l-2 8c-1 4-4 6-8 6h-5c-4 0-6-1-8-4L4 31c-2-3 2-6 5-4z\"/></svg>";

  const SCENES = [
    "<svg viewBox=\"0 0 120 120\"><rect class=\"how-phone\" x=\"32\" y=\"10\" width=\"56\" height=\"100\" rx=\"10\"/><rect class=\"how-line\" x=\"41\" y=\"25\" width=\"38\" height=\"9\" rx=\"3\"/><rect class=\"how-line\" x=\"41\" y=\"40\" width=\"38\" height=\"9\" rx=\"3\"/><rect class=\"how-line\" x=\"41\" y=\"55\" width=\"24\" height=\"9\" rx=\"3\"/><rect class=\"how-send\" x=\"41\" y=\"76\" width=\"38\" height=\"16\" rx=\"5\"/></svg>" + HAND,
    "<img src=\"img/ders/antrenor-sevinc.webp\" alt=\"\" width=\"240\" height=\"240\" loading=\"lazy\"><b class=\"how-cloud\">Merhaba!</b>",
    "<svg class=\"how-board\" viewBox=\"0 0 80 80\"><path class=\"how-dark\" d=\"M0 0h20v20H0zM40 0h20v20H40zM20 20h20v20H20zM60 20h20v20H60zM0 40h20v20H0zM40 40h20v20H40zM20 60h20v20H20zM60 60h20v20H60z\"/><use class=\"how-piece\" href=\"#sym-rook\" x=\"0\" y=\"1\" width=\"20\" height=\"20\"/></svg><img src=\"img/ders/gozluklu-sevinc.webp\" alt=\"\" width=\"240\" height=\"240\" loading=\"lazy\">",
  ];

  const WEEK_ART = [
    "<svg viewBox=\"0 0 40 40\"><rect class=\"week-edge\" x=\"2\" y=\"2\" width=\"36\" height=\"36\" rx=\"5\"/><path class=\"week-dark\" d=\"M6 6h7v7H6zM20 6h7v7h-7zM13 13h7v7h-7zM27 13h7v7h-7zM6 20h7v7H6zM20 20h7v7h-7zM13 27h7v7h-7zM27 27h7v7h-7z\"/></svg>",
  ].concat(["piyon", "kale", "fil"].map((name) => "<img src=\"img/hafta/" + name + ".webp\" alt=\"\" loading=\"lazy\">"));

  const icon = (path) => "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + path + "</svg>";

  function club() {
    const ui = App.ui;
    const data = App.data.club;
    const proof = App.rules.proof(data, App.rules.draftsOn(globalThis.location));
    const badges = data.counters.filter((item) => item.approved).map((item) =>
      "<li class=\"honor is-" + item.badge + "\"><span class=\"honor-art\"><svg viewBox=\"0 0 120 120\" aria-hidden=\"true\" focusable=\"false\">" + SHAPES[item.badge] + "<use class=\"honor-piece\" href=\"#sym-" + item.piece + "\" x=\"47\" y=\"19\" width=\"26\" height=\"26\"/></svg>" +
      "<strong>" + ui.esc(item.value) + "</strong></span> <span class=\"honor-label\">" + ui.esc(item.label) + "</span></li>").join("");
    const lines = App.rules.trustLines(data).map((line, index) => "<li>" + icon(TRUST_ICONS[data.trustIcons[index]]) + "<span>" + ui.esc(line) + "</span></li>").join("");
    return "<section class=\"card home-club\" data-test=\"kulup\"><h2>" + ui.esc(data.headline) + "</h2><ul class=\"honors\" data-test=\"kulup-sayilari\">" + badges + "</ul>" +
      "<ul class=\"trust-list\" data-test=\"guven\">" + lines + "</ul>" +
      (proof.wins.length ? "<ul class=\"mvp-ticks\" data-test=\"basarilar\">" + proof.wins.map((line) => "<li>" + ui.esc(line) + "</li>").join("") + "</ul>" : "") +
      proof.quotes.map((item) => "<blockquote class=\"club-quote\" data-test=\"veli-sozu\"><p>" + ui.esc(item.text) + "</p><footer>" + ui.esc(item.by) + "</footer></blockquote>").join("") + (proof.any && data.proofDraft ? "<p>" + ui.draftTag("Taslak, Fatih Hoca onaylayacak") + "</p>" : "") + "</section>";
  }

  function steps() {
    const ui = App.ui;
    const items = App.data.home.how;
    return "<section class=\"card home-how\"><h2>Nasıl işler?</h2><div data-how><ol class=\"how-track\" data-test=\"nasil-isler\">" +
      items.map((item, index) => "<li><button type=\"button\" class=\"how-step\" data-step=\"" + index + "\" aria-pressed=\"" + (index === 0) + "\"><span class=\"how-scene\" aria-hidden=\"true\">" + SCENES[index] + "</span>" +
        "<span class=\"how-name\"><b>" + (index + 1) + "</b><strong>" + ui.esc(item.title) + "</strong></span><small>" + ui.esc(item.short) + "</small></button></li>").join("") + "</ol>" +
      "<div class=\"how-bubble\" data-at=\"0\" data-test=\"adim-notu\">" + items.map((item, index) => "<p" + (index === 0 ? " class=\"is-on\"" : "") + ">" + ui.esc(item.text) + "</p>").join("") + "</div></div></section>";
  }

  function month(group) {
    const ui = App.ui;
    return "<section class=\"card home-month\" data-test=\"ilk-ay\">" + (App.data.home.monthApproved ? "" : "<p class=\"month-sticker\" data-test=\"hoca-onayi\">Hoca onayı bekleniyor</p>") +
      "<h2>Yeni başlayan ilk ayda ne öğrenir?</h2><ol class=\"month-weeks\">" +
      group.firstMonth.map((topic, index) => "<li><i aria-hidden=\"true\">" + WEEK_ART[index] + "</i><div><span>" + (index + 1) + ". hafta</span><strong>" + ui.esc(topic) + "</strong></div></li>").join("") + "</ol>" +
      "<p class=\"month-goal\">" + icon(TRUST_ICONS.lig) + "<span>" + ui.esc(group.firstMonthGoal) + "</span></p><p><a class=\"mvp-more\" href=\"#mufredat\">Müfredatın tamamını gör</a></p></section>";
  }

  function whenSeen(node, run) {
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      run();
    }, { threshold: 0.6 });
    seen.observe(node);
  }

  function bindSteps(main) {
    const box = main.querySelector("[data-how]");
    const buttons = Array.from(box.querySelectorAll("[data-step]"));
    const bubble = box.querySelector(".how-bubble");
    let timer = null;
    const go = (index) => {
      buttons.forEach((button, at) => {
        button.setAttribute("aria-pressed", String(at === index));
        button.parentElement.classList.toggle("is-past", at < index);
      });
      Array.from(bubble.children).forEach((line, at) => line.classList.toggle("is-on", at === index));
      bubble.dataset.at = String(index);
    };
    const run = (index) => {
      go(index);
      if (index < buttons.length - 1) timer = setTimeout(() => run(index + 1), STEP_MS);
    };
    buttons.forEach((button, index) => button.addEventListener("click", () => {
      clearTimeout(timer);
      timer = -1;
      go(index);
    }));
    if (!calm.matches) whenSeen(box, () => {
      if (timer === null) run(0);
    });
  }

  function bindBadges(main) {
    if (calm.matches) return;
    const list = main.querySelector(".honors");
    list.classList.add("is-waiting");
    whenSeen(list, () => list.classList.replace("is-waiting", "is-won"));
  }

  function bindNudge(main) {
    const prices = main.querySelector("[data-test=ders-turleri]");
    const moves = ["scroll", "pointermove", "pointerdown", "keydown", "touchstart", "wheel"];
    let priced = false;
    let shown = 0;
    let timer = null;
    let tip = null;
    const target = () => Array.from(document.querySelectorAll("[data-test=ust-basvuru], .page-bar .btn-primary")).find((item) => item.offsetParent !== null || item.getClientRects().length > 0);
    const hide = () => {
      if (tip) tip.remove();
      tip = null;
      document.querySelectorAll(".is-nudged").forEach((item) => item.classList.remove("is-nudged"));
    };
    const show = () => {
      const button = target();
      if (!button || !main.contains(prices) || document.hidden || document.querySelector("dialog[open]")) return;
      const box = button.getBoundingClientRect();
      const under = box.top < innerHeight / 2;
      shown += 1;
      tip = document.createElement("a");
      tip.className = "nudge" + (under ? " is-under" : "");
      tip.href = "#dersler";
      tip.setAttribute("data-test", "karar-oku");
      tip.innerHTML = "<strong>Kararsız mısınız?</strong><span>10 dakika ücretsiz tanışın</span><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3v16M5 12l7 7 7-7\"/></svg>";
      tip.style.right = Math.max(12, document.documentElement.clientWidth - box.right) + "px";
      if (under) tip.style.top = box.bottom + 8 + "px";
      else tip.style.bottom = innerHeight - box.top + 8 + "px";
      main.append(tip);
      button.classList.add("is-nudged");
    };
    const stop = () => {
      clearTimeout(timer);
      hide();
      moves.forEach((name) => removeEventListener(name, wait));
      removeEventListener("hashchange", stop);
    };
    const wait = () => {
      if (!main.contains(prices)) {
        stop();
        return;
      }
      if (tip) hide();
      clearTimeout(timer);
      if (priced && shown < NUDGE_LIMIT) timer = setTimeout(show, IDLE_MS);
    };
    if ((App.store.session().applications || []).length || App.store.session().application) return;
    moves.forEach((name) => addEventListener(name, wait, { passive: true }));
    addEventListener("hashchange", stop);
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      priced = true;
      wait();
    });
    seen.observe(prices.querySelector(".format-price"));
  }

  function bind(main) {
    bindBadges(main);
    bindSteps(main);
    bindNudge(main);
  }

  return { club, steps, month, bind };
})();

;
globalThis.App = globalThis.App || {};

(function () {
  const App = globalThis.App;

  const messages = {
    cocuk: "Çocuğunuzun adını yazın.",
    dogum: "Doğum yılını seçin.",
    onay: "Devam etmek için bu kutuyu işaretleyin.",
    ad: "Adınızı ve soyadınızı yazın.",
    telefon: "Cep telefonunuzu 05 ile başlayan 11 hane olarak yazın.",
    eposta: "E-postanızı ornek@eposta.com biçiminde yazın.",
  };

  const fieldOf = { cocuk: "childName", dogum: "birthYear", onay: "childConsent", ad: "name", telefon: "phone", eposta: "email" };
  const callLabels = { oglen: "Öğlen", aksamustu: "Akşamüstü", aksam: "Akşam" };
  const dayLabels = { haftaici: "Hafta içi", haftasonu: "Hafta sonu" };
  const FORM_KEYS = ["childName", "birthYear", "childConsent", "whatsappConsent", "name", "phone", "email", "callDay", "callTime"];

  const FACT_ICONS = {
    live: "<circle cx=\"12\" cy=\"12\" r=\"2.2\"/><path d=\"M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.6 19.4a10.5 10.5 0 0 1 0-14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8\"/>",
    group: "<circle cx=\"6.5\" cy=\"4.5\" r=\"2.3\"/><path d=\"M2.3 11.2a4.2 3.4 0 0 1 8.4 0\"/><circle cx=\"17.5\" cy=\"4.5\" r=\"2.3\"/><path d=\"M13.3 11.2a4.2 3.4 0 0 1 8.4 0\"/><circle cx=\"6.5\" cy=\"15.3\" r=\"2.3\"/><path d=\"M2.3 22a4.2 3.4 0 0 1 8.4 0\"/><circle cx=\"17.5\" cy=\"15.3\" r=\"2.3\"/><path d=\"M13.3 22a4.2 3.4 0 0 1 8.4 0\"/>",
    note: "<path d=\"M14.5 2.5h-8a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-12zM14.5 2.5v5h5M8.5 12.5h7M8.5 16.5h4.5\"/>",
  };

  const LEVEL_SCENES = ["hic", "taslar", "oyun"];

  function levelScene(level) {
    const rank = LEVEL_SCENES.indexOf(level);
    if (rank === -1) return "";
    return "<span class=\"home-scene\" aria-hidden=\"true\"><img src=\"img/seviye/" + level + ".webp\" alt=\"\" width=\"640\" height=\"640\">" +
      "<span class=\"home-rank\">" + LEVEL_SCENES.map((item, index) => "<i" + (index <= rank ? " class=\"is-on\"" : "") + "></i>").join("") + "</span></span>";
  }

  function first() {
    const ui = App.ui;
    const home = App.data.home;
    const offers = App.groupUi.curriculum();
    const offer = offers[0];
    const answers = offers.map((item) => {
      const level = App.data.groupLevels.find((entry) => entry.applyLevel === item.applyLevel);
      return "<li><a class=\"home-answer tap-fill\" href=\"#dersler\" data-offer=\"" + ui.esc(item.id) + "\">" + levelScene(item.applyLevel) + "<span class=\"home-label\">" + ui.esc(level.answer) + "</span></a></li>";
    }).join("");
    const facts = home.facts.map((fact) =>
      "<li><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + FACT_ICONS[fact.icon] + "</svg>" +
      "<strong>" + ui.esc(fact.value || "En çok " + offer.maxSize + " çocuk") + "</strong></li>").join("");
    return App.groupUi.stepBar(0) + "<section class=\"home-first\" data-test=\"ilk-ekran\"><div class=\"home-intro\"><div class=\"home-hero\" data-test=\"baslik\"><img class=\"home-art\" src=\"" + ui.esc(home.art) + "\" alt=\"\" width=\"337\" height=\"400\"><h1>" + ui.esc(home.title) + "</h1></div>" +
      "<ul class=\"home-facts\" data-test=\"etiketler\">" + facts + "</ul></div>" +
      "<div class=\"home-ask\" role=\"group\" aria-labelledby=\"home-ask\"><h2 id=\"home-ask\">" + ui.esc(home.question) + "</h2><ul class=\"home-answers\">" + answers + "</ul>" +
      "<a class=\"home-test tap-fill\" href=\"#seviye\" data-test=\"seviye-git\"><span><strong>" + ui.esc(home.test.title) + "</strong> <small>" + ui.esc(home.test.note) + "</small></span>" +
      "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 12h14M13 6l6 6-6 6\"/></svg></a></div><p class=\"home-pay\" data-test=\"odeme-yok\">" + ui.esc(home.payNote) + "</p></section>";
  }

  function formats(group) {
    const ui = App.ui;
    const guarantee = App.rules.guaranteeLine(App.data.home, App.rules.draftsOn(globalThis.location));
    const start = App.data.home.startShown ? App.rules.firstStart(App.groupUi.curriculum()) : null;
    const groupNotes = (guarantee ? "<p class=\"format-guarantee\" data-test=\"guvence\">" + ui.esc(guarantee) + "</p>" : "") +
      (start ? "<p data-test=\"ilk-ders\">İlk dersler " + ui.esc(ui.onDayMonth(start)) + "</p>" : "");
    const cards = App.data.home.formats.map((item) => {
      const solo = item.id === "birebir";
      const count = solo ? 4 : group.lessonsPerMonth;
      const single = solo ? App.prices.money(App.prices.single("birebir")) : ui.money(App.rules.monthlyLessonKurus(group));
      const total = solo ? App.prices.money(App.prices.total("birebir", count)) : ui.money(group.monthlyKurus);
      return "<li class=\"format-card" + (solo ? " is-solo" : "") + "\" data-test=\"ders-turu\">" + App.classScene.draw(item.id) + "<h3>" + ui.esc(item.name) + "</h3><p class=\"format-who\">" + ui.esc(item.who) + "</p><p class=\"format-say\">" + ui.esc(item.say) + "</p>" +
        "<ul>" + item.points.map((point) => "<li>" + ui.esc(point) + "</li>").join("") + "</ul>" +
        "<p class=\"format-price\"><span>Ders başına</span> <strong>" + single + "</strong>" + (solo ? " " + ui.sampleStamp(App.data.packages.privatePriceApproved) : "") + "</p>" +
        "<div class=\"format-sum\"><p class=\"format-total\">" + (solo ? "" : "Ayda ") + count + " ders, toplam <strong>" + total + "</strong></p>" + (solo ? "" : groupNotes) + "</div>" +
        (solo ? ui.button("Bire bir için başvur", { href: "#basvuru", kind: "solo", "data-test": "birebir" }) : ui.button("Saatleri gör", { href: "#dersler", "data-test": "saatler" })) + "</li>";
    }).join("");
    return "<section class=\"home-formats\" data-test=\"ders-turleri\"><h2>Grup dersi mi, bire bir mi?</h2><ul class=\"format-cards\">" + cards + "</ul>" +
      "</section>";
  }

  function video() {
    const ui = App.ui;
    const item = App.data.home.video;
    if (!item || !item.src) return "";
    return "<section class=\"mvp-block\" data-test=\"ornek-ders\"><h2>" + ui.esc(item.title) + "</h2><video class=\"home-video\" controls preload=\"none\" playsinline src=\"" + ui.esc(item.src) + "\"" + (item.poster ? " poster=\"" + ui.esc(item.poster) + "\"" : "") + "></video></section>";
  }

  function faq() {
    const ui = App.ui;
    const items = App.rules.shownFaq(App.data.home, App.rules.draftsOn(globalThis.location));
    if (!items.length) return "";
    return "<section class=\"mvp-block\" data-test=\"sik-sorulanlar\"><h2>Sık sorulanlar</h2><div class=\"faq\">" +
      items.map((item) => "<details><summary>" + ui.esc(item.question) + "</summary><p>" + ui.esc(item.answer) + (item.draft ? " " + ui.draftTag("Taslak, onay bekliyor") : "") + "</p></details>").join("") + "</div>" +
      "<div class=\"faq-ask\" data-test=\"soru-sor\"><p>Sorunuz mu var?</p><a class=\"btn btn-ghost\" href=\"" + App.data.club.contact.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">WhatsApp'tan yazın</a></div></section>";
  }

  App.router.register({
    name: "ana",
    role: "genel",
    title: "Online satranç dersi",
    render(main) {
      const ui = App.ui;
      const group = App.data.firstGroup;
      main.setAttribute("data-state", "ana");
      main.innerHTML = first() +
        formats(group) + App.homeParts.club() +
        "<div class=\"mvp-grid\">" + App.homeParts.steps() + App.homeParts.month(group) + "</div>" + video() + faq() + App.shell.contactBar("Ön başvuru yap", "#dersler");
      main.querySelector("[data-test=birebir]").addEventListener("click", () => {
        App.store.setSession({ applyFormat: "birebir" });
      });
      App.groupUi.bind(main);
      App.classScene.bind(main);
      App.homeParts.bind(main);
    },
  });

  const enrolling = () => App.rules.enrollmentOpen(App.data.enrollment, App.store.now());

  function start() {
    const session = App.store.session();
    return App.rules.applyStart(App.groupUi.catalog(), { format: session.applyFormat, choice: session.applyChoice, profile: App.levelUi.profile() });
  }

  function typed() {
    return App.store.session().applyForm || {};
  }

  function sameForm(sent) {
    const now = typed();
    return FORM_KEYS.every((key) => String(now[key] || "") === String(sent[key] || ""));
  }

  function input(key, label, control, hint) {
    const ui = App.ui;
    return "<div class=\"apply-field\"><label for=\"apply-" + key + "\">" + ui.esc(label) + "</label>" + control +
      "<p class=\"apply-note\" id=\"apply-" + key + "-note\" data-hint=\"" + ui.esc(hint || "") + "\" aria-live=\"polite\">" + ui.esc(hint || "") + "</p></div>";
  }

  function textInput(key, value, extra) {
    return "<input id=\"apply-" + key + "\" name=\"" + key + "\" value=\"" + App.ui.esc(value || "") + "\" aria-describedby=\"apply-" + key + "-note\" " + extra + ">";
  }

  const sendLabel = () => (enrolling() ? "Başvuruyu gönder" : "Sıraya yazıl");

  function summaryBox(begin, button, wide) {
    const ui = App.ui;
    const priced = begin.format === "grup" ? App.rules.lessonPrice(App.groupUi.catalog(), begin.offer) : null;
    return "<aside class=\"lesson-summary apply-summary\" aria-label=\"Özet\" data-fixed-bottom><h2>Özet</h2>" +
      "<dl class=\"lesson-rows\"><div><dt>Ders</dt><dd data-test=\"ozet-ders\">" + ui.esc(begin.text) + "</dd></div>" + wide +
      (priced ? "<div><dt>" + App.groupUi.lessonCount(priced) + "</dt><dd class=\"lesson-total\">" + ui.money(priced.monthlyKurus) + "</dd></div>" : "") + "</dl>" +
      "<p class=\"form-error apply-send-error\" data-send-error role=\"alert\"></p>" +
      "<p class=\"apply-promise\" data-test=\"soz\">Şimdi ödeme yok. Antrenör bir iş günü içinde arar." + (begin.format === "grup" ? "" : " Ders saatini aramada birlikte seçeriz.") + "</p>" +
      ui.button(button, { type: "submit", "data-test": "gonder" }) + "</aside>";
  }

  function chosenLine(begin) {
    return "<p class=\"mvp-chosen\" data-test=\"secilen-ders\"><strong>" + App.ui.esc(begin.text) + "</strong><a href=\"#dersler\">Değiştir</a></p>";
  }

  function remember(form) {
    const values = App.ui.formValues(form);
    const next = Object.assign({}, typed());
    FORM_KEYS.forEach((key) => {
      if (Object.hasOwn(values, key)) next[key] = values[key];
      else if (form.elements[key] && form.elements[key].type === "checkbox") next[key] = "";
    });
    App.store.setSession({ applyForm: next });
  }

  function keep(form) {
    const changed = (event) => {
      remember(form);
      const box = event.target.closest(".apply-field");
      if (box) mark(box, null);
    };
    form.addEventListener("input", changed);
    form.addEventListener("change", changed);
    form.addEventListener("submit", () => remember(form));
    form.addEventListener("focusin", (event) => {
      if (event.target.matches("input, select")) event.target.closest(".apply-field, .apply-check, fieldset").scrollIntoView({ block: "nearest" });
    });
  }

  function mark(box, key) {
    const control = box.querySelector("input, select");
    const note = box.querySelector(".apply-note");
    box.classList.toggle("has-error", Boolean(key));
    note.textContent = key ? messages[key] : note.getAttribute("data-hint");
    if (key) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
  }

  function showErrors(form, errors) {
    form.querySelectorAll(".apply-field").forEach((box) => {
      mark(box, errors.find((item) => fieldOf[item] === box.querySelector("input, select").name));
    });
    const first = form.querySelector("[aria-invalid=true]");
    if (first) {
      first.focus();
      first.closest(".apply-field").scrollIntoView({ block: "nearest" });
    }
  }

  App.router.register({
    name: "basvuru-veli",
    role: "genel",
    title: "Ön başvuru",
    render() {
      globalThis.location.replace("#basvuru");
    },
  });

  App.router.register({
    name: "basvuru",
    role: "genel",
    title: "Ön başvuru",
    render(main) {
      const ui = App.ui;
      const rules = App.rules;
      const begin = start();
      if (!begin.ok) {
        globalThis.location.replace("#dersler");
        return;
      }
      const saved = typed();
      const years = rules.applyBirthYears(App.store.now());
      const profile = App.levelUi.profile();
      main.setAttribute("data-state", "basvuru");
      main.innerHTML = App.groupUi.stepBar(2, begin.format === "grup" ? null : [false, false]) +
        "<form class=\"lesson-pick apply-form\" id=\"apply-form\" novalidate><div class=\"lesson-main\">" + chosenLine(begin) +
        "<h1>Çocuğunuzu tanıyalım</h1><p class=\"apply-why\">" + (begin.format === "grup" ? "Grubu yaşına göre kurarız." : "Dersi yaşına göre hazırlarız.") + " Soyadı gerekmez.</p>" +
        input("childName", "Çocuğunuzun adı", textInput("childName", saved.childName, "autocomplete=\"off\" maxlength=\"" + rules.APPLY_MAX_CHILD + "\" placeholder=\"Yalnız adı\""), "") +
        input("birthYear", "Doğum yılı", "<select id=\"apply-birthYear\" name=\"birthYear\" aria-describedby=\"apply-birthYear-note\"><option value=\"\">Seçin</option>" +
          years.map((year) => "<option value=\"" + year + "\"" + (String(year) === String(saved.birthYear) ? " selected" : "") + ">" + year + "</option>").join("") + "</select>", "") +
        "<div class=\"apply-field\"><label class=\"apply-check\"><input type=\"checkbox\" name=\"childConsent\" value=\"" + App.legal.versionOf("aydinlatma") + "\" aria-describedby=\"apply-consent-note\"" + (saved.childConsent === App.legal.versionOf("aydinlatma") ? " checked" : "") + "><span>Çocuğumun adının ve doğum yılının bu başvuru için kullanılmasını kabul ediyorum.</span></label>" +
        "<p class=\"apply-note\" id=\"apply-consent-note\" data-hint=\"\" aria-live=\"polite\"></p></div>" +
        "<h2 class=\"apply-part\">Sizi nereden arayalım?</h2><p class=\"apply-why\" data-test=\"tanisma\">Antrenör 10 dakikalık ücretsiz tanışma için arar.</p>" +
        input("name", "Adınız soyadınız", textInput("name", saved.name, "autocomplete=\"name\" maxlength=\"" + rules.APPLY_MAX_NAME + "\""), "") +
        input("phone", "Cep telefonunuz", textInput("phone", saved.phone, "type=\"tel\" autocomplete=\"tel\" inputmode=\"tel\" placeholder=\"05xx xxx xx xx\""), begin.format === "grup" ? "Ödeme bağlantısını buraya yollarız." : "Antrenör bu numaradan arar.") +
        input("email", "E-posta adresiniz", textInput("email", saved.email, "type=\"email\" autocomplete=\"email\" inputmode=\"email\" maxlength=\"" + rules.APPLY_MAX_EMAIL + "\" placeholder=\"ornek@eposta.com\""), "Giriş açılınca profilinize bu adresle girersiniz.") +
        "<fieldset class=\"apply-call\"><legend>Hangi gün arayalım? (isteğe bağlı)</legend>" +
        rules.APPLY_CALL_DAYS.map((id) => "<label class=\"pick\"><input type=\"radio\" name=\"callDay\" value=\"" + id + "\"" + (saved.callDay === id ? " checked" : "") + "><span><strong>" + dayLabels[id] + "</strong></span></label>").join("") + "</fieldset>" +
        "<fieldset class=\"apply-call\"><legend>Ne zaman arayalım? (isteğe bağlı)</legend>" +
        rules.APPLY_CALL_TIMES.map((id) => "<label class=\"pick\"><input type=\"radio\" name=\"callTime\" value=\"" + id + "\"" + (saved.callTime === id ? " checked" : "") + "><span><strong>" + callLabels[id] + "</strong></span></label>").join("") + "</fieldset>" +
        "<label class=\"apply-check\"><input type=\"checkbox\" name=\"whatsappConsent\" value=\"evet\"" + (saved.whatsappConsent ? " checked" : "") + "><span>Başvurum ve dersler için Deneyim Satranç bana WhatsApp'tan bilgi mesajı göndersin. İstediğim an vazgeçebilirim. <small>(isteğe bağlı)</small></span></label>" +
        (App.data.account.open ? "<p class=\"apply-legal\">Daha önce başvurdunuz mu? <a href=\"#profil\">Girin</a></p>" : "") +
        "<p class=\"apply-legal\"><a href=\"#aydinlatma\">Aydınlatma metni</a>ni okuyun.</p>" +
        "</div>" + summaryBox(begin, sendLabel(), "") + "</form>";
      const form = main.querySelector("#apply-form");
      const button = main.querySelector("[data-test=gonder]");
      const sendError = main.querySelector("[data-send-error]");
      keep(form);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const values = Object.assign({}, typed(), ui.formValues(form));
        const result = rules.checkApplication(Object.assign({}, values, {
          level: begin.level,
          format: begin.format,
          group: begin.text,
          path: enrolling() ? begin.path : "sira",
          product: begin.product,
          start: begin.start,
          times: begin.times,
        }), App.store.now());
        showErrors(form, result.ok ? [] : result.errors);
        sendError.textContent = "";
        if (!result.ok) {
          main.setAttribute("data-state", "basvuru:red");
          if (!result.errors.some((key) => fieldOf[key])) sendError.innerHTML = "Ders seçimi eksik. <a href=\"#dersler\">Dersi yeniden seçin</a>.";
          return;
        }
        if (profile) result.application.test = rules.testNote(profile, App.data.groupLevels);
        button.disabled = true;
        button.textContent = "Gönderiliyor";
        App.records.sendApplication(result.application).then((sent) => {
          const left = !main.contains(button);
          if (sent.ok) App.store.setSession(Object.assign({ application: result.application, applications: App.rules.keptApplications(App.store.session(), result.application), levelProfile: null }, left ? {} : { applyFormat: null, applyDraft: null, applyChoice: null }));
          if (sent.ok && sameForm(values)) App.store.setSession({ applyForm: null });
          if (left) return;
          if (sent.ok) {
            App.router.go("basvuru-alindi");
            return;
          }
          button.disabled = false;
          button.textContent = sendLabel();
          main.setAttribute("data-state", "basvuru:gonderilemedi");
          sendError.innerHTML = "Başvuru gönderilemedi. Yeniden deneyin ya da <a href=\"" + App.data.club.contact.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">WhatsApp'tan yazın</a>.";
        });
      });
    },
  });

  function summary(application) {
    if (application.format === "birebir") return "Bire bir ders";
    if (application.group && application.group !== "Antrenör önersin") return application.group;
    return "Size uygun grubu birlikte konuşacağız";
  }

  function payStep(application) {
    if (application.path === "sira" && !enrolling()) return "Yeni dönem açılınca yazarız.";
    if (application.path === App.rules.NO_SLOT) return "Uygun saat bulunca yazarız.";
    return application.format === "birebir" ? "Gün ve saat belirlenir, ödersiniz" : "Ödeme bağlantısı gelir, ödersiniz";
  }

  function applicationCard(application) {
    const ui = App.ui;
    const start = App.data.home.startShown && application.format === "grup" ? App.rules.firstStart(App.groupUi.curriculum()) : null;
    return "<section class=\"apply-card\" aria-label=\"" + ui.esc(application.childName || "Çocuğunuz") + "\"><p class=\"apply-card-head\"><strong data-test=\"cocuk\">" + ui.esc(application.childName || "Çocuğunuz") + "</strong></p>" +
      "<p data-test=\"ozet\">" + ui.esc(summary(application)) + "</p>" +
      "<ol class=\"apply-next\"><li class=\"is-done\">Başvuru alındı</li><li>Antrenör arar<small>1 iş günü içinde</small><small>10 dakika, ücretsiz</small></li>" +
      "<li>" + payStep(application) + "</li><li>İlk ders" + (start ? "<small>" + ui.esc(ui.dayMonth(start)) + "</small>" : "") + "</li></ol>" +
      "<p class=\"mvp-quiet\" data-test=\"odeme-yok\">Şimdi ödeme yok.</p></section>";
  }

  function nextActions(main, application) {
    const ui = App.ui;
    main.querySelector("[data-next]").innerHTML = ui.button("WhatsApp'tan yazın", { href: App.data.club.contact.whatsappHref, target: "_blank", rel: "noopener" }) +
      ui.button("Kardeşi için de başvur", { href: "#dersler", kind: "ghost", "data-test": "kardes" });
    main.querySelector("[data-test=kardes]").addEventListener("click", () => {
      App.store.setSession({ applyForm: App.rules.siblingForm(application), applyFormat: null, applyDraft: null, applyChoice: null });
    });
  }

  function showSent(main, application) {
    main.setAttribute("data-state", "basvuru:alindi");
    main.innerHTML = "<div class=\"mvp-done\" data-test=\"basvuru-alindi\"><h1>Başvurunuz alındı</h1>" + applicationCard(application) +
      "<p class=\"profile-ready\" data-test=\"profil-hazir\">Profiliniz de açıldı. <a href=\"#profil\">Profilime git</a></p><div class=\"actions actions-center\" data-next></div></div>";
    nextActions(main, application);
  }

  function showProfile(main, applications) {
    const ui = App.ui;
    const last = applications[0];
    const rows = [["Ad soyad", last.name], ["Telefon", last.phone], ["E-posta", last.email]].filter((row) => row[1]);
    main.setAttribute("data-state", "profil:basvuru");
    main.innerHTML = "<div class=\"mvp-done profile\" data-test=\"profil\"><h1>Merhaba" + (last.name ? " " + ui.esc(last.name.trim().split(/\s+/)[0]) : "") + "</h1>" +
      "<h2>" + (applications.length > 1 ? "Çocuklarınız" : "Çocuğunuz") + "</h2>" + applications.map(applicationCard).join("") +
      "<h2>Bilgileriniz</h2><dl class=\"profile-rows\" data-test=\"profil-bilgi\">" + rows.map((row) => "<div><dt>" + row[0] + "</dt><dd>" + ui.esc(row[1]) + "</dd></div>").join("") + "</dl>" +
      "<p class=\"mvp-quiet\">Profiliniz başvurunuzla açıldı. Şimdilik yalnız bu cihazda görünür.</p><div class=\"actions actions-center\" data-next></div></div>";
    nextActions(main, last);
  }

  App.router.register({
    name: "basvuru-alindi",
    role: "genel",
    title: "Başvurunuz alındı",
    render(main) {
      const application = App.store.session().application;
      if (application) showSent(main, application);
      else globalThis.location.replace("#profil");
    },
  });

  App.router.register({
    name: "profil",
    role: "genel",
    title: "Profil",
    render(main) {
      const ui = App.ui;
      if (App.data.account.open) {
        App.account.show(main);
        return;
      }
      const applications = App.rules.keptApplications(App.store.session());
      if (applications.length) {
        showProfile(main, applications);
        return;
      }
      main.setAttribute("data-state", "profil:bos");
      main.innerHTML = "<div class=\"mvp-done\" data-test=\"profil-bos\"><h1>Henüz başvurunuz yok</h1>" +
        "<p class=\"lead\">Bu cihazdan yapılmış bir ön başvuru görünmüyor.</p>" +
        "<div class=\"actions actions-center\">" + ui.button("Dersleri gör", { href: "#dersler" }) +
        ui.button("WhatsApp'tan yazın", { href: App.data.club.contact.whatsappHref, kind: "ghost", target: "_blank", rel: "noopener" }) + "</div></div>";
    },
  });
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.router.register({
  name: "iletisim",
  role: "genel",
  title: "İletişim",
  render(main) {
    const ui = globalThis.App.ui;
    const club = globalThis.App.data.club;
    const c = club.contact;
    main.innerHTML = ui.pageHead("İletişim", club.name) +
      "<div class=\"contact-page\">" +
      "<div class=\"contact-actions\">" +
      "<a class=\"btn btn-primary\" href=\"" + c.whatsappHref + "\" target=\"_blank\" rel=\"noopener\">WhatsApp'tan yazın</a>" +
      "<a class=\"btn btn-ghost\" href=\"" + c.phoneHref + "\">Ara: " + ui.esc(c.phone) + "</a>" +
      "</div>" +
      "<dl class=\"contact-list\">" +
      "<div><dt>E-posta</dt><dd><a class=\"contact-link\" href=\"mailto:" + ui.esc(c.email) + "\">" + ui.esc(c.email) + "</a></dd></div>" +
      "<div><dt>Adres</dt><dd>" + ui.esc(c.address) + "</dd></div>" +
      "<div><dt>Instagram</dt><dd><a class=\"contact-link\" href=\"" + c.instagramHref + "\" target=\"_blank\" rel=\"noopener\">" + ui.esc(c.instagram) + "</a></dd></div>" +
      "</dl></div>";
  },
});

;
globalThis.App = globalThis.App || {};

globalThis.App.panel = (function () {
  const App = globalThis.App;
  const ZONE = "Europe/Istanbul";
  const DAY_MS = 24 * 60 * 60 * 1000;
  const CALENDAR = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=Satran%C3%A7+dersi&ctz=Europe/Istanbul&dates=";

  const esc = (value) => App.ui.esc(value);
  const icon = (name) => "<svg class=\"panel-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\">" + App.shell.icon(name) + "</svg>";
  const format = (iso, options) => new Intl.DateTimeFormat("tr-TR", Object.assign({ timeZone: ZONE }, options)).format(new Date(iso));
  const dayText = (iso) => format(iso, { day: "numeric", month: "long", weekday: "long" });
  const shortDay = (iso) => format(iso, { day: "numeric", month: "long" });
  const hourText = (iso) => format(iso, { hour: "2-digit", minute: "2-digit" });
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d+/g, "");
  const safeLink = (link) => (/^https:\/\/[^\s"'<>]+$/i.test(link || "") ? link : "");

  const REASONS = {
    kod: "Kod yanlış.",
    sure: "Kodun süresi doldu. Yeni kod isteyin.",
    "cok-deneme": "Çok fazla deneme oldu. Yeni kod isteyin.",
    oturum: "Oturum bitti. Yeniden girin.",
    eposta: "Bu e-posta başka birinde kayıtlı. Başka bir adres yazın.",
    grup: "Bu grubun başka antrenörü var.",
    yetki: "Bu iş için yetkiniz yok.",
    bilgi: "Kaydedilemedi. Bilgileri kontrol edin.",
    kayit: "Şu an kaydedilemedi. Biraz sonra yeniden deneyin.",
    kapali: "Giriş şu an kapalı. Kulübü WhatsApp'tan arayın.",
    baglanti: "Bağlantı kurulamadı. İnterneti kontrol edip yeniden deneyin.",
  };
  const reasonText = (reason, special) => (special && special[reason]) || REASONS[reason] || "Olmadı. Biraz sonra yeniden deneyin.";

  function when(lesson) {
    return "<p class=\"panel-when\"><span>" + esc(dayText(lesson.startsAt)) + "</span><strong>" + esc(hourText(lesson.startsAt)) + "</strong></p>";
  }

  function joinLink(label, link) {
    return "<a class=\"btn btn-primary panel-main\" href=\"" + esc(link) + "\" target=\"_blank\" rel=\"noopener\">" + icon("video") + esc(label) + "</a>";
  }

  function applicationCard(child) {
    return "<section class=\"panel-card\" data-test=\"basvuru-karti\"><h2>" + esc(child.name) + "</h2>" +
      "<ol class=\"apply-next\"><li class=\"is-done\">Başvuru alındı</li><li>Antrenör arar<small>1 iş günü içinde</small></li><li>Grubunuz belli olur</li><li>İlk ders</li></ol></section>";
  }

  function contactLink() {
    return "<a class=\"btn btn-ghost\" data-contact href=\"" + esc(App.data.club.contact.whatsappHref) + "\" target=\"_blank\" rel=\"noopener\">WhatsApp'tan yazın</a>";
  }

  function nextCard(child, now) {
    const next = child.next;
    if (!next) return "<section class=\"panel-card\" data-test=\"siradaki\"><h2>Sıradaki ders</h2><p>Yeni ders tarihi yazılınca burada görünür.</p></section>";
    const link = safeLink(next.link);
    const soon = Date.parse(next.startsAt) - now.getTime() <= DAY_MS;
    const wait = soon
      ? "<p class=\"panel-wait\" data-test=\"link-bekliyor\">Antrenör linki henüz eklemedi.</p>" + contactLink()
      : "<p class=\"panel-wait\" data-test=\"link-bekliyor\">Link dersten bir gün önce burada açılır.</p>";
    return "<section class=\"panel-card panel-next\" data-test=\"siradaki\"><h2>Sıradaki ders</h2>" + when(next) +
      (next.topic ? "<p class=\"panel-topic\">" + icon("kitap") + "Konu: " + esc(next.topic) + "</p>" : "") +
      (child.coach ? "<p class=\"panel-topic\">" + icon("kisi") + esc(child.coach) + "</p>" : "") +
      (link ? joinLink("Derse katıl", link) : wait) +
      "<a class=\"btn btn-ghost\" href=\"" + esc(CALENDAR + stamp(next.startsAt) + "/" + stamp(next.endsAt)) + "\" target=\"_blank\" rel=\"noopener\">" + icon("takvim") + "Takvime ekle</a>" +
      "</section>";
  }

  function head(title, who) {
    return "<header class=\"panel-head\"><div><h1>" + esc(title) + "</h1>" + (who ? "<p>" + esc(who) + "</p>" : "") + "</div><button type=\"button\" class=\"link\" data-exit>Çıkış</button></header>";
  }

  function bindExit(box, door) {
    box.querySelector("[data-exit]").addEventListener("click", () => door.exit());
  }

  function row(title, detail, badge, body, attrs) {
    return "<details class=\"panel-row\" " + (attrs || "") + "><summary><span><strong>" + esc(title) + "</strong><small>" + esc(detail) + "</small></span>" + (badge || "") + "</summary><div class=\"panel-row-body\">" + body + "</div></details>";
  }

  const good = (text) => "<b class=\"panel-badge is-good\">" + text + "</b>";
  const warn = (text) => "<b class=\"panel-badge is-warn\">" + text + "</b>";
  const dayHour = (iso) => shortDay(iso) + " " + hourText(iso);
  const byTime = (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt);

  function noteLines(lesson, labels) {
    return (lesson.learned ? "<p class=\"panel-note\">" + icon("kitap") + "<span><b>" + labels[0] + "</b>" + esc(lesson.learned) + "</span></p>" : "") +
      (lesson.home ? "<p class=\"panel-note\">" + icon("ev") + "<span><b>" + labels[1] + "</b>" + esc(lesson.home) + "</span></p>" : "");
  }

  function lessonRows(child) {
    const past = child.past.slice().sort(byTime);
    const last = past.map((lesson) => Boolean(lesson.learned || lesson.home)).lastIndexOf(true);
    return past.map((lesson, index) => {
      const badge = lesson.attended ? good("Alındı ✓") : warn("Katılmadı");
      const notes = noteLines(lesson, [lesson.attended ? "Ne öğrendi" : "Derste ne işlendi", "Evde denesin"]);
      const title = lesson.topic || "Ders";
      return notes ? row(title, dayHour(lesson.startsAt), badge, notes, "data-test=\"alinan-ders\"" + (index === last ? " open" : ""))
        : "<div class=\"panel-row is-plain\"><span><strong>" + esc(title) + "</strong><small>" + esc(dayHour(lesson.startsAt)) + "</small></span>" + badge + "</div>";
    }).join("") + child.upcoming.slice().sort(byTime).map((lesson) => "<div class=\"panel-row is-plain is-later\" data-test=\"gelecek-ders\"><span><strong>" + esc(lesson.topic || "Ders") + "</strong><small>" + esc(dayHour(lesson.startsAt)) + "</small></span></div>").join("");
  }

  function childBlock(child, now) {
    if (child.status !== "Aktif") return applicationCard(child);
    const left = Math.max(0, child.total - child.taken);
    return "<p class=\"panel-who\"><strong>Öğrenci: " + esc(child.name) + "</strong>" + (child.group ? "<br>Grup: " + esc(child.group) : "") + "</p>" + nextCard(child, now) +
      "<section class=\"panel-card\" data-test=\"sayac\"><h2>Bütün dersler" + (child.paid ? " " + good("Ödendi ✓") : "") + "</h2><p class=\"panel-count\"><strong>" + child.taken + "</strong> ders alındı, <strong>" + left + "</strong> ders kaldı</p>" + lessonRows(child) + "</section>";
  }

  function parent(box, data, now, door) {
    box.innerHTML = "<div class=\"panel\" data-test=\"veli-ekrani\">" + head("Derslerim", data.name) + data.children.map((child) => childBlock(child, now)).join("") + "</div>";
    bindExit(box, door);
  }

  function roster(lesson) {
    return "<ul class=\"panel-roster\" data-test=\"cocuklar\">" + lesson.children.map((child) =>
      "<li><strong>" + esc(child.name) + "</strong><span>" + [Number.isFinite(child.age) ? esc(child.age) + " yaş" : "", esc(child.level)].filter(Boolean).join(" · ") + "</span></li>").join("") + "</ul>";
  }

  function recordForm(lesson) {
    return "<form class=\"panel-card\" data-record=\"" + esc(lesson.id) + "\" data-test=\"ders-sonu\"><h2>" + esc(shortDay(lesson.startsAt)) + " dersinin notunu yazın</h2><p class=\"panel-line\">" + esc([lesson.group, lesson.topic ? "Konu: " + lesson.topic : ""].filter(Boolean).join(" · ")) + "</p>" +
      "<fieldset class=\"panel-absent\"><legend>Derse kim gelmedi? Adına dokunun.</legend>" + lesson.children.map((child) =>
        "<label class=\"pick\"><input type=\"checkbox\" name=\"absent\" value=\"" + esc(child.id) + "\"" + (lesson.absent.indexOf(child.id) !== -1 ? " checked" : "") + "><span><strong>" + esc(child.name) + "</strong></span></label>").join("") + "</fieldset>" +
      "<label class=\"panel-field\">Ne öğrendiler?<textarea name=\"learned\" rows=\"2\" maxlength=\"300\">" + esc(lesson.learned) + "</textarea></label>" +
      "<label class=\"panel-field\">Evde ne denesinler?<textarea name=\"home\" rows=\"2\" maxlength=\"300\">" + esc(lesson.home) + "</textarea></label>" +
      "<p class=\"panel-line\">Veli bu notu aynen okur.</p><p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn btn-primary panel-main\">Kaydet</button></form>";
  }

  function linkForm(lesson) {
    return "<form class=\"panel-link\" data-link=\"" + esc(lesson.group) + "\"><label class=\"panel-field\">Ders linki<input name=\"link\" type=\"url\" inputmode=\"url\" placeholder=\"https://\" value=\"" + esc(lesson.link) + "\"></label>" +
      "<p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn " + (lesson.link ? "btn-ghost" : "btn-primary") + "\">Linki kaydet</button></form>";
  }

  function lessonBody(lesson) {
    const link = safeLink(lesson.link);
    return (link ? joinLink("Dersi başlat", link) : linkForm(lesson)) + row("Çocuklar", lesson.children.length + " çocuk", "", roster(lesson)) + (link ? row("Ders linki", "Değiştirmek için açın", "", linkForm(lesson)) : "");
  }

  function lessonCard(lesson) {
    return "<section class=\"panel-card panel-next\" data-test=\"siradaki\"><h2>Sıradaki ders</h2>" + when(lesson) +
      "<p class=\"panel-topic\">" + icon("grup") + esc(lesson.group) + "</p>" + (lesson.topic ? "<p class=\"panel-topic\">" + icon("kitap") + "Konu: " + esc(lesson.topic) + "</p>" : "") + lessonBody(lesson) + "</section>";
  }

  function otherLessons(lessons) {
    if (!lessons.length) return "";
    return "<section class=\"panel-card\" data-test=\"diger-gruplar\"><h2>Diğer grupların sıradaki dersi</h2>" + lessons.map((lesson) => row(dayText(lesson.startsAt) + " " + hourText(lesson.startsAt), lesson.group, safeLink(lesson.link) ? "" : warn("Link yok"), lessonBody(lesson))).join("") + "</section>";
  }

  function savedRow(lesson, isFirst) {
    const absent = lesson.children.filter((child) => lesson.absent.indexOf(child.id) !== -1).map((child) => child.name);
    return row(lesson.topic || "Ders", shortDay(lesson.startsAt) + " · " + lesson.group, good("Not yazıldı ✓"), "<div data-done=\"" + esc(lesson.id) + "\">" + noteLines(lesson, ["Ne öğrendiler", "Evde denesinler"]) +
      (absent.length ? "<p class=\"panel-line\">Gelmeyen: " + esc(absent.join(", ")) + "</p>" : "") + "<button type=\"button\" class=\"btn btn-ghost\" data-edit=\"" + esc(lesson.id) + "\">Düzelt</button></div>", "data-test=\"kaydedilen\"" + (isFirst ? " open" : ""));
  }

  function coach(box, data, now, door, changed) {
    const time = now.getTime();
    const open = data.lessons.filter((lesson) => lesson.status === "planlandi").sort(byTime);
    const ended = open.filter((lesson) => time >= Date.parse(lesson.endsAt));
    const ahead = open.filter((lesson) => time < Date.parse(lesson.endsAt)).filter((lesson, index, list) => list.findIndex((other) => other.group === lesson.group) === index);
    const done = data.lessons.filter((lesson) => lesson.status === "yapildi").sort((a, b) => byTime(b, a));
    box.innerHTML = "<div class=\"panel\" data-test=\"antrenor-ekrani\">" + head("Antrenör sayfası", data.name) +
      (ahead.length ? lessonCard(ahead[0]) : "<section class=\"panel-card\"><p>Sırada ders yok.</p></section>") +
      ended.concat(ahead.filter((lesson) => time >= Date.parse(lesson.startsAt))).map(recordForm).join("") + otherLessons(ahead.slice(1)) +
      (done.length ? "<section class=\"panel-card\" data-test=\"yapilan\"><h2>Geçmiş dersler</h2>" + done.map((lesson, index) => savedRow(lesson, index === 0)).join("") + "</section>" : "") + "</div>";
    bindExit(box, door);
    bindLessons(box, data, door, changed);
  }

  function submit(form, door, changed, type, payload, special) {
    const error = form.querySelector("[data-error]");
    const button = form.querySelector("[type=submit]");
    error.textContent = "";
    button.disabled = true;
    return door.send(type, payload).then((answer) => {
      button.disabled = false;
      if (answer.ok) App.ui.toast("Kaydedildi.");
      if (answer.ok || answer.reason === "oturum") changed();
      else error.textContent = reasonText(answer.reason, special);
    });
  }

  function bindRecord(form, door, changed) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const learned = form.elements.learned.value.trim();
      const home = form.elements.home.value.trim();
      if (!learned || !home) {
        form.querySelector("[data-error]").textContent = "İki kutuyu da kısaca yazın.";
        return;
      }
      const absent = Array.from(form.querySelectorAll("[name=absent]:checked"), (input) => input.value);
      submit(form, door, changed, "ders-isle", { lessonId: form.getAttribute("data-record"), absent, learned, home });
    });
  }

  function bindLessons(box, data, door, changed) {
    box.querySelectorAll("form[data-link]").forEach((form) => form.addEventListener("submit", (event) => {
      event.preventDefault();
      const link = form.elements.link.value.trim();
      if (!safeLink(link)) {
        form.querySelector("[data-error]").textContent = "Linki https:// ile yapıştırın.";
        return;
      }
      submit(form, door, changed, "ders-link", { group: form.getAttribute("data-link"), link });
    }));
    box.querySelectorAll("form[data-record]").forEach((form) => bindRecord(form, door, changed));
    box.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => {
      const lesson = data.lessons.find((item) => item.id === button.getAttribute("data-edit"));
      const article = button.closest("[data-done]");
      article.innerHTML = recordForm(lesson);
      const form = article.querySelector("form");
      bindRecord(form, door, changed);
      form.elements.learned.focus();
    }));
  }

  const RESULTS = [["ulasilamadi", "Ulaşılamadı"], ["dusunuyor", "Düşünüyor"], ["kabul", "Kaydolacak"], ["vazgecti", "Vazgeçti"]];
  const CLOSED = ["kabul", "vazgecti"];
  let managerTab = "ozet";

  const tile = (label, value, tab) => "<button type=\"button\" data-tab=\"" + tab + "\"><strong>" + value + "</strong><span>" + label + "</span></button>";

  function overview(data, now, waiting) {
    const alerts = App.rules.clubAlerts(data, now);
    return "<div class=\"panel-tiles\" data-test=\"ozet-sayilar\">" + tile("kayıtlı öğrenci", data.students.length, "ogrenciler") + tile("öğrencinin dersi planlı", data.students.filter((child) => child.next).length, "ogrenciler") +
      tile("öğrenci ödemedi", data.students.filter((child) => !child.paid).length, "ogrenciler") + tile("veli aranacak", waiting, "basvurular") + "</div>" +
      "<section class=\"panel-card panel-alerts\" data-test=\"dikkat\"><h2>Yapılacaklar</h2>" + (alerts.length ? "<ul>" + alerts.map((alert) => "<li><button type=\"button\" data-tab=\"" + alert.tab + "\" data-open=\"" + esc(alert.key) + "\"><strong>" + esc(alert.title) + "</strong><span>" + esc(alert.text) + "</span></button></li>").join("") + "</ul>" : "<p>Her şey yolunda.</p>") + "</section>";
  }

  function contactPair(phone, main) {
    return phone ? "<div class=\"panel-contact\"><a class=\"btn " + main + "\" data-contact href=\"tel:" + esc(String(phone).replace(/\s/g, "")) + "\">Ara</a>" +
      "<a class=\"btn btn-ghost\" data-contact href=\"https://wa.me/" + esc(waNumber(phone)) + "\" target=\"_blank\" rel=\"noopener\">WhatsApp</a></div>" : "";
  }

  const facts = (pairs) => "<dl class=\"panel-facts\">" + pairs.filter((pair) => pair[1]).map((pair) => "<div><dt>" + pair[0] + "</dt><dd>" + esc(pair[1]) + "</dd></div>").join("") + "</dl>";
  const list = (rows, empty) => "<section class=\"panel-card panel-list\">" + (rows || "<p>" + empty + "</p>") + "</section>";

  function studentRow(child) {
    const left = Math.max(0, child.total - child.taken);
    return row(child.name, child.taken + " ders aldı, " + left + " kaldı", child.paid ? good("Ödedi ✓") : warn("Ödemedi"),
      facts([["Grup", child.group], ["Antrenör", child.coach], ["Sıradaki ders", child.next ? dayHour(child.next) : "Yok"], ["Veli", child.parent]]) +
      "<form data-pay=\"" + esc(child.id) + "\" data-paid=\"" + !child.paid + "\"><p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn " + (child.paid ? "btn-ghost" : "btn-primary") + "\">" + (child.paid ? "Ödemeyi geri al" : "Ödendi olarak işaretle") + "</button></form>" + contactPair(child.phone, "btn-ghost"),
      "data-test=\"ogrenci\" data-key=\"" + esc(child.id) + "\"");
  }

  function studentsView(data) {
    return list(data.students.slice().sort((a, b) => a.paid - b.paid || a.name.localeCompare(b.name, "tr")).map(studentRow).join(""), "Kayıtlı öğrenci yok.");
  }

  function coachForm(item, data) {
    const own = item ? item.groups : [];
    const free = data.groups.filter((group) => own.indexOf(group.name) !== -1 || !data.coaches.some((other) => other.groups.indexOf(group.name) !== -1));
    return "<form novalidate data-coach=\"" + esc(item ? item.email : "") + "\">" +
      "<label class=\"panel-field\">Ad soyad<input name=\"name\" maxlength=\"60\" autocomplete=\"off\" value=\"" + esc(item ? item.name : "") + "\"></label>" +
      "<label class=\"panel-field\">E-posta<input name=\"email\" type=\"email\" inputmode=\"email\" autocomplete=\"off\" value=\"" + esc(item ? item.email : "") + "\"><small>Siteye bu e-postayla girer.</small></label>" +
      "<fieldset class=\"panel-groups\"><legend>Hangi gruplara ders veriyor? Dokunup seçin.</legend>" + (free.map((group) => "<label class=\"pick\"><input type=\"checkbox\" name=\"groups\" value=\"" + esc(group.name) + "\"" + (own.indexOf(group.name) !== -1 ? " checked" : "") + "><span><strong>" + esc(group.name) + "</strong><small>" + esc(group.taken + "/" + group.size) + " çocuk" + (group.next ? " · Sıradaki " + esc(dayHour(group.next)) : "") + "</small></span></label>").join("") || "<p>Boş grup yok. Grubu önce öbür antrenörden kaldırın.</p>") + "</fieldset>" +
      "<p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn " + (item ? "btn-ghost" : "btn-primary") + "\">" + (item ? "Kaydet" : "Antrenörü ekle") + "</button></form>";
  }

  function coachesView(data) {
    return list(data.coaches.map((item) => row(item.name, item.email, "", coachForm(item, data), "data-test=\"antrenor\" data-key=\"" + esc(item.email) + "\"")).join(""), "Henüz antrenör yok.") +
      list(row("Yeni antrenör ekle", "Ad, e-posta ve grup", "", coachForm(null, data), "data-test=\"yeni-antrenor\" data-key=\"yeni\""), "");
  }

  function waNumber(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    return digits.startsWith("0") ? "9" + digits : digits;
  }

  function callRow(call, groups, now) {
    const closed = CLOSED.indexOf(call.result) !== -1;
    const late = !closed && App.rules.callOverdue(call.arrivedAt, now);
    const result = (RESULTS.find((item) => item[0] === call.result) || [])[1];
    const badge = call.result === "kabul" ? good(result) : late ? warn("Gecikti") : result ? "<b class=\"panel-badge\">" + result + "</b>" : warn("Aranacak");
    return row(call.child || "Adsız", call.arrivedAt ? shortDay(call.arrivedAt) + " başvurdu" : "", badge,
      facts([["Veli", call.parent], ["Telefon", call.phone], ["Doğum yılı", call.birthYear], ["Seviye", call.level], ["İstediği saat", call.slot], ["Ne zaman arayalım", call.callTime]]) + contactPair(call.phone, "btn-primary") +
      "<form class=\"panel-call\" data-call=\"" + esc(call.id) + "\"><fieldset class=\"panel-result\"><legend>Arama sonucu</legend>" + RESULTS.map(([id, label]) =>
        "<label class=\"pick\"><input type=\"radio\" name=\"result\" value=\"" + id + "\"" + (call.result === id ? " checked" : "") + "><span><strong>" + label + "</strong></span></label>").join("") + "</fieldset>" +
      "<label class=\"panel-field panel-group\">Grup<select name=\"group\"><option value=\"\">Seçin</option>" + groups.map((group) =>
        "<option value=\"" + esc(group.name) + "\"" + (call.group === group.name ? " selected" : "") + ">" + esc(group.name + " · " + group.taken + "/" + group.size) + "</option>").join("") + "</select></label>" +
      "<label class=\"panel-field\">Not<textarea name=\"note\" rows=\"2\" maxlength=\"300\">" + esc(call.note) + "</textarea></label>" +
      "<p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn btn-primary\">Kaydet</button></form>", "data-test=\"arama\" data-key=\"" + esc(call.id) + "\"");
  }

  const TABS = [["ozet", "Özet"], ["basvurular", "Başvurular"], ["ogrenciler", "Öğrenciler"], ["antrenorler", "Antrenörler"]];

  function manager(box, data, now, door, changed) {
    const isClosed = (call) => CLOSED.indexOf(call.result) !== -1;
    const calls = data.calls.slice().sort((a, b) => isClosed(a) - isClosed(b) || (Date.parse(a.arrivedAt) || Infinity) - (Date.parse(b.arrivedAt) || Infinity) || 0);
    const views = {
      ozet: () => overview(data, now, calls.filter((call) => !isClosed(call)).length),
      basvurular: () => list(calls.map((call) => callRow(call, data.groups, now)).join(""), "Aranacak kimse yok."),
      ogrenciler: () => studentsView(data),
      antrenorler: () => coachesView(data),
    };
    box.innerHTML = "<div class=\"panel\" data-test=\"yonetici-ekrani\">" + head("Yönetici sayfası", data.name) +
      "<div class=\"panel-tabs\" role=\"group\" aria-label=\"Bölüm\">" + TABS.map(([id, label]) => "<button type=\"button\" data-tab=\"" + id + "\" aria-pressed=\"" + (managerTab === id) + "\">" + label + "</button>").join("") + "</div>" + views[managerTab]() + "</div>";
    bindExit(box, door);
    box.querySelectorAll("[data-tab]").forEach((item) => item.addEventListener("click", () => {
      const key = item.getAttribute("data-open");
      managerTab = item.getAttribute("data-tab");
      manager(box, data, now, door, changed);
      const target = key && Array.from(box.querySelectorAll("[data-key]")).find((found) => found.getAttribute("data-key") === key);
      if (target) target.open = true;
      (target ? target.querySelector("summary") : box.querySelector(".panel-tabs [aria-pressed=true]")).focus({ preventScroll: !target });
    }));
    box.querySelectorAll("form[data-pay]").forEach((form) => form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit(form, door, changed, "odeme-isle", { applicationId: form.getAttribute("data-pay"), paid: form.getAttribute("data-paid") === "true" });
    }));
    box.querySelectorAll("form[data-coach]").forEach((form) => form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = form.elements.name.value.trim();
      const email = form.elements.email.value.trim().toLowerCase();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        form.querySelector("[data-error]").textContent = name ? "E-postayı ornek@eposta.com biçiminde yazın." : "Ad soyad yazın.";
        return;
      }
      const groups = Array.from(form.querySelectorAll("[name=groups]:checked"), (input) => input.value);
      submit(form, door, changed, "antrenor-kaydet", { before: form.getAttribute("data-coach"), name, email, groups });
    }));
    box.querySelectorAll("form[data-call]").forEach((form) => form.addEventListener("submit", (event) => {
      event.preventDefault();
      const error = form.querySelector("[data-error]");
      const result = (form.querySelector("[name=result]:checked") || {}).value;
      const group = result === "kabul" ? form.elements.group.value : "";
      if (!result || (result === "kabul" && !group)) {
        error.textContent = result ? "Kaydolacaksa grup seçin." : "Sonucu seçin.";
        return;
      }
      submit(form, door, changed, "arama", { applicationId: form.getAttribute("data-call"), result, group, note: form.elements.note.value.trim() }, result === "kabul" ? { bilgi: "Kaydedilemedi. Grupta yer ya da yazılı ders olmayabilir." } : null);
    }));
  }

  const CODE_LENGTH = 6;

  function login(box, door, done, email) {
    if (!email) {
      box.innerHTML = "<form class=\"panel panel-login\" novalidate data-test=\"giris\"><h1>Derslerinize girin</h1><p>Şifre yok. E-postanıza kod gelir.</p>" +
        "<label class=\"panel-field\">E-posta<input name=\"email\" type=\"email\" autocomplete=\"email\" inputmode=\"email\"></label>" +
        "<p class=\"form-error\" data-error role=\"alert\"></p><button type=\"submit\" class=\"btn btn-primary panel-main\">Kod gönder</button><p class=\"panel-line\">Antrenörler de buradan girer.</p></form>";
      const form = box.querySelector("form");
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const typed = form.elements.email.value.trim().toLowerCase();
        const error = form.querySelector("[data-error]");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) {
          error.textContent = "E-postanızı ornek@eposta.com biçiminde yazın.";
          return;
        }
        door.send("giris-kod", { email: typed }).then((answer) => {
          if (answer.ok) login(box, door, done, typed);
          else error.textContent = reasonText(answer.reason, { bilgi: "E-postanızı ornek@eposta.com biçiminde yazın." });
        });
      });
      return;
    }
    box.innerHTML = "<form class=\"panel panel-login\" novalidate data-test=\"giris-kodu\"><h1>Kodu yazın</h1><p>" + esc(email) + " kayıtlıysa 6 haneli kod gönderildi.</p>" +
      "<fieldset class=\"panel-code\"><legend class=\"sr-only\">6 haneli kod</legend>" + Array.from({ length: CODE_LENGTH }, (_, index) =>
        "<input inputmode=\"numeric\" pattern=\"[0-9]*\" aria-label=\"" + (index + 1) + ". hane\"" + (index === 0 ? " autocomplete=\"one-time-code\"" : " maxlength=\"1\"") + ">").join("") + "</fieldset>" +
      "<p class=\"form-error\" data-error role=\"alert\"></p><p class=\"panel-line\">Kod gelmediyse gereksiz klasörüne bakın.</p>" +
      "<button type=\"button\" class=\"link\" data-again>E-postayı değiştir ya da yeni kod iste</button></form>";
    const inputs = Array.from(box.querySelectorAll(".panel-code input"));
    const error = box.querySelector("[data-error]");
    let sending = false;
    const enter = () => {
      const code = inputs.map((input) => input.value).join("");
      if (sending || code.length !== CODE_LENGTH) return;
      sending = true;
      door.send("giris-onay", { email, code }).then((answer) => {
        sending = false;
        if (answer.ok) {
          done(answer);
          return;
        }
        error.textContent = reasonText(answer.reason);
        inputs.forEach((input) => { input.value = ""; });
        inputs[0].focus();
      });
    };
    const spread = (from, text) => {
      const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH - from).split("");
      digits.forEach((digit, offset) => { inputs[from + offset].value = digit; });
      inputs[Math.min(from + digits.length, CODE_LENGTH - 1)].focus();
      enter();
    };
    inputs.forEach((input, index) => {
      input.addEventListener("input", () => {
        const text = input.value;
        input.value = "";
        spread(index, text);
      });
      input.addEventListener("paste", (event) => {
        event.preventDefault();
        spread(0, event.clipboardData.getData("text"));
      });
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Backspace" || input.value || index === 0) return;
        event.preventDefault();
        inputs[index - 1].value = "";
        inputs[index - 1].focus();
      });
    });
    box.querySelector("[data-again]").addEventListener("click", () => login(box, door, done));
    box.querySelector("form").addEventListener("submit", (event) => event.preventDefault());
    inputs[0].focus();
  }

  function openTab(id) {
    managerTab = id;
  }

  return { parent, coach, manager, login, reasonText, openTab };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.account = (function () {
  const App = globalThis.App;
  const KEY = "oturum";

  function token() {
    try {
      return globalThis.localStorage.getItem(KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function keep(value) {
    try {
      if (value) globalThis.localStorage.setItem(KEY, value);
      else globalThis.localStorage.removeItem(KEY);
    } catch (error) {
      return;
    }
  }

  async function send(type, payload) {
    const body = Object.assign({ type }, payload, token() ? { token: token() } : {});
    const answer = (await App.records.ask(body)) || { ok: false, reason: "baglanti" };
    if (type === "giris-onay" && answer.ok) keep(answer.token);
    if (type === "cikis" || answer.reason === "oturum") keep("");
    return answer;
  }

  const door = { send };

  async function show(main) {
    main.setAttribute("data-state", "profil:hesap");
    main.innerHTML = "<div class=\"panel-page\"><div data-panel></div></div>";
    const box = main.querySelector("[data-panel]");
    const again = () => show(main);
    if (!token()) {
      App.panel.login(box, door, again);
      return;
    }
    box.innerHTML = "<p class=\"panel-line\">Yükleniyor</p>";
    const data = await send("panel", {});
    if (!main.contains(box)) return;
    if (!data.ok) {
      if (data.reason === "oturum") {
        again();
        return;
      }
      box.innerHTML = "<div class=\"panel\"><p role=\"alert\">" + App.ui.esc(App.panel.reasonText(data.reason)) + "</p><button type=\"button\" class=\"btn btn-primary\" data-retry>Yeniden dene</button></div>";
      box.querySelector("[data-retry]").addEventListener("click", again);
      return;
    }
    door.exit = () => send("cikis", {}).then(() => {
      keep("");
      again();
    });
    if (data.role === "veli") App.panel.parent(box, data, App.store.now(), door);
    else if (data.role === "yonetici") App.panel.manager(box, data, App.store.now(), door, again);
    else App.panel.coach(box, data, App.store.now(), door, again);
  }

  return { show };
})();

;
globalThis.App = globalThis.App || {};

globalThis.App.trial = (function () {
  const App = globalThis.App;
  const KEY = "deneme-sayfalari";
  const NOW = "2027-02-12T18:00:00+03:00";
  const LINK = "https://meet.google.com/ornek-ders";
  const SATURDAY = "Başlangıç · Cumartesi 10:00";
  const FRIDAY = "Başlangıç · Cuma 17:00";
  const SUNDAY = "Orta · Pazar 11:00";
  const GROUP_SIZE = 4;
  const PARENT_CHILD = "c1";
  const PARENT_EMAIL = "elif@ornek.com";
  const TOPICS = ["Tahta ve taşların adı", "Piyon", "Kale", "Fil"];

  function lessonsFor(group, firstDay, hour, link) {
    const first = Date.parse(firstDay + "T" + hour + ":00+03:00");
    return TOPICS.map((topic, index) => {
      const start = first + index * 7 * 24 * 60 * 60 * 1000;
      return { id: firstDay + "-" + index, group, topic, link, startsAt: new Date(start).toISOString(), endsAt: new Date(start + 40 * 60 * 1000).toISOString(), status: "planlandi", absent: [], learned: "", home: "" };
    });
  }

  function fresh() {
    const saturday = lessonsFor(SATURDAY, "2027-02-06", "10:00", LINK);
    const friday = lessonsFor(FRIDAY, "2027-02-05", "17:00", LINK);
    const sunday = lessonsFor(SUNDAY, "2027-02-07", "11:00", "");
    const note = { status: "yapildi", learned: "Altı taşın adını ve tahtadaki yerini.", home: "Tahtayı birlikte kurun, taşların adını sorun." };
    [saturday, friday, sunday].forEach((lessons) => Object.assign(lessons[0], note));
    return {
      role: "",
      lessons: [].concat(saturday, friday, sunday),
      coaches: [{ name: "Ahmet Örnek", email: "ahmet@ornek.com", groups: [SATURDAY, FRIDAY] }, { name: "Selin Örnek", email: "selin@ornek.com", groups: [SUNDAY] }],
      students: [
        { id: PARENT_CHILD, name: "Ada", age: 7, level: "Başlangıç", group: SATURDAY, parent: "Elif Örnek", paid: false, since: 0 },
        { id: "c2", name: "Efe", age: 7, level: "Başlangıç", group: SATURDAY, parent: "Murat Örnek", paid: true, since: 0 },
        { id: "c3", name: "Mira", age: 6, level: "Başlangıç", group: FRIDAY, parent: "Deniz Örnek", paid: true, since: 0 },
        { id: "c4", name: "Su", age: 9, level: "Orta", group: SUNDAY, parent: "Ece Örnek", paid: true, since: 0 },
      ],
      calls: [
        { id: "b1", child: "Can", birthYear: "2019", parent: "Kerem Örnek", phone: "0500 000 00 00", level: "Başlangıç", slot: "Cumartesi 10:00", callTime: "Akşam", arrivedAt: "2027-02-10T14:00:00+03:00", result: "", group: "", note: "" },
        { id: "b2", child: "Defne", birthYear: "2020", parent: "Aslı Örnek", phone: "0500 000 00 00", level: "Başlangıç", slot: "Cuma 17:00", callTime: "Öğlen", arrivedAt: "2027-02-12T15:00:00+03:00", result: "", group: "", note: "" },
      ],
    };
  }

  function load() {
    try {
      return JSON.parse(globalThis.sessionStorage.getItem(KEY)) || fresh();
    } catch (error) {
      return fresh();
    }
  }

  let world = load();
  const now = () => new Date(NOW);

  function keep() {
    try {
      globalThis.sessionStorage.setItem(KEY, JSON.stringify(world));
    } catch (error) {
      return;
    }
  }

  const coachOf = (group) => (world.coaches.find((coach) => coach.groups.indexOf(group) !== -1) || { name: "" }).name;
  const lessonsOf = (student) => world.lessons.filter((lesson) => lesson.group === student.group && Date.parse(lesson.startsAt) > student.since);
  const isAhead = (lesson) => lesson.status === "planlandi" && Date.parse(lesson.endsAt) > now().getTime();
  const withChildren = (lesson) => Object.assign({}, lesson, { children: world.students.filter((student) => student.group === lesson.group && Date.parse(lesson.startsAt) > student.since) });

  function counts(student) {
    const lessons = lessonsOf(student);
    return { lessons, taken: lessons.filter((lesson) => lesson.status === "yapildi").length, total: lessons.length, next: lessons.find(isAhead) || null };
  }

  function parentPanel() {
    const student = world.students.find((item) => item.id === PARENT_CHILD);
    const { lessons, taken, total, next } = counts(student);
    return {
      name: student.parent,
      children: [{
        id: student.id, name: student.name, status: "Aktif", group: student.group, coach: coachOf(student.group), paid: student.paid, taken, total, next,
        past: lessons.filter((lesson) => lesson.status === "yapildi").map((lesson) => Object.assign({}, lesson, { attended: lesson.absent.indexOf(student.id) === -1 })),
        upcoming: lessons.filter(isAhead),
      }],
    };
  }

  function coachPanel() {
    const me = world.coaches[0];
    return { name: me.name, lessons: world.lessons.filter((lesson) => me.groups.indexOf(lesson.group) !== -1).map(withChildren) };
  }

  function groupInfo(name) {
    const next = world.lessons.find((lesson) => lesson.group === name && isAhead(lesson));
    return { name, coach: coachOf(name), taken: world.students.filter((student) => student.group === name).length, size: GROUP_SIZE, next: next ? next.startsAt : null };
  }

  function managerPanel() {
    return {
      name: "",
      lessons: world.lessons.map(withChildren),
      groups: [SATURDAY, FRIDAY, SUNDAY].map(groupInfo),
      coaches: world.coaches,
      calls: world.calls,
      students: world.students.map((student) => {
        const { taken, total, next } = counts(student);
        return Object.assign({}, student, { taken, total, next: next ? next.startsAt : null, coach: coachOf(student.group), phone: "0500 000 00 00" });
      }),
    };
  }

  function saveCoach(payload) {
    const others = world.coaches.filter((coach) => coach.email !== payload.before);
    if (others.some((coach) => coach.email === payload.email)) return "eposta";
    const next = { name: payload.name, email: payload.email, groups: payload.groups };
    world.coaches = payload.before ? world.coaches.map((coach) => (coach.email === payload.before ? next : coach)) : world.coaches.concat(next);
    return "";
  }

  function saveCall(payload) {
    const call = world.calls.find((item) => item.id === payload.applicationId);
    const others = world.students.filter((student) => student.id !== call.id);
    if (payload.result === "kabul" && others.filter((student) => student.group === payload.group).length >= GROUP_SIZE) return "bilgi";
    Object.assign(call, { result: payload.result, group: payload.group, note: payload.note });
    const age = now().getFullYear() - Number(call.birthYear);
    world.students = payload.result === "kabul" ? others.concat({ id: call.id, name: call.child, age, level: call.level, group: payload.group, parent: call.parent, paid: false, since: now().getTime() }) : others;
    return "";
  }

  const ACTIONS = {
    "antrenor-kaydet": saveCoach,
    arama: saveCall,
    "odeme-isle": (payload) => { world.students.find((student) => student.id === payload.applicationId).paid = payload.paid; },
    "ders-link": (payload) => { world.lessons.filter((lesson) => lesson.group === payload.group && lesson.status === "planlandi").forEach((lesson) => { lesson.link = payload.link; }); },
    "ders-isle": (payload) => { Object.assign(world.lessons.find((lesson) => lesson.id === payload.lessonId), { status: "yapildi", absent: payload.absent, learned: payload.learned, home: payload.home }); },
  };

  function send(type, payload) {
    const reason = ACTIONS[type](payload);
    keep();
    return Promise.resolve(reason ? { ok: false, reason } : { ok: true });
  }

  function entrance() {
    return "<form class=\"panel panel-login\" novalidate data-test=\"giris\"><h1>Derslerinize girin</h1><p>Şifre yok. E-postanıza kod gelir.</p>" +
      "<label class=\"panel-field\">E-posta<input name=\"email\" type=\"email\" autocomplete=\"off\" value=\"" + PARENT_EMAIL + "\"></label>" +
      "<button type=\"submit\" class=\"btn btn-primary panel-main\">Giriş yap</button><p class=\"panel-line\">Bu bir örnek. Kod istemeden açılır.</p>" +
      "<p class=\"staff-entry\"><button type=\"button\" class=\"link\" data-role=\"antrenor\">Antrenör girişi</button><button type=\"button\" class=\"link\" data-role=\"yonetici\">Yönetici girişi</button></p></form>";
  }

  function enter(main, role) {
    world.role = role;
    if (!role) App.panel.openTab("ozet");
    keep();
    draw(main);
    globalThis.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  function draw(main) {
    main.innerHTML = "<div class=\"panel-page\" data-panel></div>";
    const box = main.querySelector("[data-panel]");
    const door = { send, exit: () => enter(main, "") };
    const again = () => draw(main);
    if (world.role === "veli") App.panel.parent(box, parentPanel(), now(), door);
    else if (world.role === "antrenor") App.panel.coach(box, coachPanel(), now(), door, again);
    else if (world.role === "yonetici") App.panel.manager(box, managerPanel(), now(), door, again);
    else {
      box.innerHTML = entrance();
      box.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        enter(main, "veli");
      });
      box.querySelectorAll("[data-role]").forEach((item) => item.addEventListener("click", () => enter(main, item.getAttribute("data-role"))));
    }
    box.addEventListener("click", (event) => {
      const link = event.target.closest("a[target=_blank], a[href^='tel:']");
      if (!link) return;
      event.preventDefault();
      App.ui.toast("Denemede \"" + link.textContent.trim() + "\" açılmaz. Gerçek sitede açılır.");
    });
  }

  App.router.register({ name: "deneme", role: "genel", title: "Giriş", render: draw });

  return {};
})();

;
(function () {
  const App = globalThis.App;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let previousStep = null;
  const loads = {};
  function load(src) {
    if (!loads[src]) loads[src] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    return loads[src];
  }
  function animate(target, options) {
    if (!motion.matches && globalThis.anime) anime(Object.assign({ targets: target, duration: 360, easing: 'easeOutQuad' }, options));
  }
  function pawn(step, offset) {
    const marker = document.createElement('span');
    marker.className = 'fx-pawn';
    marker.textContent = '♟';
    marker.setAttribute('aria-hidden', 'true');
    step.append(marker);
    animate(marker, { translateX: [offset, 0], translateY: [-5, 0] });
  }
  function enhance() {
    const main = document.getElementById('app');
    const step = main.querySelector('.step-now');
    if (step && !step.querySelector('.fx-pawn')) {
      const steps = Array.from(step.parentElement.children);
      const index = steps.indexOf(step);
      const key = steps.map(item => item.textContent.trim()).join('|');
      const offset = previousStep && previousStep.key === key && index === previousStep.index + 1 ? -step.getBoundingClientRect().width : 0;
      pawn(step, offset);
      previousStep = { key, index };
    }
    main.querySelectorAll('.hero-path-steps, .how, .steps-list').forEach(list => {
      if (list.classList.contains('fx-path')) return;
      list.classList.add('fx-path');
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        list.classList.add('fx-path-in');
        if (!motion.matches) Array.from(list.children).forEach((item, i) => animate(item, { opacity: [0.45, 1], translateY: [5, 0], delay: i * 65 }));
        observer.disconnect();
      });
      observer.observe(list);
      observers.push(observer);
    });
    countUp(main);
    stagger(main);
    main.querySelectorAll('.success-mark, .level-result .level-big').forEach(item => {
      if (item.classList.contains('fx-success')) return;
      item.classList.add('fx-success');
    });
  }
  function light() {
    return innerWidth < 700 || Boolean(navigator.connection?.saveData);
  }
  const CONFETTI = ['var(--red)', 'var(--green)', 'var(--ink)', 'var(--warn-line)', 'var(--board-dark)'];
  function confetti(origin) {
    if (motion.matches) return;
    load('vendor/animejs/anime.min.js').then(() => {
      if (motion.matches || !globalThis.anime) return;
      const layer = document.createElement('div');
      layer.className = 'fx-confetti';
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('data-test', 'konfeti');
      const box = origin && origin.isConnected ? origin.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: innerHeight / 3 };
      const x = Math.min(innerWidth - 20, Math.max(20, box.left + box.width / 2));
      const y = Math.max(40, Math.min(innerHeight * 0.6, box.top + 20));
      const count = light() ? 18 : 42;
      const pieces = [];
      for (let i = 0; i < count; i++) {
        const piece = document.createElement('span');
        piece.style.left = x + 'px';
        piece.style.top = y + 'px';
        piece.style.background = CONFETTI[i % CONFETTI.length];
        if (i % 3 === 0) piece.classList.add('fx-round');
        layer.append(piece);
        pieces.push(piece);
      }
      document.body.append(layer);
      const spread = Math.min(innerWidth * 0.45, 360);
      anime({
        targets: pieces,
        translateX: () => anime.random(-spread, spread),
        translateY: [{ value: () => anime.random(-220, -80), duration: 420, easing: 'easeOutCubic' }, { value: () => anime.random(180, 420), duration: light() ? 900 : 1300, easing: 'easeInQuad' }],
        rotate: () => anime.random(-540, 540),
        opacity: [{ value: 1, duration: 120 }, { value: 0, delay: light() ? 900 : 1300, duration: 300 }],
        delay: anime.stagger(6),
        complete: () => layer.remove(),
      });
      setTimeout(() => layer.remove(), 3200);
    }).catch(() => {});
  }
  function countUp(root) {
    root.querySelectorAll('[data-count]:not(.fx-counted)').forEach(item => {
      item.classList.add('fx-counted');
      const target = Number(item.getAttribute('data-count'));
      if (motion.matches || !globalThis.anime || !Number.isFinite(target)) return;
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        const value = { n: 0 };
        item.textContent = '0';
        anime({ targets: value, n: target, round: 1, duration: light() ? 600 : 1100, easing: 'easeOutExpo', update: () => { item.textContent = String(value.n); } });
        const badge = item.closest('.fx-pop');
        if (badge) anime({ targets: badge, scale: [0.85, 1], opacity: [0, 1], duration: 420, easing: 'easeOutBack' });
      });
      observer.observe(item);
      observers.push(observer);
    });
  }
  function stagger(root) {
    if (motion.matches || !globalThis.anime) return;
    root.querySelectorAll('.reveal:not(.fx-staged)').forEach(section => {
      section.classList.add('fx-staged');
      const kids = Array.from(section.querySelectorAll('.why-grid > li, .plans > li, .levels > li, .learn > div, .piyon-strip > *'));
      if (!kids.length) return;
      kids.forEach(kid => { kid.style.opacity = '0'; });
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        anime({ targets: kids, opacity: [0, 1], translateY: [light() ? 10 : 24, 0], delay: anime.stagger(light() ? 40 : 90), duration: light() ? 380 : 620, easing: 'easeOutCubic' });
      }, { rootMargin: '0px 0px -8% 0px' });
      observer.observe(section);
      observers.push(observer);
    });
  }
  let observers = [];
  function clear() {
    observers.forEach(observer => observer.disconnect());
    observers = [];
    if (globalThis.anime) anime.remove(document.querySelectorAll('#app *, #app'));
    document.querySelectorAll('.fx-pawn, .fx-path > *, #app, .fx-staged *').forEach(item => { item.style.removeProperty('transform'); item.style.removeProperty('opacity'); });
    document.querySelectorAll('.fx-confetti').forEach(item => item.remove());
  }
  function mount() {
    enhance();
    const heading = document.querySelector('#app h1');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    if (!document.startViewTransition) animate(document.getElementById('app'), { opacity: [0.6, 1], duration: 140 });
  }
  App.fx = { clear, mount, confetti };
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(enhance).observe(document.getElementById('app'), { childList: true, subtree: true });
    if (!motion.matches) load('vendor/animejs/anime.min.js').then(() => enhance()).catch(() => {});
  });
  motion.addEventListener('change', () => {
    clear();
    if (!motion.matches) load('vendor/animejs/anime.min.js').catch(() => {});
  });
})();

;
(function () {
  const SHORTEST_MS = 90;
  const BUZZ_MS = 10;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let held = null;
  let since = 0;
  let timer = 0;
  let touched = null;

  function pressable(node) {
    const host = node instanceof Element ? node.closest("a, button, label, summary") : null;
    if (!host || host.matches(":disabled, [aria-disabled='true']") || (host.control && host.control.disabled)) return null;
    return getComputedStyle(host).getPropertyValue("--press").trim() ? host : null;
  }

  function release() {
    clearTimeout(timer);
    if (held) held.classList.remove("is-pressed");
    held = null;
  }

  document.addEventListener("pointerdown", (event) => {
    release();
    touched = null;
    if (!event.isPrimary || event.button !== 0) return;
    held = pressable(event.target);
    if (!held) return;
    since = performance.now();
    held.classList.add("is-pressed");
    if (event.pointerType === "touch") touched = held;
  });

  document.addEventListener("pointerup", () => {
    timer = setTimeout(release, Math.max(0, SHORTEST_MS - (performance.now() - since)));
  });

  ["pointercancel", "dragstart"].forEach((name) => document.addEventListener(name, () => {
    release();
    touched = null;
  }));

  document.addEventListener("click", (event) => {
    const host = touched;
    touched = null;
    if (!host || !event.isTrusted || !host.contains(event.target) || calm.matches || !navigator.vibrate) return;
    navigator.vibrate(BUZZ_MS);
  }, true);
})();
