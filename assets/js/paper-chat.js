/* "Ask AI" chat for publications: opens a dialog per paper and streams answers
   from the Worker (see worker/). Conversations live only in this page session. */
(function () {
  var dialog = document.getElementById('paper-chat');
  var buttons = document.querySelectorAll('.pub__ask');
  if (!dialog || !buttons.length || typeof dialog.showModal !== 'function') {
    buttons.forEach(function (b) { b.hidden = true; });
    return;
  }

  var endpoint = dialog.getAttribute('data-endpoint');
  var titleEl = dialog.querySelector('.chat__title');
  var log = dialog.querySelector('.chat__log');
  var empty = dialog.querySelector('.chat__empty');
  var form = dialog.querySelector('.chat__form');
  var input = dialog.querySelector('.chat__input');
  var send = dialog.querySelector('.chat__send');
  var modeButtons = dialog.querySelectorAll('.chat__mode');

  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var statusUrl = endpoint.replace(/\/chat$/, '/status');
  var offlineNote = dialog.querySelector('.chat__offline');
  var paper = null;          // current paper id
  var mode = 'assistant';
  var sessions = {};         // "paper|mode" -> [{role, content}]
  var controller = null;     // AbortController of the running request
  var opener = null;
  var view = 0;
  var closeTimer = 0;
  var pinned = true;

  function key() { return paper + '|' + mode; }
  function history() { return sessions[key()] || (sessions[key()] = []); }

  /* Minimal, safe Markdown: escape first, then bold/italic/code, lists and paragraphs. */
  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function inline(s) {
    return s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  }
  function render(md) {
    var out = [], list = null;
    escapeHtml(md.trim()).split(/\n/).forEach(function (line) {
      var m = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
      if (m) {
        var tag = m[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { if (list) out.push('</' + list.tag + '>'); list = { tag: tag }; out.push('<' + tag + '>'); }
        out.push('<li>' + inline(m[2]) + '</li>');
        return;
      }
      if (list) { out.push('</' + list.tag + '>'); list = null; }
      if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    });
    if (list) out.push('</' + list.tag + '>');
    return out.join('');
  }

  function bubble(role, content) {
    var el = document.createElement('div');
    el.className = 'chat__msg chat__msg--' + role;
    var body = document.createElement('div');
    body.className = 'chat__bubble';
    if (role === 'user') body.textContent = content; else body.innerHTML = render(content);
    el.appendChild(body);
    log.appendChild(el);
    return body;
  }

  function scrollDown() { pinned = true; log.scrollTop = log.scrollHeight; }
  function follow(msg) {
    if (!pinned) return;
    var bottom = log.scrollHeight - log.clientHeight;
    if (!msg) { log.scrollTop = bottom; return; }
    var start = msg.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 12;
    log.scrollTop = Math.min(bottom, Math.max(0, start));
  }
  log.addEventListener('scroll', function () {
    pinned = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
  }, { passive: true });

  /* Completed lines keep their DOM. Only the unfinished line is parsed again. */
  function streamRenderer(body) {
    body.textContent = '';
    var scratch = document.createElement('div');
    var pending = '', list = null, active = null;
    function line(text, complete) {
      if (active) active.remove();
      scratch.innerHTML = render(text);
      active = scratch.firstElementChild;
      if (active) {
        if (list && active.tagName === list.tagName) {
          active = active.firstElementChild;
          list.appendChild(active);
        } else body.appendChild(active);
      }
      if (complete) {
        if (!active || active.tagName === 'P') list = null;
        else if (active.tagName !== 'LI') list = active;
        active = null;
      }
    }
    return function (text) {
      var lines = (pending + text).split('\n');
      pending = lines.pop();
      lines.forEach(function (text) { line(text, true); });
      line(pending, false);
    };
  }

  function redraw() {
    log.querySelectorAll('.chat__msg').forEach(function (n) { n.remove(); });
    var msgs = history();
    empty.hidden = msgs.length > 0;
    dialog.querySelectorAll('[data-for]').forEach(function (n) { n.hidden = n.getAttribute('data-for') !== mode; });
    msgs.forEach(function (m) { bubble(m.role, m.content); });
    modeButtons.forEach(function (b) {
      var on = b.getAttribute('data-mode') === mode;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    input.placeholder = mode === 'author' ? 'Ask the author about this work' : 'Ask a question about this paper';
    scrollDown();
  }

  function setBusy(busy) {
    dialog.classList.toggle('is-busy', busy);
    log.setAttribute('aria-busy', String(busy));
    send.setAttribute('aria-label', busy ? 'Stop' : 'Send');
    send.title = busy ? 'Stop' : 'Send';
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  }

  async function ask(text) {
    text = text.trim();
    if (!text || controller || !dialog.open || dialog.classList.contains('is-closing')) return;
    var requestView = view;
    var msgs = history();
    msgs.push({ role: 'user', content: text });
    empty.hidden = true;
    bubble('user', text);
    input.value = '';
    autosize();

    var wrap = document.createElement('div');
    wrap.className = 'chat__msg chat__msg--assistant is-pending';
    var body = document.createElement('div');
    body.className = 'chat__bubble';
    body.innerHTML = '<span class="chat__typing" aria-label="Thinking"><i></i><i></i><i></i></span>';
    wrap.appendChild(body);
    log.appendChild(wrap);
    scrollDown();

    var request = new AbortController();
    controller = request;
    setBusy(true);
    var answer = '', shown = 0, failed = null, timer = 0, settle = null, append = null;
    /* Batch updates at 20 Hz, independent of the display's refresh rate. */
    var paint = function () {
      timer = 0;
      if (request.signal.aborted || requestView !== view) return;
      var next = motion.matches ? answer.length : Math.min(answer.length, shown + Math.max(12, Math.ceil(answer.length / 30)));
      if (next > shown) {
        if (!append) append = streamRenderer(body);
        append(answer.slice(shown, next));
        shown = next;
        follow(wrap);
      }
      if (shown < answer.length) timer = window.setTimeout(paint, 50);
      else if (settle) settle();
    };
    request.signal.addEventListener('abort', function () {
      window.clearTimeout(timer);
      if (settle) settle();
    }, { once: true });
    try {
      var res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper: paper, mode: mode, messages: msgs.slice(-12) }),
        signal: request.signal
      });
      if (!res.ok || !res.body) {
        var info = {};
        try { info = await res.json(); } catch (e) {}
        if (res.status === 503) setOnline(false);
        throw new Error(info.error || 'The assistant is unavailable right now. Please try again later.');
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buffer = '';
      for (;;) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        var events = buffer.split('\n\n');
        buffer = events.pop();
        events.forEach(function (ev) {
          if (ev.indexOf('data: ') !== 0) return;          // keep-alive comments
          var data;
          try { data = JSON.parse(ev.slice(6)); } catch (e) { return; }
          if (data.type === 'text') {
            if (!answer) wrap.classList.remove('is-pending');
            answer += data.text;
            if (!timer && !request.signal.aborted) timer = window.setTimeout(paint, 50);
          } else if (data.type === 'error') {
            failed = data.message;
          }
        });
      }
      if (answer && shown < answer.length && !request.signal.aborted) await new Promise(function (r) { settle = r; });
    } catch (err) {
      if (err.name !== 'AbortError') failed = err.message || 'Network error. Please try again.';
    }
    window.clearTimeout(timer);
    if (answer) msgs.push({ role: 'assistant', content: answer });
    else msgs.pop();
    controller = null;
    if (requestView !== view) {
      if (dialog.open && !dialog.classList.contains('is-closing')) redraw();
      setBusy(false);
      return;
    }
    wrap.classList.remove('is-pending');
    if (answer) {
      body.innerHTML = render(answer);
    } else {
      wrap.classList.add('chat__msg--error');
      body.textContent = failed || 'Stopped.';
      if (failed) input.value = text;
    }
    if (answer && failed) {
      var note = document.createElement('p');
      note.className = 'chat__error-note';
      note.textContent = failed;
      body.appendChild(note);
    }
    follow(answer ? wrap : null);
    setBusy(false);
    if (dialog.open && !dialog.classList.contains('is-closing') && document.activeElement === send) input.focus({ preventScroll: true });
  }

  function setOnline(on) {
    offlineNote.hidden = on;
    input.disabled = !on;
    send.disabled = !on;
    dialog.querySelectorAll('.chat__chip').forEach(function (c) { c.disabled = !on; });
  }

  function checkStatus() {
    fetch(statusUrl, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { setOnline(!!d.online); })
      .catch(function () { setOnline(true); });   // unknown: let the request itself report
  }

  function open(btn) {
    view++;
    window.clearTimeout(closeTimer);
    dialog.classList.remove('is-closing');
    dialog.querySelector('.chat__panel').inert = false;
    checkStatus();
    opener = btn;
    paper = btn.getAttribute('data-paper');
    titleEl.textContent = btn.getAttribute('data-title');
    redraw();
    dialog.showModal();
    document.documentElement.classList.add('chat-open');
    scrollDown();
    input.focus({ preventScroll: true });
  }

  function finishClose() {
    window.clearTimeout(closeTimer);
    dialog.close();
    dialog.classList.remove('is-closing');
  }

  function close() {
    if (!dialog.open || dialog.classList.contains('is-closing')) return;
    view++;
    if (controller) controller.abort();
    if (motion.matches) { finishClose(); return; }
    dialog.classList.add('is-closing');
    dialog.querySelector('.chat__panel').inert = true;
    /* Keep the dialog in the top layer until its exit finishes. */
    closeTimer = window.setTimeout(finishClose, 280);
  }

  buttons.forEach(function (b) { b.addEventListener('click', function () { open(b); }); });

  dialog.addEventListener('close', function () {
    if (controller) controller.abort();
    document.documentElement.classList.remove('chat-open');
    if (opener) opener.focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
  dialog.addEventListener('animationend', function (e) {
    if (e.target === dialog && e.animationName === 'chat-out') finishClose();
  });
  motion.addEventListener('change', function () {
    if (motion.matches && dialog.classList.contains('is-closing')) finishClose();
  });
  dialog.addEventListener('click', function (e) {
    if (e.target === dialog) close();               // click on the backdrop
    var action = e.target.closest('[data-chat]');
    if (action && action.getAttribute('data-chat') === 'close') close();
    if (action && action.getAttribute('data-chat') === 'reset' && !controller) { sessions[key()] = []; redraw(); input.focus(); }
    var chip = e.target.closest('.chat__chip');
    if (chip) ask(chip.textContent);
  });
  modeButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      if (controller) return;
      mode = b.getAttribute('data-mode');
      redraw();
      input.focus();
    });
    b.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var other = Array.prototype.find.call(modeButtons, function (x) { return x !== b; });
      other.focus();
      other.click();
    });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (controller) controller.abort(); else ask(input.value);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  input.addEventListener('input', autosize);
})();
