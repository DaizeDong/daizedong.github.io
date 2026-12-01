(function () {
  var root = document.documentElement;
  window.setTimeout(function () { root.classList.remove('intro'); }, 1800);

  /* Theme toggle: explicit choice is saved; otherwise the system setting wins. */
  var toggles = document.querySelectorAll('.theme-toggle');
  function currentTheme() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function labelToggles() {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    toggles.forEach(function (b) { b.setAttribute('aria-label', 'Switch to ' + next + ' theme'); });
  }
  function setTheme(t, save) {
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', t);
    if (save) { try { localStorage.setItem('theme', t); } catch (e) {} }
    labelToggles();
    window.setTimeout(function () { root.classList.remove('theme-switching'); }, 400);
  }
  toggles.forEach(function (b) {
    b.addEventListener('click', function () { setTheme(currentTheme() === 'dark' ? 'light' : 'dark', true); });
  });
  labelToggles();
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  var onSystem = function (e) {
    var saved = null;
    try { saved = localStorage.getItem('theme'); } catch (err) {}
    if (saved !== 'light' && saved !== 'dark') setTheme(e.matches ? 'dark' : 'light', false);
  };
  if (mq.addEventListener) mq.addEventListener('change', onSystem);

  /* Mobile drawer. */
  var btn = document.querySelector('.drawer-toggle');
  var drawer = document.getElementById('drawer');
  if (btn && drawer) {
    var setOpen = function (open) {
      root.classList.toggle('drawer-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) { var first = drawer.querySelector('a'); if (first) window.setTimeout(function () { first.focus({ preventScroll: true }); }, 50); }
    };
    btn.addEventListener('click', function () { setOpen(!root.classList.contains('drawer-open')); });
    drawer.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('click', function (e) {
      if (root.classList.contains('drawer-open') && !drawer.contains(e.target) && !btn.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && root.classList.contains('drawer-open')) { setOpen(false); btn.focus(); }
    });
  }

  /* Escape closes an open dropdown and returns focus to its parent link. */
  document.querySelectorAll('.nav__item--has-sub').forEach(function (item) {
    item.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      item.classList.add('is-closed');
      item.querySelector('a').focus();
    });
    item.addEventListener('mouseleave', function () { item.classList.remove('is-closed'); });
    item.addEventListener('focusout', function (e) { if (!item.contains(e.relatedTarget)) item.classList.remove('is-closed'); });
  });

  /* Scroll reveal. Only elements that start below the first screen are hidden,
     so everything visible on load stays fully opaque. */
  if (!root.classList.contains('motion') || !('IntersectionObserver' in window)) return;
  var targets = Array.prototype.slice.call(document.querySelectorAll('.reveal, .section__title'));
  var fold = window.innerHeight;
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      el.classList.remove('is-pending');
      el.classList.add('is-shown');
      io.unobserve(el);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  var lastParent = null, step = 0;
  targets.forEach(function (el) {
    if (el.getBoundingClientRect().top < fold) return;
    var parent = el.closest('.section');
    step = parent === lastParent ? step + 1 : 0;
    lastParent = parent;
    el.style.setProperty('--reveal-delay', Math.min(step, 3) * 0.05 + 's');
    el.classList.add('is-pending');
    io.observe(el);
  });
  window.addEventListener('beforeprint', function () {
    targets.forEach(function (el) { el.classList.remove('is-pending'); el.classList.add('is-shown'); });
  });
})();
