/* ==========================================================
   FInix kernel — Shell: menu bar, dock, Launchpad, desktop icons, clock
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const $ = (s) => document.querySelector(s);

  const dsel = new Set(); // selected desktop icon paths
  let desk, mbApp, mbMenus, dockBar, lp, lpSearch, lpGrid, lpFiles;

  // Default pinned dock apps, in order. Apps that are not installed are skipped.
  // The user's own dock (order and pins) is kept in settings as 'dock'; null means this default list.
  const PINNED = ['explorer', 'write', 'code', 'notepad', 'calculator', 'imageviewer', 'photopea', 'webapps', 'settings'];
  const pinnedList = () => { const s = F.settings.get('dock'); return Array.isArray(s) ? s.slice() : PINNED.slice(); };
  const isPinned = (id) => pinnedList().includes(id);
  const appName = (id) => (F.apps.get(id) || { name: id }).name;

  // Gradient "app tile" colours (like macOS app icons)
  const TILE = {
    launchpad: ['#8e8e93', '#48484a'], explorer: ['#64d2ff', '#0a84ff'], write: ['#6ea8ff', '#2d5fd6'],
    code: ['#4a4a55', '#17171c'], notepad: ['#fff09a', '#f5b400'], calculator: ['#4b4b52', '#1c1c1f'],
    imageviewer: ['#ffb38a', '#ff5e7e'], photopea: ['#86f0ac', '#14a06a'], webapps: ['#c39bff', '#7a3ef0'],
    settings: ['#b4b4bc', '#63636b'], trash: ['#d5d9e2', '#8a919e'],
  };
  const FALLBACK = [['#ff9ff3', '#c44dff'], ['#7bd3ff', '#3b6cff'], ['#ffd28a', '#ff8a3d'], ['#9effd9', '#1fbf8f']];
  function tileGrad(id) {
    let c = TILE[id];
    if (!c) {
      let h = 0;
      for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      c = FALLBACK[h % FALLBACK.length];
    }
    return `linear-gradient(165deg, ${c[0]}, ${c[1]})`;
  }

  /* ================= Desktop ================= */
  async function renderDesktop() {
    const items = await F.vfs.list('/Desktop');
    [...dsel].forEach((p) => { if (!items.some((n) => n.path === p)) dsel.delete(p); });
    desk.replaceChildren(...items.map((n) =>
      el('div', { class: 'dicon' + (dsel.has(n.path) ? ' selected' : ''), dataset: { path: n.path }, title: F.util.displayName(n), draggable: 'true' },
        el('div', { class: 'icon', text: F.util.iconFor(n) }),
        el('div', { class: 'label', text: F.util.displayName(n) }))));
  }

  function markSel() {
    desk.querySelectorAll('.dicon').forEach((d) => d.classList.toggle('selected', dsel.has(d.dataset.path)));
  }

  async function newOnDesktop(kind) {
    const p = kind === 'folder' ? await F.fsops.newFolder('/Desktop') : await F.fsops.newFile('/Desktop');
    if (p) { await renderDesktop(); dsel.clear(); dsel.add(p); markSel(); }
  }

  function deskMenu() {
    return [
      { label: 'New', icon: '✨', children: [
        { label: 'Folder', icon: '📁', action: () => newOnDesktop('folder') },
        { label: 'Text document', icon: '📄', action: () => newOnDesktop('file') },
      ] },
      { label: 'Paste', icon: '📋', disabled: !F.fsops.clipboard, action: () => F.fsops.paste('/Desktop') },
      { label: 'Upload files…', icon: '⬆️', action: () => F.fsops.upload('/Desktop') },
      { separator: true },
      { label: 'Refresh', icon: '⟳', action: renderDesktop },
      { label: 'Open Explorer', icon: '📁', action: () => F.apps.launch('explorer', { path: '/Desktop' }) },
      { separator: true },
      { label: 'Change Wallpaper…', icon: '🖼️', action: () => F.apps.launch('settings') },
    ];
  }

  function iconMenu() {
    const paths = [...dsel];
    const single = paths.length === 1;
    return [
      { label: 'Open', icon: '↗️', action: () => paths.forEach((p) => F.apps.openFile(p)) },
      { label: 'Quick Look', icon: '👁️', shortcut: 'Space', disabled: !single, action: () => F.quicklook.open(paths[0]) },
      { separator: true },
      { label: 'Cut', icon: '✂️', shortcut: 'Ctrl+X', action: () => F.fsops.copy(paths, 'cut') },
      { label: 'Copy', icon: '📄', shortcut: 'Ctrl+C', action: () => F.fsops.copy(paths, 'copy') },
      { label: 'Rename', icon: '✏️', shortcut: 'F2', disabled: !single, action: () => F.fsops.rename(paths[0]) },
      { label: 'Get Info', icon: 'ℹ️', shortcut: 'Ctrl+I', disabled: !single, action: () => F.fsops.getInfo(paths[0]) },
      { separator: true },
      { label: 'Move to Trash', icon: '🗑️', shortcut: 'Del', danger: true, action: () => F.fsops.trash(paths) },
    ];
  }

  function wireDesktop() {
    desk.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.dicon') && dsel.size) { dsel.clear(); markSel(); }
      F.wm.blurAll();
    });
    desk.addEventListener('click', (e) => {
      const ic = e.target.closest('.dicon');
      if (!ic) return;
      const p = ic.dataset.path;
      if (e.ctrlKey || e.metaKey) { dsel.has(p) ? dsel.delete(p) : dsel.add(p); }
      else { dsel.clear(); dsel.add(p); }
      markSel();
    });
    desk.addEventListener('dblclick', (e) => {
      const ic = e.target.closest('.dicon');
      if (ic) F.apps.openFile(ic.dataset.path);
    });
    desk.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const ic = e.target.closest('.dicon');
      if (ic) {
        if (!dsel.has(ic.dataset.path)) { dsel.clear(); dsel.add(ic.dataset.path); markSel(); }
        F.ui.contextMenu(e.clientX, e.clientY, iconMenu());
      } else {
        dsel.clear(); markSel();
        F.ui.contextMenu(e.clientX, e.clientY, deskMenu());
      }
    });

    // drag icons out (to Explorer folders) and drop files in
    desk.addEventListener('dragstart', (e) => {
      const ic = e.target.closest('.dicon');
      if (!ic) { e.preventDefault(); return; }
      if (!dsel.has(ic.dataset.path)) { dsel.clear(); dsel.add(ic.dataset.path); markSel(); }
      e.dataTransfer.setData('application/x-finix-paths', JSON.stringify([...dsel]));
      e.dataTransfer.effectAllowed = 'copyMove';
    });
    desk.addEventListener('dragover', (e) => { e.preventDefault(); desk.classList.add('drop-hover'); });
    desk.addEventListener('dragleave', (e) => { if (e.target === desk) desk.classList.remove('drop-hover'); });
    desk.addEventListener('drop', (e) => {
      e.preventDefault();
      desk.classList.remove('drop-hover');
      F.fsops.handleDrop(e.dataTransfer, '/Desktop');
    });

    // keyboard shortcuts for desktop icons (only when no window has focus)
    document.addEventListener('keydown', (e) => {
      if (F.lock.isLocked() || F.wm.focused() || !dsel.size || F.quicklook.isOpen()) return;
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (document.querySelector('.modal-backdrop')) return;
      const mod = e.ctrlKey || e.metaKey;
      const paths = [...dsel];
      if (e.key === 'Delete') F.fsops.trash(paths);
      else if (e.key === 'F2' && paths.length === 1) F.fsops.rename(paths[0]);
      else if (e.key === 'Enter') paths.forEach((p) => F.apps.openFile(p));
      else if (e.key === ' ' && paths.length === 1) F.quicklook.open(paths[0]);
      else if (mod && e.key.toLowerCase() === 'c') F.fsops.copy(paths, 'copy');
      else if (mod && e.key.toLowerCase() === 'x') F.fsops.copy(paths, 'cut');
      else if (mod && e.key.toLowerCase() === 'v') F.fsops.paste('/Desktop');
      else if (mod && e.key.toLowerCase() === 'i' && paths.length === 1) F.fsops.getInfo(paths[0]);
      else return;
      e.preventDefault();
    });
  }

  /* ================= Menu bar ================= */
  function sysMenu() {
    return [
      { label: 'About FInix', icon: 'ℹ️', action: () => F.apps.launch('settings') },
      { label: 'System Settings…', icon: '⚙️', action: () => F.apps.launch('settings') },
      { separator: true },
      { label: 'Lock Screen', icon: '🔒', shortcut: 'Ctrl+Shift+L', action: () => F.lock.lockNow() },
      { label: 'Restart FInix', icon: '⟳', action: () => location.reload() },
    ];
  }

  function renderMenuBar() {
    const foc = F.wm.focused();
    const app = foc && foc.appId ? F.apps.get(foc.appId) : null;
    mbApp.textContent = app ? app.name : (foc ? foc.title : 'Desktop');
    const menus = foc ? foc.menus || [] : [];
    mbMenus.replaceChildren(...menus.map((m) =>
      el('button', { class: 'mb-item', text: m.label, onclick: (e) => F.ui.menuAt(e.currentTarget, m.items) })));
  }

  function wireMenuBar() {
    $('#mb-sys').addEventListener('click', (e) => F.ui.menuAt(e.currentTarget, sysMenu()));
    $('#mb-search').addEventListener('click', () => F.spotlight.toggle());
  }

  /* ================= Dock ================= */
  function activate(id) {
    const list = F.wm.list().filter((w) => w.appId === id);
    if (!list.length) { F.apps.launch(id); return; }
    const top = list.reduce((a, b) => (+b.el.style.zIndex > +a.el.style.zIndex ? b : a));
    F.wm.focus(top);
  }

  function dockMenu(e, app) {
    const open = F.wm.list().filter((w) => w.appId === app.id);
    F.ui.contextMenu(e.clientX, e.clientY - 8, [
      { label: 'Open', icon: '↗️', action: () => activate(app.id) },
      ...(!app.singleton ? [{ label: 'New window', icon: '➕', action: () => F.apps.launch(app.id) }] : []),
      { separator: true },
      isPinned(app.id)
        ? { label: 'Remove from Dock', icon: '➖', action: () => unpin(app.id) }
        : { label: 'Keep in Dock', icon: '📌', action: () => pin(app.id) },
      { separator: true },
      { label: 'Close all windows', icon: '✕', disabled: !open.length, danger: true, action: () => open.forEach((w) => w.close()) },
    ]);
  }

  // Dock editing helpers: the saved list is the source of truth; setting it re-renders the dock
  function setPinned(list) { F.settings.set('dock', list); }
  function pin(id) {
    if (isPinned(id)) return;
    setPinned([...pinnedList(), id]);
    F.ui.toast(`Kept ${appName(id)} in the Dock`);
  }
  function unpin(id) {
    setPinned(pinnedList().filter((x) => x !== id));
    F.ui.toast(`Removed ${appName(id)} from the Dock`);
  }
  // move the dragged icon to the slot under the pointer, by moving its DOM node (no re-render during a drag)
  function placeDragged(item, x) {
    const others = [...dockBar.querySelectorAll('.dock-item[data-pin]')].filter((n) => n !== item);
    if (!others.length) return;
    const before = others.find((n) => { const r = n.getBoundingClientRect(); return x < r.left + r.width / 2; });
    if (before) { if (before.previousElementSibling !== item) before.before(item); }
    else { const last = others[others.length - 1]; if (last.nextElementSibling !== item) last.after(item); }
  }

  function dockItem(id, name, icon, opts) {
    const running = F.wm.list().some((w) => w.appId === id);
    const tile = el('span', { class: 'dock-tile', style: { background: tileGrad(id) }, text: icon });
    const b = el('button', {
      class: 'dock-item', title: name, dataset: { app: id, ...(opts.pin ? { pin: '1' } : {}) },
      onclick: opts.onclick,
      oncontextmenu: opts.onmenu ? (e) => { e.preventDefault(); opts.onmenu(e); } : null,
    }, tile, el('span', { class: 'dock-dot' + (running ? ' on' : '') }));
    return b;
  }

  function renderDock() {
    const runningIds = [...new Set(F.wm.list().map((w) => w.appId).filter(Boolean))];
    const items = [];
    items.push(dockItem('launchpad', 'Launchpad', '▦', { onclick: () => openLaunchpad() }));
    const pinned = pinnedList();
    pinned.forEach((id) => {
      const app = F.apps.get(id);
      if (app) items.push(dockItem(id, app.name, app.icon, { pin: true, onclick: () => activate(id), onmenu: (e) => dockMenu(e, app) }));
    });
    const extra = runningIds.filter((id) => !pinned.includes(id) && id !== 'launchpad' && F.apps.get(id));
    if (extra.length) {
      items.push(el('span', { class: 'dock-sep' }));
      extra.forEach((id) => {
        const app = F.apps.get(id);
        items.push(dockItem(id, app.name, app.icon, { onclick: () => activate(id), onmenu: (e) => dockMenu(e, app) }));
      });
    }
    items.push(el('span', { class: 'dock-sep' }));
    items.push(dockItem('trash', 'Trash', '🗑️', { onclick: () => F.apps.launch('explorer', { path: '/Trash' }) }));
    dockBar.replaceChildren(...items);
    magnify(lastPointerX);
  }

  // Dock magnification: icons grow under the pointer, like the macOS dock.
  let lastPointerX = null;
  function magnify(x) {
    dockBar.querySelectorAll('.dock-item').forEach((it) => {
      const tile = it.querySelector('.dock-tile');
      let s = 1;
      if (x != null) {
        const r = it.getBoundingClientRect();
        s = 1 + 0.6 * Math.max(0, 1 - Math.abs(x - (r.left + r.width / 2)) / 110);
      }
      tile.style.transform = `scale(${s.toFixed(3)})`;
      it.style.width = (56 * s).toFixed(1) + 'px';
    });
  }
  function wireDock() {
    dockBar.addEventListener('pointermove', (e) => { lastPointerX = e.clientX; magnify(e.clientX); });
    dockBar.addEventListener('pointerleave', () => { lastPointerX = null; magnify(null); });

    // Dock editing: drag a pinned icon sideways to reorder it; drag it well above the dock to remove it
    let dragged = false;   // true from the first movement of a drag until the click that would follow it
    dockBar.addEventListener('pointerdown', (e) => {
      const item = e.target.closest('.dock-item[data-pin]');
      if (!item || e.button !== 0 || F.lock.isLocked()) return;
      const id = item.dataset.app;
      const sx = e.clientX, sy = e.clientY;
      let started = false, removing = false;
      dragged = false;
      const move = (ev) => {
        if (!started) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          started = true;
          dragged = true;
          item.classList.add('dock-dragging');
          document.body.classList.add('dock-editing');
        }
        removing = ev.clientY < dockBar.getBoundingClientRect().top - 40;
        item.classList.toggle('removing', removing);
        if (!removing) placeDragged(item, ev.clientX);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        setTimeout(() => { dragged = false; }, 0);
        if (!started) return;
        item.classList.remove('dock-dragging', 'removing');
        document.body.classList.remove('dock-editing');
        if (removing) { unpin(id); return; }
        const shown = [...dockBar.querySelectorAll('.dock-item[data-pin]')].map((n) => n.dataset.app);
        const next = [...shown, ...pinnedList().filter((x) => !shown.includes(x))];   // keep pinned apps that are not installed
        if (next.join() !== pinnedList().join()) setPinned(next);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
    // a drag must not also open the app under the pointer
    dockBar.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); } }, true);

    // right-click the empty part of the dock to reset it
    dockBar.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.dock-item')) return;   // icons have their own menus
      e.preventDefault();
      const isDefault = JSON.stringify(pinnedList()) === JSON.stringify(PINNED);
      F.ui.contextMenu(e.clientX, e.clientY - 8, [
        { label: 'Reset Dock to default', icon: '↺', disabled: isDefault,
          action: () => { setPinned(null); F.ui.toast('Dock reset to the default apps'); } },
      ]);
    });
  }

  /* ================= Launchpad ================= */
  const lpOpen = () => lp.classList.contains('open');

  function openLaunchpad() {
    if (F.lock.isLocked()) return;
    lp.classList.add('open');
    lpSearch.value = '';
    lpFiles.replaceChildren();
    renderLaunchpad('');
    setTimeout(() => lpSearch.focus(), 40);
  }
  function closeLaunchpad() { lp.classList.remove('open'); }

  // right-click an app in Launchpad to add or remove it from the dock
  function lpMenu(e, a) {
    F.ui.contextMenu(e.clientX, e.clientY, [
      { label: 'Open', icon: '↗️', action: () => { closeLaunchpad(); F.apps.launch(a.id); } },
      { separator: true },
      isPinned(a.id)
        ? { label: 'Remove from Dock', icon: '➖', action: () => unpin(a.id) }
        : { label: 'Add to Dock', icon: '📌', action: () => pin(a.id) },
    ]);
  }

  function renderLaunchpad(q) {
    q = q.toLowerCase();
    const apps = F.apps.list().filter((a) => !q || a.name.toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q));
    lpGrid.replaceChildren(...apps.map((a) =>
      el('button', { class: 'lp-app', title: a.description || a.name, onclick: () => { closeLaunchpad(); F.apps.launch(a.id); },
        oncontextmenu: (e) => { e.preventDefault(); lpMenu(e, a); } },
        el('span', { class: 'lp-tile', style: { background: tileGrad(a.id) }, text: a.icon }),
        el('span', { class: 'lp-name', text: a.name }))));
    if (!apps.length) lpGrid.append(el('div', { class: 'lp-none', text: 'No apps match your search' }));
  }

  let searchTimer;
  function searchFiles(q) {
    clearTimeout(searchTimer);
    if (!q) { lpFiles.replaceChildren(); return; }
    searchTimer = setTimeout(async () => {
      const res = await F.vfs.search(q, { limit: 8 });
      if (lpSearch.value.trim() !== q) return;
      lpFiles.replaceChildren(
        ...(res.length ? [el('div', { class: 'lp-title', text: 'Files' })] : []),
        ...res.map((n) => el('button', { class: 'lp-file', onclick: () => { closeLaunchpad(); F.apps.openFile(n.path); } },
          el('span', { class: 'lp-fi', text: F.util.iconFor(n) }),
          el('span', { class: 'lp-fn', text: F.util.displayName(n) }),
          el('span', { class: 'lp-fp', text: F.vfs.dirname(n.path) }))));
    }, 120);
  }

  function wireLaunchpad() {
    lp.addEventListener('pointerdown', (e) => { if (e.target === lp) closeLaunchpad(); });
    lpSearch.addEventListener('input', () => {
      const q = lpSearch.value.trim();
      renderLaunchpad(q);
      searchFiles(q);
    });
    lpSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = lpGrid.querySelector('.lp-app') || lpFiles.querySelector('.lp-file');
        if (first) first.click();
      } else if (e.key === 'Escape') closeLaunchpad();
    });
  }

  /* ================= Clock ================= */
  function tick() {
    const d = new Date();
    const h24 = F.settings.get('clock24');
    const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: !h24 });
    const dt = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    const te = $('#clock-time'), de = $('#clock-date');
    if (te.textContent !== t) te.textContent = t;
    if (de.textContent !== dt) de.textContent = dt;
  }

  /* ================= init ================= */
  function init() {
    desk = $('#desktop');
    mbApp = $('#mb-app');
    mbMenus = $('#mb-menus');
    dockBar = $('#dock-bar');
    lp = $('#launchpad');
    F.events.on('apps:change', () => { if (lpOpen()) renderLaunchpad(lpSearch.value); });
    lpSearch = $('#lp-search');
    lpGrid = $('#lp-grid');
    lpFiles = $('#lp-files');

    wireDesktop();
    wireMenuBar();
    wireDock();
    wireLaunchpad();

    // keyboard: Ctrl+Space = Spotlight, Ctrl+Shift+L = lock, Escape closes Launchpad
    document.addEventListener('keydown', (e) => {
      if (F.lock.isLocked()) return;
      if (e.key === 'Escape' && lpOpen()) { closeLaunchpad(); return; }
      if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
        e.preventDefault();
        F.spotlight.toggle();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        F.lock.lockNow();
      }
    });

    // keep the OS chrome free of the browser's own right-click menu
    document.addEventListener('contextmenu', (e) => {
      if (!e.target.closest('textarea, input, [contenteditable="true"], .native-menu')) e.preventDefault();
    });

    F.events.on('wm:update', () => { renderMenuBar(); renderDock(); });
    F.events.on('settings:change', () => { tick(); renderDock(); });
    F.events.on('fs:change', (e) => { if (e.dirs.includes('/Desktop')) renderDesktop(); });

    tick();
    setInterval(tick, 1000);
    renderDesktop();
    renderMenuBar();
    renderDock();
  }

  F.shell = { init, renderDesktop, openLaunchpad, closeLaunchpad, activate };
})();
