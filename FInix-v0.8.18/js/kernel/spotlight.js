/* ==========================================================
   FInix kernel — Spotlight: one search bar for apps, settings, actions and files.
   Opens with Ctrl + Space or the search icon in the menu bar.
   Type to filter, arrow keys to move, Enter to open, Escape to close.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  // Settings and actions are plain data. A setting opens the Settings app on its tab.
  const SETTINGS = [
    { name: 'Light or dark theme', keys: 'theme dark light appearance', tab: 'appearance' },
    { name: 'Accent colour', keys: 'accent colour color highlight', tab: 'appearance' },
    { name: 'Wallpaper', keys: 'wallpaper background photo picture', tab: 'appearance' },
    { name: 'Night mode', keys: 'night schedule warm tint dim', tab: 'appearance' },
    { name: 'Desktop widgets', keys: 'widgets clock storage panel', tab: 'appearance' },
    { name: 'Start-up animation', keys: 'intro animation boot sharingan six eyes', tab: 'appearance' },
    { name: '24-hour clock', keys: 'clock time format hour', tab: 'appearance' },
    { name: 'Auto-lock', keys: 'auto lock idle timeout', tab: 'account' },
    { name: 'Account name and password', keys: 'account name password user', tab: 'account' },
    { name: 'Storage', keys: 'storage space disk usage', tab: 'storage' },
    { name: 'About FInix', keys: 'about version', tab: 'about' },
  ];
  const ACTIONS = [
    { name: 'Lock Screen', keys: 'lock password', run: () => F.lock.lockNow() },
    { name: 'Show Desktop', keys: 'desktop hide minimise', run: () => F.wm.toggleShowDesktop() },
    { name: 'Turn Night Mode On or Off', keys: 'night dark toggle',
      run: () => { const n = F.settings.get('night'); F.settings.set('night', { ...n, on: !n.on }); } },
    { name: 'Open Trash', keys: 'trash bin deleted', run: () => F.apps.launch('explorer', { path: '/Trash' }) },
    { name: 'Open Launchpad', keys: 'launchpad grid all apps', run: () => F.shell.openLaunchpad() },
  ];

  // Every word typed must match the name or its keywords. Names that start with the text rank first.
  function score(q, name, keys) {
    const n = name.toLowerCase(), k = (keys || '').toLowerCase();
    const words = q.split(/\s+/);
    if (!words.every((w) => n.includes(w) || k.includes(w))) return -1;
    if (n.startsWith(q)) return 0;
    return words.every((w) => n.includes(w)) ? 1 : 2;
  }

  // apps, settings and actions, each group up to six items, best match first
  function syncResults(q) {
    const apps = [], settings = [], actions = [];
    F.apps.list().forEach((a) => {
      const s = score(q, a.name, '');   // apps match by name, so a description cannot outrank a setting
      if (s >= 0) apps.push({ s, icon: a.icon, title: a.name, sub: 'Application', run: () => F.apps.launch(a.id) });
    });
    SETTINGS.forEach((x) => {
      const s = score(q, x.name, x.keys);
      if (s >= 0) settings.push({ s, icon: '⚙️', title: x.name, sub: 'Settings', run: () => F.apps.launch('settings', { tab: x.tab }) });
    });
    ACTIONS.forEach((x) => {
      const s = score(q, x.name, x.keys);
      if (s >= 0) actions.push({ s, icon: '⚡', title: x.name, sub: 'Action', run: x.run });
    });
    const best = (l) => l.sort((a, b) => a.s - b.s).slice(0, 6);
    return [['Apps', best(apps)], ['Settings', best(settings)], ['Actions', best(actions)]].filter(([, l]) => l.length);
  }

  // files are searched after a short pause, the same way Launchpad searches them
  async function fileResults(q) {
    const found = await F.vfs.search(q, { limit: 6 });
    return found.map((n) => ({
      icon: F.util.iconFor(n), title: F.util.displayName(n), sub: F.vfs.dirname(n.path),
      run: () => F.apps.openFile(n.path),
    }));
  }

  let overlay, input, list;
  let groups = [];      // [title, items] pairs currently shown
  let items = [];       // the same items, flat, in the order they are drawn
  let rows = [];        // their row elements, same order
  let active = 0;
  let fileGroup = [];   // file results for the text typed so far
  let filesPending = false;
  let timer = null, seq = 0;

  function render() {
    const q = input.value.trim().toLowerCase();
    groups = q ? syncResults(q) : [];
    if (q && fileGroup.length) groups.push(['Files', fileGroup]);
    items = groups.flatMap(([, l]) => l);
    rows = [];
    const nodes = [];
    let idx = 0;
    groups.forEach(([title, l]) => {
      nodes.push(el('div', { class: 'spot-title', text: title }));
      l.forEach((it) => {
        const i = idx++;
        const row = el('div', {
          class: 'spot-row', id: 'spot-o' + i, role: 'option', 'aria-selected': 'false',
          onmousemove: () => setActive(i), onclick: () => run(i),
        },
          el('span', { class: 'spot-icon', text: it.icon }),
          el('span', { class: 'spot-text' },
            el('span', { class: 'spot-name', text: it.title }),
            el('span', { class: 'spot-sub', text: it.sub })));
        rows.push(row);
        nodes.push(row);
      });
    });
    if (!q) nodes.push(el('div', { class: 'spot-hint', text: 'Search apps, settings, actions and files' }));
    else if (!items.length && !filesPending) nodes.push(el('div', { class: 'spot-hint', text: `Nothing found for “${input.value.trim()}”` }));
    list.replaceChildren(...nodes);
    setActive(Math.min(active, Math.max(items.length - 1, 0)));
  }

  function setActive(i) {
    if (!items.length) { active = 0; input.removeAttribute('aria-activedescendant'); return; }
    active = Math.max(0, Math.min(i, items.length - 1));
    rows.forEach((r, k) => {
      const on = k === active;
      r.classList.toggle('active', on);
      r.setAttribute('aria-selected', String(on));
    });
    input.setAttribute('aria-activedescendant', 'spot-o' + active);
    if (rows[active]) rows[active].scrollIntoView({ block: 'nearest' });
  }

  function run(i) {
    const it = items[i];
    if (!it) return;
    close();
    try { it.run(); } catch (e) { console.error('[spotlight]', e); F.ui.toast('Could not open that', { type: 'error' }); }
  }

  function onKey(e) {
    e.stopPropagation();   // typing here must not reach the desktop's own shortcuts
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); run(active); }
    else if (e.key === 'Escape') { close(); }
    else if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); close(); }
  }

  function onInput() {
    const q = input.value.trim();
    active = 0;
    fileGroup = [];
    clearTimeout(timer);
    filesPending = !!q;
    render();
    if (!q) return;
    const mine = ++seq;
    timer = setTimeout(async () => {
      const found = await fileResults(q).catch(() => []);
      if (mine !== seq) return;   // a newer keystroke has taken over
      fileGroup = found;
      filesPending = false;
      render();
    }, 120);
  }

  function build() {
    if (overlay) return;
    input = el('input', {
      class: 'spot-input', type: 'text', placeholder: 'Spotlight Search', autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'spot-list',
      'aria-label': 'Search apps, settings, actions and files',
    });
    list = el('div', { class: 'spot-list', id: 'spot-list', role: 'listbox' });
    overlay = el('div', { class: 'spot-overlay', id: 'spot' },
      el('div', { class: 'spot-panel', role: 'dialog', 'aria-label': 'Spotlight' }, input, list));
    document.body.append(overlay);
    input.addEventListener('keydown', onKey);
    input.addEventListener('input', onInput);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  }

  const isOpen = () => !!overlay && overlay.classList.contains('open');

  function open() {
    if (F.lock.isLocked()) return;
    build();
    if (isOpen()) { input.focus(); return; }
    overlay.classList.add('open');
    input.value = '';
    fileGroup = [];
    filesPending = false;
    active = 0;
    render();
    input.focus();   // at once, so keys typed straight after the shortcut land in the box
  }

  function close() {
    if (!overlay) return;
    overlay.classList.remove('open');
    // blur the box, so a key pressed straight after closing (e.g. Ctrl + Space) goes to the page, not to this box
    if (document.activeElement === input) input.blur();
  }
  function toggle() { if (isOpen()) close(); else open(); }

  F.spotlight = { open, close, toggle, isOpen };
})();
