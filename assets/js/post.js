/* Blog post helpers: math, contents list, heading anchors, tables, BibTeX copy, reading progress. */
(function () {
  var body = document.querySelector('.post__body');
  if (!body) return;

  /* Math (only when the post loaded KaTeX). */
  if (window.renderMathInElement) {
    window.renderMathInElement(body, {
      delimiters: [
        { left: '\\[', right: '\\]', display: true },
        { left: '\\(', right: '\\)', display: false },
        { left: '$$', right: '$$', display: true }
      ],
      throwOnError: false
    });
    /* Keep punctuation that follows inline math on the same line as the math. */
    body.querySelectorAll('.katex').forEach(function (k) {
      if (k.closest('.katex-display')) return;
      var next = k.nextSibling;
      if (!next || next.nodeType !== 3 || !/^[,.;:!?)]/.test(next.data)) return;
      var span = document.createElement('span');
      span.className = 'nowrap';
      k.parentNode.insertBefore(span, k);
      span.appendChild(k);
      span.appendChild(document.createTextNode(next.data.charAt(0)));
      next.data = next.data.slice(1);
    });
  }

  /* Wide tables scroll inside their own box instead of the page. */
  body.querySelectorAll('table').forEach(function (t, i) {
    if (t.parentElement.classList.contains('table-wrap')) return;
    var w = document.createElement('div');
    w.className = 'table-wrap';
    w.tabIndex = 0;
    w.setAttribute('role', 'region');
    w.setAttribute('aria-label', 'Table ' + (i + 1));
    t.parentNode.insertBefore(w, t);
    w.appendChild(t);
  });

  /* Heading anchors and the contents list. */
  var heads = Array.prototype.filter.call(body.querySelectorAll('h2[id], h3[id]'), function (h) {
    return !h.closest('.footnotes') && !h.classList.contains('cite__title');
  });
  heads.forEach(function (h) {
    var a = document.createElement('a');
    a.className = 'heading-anchor';
    a.href = '#' + h.id;
    a.setAttribute('aria-label', 'Link to this section');
    a.textContent = '#';
    h.appendChild(a);
  });

  var toc = document.querySelector('.toc');
  if (toc) {
    var links = {};
    toc.querySelectorAll('a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    heads = heads.filter(function (h) { return links[h.id]; });

    /* The current section is the last heading above the top third of the screen. Checked once
       per frame while scrolling; reading a few heading positions is cheap. */
    var current = null, queuedSpy = false;
    var spy = function () {
      queuedSpy = false;
      var line = window.innerHeight * 0.33, active = null;
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].getBoundingClientRect().top <= line) active = heads[i].id; else break;
      }
      if (active !== current) {
        if (current) links[current].removeAttribute('aria-current');
        if (active) links[active].setAttribute('aria-current', 'true');
        current = active;
      }
    };
    window.addEventListener('scroll', function () {
      if (!queuedSpy) { queuedSpy = true; window.requestAnimationFrame(spy); }
    }, { passive: true });
    spy();
  }

  /* BibTeX copy. */
  var copy = document.querySelector('.cite__copy');
  if (copy && navigator.clipboard) {
    copy.addEventListener('click', function () {
      navigator.clipboard.writeText(document.querySelector('.cite__bib').textContent).then(function () {
        copy.textContent = 'Copied';
        window.setTimeout(function () { copy.textContent = 'Copy'; }, 1600);
      });
    });
  } else if (copy) {
    copy.hidden = true;
  }

  /* Reading progress: CSS scroll timelines when available, otherwise one rAF-throttled listener. */
  var bar = document.querySelector('.read-progress');
  if (bar && !(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'))) {
    var queued = false;
    var update = function () {
      queued = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
    };
    window.addEventListener('scroll', function () {
      if (!queued) { queued = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }
})();
