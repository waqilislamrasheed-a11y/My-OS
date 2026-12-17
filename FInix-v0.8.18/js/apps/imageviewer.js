/* ==========================================================
   FInix app — Image Viewer (zoom, pan, next / previous in folder)
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const vfs = F.vfs, ui = F.ui;

  const IMG_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico'];

  F.apps.register({
    id: 'imageviewer', name: 'Image Viewer', icon: '🖼️', description: 'View pictures',
    width: 820, height: 580, minWidth: 380, minHeight: 280,
    opens: IMG_EXTS,

    init(win, args) {
      let path = null, url = null, siblings = [], idx = -1;
      let scale = 1, tx = 0, ty = 0, fit = true, nw = 0, nh = 0;

      const img = el('img', { alt: '', draggable: 'false' });
      const empty = el('div', { class: 'iv-empty' },
        el('div', { style: { fontSize: '48px' }, text: '🖼️' }),
        el('div', { text: 'No image open' }),
        el('button', { class: 'btn primary', text: 'Open image…', onclick: () => pick() }));
      const stage = el('div', { class: 'iv-stage' }, img, empty);
      const nameEl = el('div', { class: 'iv-name', text: '' });
      const sLeft = el('span');
      const sRight = el('span');

      const tool = (t, title, fn) => el('button', { class: 'icon-btn', text: t, title, onclick: fn });
      const bar = el('div', { class: 'iv-bar' },
        tool('📂', 'Open', () => pick()),
        tool('◀', 'Previous', () => step(-1)),
        tool('▶', 'Next', () => step(1)),
        nameEl,
        tool('➖', 'Zoom out', () => zoomBy(1 / 1.25)),
        tool('➕', 'Zoom in', () => zoomBy(1.25)),
        tool('⤢', 'Fit to window', () => { fit = true; applyFit(); }),
        tool('1:1', 'Actual size', () => { fit = false; zoomTo(1); }));
      const root = el('div', { class: 'iv', tabindex: '0' }, bar, stage, el('div', { class: 'iv-status' }, sLeft, sRight));
      win.body.append(root);

      function paint() {
        img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
        sRight.textContent = nw ? `${Math.round(scale * 100)}%` : '';
      }
      function applyFit() {
        if (!nw) return;
        const cw = stage.clientWidth, ch = stage.clientHeight;
        scale = Math.min(1, (cw - 24) / nw, (ch - 24) / nh);
        if (scale <= 0) scale = 1;
        tx = (cw - nw * scale) / 2;
        ty = (ch - nh * scale) / 2;
        paint();
      }
      function zoomTo(ns, cx, cy) {
        if (!nw) return;
        ns = Math.max(0.05, Math.min(32, ns));
        if (cx == null) { cx = stage.clientWidth / 2; cy = stage.clientHeight / 2; }
        tx = cx - (cx - tx) * (ns / scale);
        ty = cy - (cy - ty) * (ns / scale);
        scale = ns;
        fit = false;
        paint();
      }
      const zoomBy = (f) => zoomTo(scale * f);

      async function show(p) {
        try {
          const blob = await vfs.readBlob(p);
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          path = p;
          img.onload = () => {
            nw = img.naturalWidth || 1; nh = img.naturalHeight || 1;
            empty.classList.add('hidden');
            img.classList.remove('hidden');
            fit = true; applyFit();
            sLeft.textContent = `${nw} × ${nh} px · ${F.util.formatSize(blob.size)}`;
          };
          img.onerror = () => ui.toast('This image could not be displayed', { type: 'error' });
          img.src = url;
          nameEl.textContent = vfs.basename(p);
          win.setTitle(vfs.basename(p) + ' — Image Viewer');
          const dir = vfs.dirname(p);
          siblings = (await vfs.list(dir)).filter((n) => n.type === 'file' && IMG_EXTS.includes(vfs.ext(n.name))).map((n) => n.path);
          idx = siblings.indexOf(p);
        } catch (e) { ui.toast('Could not open image: ' + e.message, { type: 'error' }); }
      }
      function step(d) {
        if (siblings.length < 2) return;
        idx = (idx + d + siblings.length) % siblings.length;
        show(siblings[idx]);
      }
      async function pick() {
        const p = await ui.filePicker({ mode: 'open', title: 'Open image', startDir: path ? vfs.dirname(path) : '/Pictures', exts: IMG_EXTS });
        if (p) show(p);
      }

      // zoom with the wheel, pan with drag
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = stage.getBoundingClientRect();
        zoomTo(scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
      stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !nw) return;
        stage.setPointerCapture(e.pointerId);
        stage.classList.add('panning');
        let lx = e.clientX, ly = e.clientY;
        const move = (ev) => { tx += ev.clientX - lx; ty += ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; paint(); };
        const up = () => { stage.classList.remove('panning'); stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', up); stage.removeEventListener('pointercancel', up); };
        stage.addEventListener('pointermove', move);
        stage.addEventListener('pointerup', up);
        stage.addEventListener('pointercancel', up);
      });
      stage.addEventListener('dblclick', () => { if (!nw) return; if (fit && scale < 1) zoomTo(1); else { fit = true; applyFit(); } });

      root.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === '+' || e.key === '=') zoomBy(1.25);
        else if (e.key === '-') zoomBy(1 / 1.25);
        else if (e.key === '0') { fit = true; applyFit(); }
        else return;
        e.preventDefault();
      });

      const ro = new ResizeObserver(() => { if (fit) applyFit(); });
      ro.observe(stage);
      win.on('close', () => { ro.disconnect(); if (url) URL.revokeObjectURL(url); });
      win.api = { handleArgs: () => {} };

      img.classList.add('hidden');
      if (args && args.path) show(args.path);
      setTimeout(() => root.focus(), 60);
    },
  });
})();
