/* ==========================================================
   FInix — Add App (Phase 1: import).
   Pick a web app folder (or drop it on Launchpad). FInix checks it, then copies
   it into /Applications/<folder name>/ on the virtual disk. Apps are trusted:
   once installed, they run with full access to FInix. Launching comes in Phase 2.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const ROOT = '/Applications';
  const LIMIT = 50 * 1024 * 1024;
  const MAX_FILES = 2000;
  const SKIP_DIRS = new Set(['node_modules', '.git']);
  const ALLOWED = new Set([
    'html', 'htm', 'css', 'js', 'mjs', 'json', 'txt', 'md',
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'avif',
    'mp3', 'wav', 'ogg', 'm4a', 'mp4', 'webm', 'ogv',
    'woff', 'woff2', 'ttf', 'otf',
  ]);

  const extOf = (n) => { const i = n.lastIndexOf('.'); return i < 0 ? '' : n.slice(i + 1).toLowerCase(); };
  const safeName = (n) => n.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 60) || 'App';
  const humanize = (s) => s.replace(/^@[^/]+\//, '').replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());

  // Turns a reference from index.html or a stylesheet into a path inside the folder (null if it is not local)
  function localPath(base, ref) {
    ref = ref.trim().split('#')[0].split('?')[0];
    try { ref = decodeURIComponent(ref); } catch (e) { /* keep as typed */ }
    if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(ref)) return null;   // http:, data:, blob:, mailto:, //, /root
    const out = [];
    for (const part of (base ? base + '/' + ref : ref).split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') { out.pop(); continue; }
      out.push(part);
    }
    return out.join('/');
  }

  // Reads a dropped folder tree into [{ path, file }] (paths start with the folder name)
  function readEntry(entry, parent, out) {
    const full = parent + entry.name;
    if (entry.isFile) {
      return new Promise((res, rej) => entry.file((file) => { out.push({ path: full, file }); res(); }, rej));
    }
    return (async () => {
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        for (const child of batch) await readEntry(child, full + '/', out);
      } while (batch.length);
    })();
  }

  // Checks the folder. Returns { error } or { title, dirName, files, bytes, warnings, skipped }.
  async function prepare(entries) {
    if (!entries.length) return { error: 'The folder is empty.' };
    const top = entries[0].path.split('/')[0];
    const files = [];
    const skipped = { hidden: 0, modules: 0, types: [] };
    let bytes = 0;
    for (const { path, file } of entries) {
      const parts = path.split('/');
      if (parts[0] !== top || parts.length < 2) continue;
      const rel = parts.slice(1);
      if (rel.some((p) => p.startsWith('.'))) { skipped.hidden++; continue; }
      if (rel.some((p) => SKIP_DIRS.has(p))) { skipped.modules++; continue; }
      if (!ALLOWED.has(extOf(rel[rel.length - 1]))) { skipped.types.push(rel.join('/')); continue; }
      files.push({ rel: rel.join('/'), file });
      bytes += file.size;
    }
    if (!files.length) return { error: 'No web files were found in this folder.' };
    if (files.length > MAX_FILES) return { error: `This folder has ${files.length} files. The limit is ${MAX_FILES}.` };
    if (bytes > LIMIT) return { error: `This app is ${F.util.formatSize(bytes)}. The limit is ${F.util.formatSize(LIMIT)}. Remove large video or audio files and try again.` };

    const names = new Set(files.map((f) => f.rel));
    if (!names.has('index.html')) {
      const wrongCase = files.find((f) => f.rel.toLowerCase() === 'index.html');
      const nested = files.find((f) => f.rel.toLowerCase().endsWith('/index.html'));
      if (wrongCase) return { error: `The file is named "${wrongCase.rel}". Rename it to index.html, in lowercase.` };
      if (nested) {
        const dir = nested.rel.slice(0, nested.rel.lastIndexOf('/'));
        return { error: `index.html must be at the top of the folder, but it is inside "${dir}". Move it up one level.` };
      }
      return { error: 'index.html is missing. Every app needs an index.html at the top of its folder.' };
    }

    let title = humanize(top);
    const pkg = files.find((f) => f.rel === 'package.json');
    if (pkg) {
      try {
        const name = JSON.parse(await pkg.file.text()).name;
        if (typeof name === 'string' && name.trim()) title = humanize(name.trim());
      } catch (e) { /* a broken package.json only affects the name */ }
    }

    // Links that point at files missing from the folder (names must match exactly)
    const warnings = [];
    const byLower = new Map(files.map((f) => [f.rel.toLowerCase(), f.rel]));
    const refs = [];
    const html = await files.find((f) => f.rel === 'index.html').file.text();
    for (const m of html.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) refs.push({ from: 'index.html', base: '', ref: m[1] });
    for (const f of files.filter((x) => /\.css$/i.test(x.rel))) {
      const css = await f.file.text();
      const base = f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : '';
      for (const m of css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/gi)) refs.push({ from: f.rel, base, ref: m[1] });
    }
    const seen = new Set();
    for (const r of refs) {
      const target = localPath(r.base, r.ref);
      if (target === null || names.has(target) || seen.has(r.from + target)) continue;
      seen.add(r.from + target);
      const near = byLower.get(target.toLowerCase());
      warnings.push(near
        ? `${r.from} links to "${target}", but the folder has "${near}". Names must match exactly.`
        : `${r.from} links to "${target}", which is not in the folder.`);
    }

    return { title, dirName: safeName(top), files, bytes, warnings, skipped };
  }

  async function importEntries(entries) {
    const prep = await prepare(entries);
    if (prep.error) {
      await F.ui.dialog({ title: "Can't add this app", message: prep.error, buttons: [{ label: 'OK', value: 'ok', primary: true }] });
      return;
    }
    const dir = ROOT + '/' + prep.dirName;
    if (await F.vfs.exists(dir)) {
      const r = await F.ui.dialog({
        title: 'Replace app?',
        message: `"${prep.dirName}" is already in Applications. Replacing it removes its current files.`,
        buttons: [
          { label: 'Replace', value: 'replace', danger: true },
          { label: 'Cancel', value: 'cancel', cancel: true, primary: true },
        ],
      });
      if (r.value !== 'replace') return;
      await F.vfs.remove(dir);
    }
    await F.vfs.mkdir(dir);
    for (const f of prep.files) await F.vfs.write(dir + '/' + f.rel, f.file);

    await scan();                     // the app appears in Launchpad now
    const rows = [['App', prep.title], ['Location', dir], ['Files', String(prep.files.length)], ['Size', F.util.formatSize(prep.bytes)]];
    const s = prep.skipped;
    if (s.hidden) rows.push(['Skipped', `${s.hidden} hidden file${s.hidden === 1 ? '' : 's'}`]);
    if (s.modules) rows.push(['Skipped', `${s.modules} file${s.modules === 1 ? '' : 's'} in node_modules or .git`]);
    if (s.types.length) rows.push(['Skipped', `${s.types.length} unsupported file${s.types.length === 1 ? '' : 's'}: ${s.types.slice(0, 5).join(', ')}${s.types.length > 5 ? ' and more' : ''}`]);
    prep.warnings.slice(0, 8).forEach((w) => rows.push(['Warning', w]));
    if (prep.warnings.length > 8) rows.push(['Warning', `and ${prep.warnings.length - 8} more`]);
    await F.ui.info(prep.warnings.length ? 'App added with warnings' : 'App added', rows);
  }

  let busy = false;
  async function run(entries) {
    if (busy) return;
    busy = true;
    try { await importEntries(entries); }
    catch (err) {
      await F.ui.dialog({ title: "Couldn't add this app", message: (err && err.message) || String(err), buttons: [{ label: 'OK', value: 'ok', primary: true }] });
    } finally { busy = false; }
  }

  // Launchpad: the Add App button and folder drop
  const input = document.getElementById('app-folder');
  const addBtn = document.getElementById('lp-add');
  const lp = document.getElementById('launchpad');

  addBtn.addEventListener('click', () => { input.value = ''; input.click(); });
  input.addEventListener('change', () => {
    const list = Array.from(input.files || []);
    input.value = '';
    const entries = list.filter((f) => f.webkitRelativePath).map((f) => ({ path: f.webkitRelativePath, file: f }));
    if (!entries.length) {
      F.ui.dialog({ title: "Can't add this app", message: 'Choose a folder, not separate files.', buttons: [{ label: 'OK', value: 'ok', primary: true }] });
      return;
    }
    run(entries);
  });

  const hasFiles = (e) => Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files');
  lp.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); lp.classList.add('drop'); });
  lp.addEventListener('dragleave', (e) => { if (e.target === lp) lp.classList.remove('drop'); });
  lp.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    lp.classList.remove('drop');
    // read the drop items now: the browser clears them once the handler yields
    const items = Array.from(e.dataTransfer.items || []).map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
    const fail = (message) => F.ui.dialog({ title: "Can't add this app", message, buttons: [{ label: 'OK', value: 'ok', primary: true }] });
    if (!items.length) return fail('Drop a folder, not a file. The folder must hold index.html at its top level.');
    if (items.length > 1) return fail('Drop one folder at a time.');
    if (!items[0].isDirectory) return fail('Drop a folder, not a file. The folder must hold index.html at its top level.');
    const out = [];
    try { await readEntry(items[0], '', out); }
    catch (err) { return fail("FInix couldn't read that folder."); }
    run(out);
  });

  /* ---------- running installed apps (Phase 2) ---------- */
  const installed = new Set();           // ids of the apps currently registered
  const appId = (dirName) => 'app:' + dirName;

  async function titleFor(dir, folder) {
    try {
      const name = JSON.parse(await F.vfs.readText(dir + '/package.json')).name;
      if (typeof name === 'string' && name.trim()) return humanize(name.trim());
    } catch (e) { /* no package.json, or it is not valid JSON */ }
    return humanize(folder);
  }

  // Reads a blob as a data URL. Data URLs load from a local file page, blob URLs of app files do not.
  const toDataUrl = (blob) => new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = () => rej(reader.error);
    reader.readAsDataURL(blob);
  });

  // Rebuilds index.html so the app runs from its own files: stylesheets and scripts are inlined,
  // images and icons become data URLs. Links to files that are not in the folder (exact names) are left
  // as they are, so the browser reports them missing.
  async function buildPage(dir, storageHtml) {
    const has = (rel) => F.vfs.exists(dir + '/' + rel);
    const assetUrl = async (rel) => toDataUrl(await F.vfs.readBlob(dir + '/' + rel));
    const CSS_URL = /url\(\s*(["']?)([^"')]+?)\1\s*\)/gi;

    async function rewriteCss(text, base) {
      const map = new Map();
      for (const m of text.matchAll(CSS_URL)) {
        const rel = localPath(base, m[2]);
        if (rel && !map.has(m[2]) && await has(rel)) map.set(m[2], await assetUrl(rel));
      }
      return text.replace(CSS_URL, (all, q, raw) => (map.has(raw) ? `url("${map.get(raw)}")` : all));
    }

    const doc = new DOMParser().parseFromString(await F.vfs.readText(dir + '/index.html'), 'text/html');
    doc.head.insertAdjacentHTML('afterbegin', storageHtml);

    for (const link of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
      const rel = localPath('', link.getAttribute('href'));
      if (rel === null || !(await has(rel))) continue;
      const base = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      const style = doc.createElement('style');
      style.textContent = await rewriteCss(await F.vfs.readText(dir + '/' + rel), base);
      link.replaceWith(style);
    }

    for (const script of doc.querySelectorAll('script[src]')) {
      const rel = localPath('', script.getAttribute('src'));
      if (rel === null || !(await has(rel))) continue;
      script.textContent = (await F.vfs.readText(dir + '/' + rel)).replace(/<\/script/gi, '<\\/script');
      script.removeAttribute('src');
    }

    const FILE_ATTRS = [
      ['img[src]', 'src'], ['source[src]', 'src'], ['video[src]', 'src'],
      ['video[poster]', 'poster'], ['audio[src]', 'src'], ['track[src]', 'src'], ['link[rel~="icon"][href]', 'href'],
    ];
    for (const [sel, attr] of FILE_ATTRS) {
      for (const node of doc.querySelectorAll(sel)) {
        const rel = localPath('', node.getAttribute(attr));
        if (rel === null || !(await has(rel))) continue;
        node.setAttribute(attr, await assetUrl(rel));
      }
    }
    for (const style of doc.querySelectorAll('style')) style.textContent = await rewriteCss(style.textContent, '');
    for (const node of doc.querySelectorAll('[style]')) node.setAttribute('style', await rewriteCss(node.getAttribute('style'), ''));

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  }

  // Apps keep their data in FInix, under finix.appdata.<folder name>, so it survives a reload.
  const APP_DATA = 'finix.appdata.';
  function readAppData(dirName) {
    try {
      const o = JSON.parse(localStorage.getItem(APP_DATA + dirName) || '{}');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
  }
  function writeAppData(dirName, data) {
    try { localStorage.setItem(APP_DATA + dirName, JSON.stringify(data)); }
    catch (e) { F.ui.toast(`"${dirName}" could not save its data: browser storage is full`, { type: 'error' }); }
  }

  // An app run from a local file has no browser storage of its own, so its localStorage is replaced
  // by one that reads and writes through FInix (the page tells FInix about each change)
  function storageScript(data) {
    return '<script>(function () {' +
      'var data = ' + JSON.stringify(data).replace(/</g, '\\u003c') + ';' +
      'function send() { try { parent.postMessage({ finixAppStorage: true, data: data }, "*"); } catch (e) {} }' +
      'var store = {' +
      'getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },' +
      'setItem: function (k, v) { data[k] = String(v); send(); },' +
      'removeItem: function (k) { delete data[k]; send(); },' +
      'clear: function () { data = {}; send(); },' +
      'key: function (i) { return Object.keys(data)[i] || null; },' +
      'get length() { return Object.keys(data).length; }' +
      '};' +
      'try { Object.defineProperty(window, "localStorage", { value: store, configurable: true }); } catch (e) {}' +
      '})();</script>';
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.finixAppStorage !== true || !d.data || typeof d.data !== 'object') return;
    const frame = Array.from(document.querySelectorAll('.app-frame')).find((f) => f.contentWindow === e.source);
    if (frame && frame.dataset.app) writeAppData(frame.dataset.app, d.data);
  });

  async function openInWindow(win, dir) {
    const urls = [];
    const makeUrl = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
    win.on('close', () => urls.forEach((u) => URL.revokeObjectURL(u)));
    const dirName = dir.split('/').pop();
    const frame = el('iframe', { class: 'app-frame', title: dirName });
    frame.dataset.app = dirName;
    win.body.append(frame);
    try {
      const html = await buildPage(dir, storageScript(readAppData(dirName)));
      frame.src = makeUrl(new Blob([html], { type: 'text/html' }));
    } catch (err) {
      win.body.replaceChildren(el('div', { class: 'app-error', text: "This app couldn't start: " + ((err && err.message) || String(err)) }));
    }
  }

  function registerApp(dirName, title) {
    const id = appId(dirName);
    F.apps.register({
      id, name: title, icon: (title.charAt(0) || '?').toUpperCase(), description: 'Added app',
      width: 960, height: 640, minWidth: 360, minHeight: 260, singleton: true,
      init: (win) => { openInWindow(win, ROOT + '/' + dirName); return null; },
    });
    installed.add(id);
  }

  // Makes Launchpad match /Applications: a folder with index.html is an app; a removed folder is no longer one
  async function scan() {
    const before = [...installed].sort().join('|');
    const seen = new Set();
    for (const node of await F.vfs.list(ROOT)) {
      if (node.type !== 'dir' || !(await F.vfs.exists(node.path + '/index.html'))) continue;
      registerApp(node.name, await titleFor(node.path, node.name));
      seen.add(appId(node.name));
    }
    for (const id of [...installed]) {
      if (!seen.has(id)) { F.apps.unregister(id); installed.delete(id); }
    }
    if ([...installed].sort().join('|') !== before) F.events.emit('apps:change');   // Launchpad redraws
  }

  let scanTimer = null;
  F.events.on('fs:change', (e) => {
    const dirs = (e && e.dirs) || [];
    if (!dirs.some((d) => d === ROOT || d.startsWith(ROOT + '/'))) return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => scan().catch((err) => console.error(err)), 250);
  });

  F.appInstall = { prepare, importEntries, scan };
})();
