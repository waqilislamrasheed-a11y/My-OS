/* ==========================================================
   FInix — Web host
   Shows a website inside a FInix window, and provides the
   "Web Apps" manager where you add or remove your own sites.

   Sites are saved in localStorage (finix.webapps). Each saved site
   becomes its own app in the Start menu.

   Note: a website can only be shown inside a window if the site
   allows embedding. If it refuses, the window shows the browser's
   own "refused to connect" message; the ↗ button opens it in a tab.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const KEY = 'finix.webapps';

  function loadSites() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a.filter((s) => s && s.id && s.name && s.url) : [];
    } catch (e) { return []; }
  }
  function saveSites(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); }
    catch (e) { throw new Error('Could not save (browser storage is blocked)'); }
  }
  const slug = (s) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'site');

  /**
   * Put a web page inside a window body.
   * Returns { frame, tools, reload, setLoading } so the caller can add buttons
   * to the toolbar (tools) and talk to the page (frame).
   */
  function mount(win, url, opts = {}) {
    const frame = el('iframe', {
      class: 'wh-frame',
      title: opts.title || url,
      allow: opts.allow || 'clipboard-read; clipboard-write; fullscreen',
      referrerpolicy: 'strict-origin-when-cross-origin',
    });
    const overlay = el('div', { class: 'wh-loading' }, el('div', { class: 'wh-spin' }), el('div', { text: 'Loading…' }));
    const tools = el('div', { class: 'wh-tools' });
    const addr = el('input', { class: 'input wh-addr', type: 'text', readonly: true, value: url, 'aria-label': 'Address' });
    const toolbar = el('div', { class: 'wh-bar' },
      el('button', { class: 'icon-btn', title: 'Reload', text: '⟳', onclick: () => reload() }),
      tools,
      addr,
      el('button', { class: 'icon-btn', title: 'Open in a browser tab', text: '↗', onclick: () => window.open(url, '_blank', 'noopener') }));
    const stage = el('div', { class: 'wh-stage' }, frame, overlay);
    const note = el('div', { class: 'wh-note',
      text: 'If this area stays blank or shows a “refused to connect” message, the site does not allow embedding. Use ↗ to open it in a browser tab.' });
    win.body.append(el('div', { class: 'wh' }, toolbar, stage, note));

    let timer = null;
    function setLoading(on) {
      overlay.classList.toggle('hidden', !on);
      clearTimeout(timer);
      if (on) timer = setTimeout(() => overlay.classList.add('hidden'), 15000);
    }
    function reload() { setLoading(true); frame.src = url; }

    frame.addEventListener('load', () => setLoading(false));
    win.on('close', () => clearTimeout(timer));
    setLoading(true);
    frame.src = url;
    return { frame, tools, reload, setLoading };
  }

  /** Validate and save a new web app. Throws Error with a readable message on failure. */
  function addSite(name, rawUrl) {
    name = (name || '').trim();
    if (!name) throw new Error('Please enter a name');
    let u;
    try { u = new URL((rawUrl || '').trim()); }
    catch (e) { throw new Error('That is not a valid web address'); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only http:// and https:// addresses are supported');
    const site = { id: slug(name) + '-' + Date.now().toString(36).slice(-4), name, url: u.href, icon: '🌐' };
    saveSites([...loadSites(), site]);
    registerSite(site);
    F.events.emit('webapps:change');
    return site;
  }

  function removeSite(id) {
    saveSites(loadSites().filter((s) => s.id !== id));
    F.apps.unregister('web-' + id);
    F.events.emit('webapps:change');
  }

  function registerSite(site) {
    F.apps.register({
      id: 'web-' + site.id, name: site.name, icon: site.icon || '🌐', description: site.url,
      width: 1040, height: 640, minWidth: 420, minHeight: 300,
      init(win) { mount(win, site.url, { title: site.name }); },
    });
  }

  /* ---------- Web Apps manager ---------- */
  F.apps.register({
    id: 'webapps', name: 'Web Apps', icon: '🌐', description: 'Add websites and open them in windows',
    width: 640, height: 470, minWidth: 380, minHeight: 280, singleton: true,

    init(win) {
      const list = el('div', { class: 'wa-list' });

      function row(s) {
        return el('div', { class: 'wa-row' },
          el('span', { class: 'wa-ic', text: s.icon || '🌐' }),
          el('div', { class: 'wa-info' },
            el('div', { class: 'wa-name', text: s.name }),
            el('div', { class: 'wa-url', text: s.url })),
          el('button', { class: 'btn', text: 'Open', onclick: () => F.apps.launch('web-' + s.id) }),
          el('button', { class: 'icon-btn', title: 'Remove', text: '🗑️', onclick: async () => {
            const ok = await F.ui.confirm(`Remove “${s.name}” from Web Apps?`, { title: 'Remove web app', okLabel: 'Remove', danger: true });
            if (!ok) return;
            try { removeSite(s.id); } catch (e) { F.ui.toast(e.message, { type: 'error' }); }
          } }));
      }

      function render() {
        const sites = loadSites();
        list.replaceChildren(...(sites.length
          ? sites.map(row)
          : [el('div', { class: 'exp-empty', text: 'No web apps yet. Click “Add site” to add one.' })]));
      }

      async function add() {
        const name = await F.ui.prompt('What should this web app be called?', '', { title: 'Add web app', placeholder: 'e.g. Excalidraw' });
        if (name == null) return;
        const url = await F.ui.prompt('Web address (must start with https://)', 'https://', { title: 'Add web app', placeholder: 'https://example.com' });
        if (url == null) return;
        try {
          const s = addSite(name, url);
          F.ui.toast(`Added “${s.name}” to the Start menu`, { type: 'success' });
        } catch (e) { F.ui.toast(e.message, { type: 'error' }); }
      }

      win.body.append(el('div', { class: 'wa' },
        el('div', { class: 'wa-head' },
          el('div', { class: 'wa-title', text: 'Your web apps' }),
          el('div', { style: { flex: '1' } }),
          el('button', { class: 'btn primary', text: '＋ Add site', onclick: add })),
        el('p', { class: 'set-note', text: 'Each site opens in its own window. Photopea is built in. Some sites refuse to open inside a window; for those, the ↗ button opens them in a browser tab.' }),
        list));

      const off = F.events.on('webapps:change', render);
      win.on('close', off);
      render();
    },
  });

  // Register every saved site at startup so it appears in the Start menu.
  loadSites().forEach(registerSite);

  F.webhost = { mount, addSite, removeSite, listSites: loadSites };
})();
