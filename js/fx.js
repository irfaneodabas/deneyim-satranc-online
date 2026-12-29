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
