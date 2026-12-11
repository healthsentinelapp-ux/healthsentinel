/* Health Sentinel — tiny Word (.docx) writer. No libraries: builds the Office Open XML parts and
   packs them in a standard (uncompressed) zip that Word, Google Docs and WPS open normally.
   HSDocx.build(blocks, opts) → Uint8Array
   block: {type:'p', runs:[{t, b, i, sup, u}], style:'Normal'|'Title'|'Heading1'|'Heading2'|'Heading3'|'Bib'|'Caption',
           align:'left'|'center'|'right'|'both', keepNext:true, spaceBefore:pt, spaceAfter:pt, size:pt}
          {type:'pagebreak'}
          {type:'bullet', runs:[…]}  {type:'number', n:'1.', runs:[…]}
          {type:'table', rows:[['a','b'],…], header:true}
   opts: {font:'Times New Roman', size:12, line:1.5, pageNumbers:true, bibHanging:true, margins:{top,right,bottom,left} in inches,
          title:'', author:''} */
var HSDocx = (function () {
  'use strict';
  function x(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  }
  function run(r) {
    var pr = '';
    if (r.b) pr += '<w:b/>';
    if (r.i) pr += '<w:i/>';
    if (r.u) pr += '<w:u w:val="single"/>';
    if (r.sup) pr += '<w:vertAlign w:val="superscript"/>';
    if (r.size) pr += '<w:sz w:val="' + Math.round(r.size * 2) + '"/><w:szCs w:val="' + Math.round(r.size * 2) + '"/>';
    var parts = String(r.t == null ? '' : r.t).split('\n'), out = '';
    parts.forEach(function (p, i) {
      if (i) out += '<w:br/>';
      var tabs = p.split('\t');
      tabs.forEach(function (q, j) { if (j) out += '<w:tab/>'; if (q) out += '<w:t xml:space="preserve">' + x(q) + '</w:t>'; });
    });
    return '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + out + '</w:r>';
  }
  function para(b) {
    var pp = '';
    if (b.style && b.style !== 'Normal') pp += '<w:pStyle w:val="' + b.style + '"/>';
    if (b.keepNext) pp += '<w:keepNext/>';
    if (b.pageBreakBefore) pp += '<w:pageBreakBefore/>';
    if (b.spaceBefore != null || b.spaceAfter != null)
      pp += '<w:spacing' + (b.spaceBefore != null ? ' w:before="' + Math.round(b.spaceBefore * 20) + '"' : '') + (b.spaceAfter != null ? ' w:after="' + Math.round(b.spaceAfter * 20) + '"' : '') + '/>';
    if (b.indentLeft != null || b.hanging != null)
      pp += '<w:ind w:left="' + Math.round((b.indentLeft || 0) * 1440) + '"' + (b.hanging ? ' w:hanging="' + Math.round(b.hanging * 1440) + '"' : '') + '/>';
    if (b.align) pp += '<w:jc w:val="' + b.align + '"/>';
    var runs = (b.runs || [{ t: b.text || '' }]).map(function (r) { return run(b.size && !r.size ? Object.assign({}, r, { size: b.size }) : r); }).join('');
    return '<w:p>' + (pp ? '<w:pPr>' + pp + '</w:pPr>' : '') + runs + '</w:p>';
  }
  function table(b, opts) {
    var rows = b.rows || [], cols = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0) || 1;
    var w = Math.floor(9000 / cols), small = Math.max(9, (opts.size || 12) - 2);
    var h = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>' +
      '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
      '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>' +
      '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders>' +
      '<w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid>';
    for (var c = 0; c < cols; c++) h += '<w:gridCol w:w="' + w + '"/>';
    h += '</w:tblGrid>';
    rows.forEach(function (r, ri) {
      var head = (b.header && ri === 0) || (b.boldRows && b.boldRows.indexOf(ri) >= 0);
      h += '<w:tr>' + (b.header && ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>');
      for (var c2 = 0; c2 < cols; c2++) {
        var cell = r[c2] == null ? '' : r[c2];
        h += '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/></w:tcPr>' +
          '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>' +
          run({ t: cell, b: head, size: small }) + '</w:p></w:tc>';
      }
      h += '</w:tr>';
    });
    return h + '</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';
  }
  /* pictures: opts._img collects {name, bytes, rid}; each block becomes an inline picture, centred */
  function b64bytes(dataUrl) {
    var b = atob(String(dataUrl).split(',')[1] || ''), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  function imagePara(b, opts) {
    opts._img = opts._img || [];
    var n = opts._img.length + 1, ext = /^data:image\/png/i.test(b.data) ? 'png' : 'jpeg', rid = 'rIdImg' + n;
    opts._img.push({ name: 'image' + n + '.' + ext, bytes: b64bytes(b.data), rid: rid, ext: ext });
    var m = opts.margins || {}, textW = 8.27 - (m.left == null ? 1 : m.left) - (m.right == null ? 1 : m.right);
    var wIn = Math.min(textW, textW * (b.widthPct || 100) / 100), ratio = (b.h && b.w) ? b.h / b.w : 0.6, hIn = wIn * ratio;
    if (hIn > 8) { wIn = wIn * 8 / hIn; hIn = 8; }
    var cx = Math.round(wIn * 914400), cy = Math.round(hIn * 914400);
    return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="60"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>' +
      '<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Picture ' + n + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + n + '" name="image' + n + '.' + ext + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
      '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  }
  function body(blocks, opts) {
    var out = '';
    blocks.forEach(function (b) {
      if (b.type === 'pagebreak') out += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      else if (b.type === 'image') out += imagePara(b, opts);
      else if (b.type === 'toc') out += '<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> ' + (b.captions ? 'TOC \\h \\z \\t &quot;' + b.captions + ',1&quot; ' : 'TOC \\o &quot;1-2&quot; \\h \\z \\u ') + '</w:instrText></w:r>' +
        '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Right-click here and choose Update field to build the table of contents.</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
      else if (b.type === 'table') out += table(b, opts);
      else if (b.type === 'bullet') out += para(Object.assign({}, b, { indentLeft: 0.35, hanging: 0.25, runs: [{ t: '•\t' }].concat(b.runs || []) }));
      else if (b.type === 'number') out += para(Object.assign({}, b, { indentLeft: 0.35, hanging: 0.35, runs: [{ t: (b.n || '') + '\t' }].concat(b.runs || []) }));
      else out += para(b);
    });
    return out;
  }
  function documentXml(blocks, opts) {
    var m = opts.margins || {}, tw = function (inch) { return Math.round((inch == null ? 1 : inch) * 1440); };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<w:body>' + body(blocks, opts) +
      '<w:sectPr>' + (opts.pageNumbers !== false ? '<w:footerReference w:type="default" r:id="rIdFooter1"/>' : '') +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="' + tw(m.top) + '" w:right="' + tw(m.right) + '" w:bottom="' + tw(m.bottom) + '" w:left="' + tw(m.left) + '" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';
  }
  function stylesXml(opts) {
    var f = x(opts.font || 'Times New Roman'), sz = Math.round((opts.size || 12) * 2), line = Math.round((opts.line || 1.5) * 240);
    function rpr(extra, size) { return '<w:rPr><w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:cs="' + f + '" w:eastAsia="' + f + '"/>' + (extra || '') + '<w:sz w:val="' + (size || sz) + '"/><w:szCs w:val="' + (size || sz) + '"/></w:rPr>'; }
    function heading(id, name, size, align, before, after, caps) {
      return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
        '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="' + before + '" w:after="' + after + '" w:line="' + line + '" w:lineRule="auto"/><w:jc w:val="' + align + '"/>' +
        '<w:outlineLvl w:val="' + (id === 'Heading1' ? 0 : id === 'Heading2' ? 1 : 2) + '"/></w:pPr>' + rpr('<w:b/>' + (caps ? '<w:caps/>' : ''), size) + '</w:style>';
    }
    var hang = opts.bibHanging ? '<w:ind w:left="720" w:hanging="720"/>' : '<w:ind w:left="567" w:hanging="567"/>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault>' + rpr() + '</w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="' + line + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="' + (opts.justify === false ? 'left' : 'both') + '"/></w:pPr>' + rpr() + '</w:style>' +
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/></w:pPr>' + rpr('<w:b/>', sz + 8) + '</w:style>' +
      heading('Heading1', 'heading 1', sz + 4, opts.h1Center ? 'center' : 'left', 240, 240, opts.h1Caps) +
      heading('Heading2', 'heading 2', sz + 2, 'left', 200, 120) +
      heading('Heading3', 'heading 3', sz, 'left', 160, 80) +
      '<w:style w:type="paragraph" w:styleId="Bib"><w:name w:val="Bibliography"/><w:basedOn w:val="Normal"/><w:pPr>' + hang + '<w:jc w:val="left"/><w:spacing w:after="120"/></w:pPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="TableCaption"><w:name w:val="Table Caption"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:jc w:val="left"/></w:pPr>' + rpr('<w:b/>') + '</w:style>' +
      '<w:style w:type="paragraph" w:styleId="FigureCaption"><w:name w:val="Figure Caption"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="60" w:after="200"/><w:jc w:val="center"/></w:pPr>' + rpr('<w:b/>') + '</w:style>' +
      '<w:style w:type="paragraph" w:styleId="TableNote"><w:name w:val="Table Note"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="160" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>' + rpr('', sz - 4) + '</w:style>' +
      '<w:style w:type="paragraph" w:styleId="Center"><w:name w:val="Centered"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr>' + rpr('', sz - 4) + '</w:style>' +
      '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '</w:styles>';
  }
  var FOOTER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>';
  function parts(blocks, opts) {
    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    opts._img = [];
    var docXml = documentXml(blocks, opts), imgs = opts._img;
    var list = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
      ['docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + x(opts.title || '') + '</dc:title><dc:creator>' + x(opts.author || '') + '</dc:creator><cp:lastModifiedBy>Health Sentinel</cp:lastModifiedBy>' +
        '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>'],
      ['word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
        '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
        imgs.map(function (im) { return '<Relationship Id="' + im.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + im.name + '"/>'; }).join('') + '</Relationships>'],
      ['word/settings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        (blocks.some(function (b) { return b.type === 'toc'; }) ? '<w:updateFields w:val="true"/>' : '') + '<w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'],
      ['word/document.xml', docXml],
      ['word/styles.xml', stylesXml(opts)],
      ['word/footer1.xml', FOOTER]
    ];
    imgs.forEach(function (im) { list.push(['word/media/' + im.name, im.bytes]); });
    return list;
  }
  /* ------------------------------------------------------------------ zip (stored) */
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function zip(files) {
    var chunks = [], central = [], offset = 0, d = new Date();
    var dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
    var dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    files.forEach(function (f) {
      var name = utf8(f[0]), data = typeof f[1] === 'string' ? utf8(f[1]) : f[1], crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true);
      h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      chunks.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true);
      c.setUint32(38, 0, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true); e.setUint16(20, 0, true);
    var all = chunks.concat(central, [new Uint8Array(e.buffer)]), len = all.reduce(function (a, b) { return a + b.length; }, 0);
    var out = new Uint8Array(len), p = 0; all.forEach(function (b) { out.set(b, p); p += b.length; });
    return out;
  }
  function build(blocks, opts) { opts = opts || {}; return zip(parts(blocks, opts)); }
  function toBase64(bytes) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  var MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  /** Saves the bytes: Share sheet in the Android app, download (or Share sheet on iPhone) in a browser. */
  function saveBytes(name, bytes, mime) {
    mime = mime || MIME;
    if (window.HealthSentinelBridge && HealthSentinelBridge.saveFileBase64) {
      try { HealthSentinelBridge.saveFileBase64(name, mime, toBase64(bytes)); return; } catch (e) {}
    }
    var url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  return { build: build, saveBytes: saveBytes, toBase64: toBase64, MIME: MIME, crc32: crc32 };
})();
