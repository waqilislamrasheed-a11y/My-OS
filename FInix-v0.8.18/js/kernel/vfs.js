/* ==========================================================
   FInix kernel — Virtual File System (VFS)

   Everything the user owns lives here, stored in IndexedDB.
   Two object stores keep big file contents away from metadata:
     nodes : { path, name, parent, type:'file'|'dir', mime, size, created, modified, ... }
     data  : { path, content }   (content = string | Blob)
   Listing, searching and size totals never touch file contents,
   so the photo & video editors can store large files later.
   ========================================================== */
(function () {
  const F = window.FInix;
  const DB_NAME = 'finix-vfs';
  const NODES = 'nodes';
  const DATA = 'data';
  let db = null;

  /* ---------- path helpers ---------- */
  function norm(p) {
    const parts = [];
    for (const s of String(p).split('/')) {
      if (!s || s === '.') continue;
      if (s === '..') parts.pop(); else parts.push(s);
    }
    return '/' + parts.join('/');
  }
  function dirname(p) {
    p = norm(p);
    if (p === '/') return '/';
    const i = p.lastIndexOf('/');
    return i === 0 ? '/' : p.slice(0, i);
  }
  function basename(p) {
    p = norm(p);
    return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1);
  }
  function join(...a) { return norm(a.join('/')); }
  function ext(p) {
    const b = basename(p);
    const i = b.lastIndexOf('.');
    return i > 0 ? b.slice(i + 1).toLowerCase() : '';
  }

  const MIME = {
    txt: 'text/plain', md: 'text/markdown', json: 'application/json', js: 'text/javascript',
    css: 'text/css', html: 'text/html', htm: 'text/html', csv: 'text/csv', xml: 'application/xml',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm',
    pdf: 'application/pdf', app: 'application/x-finix-shortcut',
  };
  function guessMime(p) { return MIME[ext(p)] || 'application/octet-stream'; }

  /* ---------- IndexedDB plumbing ---------- */
  function req(r) {
    return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  function store(name, mode) { return db.transaction(name, mode || 'readonly').objectStore(name); }

  function open() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('IndexedDB is not available in this browser'));
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        const n = d.createObjectStore(NODES, { keyPath: 'path' });
        n.createIndex('parent', 'parent');
        d.createObjectStore(DATA, { keyPath: 'path' });
      };
      r.onsuccess = () => { db = r.result; res(); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('Storage is blocked by another FInix tab'));
    });
  }

  /** Run writes to both stores in ONE transaction (atomic). */
  function runTx(fn) {
    return new Promise((res, rej) => {
      const t = db.transaction([NODES, DATA], 'readwrite');
      let out;
      try { out = fn(t.objectStore(NODES), t.objectStore(DATA)); }
      catch (e) { try { t.abort(); } catch (_) {} rej(e); return; }
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Transaction aborted'));
    });
  }

  function getDataMany(paths) {
    return new Promise((res, rej) => {
      if (!paths.length) return res([]);
      const t = db.transaction(DATA, 'readonly');
      const s = t.objectStore(DATA);
      const out = [];
      paths.forEach((p) => { const r = s.get(p); r.onsuccess = () => { if (r.result) out.push(r.result); }; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  }

  function emitChange(...dirs) {
    F.events.emit('fs:change', { dirs: [...new Set(dirs)] });
  }

  /* ---------- reads ---------- */
  async function stat(path) {
    return (await req(store(NODES).get(norm(path)))) || null;
  }
  async function exists(path) { return !!(await stat(path)); }

  async function list(dir) {
    const nodes = await req(store(NODES).index('parent').getAll(norm(dir)));
    return nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  async function descendants(path) {
    path = norm(path);
    return req(store(NODES).getAll(IDBKeyRange.bound(path + '/', path + '0', false, true)));
  }

  async function read(path) {
    const d = await req(store(DATA).get(norm(path)));
    if (!d) throw new Error('File not found: ' + path);
    return d.content;
  }
  async function readText(path) {
    const c = await read(path);
    return typeof c === 'string' ? c : c.text();
  }
  async function readBlob(path) {
    const c = await read(path);
    if (typeof c !== 'string') return c;
    const n = await stat(path);
    return new Blob([c], { type: (n && n.mime) || guessMime(path) });
  }

  async function search(q, { limit = 20 } = {}) {
    q = q.toLowerCase();
    const all = await req(store(NODES).getAll());
    return all
      .filter((n) => n.path !== '/' && !n.path.startsWith('/Trash') && n.name.toLowerCase().includes(q))
      .slice(0, limit);
  }

  async function usage() {
    const all = await req(store(NODES).getAll());
    let bytes = 0, files = 0, folders = 0;
    all.forEach((n) => { if (n.path === '/') return; if (n.type === 'file') { files++; bytes += n.size || 0; } else folders++; });
    return { bytes, files, folders };
  }

  /* ---------- writes ---------- */
  async function mkdir(path) {
    path = norm(path);
    const ex = await stat(path);
    if (ex) {
      if (ex.type === 'dir') return ex;
      throw new Error('A file with that name already exists');
    }
    if (path !== '/') await mkdir(dirname(path));
    const now = Date.now();
    const node = { path, name: basename(path), parent: path === '/' ? null : dirname(path), type: 'dir', size: 0, created: now, modified: now };
    await runTx((n) => { n.put(node); });
    emitChange(dirname(path));
    return node;
  }

  async function write(path, content, opts = {}) {
    path = norm(path);
    const ex = await stat(path);
    if (ex && ex.type === 'dir') throw new Error('A folder with that name already exists');
    await mkdir(dirname(path));
    const size = typeof content === 'string' ? new Blob([content]).size : content.size;
    const node = {
      path, name: basename(path), parent: dirname(path), type: 'file',
      mime: opts.mime || (ex && ex.mime) || guessMime(path),
      size, created: ex ? ex.created : Date.now(), modified: Date.now(),
    };
    if (opts.extra) Object.assign(node, opts.extra);
    else if (ex && ex.appId) node.appId = ex.appId;
    await runTx((n, d) => { n.put(node); d.put({ path, content }); });
    emitChange(dirname(path));
    return node;
  }

  async function remove(path) {
    path = norm(path);
    if (path === '/') throw new Error('Cannot delete the root folder');
    const node = await stat(path);
    if (!node) return;
    const all = [node, ...(await descendants(path))];
    await runTx((n, d) => { all.forEach((x) => { n.delete(x.path); d.delete(x.path); }); });
    emitChange(dirname(path));
  }

  async function transfer(src, dest, keepSource) {
    src = norm(src); dest = norm(dest);
    if (src === dest) return dest;
    if (src === '/') throw new Error('Cannot move the root folder');
    if (dest.startsWith(src + '/')) throw new Error('A folder cannot be placed inside itself');
    const top = await stat(src);
    if (!top) throw new Error('Not found: ' + src);
    if (await stat(dest)) throw new Error('"' + basename(dest) + '" already exists there');
    await mkdir(dirname(dest));
    const nodes = [top, ...(await descendants(src))];
    const datas = await getDataMany(nodes.filter((x) => x.type === 'file').map((x) => x.path));
    const remap = (p) => dest + p.slice(src.length);
    const now = Date.now();
    await runTx((n, d) => {
      nodes.forEach((x) => {
        const np = remap(x.path);
        const copy = { ...x, path: np, name: basename(np), parent: dirname(np) };
        if (x === top && keepSource) { copy.created = now; copy.modified = now; }
        n.put(copy);
      });
      datas.forEach((x) => d.put({ path: remap(x.path), content: x.content }));
      if (!keepSource) {
        nodes.forEach((x) => n.delete(x.path));
        datas.forEach((x) => d.delete(x.path));
      }
    });
    emitChange(dirname(src), dirname(dest));
    return dest;
  }
  const move = (src, dest) => transfer(src, dest, false);
  const copy = (src, dest) => transfer(src, dest, true);

  async function setMeta(path, patch) {
    const n = await stat(path);
    if (!n) return;
    await runTx((ns) => { ns.put({ ...n, ...patch }); });
  }

  async function uniquePath(dir, name) {
    let p = join(dir, name);
    if (!(await stat(p))) return p;
    const i = name.lastIndexOf('.');
    const base = i > 0 ? name.slice(0, i) : name;
    const ex = i > 0 ? name.slice(i) : '';
    for (let n = 2; ; n++) {
      p = join(dir, `${base} (${n})${ex}`);
      if (!(await stat(p))) return p;
    }
  }

  /* ---------- Trash ---------- */
  async function trash(path) {
    const n = await stat(path);
    if (!n) return null;
    const dest = await uniquePath('/Trash', n.name);
    await move(path, dest);
    await setMeta(dest, { origin: dirname(path), originName: n.name, trashedAt: Date.now() });
    return dest;
  }
  async function restore(path) {
    const n = await stat(path);
    if (!n) return null;
    const dest = await uniquePath(n.origin || '/Documents', n.originName || n.name);
    await move(path, dest);
    await setMeta(dest, { origin: undefined, originName: undefined, trashedAt: undefined });
    return dest;
  }

  /* ---------- importing real files from the host computer ---------- */
  async function importFiles(files, dir) {
    const out = [];
    for (const f of files) {
      const p = await uniquePath(dir, f.name);
      await write(p, f, { mime: f.type || guessMime(p) });
      out.push(p);
    }
    return out;
  }

  /* ---------- first-run content ---------- */
  const WELCOME = [
    'Welcome to FInix!',
    '',
    'FInix is a browser-based operating system built with plain HTML, CSS and JavaScript.',
    'Everything you save lives in this browser (IndexedDB) — nothing is uploaded anywhere.',
    '',
    'Try this:',
    '  • Open File Explorer and make some folders. Drag files in from your real computer.',
    '  • Double-click this file on the Desktop or in Documents — it opens in Notepad.',
    '  • Drag a window to the screen edges to snap it. Double-click a title bar to maximize.',
    '  • Right-click the desktop. Open Settings to change the theme, accent and wallpaper.',
    '',
    'New in this version:',
    '  • Write: a word processor. Save as a document, or export to Word (.docx).',
    '  • Code: a code editor with syntax colours and a live preview for HTML and Markdown.',
    '  • Press Ctrl + Space for Spotlight search. Press Ctrl + Shift + L to lock the screen.',
    '',
    'Coming next: Paint, Sheets and more.',
    '',
  ].join('\n');

  const SAMPLE_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c8cff"/><stop offset="1" stop-color="#c471ed"/></linearGradient></defs>' +
    '<rect width="800" height="500" fill="url(#g)"/><circle cx="610" cy="140" r="72" fill="#fff" fill-opacity=".25"/>' +
    '<circle cx="170" cy="380" r="110" fill="#fff" fill-opacity=".12"/>' +
    '<text x="400" y="285" font-family="Segoe UI, Arial, sans-serif" font-size="110" font-weight="700" text-anchor="middle" fill="#fff">FInix</text></svg>';

  async function seedDefaults() {
    if (await stat('/')) return false;
    const now = Date.now();
    await runTx((n) => { n.put({ path: '/', name: '/', parent: null, type: 'dir', size: 0, created: now, modified: now }); });
    for (const d of ['/Desktop', '/Documents', '/Pictures', '/Music', '/Videos', '/Downloads', '/Trash']) await mkdir(d);
    await write('/Documents/Welcome to FInix.txt', WELCOME);
    await write('/Pictures/Sample.svg', SAMPLE_SVG);
    await write('/Desktop/Welcome to FInix.txt', WELCOME);
    const shortcuts = [
      ['File Explorer', 'explorer', { path: '/Documents' }],
      ['Write', 'write', {}],
      ['Code', 'code', {}],
      ['Notepad', 'notepad', {}],
      ['Calculator', 'calculator', {}],
      ['Settings', 'settings', {}],
    ];
    for (const [name, app, args] of shortcuts) {
      await write(`/Desktop/${name}.app`, JSON.stringify({ app, args }), { extra: { appId: app } });
    }
    return true;
  }

  async function destroy() {
    if (db) db.close();
    await new Promise((res) => {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = r.onerror = r.onblocked = () => res();
    });
  }

  F.vfs = {
    init: open, seedDefaults, destroy,
    norm, dirname, basename, join, ext, guessMime,
    stat, exists, list, read, readText, readBlob, search, usage,
    mkdir, write, remove, move, copy, uniquePath, trash, restore, setMeta, importFiles,
  };
})();
