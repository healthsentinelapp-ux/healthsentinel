/* Health Sentinel web: Home feed (today's snippet, news, social, Coffee Break).
   Reads the same public Firestore collections as the Android app. */
(function () {
  var BASE = 'https://firestore.googleapis.com/v1/projects/india-health-news/databases/(default)/documents/';
  var SIGN = '— daily tip from the Health Sentinel app';
  var APP = 'https://healthsentinelapp-ux.github.io/healthsentinel/';
  function val(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('timestampValue' in v) return new Date(v.timestampValue);
    if ('integerValue' in v) return +v.integerValue;
    if ('booleanValue' in v) return v.booleanValue;
    return null;
  }
  function list(col, dateKey) {
    return fetch(BASE + col + '?pageSize=300').then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) {
        return (j.documents || []).map(function (d) {
          var o = { id: d.name.split('/').pop() }, f = d.fields || {};
          for (var k in f) o[k] = val(f[k]);
          return o;
        }).filter(function (o) { return o[dateKey] instanceof Date; })
          .sort(function (a, b) { return b[dateKey] - a[dateKey]; });
      }).catch(function () { return []; });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function istKey(d) { var t = new Date(d.getTime() + 330 * 60000); return t.getUTCFullYear() + '-' + t.getUTCMonth() + '-' + t.getUTCDate(); }
  function builtIn() {
    var S = window.HS_SNIPPETS || { tips: [], days: {} };
    var now = new Date(), t = new Date(now.getTime() + 330 * 60000);
    var day = S.days[(t.getUTCMonth() + 1) + '-' + t.getUTCDate()];
    if (day) return { label: day[0], text: day[1] };
    var epochDay = Math.floor(t.getTime() / 86400000);
    var tip = S.tips[((epochDay % S.tips.length) + S.tips.length) % S.tips.length] || ['Research tip', ''];
    return { label: 'Research tip · ' + tip[0], text: tip[1] };
  }
  function fmt(d) { return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function share(text, url) {
    var full = text + (url ? '\n' + url : '');
    if (navigator.share) { navigator.share({ text: full }).catch(function () {}); }
    else { window.open('https://wa.me/?text=' + encodeURIComponent(full), '_blank'); }
  }
  function wa(text, url) { window.open('https://wa.me/?text=' + encodeURIComponent(text + (url ? '\n' + url : '')), '_blank'); }
  window.HSFeed = { share: share, wa: wa };
  function shareBtns(text, url) {
    var t = esc(JSON.stringify(text)), u = esc(JSON.stringify(url || ''));
    return '<div class="fd-share"><button type="button" onclick="HSFeed.wa(' + t + ',' + u + ')">WhatsApp</button>' +
      '<button type="button" onclick="HSFeed.share(' + t + ',' + u + ')">Share…</button></div>';
  }
  var PLAT = { x: 'X', twitter: 'X', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn' };

  function snippetCard(snips) {
    var today = new Date(), mine = snips.filter(function (s) { return s.date && istKey(s.date) === istKey(today) && s.message; })[0];
    var s = mine ? { label: "Today's snippet", text: mine.message } : builtIn();
    return '<div class="fd-card fd-snip"><div class="fd-lbl">' + esc(s.label) + '</div><p>' + esc(s.text) + '</p>' +
      shareBtns(s.text + '\n\n' + SIGN, APP) + '</div>';
  }
  function newsItem(n, open) {
    return '<details class="fd-news"' + (open ? ' open' : '') + '><summary><b>' + esc(n.title) + '</b><span>' + esc(n.source || '') + ' · ' + fmt(n.publishedAt) + '</span></summary>' +
      (n.summary ? '<p>' + esc(n.summary) + '</p>' : '') +
      (n.url ? '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">Read full article →</a>' : '') +
      shareBtns(n.title, n.url) + '</details>';
  }
  function socialItem(p) {
    var pl = PLAT[(p.platform || '').toLowerCase()] || p.platform || 'Post';
    return '<a class="fd-soc" href="' + esc(p.url || '#') + '" target="_blank" rel="noopener"><span class="fd-badge">' + esc(pl) + '</span><span>' + esc(p.caption || p.url) + '</span></a>';
  }
  function humorItem(h) {
    return '<div class="fd-card fd-humor">' + (h.imageUrl ? '<img src="' + esc(h.imageUrl) + '" alt="" loading="lazy">' : '') +
      (h.text ? '<p>' + esc(h.text) + '</p>' : '') + (h.credit ? '<div class="fd-credit">' + esc(h.credit) + '</div>' : '') +
      shareBtns((h.text || '') + '\n\n— Coffee Break, from the Health Sentinel app', h.imageUrl || APP) + '</div>';
  }

  // Compact card on the home page
  window.HSFeed.home = function (el) {
    el.innerHTML = '<div class="fd-home"><div class="fd-loading">Loading today…</div></div>';
    Promise.all([list('snippets', 'date'), list('news', 'publishedAt')]).then(function (r) {
      var news = r[1].filter(function (n) { return n.title; }).slice(0, 3);
      el.innerHTML = '<div class="fd-home">' + snippetCard(r[0]) +
        (news.length ? '<div class="fd-card"><div class="fd-h">News</div>' + news.map(function (n) {
          return '<a class="fd-hl" href="feed.html#news-' + esc(n.id) + '">' + esc(n.title) + '<span>' + esc(n.source || '') + '</span></a>'; }).join('') + '</div>' : '') +
        '<a class="fd-more" href="feed.html">Open Today: news, social &amp; Coffee Break →</a></div>';
    });
  };

  // Full feed page
  window.HSFeed.page = function (el) {
    el.innerHTML = '<div class="fd-loading">Loading…</div>';
    var want = (location.hash.match(/^#news-(.+)$/) || [])[1];
    Promise.all([list('snippets', 'date'), list('news', 'publishedAt'), list('social', 'createdAt'), list('humor', 'createdAt')]).then(function (r) {
      var news = r[1].filter(function (n) { return n.title; }), soc = r[2].filter(function (p) { return p.url || p.caption; }), hum = r[3].filter(function (h) { return h.text || h.imageUrl; });
      var html = snippetCard(r[0]);
      html += '<h2 class="fd-sec" id="news">News</h2>' + (news.length ? news.slice(0, 60).map(function (n) { return newsItem(n, n.id === want); }).join('') : '<p class="fd-empty">No news yet.</p>');
      html += '<h2 class="fd-sec" id="social">Social</h2>' + (soc.length ? soc.slice(0, 30).map(socialItem).join('') : '<p class="fd-empty">No posts yet.</p>');
      if (hum.length) html += '<h2 class="fd-sec" id="coffee">☕ Coffee Break</h2>' + hum.slice(0, 30).map(humorItem).join('');
      el.innerHTML = html;
      if (want) { var all = el.querySelectorAll('.fd-news'), i = news.findIndex(function (n) { return n.id === want; }); if (all[i]) all[i].scrollIntoView({ block: 'start' }); }
      if (!navigator.onLine && !news.length) el.insertAdjacentHTML('afterbegin', '<p class="fd-empty">You are offline — news needs an internet connection.</p>');
    });
  };
})();
