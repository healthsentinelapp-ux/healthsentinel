/* Health Sentinel - chart customiser.
 * Shared by Study Data & Analysis (datalab.html) and the Research Lab chart
 * builder (outbreak_reslab.html).
 *
 * How it works
 *  - Each page keeps drawing its own SVG charts. The renderers ask this module
 *    for colours (palette + per-series overrides), the y-axis maximum and the
 *    text of data labels.
 *  - Elements carry small class tags (hc-title, hc-axis, hc-tick, hc-cat,
 *    hc-leg, hc-legsw, hc-dl, hc-grid, hc-bar, hc-hbar, hc-bg, hc-note).
 *    apply(svg) then sets fonts, sizes, visibility, bar width and corners.
 *  - toCanvas(svg) makes the picture used by Copy / Download, honouring the
 *    export shape, resolution and background.
 *  - open() shows the "Customise chart" panel: a slide-up sheet on phones,
 *    a centred panel on wider screens. Settings are saved per page.
 */
(function (root) {
  'use strict';

  var PALETTES = {
    clinical:    { name: 'Classic (default)', colors: ['#00695C', '#c8a84b', '#4e8ecb', '#b9770e', '#1e7d52', '#8e5ba6', '#c0392b', '#5f7b74', '#2fa39b', '#a67c52'] },
    grey:        { name: 'Greyscale (for print)', colors: ['#222222', '#777777', '#bbbbbb', '#4d4d4d', '#999999', '#dddddd', '#333333', '#888888', '#cccccc', '#666666'] },
    bright:      { name: 'Bright', colors: ['#e6194B', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#469990', '#9A6324'] },
    colourblind: { name: 'Colour-blind safe', colors: ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#000000', '#7F7F7F', '#B4DE2C'] },
    pastel:      { name: 'Soft pastel', colors: ['#7fb3a8', '#f2c57c', '#9bb7e0', '#e8a29a', '#b5d99c', '#c7a8d8', '#f5d491', '#a9c2c9', '#e6b8a2', '#bcc4a0'] },
    ocean:       { name: 'Blues (one colour family)', colors: ['#08306b', '#2171b5', '#4292c6', '#6baed6', '#9ecae1', '#c6dbef', '#08519c', '#3182bd', '#85b8de', '#deebf7'] }
  };
  var FONTS = {
    sans:      { name: 'Sans serif (Roboto / Arial)', css: 'Roboto,-apple-system,Segoe UI,Arial,sans-serif' },
    arial:     { name: 'Arial / Helvetica', css: 'Arial,Helvetica,sans-serif' },
    serif:     { name: 'Times New Roman (most theses)', css: 'Times New Roman,Times,Noto Serif,serif' },
    georgia:   { name: 'Georgia', css: 'Georgia,Noto Serif,serif' },
    condensed: { name: 'Condensed (fits long labels)', css: 'Arial Narrow,Roboto Condensed,sans-serif-condensed,sans-serif' },
    verdana:   { name: 'Verdana (wide, easy to read)', css: 'Verdana,Tahoma,DejaVu Sans,sans-serif' },
    mono:      { name: 'Monospace', css: 'Consolas,Menlo,Roboto Mono,monospace' }
  };
  var DEFAULTS = {
    palette: 'clinical', colors: {},
    font: 'sans', titleSize: 15, axisSize: 12, labelSize: 11, valueSize: 11.5,
    titleBold: true, titleAlign: 'center', titleColor: '#12312b', axisColor: '',
    dataLabels: true, labelMode: 'value', decimals: 'auto', labelPos: 'outside',
    legend: true, grid: true, yMax: '', tickDecimals: 'auto',
    barWidth: 'normal', barEnds: 'rounded',
    exportShape: 'asis', exportScale: 2, bg: 'white'
  };
  var PRESETS = {
    standard:     { name: 'Standard', s: {} },
    journal:      { name: 'Journal (black & white)', s: { palette: 'grey', font: 'serif', grid: false, barEnds: 'square',
                     titleSize: 14, axisSize: 12, labelSize: 11, valueSize: 11, titleColor: '#000000', axisColor: '#000000', bg: 'white', colors: {} } },
    presentation: { name: 'Presentation (large text)', s: { palette: 'bright', font: 'sans', titleSize: 22, axisSize: 16,
                     labelSize: 14, valueSize: 15, barWidth: 'wide', exportShape: 'wide', exportScale: 3, colors: {} } },
    colourblind:  { name: 'Colour-blind safe', s: { palette: 'colourblind', colors: {} } }
  };
  var BAR_FACTOR = { thin: 0.6, normal: 1, wide: 1.3 };
  var SHAPES = { asis: 'As drawn', square: 'Square (1:1)', wide: 'Wide slide (16:9)', tall: 'Tall / portrait (4:5)' };
  var NS = 'http://www.w3.org/2000/svg';

  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function safeStore() {
    try { var ls = window.localStorage; ls.getItem('hs_probe'); return ls; }
    catch (e) { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; }
  }
  function each(rootEl, sel, fn) { Array.prototype.forEach.call(rootEl.querySelectorAll(sel), fn); }
  function viewBox(svg) {
    var vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (vb.length < 4 || !vb[2]) vb = [0, 0, parseFloat(svg.getAttribute('width')) || 700, parseFloat(svg.getAttribute('height')) || 300];
    return vb;
  }

  function create(opt) {
    opt = opt || {};
    var store = opt.storage || safeStore(), key = opt.key || 'hs_chart_style';
    var s = copy(DEFAULTS), panel = null, ctx = {}, timer = null;
    try {
      var saved = JSON.parse(store.getItem(key) || 'null');
      if (saved) for (var k in saved) if (k in DEFAULTS) s[k] = saved[k];
    } catch (e) {}

    function save() { try { store.setItem(key, JSON.stringify(s)); } catch (e) {} }
    function palette() {
      var base = (PALETTES[s.palette] || PALETTES.clinical).colors;
      return base.map(function (c, i) { return (s.colors && s.colors[i]) || c; });
    }
    function color(i) { var p = palette(); return p[((i % p.length) + p.length) % p.length]; }
    function fontCss() { return (FONTS[s.font] || FONTS.sans).css; }
    function yMax() { var v = parseFloat(s.yMax); return isFinite(v) && v > 0 ? v : 0; }

    /** A number in the chosen decimals; 'auto' keeps whole numbers whole. */
    function num(v, isPct) {
      if (v == null || !isFinite(v)) return '';
      var d = s.decimals;
      if (d === 'auto' || d === '' || d == null) {
        if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
        return v.toFixed(isPct ? 1 : (Math.abs(v) < 1 ? 2 : 1));
      }
      return Number(v).toFixed(Number(d));
    }
    /** Text of a data label: the value, its share of the total, or both. */
    function label(v, pct) {
      var hasPct = pct != null && isFinite(pct);
      if (s.labelMode === 'pct' && hasPct) return num(pct, true) + '%';
      if (s.labelMode === 'both' && hasPct) return num(v) + ' (' + num(pct, true) + '%)';
      return num(v);
    }
    /** Where a bar's label goes. top = top edge of the bar, h = its height,
     *  w = bar width and text = the label, so a label too wide for a thin bar
     *  moves above it instead of spilling over. */
    function labelAt(top, h, w, text) {
      var size = Number(s.valueSize) || 11.5,
          fits = !w || !text || w >= String(text).length * size * 0.6 + 4;
      if (s.labelPos === 'inside' && h >= size + 8 && fits)
        return { y: top + size + 3, fill: '#ffffff', inside: true };
      return { y: top - 5, fill: '#12312b', inside: false };
    }

    /** Style one SVG chart according to the settings. Safe to call twice. */
    function apply(svg) {
      if (!svg || !svg.querySelectorAll) return;
      var vb = viewBox(svg), W = vb[2];
      svg.setAttribute('font-family', fontCss());
      each(svg, '.hc-title', function (t) {
        t.setAttribute('font-size', s.titleSize);
        t.setAttribute('font-weight', s.titleBold ? '700' : '400');
        t.setAttribute('fill', s.titleColor || '#12312b');
        if (s.titleAlign === 'left') { t.setAttribute('x', vb[0] + 12); t.setAttribute('text-anchor', 'start'); }
        else { t.setAttribute('x', vb[0] + W / 2); t.setAttribute('text-anchor', 'middle'); }
      });
      each(svg, '.hc-axis', function (t) { t.setAttribute('font-size', s.axisSize); });
      each(svg, '.hc-tick, .hc-cat, .hc-leg, .hc-note', function (t) { t.setAttribute('font-size', s.labelSize); });
      each(svg, '.hc-tick', function (t) {
        var raw = t.getAttribute('data-raw');
        if (raw == null) { raw = t.textContent; t.setAttribute('data-raw', raw); }
        var m = /^\s*(-?\d+(?:\.\d+)?)(%?)\s*$/.exec(raw);
        if (!m) return;
        t.textContent = (s.tickDecimals === 'auto' ? raw : Number(m[1]).toFixed(Number(s.tickDecimals)) + m[2]);
      });
      each(svg, '.hc-dl', function (t) {
        t.setAttribute('font-size', s.valueSize);
        t.style.display = s.dataLabels ? '' : 'none';
      });
      each(svg, '.hc-axline', function (l) {
        if (l.getAttribute('data-c0') == null) l.setAttribute('data-c0', l.getAttribute('stroke') || '#12312b');
        l.setAttribute('stroke', s.axisColor || l.getAttribute('data-c0'));
      });
      each(svg, '.hc-grid', function (l) { l.style.display = s.grid ? '' : 'none'; });
      each(svg, '.hc-leg, .hc-legsw', function (l) { l.style.display = s.legend ? '' : 'none'; });
      each(svg, 'rect.hc-bar, rect.hc-hbar', function (r) {
        var horiz = r.classList.contains('hc-hbar'),
            pa = horiz ? 'y' : 'x', da = horiz ? 'height' : 'width';
        if (r.getAttribute('data-p0') == null) {
          r.setAttribute('data-p0', r.getAttribute(pa) || 0);
          r.setAttribute('data-d0', r.getAttribute(da) || 0);
          r.setAttribute('data-rx0', r.getAttribute('rx') || 3);
        }
        var p0 = Number(r.getAttribute('data-p0')), d0 = Number(r.getAttribute('data-d0')),
            f = BAR_FACTOR[s.barWidth] || 1;
        if (r.classList.contains('hc-gbar') && f > 1) f = 1;   /* grouped bars would overlap */
        var d = d0 * f;
        r.setAttribute(pa, (p0 + (d0 - d) / 2).toFixed(1));
        r.setAttribute(da, d.toFixed(1));
        r.setAttribute('rx', s.barEnds === 'square' ? 0 : r.getAttribute('data-rx0'));
      });
      var bg = svg.querySelector('.hc-bg');
      if (!bg) {
        bg = document.createElementNS(NS, 'rect');
        bg.setAttribute('class', 'hc-bg');
        bg.setAttribute('x', vb[0]); bg.setAttribute('y', vb[1]);
        bg.setAttribute('width', vb[2]); bg.setAttribute('height', vb[3]);
        svg.insertBefore(bg, svg.firstChild);
      }
      bg.setAttribute('fill', s.bg === 'transparent' ? 'none' : '#ffffff');
    }
    function applyAll(rootEl) {
      if (!rootEl) return;
      if (rootEl.tagName && rootEl.tagName.toLowerCase() === 'svg') return apply(rootEl);
      each(rootEl, 'svg.chart, svg.hc-chart', apply);
    }

    /** Picture of a chart for Copy / Download. done(canvas); fail() if the device cannot. */
    function toCanvas(svg, done, fail) {
      var clone = svg.cloneNode(true);
      clone.setAttribute('xmlns', NS);
      apply(clone);
      var vb = viewBox(clone), w = vb[2], h = vb[3], cw = w, ch = h;
      if (s.exportShape === 'square') { cw = ch = Math.max(w, h); }
      else if (s.exportShape === 'wide') { ch = Math.max(h, w * 9 / 16); cw = Math.max(w, ch * 16 / 9); }
      else if (s.exportShape === 'tall') { cw = Math.max(w, h * 4 / 5); ch = Math.max(h, cw * 5 / 4); }
      clone.setAttribute('width', w); clone.setAttribute('height', h);
      clone.removeAttribute('style');
      var scale = Number(s.exportScale) || 2,
          src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone)),
          img = new Image();
      img.onload = function () {
        var cv = document.createElement('canvas');
        cv.width = Math.round(cw * scale); cv.height = Math.round(ch * scale);
        var c = cv.getContext('2d');
        if (s.bg !== 'transparent') { c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height); }
        c.setTransform(scale, 0, 0, scale, 0, 0);
        c.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
        done(cv);
      };
      img.onerror = function () { if (fail) fail(); };
      img.src = src;
    }

    function set(k, v) {
      if (!(k in DEFAULTS)) return;
      var t = typeof DEFAULTS[k];
      if (t === 'number') v = Number(v);
      else if (t === 'boolean') v = !!v;
      s[k] = v; save(); changed();
    }
    function setColor(i, c) { s.colors = s.colors || {}; s.colors[i] = c; save(); changed(); }
    function preset(name) {
      var p = PRESETS[name]; if (!p) return;
      var keep = { exportScale: s.exportScale };
      s = copy(DEFAULTS); for (var k in p.s) s[k] = copy(p.s[k]);
      if (name !== 'presentation') s.exportScale = keep.exportScale;
      save(); changed(true);
    }
    function reset() { s = copy(DEFAULTS); try { store.removeItem(key); } catch (e) {} changed(true); }
    function changed(rebuild) {
      inst.s = s;
      try { if (opt.onChange) opt.onChange(s); } catch (e) { if (window.console) console.error(e); }
      if (panel) { if (rebuild) fill(); setTimeout(refreshPreview, 30); }
    }

    /* ------------------------------------------------------------- panel ---- */
    function css() {
      if (document.getElementById('hcs-style')) return;
      var st = document.createElement('style');
      st.id = 'hcs-style';
      st.textContent =
        /* No transforms, transitions or "inset": inside the app the page sits in a
           layer that may not repaint a moving element, which left only the dim
           backdrop visible. The panel simply appears. */
        '.hcs-back{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(10,30,26,.45);z-index:2147483000;display:none}' +
        '.hcs-back.on{display:block}' +
        '.hcs{position:fixed;left:0;right:0;bottom:0;z-index:2147483001;background:#fff;color:#12312b;' +
          'border-radius:18px 18px 0 0;box-shadow:0 -10px 34px rgba(0,0,0,.25);top:56px;display:none;flex-direction:column;' +
          'font:14px/1.4 Roboto,-apple-system,Segoe UI,Arial,sans-serif;max-width:680px;margin:0 auto}' +
        '.hcs.on{display:flex}' +
        '.hcs-grip{width:44px;height:5px;border-radius:3px;background:#c9d8d4;margin:8px auto 2px}' +
        '.hcs-head{display:flex;align-items:center;gap:8px;padding:4px 14px 8px;border-bottom:1px solid #e3efec}' +
        '.hcs-head b{flex:1;font-size:16px}' +
        '.hcs-x{border:0;background:#e9f3f1;color:#00695c;border-radius:10px;padding:8px 14px;font-weight:700;font-size:14px}' +
        '.hcs-prev{padding:8px 12px;background:#f6faf9;border-bottom:1px solid #e3efec;text-align:center;flex:0 0 auto}' +
        '.hcs-prev svg{max-width:100%;max-height:200px;height:auto;width:auto;background:#fff;border-radius:6px}' +
        '.hcs-prev .hcs-none{color:#5f7b74;font-size:13px;padding:14px}' +
        '.hcs-body{overflow-y:auto;padding:4px 14px 18px;flex:1 1 auto;min-height:0}' +
        '.hcs h4{margin:14px 0 6px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#00695c}' +
        '.hcs-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px}' +
        '.hcs-f{display:flex;flex-direction:column;gap:3px;min-width:0}' +
        '.hcs-f.wide{grid-column:1/-1}' +
        '.hcs label,.hcs span,.hcs b{text-transform:none;letter-spacing:normal}.hcs-f>span{font-size:12px;color:#5f7b74;font-weight:500}' +
        '.hcs select,.hcs input[type=number],.hcs input[type=text]{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid #cfe0dc;border-radius:9px;font-size:14px;background:#fff;color:#12312b;min-height:40px}' +
        '.hcs input[type=range]{width:100%;accent-color:#00695c}' +
        '.hcs-tg{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 10px;border:1px solid #cfe0dc;border-radius:9px;min-height:40px;box-sizing:border-box}' +
        '.hcs-tg input{width:20px;height:20px;accent-color:#00695c}' +
        '.hcs-chips{display:flex;flex-wrap:wrap;gap:6px}' +
        '.hcs-chip{border:1px solid #cfe0dc;background:#fff;color:#12312b;border-radius:16px;padding:7px 12px;font-size:13px}' +
        '.hcs-chip:active{background:#e9f3f1}' +
        '.hcs-sws{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px}' +
        '.hcs-sw{display:flex;align-items:center;gap:8px;border:1px solid #cfe0dc;border-radius:9px;padding:5px 8px;font-size:12.5px;min-width:0}' +
        '.hcs-sw input{width:34px;height:30px;border:0;padding:0;background:none;flex:0 0 auto}' +
        '.hcs-sw span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.hcs-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}' +
        '.hcs-btn{border:1px solid #cfe0dc;background:#fff;color:#00695c;border-radius:10px;padding:9px 14px;font-weight:600;font-size:13.5px}' +
        '.hcs-btn.pri{background:#00695c;color:#fff;border-color:#00695c}' +
        '.hcs-note{font-size:12px;color:#5f7b74;margin-top:8px}' +
        '@media (min-width:760px){.hcs{bottom:20px;top:40px;border-radius:18px}.hcs-prev svg{max-height:260px}}' +
        /* fallback: the panel as an ordinary full page when a pop-up cannot be shown */
        '.hcs.hcs-page{position:static;top:auto;bottom:auto;border-radius:0;box-shadow:none;max-width:none;min-height:100%}' +
        '.hcs.hcs-page .hcs-body{overflow:visible}.hcs.hcs-page.hcs-fit .hcs-body{overflow-y:auto}' +
        '.hcs.hcs-page .hcs-grip{display:none}.hcs-hidden{display:none!important}' +
        '@media (max-width:360px){.hcs-grid{grid-template-columns:1fr}}' +
        'html.hs-dark .hcs{background:#16201e;color:#e3efec}html.hs-dark .hcs-prev{background:#0f1716;border-color:#2a3a37}' +
        'html.hs-dark .hcs-head{border-color:#2a3a37}html.hs-dark .hcs select,html.hs-dark .hcs input[type=number],html.hs-dark .hcs input[type=text]' +
        '{background:#0f1716;color:#e3efec;border-color:#2a3a37}html.hs-dark .hcs-tg,html.hs-dark .hcs-sw,html.hs-dark .hcs-chip,html.hs-dark .hcs-btn' +
        '{border-color:#2a3a37;background:#0f1716;color:#e3efec}html.hs-dark .hcs-btn.pri{background:#00897b}html.hs-dark .hcs-x{background:#24423d;color:#e3efec}';
      document.head.appendChild(st);
    }
    function sel(k, label, options, wide) {
      return '<label class="hcs-f' + (wide ? ' wide' : '') + '"><span>' + label + '</span><select data-k="' + k + '">' +
        Object.keys(options).map(function (v) {
          return '<option value="' + esc(v) + '"' + (String(s[k]) === String(v) ? ' selected' : '') + '>' + esc(options[v]) + '</option>';
        }).join('') + '</select></label>';
    }
    function range(k, label, lo, hi, step) {
      return '<label class="hcs-f"><span>' + label + ' <b data-out="' + k + '">' + s[k] + '</b></span>' +
        '<input type="range" data-k="' + k + '" min="' + lo + '" max="' + hi + '" step="' + (step || 1) + '" value="' + s[k] + '"></label>';
    }
    function tog(k, label) {
      return '<label class="hcs-tg"><span>' + label + '</span><input type="checkbox" data-k="' + k + '"' + (s[k] ? ' checked' : '') + '></label>';
    }
    function fill() {
      if (!panel) return;
      var names = [];
      try { names = (ctx.seriesNames && ctx.seriesNames()) || []; } catch (e) {}
      var n = Math.min(10, Math.max(names.length, 6)), pal = palette(), sw = '', i,
          pals = {}, fonts = {}, presets = '';
      for (i = 0; i < n; i++)
        sw += '<label class="hcs-sw"><input type="color" data-ci="' + i + '" value="' + pal[i].toLowerCase() + '">' +
              '<span>' + esc(names[i] || ('Colour ' + (i + 1))) + '</span></label>';
      Object.keys(PALETTES).forEach(function (p) { pals[p] = PALETTES[p].name; });
      Object.keys(FONTS).forEach(function (p) { fonts[p] = FONTS[p].name; });
      Object.keys(PRESETS).forEach(function (p) {
        presets += '<button type="button" class="hcs-chip" data-preset="' + p + '">' + esc(PRESETS[p].name) + '</button>';
      });
      panel.querySelector('.hcs-body').innerHTML =
        '<h4>Quick styles</h4><div class="hcs-chips">' + presets + '</div>' +
        (ctx.extraHtml ? '<h4>Titles</h4>' + ctx.extraHtml : '') +
        '<h4>Colours</h4><div class="hcs-grid">' + sel('palette', 'Colour set', pals, true) + '</div>' +
        '<div class="hcs-note">Tap a colour to change one bar, slice or group.</div>' +
        '<div class="hcs-sws" style="margin-top:6px">' + sw + '</div>' +
        '<div class="hcs-btns" style="margin-top:8px"><button type="button" class="hcs-btn" data-act="colors">Undo colour changes</button></div>' +
        '<h4>Text</h4><div class="hcs-grid">' + sel('font', 'Font', fonts, true) +
          range('titleSize', 'Title size', 10, 30) + range('axisSize', 'Axis title size', 8, 24) +
          range('labelSize', 'Label and tick size', 8, 22) + range('valueSize', 'Data label size', 8, 24, 0.5) +
          sel('titleAlign', 'Title position', { center: 'Centre', left: 'Left' }) +
          '<label class="hcs-f"><span>Title colour</span><input type="color" data-k="titleColor" value="' + esc(s.titleColor) + '" style="width:100%;height:40px;border:0;background:none"></label>' +
          tog('titleBold', 'Bold title') + '</div>' +
        '<h4>Data labels</h4><div class="hcs-grid">' + tog('dataLabels', 'Show data labels') +
          sel('labelMode', 'Show', { value: 'Value', pct: 'Percentage of total', both: 'Value and %' }) +
          sel('decimals', 'Decimal places', { auto: 'Automatic', 0: '0', 1: '1', 2: '2', 3: '3' }) +
          sel('labelPos', 'Position', { outside: 'Above / outside the bar', inside: 'Inside the bar' }) + '</div>' +
        '<h4>Legend and axes</h4><div class="hcs-grid">' + tog('legend', 'Show legend') + tog('grid', 'Gridlines') +
          '<label class="hcs-f"><span>Y-axis maximum (blank = automatic)</span><input type="number" step="any" min="0" data-k="yMax" value="' + esc(s.yMax) + '" placeholder="Auto"></label>' +
          sel('tickDecimals', 'Axis number decimals', { auto: 'Automatic', 0: '0', 1: '1', 2: '2' }) +
          '<label class="hcs-f"><span>Axis line colour</span><input type="color" data-k="axisColor" value="' + esc(s.axisColor || '#12312b') + '" style="width:100%;height:40px;border:0;background:none"></label>' + '</div>' +
        '<h4>Bars</h4><div class="hcs-grid">' + sel('barWidth', 'Bar width', { thin: 'Thin', normal: 'Normal', wide: 'Wide' }) +
          sel('barEnds', 'Bar ends', { rounded: 'Rounded', square: 'Square' }) + '</div>' +
        '<h4>Picture for Copy and Download</h4><div class="hcs-grid">' + sel('exportShape', 'Shape', SHAPES) +
          sel('exportScale', 'Sharpness', { 2: 'Standard (2×)', 3: 'High (3×)', 4: 'Print (4×)' }) +
          sel('bg', 'Background', { white: 'White', transparent: 'Transparent (PNG)' }, true) + '</div>' +
        '<div class="hcs-note">Copy, Download image and Excel all use these settings. They are remembered on this phone.</div>' +
        '<div class="hcs-btns"><button type="button" class="hcs-btn" data-act="reset">Back to the defaults</button>' +
          '<button type="button" class="hcs-btn pri" data-act="close">Done</button></div>';
      if (ctx.extraBind) try { ctx.extraBind(panel.querySelector('.hcs-body')); } catch (e) {}
    }
    function refreshPreview() {
      if (!panel) return;
      var box = panel.querySelector('.hcs-prev'), src = null;
      try { src = ctx.preview && ctx.preview(); } catch (e) {}
      if (!src) { box.innerHTML = '<div class="hcs-none">Changes apply to every chart on this page.</div>'; return; }
      var c = src.cloneNode(true);
      c.removeAttribute('width'); c.removeAttribute('height'); c.removeAttribute('data-copy');
      box.innerHTML = ''; box.appendChild(c); apply(c);
    }
    function onInput(e) {
      var t = e.target, k = t.getAttribute('data-k'), live = /^(range|number|color)$/.test(t.type);
      if (e.type === 'input' && !live) return;          /* selects, ticks and text: on change only */
      if (t.hasAttribute('data-ci')) {
        clearTimeout(timer);
        var ci = Number(t.getAttribute('data-ci')), cv = t.value;
        timer = setTimeout(function () { setColor(ci, cv); }, e.type === 'change' ? 0 : 150);
        return;
      }
      if (!k) return;
      if (t.type === 'checkbox') return set(k, t.checked);
      if (t.type === 'range') {
        var out = panel.querySelector('[data-out="' + k + '"]'); if (out) out.textContent = t.value;
        clearTimeout(timer); timer = setTimeout(function () { set(k, t.value); }, e.type === 'change' ? 0 : 160);
        return;
      }
      if (t.type === 'number' && e.type === 'input') {
        clearTimeout(timer); timer = setTimeout(function () { set(k, t.value); }, 450); return;
      }
      if (t.type === 'color' && e.type === 'input') {
        clearTimeout(timer); timer = setTimeout(function () { set(k, t.value); }, 150); return;
      }
      set(k, t.value);
    }
    function onClick(e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-preset')) return preset(b.getAttribute('data-preset'));
      var a = b.getAttribute('data-act');
      if (a === 'close') close();
      else if (a === 'reset') reset();
      else if (a === 'colors') { s.colors = {}; save(); changed(true); }
    }
    var hiddenEls = [], savedY = 0;
    function pageMode() {
      var bk = document.querySelector('.hcs-back'); if (bk) bk.parentNode.removeChild(bk);
      savedY = window.pageYOffset || 0; hiddenEls = [];
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (el !== panel && !el.classList.contains('hcs-hidden') && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE') {
          el.classList.add('hcs-hidden'); hiddenEls.push(el);
        }
      });
      panel.classList.add('hcs-page');
      fitPage();
      window.addEventListener('resize', fitPage);
      window.scrollTo(0, 0);
    }
    /* Preview stays in view: the panel takes the screen height and only the
       settings scroll. Skipped if the WebView reports no usable height. */
    function fitPage() {
      if (!panel || !panel.classList.contains('hcs-page')) return;
      var h = window.innerHeight || document.documentElement.clientHeight || 0;
      if (h > 320) { panel.style.height = h + 'px'; panel.classList.add('hcs-fit'); }
      else { panel.style.height = ''; panel.classList.remove('hcs-fit'); }
    }
    function close() {
      if (!panel) return;
      var p = panel, bk = document.querySelector('.hcs-back');
      window.removeEventListener('resize', fitPage);
      if (hiddenEls.length) {
        hiddenEls.forEach(function (el) { el.classList.remove('hcs-hidden'); });
        hiddenEls = [];
        setTimeout(function () { window.scrollTo(0, savedY); }, 0);
      }
      panel = null;
      document.removeEventListener('keydown', onKey);
      if (p.parentNode) p.parentNode.removeChild(p);
      if (bk && bk.parentNode) bk.parentNode.removeChild(bk);
      if (ctx.onClose) try { ctx.onClose(); } catch (e) {}
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    /** Show the panel. o: { title, preview(): svg|null, seriesNames(): [], extraHtml, extraBind(el), onClose } */
    function open(o) {
      css(); if (panel) close();
      Array.prototype.forEach.call(document.querySelectorAll('.hcs, .hcs-back'), function (e) { e.parentNode.removeChild(e); });
      ctx = o || {};
      var bk = document.createElement('div'); bk.className = 'hcs-back';
      bk.onclick = close;
      panel = document.createElement('div');
      panel.className = 'hcs'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Customise chart');
      panel.innerHTML = '<div class="hcs-grip"></div><div class="hcs-head"><b>' + esc(ctx.title || 'Customise chart') + '</b>' +
        '<button type="button" class="hcs-x" data-act="close">Done</button></div>' +
        '<div class="hcs-prev"></div><div class="hcs-body"></div>';
      document.body.appendChild(bk); document.body.appendChild(panel);
      panel.addEventListener('input', onInput);
      panel.addEventListener('change', onInput);
      panel.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      /* drag the grip down to close */
      var y0 = null, grip = panel.querySelector('.hcs-grip'), head = panel.querySelector('.hcs-head');
      [grip, head].forEach(function (el) {
        el.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; }, { passive: true });
        el.addEventListener('touchend', function (e) {
          if (y0 != null && e.changedTouches[0].clientY - y0 > 70) close(); y0 = null;
        });
      });
      bk.classList.add('on'); panel.classList.add('on');
      try { fill(); } catch (e) { if (window.console) console.error(e); }
      try { refreshPreview(); } catch (e) { if (window.console) console.error(e); }
      /* Inside the app (and whenever a pop-up would not show) the panel opens as
         its own full screen in the page flow: no fixed layers, which the Android
         WebView failed to draw, leaving only the dimmed backdrop. */
      if (window.HealthSentinelBridge || window.HS_CHART_PAGE ||
          panel.offsetHeight < 120 || panel.getBoundingClientRect().bottom < 120) pageMode();
    }

    var inst = { s: s, PALETTES: PALETTES, FONTS: FONTS, palette: palette, color: color, fontCss: fontCss,
      yMax: yMax, num: num, label: label, labelAt: labelAt, apply: apply, applyAll: applyAll,
      toCanvas: toCanvas, set: set, preset: preset, reset: reset, open: open, close: close,
      refreshPreview: refreshPreview, isOpen: function () { return !!panel; },
      get: function (k) { return s[k]; } };
    return inst;
  }

  root.HSChart = { create: create, PALETTES: PALETTES, FONTS: FONTS, DEFAULTS: DEFAULTS };
})(window);
