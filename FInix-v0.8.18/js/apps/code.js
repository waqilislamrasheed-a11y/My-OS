/* ==========================================================
   FInix app — Code (code editor with live preview)
   • file tree of a folder, tabs, syntax colours, line numbers
   • Preview for HTML (linked CSS and JS files in the same folder
     are included) and Markdown. The preview runs in a sandboxed
     frame, so it cannot read FInix files or settings.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const vfs = F.vfs;

  const LANG = { js: 'js', mjs: 'js', css: 'css', html: 'html', htm: 'html', json: 'json', md: 'md', markdown: 'md', txt: 'txt' };
  const LANG_NAME = { js: 'JavaScript', css: 'CSS', html: 'HTML', json: 'JSON', md: 'Markdown', txt: 'Plain text' };
  const PREVIEWABLE = { html: true, md: true };

  /* ---------- syntax colouring (small, regex-based) ---------- */
  const KW_JS = 'const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|super|null|undefined|true|false|void|yield|static';
  const RULES = {
    js: [
      ['c', /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/],
      ['s', /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\[\s\S]|[^`\\])*`?/],
      ['n', /\b0x[\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?\b/],
      ['k', new RegExp(`\\b(?:${KW_JS})\\b`)],
    ],
    css: [
      ['c', /\/\*[\s\S]*?(?:\*\/|$)/],
      ['s', /"[^"\n]*"?|'[^'\n]*'?/],
      ['n', /#[\da-fA-F]{3,8}\b/],
      ['n', /-?\b\d*\.?\d+(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b/],
      ['k', /@[\w-]+/],
      ['p', /[\w-]+(?=\s*:)/],
      ['t', /[.#][A-Za-z_][\w-]*/],
    ],
    html: [
      ['c', /<!--[\s\S]*?(?:-->|$)/],
      ['t', /<\/?[A-Za-z][\w:-]*|\/?>/],
      ['a', /(?<=\s)[\w:-]+(?=\s*=)/],
      ['s', /"[^"]*"?|'[^']*'?/],
    ],
    json: [
      ['s', /"(?:\\.|[^"\\\n])*"?/],
      ['n', /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
      ['k', /\b(?:true|false|null)\b/],
    ],
    md: [
      ['k', /(?:^|(?<=\n))#{1,6} [^\n]*/],
      ['s', /`[^`\n]+`/],
      ['t', /\*\*[^*\n]+\*\*/],
      ['a', /\[[^\]\n]+\]\([^)\n]+\)/],
      ['c', /(?:^|(?<=\n))> [^\n]*/],
    ],
  };
  const compiled = {};
  function regexFor(lang) {
    if (!(lang in compiled)) {
      const rules = RULES[lang];
      compiled[lang] = rules ? new RegExp(rules.map(([, r]) => `(${r.source})`).join('|'), 'g') : null;
    }
    return compiled[lang];
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function highlight(code, lang) {
    const rules = RULES[lang];
    const re = regexFor(lang);
    if (!rules || !re) return esc(code);
    re.lastIndex = 0;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      let k = 1;
      while (k <= rules.length && m[k] === undefined) k++;
      out += esc(code.slice(last, m.index)) + `<span class="tk-${rules[k - 1][0]}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return out + esc(code.slice(last));
  }

  /* ---------- tiny Markdown → HTML (for the preview) ---------- */
  function inline(s) {
    let t = esc(s);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) =>
      /^\s*javascript:/i.test(url) ? text : `<a href="${url.replace(/"/g, '%22')}">${text}</a>`);
    return t;
  }
  function markdownToHtml(src) {
    const out = [];
    let list = null, code = null;
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    src.split('\n').forEach((line) => {
      if (/^```/.test(line)) {
        if (code === null) { closeList(); code = []; } else { out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); code = null; }
        return;
      }
      if (code !== null) { code.push(line); return; }
      const h = line.match(/^(#{1,6}) (.*)$/);
      const li = line.match(/^\s*[-*] (.*)$/);
      const bq = line.match(/^> ?(.*)$/);
      if (h) { closeList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); }
      else if (li) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(li[1])}</li>`); }
      else if (bq) { closeList(); out.push(`<blockquote>${inline(bq[1])}</blockquote>`); }
      else if (!line.trim()) closeList();
      else { closeList(); out.push(`<p>${inline(line)}</p>`); }
    });
    if (code !== null) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
    closeList();
    return out.join('\n');
  }
  const PAGE_CSS = 'body{font:15px/1.6 system-ui,sans-serif;color:#1d1d1f;max-width:760px;margin:24px auto;padding:0 20px}' +
    'code{font-family:ui-monospace,Consolas,monospace;background:#f2f2f5;padding:1px 5px;border-radius:4px}' +
    'pre{background:#f2f2f5;padding:12px;border-radius:8px;overflow:auto}pre code{background:none;padding:0}' +
    'blockquote{border-left:3px solid #d0d0d6;margin:0;padding-left:12px;color:#555}a{color:#0a64d6}';

  /* ---------- preview builder ---------- */
  async function buildPreview(tab, text) {
    if (tab.lang === 'md') {
      return `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE_CSS}</style></head><body>${markdownToHtml(text)}</body></html>`;
    }
    // Inline CSS and JS files that the page links to, when they exist in the same folder.
    const dir = vfs.dirname(tab.path);
    const linkRe = /<link\b[^>]*?href=["']([^"']+)["'][^>]*>/gi;
    const scriptRe = /<script\b[^>]*?src=["']([^"']+)["'][^>]*>\s*<\/script>/gi;
    const refs = new Set();
    [...text.matchAll(linkRe), ...text.matchAll(scriptRe)].forEach((m) => {
      if (!/^(https?:|\/\/|data:|blob:)/i.test(m[1])) refs.add(m[1]);
    });
    const files = new Map();
    for (const ref of refs) {
      const p = vfs.join(dir, ref.split(/[?#]/)[0]);
      const n = await vfs.stat(p).catch(() => null);
      if (n && n.type === 'file') files.set(ref, await vfs.readText(p));
    }
    let html = text.replace(linkRe, (tag, href) => {
      if (!files.has(href) || !/rel=["']?stylesheet/i.test(tag)) return tag;
      return `<style>${files.get(href)}</style>`;
    });
    html = html.replace(scriptRe, (tag, src) => {
      if (!files.has(src)) return tag;
      return `<script>${files.get(src).replace(/<\/script/gi, '<\\/script')}</script>`;
    });
    return html;
  }

  F.apps.register({
    id: 'code', name: 'Code', icon: '💻', description: 'Code editor with syntax colours and live preview',
    width: 1040, height: 660, minWidth: 560, minHeight: 360, singleton: false,
    opens: ['js', 'mjs', 'css', 'json', 'md', 'html', 'htm'],

    init(win, args) {
      const tabs = [];
      let active = -1;
      let root = '/Documents';
      const expanded = new Set();
      let previewOn = true;
      let previewTimer = null, treeTimer = null;
      let gutterLines = 0;

      /* ---------- layout ---------- */
      const side = el('div', { class: 'cd-side' });
      const sideHead = el('div', { class: 'cd-side-h' });
      const tabBar = el('div', { class: 'cd-tabs' });
      const ta = el('textarea', { class: 'cd-ta cd-layer', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off', 'aria-label': 'Code editor' });
      const hl = el('pre', { class: 'cd-hl cd-layer', 'aria-hidden': 'true' });
      const gutter = el('div', { class: 'cd-gutter', 'aria-hidden': 'true' });
      const empty = el('div', { class: 'cd-empty' },
        el('div', { class: 'cd-empty-t', text: 'No file open' }),
        el('div', { class: 'cd-empty-s', text: 'Pick a file in the sidebar, or press Ctrl+N to make a new one.' }));
      const stack = el('div', { class: 'cd-stack' }, hl, ta, empty);
      const editor = el('div', { class: 'cd-ed' }, gutter, stack);
      const frame = el('iframe', { class: 'cd-frame', title: 'Live preview', sandbox: 'allow-scripts allow-forms allow-modals' });
      const note = el('div', { class: 'cd-pv-note', text: '' });
      const preview = el('div', { class: 'cd-preview' }, frame, note);
      const split = el('div', { class: 'cd-split' }, editor, preview);
      const pvBtn = el('button', { class: 'cd-tbtn', title: 'Show or hide the preview (Ctrl+Shift+V)', 'aria-label': 'Toggle preview', text: 'Preview', onclick: () => togglePreview() });
      const refreshBtn = el('button', { class: 'cd-tbtn', title: 'Refresh preview', 'aria-label': 'Refresh preview', text: '⟳', onclick: () => refreshPreview(true) });
      const tabsRow = el('div', { class: 'cd-tabs-row' }, tabBar, el('div', { class: 'cd-tools' }, refreshBtn, pvBtn));
      const stLang = el('span', {}), stPos = el('span', {}), stSpaces = el('span', {}), stSaved = el('span', { class: 'grow' });
      const status = el('div', { class: 'cd-status' }, stSaved, stPos, stLang, stSpaces, el('span', { text: 'UTF-8' }));
      const main = el('div', { class: 'cd-main' }, tabsRow, split, status);
      const body = el('div', { class: 'cd-body' }, side, main);
      win.body.append(el('div', { class: 'cd' }, body));

      /* ---------- folder tree ---------- */
      function renderHead() {
        const name = root === '/' ? 'All files' : vfs.basename(root);
        sideHead.replaceChildren(
          el('span', { class: 'cd-side-t', text: name, title: root }),
          el('button', { class: 'icon-btn', title: 'New file', 'aria-label': 'New file', text: '＋', onclick: newFile }),
          el('button', { class: 'icon-btn', title: 'Open folder', 'aria-label': 'Open folder', text: '📁', onclick: openFolder }));
        if (!side.contains(sideHead)) side.prepend(sideHead);
      }
      async function branch(dir, depth) {
        const items = (await vfs.list(dir)).filter((n) => !n.path.startsWith('/Trash'));
        const out = [];
        for (const n of items) {
          const isDir = n.type === 'dir';
          const isOpen = expanded.has(n.path);
          const on = active >= 0 && tabs[active].path === n.path;
          out.push(el('button', {
            class: 'cd-node' + (on ? ' on' : ''), title: n.path, style: { paddingLeft: 8 + depth * 14 + 'px' },
            onclick: () => (isDir ? toggleDir(n.path) : openPath(n.path)),
          },
            el('span', { class: 'cd-chev', text: isDir ? (isOpen ? '▾' : '▸') : '' }),
            el('span', { class: 'cd-ico', text: F.util.iconFor(n) }),
            el('span', { class: 'cd-nm', text: F.util.displayName(n) })));
          if (isDir && isOpen) out.push(...(await branch(n.path, depth + 1)));
        }
        if (!items.length && depth === 0) out.push(el('div', { class: 'cd-none', text: 'This folder is empty' }));
        return out;
      }
      async function renderTree() {
        renderHead();
        const nodes = await branch(root, 0).catch(() => []);
        side.replaceChildren(sideHead, ...nodes);
      }
      function toggleDir(p) {
        expanded.has(p) ? expanded.delete(p) : expanded.add(p);
        renderTree();
      }
      function setRoot(dir) {
        root = dir;
        expanded.add(dir);
        renderTree();
      }
      async function openFolder() {
        const p = await F.ui.filePicker({ mode: 'folder', title: 'Open folder', startDir: root });
        if (p) setRoot(p);
      }

      /* ---------- tabs ---------- */
      function renderTabs() {
        tabBar.replaceChildren(...tabs.map((t, i) => el('div', {
          class: 'cd-tab' + (i === active ? ' on' : ''), title: t.path,
          onclick: () => activate(i),
          onauxclick: (e) => { if (e.button === 1) closeTab(i); },
        },
          el('span', { class: 'cd-tab-nm', text: t.name }),
          el('span', { class: 'cd-dirty', text: t.text !== t.saved ? '●' : '' }),
          el('button', { class: 'cd-x', title: 'Close tab', 'aria-label': 'Close tab', text: '×', onclick: (e) => { e.stopPropagation(); closeTab(i); } }))));
      }

      function captureActive() {
        if (active < 0) return;
        const t = tabs[active];
        t.text = ta.value;
        t.sel = [ta.selectionStart, ta.selectionEnd];
        t.scroll = ta.scrollTop;
      }

      function showTab(i) {
        const t = tabs[i];
        ta.value = t.text;
        ta.setSelectionRange(t.sel[0], t.sel[1]);
        ta.scrollTop = t.scroll || 0;
        empty.classList.add('hidden');
        ta.disabled = false;
        paint(true);
        win.setTitle(t.name);
        updateStatus();
        refreshPreview(true);
      }

      function activate(i) {
        if (i === active) return;
        captureActive();
        active = i;
        renderTabs();
        showTab(i);
        renderTree();
        ta.focus();
      }

      async function openPath(path) {
        const existing = tabs.findIndex((t) => t.path === path);
        if (existing >= 0) return activate(existing);
        const ext = vfs.ext(path);
        if (!(ext in LANG) && ext !== '') {
          F.ui.toast('Code opens text files only', { type: 'error' });
          return;
        }
        let text;
        try { text = await vfs.readText(path); }
        catch (e) { F.ui.toast(e.message, { type: 'error' }); return; }
        const lang = LANG[ext] || 'txt';
        tabs.push({ path, name: vfs.basename(path), lang, text, saved: text, sel: [0, 0], scroll: 0 });
        captureActive();
        active = tabs.length - 1;
        renderTabs();
        showTab(active);
        renderTree();
        ta.focus();
      }

      async function closeTab(i) {
        const t = tabs[i];
        if (t.text !== t.saved) {
          const choice = await F.ui.choice(`Save the changes to “${t.name}” before closing?`, [
            { label: 'Cancel', value: 'cancel', cancel: true },
            { label: "Don't Save", value: 'discard', danger: true },
            { label: 'Save', value: 'save', primary: true },
          ], 'Unsaved changes');
          if (choice === 'cancel' || choice == null) return false;
          if (choice === 'save' && !(await saveTab(i))) return false;
        }
        const wasActive = i === active;
        if (wasActive) captureActive();
        tabs.splice(i, 1);
        if (!tabs.length) {
          active = -1;
          ta.value = ''; paint(true);
          ta.disabled = true; empty.classList.remove('hidden');
          win.setTitle('Code');
          frame.removeAttribute('srcdoc');
          note.textContent = '';
        } else if (wasActive) {
          active = Math.min(i, tabs.length - 1);
          showTab(active);
        } else if (i < active) {
          active -= 1;
        }
        renderTabs();
        renderTree();
        updateStatus();
        return true;
      }

      async function saveTab(i) {
        const t = tabs[i];
        try {
          await vfs.write(t.path, t.text);
          t.saved = t.text;
          renderTabs();
          updateStatus();
          F.ui.toast('Saved ' + t.name);
          return true;
        } catch (e) {
          F.ui.toast('Could not save: ' + e.message, { type: 'error' });
          return false;
        }
      }
      const saveActive = () => (active >= 0 ? saveTab(active) : Promise.resolve(false));

      async function newFile() {
        const p = await F.fsops.newFile(root, 'untitled.html');
        if (p) { await renderTree(); openPath(p); }
      }

      /* ---------- editor painting ---------- */
      function paint(force) {
        const text = ta.value;
        const lang = active >= 0 ? tabs[active].lang : 'txt';
        hl.innerHTML = highlight(text, lang) + '\n';
        const lines = text.split('\n').length;
        if (force || lines !== gutterLines) {
          gutterLines = lines;
          let g = '';
          for (let i = 1; i <= lines; i++) g += i + '\n';
          gutter.textContent = g;
        }
        syncScroll();
      }
      function syncScroll() {
        hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft;
        gutter.scrollTop = ta.scrollTop;
      }

      function markEdited() {
        if (active < 0) return;
        tabs[active].text = ta.value;
        renderTabs();
        updateStatus();
        win.setTitle(tabs[active].name + (tabs[active].text !== tabs[active].saved ? ' — Edited' : ''));
        schedulePreview();
      }

      function updateStatus() {
        if (active < 0) {
          stLang.textContent = ''; stPos.textContent = ''; stSaved.textContent = ''; stSpaces.textContent = '';
          return;
        }
        const t = tabs[active];
        const pos = ta.selectionStart;
        const before = ta.value.slice(0, pos);
        const ln = before.split('\n').length;
        const col = pos - before.lastIndexOf('\n');
        stPos.textContent = `Ln ${ln}, Col ${col}`;
        stLang.textContent = LANG_NAME[t.lang] || 'Plain text';
        stSpaces.textContent = 'Spaces: 4';
        stSaved.textContent = t.text !== t.saved ? 'Unsaved changes' : 'Saved';
      }

      /* ---------- preview ---------- */
      function togglePreview() { setPreview(!previewOn); }
      function setPreview(on, quiet) {
        previewOn = on;
        preview.classList.toggle('hidden', !on);
        pvBtn.classList.toggle('on', on);
        if (on) refreshPreview(true);
        if (!quiet) ta.focus();
      }
      function schedulePreview() {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => refreshPreview(false), 280);
      }
      async function refreshPreview(now) {
        if (!previewOn || active < 0) return;
        const t = tabs[active];
        if (!PREVIEWABLE[t.lang]) {
          frame.removeAttribute('srcdoc');
          note.textContent = 'Preview works for HTML and Markdown files.';
          note.classList.remove('hidden');
          return;
        }
        note.classList.add('hidden');
        const built = await buildPreview(t, now ? t.text : ta.value).catch(() => t.text);
        if (active < 0 || tabs[active] !== t) return;
        frame.srcdoc = built;
      }

      /* ---------- editing keys ---------- */
      ta.addEventListener('input', () => { paint(false); markEdited(); });
      ta.addEventListener('scroll', syncScroll);
      ta.addEventListener('keyup', updateStatus);
      ta.addEventListener('click', updateStatus);
      ta.addEventListener('select', updateStatus);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          if (e.shiftKey) {
            const ls = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1;
            const m = ta.value.slice(ls).match(/^ {1,4}/);
            if (m) { ta.setSelectionRange(ls, ls + m[0].length); document.execCommand('delete'); }
          } else {
            document.execCommand('insertText', false, '    ');
          }
        } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
          e.preventDefault();
          const pos = ta.selectionStart;
          const ls = ta.value.lastIndexOf('\n', pos - 1) + 1;
          const indent = (ta.value.slice(ls, pos).match(/^[ \t]*/) || [''])[0];
          document.execCommand('insertText', false, '\n' + indent);
        }
      });

      /* ---------- menu bar and shortcuts ---------- */
      win.setMenus([
        { label: 'File', items: [
          { label: 'New File…', icon: '📄', shortcut: 'Ctrl+N', action: newFile },
          { label: 'Open Folder…', icon: '📁', action: openFolder },
          { separator: true },
          { label: 'Save', icon: '💾', shortcut: 'Ctrl+S', action: saveActive },
          { label: 'Close Tab', icon: '✕', shortcut: 'Ctrl+W', action: () => active >= 0 && closeTab(active) },
        ] },
        { label: 'Edit', items: [
          { label: 'Undo', icon: '↶', shortcut: 'Ctrl+Z', action: () => { ta.focus(); document.execCommand('undo'); } },
          { label: 'Redo', icon: '↷', shortcut: 'Ctrl+Y', action: () => { ta.focus(); document.execCommand('redo'); } },
          { separator: true },
          { label: 'Select All', icon: '▭', shortcut: 'Ctrl+A', action: () => { ta.focus(); ta.select(); } },
        ] },
        { label: 'View', items: [
          { label: 'Show Preview', icon: '👁', shortcut: 'Ctrl+Shift+V', action: togglePreview },
          { label: 'Refresh Preview', icon: '⟳', action: () => refreshPreview(true) },
        ] },
      ]);

      win.el.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey)) return;
        const k = e.key.toLowerCase();
        if (k === 's' && !e.shiftKey) { e.preventDefault(); saveActive(); }
        else if (k === 'n' && !e.shiftKey) { e.preventDefault(); newFile(); }
        else if (k === 'w' && !e.shiftKey) { e.preventDefault(); if (active >= 0) closeTab(active); }
        else if (k === 'v' && e.shiftKey) { e.preventDefault(); togglePreview(); }
      });

      /* ---------- window lifecycle ---------- */
      win.beforeClose = async () => {
        captureActive();
        const dirty = tabs.filter((t) => t.text !== t.saved);
        if (!dirty.length) return true;
        const choice = await F.ui.choice(`Save the changes to ${dirty.length} file${dirty.length === 1 ? '' : 's'} before closing?`, [
          { label: 'Cancel', value: 'cancel', cancel: true },
          { label: "Don't Save", value: 'discard', danger: true },
          { label: 'Save All', value: 'save', primary: true },
        ], 'Unsaved changes');
        if (choice === 'cancel' || choice == null) return false;
        if (choice === 'save') {
          for (const t of dirty) {
            try { await vfs.write(t.path, t.text); t.saved = t.text; }
            catch (e) { F.ui.toast('Could not save ' + t.name, { type: 'error' }); return false; }
          }
        }
        return true;
      };
      const offFs = F.events.on('fs:change', () => { clearTimeout(treeTimer); treeTimer = setTimeout(renderTree, 150); });
      win.on('close', () => { offFs(); clearTimeout(previewTimer); clearTimeout(treeTimer); });

      /* ---------- start ---------- */
      const startPath = args && args.path;
      renderTabs();
      ta.disabled = true;
      paint(true);
      if (startPath) {
        vfs.stat(startPath).then((n) => {
          if (n && n.type === 'dir') setRoot(startPath);
          else {
            setRoot(vfs.dirname(startPath));
            openPath(startPath);
          }
        });
      } else {
        setRoot(root);
      }
      renderTree();
    },
  });
})();
