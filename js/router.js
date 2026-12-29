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
    if (aliases[hash]) {
      globalThis.location.replace("#" + aliases[hash]);
      return;
    }
    const found = match(hash);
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

  function renderWithTransition() {
    const root = document.documentElement;
    if (calmMotion() || typeof document.startViewTransition !== "function") {
      render();
      return;
    }
    root.setAttribute("data-vt", "on");
    const transition = document.startViewTransition(render);
    const done = () => root.removeAttribute("data-vt");
    const quiet = () => null;
    transition.ready.catch(quiet);
    transition.updateCallbackDone.catch(quiet);
    transition.finished.then(done, done);
  }

  function start() {
    globalThis.addEventListener("hashchange", renderWithTransition);
    globalThis.App.ui.startLive();
    render();
  }

  document.addEventListener("DOMContentLoaded", start);

  return { register, list, roles, example, match, go, home, render, current, aliases, calmMotion };
})();
