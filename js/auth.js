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
