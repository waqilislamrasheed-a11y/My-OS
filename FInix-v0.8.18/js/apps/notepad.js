/* ==========================================================
   FInix app — Notepad
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const vfs = F.vfs, ui = F.ui;

  const TEXT_EXTS = ['txt', 'md', 'json', 'js', 'mjs', 'ts', 'css', 'html', 'htm', 'xml', 'csv', 'log', 'ini', 'yml', 'yaml', 'sh', 'py', 'java', 'c', 'cpp', 'h'];

  F.apps.register({
    id: 'notepad', name: 'Notepad', icon: '📝', description: 'Simple text editor',
    width: 740, height: 520, minWidth: 380, minHeight: 260,
    opens: TEXT_EXTS,

    init(win, args) {
      const st = { path: null, saved: '', dirty: false, wrap: true, size: 14 };

      const ta = el('textarea', { class: 'np-text', spellcheck: 'false', 'aria-label': 'Text' });
      const findIn = el('input', { class: 'input', type: 'text', placeholder: 'Find', spellcheck: 'false' });
      const replIn = el('input', { class: 'input', type: 'text', placeholder: 'Replace with', spellcheck: 'false' });
      const info = el('span', { class: 'info' });
      const findBar = el('div', { class: 'np-find hidden' },
        findIn, replIn,
        el('button', { class: 'btn', text: '↑', title: 'Previous', onclick: () => find(-1) }),
        el('button', { class: 'btn', text: '↓', title: 'Next', onclick: () => find(1) }),
        el('button', { class: 'btn', text: 'Replace', onclick: () => replaceOne() }),
        el('button', { class: 'btn', text: 'Replace all', onclick: () => replaceAll() }),
        info,
        el('div', { style: { flex: '1' } }),
        el('button', { class: 'icon-btn', text: '✕', title: 'Close', onclick: () => closeFind() }));

      const sPos = el('span', { text: 'Ln 1, Col 1' });
      const sChars = el('span', { text: '0 characters' });
      const sZoom = el('span', { text: '100%' });
      const status = el('div', { class: 'np-status' }, sPos, sChars, el('span', { class: 'grow' }), sZoom, el('span', { text: 'UTF-8' }));

      const root = el('div', { class: 'np', tabindex: '-1' }, findBar, ta, status);
      win.body.append(root);

      /* ---------- helpers ---------- */
      const fileName = () => (st.path ? vfs.basename(st.path) : 'Untitled');

      function updateTitle() {
        win.setTitle(`${st.dirty ? '*' : ''}${fileName()} — Notepad`);
      }
      function updateStatus() {
        const before = ta.value.slice(0, ta.selectionStart);
        const ln = before.split('\n').length;
        const col = before.length - before.lastIndexOf('\n');
        sPos.textContent = `Ln ${ln}, Col ${col}`;
        const n = ta.value.length;
        sChars.textContent = `${n.toLocaleString()} character${n === 1 ? '' : 's'}`;
        sZoom.textContent = Math.round((st.size / 14) * 100) + '%';
      }
      function markDirty() {
        const d = ta.value !== st.saved;
        if (d !== st.dirty) { st.dirty = d; updateTitle(); }
        updateStatus();
      }
      function applyFont() { ta.style.fontSize = st.size + 'px'; updateStatus(); }
      function setWrap(on) { st.wrap = on; ta.setAttribute('wrap', on ? 'soft' : 'off'); ta.style.whiteSpace = on ? 'pre-wrap' : 'pre'; ta.style.overflowX = on ? 'hidden' : 'auto'; }

      /* ---------- file ops ---------- */
      async function confirmDiscard() {
        if (!st.dirty) return true;
        const r = await ui.choice(`Do you want to save changes to ${fileName()}?`, [
          { label: 'Cancel', value: 'cancel', cancel: true },
          { label: "Don't save", value: 'no' },
          { label: 'Save', value: 'yes', primary: true },
        ], 'Notepad');
        if (r === 'yes') return save();
        return r === 'no';
      }

      async function writeTo(path) {
        try {
          const text = ta.value;
          await vfs.write(path, text, { mime: vfs.guessMime(path) === 'application/octet-stream' ? 'text/plain' : undefined });
          st.path = path; st.saved = text; st.dirty = false;
          updateTitle();
          return true;
        } catch (e) { ui.toast('Could not save: ' + e.message, { type: 'error' }); return false; }
      }
      async function saveAs() {
        const p = await ui.filePicker({
          mode: 'save', title: 'Save as',
          startDir: st.path ? vfs.dirname(st.path) : '/Documents',
          name: st.path ? vfs.basename(st.path) : 'Untitled.txt',
        });
        if (!p) return false;
        return writeTo(vfs.basename(p).includes('.') ? p : p + '.txt');
      }
      async function save() { return st.path ? writeTo(st.path) : saveAs(); }

      async function loadPath(p) {
        try {
          const text = await vfs.readText(p);
          ta.value = text; st.path = p; st.saved = text; st.dirty = false;
          ta.setSelectionRange(0, 0); ta.scrollTop = 0;
          updateTitle(); updateStatus();
        } catch (e) { ui.toast('Could not open: ' + e.message, { type: 'error' }); }
      }
      async function openDialog() {
        if (!(await confirmDiscard())) return;
        const p = await ui.filePicker({ mode: 'open', title: 'Open', startDir: st.path ? vfs.dirname(st.path) : '/Documents' });
        if (p) loadPath(p);
      }

      /* ---------- find / replace ---------- */
      function openFind(withReplace) {
        findBar.classList.remove('hidden');
        replIn.classList.toggle('hidden', !withReplace);
        const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        if (sel && !sel.includes('\n')) findIn.value = sel;
        findIn.focus(); findIn.select();
      }
      function closeFind() { findBar.classList.add('hidden'); ta.focus(); }
      function find(dir) {
        const q = findIn.value.toLowerCase();
        if (!q) return false;
        const v = ta.value.toLowerCase();
        let i;
        if (dir > 0) { i = v.indexOf(q, ta.selectionEnd); if (i < 0) i = v.indexOf(q); }
        else { i = ta.selectionStart > 0 ? v.lastIndexOf(q, ta.selectionStart - 1) : -1; if (i < 0) i = v.lastIndexOf(q); }
        if (i < 0) { info.textContent = 'Not found'; return false; }
        info.textContent = '';
        ta.focus();
        ta.setSelectionRange(i, i + q.length);
        const line = v.slice(0, i).split('\n').length - 1;
        const lh = st.size * 1.55;
        if (line * lh < ta.scrollTop || line * lh > ta.scrollTop + ta.clientHeight - lh * 2) ta.scrollTop = Math.max(0, line * lh - ta.clientHeight / 2);
        updateStatus();
        return true;
      }
      function replaceOne() {
        const q = findIn.value;
        if (!q) return;
        const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        if (sel.toLowerCase() === q.toLowerCase()) {
          ta.setRangeText(replIn.value, ta.selectionStart, ta.selectionEnd, 'end');
          markDirty();
        }
        find(1);
      }
      function replaceAll() {
        const q = findIn.value;
        if (!q) return;
        const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        let n = 0;
        ta.value = ta.value.replace(re, () => { n++; return replIn.value; });
        markDirty();
        info.textContent = n + ' replaced';
      }

      /* ---------- menus (shown in the menu bar at the top of the screen) ---------- */
      const buildMenus = () => [
        { label: 'File', items: [
          { label: 'New window', icon: '🆕', action: () => F.apps.launch('notepad') },
          { label: 'Open…', icon: '📂', shortcut: 'Ctrl+O', action: () => openDialog() },
          { label: 'Save', icon: '💾', shortcut: 'Ctrl+S', action: () => save() },
          { label: 'Save as…', icon: '📥', shortcut: 'Ctrl+Shift+S', action: () => saveAs() },
          { separator: true },
          { label: 'Close', icon: '✕', action: () => win.close() },
        ] },
        { label: 'Edit', items: [
          { label: 'Undo', icon: '↩️', shortcut: 'Ctrl+Z', action: () => { ta.focus(); document.execCommand('undo'); } },
          { label: 'Redo', icon: '↪️', shortcut: 'Ctrl+Y', action: () => { ta.focus(); document.execCommand('redo'); } },
          { separator: true },
          { label: 'Find…', icon: '🔍', shortcut: 'Ctrl+F', action: () => openFind(false) },
          { label: 'Replace…', icon: '🔁', shortcut: 'Ctrl+H', action: () => openFind(true) },
          { separator: true },
          { label: 'Select all', icon: '▣', shortcut: 'Ctrl+A', action: () => { ta.focus(); ta.select(); } },
          { label: 'Insert date & time', icon: '🕐', shortcut: 'F5', action: () => insertDate() },
        ] },
        { label: 'View', items: [
          { label: (st.wrap ? '✓ ' : '') + 'Word wrap', icon: '↩', action: () => setWrap(!st.wrap) },
          { separator: true },
          { label: 'Zoom in', icon: '➕', action: () => zoom(1) },
          { label: 'Zoom out', icon: '➖', action: () => zoom(-1) },
          { label: 'Reset zoom', icon: '⟲', action: () => { st.size = 14; applyFont(); } },
        ] },
      ];
      win.setMenus(buildMenus());
      win.on('focus', () => win.setMenus(buildMenus()));

      function zoom(d) { st.size = Math.max(8, Math.min(40, st.size + d * 2)); applyFont(); }
      function insertDate() {
        ta.focus();
        const s = new Date().toLocaleString();
        ta.setRangeText(s, ta.selectionStart, ta.selectionEnd, 'end');
        markDirty();
      }

      /* ---------- events ---------- */
      ta.addEventListener('input', markDirty);
      ['keyup', 'click', 'select'].forEach((ev) => ta.addEventListener(ev, updateStatus));
      ta.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          ta.setRangeText('\t', ta.selectionStart, ta.selectionEnd, 'end');
          markDirty();
        } else if (e.key === 'F5') { e.preventDefault(); insertDate(); }
      });
      findIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); find(e.shiftKey ? -1 : 1); }
        else if (e.key === 'Escape') closeFind();
      });
      replIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(); } else if (e.key === 'Escape') closeFind(); });

      root.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (!mod) return;
        const k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); e.shiftKey ? saveAs() : save(); }
        else if (k === 'o') { e.preventDefault(); openDialog(); }
        else if (k === 'f') { e.preventDefault(); openFind(false); }
        else if (k === 'h') { e.preventDefault(); openFind(true); }
        else if (k === 'n') { e.preventDefault(); F.apps.launch('notepad'); }
      });

      win.beforeClose = confirmDiscard;
      win.api = { handleArgs: () => {} };

      setWrap(true);
      applyFont();
      updateTitle();
      if (args && args.path) loadPath(args.path);
      setTimeout(() => ta.focus(), 60);
    },
  });
})();
