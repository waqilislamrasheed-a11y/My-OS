/* ==========================================================
   FInix app — Clock: alarms, a timer, a stopwatch and a month calendar.
   Alarms and the timer are checked every second even when the Clock window is
   closed, so they still ring. The ring is a short beep plus a notice. Browsers
   may need one click on the page before a sound plays; the notice always shows.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());

  // ---------- state that outlives the window ----------
  const alarmsNow = () => { const a = F.settings.get('alarms'); return Array.isArray(a) ? a : []; };
  const saveAlarms = (list) => F.settings.set('alarms', list);
  const timer = { total: 5 * 60000, left: 5 * 60000, running: false, endAt: 0 };
  const stop = { running: false, since: 0, base: 0, laps: [] };
  const rang = new Set();   // "alarm id + date + time" keys, so an alarm rings once a minute

  let audio = null;
  function beep() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      [0, 0.35, 0.7].forEach((t) => {
        const o = audio.createOscillator(), g = audio.createGain();
        const at = audio.currentTime + t;
        o.type = 'sine'; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
        o.connect(g).connect(audio.destination);
        o.start(at); o.stop(at + 0.3);
      });
    } catch (e) { /* no sound available: the notice still shows */ }
  }
  function ring(label) { beep(); F.ui.toast('⏰ ' + label, { timeout: 8000 }); }

  setInterval(() => {
    const now = new Date();
    const time = hm(now), key = now.toDateString() + ' ' + time;
    alarmsNow().forEach((a) => {
      if (a.on && a.time === time && !rang.has(a.id + ' ' + key)) {
        rang.add(a.id + ' ' + key);
        ring(a.label || 'Alarm ' + a.time);
      }
    });
    if (timer.running && Date.now() >= timer.endAt) {
      timer.running = false; timer.left = 0;
      ring('Timer finished');
    }
  }, 1000);

  // ---------- formatting ----------
  const use24 = () => !!F.settings.get('clock24');
  function fmtTime(t) {               // "07:30" -> "7:30 AM", or "07:30" in 24-hour mode
    if (use24()) return t;
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
  }
  function fmtClock(d) {
    if (use24()) return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  }
  function fmtCountdown(ms) {
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }
  function fmtStop(ms) {
    return `${pad(Math.floor(ms / 60000))}:${pad(Math.floor((ms % 60000) / 1000))}.${pad(Math.floor((ms % 1000) / 10))}`;
  }

  // ---------- timer and stopwatch logic ----------
  function timerSet(ms) { if (timer.running || ms <= 0) return; timer.total = ms; timer.left = ms; }
  function timerStartPause() {
    if (timer.running) { timer.left = Math.max(0, timer.endAt - Date.now()); timer.running = false; }
    else {
      if (timer.left <= 0) timer.left = timer.total;
      timer.endAt = Date.now() + timer.left;
      timer.running = true;
    }
  }
  function timerReset() { timer.running = false; timer.left = timer.total; }

  const stopMs = () => stop.base + (stop.running ? Date.now() - stop.since : 0);
  function stopStartPause() {
    if (stop.running) { stop.base = stopMs(); stop.running = false; }
    else { stop.since = Date.now(); stop.running = true; }
  }
  function stopLap() {
    if (!stop.running) return;
    const total = stopMs(), prev = stop.laps.length ? stop.laps[stop.laps.length - 1].total : 0;
    stop.laps.push({ total, lap: total - prev });
  }
  function stopClear() { stop.running = false; stop.base = 0; stop.laps = []; }

  F.apps.register({
    id: 'clock', name: 'Clock', icon: '⏰', description: 'Alarms, a timer, a stopwatch and a calendar',
    width: 420, height: 520, minWidth: 360, minHeight: 440, singleton: true,

    init(win) {
      let tab = 'alarm';
      let view = new Date(); view.setDate(1);   // the month the calendar shows

      // ----- alarm -----
      const clkNow = el('div', { class: 'clk-big' });
      const clkDate = el('div', { class: 'clk-sub' });
      const timeIn = el('input', { type: 'time', value: '07:00', class: 'clk-input', 'aria-label': 'Alarm time' });
      const labelIn = el('input', { type: 'text', placeholder: 'Label', class: 'clk-input clk-grow', maxlength: '40', 'aria-label': 'Alarm label' });
      const alarmList = el('div', { class: 'clk-list' });

      function renderAlarms() {
        const list = alarmsNow().slice().sort((a, b) => a.time.localeCompare(b.time));
        alarmList.replaceChildren(...(list.length ? list.map(alarmRow) : [el('div', { class: 'clk-empty', text: 'No alarms yet. Pick a time above and press Add.' })]));
      }
      function alarmRow(a) {
        const toggle = el('input', { type: 'checkbox', class: 'clk-switch', 'aria-label': 'Alarm on', ...(a.on ? { checked: '' } : {}) });
        toggle.addEventListener('change', () => saveAlarms(alarmsNow().map((x) => (x.id === a.id ? { ...x, on: toggle.checked } : x))));
        return el('div', { class: 'clk-row' },
          el('div', { class: 'clk-alarm-time' + (a.on ? '' : ' off'), text: fmtTime(a.time) }),
          el('div', { class: 'clk-alarm-label', text: a.label || 'Alarm' }),
          toggle,
          el('button', { class: 'clk-icon', title: 'Delete alarm', 'aria-label': 'Delete alarm', onclick: () => { saveAlarms(alarmsNow().filter((x) => x.id !== a.id)); renderAlarms(); } }, '✕'));
      }
      function addAlarm() {
        if (!timeIn.value) { F.ui.toast('Pick a time for the alarm', { type: 'error' }); return; }
        saveAlarms(alarmsNow().concat({ id: Date.now().toString(36), time: timeIn.value, label: labelIn.value.trim(), on: true }));
        labelIn.value = '';
        renderAlarms();
      }
      const alarmPane = el('div', { class: 'clk-pane' }, clkNow, clkDate,
        el('div', { class: 'clk-form' }, timeIn, labelIn, el('button', { class: 'clk-btn primary', onclick: addAlarm }, 'Add')),
        alarmList);

      // ----- timer -----
      const timerDisp = el('div', { class: 'clk-big' });
      const tMin = el('input', { type: 'number', min: '0', max: '599', class: 'clk-input clk-num', 'aria-label': 'Minutes' });
      const tSec = el('input', { type: 'number', min: '0', max: '59', class: 'clk-input clk-num', 'aria-label': 'Seconds' });
      const startBtn = el('button', { class: 'clk-btn primary', onclick: () => {
        // A paused timer resumes its remaining time; an empty one takes the typed value
        if (!timer.running && timer.left <= 0) {
          const ms = readInputs();
          if (ms <= 0) { F.ui.toast('Set a time above zero', { type: 'error' }); return; }
          timerSet(ms);
        }
        timerStartPause(); tick();
      } }, 'Start');
      const resetBtn = el('button', { class: 'clk-btn', onclick: () => { timerReset(); showTimerInputs(); tick(); } }, 'Reset');
      function showTimerInputs() {
        tMin.value = Math.floor(timer.total / 60000);
        tSec.value = Math.floor((timer.total % 60000) / 1000);
      }
      // Typed values stay in the fields; only a non-zero duration replaces the timer
      function readInputs() { return ((+tMin.value || 0) * 60 + (+tSec.value || 0)) * 1000; }
      function fromInputs() {
        const ms = readInputs();
        if (ms > 0) timerSet(ms);
        tick();
      }
      tMin.addEventListener('change', fromInputs);
      tSec.addEventListener('change', fromInputs);
      const presets = [1, 5, 10, 15].map((m) => el('button', {
        class: 'clk-chip', onclick: () => { timerSet(m * 60000); showTimerInputs(); tick(); },
      }, m + ' min'));
      const timerPane = el('div', { class: 'clk-pane off' }, timerDisp,
        el('div', { class: 'clk-form center' }, tMin, el('span', { class: 'clk-sep', text: 'min' }), tSec, el('span', { class: 'clk-sep', text: 'sec' })),
        el('div', { class: 'clk-chips' }, ...presets),
        el('div', { class: 'clk-form center' }, resetBtn, startBtn));

      // ----- stopwatch -----
      const stopDisp = el('div', { class: 'clk-big' });
      const lapBtn = el('button', { class: 'clk-btn', onclick: () => { stopLap(); renderLaps(); tick(); } }, 'Lap');
      const stopResetBtn = el('button', { class: 'clk-btn', onclick: () => { stopClear(); renderLaps(); tick(); } }, 'Reset');
      const stopBtn = el('button', { class: 'clk-btn primary', onclick: () => { stopStartPause(); tick(); } }, 'Start');
      const lapList = el('div', { class: 'clk-list' });
      function renderLaps() {
        const rows = stop.laps.map((l, i) => el('div', { class: 'clk-row' },
          el('div', { class: 'clk-alarm-label', text: 'Lap ' + (i + 1) }),
          el('div', { class: 'clk-mono', text: fmtStop(l.lap) }),
          el('div', { class: 'clk-mono clk-muted', text: fmtStop(l.total) })));
        lapList.replaceChildren(...(rows.length ? rows.reverse() : [el('div', { class: 'clk-empty', text: 'Laps appear here while the stopwatch runs.' })]));
      }
      const stopPane = el('div', { class: 'clk-pane off' }, stopDisp,
        el('div', { class: 'clk-form center' }, lapBtn, stopResetBtn, stopBtn), lapList);

      // ----- calendar -----
      const calTitle = el('div', { class: 'clk-cal-title' });
      const calGrid = el('div', { class: 'clk-cal-grid', role: 'grid' });
      function renderCal() {
        calTitle.textContent = view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
        const today = new Date();
        const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((n) => el('div', { class: 'clk-cal-dow', text: n }));
        const start = new Date(view.getFullYear(), view.getMonth(), 1).getDay();
        const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
        for (let i = 0; i < start; i++) cells.push(el('div', { class: 'clk-cal-day empty' }));
        for (let d = 1; d <= days; d++) {
          const isToday = d === today.getDate() && view.getMonth() === today.getMonth() && view.getFullYear() === today.getFullYear();
          cells.push(el('div', { class: 'clk-cal-day' + (isToday ? ' today' : ''), text: String(d) }));
        }
        calGrid.replaceChildren(...cells);
      }
      const calPane = el('div', { class: 'clk-pane off' },
        el('div', { class: 'clk-cal-head' },
          el('button', { class: 'clk-icon', 'aria-label': 'Previous month', onclick: () => { view.setMonth(view.getMonth() - 1); renderCal(); } }, '‹'),
          calTitle,
          el('button', { class: 'clk-icon', 'aria-label': 'Next month', onclick: () => { view.setMonth(view.getMonth() + 1); renderCal(); } }, '›')),
        el('div', { class: 'clk-form center' }, el('button', { class: 'clk-btn', onclick: () => { view = new Date(); view.setDate(1); renderCal(); } }, 'Today')),
        calGrid);

      // ----- tabs -----
      const panes = { alarm: alarmPane, timer: timerPane, stop: stopPane, cal: calPane };
      const tabBtns = [['alarm', 'Alarm'], ['timer', 'Timer'], ['stop', 'Stopwatch'], ['cal', 'Calendar']].map(([id, label]) =>
        el('button', { class: 'clk-tab', onclick: () => show(id), 'aria-pressed': 'false', dataset: { tab: id } }, label));
      function show(id) {
        tab = id;
        tabBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === id)));
        Object.entries(panes).forEach(([k, p]) => p.classList.toggle('off', k !== id));
        if (id === 'alarm') renderAlarms();
        if (id === 'cal') renderCal();
        tick();
      }

      // ----- live display -----
      function tick() {
        const now = new Date();
        if (tab === 'alarm') {
          clkNow.textContent = fmtClock(now);
          clkDate.textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        }
        if (tab === 'timer') {
          timerDisp.textContent = fmtCountdown(timer.running ? Math.max(0, timer.endAt - Date.now()) : timer.left);
          startBtn.textContent = timer.running ? 'Pause' : 'Start';
        }
        if (tab === 'stop') {
          stopDisp.textContent = fmtStop(stopMs());
          stopBtn.textContent = stop.running ? 'Stop' : 'Start';
          lapBtn.disabled = !stop.running;
          stopResetBtn.disabled = stop.running;
        }
      }

      win.body.append(el('div', { class: 'clk' },
        el('div', { class: 'clk-seg', role: 'tablist' }, ...tabBtns),
        alarmPane, timerPane, stopPane, calPane));
      showTimerInputs();
      renderLaps();
      show('alarm');
      const iv = setInterval(tick, 250);
      // Keep the alarm list in step with changes made elsewhere (another window, or the 24-hour switch)
      const onSettings = (e) => { if (!e || e.key === 'alarms') renderAlarms(); };
      F.events.on('settings:change', onSettings);
      win.on('close', () => { F.events.off('settings:change', onSettings); clearInterval(iv); });
    },
  });
})();
