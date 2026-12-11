/* Health Sentinel — voice-to-text (dictation) for large text fields.
   Adds a small microphone button to every <textarea>.
   • Android app: hands over to the phone's own speech recogniser through the
     native bridge. Android WebView does NOT implement the Web Speech API, so
     webkitSpeechRecognition is undefined there and the button used to do
     nothing but show a Windows hint on a phone.
   • Browser (Chrome/Edge) with internet: dictates via the Web Speech API.
   • Desktop app: guides the user to Windows dictation (Win + H), which works in
     any text box and runs on-device on Windows 11.
*/
(function () {
  if (window.__hsVoice) return; window.__hsVoice = 1;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var isElectron = /electron/i.test(navigator.userAgent || '') || (window.process && window.process.versions && window.process.versions.electron);
  var srBroken = false;   // set true once we learn recognition fails here (e.g. desktop app)

  /** The Android app exposes the phone's speech recogniser through this bridge. */
  function nativeVoice() {
    try {
      var b = window.HealthSentinelBridge;
      return (b && typeof b.startVoice === 'function') ? b : null;
    } catch (e) { return null; }
  }
  var isAndroid = /android/i.test(navigator.userAgent || '');

  /* Results come back asynchronously from the native side. */
  var pending = {};
  window.hsOnVoiceResult = function (reqId, text, err) {
    var job = pending[reqId];
    delete pending[reqId];
    if (!job) return;
    job.btn.classList.remove('on');
    if (err) {
      if (err !== 'cancelled') tip(err);
      return;
    }
    if (!text) return;
    job.ta.value = appendText(job.ta.value, text);
    try { job.ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) {}
    try { job.ta.focus(); } catch (x) {}
  };

  function startNative(ta, btn) {
    var b = nativeVoice();
    if (!b) return false;
    var id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    pending[id] = { ta: ta, btn: btn };
    btn.classList.add('on');
    try {
      b.startVoice(id, 'Speak now — your words go into the box');
    } catch (e) {
      delete pending[id];
      btn.classList.remove('on');
      return false;
    }
    /* if nothing comes back at all, do not leave the button stuck on */
    setTimeout(function () {
      if (pending[id]) { delete pending[id]; btn.classList.remove('on'); }
    }, 120000);
    return true;
  }

  function css() {
    if (document.getElementById('hs-mic-css')) return;
    var s = document.createElement('style'); s.id = 'hs-mic-css';
    s.textContent =
      '.hsmic-wrap{position:relative}' +
      '.hsmic{position:absolute;top:7px;right:7px;z-index:3;width:24px!important;height:24px!important;min-width:0!important;min-height:0!important;max-height:24px;border-radius:50%!important;border:none;box-shadow:none;margin:0;background:#e6f4f1;color:#4f9a8f;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;opacity:.85;transition:opacity .2s,background .2s}' +
      '.hsmic svg{width:13px;height:13px;display:block}' +
      '.hsmic:hover,.hsmic:focus{opacity:1;background:#d4ede8}.hsmic.on{background:#e8a48f;color:#fff;opacity:1;animation:hsmicpulse 1.6s ease-in-out infinite}' +
      '@keyframes hsmicpulse{0%,100%{box-shadow:0 0 0 0 rgba(232,164,143,.55)}50%{box-shadow:0 0 0 6px rgba(232,164,143,0)}}' +
      '.hsmic-wrap.in{display:block;width:100%}.hsmic-wrap.in .hsmic{top:50%;transform:translateY(-50%);width:22px!important;height:22px!important;max-height:22px}.hsmic-wrap.in .hsmic svg{width:12px;height:12px}' +
      '@media print{.hsmic{display:none!important}}';
    (document.head || document.documentElement).appendChild(s);
  }
  function tip(msg) { if (window.hsToast) window.hsToast(msg); else try { alert(msg); } catch (e) {} }
  function winHTip() {
    tip('Voice typing: click in the box, then press  Win + H  to dictate with Windows Speech. (Windows 11 works offline; older Windows needs internet.)');
  }

  var active = null;
  function stopActive() { if (active) { try { active.rec.stop(); } catch (e) {} active = null; } }
  function appendText(base, txt) { txt = (txt || '').replace(/\s+/g, ' ').trim(); if (!txt) return base; if (base && !/\s$/.test(base)) base += ' '; return base + txt; }

  function startSR(ta, btn) {
    var rec = new SR();
    rec.lang = document.documentElement.lang || 'en-IN';
    rec.interimResults = true; rec.continuous = true;
    var base = ta.value, got = false;
    rec.onresult = function (e) {
      got = true; var fin = '', intr = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { var t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else intr += t; }
      if (fin) base = appendText(base, fin);
      ta.value = base + (intr ? (base && !/\s$/.test(base) ? ' ' : '') + intr : '');
      try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) {}
    };
    rec.onerror = function (e) {
      var err = e && e.error;
      if (err === 'network' || err === 'service-not-allowed' || err === 'not-allowed') { srBroken = true; endUI(); winHTip(); }
      else endUI();
    };
    rec.onend = function () { ta.value = base; try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) {} endUI(); };
    function endUI() { btn.classList.remove('on'); if (active && active.ta === ta) active = null; }
    try { rec.start(); btn.classList.add('on'); active = { rec: rec, ta: ta, btn: btn }; }
    catch (err) { srBroken = true; endUI(); winHTip(); }
  }

  /* Single-line fields that usually hold a phrase or sentence also get a mic;
     short fields (numbers, phone, email, codes, dates) and table cells do not. */
  var LONG = /title|topic|objective|aim|question|descri|note|remark|summary|comment|address|setting|population|outcome|reason|task|agenda|decision|purpose|problem|issue|idea|goal|hypothes|background|method|finding|statement|subject|activity|action|what|label|text|name of the study|journal|venue|role|organisation|organization|institution|position|award|project|milestone|step|cause|effect/i;
  var SHORT = /phone|mobile|email|e-mail|orcid|doi|pmid|url|website|web|date|time|year|age\b|number|\bno\b|code|pin|password|amount|apc|fee|count|score|search|filter|seed|percent|%|\bn\b|qty|kcal|weight|height|waist|hip/i;
  function wantsInput(inp) {
    var ty = (inp.getAttribute('type') || 'text').toLowerCase();
    if (ty !== 'text') return false;
    if (inp.readOnly || inp.disabled || inp.hasAttribute('data-novoice') || inp.getAttribute('list')) return false;
    if (inp.closest && inp.closest('table,.ct-table,.grid-entry,.dl-grid,#cb-rows,.hsmic-wrap,[data-novoice]')) return false;
    var lab = '';
    try {
      if (inp.id) { var l = document.querySelector('label[for="' + inp.id + '"]'); if (l) lab = l.textContent; }
      if (!lab && inp.closest('label')) lab = inp.closest('label').textContent;
      if (!lab) { var p = inp.previousElementSibling; if (p && p.tagName === 'LABEL') lab = p.textContent; }
      if (!lab && inp.parentElement) { var pl = inp.parentElement.querySelector('label'); if (pl) lab = pl.textContent; }
    } catch (e) {}
    var ph = inp.getAttribute('placeholder') || '';
    var all = lab + ' ' + ph + ' ' + (inp.id || '') + ' ' + (inp.name || '') + ' ' + (inp.className || '');
    if (SHORT.test(lab + ' ' + (inp.id || '') + ' ' + (inp.name || ''))) return false;
    return LONG.test(all) || ph.length >= 28;
  }

  function attach(ta) {
    if (!ta || ta.__voice || !ta.parentNode || !ta.isConnected) return;
    var isInput = ta.tagName === 'INPUT';
    if (ta.tagName !== 'TEXTAREA' && !(isInput && wantsInput(ta))) return;
    ta.__voice = 1; css();
    var wrap = document.createElement('div'); wrap.className = 'hsmic-wrap' + (isInput ? ' in' : '');
    ta.parentNode.insertBefore(wrap, ta); wrap.appendChild(ta);
    ta.style.paddingRight = '34px';
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'hsmic';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>';
    btn.title = (nativeVoice() || (SR && !isElectron)) ? 'Dictate (voice to text)'
              : isAndroid ? 'Use the microphone on your keyboard'
              : 'Dictate with Windows (Win + H)';
    wrap.appendChild(btn);
    btn.addEventListener('click', function () {
      if (active && active.ta === ta) { stopActive(); return; }
      stopActive();
      if (startNative(ta, btn)) return;                 /* Android app */
      if (SR && !srBroken) { startSR(ta, btn); return; } /* Chrome / Edge */
      ta.focus();
      if (isAndroid) tip('Tap the box, then press the microphone on your keyboard to dictate.');
      else winHTip();
    });
  }

  function scan(root) { var l = (root || document).querySelectorAll ? (root || document).querySelectorAll('textarea,input') : []; Array.prototype.forEach.call(l, attach); }
  function init() {
    scan(document);
    try {
      var mo = new MutationObserver(function (muts) { muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes || [], function (n) { if (n.nodeType === 1) { if (n.tagName === 'TEXTAREA' || n.tagName === 'INPUT') attach(n); else scan(n); } }); }); });
      mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
