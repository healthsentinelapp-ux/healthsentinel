/* Health Sentinel — app-wide login + at-rest encryption (offline, no server).
   Modes:
   - Account: username + password gate every page; a random Data Key (DK) encrypts
     all saved data. DK is wrapped by the password AND the recovery answer, so a
     forgotten password can be reset via the recovery question without losing data.
   - Guest: no login, tools usable, saved data stored unencrypted (plaintext).
     Offered only when no account exists; a guest can set up a login anytime.
   DK never leaves the device; kept in sessionStorage for the session only. */
(function () {
  var C = window.CryptoJS;
  var LS = window.localStorage;
  var AUTHKEY = 'hs_auth_v1', DKKEY = 'hs_dk', MODEKEY = 'hs_mode', ITER = 150000;
  var SCALEKEY = 'hs_uiscale', CONTRASTKEY = 'hs_contrast';
  var META = {}; META[AUTHKEY] = 1; META[MODEKEY] = 1; META[SCALEKEY] = 1; META[CONTRASTKEY] = 1;

  // ---- global UI font-size / zoom (applies on every page) ----
  function getScale() { var v = parseFloat(LS.getItem(SCALEKEY)); return (v && v >= 0.8 && v <= 1.8) ? v : 1; }
  function applyScale(s) { document.documentElement.style.zoom = s; }
  function setScale(s) { s = Math.min(1.8, Math.max(0.8, Math.round(s * 100) / 100)); try { LS.setItem(SCALEKEY, String(s)); } catch (e) {} applyScale(s); var o = document.getElementById('hs-fs-val'); if (o) o.textContent = Math.round(s * 100) + '%'; }
  applyScale(getScale());

  // ---- high-contrast mode (darker text, stronger borders; overrides colour vars) ----
  function ensureHcCss() {
    if (document.getElementById('hs-hc-css')) return;
    var s = document.createElement('style'); s.id = 'hs-hc-css';
    s.textContent = 'html.hs-hc{--ink:#000!important;--mut:#2b2b2b!important;--line:#555!important;--bg:#ffffff!important;' +
      '--teal:#00463b!important;--teal-d:#002a24!important;--teal-l:#d7ede9!important;--teal-l2:#eef6f4!important}' +
      'html.hs-hc body{color:#000}html.hs-hc a{text-decoration:underline}' +
      'html.hs-hc *{border-color:#555 !important}html.hs-hc .hint,html.hs-hc .note,html.hs-hc .sub{color:#333!important}';
    (document.head || document.documentElement).appendChild(s);
  }
  function getContrast() { return LS.getItem(CONTRASTKEY) === '1'; }
  function applyContrast(on) { ensureHcCss(); document.documentElement.classList.toggle('hs-hc', !!on); }
  function setContrast(on) { try { LS.setItem(CONTRASTKEY, on ? '1' : '0'); } catch (e) {} applyContrast(on); var b = document.getElementById('hs-hc-btn'); if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  applyContrast(getContrast());
  var LOGO = '<div class="logo"><img src="logo_emblem.png" alt="Health Sentinel" onerror="this.onerror=null;this.src=\'icon-192.png\'"></div>';

  function kdf(t, s) { return C.PBKDF2(t, s, { keySize: 256 / 32, iterations: ITER, hasher: C.algo.SHA256 }); }
  function wrap(DK, kek) { var iv = C.lib.WordArray.random(16); var e = C.AES.encrypt(DK, kek, { iv: iv, mode: C.mode.CBC, padding: C.pad.Pkcs7 }); return C.enc.Base64.stringify(iv) + '.' + e.ciphertext.toString(C.enc.Base64); }
  function unwrap(str, kek) { var p = String(str).split('.'); var iv = C.enc.Base64.parse(p[0]), ct = C.enc.Base64.parse(p[1]); return C.AES.decrypt({ ciphertext: ct }, kek, { iv: iv, mode: C.mode.CBC, padding: C.pad.Pkcs7 }); }
  function normAns(a) { return String(a || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function getAuth() { try { return JSON.parse(LS.getItem(AUTHKEY) || 'null'); } catch (e) { return null; } }

  // transparent encrypted storage (account mode, unlocked)
  function installShim(dkHex) {
    var _get = LS.getItem.bind(LS), _set = LS.setItem.bind(LS), _rem = LS.removeItem.bind(LS);
    LS.getItem = function (k) {
      var v = _get(k); if (META[k] || v == null) return v;
      if (typeof v === 'string' && v.indexOf('HSENC1:') === 0) { try { return C.AES.decrypt(v.slice(7), dkHex).toString(C.enc.Utf8); } catch (e) { return null; } }
      return v;
    };
    LS.setItem = function (k, val) { if (META[k]) return _set(k, val); try { _set(k, 'HSENC1:' + C.AES.encrypt(String(val), dkHex).toString()); } catch (e) { _set(k, val); } };
    LS.removeItem = function (k) { return _rem(k); };
  }
  // while a lock overlay is up: no decrypted reads, no plaintext writes (except meta)
  function installLockedShim() {
    var _get = LS.getItem.bind(LS), _set = LS.setItem.bind(LS), _rem = LS.removeItem.bind(LS);
    LS.getItem = function (k) { return META[k] ? _get(k) : null; };
    LS.setItem = function (k, v) { if (META[k]) return _set(k, v); };
    LS.removeItem = function (k) { if (META[k]) return _rem(k); };
  }

  // Inside the native Android app (its WebView injects HealthSentinelBridge) the app has
  // its own PIN/biometric lock and its own top bar, so use plain (guest) storage and hide
  // the web app's own floating chrome (accessibility cluster, "Set up login", Back/Menu).
  if (window.HealthSentinelBridge) {
    try { if (!LS.getItem(MODEKEY)) LS.setItem(MODEKEY, 'guest'); } catch (e) {}
    try { document.documentElement.classList.add('hs-native'); } catch (e) {}
    try {
      var _ns = document.createElement('style'); _ns.id = 'hs-native-css';
      _ns.textContent = '#hs-locknav,#hs-nav,#hs-brand{display:none!important}' +
        '.appbar{display:none!important}' +                       // native app shows its own top bar
        '.hs-only-desktop{display:none!important}' +              // show mobile-tailored copy instead
        '.hs-only-native{display:block!important}';
      (document.head || document.documentElement).appendChild(_ns);
    } catch (e) {}
  }

  var auth = getAuth();
  var dk = null, mode = null;
  try { dk = window.sessionStorage.getItem(DKKEY); } catch (e) {}
  try { mode = LS.getItem(MODEKEY); } catch (e) {}

  if (auth) {
    if (dk && C.SHA256(dk).toString() === auth.dkCheck) { installShim(dk); ready('account'); return; }
    installLockedShim(); openOverlay(); screenLogin();
  } else if (mode === 'guest') {
    ready('guest'); return; // plaintext storage, no overlay
  } else {
    installLockedShim(); openOverlay(); screenWelcome();
  }

  function finish(dkHex) { try { window.sessionStorage.setItem(DKKEY, dkHex); } catch (e) {} location.reload(); }

  // ---------- overlay + screens ----------
  var box;
  function openOverlay() {
    document.documentElement.classList.add('hs-locked');
    var root = document.getElementById('hs-lock');
    if (!root) { root = document.createElement('div'); root.id = 'hs-lock'; box = document.createElement('div'); box.className = 'box'; root.appendChild(box); (document.body || document.documentElement).appendChild(root); }
    else { box = root.querySelector('.box'); }
  }
  function closeOverlay() { var r = document.getElementById('hs-lock'); if (r) r.parentNode.removeChild(r); document.documentElement.classList.remove('hs-locked'); }
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function el(sel){ return box.querySelector(sel); }
  function showErr(m){ var e=el('.err'); if(e){ e.textContent=m; e.classList.add('show'); } return false; }
  function setBusy(b){ box.classList.toggle('busy', b); var t=el('.btn'); if(t) t.textContent = b ? 'Please wait…' : t.getAttribute('data-label'); }
  function vals(){ return {
    user: box.querySelector('input[name=user]') || {value:''}, pw: box.querySelector('input[name=pw]') || {value:''},
    pw2: box.querySelector('input[name=pw2]') || {value:''}, rq: box.querySelector('input[name=rq]') || {value:''},
    ra: box.querySelector('input[name=ra]') || {value:''} }; }

  function screenWelcome() {
    box.innerHTML = LOGO +
      '<h2>Welcome to Health Sentinel</h2>' +
      '<p class="sub">This app can hold your personal and research data. Protect it with a login, or continue as a guest.</p>' +
      '<button class="btn" data-label="Create a login">Create a login</button>' +
      '<button class="btn sec" id="hs-guest">Continue as guest</button>' +
      '<div class="note"><b>Guest mode:</b> the tools work fully, but anything you save is stored <b>unencrypted</b> on this device. For personal or research data, a login is recommended. You can set up a login later.</div>';
    el('.btn').onclick = screenCreate;
    el('#hs-guest').onclick = chooseGuest;
  }
  function chooseGuest() { try { LS.setItem(MODEKEY, 'guest'); } catch (e) {} location.reload(); }

  function screenCreate() {
    box.innerHTML = LOGO +
      '<h2>Create your login</h2>' +
      '<p class="sub">Set a password to encrypt your data on this device.</p>' +
      '<label>Username</label><input name="user" autocomplete="off" autocapitalize="none">' +
      '<label>Password</label><input name="pw" type="password" autocomplete="new-password">' +
      '<label>Confirm password</label><input name="pw2" type="password" autocomplete="new-password">' +
      '<label>Recovery question</label><input name="rq" placeholder="e.g. My first hospital?" autocomplete="off">' +
      '<label>Recovery answer</label><input name="ra" autocomplete="off">' +
      '<div class="err"></div>' +
      '<button class="btn" data-label="Create account &amp; unlock">Create account &amp; unlock</button>' +
      (auth ? '' : '<a class="link" id="hs-toguest">Skip — continue as guest</a>') +
      '<div class="note"><b>Important:</b> your data is encrypted with your password. If you forget it, reset it using the recovery answer — keep both safe. There is no other way to recover the data.</div>';
    el('.btn').onclick = function(){ doCreate(); };
    var g = el('#hs-toguest'); if (g) g.onclick = chooseGuest;
  }
  function doCreate() {
    var v = vals(), u = v.user.value.trim(), p = v.pw.value, p2 = v.pw2.value, rq = v.rq.value.trim(), ra = v.ra.value;
    if (u.length < 2) return showErr('Enter a username (at least 2 characters).');
    if (p.length < 6) return showErr('Password must be at least 6 characters.');
    if (p !== p2) return showErr('The two passwords do not match.');
    if (rq.length < 4) return showErr('Enter a recovery question.');
    if (normAns(ra).length < 2) return showErr('Enter a recovery answer.');
    setBusy(true);
    setTimeout(function () {
      try {
        var DK = C.lib.WordArray.random(32), dkHex = DK.toString();
        var sPw = C.lib.WordArray.random(16), sRa = C.lib.WordArray.random(16);
        var rec = { v:1, user:u, iter:ITER, saltPw:C.enc.Base64.stringify(sPw), saltRa:C.enc.Base64.stringify(sRa),
          wrapPw:wrap(DK,kdf(p,sPw)), wrapRa:wrap(DK,kdf(normAns(ra),sRa)), dkCheck:C.SHA256(dkHex).toString(), rq:rq };
        LS.setItem(AUTHKEY, JSON.stringify(rec));
        try { LS.removeItem(MODEKEY); } catch (e) {}
        finish(dkHex);
      } catch (e) { setBusy(false); showErr('Could not create the account. Please try again.'); }
    }, 30);
  }

  function screenLogin() {
    box.innerHTML = LOGO +
      '<h2>Welcome back</h2>' +
      '<p class="sub">Enter your password to unlock Health Sentinel' + (auth && auth.user ? ', <b>'+esc(auth.user)+'</b>' : '') + '.</p>' +
      '<label>Password</label><input name="pw" type="password" autocomplete="current-password" autofocus>' +
      '<div class="err"></div>' +
      '<button class="btn" data-label="Unlock">Unlock</button>' +
      '<a class="link" id="hs-forgot">Forgot password?</a>';
    el('.btn').onclick = function(){ doLogin(); };
    var pw = el('input[name=pw]'); if (pw) pw.addEventListener('keydown', function(e){ if(e.key==='Enter') el('.btn').click(); });
    el('#hs-forgot').onclick = screenRecover;
  }
  function doLogin() {
    var p = vals().pw.value; if (!p) return showErr('Enter your password.');
    setBusy(true);
    setTimeout(function () {
      try {
        var DK = unwrap(auth.wrapPw, kdf(p, C.enc.Base64.parse(auth.saltPw))); var dkHex = DK.toString();
        if (!dkHex || C.SHA256(dkHex).toString() !== auth.dkCheck) { setBusy(false); return showErr('Incorrect password.'); }
        finish(dkHex);
      } catch (e) { setBusy(false); showErr('Incorrect password.'); }
    }, 30);
  }

  function screenRecover() {
    box.innerHTML = LOGO +
      '<h2>Reset password</h2>' +
      '<p class="sub">Answer your recovery question to set a new password. Your saved data is kept.</p>' +
      '<label>' + esc(auth.rq || 'Recovery question') + '</label><input name="ra" autocomplete="off" autofocus>' +
      '<label>New password</label><input name="pw" type="password" autocomplete="new-password">' +
      '<label>Confirm new password</label><input name="pw2" type="password" autocomplete="new-password">' +
      '<div class="err"></div>' +
      '<button class="btn" data-label="Reset &amp; unlock">Reset &amp; unlock</button>' +
      '<a class="link" id="hs-back2">Back to login</a>';
    el('.btn').onclick = function(){ doRecover(); };
    el('#hs-back2').onclick = screenLogin;
  }
  function doRecover() {
    var v = vals(), ans = v.ra.value, np = v.pw.value, np2 = v.pw2.value;
    if (normAns(ans).length < 2) return showErr('Enter your recovery answer.');
    if (np.length < 6) return showErr('New password must be at least 6 characters.');
    if (np !== np2) return showErr('The two passwords do not match.');
    setBusy(true);
    setTimeout(function () {
      try {
        var DK = unwrap(auth.wrapRa, kdf(normAns(ans), C.enc.Base64.parse(auth.saltRa))); var dkHex = DK.toString();
        if (!dkHex || C.SHA256(dkHex).toString() !== auth.dkCheck) { setBusy(false); return showErr('That answer does not match.'); }
        var sPw = C.lib.WordArray.random(16); auth.saltPw = C.enc.Base64.stringify(sPw); auth.wrapPw = wrap(DK, kdf(np, sPw));
        LS.setItem(AUTHKEY, JSON.stringify(auth)); finish(dkHex);
      } catch (e) { setBusy(false); showErr('That answer does not match.'); }
    }, 30);
  }

  function screenChangePw() {
    box.innerHTML = LOGO +
      '<h2>Change password</h2>' +
      '<p class="sub">Enter your current password, then set a new one. Your saved data is kept.</p>' +
      '<label>Current password</label><input name="cpw" type="password" autocomplete="current-password" autofocus>' +
      '<label>New password</label><input name="pw" type="password" autocomplete="new-password">' +
      '<label>Confirm new password</label><input name="pw2" type="password" autocomplete="new-password">' +
      '<div class="err"></div>' +
      '<button class="btn" data-label="Change password">Change password</button>' +
      '<a class="link" id="hs-cancel">Cancel</a>';
    el('.btn').onclick = function(){ doChangePw(); };
    el('#hs-cancel').onclick = function(){ closeOverlay(); };
  }
  function doChangePw() {
    var cpw = (box.querySelector('input[name=cpw]') || {}).value || '';
    var np = (box.querySelector('input[name=pw]') || {}).value || '';
    var np2 = (box.querySelector('input[name=pw2]') || {}).value || '';
    if (!cpw) return showErr('Enter your current password.');
    if (np.length < 6) return showErr('New password must be at least 6 characters.');
    if (np !== np2) return showErr('The two passwords do not match.');
    setBusy(true);
    setTimeout(function () {
      try {
        var DK = unwrap(auth.wrapPw, kdf(cpw, C.enc.Base64.parse(auth.saltPw))); var dkHex = DK.toString();
        if (!dkHex || C.SHA256(dkHex).toString() !== auth.dkCheck) { setBusy(false); return showErr('Current password is incorrect.'); }
        var sPw = C.lib.WordArray.random(16); auth.saltPw = C.enc.Base64.stringify(sPw); auth.wrapPw = wrap(DK, kdf(np, sPw));
        LS.setItem(AUTHKEY, JSON.stringify(auth));
        try { window.sessionStorage.setItem(DKKEY, dkHex); } catch (e) {}
        closeOverlay(); alert('Password changed successfully.');
      } catch (e) { setBusy(false); showErr('Could not change the password. Please try again.'); }
    }, 30);
  }

  // ---------- persistent chrome (logo + lock / set-up-login, top-right cluster) ----------
  function ready(kind) { document.addEventListener('DOMContentLoaded', function(){ buildChrome(kind); }); }
  function buildChrome(kind) {
    if (document.getElementById('hs-brand')) return;
    var nav = document.getElementById('hs-nav');
    var cluster = nav;
    if (!cluster) { cluster = document.createElement('div'); cluster.id = 'hs-locknav'; document.body.appendChild(cluster); }

    // action button (Lock for accounts, Set up login for guests)
    var act = document.createElement('a'); act.href = '#'; act.id = 'hs-actbtn';
    if (kind === 'account') {
      act.textContent = '🔒 Lock'; act.title = 'Lock the app';
      act.onclick = function(){ try { window.sessionStorage.removeItem(DKKEY); } catch (e) {} location.reload(); return false; };
    } else {
      act.textContent = '🔑 Set up login'; act.title = 'Create a password to protect your data';
      act.onclick = function(){ auth = getAuth(); openOverlay(); screenCreate(); return false; };
    }
    cluster.insertBefore(act, cluster.firstChild);

    // change-password (account mode only)
    if (kind === 'account') {
      var chp = document.createElement('a'); chp.href = '#'; chp.id = 'hs-chpw'; chp.textContent = '🔑 Password'; chp.title = 'Change password';
      chp.onclick = function(){ auth = getAuth(); openOverlay(); screenChangePw(); return false; };
      cluster.insertBefore(chp, cluster.firstChild);
    }

    // app logo — links Home
    var b = document.createElement('a'); b.id = 'hs-brand'; b.href = 'index.html'; b.title = 'Home';
    b.innerHTML = '<img src="logo_emblem.png" alt="Health Sentinel" onerror="this.onerror=null;this.src=\'icon-192.png\'">';
    cluster.insertBefore(b, cluster.firstChild);

    // font-size control (leftmost)
    var fs = document.createElement('div'); fs.id = 'hs-fs';
    fs.innerHTML = '<button type="button" id="hs-fs-dn" title="Smaller text" aria-label="Smaller text">A−</button>'
      + '<span id="hs-fs-val">' + Math.round(getScale() * 100) + '%</span>'
      + '<button type="button" id="hs-fs-up" title="Larger text" aria-label="Larger text">A+</button>';
    cluster.insertBefore(fs, cluster.firstChild);
    fs.querySelector('#hs-fs-dn').onclick = function () { setScale(getScale() - 0.1); return false; };
    fs.querySelector('#hs-fs-up').onclick = function () { setScale(getScale() + 0.1); return false; };
    var hc = document.createElement('button'); hc.type = 'button'; hc.id = 'hs-hc-btn';
    hc.title = 'High contrast (Alt+C)'; hc.setAttribute('aria-label', 'Toggle high contrast'); hc.setAttribute('aria-pressed', getContrast() ? 'true' : 'false');
    hc.textContent = '◑'; hc.onclick = function () { setContrast(!getContrast()); return false; };
    fs.appendChild(hc);
  }
})();

/* Backspace navigates to the previous page (except while typing in a field). */
(function () {
  function editable(el) {
    if (!el) return false;
    var t = (el.tagName || '').toUpperCase();
    if (t === 'TEXTAREA' || t === 'SELECT') return true;
    if (t === 'INPUT') { var ty = (el.type || 'text').toLowerCase(); return ['button','submit','reset','checkbox','radio','range','file','color','image'].indexOf(ty) < 0; }
    if (el.isContentEditable) return true;
    return false;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Backspace' && e.keyCode !== 8) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (editable(e.target || document.activeElement)) return;
    e.preventDefault();
    if (window.history.length > 1) window.history.back();
    else window.location.href = 'index.html';
  });

  // ---- app-wide accessibility keyboard shortcuts ----
  document.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'h') { e.preventDefault(); window.location.href = 'index.html'; }
    else if (k === 'b') { e.preventDefault(); if (window.history.length > 1) window.history.back(); else window.location.href = 'index.html'; }
    else if (k === 'c') { e.preventDefault(); setContrast(!getContrast()); }
    else if (k === '=' || k === '+') { e.preventDefault(); setScale(getScale() + 0.1); }
    else if (k === '-' || k === '_') { e.preventDefault(); setScale(getScale() - 0.1); }
  });
})();

/* Non-blocking alert replacement.
   The native alert()/confirm() dialogs steal keyboard focus in the desktop
   (Electron) build and don't return it to the page on dismissal, leaving all
   inputs unresponsive until the window is re-focused. We replace alert() with an
   in-page toast so focus never leaves the document. */
(function () {
  function ensureStyle() {
    if (document.getElementById('hs-toast-css')) return;
    var s = document.createElement('style'); s.id = 'hs-toast-css';
    s.textContent =
      '#hs-toast-host{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;max-width:92vw}' +
      '.hs-toast{pointer-events:auto;background:#12312b;color:#fff;font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif;font-size:14px;line-height:1.4;font-weight:600;padding:12px 16px;border-radius:12px;box-shadow:0 6px 22px rgba(0,0,0,.28);opacity:0;transform:translateY(10px);transition:opacity .18s,transform .18s;max-width:520px}' +
      '.hs-toast.show{opacity:1;transform:translateY(0)}' +
      '.hs-toast.warn{background:#8a4b0a}.hs-toast.err{background:#8e2b1c}';
    (document.head || document.documentElement).appendChild(s);
  }
  function host() {
    var h = document.getElementById('hs-toast-host');
    if (!h) { h = document.createElement('div'); h.id = 'hs-toast-host'; (document.body || document.documentElement).appendChild(h); }
    return h;
  }
  function toast(msg, kind) {
    ensureStyle();
    var t = document.createElement('div');
    t.className = 'hs-toast' + (kind ? ' ' + kind : '');
    t.textContent = String(msg == null ? '' : msg);
    host().appendChild(t);
    // restore focus to the page so typing works immediately
    try { if (window.focus) window.focus(); } catch (e) {}
    requestAnimationFrame(function () { t.classList.add('show'); });
    var ms = Math.min(6500, Math.max(2600, String(msg || '').length * 55));
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 250);
    }, ms);
  }
  // heuristics: colour errors/warnings from common wording
  window.hsToast = toast;
  window.alert = function (msg) {
    var s = String(msg == null ? '' : msg).toLowerCase();
    var kind = /error|could not|couldn't|fail|invalid|not able|unable|please enter|enter the|must|required|no /.test(s) ? 'warn' : '';
    toast(msg, kind);
  };
})();

/* Load the voice-to-text helper on every page (idempotent — voice.js guards itself). */
(function () {
  if (window.__hsVoice) return;
  var s = document.createElement('script'); s.src = 'voice.js'; s.async = true;
  (document.head || document.documentElement).appendChild(s);
})();

/* Load the reminders engine on every page so class-due desktop alerts can fire
   wherever the user is (idempotent — reminders.js guards itself). Only starts
   the notification loop; the visible panel lives on the home page. */
(function () {
  if (window.__hsRemLoad) return; window.__hsRemLoad = true;
  function start(){ try { if (window.HSReminders && ('Notification' in window) && Notification.permission === 'granted') window.HSReminders.initNotify(); } catch (e) {} }
  if (window.HSReminders) { start(); return; }
  var s = document.createElement('script'); s.src = 'reminders.js'; s.async = true;
  s.onload = start;
  (document.head || document.documentElement).appendChild(s);
})();
