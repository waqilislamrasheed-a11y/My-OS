/* FInix kernel — shared helpers (DOM builder, formatting, file icons) */
(function () {
  const F = window.FInix;

  /** Tiny DOM builder: el('div', {class:'x', onclick:fn}, child, 'text', ...) */
  function el(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }

  function formatSize(bytes) {
    if (bytes == null) return '';
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { bytes /= 1024; i++; } while (bytes >= 1024 && i < units.length - 1);
    return (bytes >= 100 ? bytes.toFixed(0) : bytes.toFixed(1)) + ' ' + units[i];
  }

  function formatDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' +
           d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const FILE_ICONS = {
    txt: '📄', md: '📝', log: '📄', json: '🧾', xml: '🧾', yml: '🧾', yaml: '🧾', ini: '🧾',
    js: '📜', mjs: '📜', ts: '📜', py: '📜', java: '📜', c: '📜', cpp: '📜', h: '📜', sh: '📜',
    css: '🎨', html: '🌐', htm: '🌐', csv: '📊',
    png: '🖼️', jpg: '🖼️', jpeg: '🖼️', gif: '🖼️', webp: '🖼️', bmp: '🖼️', svg: '🖼️', avif: '🖼️', ico: '🖼️',
    mp3: '🎵', wav: '🎵', ogg: '🎵', flac: '🎵', m4a: '🎵',
    mp4: '🎬', webm: '🎬', mov: '🎬', mkv: '🎬',
    pdf: '📕', zip: '🗜️', rar: '🗜️', '7z': '🗜️',
    doc: '📘', docx: '📘', xls: '📗', xlsx: '📗', ppt: '📙', pptx: '📙',
  };

  function extOf(name) {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(i + 1).toLowerCase() : '';
  }

  function iconFor(node) {
    if (node.type === 'dir') return node.path === '/Trash' ? '🗑️' : '📁';
    if (node.name.endsWith('.app')) {
      const a = F.apps && node.appId && F.apps.get(node.appId);
      return a ? a.icon : '🔗';
    }
    return FILE_ICONS[extOf(node.name)] || '📄';
  }

  function displayName(node) {
    return node.name.endsWith('.app') ? node.name.slice(0, -4) : node.name;
  }

  F.util = { el, formatSize, formatDate, iconFor, displayName, extOf };
})();
