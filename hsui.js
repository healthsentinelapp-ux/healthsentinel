/* Health Sentinel — friendly in-page dialogs, plain-language errors and larger touch targets.
   Replaces the browser's grey prompt()/confirm() boxes, which look alien and are easy to
   dismiss by accident. All dialogs return a Promise.

     HSUI.confirm({title, message, ok, cancel, danger}) -> Promise<boolean>
     HSUI.prompt({title, message, label, value, type, ok, cancel}) -> Promise<string|null>
     HSUI.alert({title, message, ok}) -> Promise<void>
     HSUI.friendlyError(status, serverMessage) -> plain-language sentence
*/
(function () {
  var HSUI = {};

  function css() {
    if (document.getElementById('hsui-css')) return;
    var s = document.createElement('style'); s.id = 'hsui-css';
    s.textContent =
      '.hsui-ov{position:fixed;inset:0;z-index:2147483200;background:rgba(15,30,26,.5);display:flex;align-items:center;justify-content:center;padding:18px}' +
      '.hsui-card{background:#fff;border-radius:16px;max-width:460px;width:100%;padding:20px;box-shadow:0 22px 60px rgba(0,0,0,.32);font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif;color:#12312b}' +
      '.hsui-card h3{margin:0 0 6px;font-size:19px;color:#00695C}' +
      '.hsui-card p{margin:0 0 10px;font-size:15px;line-height:1.5}' +
      '.hsui-card label{display:block;font-size:13px;font-weight:700;margin:10px 0 4px}' +
      '.hsui-card input,.hsui-card textarea{width:100%;box-sizing:border-box;padding:13px;border:1.5px solid #d7e8e3;border-radius:10px;font-size:16px;font-family:inherit}' +
      '.hsui-btns{display:flex;gap:10px;margin-top:18px}' +
      '.hsui-btns button{flex:1;min-height:52px;border:none;border-radius:12px;font-size:16px;font-weight:800;cursor:pointer;font-family:inherit}' +
      '.hsui-ok{background:linear-gradient(135deg,#00695C,#004D40);color:#fff}' +
      '.hsui-ok.danger{background:linear-gradient(135deg,#c0392b,#96281b)}' +
      '.hsui-cancel{background:#eef5f3;color:#00695C;border:1.5px solid #d7e8e3!important}' +
      /* larger, easier touch targets on the small chip/pill controls */
      '.fchip,.nchip,.opt{min-height:44px;display:inline-flex;align-items:center;justify-content:center;padding:10px 14px!important;font-size:14px!important}' +
      '.btn.sm,button.btn.sm{min-height:44px}' +
      '@media print{.hsui-ov{display:none!important}}';
    (document.head || document.documentElement).appendChild(s);
  }

  function dialog(opts, kind) {
    css();
    return new Promise(function (resolve) {
      var ov = document.createElement('div'); ov.className = 'hsui-ov';
      var isPrompt = kind === 'prompt';
      var body = '<div class="hsui-card" role="dialog" aria-modal="true">'
        + '<h3>' + esc(opts.title || (kind === 'confirm' ? 'Please confirm' : 'Health Sentinel')) + '</h3>'
        + (opts.message ? '<p>' + esc(opts.message) + '</p>' : '')
        + (isPrompt ? '<label>' + esc(opts.label || '') + '</label><input id="hsui-in" type="' + (opts.type || 'text') + '" value="' + esc(opts.value == null ? '' : opts.value) + '">' : '')
        + '<div class="hsui-btns">'
        + (kind === 'alert' ? '' : '<button type="button" class="hsui-cancel">' + esc(opts.cancel || 'Cancel') + '</button>')
        + '<button type="button" class="hsui-ok' + (opts.danger ? ' danger' : '') + '">' + esc(opts.ok || (kind === 'alert' ? 'OK' : (isPrompt ? 'Save' : 'Yes'))) + '</button>'
        + '</div></div>';
      ov.innerHTML = body;
      document.body.appendChild(ov);
      var input = ov.querySelector('#hsui-in');
      if (input) { setTimeout(function () { try { input.focus(); input.select(); } catch (e) {} }, 30); }
      function done(v) { if (ov.parentNode) ov.parentNode.removeChild(ov); document.removeEventListener('keydown', onKey); resolve(v); }
      function onKey(e) {
        if (e.key === 'Escape') done(kind === 'prompt' ? null : false);
        if (e.key === 'Enter' && (isPrompt || kind === 'alert')) { e.preventDefault(); ok(); }
      }
      function ok() { done(kind === 'prompt' ? (input ? input.value : '') : true); }
      var c = ov.querySelector('.hsui-cancel');
      if (c) c.addEventListener('click', function () { done(kind === 'prompt' ? null : false); });
      ov.querySelector('.hsui-ok').addEventListener('click', ok);
      ov.addEventListener('click', function (e) { if (e.target === ov) done(kind === 'prompt' ? null : false); });
      document.addEventListener('keydown', onKey);
    });
  }
  function esc(s) { return (s == null ? '' : '' + s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  HSUI.confirm = function (o) { return dialog(o || {}, 'confirm'); };
  HSUI.prompt = function (o) { return dialog(o || {}, 'prompt'); };
  HSUI.alert = function (o) { return dialog(o || {}, 'alert'); };

  /* Plain-language errors: say what happened AND what to do next. */
  HSUI.friendlyError = function (status, serverMsg) {
    var m = (serverMsg || '').toString();
    if (status === 0 || status == null) return 'Can’t reach the main computer. Check that it is switched on, sharing is turned on, and both devices are on the same Wi-Fi.';
    if (status === 401) return 'You are not signed in any more. Tap Connect and sign in again.';
    if (status === 403) return m && !/not allowed/i.test(m) ? m : 'Your role does not have permission to do this. Ask your administrator if you need it.';
    if (status === 404) return 'That item is no longer there — someone may have removed it.';
    if (status === 409) return m || 'Someone else changed this a moment ago. The latest version is now shown — please check it and try again.';
    if (status === 413) return 'That is too large to send. Try a smaller file or fewer records.';
    if (status >= 500) return 'The main computer had a problem completing that. Please try once more.';
    if (status === 400 && m) return m;   // server 400s already carry a human sentence
    return m || 'That did not go through. Please try again.';
  };

  HSUI.ensureCss = css;
  window.HSUI = HSUI;
  /* Pages also build their own pop-ups with the hsui-ov / hsui-card classes
     (e.g. the spreadsheet import). Load the styles up front so those pop-ups
     are never shown unstyled when no HSUI dialog has run yet. */
  try { css(); } catch (e) {}
})();
