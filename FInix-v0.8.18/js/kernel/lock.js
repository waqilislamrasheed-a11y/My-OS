/* ==========================================================
   FInix kernel — lock screen and first-run account setup
   setup()        first run: create a name and password
   unlockScreen() shown at start-up when an account exists
   lockNow()      from the FInix menu; returns when unlocked
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  let lockEl = null;
  let clockTimer = null;

  const stamp = () => {
    const d = new Date();
    return {
      time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: !F.settings.get('clock24') }),
      date: d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }),
    };
  };

  function clockBlock() {
    const s = stamp();
    return el('div', { class: 'lk-clock' },
      el('div', { class: 'lk-time', text: s.time }),
      el('div', { class: 'lk-date', text: s.date }));
  }

  function tickClock() {
    const s = stamp();
    const t = lockEl.querySelector('.lk-time');
    const d = lockEl.querySelector('.lk-date');
    if (t && t.textContent !== s.time) t.textContent = s.time;
    if (d && d.textContent !== s.date) d.textContent = s.date;
  }

  function shake(card) {
    card.classList.remove('shake');
    void card.offsetWidth; // restart the animation
    card.classList.add('shake');
  }

  function show(view) {
    lockEl.replaceChildren(view);
    lockEl.classList.remove('hidden', 'leaving');
    document.body.classList.add('locked');
    if (!clockTimer) clockTimer = setInterval(tickClock, 1000);
  }

  function hide() {
    lockEl.classList.add('leaving');
    setTimeout(() => {
      lockEl.classList.add('hidden');
      lockEl.classList.remove('leaving');
      lockEl.replaceChildren();
      document.body.classList.remove('locked');
      const os = document.getElementById('os');
      os.classList.add('arrive');
      setTimeout(() => os.classList.remove('arrive'), 900);
    }, 480);
  }

  /* ---------------- first-run setup ---------------- */
  function setupView(resolve) {
    const name = el('input', { class: 'lk-input', type: 'text', placeholder: 'Your name', maxlength: '40', autocomplete: 'name', spellcheck: 'false', 'aria-label': 'Your name' });
    const pw = el('input', { class: 'lk-input', type: 'password', placeholder: `Password (at least ${F.account.MIN_PW} characters)`, autocomplete: 'new-password', 'aria-label': 'Password' });
    const pw2 = el('input', { class: 'lk-input', type: 'password', placeholder: 'Confirm password', autocomplete: 'new-password', 'aria-label': 'Confirm password' });
    const msg = el('div', { class: 'lk-msg', role: 'alert' });
    const go = el('button', { class: 'lk-btn', type: 'submit', text: 'Create account' });
    const card = el('form', { class: 'lk-card lk-setup' },
      el('div', { class: 'lk-logo', text: 'Fi' }),
      el('h1', { class: 'lk-h', text: 'Welcome to FInix' }),
      el('p', { class: 'lk-sub', text: 'Create your account. You will enter this password each time FInix starts.' }),
      name, pw, pw2, msg, go,
      el('p', { class: 'lk-note', text: 'The password is kept only in this browser and cannot be recovered. If you forget it, the only way back is to erase FInix.' }));
    card.addEventListener('submit', async (e) => {
      e.preventDefault();
      msg.textContent = '';
      if (pw.value !== pw2.value) { msg.textContent = 'The passwords do not match'; shake(card); pw2.select(); return; }
      go.disabled = true;
      try {
        await F.account.create(name.value, pw.value);
        hide();
        resolve();
      } catch (err) {
        msg.textContent = err.message;
        shake(card);
        go.disabled = false;
      }
    });
    setTimeout(() => name.focus(), 50);
    return el('div', { class: 'lk-stage' }, clockBlock(), card);
  }

  /* ---------------- unlock ---------------- */
  function lockView(resolve) {
    const who = F.account.info() || { name: 'FInix user' };
    const initials = who.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'F';
    const input = el('input', { class: 'lk-input lk-pw', type: 'password', placeholder: 'Password', autocomplete: 'current-password', 'aria-label': 'Password' });
    const msg = el('div', { class: 'lk-msg', role: 'status' });
    const go = el('button', { class: 'lk-go', type: 'submit', title: 'Unlock', 'aria-label': 'Unlock', text: '→' });
    const form = el('form', { class: 'lk-login' },
      el('div', { class: 'lk-avatar', text: initials }),
      el('div', { class: 'lk-name', text: who.name }),
      el('div', { class: 'lk-row' }, input, go),
      msg,
      el('button', { class: 'lk-link', type: 'button', text: 'Forgot password?', onclick: forgot }));

    let waitTimer = null;
    function tickWait() {
      const left = F.account.waitLeft();
      if (left > 0) {
        input.disabled = go.disabled = true;
        msg.textContent = `Too many wrong passwords. Try again in ${Math.ceil(left / 1000)} s.`;
        if (!waitTimer) waitTimer = setInterval(tickWait, 500);
      } else {
        input.disabled = go.disabled = false;
        if (waitTimer) { clearInterval(waitTimer); waitTimer = null; msg.textContent = ''; }
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!input.value || F.account.waitLeft()) { tickWait(); return; }
      go.disabled = true;
      const ok = await F.account.check(input.value).catch(() => false);
      if (ok) {
        F.account.clearFails();
        if (waitTimer) clearInterval(waitTimer);
        hide();
        resolve();
        return;
      }
      F.account.recordFail();
      input.value = '';
      msg.textContent = 'Incorrect password';
      shake(form);
      go.disabled = false;
      tickWait();
      input.focus();
    });

    async function forgot() {
      const ok = await F.ui.confirm(
        'This erases every file, app and setting in FInix in this browser, then starts a new setup. It cannot be undone.',
        { title: 'Erase FInix?', okLabel: 'Erase everything', danger: true });
      if (!ok) return;
      await F.account.eraseAll();
      location.reload();
    }

    tickWait();
    setTimeout(() => { if (!input.disabled) input.focus(); }, 50);
    return el('div', { class: 'lk-stage' }, clockBlock(), form);
  }

  /* ---------------- public ---------------- */
  function setup() {
    return new Promise((resolve) => show(setupView(resolve)));
  }
  function unlockScreen() {
    return new Promise((resolve) => show(lockView(resolve)));
  }
  function lockNow() {
    if (document.body.classList.contains('locked')) return Promise.resolve();
    return unlockScreen();
  }

  function init() {
    lockEl = document.getElementById('lock');
  }

  // Auto-lock: after the chosen idle time (Settings > Account) the screen locks by itself.
  // Any key, mouse move, click, scroll or touch counts as activity.
  let lastActive = Date.now();
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((type) =>
    window.addEventListener(type, () => { lastActive = Date.now(); }, { capture: true, passive: true }));
  setInterval(() => {
    const mins = F.settings.get('autoLock') || 0;
    if (!mins || document.body.classList.contains('locked') || !F.account.info()) return;
    if (Date.now() - lastActive >= mins * 60000) lockNow();
  }, 15000);

  F.lock = {
    init, setup, unlockScreen, lockNow,
    isLocked: () => document.body.classList.contains('locked'),
  };
})();
