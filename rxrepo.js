/* Health Sentinel — local saved-items repository.
   Saves generated documents on the device and lets you search by patient name
   or unique ID and load a patient's details back into any form. Stored in
   localStorage (encrypted in account mode). */
window.HSRepo = (function () {
  var KEY = 'hs_records';
  function all() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function persist(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
  function uid() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function save(rec) { var a = all(); rec.id = uid(); rec.savedAt = Date.now(); a.push(rec); persist(a); return rec.id; }
  function remove(id) { persist(all().filter(function (x) { return x.id !== id; })); }
  function get(id) { return all().filter(function (x) { return x.id === id; })[0]; }
  function esc(s) { return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function fmt(ts) { var d = new Date(ts); if (isNaN(d)) return ''; var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; function p(n){return(n<10?'0':'')+n;} return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear() + ', ' + p(d.getHours()) + ':' + p(d.getMinutes()); }

  // unique patients (by pid, else name) matching a query in name or id
  function searchPatients(q) {
    q = (q || '').trim().toLowerCase();
    var map = {}, list = [];
    all().sort(function (a, b) { return b.savedAt - a.savedAt; }).forEach(function (r) {
      var key = (r.pid || r.name || '').toLowerCase(); if (!key) return;
      if (!map[key]) { map[key] = { name: r.name || '', pid: r.pid || '', age: r.age || '', sex: r.sex || '', last: r.savedAt, count: 0 }; list.push(map[key]); }
      map[key].count++;
    });
    if (!q) return list;
    return list.filter(function (p) { return (p.name + ' ' + p.pid).toLowerCase().indexOf(q) > -1; });
  }
  function recordsFor(pid, name) {
    pid = (pid || '').toLowerCase(); name = (name || '').toLowerCase();
    return all().sort(function (a, b) { return b.savedAt - a.savedAt; }).filter(function (r) {
      if (pid && (r.pid || '').toLowerCase() === pid) return true;
      if (!pid && name && (r.name || '').toLowerCase() === name) return true;
      return false;
    });
  }

  function flash(msg) {
    var t = document.createElement('div'); t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#16324a;color:#fff;padding:10px 18px;border-radius:22px;font:600 13px/1 "DM Sans",system-ui,Arial;z-index:2147483000;box-shadow:0 6px 20px rgba(0,0,0,.3)';
    document.body.appendChild(t); setTimeout(function () { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 400); }, 1600);
  }

  function attachSaveButton(getRec) {
    var form = document.getElementById('f'); if (!form) return;
    var row = document.createElement('div'); row.className = 'actions';
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost'; b.textContent = '💾 Save to my records';
    b.addEventListener('click', function () { var rec = getRec(); if (!rec) return; save(rec); flash('Saved to your records'); });
    row.appendChild(b); form.appendChild(row);
  }

  function attachPatientLoader(onPick) {
    var pn = document.getElementById('pName'); if (!pn) return;
    var sec = pn.closest ? pn.closest('.sec') : null; if (!sec) return;
    var box = document.createElement('div'); box.style.position = 'relative'; box.style.marginBottom = '6px';
    box.innerHTML = '<label>Load a saved item</label>'
      + '<input id="hsrepo-q" placeholder="Search saved items by name or ID…" autocomplete="off">'
      + '<div id="hsrepo-res" style="position:absolute;left:0;right:0;top:100%;z-index:40;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.15);margin-top:2px;max-height:240px;overflow:auto;display:none"></div>';
    var h3 = sec.querySelector('h3'); if (h3 && h3.insertAdjacentElement) h3.insertAdjacentElement('afterend', box); else sec.insertBefore(box, sec.firstChild);
    var q = box.querySelector('#hsrepo-q'), res = box.querySelector('#hsrepo-res');
    function render() {
      var items = searchPatients(q.value).slice(0, 8);
      if (!q.value.trim() || !items.length) { res.style.display = 'none'; res.innerHTML = ''; return; }
      res.innerHTML = items.map(function (p, i) {
        return '<div class="hsrepo-item" data-i="' + i + '" style="padding:9px 12px;cursor:pointer;border-bottom:1px solid #eef4f2"><b>' + esc(p.name || '(no name)') + '</b>'
          + (p.pid ? ' <span style="color:#5f7b74;font-size:12px">· ' + esc(p.pid) + '</span>' : '')
          + '<div style="font-size:11px;color:#9bb0aa">' + [p.age ? 'Age ' + esc(p.age) : '', p.sex || '', p.count + ' record' + (p.count > 1 ? 's' : '')].filter(Boolean).join(' · ') + '</div></div>';
      }).join('');
      res.style.display = 'block';
      Array.prototype.forEach.call(res.querySelectorAll('.hsrepo-item'), function (el) {
        el.addEventListener('click', function () { onPick(items[parseInt(el.getAttribute('data-i'), 10)]); res.style.display = 'none'; q.value = ''; flash('Details loaded'); });
      });
    }
    q.addEventListener('input', render); q.addEventListener('focus', render);
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) res.style.display = 'none'; });
  }

  return { save: save, all: all, remove: remove, get: get, searchPatients: searchPatients, recordsFor: recordsFor, fmt: fmt, esc: esc, attachSaveButton: attachSaveButton, attachPatientLoader: attachPatientLoader, flash: flash };
})();
