/* Health Sentinel — web version helpers (iPhone / iPad / any browser).
   Loaded on every page of the web build only; the Android app never loads it.
   - registers the offline cache (service worker)
   - asks the browser to keep saved data (persistent storage)
   - on iPhone: file exports open the Share sheet (Save to Files, WhatsApp, Drive…)
   - home page: "Add to Home Screen" guide, Android app link, backup reminder */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var standalone = (window.navigator.standalone === true) ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  var inAppBrowser = /FBAN|FBAV|Instagram|Line\/|WhatsApp|LinkedInApp|GSA\//i.test(ua);
  var notSafari = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  var page = (location.pathname.split('/').pop() || 'index.html');
  var LS; try { LS = window.localStorage; } catch (e) { LS = null; }
  function get(k) { try { return LS ? LS.getItem(k) : null; } catch (e) { return null; } }
  function set(k, v) { try { if (LS) LS.setItem(k, v); } catch (e) {} }
  var DAY = 86400000;

  if (isIOS) document.documentElement.classList.add('hs-ios');
  if (standalone) document.documentElement.classList.add('hs-standalone');

  /* ---------- offline cache + keep data ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  /* ---------- exports: Share sheet on iPhone ---------- */
  // Remember blobs behind blob: URLs so a download can be shared without waiting.
  var blobs = {};
  try {
    var origCreate = URL.createObjectURL;
    URL.createObjectURL = function (obj) {
      var u = origCreate.apply(URL, arguments);
      try { if (obj instanceof Blob) blobs[u] = obj; } catch (e) {}
      return u;
    };
  } catch (e) {}

  function dataUrlToBlob(href) {
    var m = href.match(/^data:([^,]*?)(;base64)?,([\s\S]*)$/);
    if (!m) return null;
    var mime = (m[1] || 'application/octet-stream').split(';')[0];
    var bytes;
    if (m[2]) {
      var bin = atob(m[3]); bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
    }
    return new Blob([bytes], { type: mime });
  }

  function noteBackup(name) {
    if (page === 'backup.html' || /backup/i.test(name || '')) set('hs_web_lastbackup', String(Date.now()));
  }

  function tryShare(a) {
    var href = a.getAttribute('href') || '';
    var name = a.getAttribute('download') || 'health-sentinel-file';
    noteBackup(name);
    if (!isIOS || !navigator.share || !window.File) return false;
    var blob = null;
    if (href.indexOf('data:') === 0) blob = dataUrlToBlob(href);
    else if (href.indexOf('blob:') === 0) blob = blobs[href] || null;
    if (!blob) return false;
    var file;
    try { file = new File([blob], name, { type: blob.type || 'application/octet-stream' }); } catch (e) { return false; }
    if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
    navigator.share({ files: [file], title: name }).catch(function (err) {
      if (err && err.name === 'AbortError') return;          // user closed the sheet
      fallback(a);
    });
    return true;
  }
  var passing = false;
  function fallback(a) { passing = true; try { a.click(); } finally { passing = false; } }

  // Downloads started with a.click() from scripts
  try {
    var origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!passing && this.hasAttribute('download') && tryShare(this)) return;
      return origClick.apply(this, arguments);
    };
  } catch (e) {}
  // Downloads from links the user taps
  document.addEventListener('click', function (e) {
    if (passing) return;
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a) return;
    if (tryShare(a)) e.preventDefault();
  }, true);

  /* ---------- web wording ---------- */
  var style = document.createElement('style');
  style.textContent =
    '.hsw-card{max-width:900px;margin:14px auto 0;background:#fff;border:1px solid #dfe5f2;border-radius:16px;padding:16px 16px 14px;box-shadow:0 4px 18px rgba(20,30,70,.08);font-family:inherit;color:#1b2438;position:relative}' +
    '.hsw-card h3{margin:0 0 4px;font-size:17px;font-family:inherit;font-weight:800;color:#18274d}' +
    '.hsw-card p{margin:0 0 8px;font-size:14px;line-height:1.5;color:#3d4660}' +
    '.hsw-card ol{margin:6px 0 8px 18px;padding:0;font-size:14px;line-height:1.6}' +
    '.hsw-card .hsw-x{position:absolute;top:8px;right:10px;border:0;background:none;font-size:18px;color:#8a92a8;cursor:pointer;padding:4px 6px}' +
    '.hsw-card .hsw-btn{display:inline-block;background:#2b3c66;color:#fff;border:0;border-radius:10px;padding:9px 16px;font-size:14px;font-weight:700;text-decoration:none;cursor:pointer;margin:2px 6px 2px 0}' +
    '.hsw-card .hsw-btn.alt{background:#e9edf7;color:#2b3c66}' +
    '.hsw-share{display:inline-block;vertical-align:-3px;width:18px;height:18px}' +
    '.hsw-warn{border-color:#f3c9bd;background:#fff6f3}' +
    '.hsw-wrap{padding:0 16px}';
  document.head.appendChild(style);

  var shareIcon = '<svg class="hsw-share" viewBox="0 0 24 24" fill="none" stroke="#2f7cf6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';

  function card(html, cls, onClose) {
    var wrap = document.createElement('div'); wrap.className = 'hsw-wrap';
    var c = document.createElement('div'); c.className = 'hsw-card' + (cls ? ' ' + cls : '');
    c.innerHTML = '<button type="button" class="hsw-x" aria-label="Close">✕</button>' + html;
    c.querySelector('.hsw-x').onclick = function () { wrap.remove(); if (onClose) onClose(); };
    wrap.appendChild(c);
    return wrap;
  }

  function hasUserData() {
    if (!LS) return false;
    for (var i = 0; i < LS.length; i++) {
      var k = LS.key(i);
      if (!k || k.indexOf('hs_') !== 0) continue;
      if (/^hs_(intro_|web_|auth_v1|dk|mode|uiscale|contrast|pinned_v1|seen_version|update_|notif_|rem_notified)/.test(k)) continue;
      var v = LS.getItem(k);
      if (v && v !== '[]' && v !== '{}' && v !== 'null') return true;
    }
    return false;
  }

  function homeCards() {
    var host = document.querySelector('.hero');
    var anchor = host ? host.nextSibling : document.body.firstChild;
    var parent = host ? host.parentNode : document.body;
    var now = Date.now();

    // 1. Install guide (iPhone/iPad, not yet on the Home Screen)
    if (isIOS && !standalone && Number(get('hs_web_install_snooze') || 0) < now) {
      var html;
      if (inAppBrowser || notSafari) {
        html = '<h3>Open this page in Safari</h3>' +
          '<p>To install Health Sentinel on your iPhone, open this link in <b>Safari</b>. ' +
          (inAppBrowser ? 'In WhatsApp, tap the link, then the <b>Safari / compass</b> button (or ⋯ → <b>Open in Safari</b>).' : 'Copy the address and paste it into Safari.') + '</p>' +
          '<button type="button" class="hsw-btn alt" id="hswCopy">Copy link</button>';
      } else {
        html = '<h3>Install on your iPhone — free, no App Store</h3>' +
          '<ol><li>Tap the <b>Share</b> button ' + shareIcon + ' in Safari’s toolbar.</li>' +
          '<li>Scroll down and tap <b>Add to Home Screen</b>.</li>' +
          '<li>Tap <b>Add</b>. Health Sentinel now opens from your Home Screen like an app and works offline.</li></ol>' +
          '<p style="font-size:12.5px;color:#697089">Your data stays on your iPhone. Make a backup file now and then from Backup &amp; Export.</p>';
      }
      var c1 = card(html, '', function () { set('hs_web_install_snooze', String(now + 7 * DAY)); });
      parent.insertBefore(c1, anchor);
      var cp = c1.querySelector('#hswCopy');
      if (cp) cp.onclick = function () {
        var u = location.origin + location.pathname;
        (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { cp.textContent = 'Copied — paste in Safari'; }, function () { cp.textContent = u; });
      };
    }

    // 2. Android visitors: point to the Play Store app
    if (isAndroid && !standalone && Number(get('hs_web_play_snooze') || 0) < now) {
      parent.insertBefore(card('<h3>Using Android?</h3><p>Get the Health Sentinel app from Google Play for widgets, reminders and voice typing.</p>' +
        '<a class="hsw-btn" href="https://play.google.com/store/apps/details?id=com.healthsentinel" target="_blank" rel="noopener">Open in Google Play</a>', '',
        function () { set('hs_web_play_snooze', String(now + 30 * DAY)); }), anchor);
    }

    // 3. Backup reminder (browsers may clear data of sites not opened for weeks)
    if (!get('hs_web_firstseen')) set('hs_web_firstseen', String(now));
    var last = Number(get('hs_web_lastbackup') || 0);
    var first = Number(get('hs_web_firstseen') || now);
    var snooze = Number(get('hs_web_backup_snooze') || 0);
    if (hasUserData() && snooze < now && (now - (last || first)) > 14 * DAY) {
      var msg = last ? 'Your last backup was ' + Math.round((now - last) / DAY) + ' days ago.' : 'You have not made a backup yet.';
      parent.insertBefore(card('<h3>Back up your data</h3><p>' + msg + ' Everything you save stays in this browser' +
        (isIOS ? ', and iPhone can clear it if Health Sentinel is not opened for a few weeks' : '') +
        '. A backup file keeps it safe.</p><a class="hsw-btn" href="backup.html">Make a backup</a>', 'hsw-warn',
        function () { set('hs_web_backup_snooze', String(now + 7 * DAY)); }), anchor);
    }
  }

  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  ready(function () {
    if (page === 'index.html' || page === '') homeCards();
  });
})();
