/* ==========================================================
   FInix app — Task Manager: open apps, their windows, and a way to quit them.
   Quit asks each window to close, so a window can still ask about unsaved work.
   Force Quit closes a window at once; use it when a window is stuck while closing.
   Browsers do not report memory per app, so the table shows how many page elements
   each app uses instead, as a rough guide to how heavy it is.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  F.apps.register({
    id: 'taskmanager', name: 'Task Manager', icon: '📊', description: 'Open apps, their windows, and force quit',
    width: 580, height: 460, minWidth: 440, minHeight: 300, singleton: true,

    init(win) {
      const summary = el('div', { class: 'tm-summary' });
      const list = el('div', { class: 'tm-list', role: 'list' });
      const note = el('div', { class: 'tm-note', text: 'Quit asks each window to close. Force Quit closes it at once. Browsers do not report memory per app, so Elements shows how much each app builds on the page.' });
      win.body.append(el('div', { class: 'tm' }, summary, list, note));

      let storage = '';
      async function updateStorage() {
        try { storage = F.util.formatSize((await F.vfs.usage()).bytes) + ' of files'; } catch (e) { storage = ''; }
      }

      function heap() {
        const m = performance.memory;
        return m ? `JS memory ${(m.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'JS memory not reported here';
      }

      function row(appId, ws) {
        const def = F.apps.get(appId);
        const name = def ? def.name : ws[0].title;
        const icon = def ? def.icon : ws[0].icon;
        const closing = ws.some((w) => w.closing);
        const status = closing ? 'Closing, waiting…' : ws.every((w) => w.minimized) ? 'Minimized' : 'Running';
        const desks = [...new Set(ws.map((w) => w.desk + 1))].sort((a, b) => a - b).join(', ');
        const elements = ws.reduce((n, w) => n + w.el.querySelectorAll('*').length, 0);
        return el('div', { class: 'tm-row', role: 'listitem' },
          el('div', { class: 'tm-app' }, el('span', { text: icon }), el('span', { text: name + (ws.length > 1 ? ` (${ws.length})` : '') })),
          el('div', { class: closing ? 'tm-closing' : '', text: status }),
          el('div', { text: 'Desktop ' + desks }),
          el('div', { title: 'Page elements this app uses', text: elements.toLocaleString() }),
          el('div', { class: 'tm-btns' },
            el('button', { class: 'tm-btn', onclick: () => ws.forEach((w) => w.close()), text: 'Quit' }),
            el('button', { class: 'tm-btn danger', onclick: () => ws.forEach((w) => w.forceClose()), text: 'Force Quit' })));
      }

      function refresh() {
        const groups = new Map();
        F.wm.list().forEach((w) => {
          const key = w.appId || w.id;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(w);
        });
        const names = (id) => { const d = F.apps.get(id); return d ? d.name : id; };
        const rows = [...groups.entries()].sort((a, b) => names(a[0]).localeCompare(names(b[0])));
        const wins = F.wm.list().length;
        summary.textContent = `${groups.size} ${groups.size === 1 ? 'app' : 'apps'} · ${wins} ${wins === 1 ? 'window' : 'windows'} · ${heap()}${storage ? ' · ' + storage : ''}`;
        const head = el('div', { class: 'tm-row tm-head', role: 'row' },
          el('div', { text: 'App' }), el('div', { text: 'Status' }), el('div', { text: 'Desktop' }),
          el('div', { text: 'Elements' }), el('div', { text: '' }));
        list.replaceChildren(head, ...(rows.length
          ? rows.map(([id, ws]) => row(id, ws))
          : [el('div', { class: 'tm-empty', text: 'No apps are open.' })]));
      }

      refresh();
      updateStorage().then(refresh);
      const tick = setInterval(refresh, 1000);
      const slow = setInterval(() => updateStorage().then(refresh), 10000);
      win.on('close', () => { clearInterval(tick); clearInterval(slow); });
    },
  });
})();
