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
