/* ==========================================================
   FInix kernel — Window Manager
   create / focus / minimize / maximize / snap / drag / resize / close
   Windows sit below the menu bar and above the dock's reserved strip.
   Apps can give their window a menu for the menu bar:
     win.setMenus([{ label: 'File', items: [{ label, shortcut, action, disabled, separator }] }])
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  const MENUBAR_H = 26;   // keep in sync with --menubar-h in css/base.css
  const DOCK_RESERVE = 92; // room kept free at the bottom for the dock
  const wins = new Map();
  let layer, preview;
  let zTop = 10;
  let counter = 0;
  let focusedWin = null;
  let hiddenByShowDesktop = [];
  const MAX_DESKS = 4;    // desktops (spaces) the user can have
  let deskCount = 1;      // how many desktops exist
  let deskNow = 0;        // index of the desktop on screen; each window keeps its own desk index
  let flashTimer = null;

  const emit = () => F.events.emit('wm:update');
  const area = () => ({ w: window.innerWidth, h: window.innerHeight - MENUBAR_H - DOCK_RESERVE });
  // modes that fill part of the screen: halves (left/right) and quarters (tl, tr, bl, br)
  const SNAP_MODES = ['left', 'right', 'tl', 'tr', 'bl', 'br'];
  const CORNER = 8;       // px from a screen corner that counts as a quarter snap

  function boundsFor(win) {
    const a = area();
    const hw = Math.round(a.w / 2), hh = Math.round(a.h / 2);
    switch (win.mode) {
      case 'max': return { x: 0, y: 0, w: a.w, h: a.h };
      case 'left': return { x: 0, y: 0, w: hw, h: a.h };
      case 'right': return { x: hw, y: 0, w: hw, h: a.h };
      case 'tl': return { x: 0, y: 0, w: hw, h: hh };
      case 'tr': return { x: hw, y: 0, w: hw, h: hh };
      case 'bl': return { x: 0, y: hh, w: hw, h: a.h - hh };
      case 'br': return { x: hw, y: hh, w: hw, h: a.h - hh };
      default: return win.bounds;
    }
  }

  function layout(win) {
    const b = boundsFor(win);
    const s = win.el.style;
    s.left = b.x + 'px'; s.top = b.y + 'px'; s.width = b.w + 'px'; s.height = b.h + 'px';
    win.el.classList.toggle('maximized', win.mode === 'max');
    win.el.classList.toggle('snapped', SNAP_MODES.includes(win.mode));
  }

  function setMode(win, mode) {
    if (!win.resizable) return;
    win.mode = mode;
    layout(win);
    focus(win);
    emit();
  }

  function toggleMaximize(win) { setMode(win, win.mode === 'max' ? 'normal' : 'max'); }

  /* ---------- focus ---------- */
  function focus(win) {
    if (!win || !wins.has(win.id)) return;
    if (win.desk !== deskNow) switchDesk(win.desk);   // bringing a window forward also brings its desktop
    let changed = false;
    if (win.minimized) {
      win.minimized = false;
      win.el.classList.remove('minimized');
      changed = true;
    }
    win.el.style.zIndex = ++zTop;
    if (focusedWin !== win) {
      if (focusedWin) focusedWin.el.classList.remove('focused');
      focusedWin = win;
      win.el.classList.add('focused');
      changed = true;
      win.fire('focus');
    }
    if (changed) emit();
  }

  function blurAll() {
    if (focusedWin) { focusedWin.el.classList.remove('focused'); focusedWin = null; emit(); }
  }

  function focusTop() {
    let best = null;
    wins.forEach((w) => { if (w.desk === deskNow && !w.minimized && (!best || +w.el.style.zIndex > +best.el.style.zIndex)) best = w; });
    if (best) focus(best);
  }

  /* ---------- desktops (spaces) ---------- */
  // windows on other desktops are hidden with the 'off-desk' class; their apps keep running
  function applyDesk() {
    wins.forEach((w) => w.el.classList.toggle('off-desk', w.desk !== deskNow));
  }
  function flashDesk() {
    document.body.classList.add('desk-switching');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => document.body.classList.remove('desk-switching'), 260);
  }
  function switchDesk(n) {
    if (n === deskNow || n < 0 || n >= deskCount) return;
    deskNow = n;
    if (focusedWin && focusedWin.desk !== deskNow) { focusedWin.el.classList.remove('focused'); focusedWin = null; }
    applyDesk();
    flashDesk();
    focusTop();
    F.events.emit('desk:change');
    emit();
  }
  function addDesk() {
    if (deskCount >= MAX_DESKS) return false;
    deskCount++;
    switchDesk(deskCount - 1);
    F.events.emit('desk:change');
    return true;
  }
  // removing a desktop moves its windows to the desktop before it (or the first one)
  function removeDesk(n) {
    if (deskCount <= 1 || n < 0 || n >= deskCount) return false;
    wins.forEach((w) => {
      if (w.desk === n) w.desk = Math.max(0, n - 1);
      else if (w.desk > n) w.desk--;
    });
    deskCount--;
    if (deskNow > n) deskNow--;
    else if (deskNow === n) deskNow = Math.max(0, n - 1);
    if (focusedWin && focusedWin.desk !== deskNow) { focusedWin.el.classList.remove('focused'); focusedWin = null; }
    applyDesk();
    if (!focusedWin) focusTop();
    F.events.emit('desk:change');
    emit();
    return true;
  }
  function moveToDesk(win, n) {
    if (!wins.has(win.id) || n < 0 || n >= deskCount || win.desk === n) return;
    win.desk = n;
    applyDesk();
    if (focusedWin === win && win.desk !== deskNow) { win.el.classList.remove('focused'); focusedWin = null; focusTop(); }
    F.events.emit('desk:change');
    emit();
  }
  const desks = () => ({ count: deskCount, current: deskNow, max: MAX_DESKS });

  function minimize(win) {
    if (win.minimized) return;
    win.minimized = true;
    win.el.classList.add('minimized');
    if (focusedWin === win) { win.el.classList.remove('focused'); focusedWin = null; focusTop(); }
    emit();
  }

  /* ---------- close ---------- */
  // force = true skips beforeClose (used by Task Manager's Force Quit for a window stuck while closing)
  async function closeWin(win, force = false) {
    if (!wins.has(win.id) || (win.closing && !force)) return false;
    win.closing = true;
    if (!force && win.beforeClose) {
      let ok = true;
      try { ok = await win.beforeClose(); } catch (e) { console.error(e); }
      if (!wins.has(win.id)) return true;   // force-quit while this was waiting
      if (ok === false) { win.closing = false; return false; }
    }
    win.fire('close');
    win.el.classList.add('closing');
    wins.delete(win.id);
    if (focusedWin === win) { focusedWin = null; focusTop(); }
    emit();
    setTimeout(() => win.el.remove(), 200);
    return true;
  }

  /* ---------- snap (y is measured below the menu bar) ---------- */
  function snapZone(x, y) {
    const bottom = window.innerHeight - MENUBAR_H;   // screen bottom, in the same y units
    const nearTop = y <= CORNER, nearBottom = y >= bottom - CORNER;
    const nearLeft = x <= CORNER, nearRight = x >= window.innerWidth - CORNER - 1;
    // corners first, so a corner wins over the edge it touches
    if (nearLeft && nearTop) return 'tl';
    if (nearRight && nearTop) return 'tr';
    if (nearLeft && nearBottom) return 'bl';
    if (nearRight && nearBottom) return 'br';
    if (y <= 4) return 'max';
    if (x <= 4) return 'left';
    if (x >= window.innerWidth - 5) return 'right';
    return null;
  }
  function showPreview(zone) {
    if (!zone) { preview.classList.remove('show'); return; }
    const b = boundsFor({ mode: zone, bounds: null });
    Object.assign(preview.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    preview.classList.add('show');
  }

  /* ---------- drag ---------- */
  function wireDrag(win) {
    const bar = win.titlebar;
    bar.addEventListener('dblclick', (e) => {
      if (e.target.closest('.win-btn')) return;
      toggleMaximize(win);
    });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.win-btn')) return;
      const sx = e.clientX, sy = e.clientY;
      let started = false, offX = 0, offY = 0, zone = null;

      const move = (ev) => {
        if (!started) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
          started = true;
          document.body.classList.add('dragging');
          const r = win.el.getBoundingClientRect();
          if (win.mode !== 'normal') {
            // pull the window out of maximized/snapped state, keeping the cursor proportionally placed
            const ratio = (sx - r.left) / r.width;
            win.mode = 'normal';
            offX = ratio * win.bounds.w;
            offY = Math.min(sy - r.top, 22);
          } else {
            offX = sx - r.left;
            offY = sy - r.top;
          }
        }
        const a = area();
        win.bounds.x = Math.max(-win.bounds.w + 140, Math.min(ev.clientX - offX, a.w - 140));
        win.bounds.y = Math.max(0, Math.min(ev.clientY - MENUBAR_H - offY, a.h - 30));
        layout(win);
        zone = win.resizable ? snapZone(ev.clientX, ev.clientY - MENUBAR_H) : null;
        showPreview(zone);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        document.body.classList.remove('dragging');
        showPreview(null);
        if (started && zone) setMode(win, zone);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  /* ---------- resize ---------- */
  function startResize(e, win, dir) {
    if (e.button !== 0 || win.mode !== 'normal' || !win.resizable) return;
    e.preventDefault();
    e.stopPropagation();
    focus(win);
    const sx = e.clientX, sy = e.clientY;
    const b0 = { ...win.bounds };
    const a = area();
    document.body.classList.add('resizing');
    const move = (ev) => {
      let { x, y, w, h } = b0;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (dir.includes('e')) w = Math.max(win.minW, b0.w + dx);
      if (dir.includes('s')) h = Math.max(win.minH, b0.h + dy);
      if (dir.includes('w')) { w = Math.max(win.minW, b0.w - dx); x = b0.x + (b0.w - w); }
      if (dir.includes('n')) { h = Math.max(win.minH, b0.h - dy); y = b0.y + (b0.h - h); }
      if (y < 0) { h += y; y = 0; }
      if (y + h > a.h) h = a.h - y;
      win.bounds = { x, y, w, h };
      layout(win);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /* ---------- create ---------- */
  const GLYPH = {
    close: '<svg viewBox="0 0 12 12"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5"/></svg>',
    min: '<svg viewBox="0 0 12 12"><path d="M3 6h6"/></svg>',
    max: '<svg viewBox="0 0 12 12"><path d="M3 9l6-6M4.5 3H9v4.5"/></svg>',
  };

  function create(opts) {
    const id = 'w' + (++counter);
    const a = area();
    const w = Math.min(opts.width || 720, a.w - 16);
    const h = Math.min(opts.height || 480, a.h - 16);
    const cascade = (counter % 8) * 26;
    const x = Math.max(0, Math.min(opts.x != null ? opts.x : (a.w - w) / 2 - 60 + cascade, a.w - w));
    const y = Math.max(0, Math.min(opts.y != null ? opts.y : (a.h - h) / 2 - 30 + cascade, a.h - h));

    const win = {
      id, appId: opts.appId || null,
      title: opts.title || 'Window', icon: opts.icon || '🗔',
      mode: 'normal', bounds: { x, y, w, h },
      minW: Math.min(opts.minWidth || 320, a.w), minH: Math.min(opts.minHeight || 200, a.h),
      resizable: opts.resizable !== false,
      minimized: false, closing: false, beforeClose: null, handlers: {}, menus: [],
      desk: deskNow,
    };

    win.titleEl = el('span', { class: 'win-title', text: win.title });
    win.iconEl = el('span', { class: 'win-icon', text: win.icon, hidden: true });
    const btnClose = el('button', { class: 'win-btn close', title: 'Close', 'aria-label': 'Close', html: GLYPH.close, onclick: () => closeWin(win) });
    const btnMin = el('button', { class: 'win-btn min', title: 'Minimize', 'aria-label': 'Minimize', html: GLYPH.min, onclick: () => minimize(win) });
    const btnMax = el('button', { class: 'win-btn max' + (win.resizable ? '' : ' disabled'), title: 'Full screen', 'aria-label': 'Full screen', html: GLYPH.max, onclick: () => toggleMaximize(win) });
    win.titlebar = el('div', { class: 'win-titlebar' },
      el('div', { class: 'win-lights' }, btnClose, btnMin, btnMax),
      win.titleEl, win.iconEl);
    win.body = el('div', { class: 'win-body' });
    win.el = el('div', { class: 'window' + (win.resizable ? '' : ' fixed'), dataset: { id }, tabindex: '-1' }, win.titlebar, win.body);

    if (win.resizable) {
      ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach((d) => {
        const hd = el('div', { class: 'rs rs-' + d });
        hd.addEventListener('pointerdown', (e) => startResize(e, win, d));
        win.el.append(hd);
      });
    }

    win.setTitle = (t) => { win.title = t; win.titleEl.textContent = t; emit(); };
    win.setIcon = (i) => { win.icon = i; win.iconEl.textContent = i; emit(); };
    win.setMenus = (m) => { win.menus = Array.isArray(m) ? m : []; emit(); };
    win.focus = () => focus(win);
    win.minimize = () => minimize(win);
    win.toggleMaximize = () => toggleMaximize(win);
    win.close = () => closeWin(win);
    win.forceClose = () => closeWin(win, true);
    win.on = (n, f) => { (win.handlers[n] || (win.handlers[n] = [])).push(f); };
    win.fire = (n, ...args) => (win.handlers[n] || []).forEach((f) => { try { f(...args); } catch (e) { console.error(e); } });

    win.el.addEventListener('pointerdown', () => focus(win), true);
    wireDrag(win);

    layout(win);
    wins.set(id, win);
    layer.append(win.el);
    focus(win);
    emit();
    return win;
  }

  function toggleShowDesktop() {
    const visible = [...wins.values()].filter((w) => !w.minimized && w.desk === deskNow);
    if (visible.length) {
      hiddenByShowDesktop = visible;
      visible.forEach((w) => minimize(w));
    } else {
      hiddenByShowDesktop.filter((w) => wins.has(w.id) && w.desk === deskNow).forEach((w) => focus(w));
      hiddenByShowDesktop = [];
    }
  }

  function init() {
    layer = document.getElementById('windows');
    preview = document.getElementById('snap-preview');
    window.addEventListener('resize', () => wins.forEach(layout));
  }

  F.wm = {
    init, create, focus, blurAll, minimize, toggleShowDesktop,
    setMode: (w, m) => setMode(w, m),
    list: () => [...wins.values()],
    focused: () => focusedWin,
    desks, switchDesk, addDesk, removeDesk, moveToDesk,
    MENUBAR_H, DOCK_RESERVE,
  };
})();
