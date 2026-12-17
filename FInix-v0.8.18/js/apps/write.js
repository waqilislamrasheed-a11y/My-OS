/* ==========================================================
   FInix app — Write (word processor)
   Documents are saved as .html (Word and browsers can open them).
   Export to Word (.docx) and open .docx / .html / .txt files.
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  const FONTS = ['Calibri', 'Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'];
  const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
  const STYLES = [['p', 'Body text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['blockquote', 'Quote']];
  const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ic = (d) => `<svg class="wr-ic" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ICON = {
    left: ic('<path d="M2 3.5h12M2 6.5h8M2 9.5h12M2 12.5h8"/>'),
    center: ic('<path d="M2 3.5h12M4 6.5h8M2 9.5h12M4 12.5h8"/>'),
    right: ic('<path d="M2 3.5h12M6 6.5h8M2 9.5h12M6 12.5h8"/>'),
    justify: ic('<path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12"/>'),
    bullets: ic('<circle cx="3" cy="4" r="1.1"/><circle cx="3" cy="8" r="1.1"/><circle cx="3" cy="12" r="1.1"/><path d="M6 4h8M6 8h8M6 12h8"/>'),
    numbers: ic('<path d="M1.8 3v2.5M1.5 5.5h1.2M1.8 9.8c.6-.6 1.4-.2 1.2.5-.2.6-1.2.8-1.2 1.7h1.4M6 4h8M6 8h8M6 12h8"/>'),
    link: ic('<path d="M6.5 9.5l3-3M7 4.6l1.4-1.4a2.4 2.4 0 013.4 3.4L10.4 8M9 11.4l-1.4 1.4a2.4 2.4 0 01-3.4-3.4L5.6 8"/>'),
    hr: ic('<path d="M2 8h12M2 4.5h12M2 11.5h12" opacity=".35"/>'),
    indent: ic('<path d="M2 3.5h12M6 6.5h8M6 9.5h8M2 12.5h12M2 6.8l2.2 1.7L2 10.2"/>'),
    outdent: ic('<path d="M2 3.5h12M6 6.5h8M6 9.5h8M2 12.5h12M4.2 6.8L2 8.5l2.2 1.7"/>'),
  };

  F.apps.register({
    id: 'write', name: 'Write', icon: '✍️', description: 'Word processor: write, format and export to Word',
    width: 920, height: 660, minWidth: 520, minHeight: 380, singleton: false,
    opens: ['html', 'htm', 'docx'],

    init(win, args) {
      const vfs = F.vfs;
      const state = { path: null, name: 'Untitled document', dirty: false, range: null };

      /* ---------- layout ---------- */
      const fontSel = el('select', { class: 'wr-sel wr-font', title: 'Font', 'aria-label': 'Font' },
        FONTS.map((f) => el('option', { value: f, text: f })));
      const sizeSel = el('select', { class: 'wr-sel wr-size', title: 'Font size', 'aria-label': 'Font size' },
        SIZES.map((s) => el('option', { value: s, text: s })));
      sizeSel.value = '11';
      const styleSel = el('select', { class: 'wr-sel wr-style', title: 'Paragraph style', 'aria-label': 'Paragraph style' },
        STYLES.map(([v, t]) => el('option', { value: v, text: t })));
      const colorIn = el('input', { type: 'color', value: '#1d1d1f', class: 'wr-color', title: 'Text colour', 'aria-label': 'Text colour' });

      const page = el('div', { class: 'wr-page', contenteditable: 'true', spellcheck: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document' });
      const wc = el('span', { class: 'wr-count' });
      const saved = el('span', { class: 'wr-saved' });

      const tb = (icon, title, fn, cls = '') => el('button', { class: 'wr-btn ' + cls, title, 'aria-label': title, html: icon, onclick: fn });
      const bar = el('div', { class: 'wr-bar' },
        styleSel, fontSel, sizeSel,
        el('span', { class: 'wr-sep' }),
        tb('<b>B</b>', 'Bold (Ctrl+B)', () => run('bold'), 'b-bold'),
        tb('<i>I</i>', 'Italic (Ctrl+I)', () => run('italic'), 'b-italic'),
        tb('<u>U</u>', 'Underline (Ctrl+U)', () => run('underline'), 'b-underline'),
        tb('<s>S</s>', 'Strikethrough', () => run('strikeThrough'), 'b-strike'),
        colorIn,
        el('span', { class: 'wr-sep' }),
        tb(ICON.left, 'Align left', () => run('justifyLeft'), 'b-left'),
        tb(ICON.center, 'Align centre', () => run('justifyCenter'), 'b-center'),
        tb(ICON.right, 'Align right', () => run('justifyRight'), 'b-right'),
        tb(ICON.justify, 'Justify', () => run('justifyFull'), 'b-full'),
        el('span', { class: 'wr-sep' }),
        tb(ICON.bullets, 'Bulleted list', () => run('insertUnorderedList'), 'b-ul'),
        tb(ICON.numbers, 'Numbered list', () => run('insertOrderedList'), 'b-ol'),
        tb(ICON.outdent, 'Decrease indent', () => run('outdent')),
        tb(ICON.indent, 'Increase indent', () => run('indent')),
        el('span', { class: 'wr-sep' }),
        tb(ICON.link, 'Insert link', insertLink),
        tb(ICON.hr, 'Insert horizontal line', () => run('insertHorizontalRule')),
        tb('Tx', 'Clear formatting', () => run('removeFormat'), 'wr-text'));

      const scroll = el('div', { class: 'wr-scroll' }, page);
      const status = el('div', { class: 'wr-status' }, wc, el('span', { class: 'grow' }), saved);
      win.body.append(el('div', { class: 'wr' }, bar, scroll, status));

      /* ---------- selection & commands ---------- */
      const onSel = () => {
        const s = window.getSelection();
        if (!s || !s.rangeCount) return;
        const r = s.getRangeAt(0);
        if (page.contains(r.commonAncestorContainer)) { state.range = r.cloneRange(); updateState(); }
      };
      document.addEventListener('selectionchange', onSel);
      win.on('close', () => document.removeEventListener('selectionchange', onSel));

      function restoreSel() {
        page.focus();
        const s = window.getSelection();
        if (state.range && page.contains(state.range.commonAncestorContainer)) {
          s.removeAllRanges();
          s.addRange(state.range.cloneRange());
        }
      }

      function changed() {
        state.dirty = true;
        updateTitle(); updateCounts(); updateState();
      }

      function run(cmd, value) {
        restoreSel();
        document.execCommand(cmd, false, value);
        changed();
      }

      function setSize(pt) {
        restoreSel();
        const px = (pt * 4 / 3).toFixed(1) + 'px';
        const s = window.getSelection();
        if (s.rangeCount && s.isCollapsed) {
          // nothing selected: start a styled span so the next typing uses this size
          const r = s.getRangeAt(0);
          const span = el('span', { style: { fontSize: px } }, '​');
          r.insertNode(span);
          const nr = document.createRange();
          nr.setStart(span.firstChild, 1);
          nr.collapse(true);
          s.removeAllRanges(); s.addRange(nr);
        } else {
          document.execCommand('fontSize', false, '7');
          page.querySelectorAll('font[size="7"]').forEach((f) => {
            const sp = el('span', { style: { fontSize: px } });
            sp.innerHTML = f.innerHTML;
            f.replaceWith(sp);
          });
        }
        changed();
      }

      function setStyle(tag) {
        restoreSel();
        document.execCommand('formatBlock', false, tag);
        changed();
      }

      async function insertLink() {
        restoreSel();
        const url = await F.ui.prompt('Web address for the link', 'https://', { title: 'Insert link', okLabel: 'Insert' });
        if (!url || !url.trim()) return;
        if (/^\s*javascript:/i.test(url)) { F.ui.toast('That link is not allowed', { type: 'error' }); return; }
        restoreSel();
        document.execCommand('createLink', false, url.trim());
        changed();
      }

      fontSel.addEventListener('change', () => run('fontName', fontSel.value));
      sizeSel.addEventListener('change', () => setSize(Number(sizeSel.value)));
      styleSel.addEventListener('change', () => setStyle(styleSel.value));
      colorIn.addEventListener('input', () => run('foreColor', colorIn.value));
      // keep the text selection when a toolbar button is pressed
      bar.addEventListener('mousedown', (e) => { if (!e.target.closest('select, input')) e.preventDefault(); });

      function updateState() {
        bar.querySelectorAll('.wr-btn').forEach((b) => {
          const c = b.className;
          const map = { 'b-bold': 'bold', 'b-italic': 'italic', 'b-underline': 'underline', 'b-strike': 'strikeThrough' };
          Object.entries(map).forEach(([cls, cmd]) => { if (c.includes(cls)) b.classList.toggle('on', document.queryCommandState(cmd)); });
        });
        const block = (document.queryCommandValue('formatBlock') || 'p').toLowerCase().replace(/[<>]/g, '');
        const known = STYLES.map((s) => s[0]).includes(block) ? block : 'p';
        if (styleSel.value !== known) styleSel.value = known;
      }

      function updateCounts() {
        const t = page.innerText.trim();
        const words = t ? t.split(/\s+/).length : 0;
        wc.textContent = `${words} word${words === 1 ? '' : 's'} · ${t.length} characters`;
      }

      function updateTitle() {
        const name = state.name + (state.dirty ? ' — Edited' : '');
        win.setTitle(name);
        saved.textContent = state.dirty ? 'Not saved' : (state.path ? 'Saved' : '');
      }

      /* ---------- files ---------- */
      function sanitize(html) {
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        tpl.content.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form, template').forEach((n) => n.remove());
        tpl.content.querySelectorAll('*').forEach((n) => {
          [...n.attributes].forEach((a) => {
            if (/^on/i.test(a.name)) n.removeAttribute(a.name);
            else if (/^(href|src|action)$/i.test(a.name) && /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
          });
        });
        const wrap = document.createElement('div');
        wrap.append(tpl.content);
        return wrap.innerHTML;
      }

      const bodyOf = (text) => sanitize(new DOMParser().parseFromString(text, 'text/html').body.innerHTML);
      const textToHtml = (text) => text.split(/\r?\n/).map((l) => `<p>${esc(l) || '<br>'}</p>`).join('');
      const fileHtml = (title, body) =>
        `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${esc(title)}</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

      function loadHtml(html, path, name) {
        page.innerHTML = html || '<p><br></p>';
        state.path = path;
        state.name = name;
        state.dirty = false;
        state.range = null;
        page.scrollTop = 0; scroll.scrollTop = 0;
        updateTitle(); updateCounts(); updateState();
      }

      async function openPath(path) {
        const ext = vfs.ext(path);
        const base = vfs.basename(path).replace(/\.(html?|docx|txt)$/i, '');
        try {
          if (ext === 'docx') {
            const buf = await (await vfs.readBlob(path)).arrayBuffer();
            loadHtml(sanitize(await F.docx.htmlFromArrayBuffer(buf)), null, base);
          } else if (ext === 'txt') {
            loadHtml(textToHtml(await vfs.readText(path)), null, base);
          } else {
            loadHtml(bodyOf(await vfs.readText(path)), path, base);
          }
          return true;
        } catch (e) {
          F.ui.toast(e.message || 'Could not open that file', { type: 'error' });
          return false;
        }
      }

      async function saveAs() {
        let p = await F.ui.filePicker({
          mode: 'save', title: 'Save document', startDir: state.path ? vfs.dirname(state.path) : '/Documents',
          name: state.name + '.html', exts: ['html', 'htm'],
        });
        if (!p) return false;
        if (!/\.html?$/i.test(p)) p += '.html';
        state.path = p;
        state.name = vfs.basename(p).replace(/\.html?$/i, '');
        return true;
      }

      async function save() {
        if (!state.path && !(await saveAs())) return false;
        try {
          await vfs.write(state.path, fileHtml(state.name, page.innerHTML), { mime: 'text/html' });
          state.dirty = false;
          updateTitle();
          F.ui.toast('Saved ' + vfs.basename(state.path));
          return true;
        } catch (e) {
          F.ui.toast(e.message, { type: 'error' });
          return false;
        }
      }

      async function exportWord() {
        let p = await F.ui.filePicker({
          mode: 'save', title: 'Export to Word', startDir: state.path ? vfs.dirname(state.path) : '/Documents',
          name: state.name + '.docx', exts: ['docx'],
        });
        if (!p) return;
        if (!/\.docx$/i.test(p)) p += '.docx';
        try {
          await vfs.write(p, F.docx.exportBlob(page.innerHTML), { mime: MIME_DOCX });
          F.ui.toast('Exported to Word: ' + vfs.basename(p), { type: 'success' });
        } catch (e) {
          F.ui.toast('Export failed: ' + e.message, { type: 'error' });
        }
      }

      async function openFile() {
        const p = await F.ui.filePicker({ mode: 'open', title: 'Open document', startDir: '/Documents', exts: ['html', 'htm', 'docx', 'txt'] });
        if (!p) return;
        if (!state.path && !state.dirty && !page.textContent.trim()) await openPath(p);
        else F.apps.launch('write', { path: p });
      }

      async function newDoc() { F.apps.launch('write'); }

      async function closeDoc() { win.close(); }

      win.beforeClose = async () => {
        if (!state.dirty) return true;
        const choice = await F.ui.choice(`Do you want to save the changes to “${state.name}”?`, [
          { label: 'Cancel', value: 'cancel', cancel: true },
          { label: "Don't Save", value: 'discard', danger: true },
          { label: 'Save', value: 'save', primary: true },
        ], 'Save changes?');
        if (choice === 'save') return save();
        return choice === 'discard';
      };

      /* ---------- menu bar & shortcuts ---------- */
      win.setMenus([
        { label: 'File', items: [
          { label: 'New', icon: '📄', shortcut: 'Ctrl+N', action: newDoc },
          { label: 'Open…', icon: '📂', shortcut: 'Ctrl+O', action: openFile },
          { separator: true },
          { label: 'Save', icon: '💾', shortcut: 'Ctrl+S', action: save },
          { label: 'Save As…', icon: '📝', shortcut: 'Ctrl+Shift+S', action: saveAs },
          { separator: true },
          { label: 'Export to Word (.docx)…', icon: '📘', action: exportWord },
          { separator: true },
          { label: 'Close', icon: '✕', shortcut: 'Ctrl+W', action: closeDoc },
        ] },
        { label: 'Edit', items: [
          { label: 'Undo', icon: '↶', shortcut: 'Ctrl+Z', action: () => run('undo') },
          { label: 'Redo', icon: '↷', shortcut: 'Ctrl+Y', action: () => run('redo') },
          { separator: true },
          { label: 'Select All', icon: '▭', shortcut: 'Ctrl+A', action: () => run('selectAll') },
        ] },
        { label: 'Format', items: [
          { label: 'Bold', icon: 'B', shortcut: 'Ctrl+B', action: () => run('bold') },
          { label: 'Italic', icon: 'I', shortcut: 'Ctrl+I', action: () => run('italic') },
          { label: 'Underline', icon: 'U', shortcut: 'Ctrl+U', action: () => run('underline') },
          { separator: true },
          { label: 'Heading 1', icon: 'H1', action: () => setStyle('h1') },
          { label: 'Heading 2', icon: 'H2', action: () => setStyle('h2') },
          { label: 'Body text', icon: '¶', action: () => setStyle('p') },
          { separator: true },
          { label: 'Clear formatting', icon: 'Tx', action: () => run('removeFormat') },
        ] },
        { label: 'Insert', items: [
          { label: 'Link…', icon: '🔗', action: insertLink },
          { label: 'Horizontal line', icon: '—', action: () => run('insertHorizontalRule') },
        ] },
      ]);

      win.el.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey)) return;
        const k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); e.shiftKey ? saveAs() : save(); }
        else if (k === 'o') { e.preventDefault(); openFile(); }
        else if (k === 'n') { e.preventDefault(); newDoc(); }
        else if (k === 'w') { e.preventDefault(); closeDoc(); }
      });

      page.addEventListener('input', changed);
      page.addEventListener('keyup', updateState);
      page.addEventListener('mouseup', updateState);

      /* ---------- start ---------- */
      if (args && args.path) openPath(args.path);
      else loadHtml('<p><br></p>', null, 'Untitled document');
      state.dirty = false;
      updateTitle();
      setTimeout(() => page.focus(), 60);
    },
  });
})();
