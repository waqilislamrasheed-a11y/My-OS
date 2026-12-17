/* ==========================================================
   FInix kernel — Notification centre
   The list of recent messages (toasts), opened by clicking the
   clock in the menu bar. Click outside or press Escape to close.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  let panel = null;

  function ago(ts) {
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function render() {
    if (!panel) return;
    const list = F.ui.notifications();
    panel.querySelector('.nc-clear').disabled = !list.length;
    panel.querySelector('.nc-list').replaceChildren(...(list.length
      ? list.map((n) => el('div', { class: 'nc-item ' + n.type },
          el('div', { class: 'nc-msg', text: n.msg }),
          el('div', { class: 'nc-time', text: ago(n.at) })))
      : [el('div', { class: 'nc-empty', text: 'No notifications yet' })]));
  }

  function open() {
    if (panel) return;
    panel = el('div', { class: 'nc-panel', role: 'dialog', 'aria-label': 'Notifications' },
      el('div', { class: 'nc-head' },
        el('span', { class: 'nc-title', text: 'Notifications' }),
        el('button', { class: 'btn ghost nc-clear', text: 'Clear all', onclick: () => F.ui.clearNotifications() })),
      el('div', { class: 'nc-list' }));
    document.body.append(panel);
    render();
  }

  function close() {
    if (panel) { panel.remove(); panel = null; }
    const clock = document.getElementById('clock');
    if (clock) clock.classList.remove('open');
  }

  function toggle() {
    if (panel) { close(); return; }
    open();
    document.getElementById('clock').classList.add('open');
  }

  // a click outside the panel (other than the clock, which toggles it) closes it
  document.addEventListener('pointerdown', (e) => {
    if (!panel || panel.contains(e.target) || e.target.closest('#clock')) return;
    close();
  }, true);
  document.addEventListener('keydown', (e) => { if (panel && e.key === 'Escape') close(); });
  F.events.on('notify:change', render);

  document.getElementById('clock').addEventListener('click', toggle);

  F.notifications = { open, close, toggle, isOpen: () => !!panel };
})();
