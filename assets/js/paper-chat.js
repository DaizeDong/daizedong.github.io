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

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var statusUrl = endpoint.replace(/\/chat$/, '/status');
  var offlineNote = dialog.querySelector('.chat__offline');
  var online = true;
  var paper = null;          // current paper id
  var mode = 'assistant';
  var sessions = {};         // "paper|mode" -> [{role, content}]
  var controller = null;     // AbortController of the running request
  var opener = null;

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

  function scrollDown() { log.scrollTop = log.scrollHeight; }

  /* Follow a growing answer, but once it is taller than the view keep its first line in sight. */
  function follow(msg) {
    var top = msg.offsetTop - 12;
    log.scrollTop = msg.offsetHeight > log.clientHeight - 24 ? top : log.scrollHeight;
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
    if (!text || controller) return;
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

    controller = new AbortController();
    setBusy(true);
    var answer = '', shown = 0, failed = null, frame = 0, settle = null;
    // Reveal the answer progressively (about 1.5s whatever its length) so it reads like typing.
    var paint = function () {
      frame = 0;
      if (reduceMotion) shown = answer.length;
      else shown = Math.min(answer.length, shown + Math.max(3, Math.ceil(answer.length / 90)));
      body.innerHTML = render(answer.slice(0, shown)) || '';
      follow(wrap);
      if (shown < answer.length) frame = window.requestAnimationFrame(paint);
      else if (settle) settle();
    };
    try {
      var res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper: paper, mode: mode, messages: msgs.slice(-12) }),
        signal: controller.signal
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
            if (!answer) { wrap.classList.remove('is-pending'); wrap.classList.add('is-streaming'); }
            answer += data.text;
            if (!frame) frame = window.requestAnimationFrame(paint);
          } else if (data.type === 'error') {
            failed = data.message;
          }
        });
      }
      if (answer && shown < answer.length) await new Promise(function (r) { settle = r; });
    } catch (err) {
      if (err.name !== 'AbortError') failed = err.message || 'Network error. Please try again.';
    }
    if (frame) window.cancelAnimationFrame(frame);
    wrap.classList.remove('is-pending', 'is-streaming');
    if (answer) {
      body.innerHTML = render(answer);
      follow(wrap);
      msgs.push({ role: 'assistant', content: answer });
    } else {
      msgs.pop();          // drop the unanswered question so the history stays valid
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
    controller = null;
    setBusy(false);
    if (!answer) scrollDown();
    input.focus({ preventScroll: true });
  }

  function setOnline(on) {
    online = on;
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
    checkStatus();
    opener = btn;
    paper = btn.getAttribute('data-paper');
    titleEl.textContent = btn.getAttribute('data-title');
    redraw();
    dialog.showModal();
    document.documentElement.classList.add('chat-open');
    window.setTimeout(function () { input.focus(); }, 60);
  }

  function close() {
    if (controller) controller.abort();
    dialog.close();
  }

  buttons.forEach(function (b) { b.addEventListener('click', function () { open(b); }); });

  dialog.addEventListener('close', function () {
    document.documentElement.classList.remove('chat-open');
    if (opener) opener.focus();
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
