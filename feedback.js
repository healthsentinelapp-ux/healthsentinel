/* Health Sentinel — user feedback.
   Adds a floating "Feedback" button that lets users send you their message
   via WhatsApp, Email, or a Google Form. No server needed.

   SETUP: fill in whichever channels you want below. Leave the others blank
   and their buttons won't appear. The button only shows if at least one is set.
     • whatsapp : your number with country code, digits only (e.g. "919876543210")
     • email    : your email address (e.g. "you@example.com")
     • form     : a Google Form (or any) URL — opens the form in a browser
     • github   : your repo's new-issue URL (…/issues/new). The user needs a
                  GitHub account to submit; enable "Issues" on the repo.

   IN-APP SUBMIT via Google Form (user stays in the app, no email client needed):
     • gformAction : the form's response URL, ending in /formResponse
                     e.g. "https://docs.google.com/forms/d/e/FORM_ID/formResponse"
     • gformEntry  : the field ID of your "Feedback" paragraph question, e.g. "entry.123456789"
     • gformEntryName : (optional) field ID of a "Name" question, e.g. "entry.987654321"
   Responses save to the linked Google Sheet on your Drive; turn on email
   notifications (or add the Apps Script) to get each one at your email.
*/
(function () {
  var CONFIG = {
    whatsapp: "",
    email: "healthsentinelapp@gmail.com",
    form: "",
    github: "https://github.com/vishnuprasath2-cmd/Health_sentinel_desktop_version/issues/new",
    gformAction: "https://docs.google.com/forms/d/e/1FAIpQLSeImtqJA0p4_cGSoW1GaXDoA7-gBkx8NK6AsIZX2dSDhXNUlA/formResponse",
    gformEntry: "entry.18547140",   // "Feedback" field
    gformEntryName: ""              // no separate name field on the form
  };
  if (!(CONFIG.whatsapp || CONFIG.email || CONFIG.form || CONFIG.github || CONFIG.gformAction)) return;   // nothing configured yet
  // Inside the native app, use the built-in Community → Feedback (Firestore) instead of this
  // floating button, so all feedback lands in one place. (Detected via the WebView JS bridge.)
  if (typeof window !== 'undefined' && window.HealthSentinelBridge) return;

  function ctx() {
    var v = window.HS_APP_VERSION ? ('App v' + window.HS_APP_VERSION) : 'Health Sentinel';
    return v + ' · ' + new Date().toLocaleDateString();
  }
  function body(text, name) {
    var lines = ['Feedback for Health Sentinel:', '', (text || '').trim()];
    if (name) lines.push('', '— ' + name);
    lines.push('', '(' + ctx() + ')');
    return lines.join('\n');
  }

  function css() {
    if (document.getElementById('hs-fb-css')) return;
    var s = document.createElement('style'); s.id = 'hs-fb-css';
    s.textContent =
      '#hs-fb-btn{position:fixed;left:14px;bottom:14px;z-index:2147482000;background:linear-gradient(135deg,#00695C,#004D40);color:#fff;' +
      'border:none;border-radius:24px;padding:11px 16px;font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif;font-weight:800;font-size:13.5px;' +
      'cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.25);display:inline-flex;align-items:center;gap:7px}' +
      '#hs-fb-ov{position:fixed;inset:0;z-index:2147482001;background:rgba(0,0,0,.4);display:none;align-items:center;justify-content:center;padding:20px}' +
      '#hs-fb-ov.show{display:flex}' +
      '#hs-fb-ov .card{background:#fff;border-radius:16px;max-width:440px;width:100%;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.3);' +
      'font-family:-apple-system,"Segoe UI",Roboto,system-ui,Arial,sans-serif}' +
      '#hs-fb-ov h3{margin:0 0 4px;color:#00695C;font-size:18px}#hs-fb-ov p{margin:0 0 12px;color:#5f7b74;font-size:12.5px}' +
      '#hs-fb-ov label{display:block;font-size:12px;font-weight:700;color:#12312b;margin:8px 0 3px}' +
      '#hs-fb-ov textarea,#hs-fb-ov input{width:100%;box-sizing:border-box;padding:9px;border:1.5px solid #d7e8e3;border-radius:9px;font-size:14px;font-family:inherit}' +
      '#hs-fb-ov textarea{min-height:96px;resize:vertical}' +
      '#hs-fb-ov .btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}' +
      '#hs-fb-ov .btns a,#hs-fb-ov .btns button{flex:1;min-width:120px;text-align:center;text-decoration:none;border:none;border-radius:10px;padding:11px;font-weight:800;font-size:13.5px;cursor:pointer}' +
      '#hs-fb-ov .sub{background:linear-gradient(135deg,#00695C,#004D40);color:#fff}#hs-fb-ov .sub:disabled{opacity:.6}' +
      '#hs-fb-ov .wa{background:#25D366;color:#fff}#hs-fb-ov .em{background:#e0f2f1;color:#00695C}#hs-fb-ov .fm{background:#1565c0;color:#fff}#hs-fb-ov .gh{background:#24292f;color:#fff}' +
      '#hs-fb-ov .alt{font-size:11.5px;color:#5f7b74;margin-top:10px;text-align:center}' +
      '#hs-fb-ov .close{background:none;border:none;color:#5f7b74;font-weight:800;font-size:12.5px;cursor:pointer;margin-top:10px;width:100%}' +
      '@media print{#hs-fb-btn,#hs-fb-ov{display:none!important}}';
    (document.head || document.documentElement).appendChild(s);
  }

  function submitGForm(text, name, onDone) {
    var ifr = document.getElementById('hs-gf-ifr');
    if (!ifr) { ifr = document.createElement('iframe'); ifr.id = 'hs-gf-ifr'; ifr.name = 'hs-gf-ifr'; ifr.style.display = 'none'; document.body.appendChild(ifr); }
    var f = document.createElement('form'); f.action = CONFIG.gformAction; f.method = 'POST'; f.target = 'hs-gf-ifr'; f.style.display = 'none';
    function add(n, v) { var i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; f.appendChild(i); }
    add(CONFIG.gformEntry, body(text, name));
    if (CONFIG.gformEntryName && name) add(CONFIG.gformEntryName, name);
    document.body.appendChild(f);
    var done = false; function finish() { if (done) return; done = true; onDone && onDone(); }
    ifr.onload = finish;
    try { f.submit(); } catch (e) {}
    setTimeout(finish, 1500);                               // fallback if load event doesn't fire
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 2500);
  }
  function thanks() {
    var card = document.querySelector('#hs-fb-ov .card');
    if (card) card.innerHTML = '<h3>✅ Thank you!</h3><p>Your feedback has been sent — we really appreciate it.</p><button class="sub" id="hs-fb-ok" style="width:100%;border:none;border-radius:10px;padding:11px;font-weight:800;font-size:14px;cursor:pointer">Close</button>';
    var ok = document.getElementById('hs-fb-ok'); if (ok) ok.addEventListener('click', hide);
  }

  function buildModal() {
    var ov = document.createElement('div'); ov.id = 'hs-fb-ov';
    ov.innerHTML =
      '<div class="card"><h3>Share your feedback</h3><p>Tell us what works, what\'s broken, or what you\'d like added. ' + ctx() + '</p>' +
      '<label>Your feedback</label><textarea id="hs-fb-text" placeholder="Type your message…"></textarea>' +
      '<label>Your name (optional)</label><input id="hs-fb-name" placeholder="Name / hospital">' +
      '<div class="btns" id="hs-fb-btns"></div>' +
      '<button class="close" id="hs-fb-close">Cancel</button></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) hide(); });
    document.getElementById('hs-fb-close').addEventListener('click', hide);

    var btns = document.getElementById('hs-fb-btns');
    function txt() { return document.getElementById('hs-fb-text').value; }
    function nm() { return document.getElementById('hs-fb-name').value; }

    if (CONFIG.gformAction && CONFIG.gformEntry) {
      var sub = document.createElement('button'); sub.className = 'sub'; sub.type = 'button'; sub.textContent = 'Submit feedback';
      sub.addEventListener('click', function () {
        if (!txt().trim()) { alert('Please type your feedback first.'); return; }
        sub.textContent = 'Sending…'; sub.disabled = true;
        submitGForm(txt(), nm(), thanks);
      });
      btns.appendChild(sub);
    }
    if (CONFIG.whatsapp) {
      var wa = document.createElement('a'); wa.className = 'wa'; wa.textContent = 'Send via WhatsApp';
      wa.href = '#'; wa.target = '_blank'; wa.rel = 'noopener';
      wa.addEventListener('click', function (e) {
        e.preventDefault();
        if (!txt().trim()) { alert('Please type your feedback first.'); return; }
        window.open('https://wa.me/' + CONFIG.whatsapp + '?text=' + encodeURIComponent(body(txt(), nm())), '_blank');
        hide();
      });
      btns.appendChild(wa);
    }
    if (CONFIG.email) {
      var em = document.createElement('a'); em.className = 'em'; em.textContent = 'Send via Email';
      em.href = '#';
      em.addEventListener('click', function (e) {
        e.preventDefault();
        if (!txt().trim()) { alert('Please type your feedback first.'); return; }
        window.location.href = 'mailto:' + CONFIG.email + '?subject=' + encodeURIComponent('Health Sentinel feedback') +
          '&body=' + encodeURIComponent(body(txt(), nm()));
        hide();
      });
      btns.appendChild(em);
    }
    if (CONFIG.form) {
      var fm = document.createElement('a'); fm.className = 'fm'; fm.textContent = 'Open feedback form';
      fm.href = CONFIG.form; fm.target = '_blank'; fm.rel = 'noopener';
      fm.addEventListener('click', function () { hide(); });
      btns.appendChild(fm);
    }
    if (CONFIG.github) {
      var gh = document.createElement('a'); gh.className = 'gh'; gh.textContent = 'Post on GitHub';
      gh.href = '#'; gh.target = '_blank'; gh.rel = 'noopener';
      gh.addEventListener('click', function (e) {
        e.preventDefault();
        if (!txt().trim()) { alert('Please type your feedback first.'); return; }
        var sep = CONFIG.github.indexOf('?') >= 0 ? '&' : '?';
        window.open(CONFIG.github + sep + 'title=' + encodeURIComponent('App feedback') +
          '&body=' + encodeURIComponent(body(txt(), nm())), '_blank');
        hide();
      });
      btns.appendChild(gh);
    }
  }

  function show() { document.getElementById('hs-fb-ov').classList.add('show'); var t = document.getElementById('hs-fb-text'); if (t) t.focus(); }
  function hide() { document.getElementById('hs-fb-ov').classList.remove('show'); }

  function init() {
    css();
    buildModal();
    window.HSFeedback = { open: show };
    // If the page provides its own prominent trigger (id="hs-fb-open"), use it and
    // skip the floating button. Otherwise fall back to the floating button.
    var inPage = document.getElementById('hs-fb-open');
    if (inPage) {
      inPage.addEventListener('click', show);
    } else {
      var b = document.createElement('button'); b.id = 'hs-fb-btn'; b.innerHTML = '💬 Feedback';
      document.body.appendChild(b);
      b.addEventListener('click', show);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
