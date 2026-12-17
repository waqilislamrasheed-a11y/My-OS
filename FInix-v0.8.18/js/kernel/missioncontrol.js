/* ==========================================================
   FInix kernel — Mission Control: an overview of every desktop and every open window.
   Open it with Ctrl + Up or the grid icon in the menu bar. Click a desktop to go there,
   or a window to bring it forward. Escape or a click on the backdrop closes it.
   Windows show as cards with their icon and title; live previews are not drawn.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  let overlay = null;

  // Ctrl + Up is text movement in text fields, so it stays out of editors
  const isEditing = (e) => {
    const t = e.target;
    return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  };
  const isOpen = () => !!overlay && overlay.classList.contains('open');

  function close() { if (overlay) overlay.classList.remove('open'); }

  function desktopCard(i, count, current, max) {
    return el('button', {
      class: 'mc-desk' + (i === current ? ' current' : ''), title: `Desktop ${i + 1}`,
      onclick: () => { close(); F.wm.switchDesk(i); },
    },
      el('span', { class: 'mc-thumb', text: String(i + 1) }),
      el('span', { class: 'mc-label', text: `Desktop ${i + 1}` }),
      el('span', { class: 'mc-count', text: windowsOn(i) }));
  }

  function windowsOn(i) {
    const n = F.wm.list().filter((w) => w.desk === i).length;
    return n === 1 ? '1 window' : `${n} windows`;
  }

  function render() {
    if (!overlay) return;
    const { count, current, max } = F.wm.desks();
    const desks = [];
    for (let i = 0; i < count; i++) desks.push(desktopCard(i, count, current, max));
    if (count < max) {
      desks.push(el('button', {
        class: 'mc-desk mc-add', title: 'New desktop',
        onclick: () => { F.wm.addDesk(); close(); },
      },
        el('span', { class: 'mc-thumb', text: '+' }),
        el('span', { class: 'mc-label', text: 'New desktop' })));
    }
    const wins = F.wm.list().map((w) => el('button', {
      class: 'mc-win', title: w.title,
      onclick: () => { close(); F.wm.focus(w); },
    },
      el('span', { class: 'mc-icon', text: w.icon }),
      el('span', { class: 'mc-title', text: w.title }),
      el('span', { class: 'mc-sub', text: `Desktop ${w.desk + 1}` + (w.minimized ? ' · minimized' : '') })));
    overlay.querySelector('.mc-desks').replaceChildren(...desks);
    overlay.querySelector('.mc-wins').replaceChildren(...(wins.length ? wins
      : [el('p', { class: 'mc-empty', text: 'No open windows. Open an app from the Dock or Spotlight.' })]));
  }

  function build() {
    if (overlay) return;
    overlay = el('div', { class: 'mc-overlay', id: 'mc', role: 'dialog', 'aria-label': 'Mission Control' },
      el('div', { class: 'mc-desks' }),
      el('div', { class: 'mc-wins' }));
    document.body.append(overlay);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  }

  function open() {
    if (F.lock.isLocked()) return;
    build();
    render();
    overlay.classList.add('open');
  }
  function toggle() { if (isOpen()) close(); else open(); }

  document.addEventListener('keydown', (e) => {
    if (F.lock.isLocked()) return;
    if (isOpen() && e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.key === 'ArrowUp' && !isEditing(e)) {
      e.preventDefault();
      toggle();
    }
  });

  // keep the overview current while it is open
  F.events.on('wm:update', () => { if (isOpen()) render(); });
  F.events.on('desk:change', () => { if (isOpen()) render(); });

  function init() {
    const btn = document.getElementById('mb-mission');
    if (btn) btn.addEventListener('click', toggle);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  F.missionControl = { open, close, toggle, isOpen };
})();
