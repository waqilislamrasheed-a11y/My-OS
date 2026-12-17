/* ==========================================================
   FInix app — File Explorer
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const vfs = F.vfs, ops = F.fsops, ui = F.ui;

  const PLACES = [
    { name: 'This PC', path: '/', icon: '💻' },
    { name: 'Desktop', path: '/Desktop', icon: '🖥️' },
    { name: 'Documents', path: '/Documents', icon: '📄' },
    { name: 'Pictures', path: '/Pictures', icon: '🖼️' },
    { name: 'Music', path: '/Music', icon: '🎵' },
    { name: 'Videos', path: '/Videos', icon: '🎬' },
    { name: 'Downloads', path: '/Downloads', icon: '⬇️' },
    { name: 'Trash', path: '/Trash', icon: '🗑️' },
  ];

  function kindOf(n) {
    if (n.type === 'dir') return 'Folder';
    if (n.name.endsWith('.app')) return 'Shortcut';
    const e = F.util.extOf(n.name);
    return e ? e.toUpperCase() + ' file' : 'File';
  }

  F.apps.register({
    id: 'explorer', name: 'File Explorer', icon: '📁', description: 'Browse and manage your files',
    width: 920, height: 590, minWidth: 560, minHeight: 360,

    init(win, args) {
      const state = {
        cwd: '/Documents', history: [], hi: -1,
        items: [], sel: new Set(), anchor: null, filter: '',
        view: (() => { try { return localStorage.getItem('finix.explorer.view') || 'grid'; } catch (e) { return 'grid'; } })(),
      };

      /* ---------- DOM ---------- */
      const iconBtn = (text, title, fn) => el('button', { class: 'icon-btn', title, text, onclick: fn });
      const btnBack = iconBtn('←', 'Back (Alt+Left)', () => goBack());
      const btnFwd = iconBtn('→', 'Forward (Alt+Right)', () => goFwd());
      const btnUp = iconBtn('↑', 'Up (Backspace)', () => goUp());
      const btnRefresh = iconBtn('⟳', 'Refresh (F5)', () => refresh());
      const pathIn = el('input', { class: 'input exp-path', spellcheck: 'false', 'aria-label': 'Path' });
      const searchIn = el('input', { class: 'input exp-search', type: 'text', placeholder: 'Filter this folder', spellcheck: 'false' });

      const cmd = (icon, label, fn) => el('button', { class: 'cmd', onclick: fn }, el('span', { class: 'ci', text: icon }), label);
      const cNew = cmd('➕', 'New', () => ui.menuAt(cNew, newMenu()));
      const cUpload = cmd('⬆️', 'Upload', () => ops.upload(state.cwd));
      const cCut = cmd('✂️', 'Cut', () => doCopy('cut'));
      const cCopy = cmd('📄', 'Copy', () => doCopy('copy'));
      const cPaste = cmd('📋', 'Paste', () => doPaste());
      const cRename = cmd('✏️', 'Rename', () => doRename());
      const cDelete = cmd('🗑️', 'Delete', () => doDelete(false));
      const cRestore = cmd('♻️', 'Restore', () => doRestore());
      const cEmpty = cmd('🧹', 'Empty Trash', () => ops.emptyTrash());
      const cView = cmd('☰', 'View', () => { state.view = state.view === 'grid' ? 'list' : 'grid'; try { localStorage.setItem('finix.explorer.view', state.view); } catch (e) { /* ignore */ } render(); });

      const cmdbar = el('div', { class: 'exp-cmd' },
        cNew, cUpload, el('div', { class: 'sep-v' }), cCut, cCopy, cPaste, cRename, cDelete, cRestore, cEmpty,
        el('div', { style: { flex: '1' } }), cView);

      const side = el('div', { class: 'exp-side' }, PLACES.map((p) =>
        el('div', { class: 'exp-place', dataset: { path: p.path }, onclick: () => navigate(p.path) },
          el('span', { class: 'pi', text: p.icon }), el('span', { text: p.name }))));

      const content = el('div', { class: 'exp-content grid', tabindex: '-1' });
      const status = el('div', { class: 'exp-status' }, el('span', { class: 'st-left' }), el('span', { class: 'st-right' }));
      const root = el('div', { class: 'exp', tabindex: '0' },
        el('div', { class: 'exp-nav' }, btnBack, btnFwd, btnUp, btnRefresh, pathIn, searchIn),
        cmdbar,
        el('div', { class: 'exp-body' }, side, content),
        status);
      win.body.append(root);

      const head = () => el('div', { class: 'exp-head' },
        el('span'), el('span', { text: 'Name' }), el('span', { text: 'Date modified' }), el('span', { text: 'Type' }), el('span', { text: 'Size' }));

      /* ---------- helpers ---------- */
      const sel = () => [...state.sel];
      const visible = () => state.items.filter((n) => !state.filter || n.name.toLowerCase().includes(state.filter));
      const visiblePaths = () => visible().map((n) => n.path);
      const inTrash = () => ops.inTrash(state.cwd);
      const isCut = (p) => !!(ops.clipboard && ops.clipboard.mode === 'cut' && ops.clipboard.paths.includes(p));

      function newMenu() {
        return [
          { label: 'Folder', icon: '📁', action: () => doNew('folder') },
          { label: 'Text document', icon: '📄', action: () => doNew('file') },
        ];
      }

      function itemEl(n) {
        return el('div', {
          class: 'exp-item' + (state.sel.has(n.path) ? ' selected' : '') + (isCut(n.path) ? ' cut' : ''),
          dataset: { path: n.path }, draggable: 'true', title: F.util.displayName(n),
        },
          el('div', { class: 'icon', text: F.util.iconFor(n) }),
          el('div', { class: 'name', text: F.util.displayName(n) }),
          el('div', { class: 'meta mod', text: F.util.formatDate(n.modified) }),
          el('div', { class: 'meta kind', text: kindOf(n) }),
          el('div', { class: 'meta size', text: n.type === 'dir' ? '' : F.util.formatSize(n.size) }));
      }

      function render() {
        const list = visible();
        content.className = 'exp-content ' + state.view;
        content.replaceChildren();
        if (state.view === 'list') content.append(head());
        if (!list.length) content.append(el('div', { class: 'exp-empty', text: state.filter ? 'No matches' : (inTrash() ? 'Trash is empty' : 'This folder is empty') }));
        list.forEach((n) => content.append(itemEl(n)));
        cView.firstChild.textContent = state.view === 'grid' ? '☰' : '▦';
        updateUi();
      }

      function updateSelectionClasses() {
        content.querySelectorAll('.exp-item').forEach((d) => d.classList.toggle('selected', state.sel.has(d.dataset.path)));
        updateUi();
      }

      function setSel(paths) {
        state.sel = new Set(paths);
        updateSelectionClasses();
      }

      function updateUi() {
        const n = state.sel.size;
        const trash = inTrash();
        btnBack.disabled = state.hi <= 0;
        btnFwd.disabled = state.hi >= state.history.length - 1;
        btnUp.disabled = state.cwd === '/';
        cNew.classList.toggle('hidden', trash);
        cUpload.classList.toggle('hidden', trash);
        cCut.classList.toggle('hidden', trash);
        cCopy.classList.toggle('hidden', trash);
        cPaste.classList.toggle('hidden', trash);
        cRename.classList.toggle('hidden', trash);
        cRestore.classList.toggle('hidden', !trash);
        cEmpty.classList.toggle('hidden', !trash);
        cCut.disabled = cCopy.disabled = n === 0;
        cRename.disabled = n !== 1;
        cDelete.disabled = n === 0;
        cRestore.disabled = n === 0;
        cPaste.disabled = !ops.clipboard;
        side.querySelectorAll('.exp-place').forEach((p) => {
          const pp = p.dataset.path;
          p.classList.toggle('active', pp === '/' ? state.cwd === '/' : (state.cwd === pp || state.cwd.startsWith(pp + '/')));
        });
        const total = visible().length;
        const selSize = state.items.filter((x) => state.sel.has(x.path) && x.type === 'file').reduce((a, x) => a + (x.size || 0), 0);
        status.querySelector('.st-left').textContent = `${total} item${total === 1 ? '' : 's'}` + (n ? ` · ${n} selected` + (selSize ? ` (${F.util.formatSize(selSize)})` : '') : '');
        status.querySelector('.st-right').textContent = state.view === 'grid' ? 'Icons view' : 'List view';
      }

      /* ---------- navigation ---------- */
      async function navigate(path, push = true) {
        path = vfs.norm(path);
        const n = await vfs.stat(path);
        if (!n || n.type !== 'dir') {
          ui.toast('Folder not found: ' + path, { type: 'error' });
          pathIn.value = state.cwd;
          return;
        }
        state.cwd = path;
        if (push) {
          state.history = state.history.slice(0, state.hi + 1);
          state.history.push(path);
          state.hi = state.history.length - 1;
        }
        state.sel.clear();
        state.filter = '';
        searchIn.value = '';
        state.items = await vfs.list(path);
        pathIn.value = path;
        win.setTitle(path === '/' ? 'This PC' : n.name);
        render();
        content.scrollTop = 0;
      }
      const goBack = () => { if (state.hi > 0) { state.hi--; navigate(state.history[state.hi], false); } };
      const goFwd = () => { if (state.hi < state.history.length - 1) { state.hi++; navigate(state.history[state.hi], false); } };
      const goUp = () => { if (state.cwd !== '/') navigate(vfs.dirname(state.cwd)); };

      async function refresh() {
        let p = state.cwd;
        while (p !== '/' && !(await vfs.stat(p))) p = vfs.dirname(p);
        if (p !== state.cwd) return navigate(p);
        state.items = await vfs.list(p);
        state.sel = new Set([...state.sel].filter((x) => state.items.some((i) => i.path === x)));
        render();
      }

      /* ---------- actions ---------- */
      function openItem(path) {
        const n = state.items.find((x) => x.path === path);
        if (!n) return;
        if (inTrash()) { ui.toast('Restore this item from Trash to open it'); return; }
        if (n.type === 'dir') navigate(n.path); else F.apps.openFile(n.path);
      }
      function openSelected() { sel().forEach(openItem); }

      async function doNew(kind) {
        const p = kind === 'folder' ? await ops.newFolder(state.cwd) : await ops.newFile(state.cwd);
        if (p) { await refresh(); setSel([p]); state.anchor = p; }
      }
      async function doRename() {
        if (state.sel.size !== 1 || inTrash()) return;
        const p = await ops.rename(sel()[0]);
        if (p) { await refresh(); setSel([p]); }
      }
      async function doDelete(permanent) {
        const ps = sel();
        if (!ps.length) return;
        if (inTrash() || permanent) await ops.deletePermanently(ps); else await ops.trash(ps);
      }
      async function doRestore() { const ps = sel(); if (ps.length) await ops.restore(ps); }
      function doCopy(mode) {
        if (inTrash() || !state.sel.size) return;
        ops.copy(sel(), mode);
        ui.toast(mode === 'cut' ? 'Cut — paste somewhere to move' : 'Copied');
      }
      async function doPaste() { if (!inTrash()) await ops.paste(state.cwd); }

      /* ---------- menus ---------- */
      // "Open with ▸" submenu, shown only for a single file that some app can open
      function openWithItems() {
        if (state.sel.size !== 1) return [];
        const n = state.items.find((x) => x.path === sel()[0]);
        if (!n || n.type !== 'file' || n.name.endsWith('.app')) return [];
        const apps = F.apps.appsFor(vfs.ext(n.path));
        if (!apps.length) return [];
        return [{
          label: 'Open with', icon: '📂',
          children: apps.map((a) => ({ label: a.name, icon: a.icon, action: () => F.apps.openWith(n.path, a.id) })),
        }];
      }

      function itemMenu() {
        const single = state.sel.size === 1;
        if (inTrash()) {
          return [
            { label: 'Restore', icon: '♻️', action: doRestore },
            { separator: true },
            { label: 'Delete permanently', icon: '🗑️', danger: true, action: () => doDelete(true) },
          ];
        }
        return [
          { label: 'Open', icon: '↗️', shortcut: 'Enter', action: openSelected },
          { label: 'Quick Look', icon: '👁️', shortcut: 'Space', disabled: state.sel.size !== 1, action: () => F.quicklook.open([...state.sel][0]) },
          ...openWithItems(),
          { separator: true },
          { label: 'Cut', icon: '✂️', shortcut: 'Ctrl+X', action: () => doCopy('cut') },
          { label: 'Copy', icon: '📄', shortcut: 'Ctrl+C', action: () => doCopy('copy') },
          { label: 'Rename', icon: '✏️', shortcut: 'F2', disabled: !single, action: doRename },
          { label: 'Get Info', icon: 'ℹ️', shortcut: 'Ctrl+I', disabled: !single, action: () => F.fsops.getInfo([...state.sel][0]) },
          { separator: true },
          { label: 'Delete', icon: '🗑️', shortcut: 'Del', danger: true, action: () => doDelete(false) },
        ];
      }
      function bgMenu() {
        if (inTrash()) {
          return [{ label: 'Empty Trash', icon: '🧹', danger: true, action: () => ops.emptyTrash() }, { label: 'Refresh', icon: '⟳', action: refresh }];
        }
        return [
          { label: 'New', icon: '✨', children: newMenu() },
          { label: 'Paste', icon: '📋', shortcut: 'Ctrl+V', disabled: !ops.clipboard, action: doPaste },
          { label: 'Upload files…', icon: '⬆️', action: () => ops.upload(state.cwd) },
          { separator: true },
          { label: state.view === 'grid' ? 'Switch to list view' : 'Switch to icon view', icon: '☰', action: () => cView.click() },
          { label: 'Refresh', icon: '⟳', shortcut: 'F5', action: refresh },
        ];
      }

      /* ---------- events ---------- */
      content.addEventListener('click', (e) => {
        const it = e.target.closest('.exp-item');
        if (!it) { if (!e.target.closest('.exp-head')) setSel([]); return; }
        const p = it.dataset.path;
        if (e.shiftKey && state.anchor) {
          const vis = visiblePaths();
          const a = vis.indexOf(state.anchor), b = vis.indexOf(p);
          if (a >= 0 && b >= 0) { const [lo, hi] = a < b ? [a, b] : [b, a]; setSel(vis.slice(lo, hi + 1)); return; }
        }
        if (e.ctrlKey || e.metaKey) {
          const s = new Set(state.sel);
          s.has(p) ? s.delete(p) : s.add(p);
          state.anchor = p;
          setSel([...s]);
        } else {
          state.anchor = p;
          setSel([p]);
        }
      });
      content.addEventListener('dblclick', (e) => {
        const it = e.target.closest('.exp-item');
        if (it) openItem(it.dataset.path);
      });
      content.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const it = e.target.closest('.exp-item');
        if (it) {
          if (!state.sel.has(it.dataset.path)) setSel([it.dataset.path]);
          ui.contextMenu(e.clientX, e.clientY, itemMenu());
        } else {
          setSel([]);
          ui.contextMenu(e.clientX, e.clientY, bgMenu());
        }
      });
      content.addEventListener('pointerdown', () => { if (document.activeElement !== root) root.focus(); });

      searchIn.addEventListener('input', () => { state.filter = searchIn.value.trim().toLowerCase(); render(); });
      pathIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { navigate(pathIn.value); root.focus(); }
        else if (e.key === 'Escape') { pathIn.value = state.cwd; root.focus(); }
      });
      pathIn.addEventListener('focus', () => pathIn.select());

      // drag & drop (move inside FInix, or import real files from the computer)
      content.addEventListener('dragstart', (e) => {
        const it = e.target.closest('.exp-item');
        if (!it || inTrash()) { e.preventDefault(); return; }
        if (!state.sel.has(it.dataset.path)) setSel([it.dataset.path]);
        e.dataTransfer.setData('application/x-finix-paths', JSON.stringify(sel()));
        e.dataTransfer.effectAllowed = 'copyMove';
      });
      function dropTarget(e) {
        const it = e.target.closest('.exp-item');
        if (it) {
          const n = state.items.find((x) => x.path === it.dataset.path);
          if (n && n.type === 'dir') return { dir: n.path, el: it };
        }
        const pl = e.target.closest('.exp-place');
        if (pl) return { dir: pl.dataset.path, el: pl };
        if (e.target.closest('.exp-content') && !inTrash()) return { dir: state.cwd, el: null };
        return null;
      }
      const clearDrop = () => root.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
      const body = root.querySelector('.exp-body');
      body.addEventListener('dragover', (e) => {
        const t = dropTarget(e);
        clearDrop();
        if (!t) return;
        e.preventDefault();
        if (t.el) t.el.classList.add('drop');
      });
      body.addEventListener('dragleave', (e) => { if (!body.contains(e.relatedTarget)) clearDrop(); });
      body.addEventListener('drop', (e) => {
        const t = dropTarget(e);
        clearDrop();
        if (!t) return;
        e.preventDefault();
        ops.handleDrop(e.dataTransfer, t.dir);
      });

      // keyboard
      root.addEventListener('keydown', (e) => {
        if (e.target === pathIn || e.target === searchIn) return;
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        let handled = true;
        if (e.key === 'Delete') doDelete(e.shiftKey);
        else if (e.key === 'F2') doRename();
        else if (e.key === 'Enter') openSelected();
        else if (e.key === ' ' && state.sel.size === 1) F.quicklook.open([...state.sel][0]);
        else if (mod && k === 'a') setSel(visiblePaths());
        else if (mod && k === 'c') doCopy('copy');
        else if (mod && k === 'x') doCopy('cut');
        else if (mod && k === 'v') doPaste();
        else if (mod && k === 'f') searchIn.focus();
        else if (e.key === 'Backspace' || (e.altKey && e.key === 'ArrowUp')) goUp();
        else if (e.altKey && e.key === 'ArrowLeft') goBack();
        else if (e.altKey && e.key === 'ArrowRight') goFwd();
        else if (e.key === 'F5') refresh();
        else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key) && !e.altKey) {
          const vis = visiblePaths();
          if (vis.length) {
            const cur = state.anchor ? vis.indexOf(state.anchor) : -1;
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
            const next = Math.max(0, Math.min(vis.length - 1, cur < 0 ? 0 : cur + step));
            state.anchor = vis[next];
            setSel([vis[next]]);
            const node = content.querySelector(`.exp-item[data-path="${CSS.escape(vis[next])}"]`);
            if (node) node.scrollIntoView({ block: 'nearest' });
          }
        } else handled = false;
        if (handled) e.preventDefault();
      });

      // react to file-system changes made anywhere in the OS
      let timer = null;
      const off1 = F.events.on('fs:change', () => { clearTimeout(timer); timer = setTimeout(refresh, 40); });
      const off2 = F.events.on('clipboard:change', () => { render(); });
      win.on('close', () => { off1(); off2(); clearTimeout(timer); });

      navigate(args && args.path ? args.path : '/Documents');
      setTimeout(() => root.focus(), 50);
    },
  });
})();
