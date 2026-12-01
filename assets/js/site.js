// Mobile drawer: toggle, close on Escape, on link click, and on outside click.
(function () {
  var root = document.documentElement;
  var btn = document.querySelector('.drawer-toggle');
  var drawer = document.getElementById('drawer');
  if (!btn || !drawer) return;

  function setOpen(open) {
    root.classList.toggle('drawer-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  btn.addEventListener('click', function () { setOpen(!root.classList.contains('drawer-open')); });
  drawer.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && root.classList.contains('drawer-open')) { setOpen(false); btn.focus(); }
  });
  document.addEventListener('click', function (e) {
    if (root.classList.contains('drawer-open') && !drawer.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
})();
