/* Health Sentinel Lite — small shared helpers for the newer tool pages.
   Storage goes through localStorage, so auth.js encrypts it in account mode. */
var HSL = (function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function load(key, dflt) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { toast('Could not save — the device may be out of space.'); return false; }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  var tEl = null, tTimer = null;
  function toast(msg) {
    if (!tEl) { tEl = document.createElement('div'); tEl.className = 'toast'; document.body.appendChild(tEl); }
    tEl.textContent = msg; tEl.classList.add('on');
    try { if (window.HealthSentinelBridge && HealthSentinelBridge.haptic) HealthSentinelBridge.haptic(); } catch (e) {}
    clearTimeout(tTimer); tTimer = setTimeout(function () { tEl.classList.remove('on'); }, 2200);
  }
  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Copied'); } catch (e) { toast('Could not copy'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Copied'); }, fallback);
    } else fallback();
  }
  function whatsapp(text) { location.href = 'https://wa.me/?text=' + encodeURIComponent(text); }
  /** Saves a text file. In the app the download listener offers Share / Save to. */
  function download(name, text, mime) {
    if (window.HealthSentinelBridge && HealthSentinelBridge.saveFile) {
      try { HealthSentinelBridge.saveFile(name, mime || 'text/plain', text); return; } catch (e) {}
    }
    var a = document.createElement('a');
    a.href = 'data:' + (mime || 'text/plain') + ';charset=utf-8,' + encodeURIComponent(text);
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  function today() { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) { if (!iso) return ''; var d = new Date(iso + 'T00:00:00'); return isNaN(d) ? iso : d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }
  /** Adds a reminder to the shared Reminders list (same store as reminders.html). */
  function addReminder(title, date, type, note) {
    var a = load('hs_followups', []);
    a.push({ id: 'm' + uid(), name: title, phone: '', type: type || 'Other', date: date, note: note || '' });
    return save('hs_followups', a);
  }
  function tabs() {
    var ts = document.querySelectorAll('.tab[data-p]');
    Array.prototype.forEach.call(ts, function (t) {
      t.addEventListener('click', function () {
        Array.prototype.forEach.call(ts, function (x) { x.classList.remove('on'); });
        Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (x) { x.classList.remove('on'); });
        t.classList.add('on'); var p = $('p-' + t.getAttribute('data-p')); if (p) p.classList.add('on');
      });
    });
  }
  function haptic() { try { if (window.HealthSentinelBridge && HealthSentinelBridge.haptic) HealthSentinelBridge.haptic(); else if (navigator.vibrate) navigator.vibrate(10); } catch (e) {} }
  var snack = null, snackTimer = null;
  /** Shows "msg  UNDO" for a few seconds; onUndo runs if the user taps Undo. */
  function undo(msg, onUndo) {
    haptic();
    if (!snack) { snack = document.createElement('div'); snack.className = 'hs-snack'; snack.innerHTML = '<span></span><button type="button">Undo</button>'; document.body.appendChild(snack); }
    snack.querySelector('span').textContent = msg;
    snack.querySelector('button').onclick = function () { clearTimeout(snackTimer); snack.classList.remove('on'); try { onUndo(); } catch (e) {} toast('Restored'); };
    snack.classList.add('on'); clearTimeout(snackTimer);
    snackTimer = setTimeout(function () { snack.classList.remove('on'); }, 5000);
  }
  return { haptic: haptic, undo: undo, $: $, esc: esc, load: load, save: save, uid: uid, toast: toast, copyText: copyText, whatsapp: whatsapp,
           download: download, today: today, fmtDate: fmtDate, addReminder: addReminder, tabs: tabs };
})();
