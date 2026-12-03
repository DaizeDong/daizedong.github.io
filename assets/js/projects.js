/* Project card filters: one pressed button per group; cards outside the area are hidden. */
(function () {
  document.querySelectorAll('.filters[data-filter-for]').forEach(function (bar) {
    var list = document.getElementById(bar.getAttribute('data-filter-for'));
    if (!list) return;
    var cards = Array.prototype.slice.call(list.children);
    bar.hidden = false;
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('.filter');
      if (!btn) return;
      var area = btn.getAttribute('data-area');
      bar.querySelectorAll('.filter').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      var apply = function () {
        cards.forEach(function (c) { c.hidden = area !== 'all' && c.getAttribute('data-area') !== area; });
      };
      if (document.startViewTransition && document.documentElement.classList.contains('motion')) {
        document.startViewTransition(apply);
      } else {
        apply();
      }
    });
  });
})();
