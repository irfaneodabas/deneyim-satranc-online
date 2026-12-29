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
