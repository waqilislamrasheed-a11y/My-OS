/* ==========================================================
   FInix kernel — user-facing file operations (with dialogs)
   Shared by the desktop and File Explorer so behaviour matches.
   ========================================================== */
(function () {
  const F = window.FInix;
  const vfs = F.vfs;
  const ui = F.ui;

  function validName(name) {
    return !!name && name.trim() !== '' && !name.includes('/') && name.trim() !== '.' && name.trim() !== '..';
  }
  const fail = (e) => ui.toast(e && e.message ? e.message : String(e), { type: 'error' });
  const inTrash = (p) => p === '/Trash' || p.startsWith('/Trash/');

  const ops = {
    clipboard: null, // { mode:'copy'|'cut', paths:[] }
    inTrash,

    async newFolder(dir) {
      try {
        const name = await ui.prompt('Folder name', 'New folder', { title: 'New folder' });
        if (name == null) return null;
        if (!validName(name)) { ui.toast('That is not a valid name', { type: 'error' }); return null; }
        const p = await vfs.uniquePath(dir, name.trim());
        await vfs.mkdir(p);
        return p;
      } catch (e) { fail(e); return null; }
    },

    async newFile(dir, defaultName = 'New document.txt') {
      try {
        const name = await ui.prompt('File name', defaultName, {
          title: 'New file',
          selectEnd: defaultName.includes('.') ? defaultName.lastIndexOf('.') : defaultName.length,
        });
        if (name == null) return null;
        if (!validName(name)) { ui.toast('That is not a valid name', { type: 'error' }); return null; }
        const p = await vfs.uniquePath(dir, name.trim());
        await vfs.write(p, '');
        return p;
      } catch (e) { fail(e); return null; }
    },

    async rename(path) {
      try {
        const n = await vfs.stat(path);
        if (!n) return null;
        const name = await ui.prompt('Name', n.name, {
          title: 'Rename',
          selectEnd: n.type === 'file' && n.name.lastIndexOf('.') > 0 ? n.name.lastIndexOf('.') : n.name.length,
        });
        if (name == null || name.trim() === n.name) return null;
        if (!validName(name)) { ui.toast('That is not a valid name', { type: 'error' }); return null; }
        const dest = vfs.join(vfs.dirname(path), name.trim());
        if (await vfs.stat(dest)) { await ui.alert(`"${name.trim()}" already exists in this folder.`, 'Rename'); return null; }
        await vfs.move(path, dest);
        return dest;
      } catch (e) { fail(e); return null; }
    },

    /** Move to Trash (or delete for good if already in Trash). */
    async trash(paths) {
      try {
        if (paths.some(inTrash)) return ops.deletePermanently(paths);
        for (const p of paths) await vfs.trash(p);
        ui.toast(paths.length === 1 ? 'Moved to Trash' : `Moved ${paths.length} items to Trash`);
      } catch (e) { fail(e); }
    },

    async deletePermanently(paths) {
      try {
        const msg = paths.length === 1
          ? `Permanently delete "${vfs.basename(paths[0])}"? This cannot be undone.`
          : `Permanently delete these ${paths.length} items? This cannot be undone.`;
        if (!(await ui.confirm(msg, { title: 'Delete permanently', okLabel: 'Delete', danger: true }))) return false;
        for (const p of paths) await vfs.remove(p);
        return true;
      } catch (e) { fail(e); return false; }
    },

    async emptyTrash() {
      try {
        const items = await vfs.list('/Trash');
        if (!items.length) { ui.toast('Trash is already empty'); return; }
        if (!(await ui.confirm(`Permanently delete all ${items.length} item(s) in Trash?`, { title: 'Empty Trash', okLabel: 'Empty Trash', danger: true }))) return;
        for (const n of items) await vfs.remove(n.path);
        ui.toast('Trash emptied');
      } catch (e) { fail(e); }
    },

    async restore(paths) {
      try {
        for (const p of paths) await vfs.restore(p);
        ui.toast(paths.length === 1 ? 'Item restored' : `${paths.length} items restored`);
      } catch (e) { fail(e); }
    },

    copy(paths, mode) {
      ops.clipboard = { mode, paths: [...paths] };
      F.events.emit('clipboard:change', ops.clipboard);
    },

    /** Copy / move paths into a folder. mode: 'copy' | 'move' */
    async transfer(paths, dir, mode) {
      let done = 0;
      try {
        for (const p of paths) {
          if (mode === 'move' && vfs.dirname(p) === dir) continue;
          if (dir === p || dir.startsWith(p + '/')) { ui.toast('A folder cannot be placed inside itself', { type: 'error' }); continue; }
          const dest = await vfs.uniquePath(dir, vfs.basename(p));
          if (mode === 'move') await vfs.move(p, dest); else await vfs.copy(p, dest);
          done++;
        }
      } catch (e) { fail(e); }
      return done;
    },

    async paste(dir) {
      const c = ops.clipboard;
      if (!c || !c.paths.length) return 0;
      const n = await ops.transfer(c.paths, dir, c.mode === 'cut' ? 'move' : 'copy');
      if (c.mode === 'cut') { ops.clipboard = null; F.events.emit('clipboard:change', null); }
      if (n) ui.toast(n === 1 ? 'Pasted 1 item' : `Pasted ${n} items`);
      return n;
    },

    /** Let the user pick real files from their computer and import them. */
    upload(dir) {
      return new Promise((resolve) => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.multiple = true;
        inp.onchange = async () => {
          try {
            const out = await vfs.importFiles(inp.files, dir);
            if (out.length) ui.toast(out.length === 1 ? 'File added' : `${out.length} files added`, { type: 'success' });
            resolve(out);
          } catch (e) { fail(e); resolve([]); }
        };
        inp.click();
      });
    },

    /** Handle a drop event onto a folder: internal move or external import. */
    async handleDrop(dataTransfer, dir) {
      try {
        const raw = dataTransfer.getData('application/x-finix-paths');
        if (raw) {
          const paths = JSON.parse(raw);
          if (dir === '/Trash') return ops.trash(paths);
          return ops.transfer(paths, dir, 'move');
        }
        if (dataTransfer.files && dataTransfer.files.length && dir !== '/Trash') {
          const out = await vfs.importFiles(dataTransfer.files, dir);
          if (out.length) ui.toast(out.length === 1 ? 'File added' : `${out.length} files added`, { type: 'success' });
        }
      } catch (e) { fail(e); }
    },
  };

  // Get Info: size, kind, location and dates of one item (folders count what is inside)
  async function getInfo(path) {
    const n = await vfs.stat(path);
    if (!n) { ui.toast('That item no longer exists', { type: 'error' }); return; }
    const isDir = n.type === 'dir';
    let size = n.size || 0;
    let kind;
    if (isDir) {
      const kids = await vfs.descendants(path);
      const files = kids.filter((k) => k.type !== 'dir');
      const folders = kids.length - files.length;
      size = files.reduce((sum, k) => sum + (k.size || 0), 0);
      const plural = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
      kind = (path === '/Trash' ? 'Trash folder' : 'Folder') + ` · ${plural(files.length, 'file')}, ${plural(folders, 'folder')}`;
    } else if (n.name.endsWith('.app')) {
      kind = 'FInix shortcut';
    } else {
      const e = F.util.extOf(n.name);
      kind = (e ? e.toUpperCase() + ' file · ' : '') + (n.mime || 'unknown type');
    }
    await ui.info(`${F.util.displayName(n)} Info`, [
      ['Name', F.util.displayName(n)],
      ['Kind', kind],
      ['Size', F.util.formatSize(size)],
      ['Location', vfs.dirname(path)],
      ['Created', F.util.formatDate(n.created)],
      ['Modified', F.util.formatDate(n.modified)],
    ]);
  }
  ops.getInfo = getInfo;

  F.fsops = ops;
})();
