/* ==========================================================
   FInix kernel — start-up animation themes
   A theme gives the emblem its shape and colours. The timeline,
   the impact, the manga wipe, the title card and the blink are
   shared by every theme (js/kernel/splash.js, css/splash.css).

   A theme is an object:
     id, name, description   shown in Settings
     kanji                   vertical text under the title ('' for none)
     emblem(uid)             SVG markup for the centre; uid keeps ids unique
     spin                    how fast the emblem turns (negative = backwards)
     embers                  two colours for the rising sparks
     splats                  three SVG path shapes for the impact
     sound                   name of its sound set in js/kernel/splash.js ('' uses the default)
     cls                     extra class on the stage, for colour overrides in CSS
     minimal                 true: no animation, just the title and a fade
     tick(root, shown)       optional: called each frame with the bar (0..1), to fill parts of the emblem

   Add a theme by adding one object to the list at the bottom.
   ========================================================== */
(function () {
  const F = window.FInix;

  // impact shapes: an ink splash for the Sharingan, light shards for the Six Eyes
  const INK = 'M100 14 C128 38 150 26 166 52 C186 80 170 104 184 124 C166 150 130 152 112 184 C92 166 54 182 36 158 C16 136 30 110 16 88 C34 62 64 60 76 40 C84 26 92 22 100 14 Z';
  const SHARDS = [
    'M30 40 L150 20 L110 120 Z',
    'M120 30 L186 150 L100 176 L70 96 Z',
    'M16 120 L92 70 L84 186 Z',
  ];

  /* ---------- Sharingan: three tomoe turn in a red iris ---------- */
  const sharingan = {
    id: 'sharingan',
    name: 'Sharingan',
    description: 'The red eye of the Uchiha. Three tomoe turn as it wakes.',
    kanji: '起動中',
    spin: 1,
    sound: 'sharingan',
    embers: ['#ff7a3d', '#ffd6b0'],
    splats: [INK, INK, INK],
    emblem: (uid) => `
      <svg class="sp-svg" viewBox="-100 -100 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="iris-${uid}" cx="0" cy="0" r="92" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#ff5a44"/>
            <stop offset=".55" stop-color="#d7131f"/>
            <stop offset="1" stop-color="#5c0510"/>
          </radialGradient>
          <g id="tomoe-${uid}">
            <circle cx="0" cy="-58" r="15"/>
            <path d="M-15 -58 Q-2 -36 0 -8 Q2 -36 15 -58 Z"/>
          </g>
        </defs>
        <g data-spin>
          <circle r="92" fill="url(#iris-${uid})"/>
          <circle r="92" fill="none" stroke="#050203" stroke-width="5"/>
          <g fill="#050203">
            <g transform="rotate(0)"><g class="tm-pop d1"><use href="#tomoe-${uid}"/></g></g>
            <g transform="rotate(120)"><g class="tm-pop d2"><use href="#tomoe-${uid}"/></g></g>
            <g transform="rotate(240)"><g class="tm-pop d3"><use href="#tomoe-${uid}"/></g></g>
          </g>
          <circle class="sp-pupil" r="18" fill="#050203"/>
        </g>
        <g class="sp-glint"><ellipse cx="-36" cy="-42" rx="8" ry="4.5" transform="rotate(-40 -36 -42)" fill="#fff"/></g>
      </svg>`,
  };

  /* ---------- Six Eyes: six eyes open around a limitless sphere ---------- */
  const eyeAt = (i, uid) => `
          <g transform="rotate(${i * 60})">
            <g class="six-eye" style="animation-delay:${(0.9 + i * 0.09).toFixed(2)}s">
              <g transform="translate(0 -62)">
                <path d="M-21 0 Q0 -24 21 0 Q0 24 -21 0 Z" fill="#06182e" stroke="#9fe2ff" stroke-width="2"/>
                <circle r="9.5" fill="url(#iris-${uid})"/>
                <circle r="3.8" fill="#02050b"/>
                <circle cx="-3.2" cy="-3.2" r="1.5" fill="#ffffff"/>
              </g>
            </g>
          </g>`;

  const sixEyes = {
    id: 'six-eyes',
    name: 'Six Eyes',
    description: 'Six eyes open around a sphere of blue light, as Gojo does.',
    kanji: '六眼',
    spin: -0.5,
    sound: 'six-eyes',
    embers: ['#7fd8ff', '#e6f6ff'],
    splats: SHARDS,
    cls: 'theme-six-eyes',
    emblem: (uid) => `
      <svg class="sp-svg" viewBox="-100 -100 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="iris-${uid}" cx="0" cy="0" r="10" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#ffffff"/>
            <stop offset=".45" stop-color="#7fd8ff"/>
            <stop offset="1" stop-color="#1a5fb4"/>
          </radialGradient>
          <radialGradient id="orb-${uid}" cx="0" cy="0" r="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#ffffff"/>
            <stop offset=".35" stop-color="#bfeaff"/>
            <stop offset=".75" stop-color="#2a7fd6"/>
            <stop offset="1" stop-color="#0b3f8a" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <circle class="sp-orb" r="30" fill="url(#orb-${uid})"/>
        <g data-spin>
          <circle r="62" fill="none" stroke="#7fd8ff" stroke-opacity=".35" stroke-dasharray="2 6"/>
          ${[0, 1, 2, 3, 4, 5].map((i) => eyeAt(i, uid)).join('')}
        </g>
        <circle class="sp-core" r="11" fill="#ffffff"/>
      </svg>`,
  };

  /* ---------- Block build: a tower of blocks drops into a dark grid ---------- */
  const BLOCK_PAL = [
    { top: '#8fe06b', left: '#4f9d3a', right: '#2f6b25' },   // grass
    { top: '#b07a45', left: '#7c4f2a', right: '#5a3619' },   // dirt
    { top: '#c9d3de', left: '#838f9e', right: '#5b6573' },   // stone
  ];
  // pixel chunks that break away at the impact
  const PIXELS = [
    'M10 20 H60 V70 H10 Z M70 80 H100 V110 H70 Z',
    'M40 10 H100 V50 H40 Z M110 60 H150 V100 H110 Z M20 120 H60 V160 H20 Z',
    'M30 30 H70 V70 H30 Z M90 110 H130 V150 H90 Z',
  ];

  // a stepped tower of 14 blocks in isometric view, scaled and centred
  function blockTower() {
    const A = 30, B = 17.32, H = 30;   // half a tile wide, half a tile tall, one block high
    const spots = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) spots.push([i, j, 0]);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) spots.push([i, j, 1]);
    spots.push([0, 0, 2]);
    // build order: bottom layer first, back to front
    spots.sort((a, b) => (a[2] - b[2]) || (a[0] + a[1] - b[0] - b[1]));
    const cubes = spots.map(([i, j, k]) => ({ sx: (i - j) * A, sy: (i + j) * B - k * H, k }));
    const minX = Math.min(...cubes.map((c) => c.sx - A));
    const maxX = Math.max(...cubes.map((c) => c.sx + A));
    const minY = Math.min(...cubes.map((c) => c.sy - B));
    const maxY = Math.max(...cubes.map((c) => c.sy + B + H));
    const scale = Math.min(1, 168 / Math.max(maxX - minX, maxY - minY));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const block = (c, n) => {
      const { sx, sy } = c;
      const p = BLOCK_PAL[c.k];
      return `<g class="blk" style="animation-delay:${(0.35 + n * 0.075).toFixed(3)}s">
            <polygon points="${sx},${sy - B} ${sx + A},${sy} ${sx},${sy + B} ${sx - A},${sy}" fill="${p.top}"/>
            <polygon points="${sx - A},${sy} ${sx},${sy + B} ${sx},${sy + B + H} ${sx - A},${sy + H}" fill="${p.left}"/>
            <polygon points="${sx},${sy + B} ${sx + A},${sy} ${sx + A},${sy + H} ${sx},${sy + B + H}" fill="${p.right}"/>
          </g>`;
    };
    return `
      <svg class="sp-svg" viewBox="-100 -100 200 200" aria-hidden="true">
        <g transform="scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})">
          ${cubes.map(block).join('')}
        </g>
      </svg>`;
  }

  const blockBuild = {
    id: 'block-build',
    name: 'Block build',
    description: 'Blocks drop into a dark grid one at a time, then the name is built from blocks.',
    kanji: '建築',
    embers: ['#7ce06a', '#e9ffd6'],
    splats: PIXELS,
    cls: 'theme-block-build',
    emblem: () => blockTower(),
  };

  /* ---------- Crafting grid: ingredients fill a 3x3 grid as loading goes on ---------- */
  // original geometric ingredients, one per slot
  const CRAFT_ITEMS = [
    '<rect x="-10" y="-10" width="20" height="20" rx="2" fill="#f2b24a"/><rect x="-10" y="-10" width="20" height="6" rx="2" fill="#ffd98a"/>',
    '<rect x="-3" y="-13" width="6" height="26" rx="2" fill="#b98a4e" transform="rotate(35)"/>',
    '<path d="M0 -12 L10 0 L0 12 L-10 0 Z" fill="#7fd8ff"/>',
    '<path d="M0 -12 L3.5 -4 L12 -3.5 L5.5 2 L7.5 11 L0 6.5 L-7.5 11 L-5.5 2 L-12 -3.5 L-3.5 -4 Z" fill="#ffe27a"/>',
    '<path d="M4 -12 L-6 2 L0 2 L-4 12 L6 -2 L0 -2 Z" fill="#ffd23f"/>',
    '<path d="M0 -12 C8 -4 10 3 5 8 C1 12 -6 11 -8 5 C-10 0 -6 -6 0 -12 Z" fill="#6fd08c"/>',
    '<circle r="8" fill="none" stroke="#e0b35a" stroke-width="4"/>',
    '<path d="M0 -12 L10 -6 L10 6 L0 12 L-10 6 L-10 -6 Z" fill="#c79bff"/>',
    '<circle r="9.5" fill="#ff7a5c"/><circle cx="-3.2" cy="-3.2" r="2.4" fill="#ffd0c4"/>',
  ];

  // the crafting panel: a 3x3 grid, an arrow, and the result slot with the logo
  function craftingTable() {
    const slots = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const n = r * 3 + c, x = -96 + c * 40, y = -58 + r * 40;
      slots.push(`<rect class="cg-slot" style="--k:${n}" x="${x}" y="${y}" width="34" height="34" rx="5"/>
        <g transform="translate(${x + 17} ${y + 17})"><g class="cg-item">${CRAFT_ITEMS[n]}</g></g>`);
    }
    return `
      <svg class="sp-svg" viewBox="-110 -110 220 220" aria-hidden="true">
        <rect class="cg-panel" x="-106" y="-84" width="212" height="168" rx="14"/>
        ${slots.join('')}
        <path class="cg-arrow" d="M24 -8 H40 V-16 L54 0 L40 16 V8 H24 Z"/>
        <g class="cg-out">
          <rect class="cg-frame" x="58" y="-20" width="40" height="40" rx="8"/>
          <text class="cg-logo" x="78" y="0">Fi</text>
        </g>
      </svg>`;
  }

  const FULL_AT = 0.8;   // the grid is full at 80% of the bar, so the result shows before the blink
  const craftingGrid = {
    id: 'crafting-grid',
    name: 'Crafting grid',
    description: 'Ingredients drop into a 3x3 grid as loading goes on. When it is full, the result lights up.',
    kanji: '工作台',
    embers: ['#f2b24a', '#fff1c4'],
    cls: 'theme-crafting-grid',
    emblem: () => craftingTable(),
    // one ingredient per ninth of the bar, so the grid never gets ahead of real loading
    tick(root, shown) {
      const n = Math.min(9, Math.floor((shown / FULL_AT) * 9 + 1e-9));
      if (Number(root.dataset.filled) === n) return;
      root.dataset.filled = String(n);
      root.querySelectorAll('.cg-item').forEach((el, i) => el.classList.toggle('in', i < n));
      const out = root.querySelector('.cg-out');
      if (out) out.classList.toggle('lit', n === 9);
    },
  };

  /* ---------- Creeper blast: a green block monster walks up, charges, and blows up ---------- */
  // an original pixel face: two dark eyes, a stepped mouth, and two feet
  const CREEPER_PAL = { g: '#4fa33a', l: '#6cc24a', d: '#2e7a22', k: '#0a0d09' };
  const CREEPER_FACE = [
    'dglgggdg',
    'ggdggggl',
    'gkkggkkg',
    'gkkggkkg',
    'ggggggdg',
    'gggkkggg',
    'ggkkkkgg',
    'gkgkkgkg',
    '.dd..dd.',
  ];

  // one 20-unit square per pixel, centred on 0,0; colour(ch) picks each fill
  function creeperPixels(colour) {
    const out = [];
    CREEPER_FACE.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch !== '.') out.push(`<rect x="${-80 + c * 20}" y="${-90 + r * 20}" width="20" height="20" fill="${colour(ch)}"/>`);
    }));
    return out.join('');
  }

  // 24 chunks start inside the face (hidden behind it) and fly out at the blast
  function creeperBits() {
    const out = [];
    for (let i = 0; i < 24; i++) {
      const x = -77 + (i % 8) * 20, y = -87 + Math.floor(i / 8) * 20;
      const a = i * 2.39996;                  // golden angle, so the chunks spread evenly
      const dist = 150 + (i % 4) * 22;
      const fill = [CREEPER_PAL.g, CREEPER_PAL.d, CREEPER_PAL.l, CREEPER_PAL.k][i % 4];
      out.push(`<rect class="cr-bit" x="${x}" y="${y}" width="14" height="14" fill="${fill}" style="--dx:${(Math.cos(a) * dist).toFixed(1)}px;--dy:${(Math.sin(a) * dist).toFixed(1)}px;--r:${(i * 47) % 360}deg"/>`);
    }
    return out.join('');
  }

  // grey pixel smoke that rises after the blast
  function creeperSmoke() {
    const puffs = [[-60, -40], [-10, -70], [40, -30], [70, 10], [-45, 30], [15, 40]];
    return puffs.map(([x, y], i) =>
      `<rect class="cr-smoke" x="${x - 22}" y="${y - 22}" width="44" height="44" fill="${i % 2 ? '#5f7a63' : '#4d6250'}" style="animation-delay:${(2.05 + i * 0.06).toFixed(2)}s"/>`).join('');
  }

  function creeperMonster() {
    return `
      <svg class="sp-svg" viewBox="-110 -110 220 220" aria-hidden="true">
        <g class="cr-smokes">${creeperSmoke()}</g>
        <g class="cr-bob">
          <g>${creeperBits()}</g>
          <g class="cr-body">
            ${creeperPixels((ch) => CREEPER_PAL[ch])}
            <g class="cr-charge">${creeperPixels(() => '#eaffdc')}</g>
          </g>
        </g>
      </svg>`;
  }

  const creeper = {
    id: 'creeper',
    name: 'Creeper blast',
    description: 'A green block monster walks up, flickers as its fuse burns, then blows up.',
    kanji: '爆発',
    embers: ['#b8ff6a', '#ffb347'],
    cls: 'theme-creeper',
    emblem: () => creeperMonster(),
  };

  /* ---------- Simple fade: no animation at all ---------- */
  const simple = {
    id: 'minimal',
    name: 'Simple fade',
    description: 'No animation. The name and a progress bar, then a fade.',
    kanji: '',
    minimal: true,
    emblem: null,
  };

  const list = [sharingan, sixEyes, blockBuild, craftingGrid, creeper, simple];

  F.intros = {
    list,
    get(id) { return list.find((t) => t.id === id) || list[0]; },
  };
})();
