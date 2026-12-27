/* Health Sentinel Lite — small interface helpers loaded on every tool page:
   a one-time intro banner per tool (with an example where one is useful)
   and light haptic feedback on main buttons inside the app. */
(function () {
  'use strict';
  var page = (location.pathname.split('/').pop() || 'index.html');
  var focus = ((location.hash || '').match(/focus=([a-z]+)/) || [])[1] || '';
  var key = page.replace('.html', '') + (focus ? '-' + focus : '');

  function today() { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function addDays(n) { var d = new Date(); d.setDate(d.getDate() + n); function p(x) { return (x < 10 ? '0' : '') + x; } return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function hasData(k) { try { var v = localStorage.getItem(k); return !!v && v !== '[]' && v !== '{}' && v !== 'null'; } catch (e) { return false; } }

  var INTRO = {
    'outbreak_reslab-reslab': ['Research Lab', 'Plan your study and do the key calculations: study design, sample size, power, 2×2 tests, test accuracy, a protocol draft, charts and randomisation.'],
    'thesis': ['Dissertation timeline', 'List your milestones from synopsis to submission, set target dates and tick them off. Pending ones can be sent to Reminders.'],
    'publications': ['Publication tracker', 'Keep every manuscript in one place — where it was submitted, its status, revision deadlines and charges.', 'Load an example', function () {
      var d = { items: [{ id: 1, title: 'Screen time and sleep among college students', authors: 'Menon A, Verma R', type: 'Original article', status: 'Major revision', journal: 'Journal of College Research', subDate: addDays(-40), deadline: addDays(10), notes: 'Example — delete when you add your own.' }] };
      try { localStorage.setItem('hs_publications_v1', JSON.stringify(d)); } catch (e) {} location.reload();
    }, 'hs_publications_v1'],
    'notes': ['Notes', 'Quick notes that stay on this phone — ideas, reading lists, meeting points. Search finds them instantly.', 'Add an example note', function () {
      try { var a = JSON.parse(localStorage.getItem('hs_notes') || '[]'); a.push({ id: 'n' + Date.now().toString(36), title: 'Reading list', body: '1. Altman — Practical Statistics for Medical Research\n2. Field — Discovering Statistics\n3. Journal guidelines for my next paper', created: Date.now(), updated: Date.now() }); localStorage.setItem('hs_notes', JSON.stringify(a)); } catch (e) {} location.reload();
    }, 'hs_notes'],
    'reminders': ['Reminders', 'Add anything with a due date. Overdue and this-week items are grouped at the top.'],
    'backup': ['Backup and export', 'Everything you save stays on this phone. Make a backup file now and then, and keep it somewhere safe — Google Drive, email or a computer.'],
    'project_quality-pm': ['Project management', 'Break a project into tasks with owners and dates, then see it as a Gantt chart, a RACI chart or a PERT network with its critical path.'],
    'project_quality-quality': ['Problem-solving tools', 'Structured ways to work through a problem with your team: 5 Whys, fishbone, SWOT, flowchart, brainstorming, multi-voting, SIPOC and more.'],
    'family_health-calorie': ['Calorie tracker', 'Log what you eat from a list of Indian foods and the activities you do, and see your daily balance.'],
    'fitness': ['Body metrics and wellbeing', 'Enter your height and weight for BMI and body-shape measures, see your daily energy needs, and check your stress level.'],
    'focus': ['Focus timer', 'Work in focused blocks (25 minutes by default) with short breaks between. Label sessions to see where your time goes each week.'],
    'lesson': ['Lesson plan builder', 'Write objectives with measurable verbs, choose methods, and lay out a timed lesson flow. Print it or share it on WhatsApp.'],
    'timetable': ['Teaching schedule', 'Add a weekly class once and it fills the whole term. Mark classes done or cancelled and see teaching hours by batch.'],
    'blueprint': ['Question paper blueprint', 'Give each topic a weight, choose question types and the recall / understanding / application mix. The app spreads the marks and checks the balance.'],
    'stations': ['Station exam (OSPE)', 'Build stations with a task and checklist, score candidates on this phone, and get results, a fair pass mark and item analysis.'],
    'observe': ['Observed task assessment', 'Rate a learner doing a real task on a short form (Mini-CEX or DOPS style), give feedback on the spot, and follow progress.'],
    'values': ['Attitude, ethics and communication', 'Set the modules and target hours, log each session, and track every learner\'s reflective writing.'],
    'roster': ['Duty roster', 'Add your team, mark leave and holidays, and make a fair rotating roster. Weekends and holidays have their own rotation, and everyone gets a free day between duties.'],
    'minutes': ['Meeting minutes', 'Record who attended, what was decided and who does what by when. Share as text or WhatsApp, and send action items to Reminders.'],
    'cv': ['CV builder', 'Fill in your details once. Published, in-press and accepted papers come in automatically from your Publication tracker.'],
    'models3d': ['3D teaching models', 'Rotate a model with one finger and zoom with two. Use the parts list or Next to go through it, or turn on markers with the label button. The camera button saves a picture for your slides.'],
    'concepts': ['Community medicine concepts', 'Tap a concept to open it. Move the sliders or press the buttons and watch the picture and numbers change. Use the arrows for the next concept, or Back for this list. Key points for revision are at the bottom of each one. For teaching: ⛶ shows it full screen with large labels, and ⤓ saves a picture.'],
    'manuscript': ['Manuscript & dissertation builder', 'Write your dissertation or paper chapter by chapter. Add references from PubMed, a DOI or an EndNote/Zotero file, tap Cite where the source belongs, and the numbering, reference list and style are done for you. Export to Word or PDF.'],
    'stats_calc': ['Statistics calculators', 'Quick calculators for confidence intervals, effect size, risk difference with NNT, and Cronbach\'s alpha.']
  };

  function showIntro() {
    var it = INTRO[key]; if (!it) return;
    var dk = 'hs_intro_' + key;
    try { if (localStorage.getItem(dk)) return; } catch (e) { return; }
    var box = document.createElement('div'); box.className = 'hs-intro';
    box.innerHTML = '<i class="ti-info-circle" aria-hidden="true"></i><div><b></b><span></span>' +
      (it[2] && !hasData(it[4]) ? '<div><button type="button" class="go"></button></div>' : '') + '</div>' +
      '<button type="button" class="x" aria-label="Dismiss">✕</button>';
    box.querySelector('b').textContent = it[0];
    box.querySelector('span').textContent = it[1];
    var go = box.querySelector('.go');
    if (go) { go.textContent = it[2]; go.onclick = function () { try { localStorage.setItem(dk, '1'); } catch (e) {} it[3](); }; }
    box.querySelector('.x').onclick = function () { try { localStorage.setItem(dk, '1'); } catch (e) {} box.remove(); };
    var host = document.querySelector('.wrap') || document.body;
    host.insertBefore(box, host.firstChild);
  }

  /* light tap feedback on primary buttons (inside the app only) */
  function haptics() {
    if (!window.HealthSentinelBridge || !HealthSentinelBridge.haptic) return;
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button,.btn,a.btn');
      if (!b) return;
      try { HealthSentinelBridge.haptic(); } catch (err) {}
    }, true);
  }

  /* any box that scrolls sideways gets a small "swipe" hint above it */
  function swipeHints() {
    var els = document.querySelectorAll('div,section');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.offsetParent || el.getAttribute('data-hs-swipe')) continue;
      var ox = getComputedStyle(el).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 8 && el.querySelector('table')) {
        el.setAttribute('data-hs-swipe', '1');
        var h = document.createElement('div'); h.className = 'hs-swipe';
        h.innerHTML = '<i class="ti-arrow-right" aria-hidden="true"></i> Swipe sideways to see more';
        el.parentNode.insertBefore(h, el);
      }
    }
  }
  /* Inside the Android app, the WebView cannot download blob: links, and data: links lose
     their file name. Send every <a download> through the app so it can be saved or shared. */
  var BR = window.HealthSentinelBridge;
  if (BR && BR.saveFileBase64) {
    var blobs = {};
    var mk = URL.createObjectURL, rv = URL.revokeObjectURL;
    URL.createObjectURL = function (o) { var u = mk.apply(URL, arguments); try { blobs[u] = o; } catch (e) {} return u; };
    URL.revokeObjectURL = function (u) { setTimeout(function () { delete blobs[u]; try { rv.call(URL, u); } catch (e) {} }, 60000); };
    var MIME = { csv: 'text/csv', txt: 'text/plain', json: 'application/json', html: 'text/html', svg: 'image/svg+xml', png: 'image/png',
                 jpg: 'image/jpeg', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf', doc: 'application/msword' };
    var send = function (blob, name) {
      var fr = new FileReader();
      fr.onload = function () {
        var ext = (name.split('.').pop() || '').toLowerCase();
        try { BR.saveFileBase64(name, blob.type || MIME[ext] || 'application/octet-stream', String(fr.result).split(',')[1]); } catch (e) {}
      };
      fr.readAsDataURL(blob);
    };
    var handle = function (a) {
      if (!a || !a.hasAttribute || !a.hasAttribute('download')) return false;
      var href = a.getAttribute('href') || '', name = a.getAttribute('download') || 'export';
      if (/^blob:/.test(href)) {
        if (blobs[href]) { send(blobs[href], name); return true; }
        fetch(href).then(function (r) { return r.blob(); }).then(function (bl) { send(bl, name); }).catch(function () {});
        return true;
      }
      if (/^data:/.test(href)) { fetch(href).then(function (r) { return r.blob(); }).then(function (bl) { send(bl, name); }).catch(function () {}); return true; }
      return false;
    };
    var origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (handle(this)) return; return origClick.apply(this, arguments); };
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[download]');
      if (a && handle(a)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  /* Some Android WebViews start a page before the screen has a size, so CSS
     "vh" units stay at 0. Pop-ups sized with max-height:88vh then collapse to
     a thin white bar (seen on the spreadsheet import). Measure the real
     screen height and size those pop-ups from it instead. */
  function fixViewportUnits() {
    var root = document.documentElement, body = document.body;
    if (!body) return;
    var h = window.innerHeight || root.clientHeight || 0;
    if (h < 200) h = (window.screen && window.screen.height) || 640;
    root.style.setProperty('--hs-vh', (h / 100) + 'px');
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-9px;top:0;width:1px;height:50vh;visibility:hidden;pointer-events:none';
    body.appendChild(probe);
    var broken = probe.offsetHeight < h * 0.4;
    body.removeChild(probe);
    root.classList.toggle('hs-novh', broken);
    if (!document.getElementById('hs-vh-css')) {
      var st = document.createElement('style'); st.id = 'hs-vh-css';
      st.textContent =
        'html.hs-novh .hsui-card{max-height:calc(var(--hs-vh) * 88)!important;overflow:auto}' +
        'html.hs-novh body{min-height:calc(var(--hs-vh) * 100)!important}';
      (document.head || root).appendChild(st);
    }
  }

  /* When the keyboard opens the page gets shorter: bring the box being typed in back into view,
     with its cursor line visible (long text areas scroll so the cursor is not hidden). */
  function keepFocusVisible() {
    function fix() {
      var el = document.activeElement;
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || /^(checkbox|radio|button|submit|file|range)$/i.test(el.type || '')) return;
      var r = el.getBoundingClientRect(), vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (el.tagName === 'TEXTAREA' && r.height > vh * 0.5) {
        // tall box: keep the line with the cursor about a third of the way down the visible area
        var lh = parseFloat(getComputedStyle(el).lineHeight) || 22;
        var before = el.value.slice(0, el.selectionStart || 0).split('\n').length;
        var caretY = r.top + Math.min(r.height - lh, before * lh - el.scrollTop);
        if (caretY > vh - lh * 2 || caretY < 60) window.scrollBy(0, caretY - vh / 3);
      } else if (r.bottom > vh - 8 || r.top < 56) {
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
    }
    var t = null;
    function later() { clearTimeout(t); t = setTimeout(fix, 260); }
    window.addEventListener('resize', later);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', later);
    document.addEventListener('focusin', function () { setTimeout(fix, 350); });
  }

  function init() {
    keepFocusVisible();
    fixViewportUnits();
    window.addEventListener('resize', fixViewportUnits);
    showIntro(); haptics(); swipeHints();
    var t = null;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(swipeHints, 400); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
