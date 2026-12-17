/* ==========================================================
   FInix app — Photopea (Photoshop-style editor, web app)

   Photopea runs on its own website inside a FInix window.
   FInix talks to it through Photopea's postMessage API:
     • send a string        → Photopea runs it as a script
     • send an ArrayBuffer  → Photopea opens it as a document
     • script app.activeDocument.saveToOE("psd") → Photopea sends back an ArrayBuffer
   Files you open from FInix go in, and Save writes the result back to FInix.

   Change F.photopea.url to point somewhere else (used for testing).
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;
  const vfs = F.vfs, ui = F.ui;

  F.photopea = { url: 'https://www.photopea.com' };

  const FORMATS = { psd: 'psd', png: 'png', jpg: 'jpg', jpeg: 'jpg' };
  const OPEN_EXTS = ['psd', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'];

  function pageOrigin() {
    try { return new URL(F.photopea.url).origin; } catch (e) { return 'null'; }
  }

  F.apps.register({
    id: 'photopea', name: 'Photopea', icon: '🎨', description: 'Photoshop-style image editor (web app)',
    width: 1140, height: 700, minWidth: 620, minHeight: 380,
    opens: OPEN_EXTS,

    init(win, args) {
      const st = { path: null, ready: false, pending: null, waiter: null, readyTimer: null };
      const m = F.webhost.mount(win, F.photopea.url, { title: 'Photopea' });
      const frame = m.frame;
      const origin = pageOrigin();
      const target = origin === 'null' ? '*' : origin;

      const send = (data, transfer) => {
        if (frame.contentWindow) frame.contentWindow.postMessage(data, target, transfer || []);
      };

      /* ---------- messages coming back from Photopea ---------- */
      function onMessage(e) {
        if (e.source !== frame.contentWindow) return;
        if (origin !== 'null' && e.origin !== origin) return;
        if (e.data instanceof ArrayBuffer && st.waiter) st.waiter(e.data);
        // Photopea also sends plain strings such as "done"; those are not needed here.
      }
      window.addEventListener('message', onMessage);

      /* Photopea needs a moment after its page loads before it accepts files. */
      frame.addEventListener('load', () => {
        clearTimeout(st.readyTimer);
        st.readyTimer = setTimeout(() => {
          st.ready = true;
          if (st.pending) { const b = st.pending; st.pending = null; send(b, [b]); }
        }, 1500);
      });

      const setTitle = () => win.setTitle((st.path ? vfs.basename(st.path) : 'Untitled') + ' — Photopea');

      /* ---------- open a FInix file into Photopea ---------- */
      async function openPath(p) {
        try {
          const buf = await (await vfs.readBlob(p)).arrayBuffer();
          st.path = p;
          setTitle();
          if (st.ready) send(buf, [buf]); else st.pending = buf;
          ui.toast(`Opening ${vfs.basename(p)} in Photopea…`);
        } catch (e) { ui.toast('Could not open: ' + e.message, { type: 'error' }); }
      }

      async function openDialog() {
        const p = await ui.filePicker({
          mode: 'open', title: 'Open in Photopea', exts: OPEN_EXTS,
          startDir: st.path ? vfs.dirname(st.path) : '/Pictures',
        });
        if (p) openPath(p);
      }

      /* ---------- save: ask Photopea for the file, write it to FInix ---------- */
      function requestFile(code) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            st.waiter = null;
            reject(new Error('Photopea did not return the file. Wait for it to finish loading, then try again.'));
          }, 60000);
          st.waiter = (buf) => { clearTimeout(timer); st.waiter = null; resolve(buf); };
          send(code);
        });
      }

      async function writeTo(p) {
        try {
          const fmt = FORMATS[vfs.ext(p)] || 'psd';
          const buf = await requestFile(`app.activeDocument.saveToOE("${fmt}")`);
          await vfs.write(p, new Blob([buf], { type: vfs.guessMime(p) }));
          st.path = p;
          setTitle();
          ui.toast(`Saved ${vfs.basename(p)}`, { type: 'success' });
          return true;
        } catch (e) { ui.toast(e.message, { type: 'error' }); return false; }
      }

      async function saveAs() {
        const p = await ui.filePicker({
          mode: 'save', title: 'Save as',
          startDir: st.path ? vfs.dirname(st.path) : '/Pictures',
          name: st.path ? vfs.basename(st.path) : 'Untitled.psd',
        });
        if (!p) return;
        return writeTo(FORMATS[vfs.ext(p)] ? p : p + '.psd');
      }

      async function save() {
        if (st.path && FORMATS[vfs.ext(st.path)]) return writeTo(st.path);
        return saveAs();
      }

      /* ---------- toolbar ---------- */
      m.tools.append(
        el('button', { class: 'btn ghost', text: '📂 Open', title: 'Open a file from FInix into Photopea', onclick: openDialog }),
        el('button', { class: 'btn ghost', text: '💾 Save', title: 'Save the open image to FInix', onclick: () => save() }),
        el('button', { class: 'btn ghost', text: '📥 Save as', title: 'Save a copy to FInix', onclick: () => saveAs() }));

      win.el.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      });

      win.on('close', () => {
        window.removeEventListener('message', onMessage);
        clearTimeout(st.readyTimer);
      });

      setTitle();
      if (args && args.path) openPath(args.path);
    },
  });
})();
