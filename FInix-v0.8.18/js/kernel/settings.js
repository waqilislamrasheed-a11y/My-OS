/* FInix kernel — user settings (theme, accent, wallpaper, clock). Saved in localStorage.
   A wallpaper photo is kept under its own key, so the settings themselves stay small. */
(function () {
  const F = window.FInix;
  const KEY = 'finix.settings';
  const PHOTO_KEY = 'finix.wallpaper';

  const DEFAULTS = { theme: 'light', accent: '#0a84ff', wallpaper: 'glacier', clock24: false, intro: 'sharingan',
    night: { on: false, from: '20:00', to: '07:00' }, autoLock: 0, widgets: true, dock: null, alarms: [] };

  // Original abstract wallpapers (no artwork copied from any operating system)
  const WALLPAPERS = [
    { id: 'glacier', name: 'Glacier',
      css: 'radial-gradient(1000px 700px at 20% 10%, #a8edea88, transparent 60%), radial-gradient(900px 700px at 90% 90%, #6a85ff88, transparent 60%), linear-gradient(170deg, #0f2027, #203a43 55%, #2c5364)' },
    { id: 'dune', name: 'Dune',
      css: 'radial-gradient(1200px 800px at 15% 0%, #ffd6a5aa, transparent 60%), radial-gradient(1000px 800px at 90% 100%, #ff8fa3aa, transparent 60%), linear-gradient(160deg, #3a1c71, #d76d77 60%, #ffaf7b)' },
    { id: 'ember', name: 'Ember',
      css: 'radial-gradient(900px 700px at 80% 20%, #ff9a3c88, transparent 60%), linear-gradient(160deg, #1a0f2e, #5b1a4a 50%, #c2412d)' },
    { id: 'meadow', name: 'Meadow',
      css: 'radial-gradient(1000px 700px at 85% 10%, #d4fc7966, transparent 60%), linear-gradient(170deg, #0b3b2e, #1f6f50 60%, #6fbf8a)' },
    { id: 'nebula', name: 'Nebula',
      css: 'radial-gradient(1000px 700px at 30% 20%, #7f5af088, transparent 60%), radial-gradient(900px 700px at 80% 80%, #ff6ec488, transparent 60%), linear-gradient(160deg, #0b0a1e, #1c1645)' },
    { id: 'graphite', name: 'Graphite',
      css: 'linear-gradient(160deg, #e4e6eb, #9da2ad 60%, #4b4f5a)' },
  ];

  const ACCENTS = ['#0a84ff', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff'];

  let data = { ...DEFAULTS };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) data = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch (e) { /* ignore corrupt settings */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage full / blocked */ }
  }

  function textOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#1d1d1f' : '#ffffff';
  }

  // Night mode: on between two clock times (the range may cross midnight)
  function minutes(hhmm) {
    const [h, m] = String(hhmm).split(':').map(Number);
    return h * 60 + m;
  }
  function isNightNow(d = new Date()) {
    const n = data.night || {};
    if (!n.on) return false;
    const now = d.getHours() * 60 + d.getMinutes();
    const a = minutes(n.from), b = minutes(n.to);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a <= b ? now >= a && now < b : now >= a || now < b;
  }
  function ensureTint() {
    let t = document.getElementById('night-tint');
    if (!t) { t = document.createElement('div'); t.id = 'night-tint'; document.body.append(t); }
    return t;
  }

  function apply() {
    const root = document.documentElement;
    const night = isNightNow();
    root.dataset.theme = night ? 'dark' : data.theme;
    ensureTint().classList.toggle('on', night);
    root.style.setProperty('--accent', data.accent);
    root.style.setProperty('--accent-text', textOn(data.accent));
    root.style.setProperty('--wp', wallpaperCss());
  }

  // the wallpaper as CSS: the user's photo when it is chosen and kept, otherwise a built-in gradient
  function wallpaperCss() {
    const photo = readPhoto();
    if (data.wallpaper === 'custom' && photo) return `url("${photo}") center / cover no-repeat`;
    const wp = WALLPAPERS.find((w) => w.id === data.wallpaper) || WALLPAPERS[0];
    return wp.css;
  }

  function readPhoto() {
    try { return localStorage.getItem(PHOTO_KEY) || ''; } catch (e) { return ''; }
  }

  function savePhoto(dataUrl) {
    try { localStorage.setItem(PHOTO_KEY, dataUrl); return true; } catch (e) { return false; }   // storage full or blocked
  }

  // read an image file and shrink it to fit 1920 px, as a JPEG data URL
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#000';                       // transparent pixels become black, not white
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
      img.src = url;
    });
  }

  // ask for a picture from this computer: resolves to its data URL, or null when none is chosen
  function pickPhoto() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
      document.body.append(input);               // some browsers open the picker only for attached inputs
      input.onchange = () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) { resolve(null); return; }
        shrink(file).then(resolve, reject);
      };
      input.click();
    });
  }

  // choose a picture from this computer and use it as the wallpaper
  async function choosePhoto() {
    let dataUrl;
    try { dataUrl = await pickPhoto(); } catch (e) {
      F.ui.toast('That file could not be opened as a picture', { type: 'error' });
      return false;
    }
    if (!dataUrl) return false;
    if (!savePhoto(dataUrl)) {
      F.ui.toast('That picture is too large to keep in this browser. Try a smaller one.', { type: 'error' });
      return false;
    }
    F.settings.set('wallpaper', 'custom');
    F.ui.toast('Wallpaper changed');
    return true;
  }

  // forget the picture; if it was the wallpaper, go back to the default gradient
  function removePhoto() {
    try { localStorage.removeItem(PHOTO_KEY); } catch (e) { /* storage blocked */ }
    if (data.wallpaper === 'custom') F.settings.set('wallpaper', DEFAULTS.wallpaper);
    F.ui.toast('Photo removed');
  }

  F.settings = {
    wallpapers: WALLPAPERS,
    accents: ACCENTS,
    load,
    apply,
    get: (k) => data[k],
    set(k, v) {
      data[k] = v;
      save();
      apply();
      F.events.emit('settings:change', { key: k, value: v });
    },
    photo: readPhoto,
    hasPhoto: () => !!readPhoto(),
    choosePhoto,
    removePhoto,
    isNight: isNightNow,
  };

  // the clock moves on, so night mode can begin or end while the OS is open
  setInterval(apply, 30000);
})();
