/* ==========================================================
   FInix kernel — start-up animation
   The boot intro is the static #splash in index.html. It is dressed
   with the theme chosen in Settings (js/kernel/splash-themes.js) and
   runs from page load. Settings → Preview plays a copy of it over
   the desktop. The choreography is CSS (css/splash.css); this file
   does the time-based JavaScript: the emblem turns, the embers rise,
   the progress bar moves, skip works, the blink is played, and the
   sound effects are made in the browser (no sound files).

   Sound needs one click or key press first, so the boot intro waits
   on "Click or press any key to begin" until then, and plays in full.

   F.splash.step(p, text)     real progress (0..1) and a message
   F.splash.ready()           resolves when the intro may end
   F.splash.finish(onShut)    plays the blink; calls onShut with the lids shut
   F.splash.preview(themeId)  plays one theme over the desktop, then removes it
   ========================================================== */
(function () {
  const F = window.FInix;
  const systemReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SKIP_AFTER = 700;       // ignore skip presses in the first moments
  const HOLD = 4500;            // ms from start before the blink: the title gets its moment
  const HOLD_MINIMAL = 900;
  const IMPACT_AT = 2000;       // the impact in css/splash.css: the impact sound plays here

  F.settings.load();            // the chosen intro is stored in settings
  const bootRoot = document.getElementById('splash');
  const TEMPLATE = bootRoot.cloneNode(true);   // a clean copy for previews
  let uidSeq = 0;

  /* ---------- sound: made in the browser, no sound files ----------
     Browsers let sound play only after a click or key press. The boot
     intro waits for that first press; then the whole intro plays with sound. */
  let audioCtx = null;          // null: not made yet; false: no Web Audio here
  let audioOut = null;
  function audio() {
    if (audioCtx === null) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = AC ? new AC() : false;
      } catch (e) { audioCtx = false; }
      if (audioCtx) {
        audioOut = audioCtx.createGain();
        audioOut.gain.value = 0.6;
        audioOut.connect(audioCtx.destination);
      }
    }
    return audioCtx || null;
  }

  const gates = [];             // intros waiting for the first press: each is a begin()
  function release() { gates.splice(0).forEach((begin) => begin()); }
  function unlock() {
    const ctx = audio();
    if (!ctx) return;
    if (ctx.state === 'running') release();
    else ctx.resume().then(release, () => {});
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((type) =>
    window.addEventListener(type, unlock, true));

  function noiseSource(ctx, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  // a gain that swells and dies away over `seconds`
  function envelope(ctx, t, peak, seconds) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    g.connect(audioOut);
    return g;
  }

  // Each theme picks a sound set (theme.sound) whose voices are named below.
  // A theme without one uses the default set.
  const SOUND_SETS = {
    default: { start: 'swish', impact: 'impact', letter: 'tick', close: 'blink' },
    sharingan: { start: 'sheen', impact: 'drum', letter: 'glass', close: 'shut' },
    'six-eyes': { start: 'hum', impact: 'boom', letter: 'pluck', close: 'fold' },
  };

  // the sounds: each one starts at time t
  const VOICES = {
    swish(ctx, t) {                      // the slash crosses the screen
      const src = noiseSource(ctx, 0.5);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 1.2;
      band.frequency.setValueAtTime(500, t);
      band.frequency.exponentialRampToValueAtTime(2600, t + 0.4);
      src.connect(band);
      band.connect(envelope(ctx, t, 0.5, 0.45));
      src.start(t);
    },
    impact(ctx, t) {                     // the impact: a noise blast and a low thump
      const src = noiseSource(ctx, 1.4);
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(1400, t);
      low.frequency.exponentialRampToValueAtTime(120, t + 1.2);
      src.connect(low);
      low.connect(envelope(ctx, t, 0.6, 1.3));
      src.start(t);
      const thump = ctx.createOscillator();
      thump.frequency.setValueAtTime(110, t);
      thump.frequency.exponentialRampToValueAtTime(35, t + 0.6);
      thump.connect(envelope(ctx, t, 0.8, 0.7));
      thump.start(t);
      thump.stop(t + 0.7);
    },
    tick(ctx, t, freq) {                 // one bright tick per title letter
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(envelope(ctx, t, 0.25, 0.25));
      osc.start(t);
      osc.stop(t + 0.25);
    },
    chime(ctx, t) {                      // Simple fade and reduced motion: one soft chime
      [660, 990].forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(freq, t);
        osc.connect(envelope(ctx, t, 0.2, 1.0));
        osc.start(t);
        osc.stop(t + 1.0);
      });
    },
    blink(ctx, t) {                      // the lids close
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(250, t + 0.18);
      osc.connect(envelope(ctx, t, 0.25, 0.2));
      osc.start(t);
      osc.stop(t + 0.2);
    },
    // Sharingan set: an eye that wakes, a taiko-like drum, bell tones and a double click.
    sheen(ctx, t) {                      // the eye wakes: a bright glide with a shimmer of air
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(1400, t);
      osc.frequency.exponentialRampToValueAtTime(3200, t + 0.35);
      osc.connect(envelope(ctx, t, 0.18, 0.55));
      osc.start(t);
      osc.stop(t + 0.55);
      const src = noiseSource(ctx, 0.6);
      const hi = ctx.createBiquadFilter();
      hi.type = 'highpass';
      hi.frequency.setValueAtTime(3000, t);
      hi.frequency.exponentialRampToValueAtTime(7000, t + 0.4);
      src.connect(hi);
      hi.connect(envelope(ctx, t, 0.2, 0.5));
      src.start(t);
    },
    drum(ctx, t) {                       // the impact: a low drum body with a short skin crack
      const body = ctx.createOscillator();
      body.frequency.setValueAtTime(70, t);
      body.frequency.exponentialRampToValueAtTime(30, t + 0.9);
      body.connect(envelope(ctx, t, 0.9, 1.0));
      body.start(t);
      body.stop(t + 1.0);
      const crack = noiseSource(ctx, 0.05);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.8;
      band.frequency.setValueAtTime(1800, t);
      crack.connect(band);
      band.connect(envelope(ctx, t, 0.35, 0.06));
      crack.start(t);
    },
    glass(ctx, t, freq) {                // one bell per title letter, with inharmonic overtones
      [[1, 0.2], [2.76, 0.08], [5.4, 0.04]].forEach(([ratio, peak]) => {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(freq * ratio, t);
        osc.connect(envelope(ctx, t, peak, 0.9));
        osc.start(t);
        osc.stop(t + 0.9);
      });
    },
    shut(ctx, t) {                       // the lids close: two quick falling clicks
      [[0, 1400, 0.22], [0.09, 800, 0.16]].forEach(([dt, f, peak]) => {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(f, t + dt);
        osc.frequency.exponentialRampToValueAtTime(f * 0.6, t + dt + 0.08);
        osc.connect(envelope(ctx, t + dt, peak, 0.12));
        osc.start(t + dt);
        osc.stop(t + dt + 0.12);
      });
    },
    // Six Eyes set: a bright sweep, a deep sub drop, soft plucks and air drawn in.
    hum(ctx, t) {                        // the eyes open: a sawtooth sweeping up through a filter
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.exponentialRampToValueAtTime(3000, t + 0.4);
      osc.connect(lp);
      lp.connect(envelope(ctx, t, 0.16, 0.5));
      osc.start(t);
      osc.stop(t + 0.5);
    },
    boom(ctx, t) {                       // the impact: a deep sub drop with a hollow shimmer above it
      const sub = ctx.createOscillator();
      sub.frequency.setValueAtTime(55, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 1.2);
      sub.connect(envelope(ctx, t, 0.9, 1.3));
      sub.start(t);
      sub.stop(t + 1.3);
      const hollow = ctx.createOscillator();
      hollow.type = 'triangle';
      hollow.frequency.setValueAtTime(1760, t);
      hollow.frequency.exponentialRampToValueAtTime(440, t + 0.5);
      hollow.connect(envelope(ctx, t, 0.12, 0.6));
      hollow.start(t);
      hollow.stop(t + 0.6);
    },
    pluck(ctx, t, freq) {                // one soft pluck per title letter
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(envelope(ctx, t, 0.22, 0.4));
      osc.start(t);
      osc.stop(t + 0.4);
    },
    fold(ctx, t) {                       // the lids close: air drawn in, then a small click
      const src = noiseSource(ctx, 0.4);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 2;
      band.frequency.setValueAtTime(800, t);
      band.frequency.exponentialRampToValueAtTime(1600, t + 0.3);
      const swell = ctx.createGain();
      swell.gain.setValueAtTime(0.0001, t);
      swell.gain.exponentialRampToValueAtTime(0.3, t + 0.3);
      swell.gain.setValueAtTime(0.0001, t + 0.31);
      swell.connect(audioOut);
      src.connect(band);
      band.connect(swell);
      src.start(t);
      const click = ctx.createOscillator();
      click.frequency.setValueAtTime(1000, t + 0.32);
      click.frequency.exponentialRampToValueAtTime(400, t + 0.4);
      click.connect(envelope(ctx, t + 0.32, 0.2, 0.1));
      click.start(t + 0.32);
      click.stop(t + 0.44);
    },
  };

  // play one sound now; while sound is still blocked, it is skipped
  function play(name, arg) {
    const ctx = audio();
    if (!ctx || ctx.state !== 'running') return;
    VOICES[name](ctx, ctx.currentTime + 0.01, arg);
  }

  // Give a stage its theme: classes, emblem, kanji and impact shapes.
  function dress(root, theme) {
    uidSeq += 1;
    const uid = `s${uidSeq}`;
    const reduce = systemReduce || !!theme.minimal;
    root.className = ['sp', theme.cls, reduce ? 'reduce' : ''].filter(Boolean).join(' ');
    root.dataset.theme = theme.id;
    root.querySelector('.sp-emblem').innerHTML = theme.emblem ? theme.emblem(uid) : '';
    root.querySelector('.sp-kanji').textContent = theme.kanji || '';
    root.querySelectorAll('.sp-splat path').forEach((path, i) => {
      if (theme.splats && theme.splats[i]) path.setAttribute('d', theme.splats[i]);
    });
  }

  // Run a dressed stage: the canvas, the emblem's turn, the bar, skip, the sound and the blink.
  // A gated stage (the boot intro, until the first press) shows its message and waits.
  function start(root, theme, gated) {
    const reduce = root.classList.contains('reduce');
    const canvas = root.querySelector('.sp-fx');
    const ctx = canvas.getContext('2d');
    const bar = root.querySelector('.sp-fill');
    const msg = root.querySelector('.sp-msg');
    const hint = root.querySelector('.sp-hint');
    const spin = root.querySelector('[data-spin]');
    const dir = theme.spin == null ? 1 : theme.spin;
    const [emberA, emberB] = theme.embers || ['#ff7a3d', '#ffd6b0'];
    const hold = reduce ? HOLD_MINIMAL : HOLD;
    const set = SOUND_SETS[theme.sound] || SOUND_SETS.default;
    let t0 = null;                 // the intro's clock: set when the intro begins
    const elapsed = () => (t0 === null ? 0 : performance.now() - t0);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    let progress = 0;      // real progress reported by the caller
    let shown = 0;         // what the bar shows: never ahead of real progress
    let lastText = '';     // the latest step message, shown once the intro begins
    let skipAsked = false;
    let running = true;
    let W = 0;
    let H = 0;
    const motes = [];
    const timers = [];     // sound cues still to come

    const cue = (ms, name, arg) => timers.push(setTimeout(() => play(name, arg), ms));

    // the intro begins: its clock starts, its sound cues are timed, and the gate message goes
    function begin() {
      if (t0 !== null) return;
      t0 = performance.now();
      root.classList.remove('wait');
      if (hint) hint.style.visibility = '';
      if (lastText) msg.textContent = lastText;
      if (reduce) cue(300, 'chime');     // Simple fade and reduced motion: one soft chime
      else {
        cue(140, set.start);             // the slash, or the eye waking
        cue(IMPACT_AT, set.impact);      // the impact
        for (let i = 0; i < 5; i++) cue(3300 + i * 80, set.letter, 660 + i * 110);   // the title letters, rising
      }
    }

    if (gated) {
      root.classList.add('wait');
      if (hint) hint.style.visibility = 'hidden';
      msg.textContent = 'Click or press any key to begin';
      gates.push(begin);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function mote(anywhere) {
      const hot = Math.random() < 0.72;
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : H + 12,
        vx: (Math.random() - 0.5) * 0.35,
        vy: hot ? 0.5 + Math.random() * 1.3 : 0.15 + Math.random() * 0.3,
        r: hot ? 0.8 + Math.random() * 1.6 : 1.4 + Math.random() * 2.2,
        hot,
        w: Math.random() * Math.PI * 2,
      };
    }

    function frame() {
      if (!running) return;
      const t = elapsed();
      if (!reduce) {
        const boost = t > 1900 && t < 2900 ? 2.8 : 1;   // the impact sends the embers up fast
        ctx.clearRect(0, 0, W, H);
        for (const m of motes) {
          m.y -= m.vy * boost;
          m.x += m.vx + Math.sin(t / 700 + m.w) * 0.25;
          if (m.y < -12) Object.assign(m, mote(false));
          ctx.globalAlpha = m.hot ? 0.9 : 0.5;
          ctx.fillStyle = m.hot ? emberA : emberB;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // the emblem turns slowly, and faster as start-up progresses
        if (spin) spin.setAttribute('transform', `rotate(${((t * 0.06 + shown * 540) * dir).toFixed(2)})`);
      }
      shown = Math.min(progress, t / hold);
      bar.style.width = (shown * 100).toFixed(2) + '%';
      if (theme.tick) theme.tick(root, shown);   // a theme may fill parts of its emblem with the bar
      requestAnimationFrame(frame);
    }

    function step(p, text) {
      progress = Math.max(progress, Math.min(1, p));
      if (text) {
        lastText = text;
        if (t0 !== null) msg.textContent = text;
      }
    }

    function ready() {
      return new Promise((resolve) => {
        const check = () => {
          if (progress >= 1 && (skipAsked || elapsed() >= hold)) resolve();
          else setTimeout(check, 50);
        };
        check();
      });
    }

    function askSkip(e) {
      if (e.type === 'keydown' && !['Enter', ' ', 'Escape'].includes(e.key)) return;
      if (skipAsked || elapsed() < SKIP_AFTER) return;
      skipAsked = true;
      e.preventDefault();
    }

    async function finish(onShut) {
      timers.forEach((id) => clearTimeout(id));   // a skip drops the cues still to come
      if (!reduce) play(set.close);               // the lids close
      if (reduce) {
        if (onShut) onShut();
        root.classList.add('fade');
        await sleep(460);
      } else {
        root.classList.add('leaving');   // the lids close
        await sleep(500);
        if (onShut) onShut();            // the lock screen is built behind the closed lids
        await sleep(60);
        root.classList.add('open');      // the lids part
        await sleep(720);
      }
      running = false;
      root.removeEventListener('click', askSkip);
      document.removeEventListener('keydown', askSkip);
      window.removeEventListener('resize', resize);
      root.remove();
    }

    root.addEventListener('click', askSkip);
    document.addEventListener('keydown', askSkip);
    window.addEventListener('resize', resize);
    resize();
    for (let i = 0; i < 64; i++) motes.push(mote(true));
    requestAnimationFrame(frame);
    if (!gated) begin();
    return { step, ready, finish };
  }

  // The boot intro, dressed with the chosen theme. It waits for the first press, so sound can play.
  const bootTheme = F.intros.get(F.settings.get('intro'));
  dress(bootRoot, bootTheme);
  const bootAudio = audio();
  const boot = start(bootRoot, bootTheme, !!bootAudio && bootAudio.state !== 'running');

  // Settings → Preview: a fresh copy of the stage, run over the desktop.
  function preview(themeId) {
    const theme = F.intros.get(themeId);
    const root = TEMPLATE.cloneNode(true);
    root.removeAttribute('id');
    root.setAttribute('aria-label', `Preview: ${theme.name}`);
    dress(root, theme);
    document.body.append(root);
    const ctl = start(root, theme, false);
    ctl.step(1, `Preview: ${theme.name}`);
    return ctl.ready().then(() => ctl.finish());
  }

  F.splash = {
    step: boot.step,
    ready: boot.ready,
    finish: boot.finish,
    preview,
  };
})();
