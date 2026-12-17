/* ==========================================================
   FInix kernel — shared UI: context menus, dialogs, toasts, file picker
   Every app uses these, so the whole OS feels consistent.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  /* ---------------- Context menus ---------------- */
  let menus = []; // [{el, level}]

  function closeMenus() {
    menus.forEach((m) => m.el.remove());
    menus = [];
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', menuKey, true);
    window.removeEventListener('blur', closeMenus);
    window.removeEventListener('resize', closeMenus);
  }
  function outside(e) { if (!e.target.closest('.ctx-menu')) closeMenus(); }
  function menuKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeMenus(); } }
  function closeDeeper(level) {
    menus = menus.filter((m) => { if (m.level > level) { m.el.remove(); return false; } return true; });
  }

  function buildMenu(items, x, y, level, altX) {
    const menu = el('div', { class: 'ctx-menu' });
    items.forEach((it) => {
      if (it.separator) { menu.append(el('div', { class: 'ctx-sep' })); return; }
      const row = el('div', { class: 'ctx-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '') },
        el('span', { class: 'ctx-icon', text: it.icon || '' }),
        el('span', { class: 'ctx-label', text: it.label }),
        el('span', { class: 'ctx-key', text: it.children ? '▸' : (it.shortcut || '') }));
      if (it.children) {
        row.addEventListener('pointerenter', () => {
          closeDeeper(level);
          const r = row.getBoundingClientRect();
          buildMenu(it.children, r.right - 4, r.top - 6, level + 1, r.left + 4);
        });
      } else {
        row.addEventListener('pointerenter', () => closeDeeper(level));
        row.addEventListener('click', () => { closeMenus(); if (it.action) it.action(); });
      }
      menu.append(row);
    });
    document.getElementById('menu-layer').append(menu);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    let left = x, top = y;
    if (left + w > innerWidth - 6) left = altX != null ? altX - w : innerWidth - w - 6;
    if (top + h > innerHeight - 6) top = Math.max(6, innerHeight - h - 6);
    menu.style.left = Math.max(6, left) + 'px';
    menu.style.top = Math.max(6, top) + 'px';
    menus.push({ el: menu, level });
  }

  function contextMenu(x, y, items) {
    closeMenus();
    buildMenu(items, x, y, 0, null);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', menuKey, true);
    window.addEventListener('blur', closeMenus);
    window.addEventListener('resize', closeMenus);
  }
  /** Open a menu directly under an element (for menu bars / dropdown buttons). */
  function menuAt(anchor, items) {
    const r = anchor.getBoundingClientRect();
    contextMenu(r.left, r.bottom + 2, items);
  }

  /* ---------------- Modals & dialogs ---------------- */
  function modal(content, { onEscape, onEnter } = {}) {
    const layer = document.getElementById('modal-layer');
    const backdrop = el('div', { class: 'modal-backdrop' }, content);
    const prev = document.activeElement;
    const key = (e) => {
      if (layer.lastElementChild !== backdrop) return; // only the top-most modal reacts
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (onEscape) onEscape(); }
      else if (e.key === 'Enter' && onEnter && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); onEnter(); }
    };
    document.addEventListener('keydown', key, true);
    layer.append(backdrop);
    const close = () => {
      document.removeEventListener('keydown', key, true);
      backdrop.remove();
      try { if (prev && prev.focus) prev.focus(); } catch (e) { /* element gone */ }
    };
    return { backdrop, close };
  }

  function dialog({ title = 'FInix', message, input, buttons }) {
    return new Promise((resolve) => {
      let inputEl = null;
      const body = el('div', { class: 'dialog-body' });
      if (message) body.append(el('p', { class: 'dialog-msg', text: message }));
      if (input) {
        inputEl = el('input', { class: 'input', type: 'text', spellcheck: 'false', placeholder: input.placeholder || '' });
        inputEl.value = input.value || '';
        body.append(inputEl);
      }
      let m;
      const done = (v) => { m.close(); resolve({ value: v, text: inputEl ? inputEl.value : undefined }); };
      const cancelBtn = buttons.find((b) => b.cancel);
      const primary = buttons.find((b) => b.primary) || buttons[buttons.length - 1];
      const actions = el('div', { class: 'dialog-actions' },
        buttons.map((b) => el('button', {
          class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''),
          text: b.label, onclick: () => done(b.value),
        })));
      const box = el('div', { class: 'dialog', role: 'dialog' }, el('div', { class: 'dialog-title', text: title }), body, actions);
      m = modal(box, { onEscape: () => done(cancelBtn ? cancelBtn.value : null), onEnter: () => done(primary.value) });
      setTimeout(() => {
        if (inputEl) {
          inputEl.focus();
          if (input.selectEnd != null) inputEl.setSelectionRange(0, input.selectEnd); else inputEl.select();
        } else {
          (actions.querySelector('.primary') || actions.lastElementChild).focus();
        }
      }, 0);
    });
  }

  const alertBox = (message, title) =>
    dialog({ title: title || 'FInix', message, buttons: [{ label: 'OK', value: true, primary: true }] }).then(() => {});

  const confirmBox = (message, o = {}) =>
    dialog({
      title: o.title || 'Confirm', message,
      buttons: [
        { label: o.cancelLabel || 'Cancel', value: false, cancel: true },
        { label: o.okLabel || 'OK', value: true, primary: true, danger: o.danger },
      ],
    }).then((r) => r.value === true);

  const promptBox = (message, def = '', o = {}) =>
    dialog({
      title: o.title || 'Input', message,
      input: { value: def, placeholder: o.placeholder, selectEnd: o.selectEnd },
      buttons: [
        { label: 'Cancel', value: null, cancel: true },
        { label: o.okLabel || 'OK', value: 'ok', primary: true },
      ],
    }).then((r) => (r.value === 'ok' ? r.text : null));

  const choice = (message, buttons, title) => dialog({ title, message, buttons }).then((r) => r.value);

  /* ---------------- Toasts ---------------- */
  // the last messages, kept for the notification centre (newest first)
  const notes = [];
  function notifications() { return notes.slice(); }
  function clearNotifications() { notes.length = 0; F.events.emit('notify:change'); }

  function toast(msg, { type = 'info', timeout = 3200 } = {}) {
    notes.unshift({ msg, type, at: Date.now() });
    if (notes.length > 50) notes.length = 50;
    F.events.emit('notify:change');
    const layer = document.getElementById('toast-layer');
    const t = el('div', { class: 'toast ' + type, text: msg });
    layer.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 260); }, timeout);
  }

  /* ---------------- File picker (open / save / folder) ---------------- */
  /**
   * filePicker({ mode:'open'|'save'|'folder', title, startDir, name, exts:['png',...] })
   * Resolves to a path string, or null if cancelled.
   */
  function filePicker(opts = {}) {
    const mode = opts.mode || 'open';
    const exts = opts.exts && opts.exts.length ? opts.exts : null;
    const vfs = F.vfs;
    return new Promise((resolve) => {
      let cwd = opts.startDir || '/Documents';
      let m;
      const finish = (v) => { m.close(); resolve(v); };

      const pathIn = el('input', { class: 'input', readonly: true });
      const up = el('button', { class: 'icon-btn', title: 'Up one folder', text: '↑', onclick: () => load(vfs.dirname(cwd)) });
      const mkBtn = el('button', { class: 'btn', text: 'New folder', onclick: async () => {
        const name = await promptBox('Folder name', 'New folder', { title: 'New folder' });
        if (!name || !name.trim() || name.includes('/')) return;
        await vfs.mkdir(await vfs.uniquePath(cwd, name.trim()));
        load(cwd);
      } });
      const list = el('div', { class: 'fp-list' });
      const nameIn = el('input', {
        class: 'input', type: 'text', spellcheck: 'false',
        placeholder: mode === 'save' ? 'File name' : mode === 'folder' ? '(current folder)' : 'File name',
      });
      nameIn.value = opts.name || '';
      if (mode === 'folder') nameIn.disabled = true;

      async function load(dir) {
        const n = await vfs.stat(dir);
        if (!n || n.type !== 'dir') dir = '/';
        cwd = dir;
        pathIn.value = dir;
        const items = (await vfs.list(dir)).filter((x) =>
          x.type === 'dir' || (mode !== 'folder' && (!exts || exts.includes(vfs.ext(x.name)))));
        list.replaceChildren();
        if (!items.length) list.append(el('div', { class: 'fp-empty', text: 'Nothing here' }));
        items.forEach((x) => {
          const row = el('div', { class: 'fp-row' },
            el('span', { class: 'fi', text: F.util.iconFor(x) }),
            el('span', { class: 'fn', text: F.util.displayName(x) }),
            el('span', { class: 'fm', text: x.type === 'dir' ? '' : F.util.formatSize(x.size) }));
          row.addEventListener('click', () => {
            list.querySelectorAll('.fp-row.selected').forEach((r) => r.classList.remove('selected'));
            row.classList.add('selected');
            if (x.type === 'file' && mode !== 'folder') nameIn.value = x.name;
          });
          row.addEventListener('dblclick', () => {
            if (x.type === 'dir') load(x.path);
            else { nameIn.value = x.name; accept(); }
          });
          list.append(row);
        });
      }

      async function accept() {
        if (mode === 'folder') return finish(cwd);
        const name = nameIn.value.trim();
        if (!name) return;
        if (name.includes('/')) { alertBox('File names cannot contain "/".'); return; }
        const path = vfs.join(cwd, name);
        const ex = await vfs.stat(path);
        if (ex && ex.type === 'dir') { nameIn.value = ''; load(path); return; }
        if (mode === 'save') {
          if (ex && !(await confirmBox(`"${name}" already exists. Replace it?`, { title: 'Confirm save', okLabel: 'Replace', danger: true }))) return;
        } else if (!ex) {
          toast('That file does not exist', { type: 'error' });
          return;
        }
        finish(path);
      }

      const okLabel = mode === 'save' ? 'Save' : mode === 'folder' ? 'Select folder' : 'Open';
      const title = opts.title || (mode === 'save' ? 'Save as' : mode === 'folder' ? 'Choose a folder' : 'Open file');
      const box = el('div', { class: 'dialog picker', role: 'dialog' },
        el('div', { class: 'dialog-title', text: title }),
        el('div', { class: 'fp-bar' }, up, pathIn, mkBtn),
        list,
        el('div', { class: 'fp-foot' },
          nameIn,
          el('button', { class: 'btn', text: 'Cancel', onclick: () => finish(null) }),
          el('button', { class: 'btn primary', text: okLabel, onclick: accept })));
      m = modal(box, { onEscape: () => finish(null), onEnter: accept });
      load(cwd);
      setTimeout(() => { if (mode !== 'folder') nameIn.focus(); }, 0);
    });
  }

  // A dialog with a list of label / value rows (used by Get Info)
  function infoBox(title, rows) {
    return new Promise((resolve) => {
      let m;
      const done = () => { m.close(); resolve(); };
      const list = el('dl', { class: 'info-rows' }, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
      const box = el('div', { class: 'dialog info-dialog', role: 'dialog' },
        el('div', { class: 'dialog-title', text: title }),
        el('div', { class: 'dialog-body' }, list),
        el('div', { class: 'dialog-actions' }, el('button', { class: 'btn primary', text: 'OK', onclick: done })));
      m = modal(box, { onEscape: done, onEnter: done });
      setTimeout(() => box.querySelector('.primary').focus(), 0);
    });
  }

  F.ui = {
    contextMenu, menuAt, closeMenus,
    dialog, alert: alertBox, confirm: confirmBox, prompt: promptBox, choice, info: infoBox,
    notifications, clearNotifications,
    toast, filePicker,
  };
})();
