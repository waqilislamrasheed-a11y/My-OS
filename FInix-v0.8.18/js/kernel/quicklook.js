/* ==========================================================
   FInix kernel — Quick Look: press Space on a file to see it
   Images, text, PDFs, audio and video are shown in place.
   Other files and folders get a short note instead.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const TEXT = ['txt', 'md', 'log', 'json', 'js', 'mjs', 'ts', 'css', 'html', 'htm', 'csv', 'xml', 'yml', 'yaml', 'ini', 'py', 'java', 'c', 'cpp', 'h', 'sh'];
  const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico'];
  const AUDIO = ['mp3', 'wav', 'ogg', 'm4a', 'flac'];
  const VIDEO = ['mp4', 'webm', 'mov', 'mkv'];
  const MAX_TEXT = 200 * 1024;     // longer text is cut here, so a big file cannot freeze the page

  let layer = null;
  let urls = [];                   // object URLs to free when Quick Look closes

  function close() {
    if (!layer) return;
    layer.remove();
    layer = null;
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
  }

  function note(text) {
    return el('div', { class: 'ql-note', text });
  }

  async function bodyFor(node, path) {
    const ext = F.util.extOf(node.name);
    if (node.type === 'dir') return note('A folder. Open it to see what is inside.');
    if (node.name.endsWith('.app')) return note('An app shortcut. Open it to start the app.');

    if (TEXT.includes(ext) || !ext) {
      const text = await F.vfs.readText(path);
      const cut = text.length > MAX_TEXT;
      const pre = el('pre', { text: cut ? text.slice(0, MAX_TEXT) : text });
      return cut ? el('div', { class: 'ql-text' }, pre, note('Showing the first 200 KB. Open the file to see all of it.')) : pre;
    }

    const blob = await F.vfs.readBlob(path);
    const url = URL.createObjectURL(blob);
    urls.push(url);
    if (IMAGE.includes(ext)) {
      const img = document.createElement('img');
      img.alt = F.util.displayName(node);
      img.src = url;
      return img;
    }
    if (ext === 'pdf') {
      const frame = document.createElement('iframe');
      frame.className = 'ql-frame';
      frame.title = F.util.displayName(node);
      frame.src = url;
      return frame;
    }
    if (AUDIO.includes(ext)) {
      const a = document.createElement('audio');
      a.controls = true;
      a.src = url;
      return a;
    }
    if (VIDEO.includes(ext)) {
      const v = document.createElement('video');
      v.controls = true;
      v.src = url;
      return v;
    }
    return note(`No preview for .${ext || 'this'} files yet. Open the file to see it in its app.`);
  }

  async function open(path) {
    close();
    const node = await F.vfs.stat(path);
    if (!node) { F.ui.toast('That item no longer exists', { type: 'error' }); return; }
    const name = F.util.displayName(node);
    const body = el('div', { class: 'ql-body' }, note('Loading…'));
    const box = el('div', { class: 'ql-box', role: 'dialog', 'aria-label': 'Quick Look: ' + name },
      el('div', { class: 'ql-head' },
        el('span', { class: 'ql-title', text: name }),
        el('span', { class: 'ql-hint', text: 'Space or Esc to close' })),
      body);
    layer = el('div', { class: 'ql-layer' }, box);
    layer.addEventListener('pointerdown', (e) => { if (e.target === layer) close(); });
    document.body.append(layer);

    const content = await bodyFor(node, path);
    if (layer && layer.contains(box)) body.replaceChildren(content);
  }

  // while Quick Look is open, Space or Escape closes it and nothing else sees the key
  document.addEventListener('keydown', (e) => {
    if (!layer) return;
    if (e.key === ' ' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }, true);

  F.quicklook = { open, close, isOpen: () => !!layer };
})();
