/* Health Sentinel — first-run tour and per-tool "Show me how".
   Deliberately plain: large text, one idea per card, big buttons, always skippable.

     HSTour.first(steps, key)   — runs once per device (remembers with localStorage)
     HSTour.help(title, steps)  — adds a floating "❓ Show me how" button that opens the steps
     HSTour.show(title, steps)  — open the steps immediately
   A step is: {t:'Title', d:'One or two plain sentences.', icon:'👆'}
*/
(function () {
  var T = {};
  function css() {
    if (document.getElementById('hstour-css')) return;
    var s = document.createElement('style'); s.id = 'hstour-css';
    s.textContent =
      '.hst-ov{position:fixed;inset:0;z-index:2147483300;background:rgba(15,30,26,.55);display:flex;align-items:center;justify-content:center;padding:18px}' +
      '.hst-card{background:#fff;border-radius:18px;max-width:470px;width:100%;padding:24px;box-shadow:0 24px 64px rgba(0,0,0,.35);font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif;color:#12312b;text-align:center}' +
      '.hst-icon{font-size:46px;line-height:1}' +
      '.hst-card h3{margin:10px 0 8px;font-size:22px;color:#00695C}' +
      '.hst-card p{margin:0;font-size:16.5px;line-height:1.6;color:#28453d}' +
      '.hst-dots{display:flex;gap:6px;justify-content:center;margin:18px 0 4px}' +
      '.hst-dots i{width:9px;height:9px;border-radius:50%;background:#cfe3de;display:block}' +
      '.hst-dots i.on{background:#00695C}' +
      '.hst-btns{display:flex;gap:10px;margin-top:16px}' +
      '.hst-btns button{flex:1;min-height:54px;border:none;border-radius:13px;font-size:17px;font-weight:800;cursor:pointer;font-family:inherit}' +
      '.hst-next{background:linear-gradient(135deg,#00695C,#004D40);color:#fff}' +
      '.hst-skip{background:#eef5f3;color:#00695C;border:1.5px solid #d7e8e3!important}' +
      '.hst-help{position:fixed;right:14px;bottom:14px;z-index:2147482900;background:#fff;color:#00695C;border:2px solid #00695C;border-radius:26px;' +
      'min-height:48px;padding:10px 18px;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 5px 18px rgba(0,0,0,.2);font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif}' +
      '@media print{.hst-ov,.hst-help{display:none!important}}';
    (document.head || document.documentElement).appendChild(s);
  }
  function esc(s) { return (s == null ? '' : '' + s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  T.show = function (title, steps, onDone) {
    css();
    if (!steps || !steps.length) return;
    var i = 0;
    var ov = document.createElement('div'); ov.className = 'hst-ov';
    document.body.appendChild(ov);
    function draw() {
      var s = steps[i], last = (i === steps.length - 1);
      ov.innerHTML = '<div class="hst-card">'
        + '<div class="hst-icon">' + (s.icon || '💡') + '</div>'
        + '<h3>' + esc(s.t || title || '') + '</h3>'
        + '<p>' + esc(s.d || '') + '</p>'
        + '<div class="hst-dots">' + steps.map(function (_, n) { return '<i class="' + (n === i ? 'on' : '') + '"></i>'; }).join('') + '</div>'
        + '<div class="hst-btns">'
        + '<button type="button" class="hst-skip">' + (last ? 'Close' : 'Skip') + '</button>'
        + (last ? '' : '<button type="button" class="hst-next">Next</button>')
        + '</div></div>';
      ov.querySelector('.hst-skip').addEventListener('click', close);
      var nx = ov.querySelector('.hst-next');
      if (nx) nx.addEventListener('click', function () { i++; draw(); });
    }
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); if (onDone) onDone(); }
    draw();
  };

  T.first = function (steps, key, title) {
    key = 'hs_tour_' + (key || 'main');
    var seen = null; try { seen = localStorage.getItem(key); } catch (e) {}
    if (seen) return;
    function mark() { try { localStorage.setItem(key, '1'); } catch (e) {} }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { T.show(title, steps, mark); });
    else setTimeout(function () { T.show(title, steps, mark); }, 400);
  };

  T.help = function (title, steps) {
    css();
    function add() {
      if (document.getElementById('hst-help-btn')) return;
      var b = document.createElement('button');
      b.id = 'hst-help-btn'; b.className = 'hst-help'; b.type = 'button';
      b.innerHTML = '❓ Show me how';
      b.addEventListener('click', function () { T.show(title, steps); });
      document.body.appendChild(b);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
  };

  window.HSTour = T;
})();
