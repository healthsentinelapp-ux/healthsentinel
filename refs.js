/* Health Sentinel — reference library and citation engine (works like a small EndNote / Zotero).
   Library is shared by every manuscript and dissertation: localStorage key hs_refs_v1.
   Citation marker in text:  [@Polack2020]  or several:  [@Polack2020; @Thomas2019]
   Styles: Vancouver (ICMJE / NLM), AMA 11, APA 7, Harvard (Cite Them Right).
   Online look-ups (DOI via Crossref, PMID and search via PubMed E-utilities) need internet; all else works offline. */
var HSRef = (function () {
  'use strict';
  var KEY = 'hs_refs_v1';
  var TYPES = {
    article: 'Journal article', book: 'Book', chapter: 'Book chapter', web: 'Web page / online document',
    report: 'Report / guideline', thesis: 'Thesis / dissertation', conference: 'Conference paper', raw: 'Typed reference (as written)'
  };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ------------------------------------------------------------------ storage */
  function load() {
    var d; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
    if (!d || !d.items) d = { items: [] };
    return d;
  }
  function save(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; }
  }
  function uid() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function blank(type) {
    return { id: uid(), type: type || 'article', authors: [], title: '', journal: '', journalAbbr: '', year: '', month: '', volume: '', issue: '',
      pages: '', doi: '', pmid: '', url: '', publisher: '', place: '', edition: '', editors: [], bookTitle: '', accessed: '', institution: '',
      degree: '', site: '', text: '', tags: [], notes: '', added: Date.now() };
  }

  /* ------------------------------------------------------------------ names */
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  /** "Polack, Fernando P" | "Polack FP" | "Fernando P. Polack" | "World Health Organization" → {family, given} or {literal} */
  function parseName(s) {
    s = clean(s).replace(/\.$/, '');
    if (!s) return null;
    if (/^\{.*\}$/.test(s)) return { literal: s.slice(1, -1) };
    if (s.indexOf(',') > 0) {
      var p = s.split(','); return { family: clean(p[0]), given: clean(p.slice(1).join(' ')) };
    }
    var w = s.split(' ');
    if (w.length === 1) return { literal: s };
    // MEDLINE short form "Polack FP" — last word all capitals, 1–3 letters
    if (/^[A-Z]{1,3}$/.test(w[w.length - 1])) return { family: w.slice(0, -1).join(' '), given: w[w.length - 1].split('').join(' ') };
    if (/(organi[sz]ation|ministry|council|society|association|group|committee|institute|department|college|board|world|national|government|unicef|who|icmr)/i.test(s) && w.length > 2)
      return { literal: s };
    return { family: w[w.length - 1], given: w.slice(0, -1).join(' ') };
  }
  function nameText(a) { return a.literal ? a.literal : (a.family + (a.given ? ', ' + a.given : '')); }
  function initialsOf(given, sep, dot) {
    // "Fernando P" → ["F","P"]; "J-P" → "J-P"; already "FP" → ["F","P"]
    given = clean(given || '');
    if (!given) return '';
    var parts = given.split(/[\s.]+/).filter(Boolean), out = [];
    parts.forEach(function (p) {
      if (/^[A-Z]{2,3}$/.test(p)) p.split('').forEach(function (c) { out.push(c); });
      else if (p.indexOf('-') > 0) out.push(p.split('-').map(function (x) { return x.charAt(0).toUpperCase() + (dot ? '.' : ''); }).join('-'));
      else out.push(p.charAt(0).toUpperCase());
    });
    return out.map(function (c) { return /\.$/.test(c) ? c : c + (dot ? '.' : ''); }).join(sep);
  }
  function famFirst(a) { return a.literal ? a.literal : a.family; }

  /* ------------------------------------------------------------------ cite keys */
  function baseKey(r) {
    var a = (r.authors || [])[0];
    var n = a ? (a.literal ? a.literal.split(' ')[0] : a.family) : (r.title || r.text || 'Ref').split(' ')[0];
    n = String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '') || 'Ref';
    var y = String(r.year || '').match(/\d{4}/);
    return n.charAt(0).toUpperCase() + n.slice(1) + (y ? y[0] : 'nd');
  }
  function assignKey(r, lib) {
    var used = {}; lib.items.forEach(function (x) { if (x !== r && x.key) used[x.key] = 1; });
    var b = baseKey(r), k = b, i = 0;
    while (used[k]) { k = b + 'abcdefghijklmnopqrstuvwxyz'.charAt(i++ % 26) + (i > 26 ? Math.floor(i / 26) : ''); }
    r.key = k; return k;
  }

  /* ------------------------------------------------------------------ duplicates */
  function normTitle(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80); }
  function findDuplicate(r, lib) {
    var d = (r.doi || '').toLowerCase(), p = String(r.pmid || ''), t = normTitle(r.title);
    return lib.items.filter(function (x) {
      if (x === r) return false;
      if (d && (x.doi || '').toLowerCase() === d) return true;
      if (p && String(x.pmid || '') === p) return true;
      return t.length > 20 && normTitle(x.title) === t;
    })[0] || null;
  }
  /** Adds refs, skipping duplicates. Returns {added:[], dup:[]} */
  function addMany(lib, refs) {
    var added = [], dup = [];
    refs.forEach(function (r) {
      if (!r) return;
      var d = findDuplicate(r, lib);
      if (d) { dup.push(d); return; }
      lib.items.push(r); assignKey(r, lib); added.push(r);
    });
    return { added: added, dup: dup };
  }

  /* ------------------------------------------------------------------ importers */
  function fromCrossref(m) {
    var t = m.type || '';
    var r = blank(/book-chapter/.test(t) ? 'chapter' : /^book|monograph|edited-book|reference-book/.test(t) ? 'book' :
      /proceedings/.test(t) ? 'conference' : /dissertation/.test(t) ? 'thesis' : /report/.test(t) ? 'report' : 'article');
    r.authors = (m.author || []).map(function (a) { return a.family ? { family: a.family, given: a.given || '' } : { literal: a.name || '' }; });
    r.editors = (m.editor || []).map(function (a) { return a.family ? { family: a.family, given: a.given || '' } : { literal: a.name || '' }; });
    r.title = clean((m.title || [])[0] || '').replace(/<[^>]+>/g, '');
    var ct = (m['container-title'] || [])[0] || '';
    if (r.type === 'chapter') r.bookTitle = ct; else r.journal = ct;
    r.journalAbbr = (m['short-container-title'] || [])[0] || '';
    var dp = (m['published-print'] || m['published-online'] || m.issued || {})['date-parts'];
    if (dp && dp[0]) { r.year = dp[0][0] ? String(dp[0][0]) : ''; r.month = dp[0][1] ? String(dp[0][1]) : ''; }
    r.volume = m.volume || ''; r.issue = m.issue || (m['journal-issue'] || {}).issue || ''; r.pages = (m.page || '').replace(/[–—]/g, '-');
    r.doi = m.DOI || ''; r.publisher = m.publisher || ''; r.url = '';
    if (m.ISBN) r.isbn = m.ISBN[0];
    return r;
  }
  /** MEDLINE / .nbib text (PubMed "Save → PubMed format"). May hold many records. */
  function fromMedline(text) {
    var recs = [], cur = null, last = null;
    String(text).replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = line.match(/^([A-Z]{2,4})\s*-\s(.*)$/);
      if (m) {
        if (m[1] === 'PMID') { cur = {}; recs.push(cur); }
        if (!cur) { cur = {}; recs.push(cur); }
        last = m[1]; (cur[last] = cur[last] || []).push(m[2]);
      } else if (/^\s{4,}/.test(line) && cur && last) {
        var a = cur[last]; a[a.length - 1] += ' ' + line.trim();
      }
    });
    return recs.filter(function (c) { return c.TI || c.BTI; }).map(function (c) {
      var pt = (c.PT || []).join(' ').toLowerCase();
      var r = blank(c.BTI && !c.TA ? (c.TI ? 'chapter' : 'book') : 'article');
      var names = c.FAU || c.AU || [];
      r.authors = names.map(parseName).filter(Boolean);
      if (!r.authors.length && c.CN) r.authors = c.CN.map(function (x) { return { literal: x }; });
      r.title = clean((c.TI || c.BTI || [''])[0]);
      if (r.type === 'chapter') r.bookTitle = clean(c.BTI[0]);
      r.journal = clean((c.JT || [''])[0]); r.journalAbbr = clean((c.TA || [''])[0]);
      var dp = clean((c.DP || [''])[0]); r.year = (dp.match(/\d{4}/) || [''])[0];
      var mo = dp.match(/\d{4}\s+([A-Za-z]{3})/); if (mo) r.month = String(MON.indexOf(mo[1]) + 1 || '');
      r.volume = clean((c.VI || [''])[0]); r.issue = clean((c.IP || [''])[0]); r.pages = clean((c.PG || [''])[0]);
      (c.LID || []).concat(c.AID || []).forEach(function (x) { var d = x.match(/^(\S+)\s*\[doi\]/); if (d && !r.doi) r.doi = d[1]; });
      r.pmid = clean((c.PMID || [''])[0]);
      r.publisher = clean((c.PB || [''])[0]); r.place = clean((c.PL || [''])[0]);
      if (/review/.test(pt)) r.tags = ['Review'];
      return r;
    });
  }
  var RIS_TYPE = { JOUR: 'article', JFULL: 'article', MGZN: 'article', EJOUR: 'article', BOOK: 'book', EBOOK: 'book', CHAP: 'chapter', ECHAP: 'chapter',
    ELEC: 'web', WEB: 'web', BLOG: 'web', RPRT: 'report', GOVDOC: 'report', THES: 'thesis', CONF: 'conference', CPAPER: 'conference' };
  function fromRIS(text) {
    var out = [], c = null;
    String(text).replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = line.match(/^([A-Z][A-Z0-9])  -\s?(.*)$/);
      if (!m) return;
      var tag = m[1], v = m[2].trim();
      if (tag === 'TY') { c = { TY: v }; return; }
      if (!c) return;
      if (tag === 'ER') { out.push(c); c = null; return; }
      (c[tag] = c[tag] || []).push(v);
    });
    if (c) out.push(c);
    return out.map(function (c) {
      var r = blank(RIS_TYPE[c.TY] || 'article');
      function g(t) { return (c[t] || [''])[0] || ''; }
      r.authors = (c.AU || c.A1 || []).map(parseName).filter(Boolean);
      r.editors = (c.ED || c.A2 || []).map(parseName).filter(Boolean);
      r.title = g('TI') || g('T1');
      var t2 = g('T2') || g('JF') || g('JO') || g('BT');
      if (r.type === 'chapter') r.bookTitle = t2; else if (r.type === 'conference') r.bookTitle = t2; else r.journal = t2;
      if (r.type === 'article') r.journalAbbr = g('J2') || g('JA') || '';
      var y = g('PY') || g('Y1') || g('DA'); r.year = (y.match(/\d{4}/) || [''])[0];
      r.volume = g('VL'); r.issue = g('IS'); r.pages = g('SP') + (g('EP') ? '-' + g('EP') : '');
      r.doi = g('DO').replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''); r.url = g('UR'); r.publisher = g('PB'); r.place = g('CY');
      r.edition = g('ET'); r.institution = r.type === 'thesis' ? g('PB') : ''; r.accessed = g('Y2');
      var an = g('AN'); if (/^\d{6,9}$/.test(an)) r.pmid = an;
      r.tags = c.KW || []; r.notes = (c.N1 || []).join(' ');
      return r;
    });
  }
  var ENW_TYPE = { 'Journal Article': 'article', 'Book': 'book', 'Book Section': 'chapter', 'Edited Book': 'book', 'Web Page': 'web',
    'Electronic Article': 'article', 'Report': 'report', 'Government Document': 'report', 'Thesis': 'thesis', 'Conference Paper': 'conference', 'Conference Proceedings': 'conference' };
  /** EndNote "Refer/BibIX" export (.enw, .txt): lines like %A Sharma, Anil  %T Title  %J Journal */
  function fromEndNote(text) {
    var recs = [], c = null;
    String(text).replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = line.match(/^%(\S)\s+(.*)$/);
      if (!m) { if (!line.trim()) { if (c) { recs.push(c); c = null; } } return; }
      if (m[1] === '0' && c) { recs.push(c); c = null; }
      c = c || {}; (c[m[1]] = c[m[1]] || []).push(m[2].trim());
    });
    if (c) recs.push(c);
    return recs.filter(function (c) { return c.T; }).map(function (c) {
      function g(t) { return (c[t] || [''])[0] || ''; }
      var r = blank(ENW_TYPE[g('0')] || (c.J ? 'article' : c.B ? 'chapter' : 'book'));
      r.authors = (c.A || []).map(parseName).filter(Boolean); r.editors = (c.E || []).map(parseName).filter(Boolean);
      r.title = g('T'); r.journal = g('J'); r.bookTitle = g('B'); r.year = (g('D').match(/\d{4}/) || [''])[0];
      r.volume = g('V'); r.issue = g('N'); r.pages = g('P'); r.publisher = g('I'); r.place = g('C'); r.edition = g('7');
      r.doi = g('R').replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''); r.url = g('U');
      var pm = g('M'); if (/^\d{6,9}$/.test(pm)) r.pmid = pm;
      if (r.type === 'thesis') { r.institution = r.publisher; r.degree = g('9'); }
      r.tags = (c.K || []).join(';').split(/[;\n]/).map(function (x) { return x.trim(); }).filter(Boolean); r.notes = g('Z');
      return r;
    });
  }
  var BIB_TYPE = { article: 'article', book: 'book', inbook: 'chapter', incollection: 'chapter', inproceedings: 'conference', conference: 'conference',
    phdthesis: 'thesis', mastersthesis: 'thesis', techreport: 'report', misc: 'web', online: 'web', electronic: 'web', report: 'report', thesis: 'thesis' };
  function fromBibTeX(text) {
    var out = [], re = /@(\w+)\s*\{\s*([^,]*),/g, m, s = String(text);
    while ((m = re.exec(s))) {
      var type = m[1].toLowerCase(); if (type === 'comment' || type === 'string' || type === 'preamble') continue;
      var i = re.lastIndex, depth = 1, j = i;
      while (j < s.length && depth > 0) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      var body = s.slice(i, j - 1), f = {}, fr = /(\w+)\s*=\s*/g, fm;
      while ((fm = fr.exec(body))) {
        var k = fm[1].toLowerCase(), p = fr.lastIndex, v = '';
        if (body[p] === '{') { var d = 1, q = p + 1; while (q < body.length && d > 0) { if (body[q] === '{') d++; else if (body[q] === '}') d--; q++; } v = body.slice(p + 1, q - 1); fr.lastIndex = q; }
        else if (body[p] === '"') { var q2 = body.indexOf('"', p + 1); v = body.slice(p + 1, q2); fr.lastIndex = q2 + 1; }
        else { var q3 = body.slice(p).search(/[,\n]/); v = body.slice(p, q3 < 0 ? body.length : p + q3); fr.lastIndex = p + (q3 < 0 ? body.length : q3); }
        f[k] = v.replace(/[{}]/g, '').replace(/\\&/g, '&').replace(/\s+/g, ' ').trim();
      }
      var r = blank(BIB_TYPE[type] || 'article');
      function names(x) { return (x || '').split(/\s+and\s+/i).map(parseName).filter(Boolean); }
      r.authors = names(f.author); r.editors = names(f.editor);
      r.title = f.title || ''; r.journal = f.journal || f.journaltitle || ''; r.bookTitle = f.booktitle || '';
      if (type === 'book' || type === 'inbook') r.bookTitle = r.type === 'chapter' ? (f.booktitle || f.title) : '';
      r.year = ((f.year || f.date || '').match(/\d{4}/) || [''])[0]; r.volume = f.volume || ''; r.issue = f.number || f.issue || '';
      r.pages = (f.pages || '').replace(/--/g, '-'); r.doi = f.doi || ''; r.url = f.url || ''; r.publisher = f.publisher || '';
      r.place = f.address || f.location || ''; r.edition = f.edition || ''; r.institution = f.school || f.institution || '';
      r.pmid = f.pmid || ''; r.accessed = f.urldate || '';
      if (type === 'phdthesis') r.degree = 'PhD'; if (type === 'mastersthesis') r.degree = 'Masters';
      out.push(r);
    }
    return out;
  }
  /** Each non-empty line kept exactly as typed (old Manuscript Helper references, or a list pasted from Word). */
  function fromLines(text) {
    return String(text).split(/\n+/).map(function (l) { return l.replace(/^\s*(\[\d+\]|\d+[.)])\s*/, '').trim(); }).filter(function (l) { return l.length > 8; })
      .map(function (l) {
        var r = blank('raw'); r.text = l;
        var y = l.match(/\b(19|20)\d{2}\b/); r.year = y ? y[0] : '';
        var a = l.match(/^([A-Z][A-Za-z'\-]+)/); if (a) r.authors = [{ family: a[1], given: '' }];
        var d = l.match(/10\.\d{4,9}\/[^\s,;]+/); if (d) r.doi = d[0].replace(/\.$/, '');
        r.title = l.slice(0, 160);
        return r;
      });
  }
  /** Works out what was pasted or opened: RIS, BibTeX, MEDLINE/nbib, a list of DOIs/PMIDs, or plain lines. */
  function detect(text) {
    var s = String(text || '').trim();
    if (/^TY  - /m.test(s)) return 'ris';
    if (/^%0 /m.test(s) || (/^%T /m.test(s) && /^%A /m.test(s))) return 'endnote';
    if (/@\w+\s*\{/.test(s)) return 'bibtex';
    if (/^PMID-\s*\d+/m.test(s) || /^PMID- /m.test(s)) return 'medline';
    var toks = s.split(/[\s,;]+/).filter(Boolean);
    if (toks.length && toks.every(function (t) { return /^(https?:\/\/(dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/i.test(t) || /^(PMID:?)?\d{5,9}$/i.test(t); })) return 'ids';
    return 'lines';
  }
  function parse(text) {
    var k = detect(text);
    if (k === 'ris') return fromRIS(text);
    if (k === 'bibtex') return fromBibTeX(text);
    if (k === 'endnote') return fromEndNote(text);
    if (k === 'medline') return fromMedline(text);
    if (k === 'lines') return fromLines(text);
    return [];
  }

  /* ------------------------------------------------------------------ online look-ups */
  function cleanDoi(s) { return String(s || '').trim().replace(/^doi:\s*/i, '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/[.,;]$/, ''); }
  function getJSON(url) {
    return fetch(url).then(function (res) { if (!res.ok) throw new Error(res.status === 404 ? 'not-found' : 'http-' + res.status); return res.json(); });
  }
  function byDOI(doi) {
    doi = cleanDoi(doi);
    return getJSON('https://api.crossref.org/works/' + encodeURIComponent(doi)).then(function (j) { return fromCrossref(j.message); });
  }
  var EU = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
  function byPMIDs(ids) {
    ids = [].concat(ids).map(function (x) { return String(x).replace(/\D/g, ''); }).filter(Boolean);
    if (!ids.length) return Promise.resolve([]);
    return fetch(EU + 'efetch.fcgi?db=pubmed&rettype=medline&retmode=text&id=' + ids.join(','))
      .then(function (res) { if (!res.ok) throw new Error('http-' + res.status); return res.text(); })
      .then(fromMedline);
  }
  /** PubMed search: returns [{pmid, title, authors, source, year}] */
  /** "33301246, 35123456 34567890" → ['33301246', …] or null when the text is not a list of PMIDs */
  function pmidList(q) {
    var t = String(q || '').split(/[\s,;]+/).filter(Boolean);
    if (!t.length || !t.every(function (x) { return /^(PMID:?)?\d{5,9}$/i.test(x); })) return null;
    return t.map(function (x) { return x.replace(/\D/g, ''); });
  }
  function searchPubMed(q, max) {
    var ids = pmidList(q);
    if (ids) { q = ids.map(function (i) { return i + '[uid]'; }).join(' OR '); max = Math.max(ids.length, max || 20); }
    return getJSON(EU + 'esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=' + (max || 20) + '&term=' + encodeURIComponent(q))
      .then(function (j) {
        var ids = (j.esearchresult || {}).idlist || [], total = +((j.esearchresult || {}).count || 0);
        if (!ids.length) return { total: total, items: [] };
        return getJSON(EU + 'esummary.fcgi?db=pubmed&retmode=json&id=' + ids.join(',')).then(function (s) {
          var res = s.result || {};
          return { total: total, items: ids.map(function (id) {
            var x = res[id] || {};
            var au = (x.authors || []).map(function (a) { return a.name; });
            return { pmid: id, title: x.title || '', authors: au.length > 3 ? au.slice(0, 3).join(', ') + ' et al.' : au.join(', '),
              source: x.source || '', year: ((x.pubdate || '').match(/\d{4}/) || [''])[0] };
          }) };
        });
      });
  }
  /** Fetches every DOI / PMID in a pasted list. Returns {refs, failed} */
  function fetchIds(text) {
    var toks = String(text).split(/[\s,;]+/).filter(Boolean), dois = [], pmids = [];
    toks.forEach(function (t) { if (/10\.\d{4,9}\//.test(t)) dois.push(cleanDoi(t)); else if (/\d{5,9}/.test(t)) pmids.push(t.replace(/\D/g, '')); });
    var refs = [], failed = [];
    var jobs = dois.map(function (d) { return byDOI(d).then(function (r) { refs.push(r); }, function () { failed.push(d); }); });
    if (pmids.length) jobs.push(byPMIDs(pmids).then(function (rs) {
      refs.push.apply(refs, rs);
      pmids.forEach(function (p) { if (!rs.some(function (r) { return r.pmid === p; })) failed.push('PMID ' + p); });
    }, function () { pmids.forEach(function (p) { failed.push('PMID ' + p); }); }));
    return Promise.all(jobs).then(function () { return { refs: refs, failed: failed }; });
  }

  /* ------------------------------------------------------------------ exporters */
  var RIS_OUT = { article: 'JOUR', book: 'BOOK', chapter: 'CHAP', web: 'ELEC', report: 'RPRT', thesis: 'THES', conference: 'CONF', raw: 'GEN' };
  function toRIS(refs) {
    return refs.map(function (r) {
      var L = ['TY  - ' + (RIS_OUT[r.type] || 'GEN')];
      function add(t, v) { if (v) L.push(t + '  - ' + v); }
      (r.authors || []).forEach(function (a) { add('AU', nameText(a)); });
      (r.editors || []).forEach(function (a) { add('ED', nameText(a)); });
      add('TI', r.type === 'raw' ? r.text : r.title);
      add('T2', r.type === 'chapter' || r.type === 'conference' ? r.bookTitle : r.journal); add('J2', r.journalAbbr);
      add('PY', r.year); add('VL', r.volume); add('IS', r.issue);
      if (r.pages) { var p = String(r.pages).split('-'); add('SP', p[0]); add('EP', p[1]); }
      add('DO', r.doi); add('UR', r.url); add('PB', r.publisher || r.institution); add('CY', r.place); add('ET', r.edition);
      add('AN', r.pmid); add('Y2', r.accessed); (r.tags || []).forEach(function (k) { add('KW', k); }); add('N1', r.notes);
      L.push('ER  - '); return L.join('\r\n');
    }).join('\r\n\r\n') + '\r\n';
  }
  var BIB_OUT = { article: 'article', book: 'book', chapter: 'incollection', web: 'misc', report: 'techreport', thesis: 'phdthesis', conference: 'inproceedings', raw: 'misc' };
  function toBibTeX(refs) {
    function b(v) { return '{' + String(v).replace(/([&%#_])/g, '\\$1') + '}'; }
    return refs.map(function (r) {
      var F = [];
      function add(k, v) { if (v) F.push('  ' + k + ' = ' + b(v)); }
      add('author', (r.authors || []).map(function (a) { return a.literal ? '{' + a.literal + '}' : nameText(a); }).join(' and '));
      add('editor', (r.editors || []).map(nameText).join(' and '));
      add('title', r.type === 'raw' ? r.text : r.title);
      if (r.type === 'article') add('journal', r.journal || r.journalAbbr); else add('booktitle', r.bookTitle);
      add('year', r.year); add('volume', r.volume); add('number', r.issue); add('pages', String(r.pages || '').replace('-', '--'));
      add('doi', r.doi); add('url', r.url); add('publisher', r.publisher); add('address', r.place); add('edition', r.edition);
      add('school', r.type === 'thesis' ? r.institution : ''); add('institution', r.type === 'report' ? r.institution : ''); add('pmid', r.pmid);
      return '@' + (BIB_OUT[r.type] || 'misc') + '{' + (r.key || baseKey(r)) + ',\n' + F.join(',\n') + '\n}';
    }).join('\n\n') + '\n';
  }

  /* ------------------------------------------------------------------ formatting helpers
     Output is a list of runs: {t:'text', i:true (italic), b:true (bold), sup:true (superscript)} */
  function T(t) { return { t: t }; }
  function I(t) { return { t: t, i: true }; }
  function end(s) { s = clean(s); return s ? (/[.?!]$/.test(s) ? s : s + '.') : ''; }
  function noEnd(s) { return clean(s).replace(/[.]$/, ''); }
  function sentenceCase(s) { return s; }   // titles are kept as entered (journals differ; editing is the user's choice)
  function elidePages(p) {
    // NLM: 2603-2615 → 2603-15 ; 123-129 → 123-9
    var m = String(p || '').replace(/[–—]/g, '-').match(/^(\d+)-(\d+)$/);
    if (!m || m[2].length !== m[1].length) return String(p || '').replace(/[–—]/g, '-');
    var a = m[1], b = m[2], i = 0; while (i < a.length - 1 && a[i] === b[i]) i++;
    return a + '-' + b.slice(i);
  }
  function enDash(p) { return String(p || '').replace(/-/g, '–'); }
  function fmtAccessed(s, style) {
    if (!s) return '';
    var d = new Date(String(s).length === 10 ? s + 'T00:00:00' : s);
    if (isNaN(d)) return s;
    if (style === 'vancouver') return d.getFullYear() + ' ' + MON[d.getMonth()] + ' ' + d.getDate();
    if (style === 'ama') return MONTH[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    return d.getDate() + ' ' + MONTH[d.getMonth()] + ' ' + d.getFullYear();
  }
  var MINOR = { a: 1, an: 1, and: 1, as: 1, at: 1, by: 1, for: 1, from: 1, in: 1, into: 1, of: 1, on: 1, or: 1, the: 1, to: 1, with: 1, de: 1, la: 1, et: 1 };
  /** "The New England journal of medicine" → "The New England Journal of Medicine" (PubMed full titles come lower-case) */
  function journalCase(s) {
    s = noEnd(s);
    return s.split(' ').map(function (w, i) {
      if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w)) return w;            // keeps BMJ, PLoS, IJCM, 2nd
      var lw = w.toLowerCase();
      if (i > 0 && MINOR[lw]) return lw;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }
  function pagesHarv(p) { p = String(p || ''); return /^[A-Za-z]*\d+[A-Za-z]*$/.test(p) && !/^\d+$/.test(p) ? p : 'pp. ' + enDash(p); }
  function doiUrl(d) { return d ? 'https://doi.org/' + cleanDoi(d) : ''; }

  /* author lists per style */
  function authVanc(list, max, keep) {
    var a = (list || []).map(function (x) { return x.literal ? x.literal : x.family + (x.given ? ' ' + initialsOf(x.given, '', false) : ''); });
    if (!a.length) return '';
    if (a.length > max) a = a.slice(0, keep).concat(['et al']);
    return a.join(', ');
  }
  function authAPA(list) {
    var a = (list || []).map(function (x) { return x.literal ? x.literal : x.family + (x.given ? ', ' + initialsOf(x.given, ' ', true) : ''); });
    if (!a.length) return '';
    if (a.length === 1) return a[0];
    if (a.length <= 20) return a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1];
    return a.slice(0, 19).join(', ') + ', . . . ' + a[a.length - 1];
  }
  function authHarv(list) {
    var a = (list || []).map(function (x) { return x.literal ? x.literal : x.family + (x.given ? ', ' + initialsOf(x.given, '', true) : ''); });
    if (!a.length) return '';
    if (a.length > 3) return a[0] + ' et al.';
    if (a.length === 1) return a[0];
    return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  }
  function edsShort(list, style) {
    var a = (list || []).map(function (x) {
      if (x.literal) return x.literal;
      if (style === 'apa' || style === 'harvard') return initialsOf(x.given, style === 'apa' ? ' ' : '', true) + ' ' + x.family;
      return x.family + (x.given ? ' ' + initialsOf(x.given, '', false) : '');
    });
    if (!a.length) return '';
    if (style === 'apa') return (a.length > 2 ? a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1] : a.join(' & ')) + (a.length > 1 ? ' (Eds.)' : ' (Ed.)');
    if (style === 'harvard') return (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]) + (a.length > 1 ? ' (eds.)' : ' (ed.)');
    return a.join(', ') + (style === 'ama' ? (a.length > 1 ? ', eds' : ', ed') : (a.length > 1 ? ', editors' : ', editor'));
  }
  function ed(n, style) {
    if (!n) return '';
    n = String(n).replace(/\s*(ed\.?|edition|edn\.?)$/i, '');
    var num = /^\d+$/.test(n) ? n + (n === '1' ? 'st' : n === '2' ? 'nd' : n === '3' ? 'rd' : 'th') : n;
    if (num === '1st') return '';
    return style === 'harvard' ? num + ' edn.' : num + ' ed.';
  }

  /* ------------------------------------------------------------------ the four styles */
  function vancouver(r) {
    var o = [], A = authVanc(r.authors, 6, 6);
    if (r.type === 'raw') return [T(r.text)];
    if (A) o.push(T(end(A) + ' '));
    if (r.type === 'article') {
      o.push(T(end(r.title) + ' '));
      var j = noEnd(r.journalAbbr || r.journal);
      var s = (j ? j + '. ' : '') + (r.year || '') + (r.volume ? ';' + r.volume : '') + (r.issue ? '(' + r.issue + ')' : '') + (r.pages ? ':' + elidePages(r.pages) : '') + '.';
      o.push(T(s));
      if (r.doi) o.push(T(' doi: ' + cleanDoi(r.doi)));
      if (r.pmid && !r.doi) o.push(T(' PMID: ' + r.pmid));
    } else if (r.type === 'chapter' || r.type === 'conference') {
      o.push(T(end(r.title) + ' In: ' + (r.editors && r.editors.length ? edsShort(r.editors, 'vancouver') + '. ' : '') + end(r.bookTitle) + ' '));
      if (r.edition && ed(r.edition, 'v')) o.push(T(ed(r.edition, 'v') + ' '));
      o.push(T((r.place ? r.place + ': ' : '') + (r.publisher ? r.publisher + '; ' : '') + (r.year || '') + '.' + (r.pages ? ' p. ' + elidePages(r.pages) + '.' : '')));
    } else if (r.type === 'web') {
      o.push(T(noEnd(r.title) + ' [Internet]. ' + ((r.place || r.publisher || r.site) ? (r.place ? r.place + ': ' : '') + (r.publisher || r.site || '') + '; ' : '') +
        (r.year || '') + (r.accessed ? ' [cited ' + fmtAccessed(r.accessed, 'vancouver') + ']' : '') + '.' + (r.url ? ' Available from: ' + r.url : '')));
    } else if (r.type === 'thesis') {
      o.push(T(noEnd(r.title) + ' [' + (/phd|doctor/i.test(r.degree) ? 'dissertation' : 'dissertation') + ']. ' + (r.place ? r.place + ': ' : '') + (r.institution || r.publisher || '') + '; ' + (r.year || '') + '.'));
    } else { // book, report
      o.push(T(end(r.title) + ' ' + (r.edition && ed(r.edition, 'v') ? ed(r.edition, 'v') + ' ' : '') + (r.place ? r.place + ': ' : '') + (r.publisher || r.institution ? (r.publisher || r.institution) + '; ' : '') + (r.year || '') + '.'));
      if (r.url && r.type === 'report') o.push(T(' Available from: ' + r.url));
    }
    return o;
  }
  function ama(r) {
    var o = [], A = authVanc(r.authors, 6, 3);
    if (r.type === 'raw') return [T(r.text)];
    if (A) o.push(T(end(A) + ' '));
    if (r.type === 'article') {
      o.push(T(end(r.title) + ' '));
      o.push(I(noEnd(r.journalAbbr || r.journal) + '.'));
      o.push(T(' ' + (r.year || '') + (r.volume ? ';' + r.volume : '') + (r.issue ? '(' + r.issue + ')' : '') + (r.pages ? ':' + r.pages : '') + '.'));
      if (r.doi) o.push(T(' doi:' + cleanDoi(r.doi)));
    } else if (r.type === 'chapter' || r.type === 'conference') {
      o.push(T(end(r.title) + ' In: ' + (r.editors && r.editors.length ? edsShort(r.editors, 'ama') + '. ' : '')));
      o.push(I(end(r.bookTitle))); o.push(T(' ' + (r.edition && ed(r.edition, 'a') ? ed(r.edition, 'a') + ' ' : '') + (r.publisher ? r.publisher + '; ' : '') + (r.year || '') + (r.pages ? ':' + r.pages : '') + '.'));
    } else if (r.type === 'web') {
      o.push(T(end(r.title) + ' ' + (r.site || r.publisher ? end(r.site || r.publisher) + ' ' : '') + (r.year ? 'Published ' + r.year + '. ' : '') +
        (r.accessed ? 'Accessed ' + fmtAccessed(r.accessed, 'ama') + '. ' : '') + (r.url || '')));
    } else if (r.type === 'thesis') {
      o.push(I(end(r.title))); o.push(T(' Dissertation. ' + (r.institution || r.publisher || '') + '; ' + (r.year || '') + '.'));
    } else {
      o.push(I(end(r.title))); o.push(T(' ' + (r.edition && ed(r.edition, 'a') ? ed(r.edition, 'a') + ' ' : '') + (r.publisher || r.institution ? (r.publisher || r.institution) + '; ' : '') + (r.year || '') + '.'));
      if (r.url && r.type === 'report') o.push(T(' ' + r.url));
    }
    return o;
  }
  function apa(r, suffix) {
    var o = [], A = authAPA(r.authors), y = (r.year || 'n.d.') + (suffix || '');
    if (r.type === 'raw') return [T(r.text)];
    var lead = A ? A + (/\.$/.test(A) ? '' : '.') + ' (' + y + '). ' : '';
    if (r.type === 'article') {
      if (lead) o.push(T(lead)); o.push(T(end(r.title) + ' '));
      if (!lead) o.push(T('(' + y + '). '));
      o.push(I(journalCase(r.journal || r.journalAbbr)));
      if (r.volume) { o.push(T(', ')); o.push(I(r.volume)); }
      o.push(T((r.issue ? '(' + r.issue + ')' : '') + (r.pages ? ', ' + enDash(r.pages) : '') + '.'));
      if (r.doi) o.push(T(' ' + doiUrl(r.doi))); else if (r.url) o.push(T(' ' + r.url));
    } else if (r.type === 'chapter' || r.type === 'conference') {
      o.push(T(lead + end(r.title) + ' In ' + (r.editors && r.editors.length ? edsShort(r.editors, 'apa') + ', ' : '')));
      o.push(I(noEnd(r.bookTitle)));
      o.push(T(((r.edition && ed(r.edition, 'apa')) || r.pages ? ' (' + [ed(r.edition, 'apa'), r.pages ? 'pp. ' + enDash(r.pages) : ''].filter(Boolean).join(', ') + ')' : '') + '. ' + end(r.publisher || '')));
      if (r.doi) o.push(T(' ' + doiUrl(r.doi)));
    } else if (r.type === 'web') {
      o.push(T(lead || ''));
      o.push(I(noEnd(r.title))); if (!lead) o.push(T(' (' + y + ')'));
      o.push(T('. ' + (r.site || r.publisher ? end(r.site || r.publisher) + ' ' : '') + (r.url || '')));
    } else if (r.type === 'thesis') {
      o.push(T(lead)); o.push(I(noEnd(r.title)));
      o.push(T(' [' + (/phd|doctor/i.test(r.degree || '') ? 'Doctoral dissertation' : "Master's thesis") + (r.institution ? ', ' + r.institution : '') + '].' + (r.url ? ' ' + r.url : '')));
    } else {
      o.push(T(lead)); o.push(I(noEnd(r.title)));
      o.push(T((r.edition && ed(r.edition, 'apa') ? ' (' + ed(r.edition, 'apa') + ')' : '') + '. ' + end(r.publisher || r.institution || '') + (r.doi ? ' ' + doiUrl(r.doi) : r.url ? ' ' + r.url : '')));
    }
    return o;
  }
  function harvard(r, suffix) {
    var o = [], A = authHarv(r.authors), y = (r.year || 'no date') + (suffix || '');
    if (r.type === 'raw') return [T(r.text)];
    var lead = (A ? A + ' ' : '') + '(' + y + ') ';
    if (r.type === 'article') {
      o.push(T(lead + "'" + noEnd(r.title) + "', "));
      o.push(I(journalCase(r.journal || r.journalAbbr)));
      o.push(T((r.volume ? ', ' + r.volume : '') + (r.issue ? '(' + r.issue + ')' : '') + (r.pages ? ', ' + pagesHarv(r.pages) : '') + '.'));
      if (r.doi) o.push(T(' Available at: ' + doiUrl(r.doi) + '.'));
    } else if (r.type === 'chapter' || r.type === 'conference') {
      o.push(T(lead + "'" + noEnd(r.title) + "', in " + (r.editors && r.editors.length ? edsShort(r.editors, 'harvard') + ' ' : '')));
      o.push(I(noEnd(r.bookTitle)));
      o.push(T('. ' + (r.edition && ed(r.edition, 'harvard') ? ed(r.edition, 'harvard') + ' ' : '') + (r.place ? r.place + ': ' : '') + (r.publisher || '') + (r.pages ? ', pp. ' + enDash(r.pages) : '') + '.'));
    } else if (r.type === 'web') {
      o.push(T(lead)); o.push(I(noEnd(r.title)));
      o.push(T('. ' + (r.url ? 'Available at: ' + r.url + ' ' : '') + (r.accessed ? '(Accessed: ' + fmtAccessed(r.accessed, 'harvard') + ').' : '')));
    } else if (r.type === 'thesis') {
      o.push(T(lead)); o.push(I(noEnd(r.title)));
      o.push(T('. ' + (r.degree ? r.degree + ' thesis. ' : 'Thesis. ') + end(r.institution || r.publisher || '')));
    } else {
      o.push(T(lead)); o.push(I(noEnd(r.title)));
      o.push(T('. ' + (r.edition && ed(r.edition, 'harvard') ? ed(r.edition, 'harvard') + ' ' : '') + (r.place ? r.place + ': ' : '') + end(r.publisher || r.institution || '') + (r.url ? ' Available at: ' + r.url + '.' : '')));
    }
    return o;
  }
  var STYLES = {
    vancouver: { name: 'Vancouver (ICMJE / NLM)', numeric: true, fmt: vancouver, note: 'Numbered in order of first citation. Used by most Indian and international medical journals and universities.' },
    ama: { name: 'AMA (11th edition)', numeric: true, sup: true, fmt: ama, note: 'Numbered, superscript in text. JAMA family and many US journals.' },
    apa: { name: 'APA (7th edition)', numeric: false, fmt: apa, note: 'Author–year in text, list in alphabetical order. Psychology, nursing, education.' },
    harvard: { name: 'Harvard (Cite Them Right)', numeric: false, fmt: harvard, note: 'Author–year in text, list in alphabetical order.' }
  };

  /* in-text author part for author–year styles */
  function inTextName(r, style) {
    var a = r.authors || [], and = style === 'apa' ? ' & ' : ' and ';
    if (r.type === 'raw' && !a.length) return (r.text || '').split(/[.,]/)[0].slice(0, 30);
    if (!a.length) return '"' + String(r.title || '').split(' ').slice(0, 4).join(' ') + '"';
    if (a.length === 1) return famFirst(a[0]);
    if (a.length === 2) return famFirst(a[0]) + and + famFirst(a[1]);
    return famFirst(a[0]) + ' et al.';
  }
  function sortKey(r) {
    var a = (r.authors || [])[0];
    return ((a ? famFirst(a) : (r.title || r.text || '')) + ' ' + (r.year || '9999') + ' ' + (r.title || r.text || '')).toLowerCase();
  }

  /* ------------------------------------------------------------------ the citation pass
     texts: array of strings in document order. Returns an object that formats text and the list. */
  var CITE = /\[@([^\]]+)\]/g;
  /* one or more citations next to each other, e.g. [@a] [@b][@c] — printed as one group: [1-3] */
  var GROUP = /\[@[^\]]+\](?:\s*\[@[^\]]+\])*/g;
  function keysIn(inner) { return inner.split(/[;,]/).map(function (k) { return k.trim().replace(/^@/, ''); }).filter(Boolean); }
  function prepare(texts, lib, styleId, opts) {
    opts = opts || {};
    var S = STYLES[styleId] || STYLES.vancouver, byKey = {}, order = [], seen = {}, missing = {};
    lib.items.forEach(function (r) { if (r.key) byKey[r.key] = r; });
    texts.forEach(function (t) {
      String(t || '').replace(CITE, function (_, inner) {
        keysIn(inner).forEach(function (k) {
          var r = byKey[k];
          if (!r) { missing[k] = 1; return; }
          if (!seen[r.id]) { seen[r.id] = 1; order.push(r); }
        });
        return _;
      });
    });
    (opts.extra || []).forEach(function (id) {
      var r = lib.items.filter(function (x) { return x.id === id; })[0];
      if (r && !seen[r.id]) { seen[r.id] = 1; order.push(r); }
    });
    if (opts.includeAll) lib.items.forEach(function (r) { if (!seen[r.id]) { seen[r.id] = 1; order.push(r); } });
    var list = order.slice(), num = {}, suffix = {};
    if (S.numeric) list.forEach(function (r, i) { num[r.id] = i + 1; });
    else {
      list.sort(function (a, b) { return sortKey(a) < sortKey(b) ? -1 : 1; });
      var grp = {};
      list.forEach(function (r) { var g = inTextName(r, styleId) + '|' + (r.year || ''); (grp[g] = grp[g] || []).push(r); });
      Object.keys(grp).forEach(function (g) { if (grp[g].length > 1) grp[g].forEach(function (r, i) { suffix[r.id] = 'abcdefghijklmnopqrstuvwxyz'.charAt(i); }); });
    }
    function compress(nums) {
      nums = nums.slice().sort(function (a, b) { return a - b; }).filter(function (n, i, a) { return a.indexOf(n) === i; });
      var out = [], i = 0;
      while (i < nums.length) {
        var j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
        out.push(j - i >= 2 ? nums[i] + (styleId === 'ama' ? '-' : '–') + nums[j] : (j === i + 1 ? nums[i] + ',' + nums[j] : String(nums[i])));
        i = j + 1;
      }
      return out.join(',');
    }
    /** Returns runs for one block of text with citations replaced. */
    function runs(text) {
      var out = [], last = 0, s = String(text || ''), m;
      GROUP.lastIndex = 0;
      while ((m = GROUP.exec(s))) {
        if (m.index > last) out.push({ t: s.slice(last, m.index) });
        var keys = []; m[0].replace(CITE, function (_, inner) { keysIn(inner).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); return _; });
        var miss = keys.filter(function (k) { return !byKey[k]; });
        var ok = keys.map(function (k) { return byKey[k]; }).filter(Boolean);
        if (miss.length) out.push({ t: '[?' + miss.join(', ') + '?]', b: true });
        if (!ok.length) { /* nothing to number */ }
        else if (S.numeric) {
          var c = compress(ok.map(function (r) { return num[r.id]; }));
          if (S.sup) {
            // AMA: superscript after punctuation is the editor's job; trim the space before it
            if (out.length && /\s$/.test(out[out.length - 1].t)) out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, '');
            out.push({ t: c, sup: true });
          } else out.push({ t: opts.supVanc ? c : '[' + c + ']', sup: !!opts.supVanc });
        } else {
          var parts = ok.slice().sort(function (a, b) { return sortKey(a) < sortKey(b) ? -1 : 1; })
            .map(function (r) { return inTextName(r, styleId) + (styleId === 'apa' ? ', ' : ' ') + (r.year || (styleId === 'apa' ? 'n.d.' : 'no date')) + (suffix[r.id] || ''); });
          out.push({ t: '(' + parts.join('; ') + ')' });
        }
        last = m.index + m[0].length;
      }
      if (last < s.length) out.push({ t: s.slice(last) });
      return out;
    }
    function entry(r) { return S.fmt(r, suffix[r.id] || ''); }
    return { style: S, styleId: styleId, list: list, num: num, missing: Object.keys(missing), runs: runs, entry: entry,
      unused: lib.items.filter(function (r) { return !seen[r.id]; }) };
  }
  function plain(runs) { return runs.map(function (x) { return x.sup ? '^' + x.t : x.t; }).join(''); }
  function runsHTML(runs) {
    function e(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    return runs.map(function (x) {
      var s = e(x.t);
      if (x.i) s = '<i>' + s + '</i>'; if (x.b) s = '<b>' + s + '</b>'; if (x.sup) s = '<sup>' + s + '</sup>';
      return s;
    }).join('');
  }
  /** One formatted reference as plain text (for the library list). */
  function preview(r, styleId) { return plain((STYLES[styleId] || STYLES.vancouver).fmt(r, '')); }

  return { KEY: KEY, TYPES: TYPES, STYLES: STYLES, load: load, save: save, blank: blank, uid: uid, parseName: parseName, nameText: nameText,
    assignKey: assignKey, findDuplicate: findDuplicate, addMany: addMany, detect: detect, parse: parse, fromLines: fromLines,
    byDOI: byDOI, byPMIDs: byPMIDs, searchPubMed: searchPubMed, pmidList: pmidList, fromEndNote: fromEndNote, fetchIds: fetchIds, cleanDoi: cleanDoi,
    toRIS: toRIS, toBibTeX: toBibTeX, prepare: prepare, plain: plain, runsHTML: runsHTML, preview: preview, keysIn: keysIn, CITE: CITE };
})();
