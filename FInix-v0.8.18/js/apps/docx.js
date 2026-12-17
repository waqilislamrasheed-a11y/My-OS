/* ==========================================================
   FInix — Word (.docx) helper, with no libraries
   F.docx.exportBlob(html, title)  → Blob you can download as .docx
   F.docx.htmlFromArrayBuffer(buf) → HTML string from a .docx file
   Export keeps bold, italic, underline, strike, colours, sizes,
   alignment and headings. Lists become "•" and "1." text lines.
   ========================================================== */
(function () {
  const F = window.FInix;
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  /* ---------- CRC-32 and a stored (uncompressed) ZIP writer ---------- */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const u16 = (v) => [v & 255, (v >>> 8) & 255];
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

  function concat(chunks) {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    chunks.forEach((c) => { out.set(c, p); p += c.length; });
    return out;
  }

  function makeZip(files) {
    const parts = [], central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name);
      const crc = crc32(f.data), size = f.data.length;
      const local = new Uint8Array([
        ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
        ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0),
      ]);
      const cen = new Uint8Array([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
        ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(0), ...u32(offset),
      ]);
      parts.push(local, name, f.data);
      central.push(cen, name);
      offset += local.length + name.length + size;
    });
    const cenSize = central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array([
      ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
      ...u32(cenSize), ...u32(offset), ...u16(0),
    ]);
    return concat([...parts, ...central, end]);
  }

  /* ---------- HTML → paragraphs ---------- */
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|CENTER|TABLE|TR)$/;
  const HEAD_PT = { 1: 26, 2: 20, 3: 16, 4: 14, 5: 12, 6: 11 };

  function rgbToHex(c) {
    if (!c) return null;
    if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase();
    const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m) return null;
    return [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function paragraphsFrom(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const paras = [];
    let cur = null;
    const newPara = (info) => { cur = { align: info.align || '', indent: !!info.indent, head: info.head || 0, runs: [] }; paras.push(cur); return cur; };

    function walk(node, st) {
      if (node.nodeType === 3) {
        let text = node.nodeValue;
        if (!st.pre) text = text.replace(/\s+/g, ' ');
        if (!text) return;
        if (!cur) { if (!text.trim()) return; newPara({}); }
        cur.runs.push({ text, ...st });
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(tag)) return;
      if (tag === 'BR') {
        if (cur && cur.runs.length) cur.runs.push({ br: true });
        else if (!cur) newPara({});
        return;
      }
      const s = { ...st };
      const css = node.style || {};
      if (tag === 'B' || tag === 'STRONG' || parseInt(css.fontWeight, 10) >= 600 || css.fontWeight === 'bold') s.b = true;
      if (tag === 'I' || tag === 'EM' || css.fontStyle === 'italic') s.i = true;
      if (tag === 'U' || (css.textDecoration || '').includes('underline')) s.u = true;
      if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || (css.textDecoration || '').includes('line-through')) s.s = true;
      const col = rgbToHex(css.color || (tag === 'FONT' ? node.getAttribute('color') : ''));
      if (col) s.color = col;
      const px = parseFloat(css.fontSize);
      if (px && /px$/.test(css.fontSize)) s.size = px;
      if (tag === 'PRE') s.pre = true;

      if (BLOCK.test(tag)) {
        const head = /^H([1-6])$/.test(tag) ? Number(tag[1]) : 0;
        const align = css.textAlign || (tag === 'CENTER' ? 'center' : '');
        const info = { align, head, indent: tag === 'BLOCKQUOTE' };
        if (tag === 'LI') {
          const list = node.parentElement && node.parentElement.tagName;
          const idx = [...node.parentElement.children].indexOf(node) + 1;
          const marker = list === 'OL' ? `${idx}. ` : '• ';
          newPara(info);
          cur.runs.push({ text: marker, ...s });
        } else {
          newPara(info);
        }
        [...node.childNodes].forEach((c) => walk(c, s));
        cur = null;
        return;
      }
      [...node.childNodes].forEach((c) => walk(c, s));
    }

    [...tpl.content.childNodes].forEach((c) => walk(c, {}));
    return paras;
  }

  function runXml(r) {
    if (r.br) return '<w:r><w:br/></w:r>';
    const size = r.size || (r.head ? HEAD_PT[r.head] / 0.75 : 0);
    const rpr = [];
    if (r.b || r.head) rpr.push('<w:b/>');
    if (r.i) rpr.push('<w:i/>');
    if (r.s) rpr.push('<w:strike/>');
    if (r.color) rpr.push(`<w:color w:val="${r.color}"/>`);
    if (size) rpr.push(`<w:sz w:val="${Math.round(size * 0.75 * 2)}"/>`);
    if (r.u) rpr.push('<w:u w:val="single"/>');
    return `<w:r>${rpr.length ? `<w:rPr>${rpr.join('')}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
  }

  function paraXml(p) {
    const pr = [];
    if (p.indent) pr.push('<w:ind w:left="720"/>');
    const jc = { center: 'center', right: 'right', justify: 'both' }[p.align];
    if (jc) pr.push(`<w:jc w:val="${jc}"/>`);
    const ppr = pr.length ? `<w:pPr>${pr.join('')}</w:pPr>` : '';
    const runs = p.runs.map((r) => {
      if (r.text != null && p.head) return runXml({ ...r, b: true, head: p.head });
      return runXml(r);
    }).join('');
    return `<w:p>${ppr}${runs}</w:p>`;
  }

  /* ---------- export ---------- */
  const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';
  const RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  function exportBlob(html) {
    const body = paragraphsFrom(html).map(paraXml).join('');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:document xmlns:w="${W}"><w:body>${body}` +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>';
    const bytes = makeZip([
      { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
      { name: '_rels/.rels', data: enc.encode(RELS) },
      { name: 'word/document.xml', data: enc.encode(doc) },
    ]);
    return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------- import ---------- */
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open .docx files');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function documentXml(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let end = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error('This is not a valid .docx file');
    const count = dv.getUint16(end + 10, true);
    let p = dv.getUint32(end + 16, true);
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const loc = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (name !== 'word/document.xml') continue;
      const start = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
      const raw = u8.subarray(start, start + csize);
      const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
      if (!data) throw new Error('This .docx uses a compression method FInix cannot read');
      return dec.decode(data);
    }
    throw new Error('This .docx has no document text');
  }

  const kid = (node, name) => [...node.children].find((c) => c.localName === name);
  const attrW = (node, name) => (node ? node.getAttributeNS(W, name) : null);
  const isOn = (rpr, name) => { const e = rpr && kid(rpr, name); return !!e && !['0', 'false', 'off', 'none'].includes(attrW(e, 'val')); };
  const STYLE_TAG = { Title: 'h1', Heading1: 'h1', Heading2: 'h2', Heading3: 'h3', Heading4: 'h4' };
  const JC = { center: 'center', right: 'right', both: 'justify', left: 'left' };

  function htmlFromXml(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Could not read this .docx');
    const out = [];
    Array.from(doc.getElementsByTagNameNS(W, 'p')).forEach((p) => {
      const ppr = kid(p, 'pPr');
      const jc = JC[attrW(ppr && kid(ppr, 'jc'), 'val')] || '';
      const tagName = STYLE_TAG[attrW(ppr && kid(ppr, 'pStyle'), 'val')] || 'p';
      let inner = '';
      Array.from(p.getElementsByTagNameNS(W, 'r')).forEach((r) => {
        const rpr = kid(r, 'rPr');
        let text = '';
        [...r.children].forEach((c) => {
          if (c.localName === 't') text += c.textContent;
          else if (c.localName === 'tab') text += '    ';
          else if (c.localName === 'br' || c.localName === 'cr') text += '\n';
        });
        if (!text) return;
        let h = esc(text).replace(/\n/g, '<br>');
        if (isOn(rpr, 'b')) h = `<b>${h}</b>`;
        if (isOn(rpr, 'i')) h = `<i>${h}</i>`;
        if (isOn(rpr, 'u')) h = `<u>${h}</u>`;
        if (isOn(rpr, 'strike')) h = `<s>${h}</s>`;
        const styles = [];
        const sz = attrW(rpr && kid(rpr, 'sz'), 'val');
        if (sz) styles.push(`font-size:${(Number(sz) / 2 / 0.75).toFixed(1)}px`);
        const col = attrW(rpr && kid(rpr, 'color'), 'val');
        if (col && /^[0-9a-f]{6}$/i.test(col)) styles.push(`color:#${col}`);
        if (styles.length) h = `<span style="${styles.join(';')}">${h}</span>`;
        inner += h;
      });
      out.push(`<${tagName}${jc ? ` style="text-align:${jc}"` : ''}>${inner || '<br>'}</${tagName}>`);
    });
    return out.join('\n');
  }

  async function htmlFromArrayBuffer(buf) {
    return htmlFromXml(await documentXml(buf));
  }

  F.docx = { exportBlob, htmlFromArrayBuffer, paragraphsFrom };
})();
