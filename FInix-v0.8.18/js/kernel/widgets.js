/* ==========================================================
   FInix kernel — Desktop widgets
   A clock and a storage panel, floating on the right of the desktop
   under the wallpaper, below the windows. They let clicks through.
   Shown or hidden in Settings > Appearance.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  let box = null;
  let timer = null;

  function clock() {
    if (!box) return;
    const d = new Date();
    box.querySelector('.wg-time').textContent =
      d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: !F.settings.get('clock24') });
    box.querySelector('.wg-date').textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  }

  async function storage() {
    if (!box) return;
    const u = await F.vfs.usage();
    box.querySelector('.wg-files').textContent = `${u.files} file${u.files === 1 ? '' : 's'}`;
    box.querySelector('.wg-sub').textContent = `${F.util.formatSize(u.bytes)} in ${u.folders} folder${u.folders === 1 ? '' : 's'}`;
  }

  function show() {
    if (box) return;
    box = el('div', { class: 'wg-box', 'aria-label': 'Desktop widgets' },
      el('div', { class: 'wg-card wg-clock' },
        el('div', { class: 'wg-time' }),
        el('div', { class: 'wg-date' })),
      el('div', { class: 'wg-card wg-storage' },
        el('div', { class: 'wg-label', text: 'Your FInix files' }),
        el('div', { class: 'wg-big wg-files' }),
        el('div', { class: 'wg-sub' })));
    document.getElementById('os').insertBefore(box, document.getElementById('windows'));
    clock();
    storage();
    timer = setInterval(clock, 1000);
  }

  function hide() {
    if (!box) return;
    clearInterval(timer);
    box.remove();
    box = null;
  }

  // show or hide the widgets to match the setting
  function sync() {
    if (F.settings.get('widgets')) show(); else hide();
  }

  F.events.on('fs:change', storage);
  F.events.on('settings:change', (e) => { if (e.key === 'widgets') sync(); });

  F.widgets = { sync, show, hide, isShown: () => !!box };
})();
