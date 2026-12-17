/* ==========================================================
   FInix kernel — App registry & launcher (the "App SDK")

   An app registers itself like this:

     FInix.apps.register({
       id: 'myapp', name: 'My App', icon: '🧩', description: 'What it does',
       width: 700, height: 480, minWidth: 300, minHeight: 200,
       singleton: false,          // true = only one window at a time
       opens: ['txt', 'md'],      // file extensions it can open (file associations)
       init(win, args) {          // win.body is the empty content area
         // build UI inside win.body; args.path is set when a file is opened
         // useful: win.setTitle(), win.on('close', fn), win.beforeClose = async () => true|false
       },
     });
   ========================================================== */
(function () {
  const F = window.FInix;
  const registry = new Map();

  function register(def) {
    if (!def || !def.id || typeof def.init !== 'function') throw new Error('Invalid app definition');
    registry.set(def.id, def);
  }

  function launch(id, args = {}) {
    const def = registry.get(id);
    if (!def) { F.ui.toast(`App "${id}" is not installed`, { type: 'error' }); return null; }

    if (def.singleton) {
      const existing = F.wm.list().find((w) => w.appId === id);
      if (existing) {
        F.wm.focus(existing);
        if (existing.api && existing.api.handleArgs) existing.api.handleArgs(args);
        return existing;
      }
    }

    const win = F.wm.create({
      appId: id, title: def.name, icon: def.icon,
      width: def.width, height: def.height, minWidth: def.minWidth, minHeight: def.minHeight,
      resizable: def.resizable,
    });
    try {
      win.api = def.init(win, args) || null;   // an app may return { handleArgs } to take new arguments later
    } catch (e) {
      console.error(`[app:${id}]`, e);
      win.body.textContent = 'This app crashed: ' + e.message;
    }
    return win;
  }

  /** Open a file or folder with the right app. */
  async function openFile(path) {
    const node = await F.vfs.stat(path);
    if (!node) { F.ui.toast('That file no longer exists', { type: 'error' }); return null; }
    if (node.type === 'dir') return launch('explorer', { path });

    const ext = F.vfs.ext(path);
    if (ext === 'app') {
      try {
        const d = JSON.parse(await F.vfs.readText(path));
        return launch(d.app, d.args || {});
      } catch (e) {
        F.ui.toast('This shortcut is broken', { type: 'error' });
        return null;
      }
    }
    const app = [...registry.values()].find((a) => a.opens && a.opens.includes(ext));
    if (app) return launch(app.id, { path });
    F.ui.toast(ext ? `No app can open .${ext} files yet` : 'No app can open this file yet', { type: 'error' });
    return null;
  }

  /** Apps that can open a given file extension (for "Open with"). */
  function appsFor(ext) {
    return [...registry.values()].filter((a) => a.opens && a.opens.includes(ext));
  }

  function openWith(path, appId) { return launch(appId, { path }); }

  function unregister(id) { registry.delete(id); }

  F.apps = {
    register, unregister, launch, openFile, openWith, appsFor,
    get: (id) => registry.get(id),
    list: () => [...registry.values()],
  };
})();
