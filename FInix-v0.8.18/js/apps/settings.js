/* ==========================================================
   FInix app — Settings
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const S = F.settings;

  F.apps.register({
    id: 'settings', name: 'Settings', icon: '⚙️', description: 'Appearance, account, storage and about',
    width: 860, height: 580, minWidth: 580, minHeight: 400, singleton: true,

    init(win, args = {}) {
      const TABS = [['appearance', '🎨', 'Appearance'], ['account', '🔒', 'Account'], ['storage', '💾', 'Storage'], ['about', 'ℹ️', 'About']];
      const nav = el('div', { class: 'set-nav' });
      const pane = el('div', { class: 'set-pane' });
      win.body.append(el('div', { class: 'set' }, nav, pane));

      TABS.forEach(([id, icon, label]) => {
        nav.append(el('button', { dataset: { id }, onclick: () => show(id) }, el('span', { text: icon }), label));
      });

      const h2 = (t) => el('h2', { text: t });
      const h3 = (t) => el('h3', { text: t });

      function show(id) {
        nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
        pane.replaceChildren();
        ({ appearance, account, storage, about })[id]();
      }

      /* ---------- Appearance ---------- */
      function appearance() {
        const rerender = () => { const y = pane.scrollTop; show('appearance'); pane.scrollTop = y; };
        pane.append(
          h2('Appearance'),
          h3('Theme'),
          el('div', { class: 'set-row' }, ['light', 'dark'].map((t) =>
            el('button', { class: `theme-card ${t}` + (S.get('theme') === t ? ' active' : ''), onclick: () => { S.set('theme', t); rerender(); } },
              el('span', { class: 'tc-prev' }), el('span', { text: t === 'light' ? 'Light' : 'Dark' })))),
          h3('Accent colour'),
          el('div', { class: 'set-row' }, S.accents.map((c) =>
            el('button', { class: 'swatch' + (S.get('accent') === c ? ' active' : ''), title: c, style: { background: c }, onclick: () => { S.set('accent', c); rerender(); } }))),
          h3('Wallpaper'),
          el('div', { class: 'wall-grid' }, [
            ...S.wallpapers.map((w) =>
              el('button', { class: 'wall' + (S.get('wallpaper') === w.id ? ' active' : ''), style: { background: w.css }, onclick: () => { S.set('wallpaper', w.id); rerender(); } }, w.name)),
            el('button', { class: 'wall' + (S.get('wallpaper') === 'custom' ? ' active' : ''),
              style: S.hasPhoto() ? { background: `url("${S.photo()}") center / cover no-repeat` } : { background: 'var(--surface-2)', color: 'var(--text)' },
              onclick: async () => { if (await S.choosePhoto()) rerender(); } },
              S.hasPhoto() ? 'Your photo' : 'Choose a photo…'),
          ]),
          ...(S.hasPhoto() ? [el('div', { class: 'set-row' },
            el('button', { class: 'btn ghost', text: 'Remove photo', onclick: () => { S.removePhoto(); rerender(); } }))] : []),
          h3('Desktop widgets'),
          el('div', { class: 'set-row' },
            el('div', { class: 'seg' },
              el('button', { class: S.get('widgets') ? 'active' : '', text: 'Show', onclick: () => { S.set('widgets', true); rerender(); } }),
              el('button', { class: !S.get('widgets') ? 'active' : '', text: 'Hide', onclick: () => { S.set('widgets', false); rerender(); } }))),
          el('p', { class: 'set-note', text: 'A clock and a storage panel on the right of the desktop.' }),
          h3('Night mode'),
          el('div', { class: 'set-row' },
            el('div', { class: 'seg' },
              el('button', { class: !S.get('night').on ? 'active' : '', text: 'Off', onclick: () => { S.set('night', { ...S.get('night'), on: false }); rerender(); } }),
              el('button', { class: S.get('night').on ? 'active' : '', text: 'On at set times', onclick: () => { S.set('night', { ...S.get('night'), on: true }); rerender(); } }))),
          el('div', { class: 'set-row night-times' },
            ['from', 'to'].map((key) => {
              const input = el('input', { class: 'input night-input', type: 'time', 'aria-label': key === 'from' ? 'Night starts' : 'Night ends' });
              input.value = S.get('night')[key];
              input.addEventListener('change', () => { if (input.value) S.set('night', { ...S.get('night'), [key]: input.value }); });
              return el('label', { class: 'night-time' }, key === 'from' ? 'From ' : 'To ', input);
            })),
          el('p', { class: 'set-note', text: S.get('night').on ? (S.isNight() ? 'Night mode is on now.' : 'Night mode starts at the set time.') : 'Night mode is off.' }),
          h3('Start-up animation'),
          el('div', { class: 'intro-grid' }, F.intros.list.map((t) =>
            el('button', { class: 'intro-card' + (S.get('intro') === t.id ? ' active' : ''), 'aria-pressed': String(S.get('intro') === t.id), onclick: () => { S.set('intro', t.id); rerender(); } },
              el('span', { class: 'ic-name', text: t.name }),
              el('span', { class: 'ic-desc', text: t.description })))),
          el('div', { class: 'set-row' }, el('button', { class: 'btn', text: '▶ Preview', onclick: () => F.splash.preview(S.get('intro')) }))),
        pane.append(
          h3('Clock'),
          el('div', { class: 'seg' },
            el('button', { class: S.get('clock24') ? '' : 'active', text: '12-hour', onclick: () => { S.set('clock24', false); rerender(); } }),
            el('button', { class: S.get('clock24') ? 'active' : '', text: '24-hour', onclick: () => { S.set('clock24', true); rerender(); } })));
      }

      /* ---------- Account (name, password, lock) ---------- */
      function account() {
        const who = F.account.info() || { name: '' };
        const field = (type, placeholder, label) => el('input', { class: 'input set-input', type, placeholder, 'aria-label': label, autocomplete: type === 'password' ? 'new-password' : 'off' });
        const nameIn = field('text', 'Your name', 'Your name');
        nameIn.value = who.name;
        nameIn.maxLength = 40;
        const oldPw = field('password', 'Current password', 'Current password');
        const newPw = field('password', `New password (at least ${F.account.MIN_PW} characters)`, 'New password');
        const newPw2 = field('password', 'Confirm new password', 'Confirm new password');

        const fail = (e) => F.ui.toast(e.message || String(e), { type: 'error' });

        pane.append(
          h2('Account'),
          h3('Name'),
          el('div', { class: 'set-row' }, nameIn, el('button', { class: 'btn', text: 'Save name', onclick: () => {
            try { F.account.rename(nameIn.value); F.ui.toast('Name saved', { type: 'success' }); } catch (e) { fail(e); }
          } })),
          h3('Password'),
          el('div', { class: 'set-col' }, oldPw, newPw, newPw2),
          el('div', { class: 'set-row' }, el('button', { class: 'btn primary', text: 'Change password', onclick: async () => {
            if (newPw.value !== newPw2.value) { fail(new Error('The new passwords do not match')); return; }
            try {
              await F.account.changePassword(oldPw.value, newPw.value);
              oldPw.value = newPw.value = newPw2.value = '';
              F.ui.toast('Password changed', { type: 'success' });
            } catch (e) { fail(e); }
          } })),
          h3('Auto-lock'),
          el('div', { class: 'seg', role: 'group', 'aria-label': 'Lock after being idle' }, [0, 1, 5, 15, 30].map((m) =>
            el('button', { class: (S.get('autoLock') || 0) === m ? 'active' : '', text: m ? `${m} min` : 'Never',
              onclick: () => { S.set('autoLock', m); show('account'); } }))),
          el('p', { class: 'set-note', text: 'The screen locks by itself after this long with no keys, mouse or touch.' }),
          h3('Screen'),
          el('div', { class: 'set-row' }, el('button', { class: 'btn', text: '🔒 Lock screen', onclick: () => F.lock.lockNow() })),
          el('p', { class: 'set-note', text: 'FInix asks for your password at start-up and when you lock the screen. The password is kept only in this browser. Files are not encrypted, so anyone with access to this browser can still read them.' }));
      }

      /* ---------- Storage ---------- */
      async function storage() {
        pane.append(h2('Storage'), el('p', { class: 'set-note', text: 'Loading…' }));
        const u = await F.vfs.usage();
        let est = null;
        try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { /* unsupported */ }
        if (!pane.isConnected) return;
        pane.replaceChildren(h2('Storage'));
        pane.append(
          h3('Your FInix files'),
          el('p', { class: 'set-note', text: `${F.util.formatSize(u.bytes)} in ${u.files} file${u.files === 1 ? '' : 's'} and ${Math.max(0, u.folders - 7)} custom folder(s).` }));
        if (est && est.quota) {
          const pct = Math.max(0.5, (est.usage / est.quota) * 100);
          pane.append(
            h3('Browser storage'),
            el('div', { class: 'meter' }, el('span', { style: { width: pct + '%' } })),
            el('p', { class: 'set-note', text: `${F.util.formatSize(est.usage)} used of about ${F.util.formatSize(est.quota)} available to this site.` }));
        }
        pane.append(
          h3('Manage'),
          el('div', { class: 'set-row' },
            el('button', { class: 'btn', text: '📁 Open Explorer', onclick: () => F.apps.launch('explorer', { path: '/' }) }),
            el('button', { class: 'btn danger', text: 'Erase FInix…', onclick: eraseAll })),
          el('p', { class: 'set-note', text: 'Erasing deletes every file, app, password and setting FInix stores in this browser, then starts a new setup.' }));
      }

      async function eraseAll() {
        const ok = await F.ui.confirm('This permanently deletes all your FInix files, your password and your settings in this browser. Continue?', { title: 'Erase FInix', okLabel: 'Erase everything', danger: true });
        if (!ok) return;
        await F.account.eraseAll();
        location.reload();
      }

      /* ---------- About ---------- */
      function about() {
        const kbd = (t) => el('span', { class: 'kbd', text: t });
        pane.append(
          el('div', { class: 'about-logo', text: 'Fi' }),
          h2('FInix'),
          el('p', { class: 'set-note', text: `Version ${F.version}. A browser-based operating system built with plain HTML, CSS and JavaScript. No frameworks, no build step.` }),
          h3('Shortcuts'),
          el('ul', { class: 'set-list' },
            el('li', {}, kbd('Ctrl'), ' + ', kbd('Space'), ' opens Spotlight search'),
            el('li', {}, kbd('Ctrl'), ' + ', kbd('Shift'), ' + ', kbd('L'), ' locks the screen'),
            el('li', {}, 'Double-click a title bar to full screen. Drag a window to the top or side edges to snap it.'),
            el('li', {}, kbd('Ctrl'), ' + ', kbd('S'), ' saves in Write, Code and Notepad'),
            el('li', {}, kbd('F2'), ' rename · ', kbd('Del'), ' Trash · ', kbd('Ctrl'), ' + ', kbd('C'), ' / ', kbd('X'), ' / ', kbd('V'), ' on the desktop and in Explorer')),
          h3('Apps installed'),
          el('p', { class: 'set-note', text: F.apps.list().map((a) => `${a.icon} ${a.name}`).join('   ') }));
      }

      // open on the tab asked for (Spotlight uses this), or Appearance
      const tabFor = (a) => (a && ['appearance', 'account', 'storage', 'about'].includes(a.tab) ? a.tab : 'appearance');
      show(tabFor(args));
      return { handleArgs: (a) => show(tabFor(a)) };
    },
  });
})();
