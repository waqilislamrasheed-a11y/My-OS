/* ==========================================================
   FInix kernel — Desktops: several desktops (spaces), each with its own windows.
   Switch with the numbers in the menu bar, or Ctrl + Left / Right.
   Right-click a number to remove that desktop (its windows move to the one before it).
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  let box = null;

  // Ctrl + Left/Right is word movement in text fields, so those shortcuts stay out of editors
  const isEditing = (e) => {
    const t = e.target;
    return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  };

  function deskMenu(e, i) {
    const { count } = F.wm.desks();
    F.ui.contextMenu(e.clientX, e.clientY, [
      { label: 'Remove Desktop ' + (i + 1), icon: '🗑️', danger: true, disabled: count <= 1,
        action: () => {
          F.wm.removeDesk(i);
          F.ui.toast(`Desktop ${i + 1} removed. Its windows moved to the desktop before it.`);
        } },
    ]);
  }

  function render() {
    if (!box) return;
    const { count, current, max } = F.wm.desks();
    const nodes = [];
    for (let i = 0; i < count; i++) {
      nodes.push(el('button', {
        class: 'desk-btn', title: `Desktop ${i + 1}`, 'aria-label': `Desktop ${i + 1}`,
        'aria-pressed': String(i === current),
        onclick: () => F.wm.switchDesk(i),
        oncontextmenu: (e) => { e.preventDefault(); deskMenu(e, i); },
      }, String(i + 1)));
    }
    nodes.push(el('button', {
      class: 'desk-btn desk-add', title: count >= max ? `Up to ${max} desktops` : 'New desktop',
      'aria-label': 'New desktop', disabled: count >= max,
      onclick: () => F.wm.addDesk(),
    }, '+'));
    box.replaceChildren(...nodes);
  }

  document.addEventListener('keydown', (e) => {
    if (F.lock.isLocked() || !e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || isEditing(e)) return;
    const { count, current } = F.wm.desks();
    if (e.key === 'ArrowLeft' && current > 0) { e.preventDefault(); F.wm.switchDesk(current - 1); }
    else if (e.key === 'ArrowRight' && current < count - 1) { e.preventDefault(); F.wm.switchDesk(current + 1); }
  });

  F.events.on('desk:change', render);
  F.events.on('wm:update', render);

  function init() {
    box = document.getElementById('mb-desks');
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  F.desktops = { render };
})();
