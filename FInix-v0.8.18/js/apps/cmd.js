/* ==========================================================
   FInix app — Command Prompt (v0.8.18).
   A text terminal with 50 commands for files, text, apps and tools.
   Paths use C:\ for the root of FInix's own files (Desktop, Documents, Applications...).
   Supports pipes (|), redirection (> and >>), %NAME% variables, history (Up/Down),
   Tab completion, Ctrl+L to clear and Ctrl+C to drop the line being typed.
   Commands run one at a time. Files removed with del or rmdir are not kept in Trash.
   ========================================================== */
(function () {
  const F = window.FInix;
  const V = F.vfs;

  const THEMES = {
    default: ['#e6e6e6', '#161616'],
    green: ['#7cfc8a', '#0b140d'],
    amber: ['#ffb000', '#171100'],
    blue: ['#9cc9ff', '#0a1626'],
    red: ['#ff9b9b', '#1c0b0b'],
  };
  const TEXT_MIME = /^text\/|json|javascript|xml|svg|markdown|csv/i;
  const TEXT_EXT = /\.(txt|md|html?|css|js|json|svg|csv|xml|log|ini|yml|yaml)$/i;
  const SYNTAX = 'The syntax of the command is incorrect.';
  const NOT_FOUND = 'The system cannot find the file specified.';
  const PATH_NOT_FOUND = 'The system cannot find the path specified.';
  const err = (m) => new Error(m);

  // ---------- parsing ----------

  /** Splits on sep, ignoring anything inside quotes. */
  function splitTop(s, sep) {
    const parts = [];
    let cur = '', q = null;
    for (const ch of s) {
      if (q) { if (ch === q) q = null; cur += ch; }
      else if (ch === '"' || ch === "'") { q = ch; cur += ch; }
      else if (ch === sep) { parts.push(cur); cur = ''; }
      else cur += ch;
    }
    parts.push(cur);
    return parts;
  }

  /** Splits a command into words; quotes group words and are removed. */
  function tokenize(s) {
    const out = [];
    let cur = '', q = null, used = false;
    for (const ch of s) {
      if (q) { if (ch === q) q = null; else cur += ch; }
      else if (ch === '"' || ch === "'") { q = ch; used = true; }
      else if (/\s/.test(ch)) { if (cur || used) out.push(cur); cur = ''; used = false; }
      else cur += ch;
    }
    if (cur || used) out.push(cur);
    return out;
  }

  /** Separates flags (/b, -i) from words. Flags are stored as single letters: 'b', 'i'. */
  function flagsAndArgs(args) {
    const flags = new Set(), pos = [];
    for (const a of args) {
      if (/^[/-][a-z]$/i.test(a)) flags.add(a.slice(1).toLowerCase());
      else pos.push(a);
    }
    return { flags, pos };
  }

  /** For head, tail and wc: an optional line count, then a file name. */
  function lineArgs(args) {
    let n = 10;
    const rest = [];
    for (const x of args) {
      if (/^-?\d+$/.test(x)) n = Math.abs(parseInt(x, 10));
      else rest.push(x);
    }
    return { n, file: rest.join(' ') };
  }

  const globRe = (p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** "dir\*.txt" becomes { dir: 'dir', re: /^.*\.txt$/ }. Returns null when there is no wildcard. */
  function splitPattern(arg) {
    const n = String(arg).replace(/\\/g, '/');
    const k = n.lastIndexOf('/');
    const last = n.slice(k + 1);
    if (!/[*?]/.test(last)) return null;
    return { dir: k < 0 ? '' : n.slice(0, k) || '/', re: globRe(last) };
  }

  const parentOf = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
  const nameOf = (p) => p.slice(p.lastIndexOf('/') + 1);
  const joinPath = (dir, name) => V.norm((dir === '/' ? '' : dir) + '/' + name);
  const winPath = (p) => (p === '/' ? 'C:\\' : 'C:' + p.split('/').join('\\'));
  const fmtDate = (ts) => (ts ? F.util.formatDate(ts) : '');
  const isText = (n) => TEXT_MIME.test(n.mime || '') || TEXT_EXT.test(n.name);

  /** Reads a file as lines. Refuses folders and files that are not text. */
  async function readLines(path) {
    const n = await V.stat(path);
    if (!n) throw err(NOT_FOUND);
    if (n.type === 'dir') throw err('Access is denied.');
    if (!isText(n)) throw err('Cannot show this file as text. Use open to view it.');
    const lines = (await V.readText(path)).split(/\r?\n/);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  /** Lines from the pipe, or from a file when there is no pipe. */
  async function linesFrom(io, s, file) {
    if (io.stdin) return io.stdin;
    if (!file) throw err(SYNTAX);
    return readLines(s.resolve(file));
  }

  /** Files and folders that a name (or wildcard) refers to. */
  async function targets(arg, s) {
    const pat = splitPattern(arg);
    if (pat) return (await V.list(s.resolve(pat.dir))).filter((n) => pat.re.test(n.name));
    const n = await V.stat(s.resolve(arg));
    return n ? [n] : [];
  }

  /** A safe calculator: + - * / % ^, brackets, sqrt(), abs() and pi. No eval. */
  function evaluate(src) {
    const compact = src.replace(/\s+/g, '');
    const toks = compact.match(/\d+(?:\.\d+)?|\.\d+|[a-z]+|\*\*|[-+*\/%^()]/gi) || [];
    if (toks.join('') !== compact) throw err('Invalid expression.');
    let i = 0;
    const peek = () => toks[i];
    const take = () => toks[i++];
    const expr = () => {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = take(); const r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    };
    const term = () => {
      let v = factor();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = take(), r = factor();
        if ((op === '/' || op === '%') && r === 0) throw err('Division by zero.');
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    };
    const factor = () => {
      if (peek() === '-') { take(); return -factor(); }
      if (peek() === '+') { take(); return factor(); }
      return power();
    };
    const power = () => {
      const b = primary();
      if (peek() === '^' || peek() === '**') { take(); return Math.pow(b, factor()); }
      return b;
    };
    const primary = () => {
      const t = take();
      if (t === undefined) throw err('Invalid expression.');
      if (t === '(') { const v = expr(); if (take() !== ')') throw err('Invalid expression.'); return v; }
      if (/^[\d.]/.test(t)) return parseFloat(t);
      if (t.toLowerCase() === 'pi') return Math.PI;
      const fn = t.toLowerCase();
      if (fn === 'sqrt' || fn === 'abs') {
        if (take() !== '(') throw err('Invalid expression.');
        const v = expr();
        if (take() !== ')') throw err('Invalid expression.');
        return fn === 'sqrt' ? Math.sqrt(v) : Math.abs(v);
      }
      throw err('Invalid expression.');
    };
    const result = expr();
    if (i !== toks.length) throw err('Invalid expression.');
    if (!Number.isFinite(result)) throw err('Result is not a number.');
    return result;
  }

  /** Prints a folder listing in the style of dir. */
  async function dirPrint(io, base, o, t) {
    const all = await V.list(base);
    const shown = all.filter((n) => !o.re || o.re.test(n.name));
    if (!o.bare) { io.print(''); io.print(` Directory of ${winPath(base)}`); io.print(''); }
    for (const n of shown) {
      if (n.type === 'dir') t.dirs++; else { t.files++; t.bytes += n.size || 0; }
      if (o.bare) io.print(o.deep ? winPath(n.path) : n.name);
      else io.print(`${fmtDate(n.modified).padEnd(22)}${(n.type === 'dir' ? '<DIR>' : String(n.size || 0)).padStart(14)}  ${n.name}`);
    }
    if (o.deep) for (const d of all) if (d.type === 'dir') await dirPrint(io, d.path, o, t);
  }

  async function treeLines(io, dir, prefix, files, c) {
    const all = (await V.list(dir)).filter((n) => files || n.type === 'dir');
    for (let i = 0; i < all.length; i++) {
      if (++c.n > 1000) { if (c.n === 1001) io.print(prefix + '... stopped after 1000 entries'); return; }
      const e = all[i], last = i === all.length - 1;
      io.print(prefix + (last ? '\\---' : '+---') + e.name);
      if (e.type === 'dir') await treeLines(io, e.path, prefix + (last ? '    ' : '|   '), files, c);
    }
  }

  /** copy and move share this: both refuse to overwrite unless /y is given. */
  async function transfer(a, io, s, keep) {
    const { flags, pos } = flagsAndArgs(a);
    if (pos.length < 2) throw err(SYNTAX);
    const src = s.resolve(pos[0]);
    const sn = await V.stat(src);
    if (!sn) throw err(NOT_FOUND);
    let dest = s.resolve(pos[1]);
    const dn = await V.stat(dest);
    if (dn && dn.type === 'dir') dest = joinPath(dest, sn.name);
    if (dest === src) throw err('The file cannot be copied onto itself.');
    if (await V.exists(dest)) {
      if (!flags.has('y')) throw err('The file already exists. Add /y to replace it.');
      await V.remove(dest);
    }
    if (keep) await V.copy(src, dest); else await V.move(src, dest);
    const what = sn.type === 'dir' ? 'folder(s)' : 'file(s)';
    io.print(`        1 ${what} ${keep ? 'copied.' : 'moved.'}`);
  }

  // ---------- the commands ----------

  const COMMANDS = [
    // Shell
    { name: 'help', usage: 'help [command]', desc: 'List the commands, or show how one works',
      run(a, io) {
        if (a[0]) {
          const c = BY_NAME.get(a[0].toLowerCase());
          if (!c) throw err(`'${a[0]}' is not a known command.`);
          io.print(c.usage);
          io.print('  ' + c.desc);
          if (c.aliases.length) io.print('  Also: ' + c.aliases.join(', '));
          return;
        }
        io.print('Commands (type help <command> for details):');
        [...new Set(COMMANDS)].sort((x, y) => x.name.localeCompare(y.name))
          .forEach((c) => io.print(`  ${c.name.padEnd(10)}${c.desc}`));
        io.print('');
        io.print('Pipes: cmd1 | cmd2.   Save output: cmd > file (or >> to add to a file).');
        io.print('Variables: %NAME%.   Keys: Up/Down history, Tab complete, Ctrl+L clear.');
      } },
    { name: 'cls', aliases: ['clear'], usage: 'cls', desc: 'Clear the screen', run: (a, io, s) => s.clear() },
    { name: 'echo', usage: 'echo [text]', desc: 'Show text (echo hi > note.txt saves it)', run: (a, io) => io.print(io.raw) },
    { name: 'ver', usage: 'ver', desc: 'Show the FInix version', run: (a, io) => io.print(`FInix Command Prompt [Version ${F.version}]`) },
    { name: 'about', usage: 'about', desc: 'About FInix',
      run(a, io) {
        io.print(`FInix ${F.version}: a browser desktop built with plain HTML, CSS and JavaScript.`);
        io.print('Type help to see the commands.');
      } },
    { name: 'title', usage: 'title [text]', desc: 'Change this window\'s title',
      run: (a, io, s) => s.win.setTitle(a.length ? 'Command Prompt - ' + a.join(' ') : 'Command Prompt') },
    { name: 'color', usage: 'color [default|green|amber|blue|red]', desc: 'Change this window\'s colours',
      run(a, io, s) {
        if (!a.length) return io.print('Colours: ' + Object.keys(THEMES).join(', '));
        const name = a[0].toLowerCase();
        if (!THEMES[name]) throw err('Invalid colour. Type color to see the options.');
        s.applyTheme(name);
      } },
    { name: 'history', usage: 'history', desc: 'Show the commands typed in this window',
      run: (a, io, s) => s.history.forEach((h, i) => io.print(`${String(i + 1).padStart(4)}  ${h}`)) },
    { name: 'exit', usage: 'exit', desc: 'Close this window', run: (a, io, s) => s.win.close() },
    { name: 'set', usage: 'set [NAME=value]', desc: 'Show variables, or set one (use %NAME% to read it)',
      run(a, io, s) {
        const str = io.raw;
        if (!str) return Object.keys(s.env).sort().forEach((k) => io.print(`${k}=${s.env[k]}`));
        const i = str.indexOf('=');
        if (i < 0) {
          const k = str.trim().toUpperCase();
          if (!Object.prototype.hasOwnProperty.call(s.env, k)) throw err(`Environment variable ${k} not defined.`);
          return io.print(`${k}=${s.env[k]}`);
        }
        const k = str.slice(0, i).trim().toUpperCase();
        if (!k) throw err(SYNTAX);
        const v = str.slice(i + 1);
        if (v) s.env[k] = v; else delete s.env[k];
      } },

    // Information
    { name: 'date', usage: 'date', desc: 'Show today\'s date',
      run: (a, io) => io.print('Current date: ' + new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) },
    { name: 'time', usage: 'time', desc: 'Show the time', run: (a, io) => io.print('Current time: ' + new Date().toLocaleTimeString()) },
    { name: 'uptime', usage: 'uptime', desc: 'Show how long this page has been open',
      run(a, io) {
        const t = Math.floor(performance.now() / 1000);
        io.print(`Up ${Math.floor(t / 86400)} day(s), ${Math.floor((t % 86400) / 3600)}h ${Math.floor((t % 3600) / 60)}m ${t % 60}s`);
      } },
    { name: 'whoami', usage: 'whoami', desc: 'Show the account signed in', run(a, io) { const acc = F.account.info(); io.print(acc ? acc.name : 'FInix user'); } },
    { name: 'hostname', usage: 'hostname', desc: 'Show the computer name', run: (a, io) => io.print('FINIX') },
    { name: 'usage', aliases: ['mem'], usage: 'usage', desc: 'Show storage used and memory in use',
      async run(a, io) {
        const u = await V.usage();
        io.print(`Files: ${u.files}   Folders: ${u.folders}   Size: ${F.util.formatSize(u.bytes)}`);
        const m = performance.memory;
        io.print(m ? `Memory in use: ${(m.usedJSHeapSize / 1048576).toFixed(1)} MB` : 'This browser does not report memory use.');
      } },
    { name: 'tasklist', usage: 'tasklist', desc: 'List the open windows',
      run(a, io) {
        const w = F.wm.list();
        if (!w.length) return io.print('No windows are open.');
        w.forEach((x, i) => io.print(`${String(i + 1).padStart(3)}  ${x.title || 'Untitled'}`));
      } },
    { name: 'apps', usage: 'apps', desc: 'List the installed apps',
      run(a, io) {
        F.apps.list().slice().sort((x, y) => x.name.localeCompare(y.name))
          .forEach((x) => io.print(`${x.name.padEnd(22)}${x.id}`));
      } },
    { name: 'random', usage: 'random [min] [max]', desc: 'Pick a random whole number (default 1 to 100)',
      run(a, io) {
        let lo = 1, hi = 100;
        if (a.length >= 2) { lo = parseInt(a[0], 10); hi = parseInt(a[1], 10); }
        else if (a.length === 1) hi = parseInt(a[0], 10);
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw err(SYNTAX);
        if (lo > hi) [lo, hi] = [hi, lo];
        io.print(String(Math.floor(Math.random() * (hi - lo + 1)) + lo));
      } },
    { name: 'seq', usage: 'seq [from] to', desc: 'Count from one number to another (seq 5 gives 1 to 5)',
      run(a, io) {
        const n = a.map((x) => parseInt(x, 10));
        let from = 1, to;
        if (n.length === 1) to = n[0];
        else if (n.length >= 2) { from = n[0]; to = n[1]; }
        else throw err(SYNTAX);
        if (!Number.isFinite(from) || !Number.isFinite(to)) throw err(SYNTAX);
        if (to - from > 10000) throw err('Too many numbers. The limit is 10000.');
        for (let i = from; i <= to; i++) io.print(String(i));
      } },

    // Folders and files
    { name: 'cd', aliases: ['chdir'], usage: 'cd [folder]', desc: 'Show or change the current folder (cd .. goes up)',
      async run(a, io, s) {
        const target = flagsAndArgs(a).pos.join(' ');
        if (!target) return io.print(winPath(s.cwd));
        const p = s.resolve(target);
        const n = await V.stat(p);
        if (p !== '/' && (!n || n.type !== 'dir')) throw err(PATH_NOT_FOUND);
        s.cwd = p;
        s.setPrompt();
      } },
    { name: 'pwd', usage: 'pwd', desc: 'Show the current folder', run: (a, io, s) => io.print(winPath(s.cwd)) },
    { name: 'dir', aliases: ['ls'], usage: 'dir [folder] [/b] [/s]', desc: 'List files and folders (/b names only, /s adds subfolders)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        const target = pos.join(' ');
        const pat = splitPattern(target);
        const o = { bare: flags.has('b'), deep: flags.has('s'), re: pat ? pat.re : null };
        const base = s.resolve(pat ? pat.dir : target);
        const n = await V.stat(base);
        if (base !== '/' && (!n || n.type !== 'dir')) throw err(pat ? 'File Not Found' : PATH_NOT_FOUND);
        const t = { files: 0, dirs: 0, bytes: 0 };
        await dirPrint(io, base, o, t);
        if (pat && !t.files && !t.dirs) throw err('File Not Found');
        if (!o.bare) {
          io.print(`${String(t.files).padStart(16)} File(s) ${t.bytes.toLocaleString().padStart(14)} bytes`);
          io.print(`${String(t.dirs).padStart(16)} Dir(s)`);
        }
      } },
    { name: 'tree', usage: 'tree [folder] [/f]', desc: 'Show folders as a tree (/f adds the files)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        const base = s.resolve(pos.join(' '));
        const n = await V.stat(base);
        if (base !== '/' && (!n || n.type !== 'dir')) throw err(PATH_NOT_FOUND);
        io.print(winPath(base));
        await treeLines(io, base, '', flags.has('f'), { n: 0 });
      } },
    { name: 'mkdir', aliases: ['md'], usage: 'mkdir folder', desc: 'Create a folder (missing folders above it are created too)',
      async run(a, io, s) {
        const name = a.join(' ');
        if (!name) throw err(SYNTAX);
        const p = s.resolve(name);
        if (await V.exists(p)) throw err(`A subdirectory or file ${name} already exists.`);
        await V.mkdir(p);
      } },
    { name: 'rmdir', aliases: ['rd'], usage: 'rmdir [/s] folder', desc: 'Delete an empty folder (/s deletes everything in it)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        const name = pos.join(' ');
        if (!name) throw err(SYNTAX);
        const p = s.resolve(name);
        if (p === '/') throw err('Access is denied.');
        const n = await V.stat(p);
        if (!n || n.type !== 'dir') throw err(PATH_NOT_FOUND);
        if (!flags.has('s') && (await V.list(p)).length) throw err('The directory is not empty.');
        await V.remove(p);
        if (s.cwd === p || s.cwd.startsWith(p + '/')) { s.cwd = parentOf(p); s.setPrompt(); }
      } },
    { name: 'type', aliases: ['cat'], usage: 'type file', desc: 'Show the text of a file',
      async run(a, io, s) {
        if (!a.length) {
          if (io.stdin) return io.stdin.forEach((l) => io.print(l));
          throw err(SYNTAX);
        }
        (await readLines(s.resolve(a.join(' ')))).forEach((l) => io.print(l));
      } },
    { name: 'copy', aliases: ['cp'], usage: 'copy [/y] source destination', desc: 'Copy a file or folder (/y replaces the destination)',
      run: (a, io, s) => transfer(a, io, s, true) },
    { name: 'move', aliases: ['mv'], usage: 'move [/y] source destination', desc: 'Move a file or folder (/y replaces the destination)',
      run: (a, io, s) => transfer(a, io, s, false) },
    { name: 'rename', aliases: ['ren'], usage: 'rename old new', desc: 'Rename a file or folder',
      async run(a, io, s) {
        const { pos } = flagsAndArgs(a);
        if (pos.length < 2 || /[\\/]/.test(pos[1])) throw err(SYNTAX);
        const src = s.resolve(pos[0]);
        if (!(await V.exists(src))) throw err(NOT_FOUND);
        const to = joinPath(parentOf(src), pos[1]);
        if (await V.exists(to)) throw err('A duplicate file name exists, or the file cannot be found.');
        await V.move(src, to);
        if (s.cwd === src || s.cwd.startsWith(src + '/')) { s.cwd = to + s.cwd.slice(src.length); s.setPrompt(); }
      } },
    { name: 'del', aliases: ['rm', 'erase'], usage: 'del file [...]', desc: 'Delete files (wildcards work: del *.tmp)',
      async run(a, io, s) {
        const { pos } = flagsAndArgs(a);
        if (!pos.length) throw err(SYNTAX);
        for (const arg of pos) {
          const nodes = await targets(arg, s);
          const files = nodes.filter((n) => n.type === 'file');
          if (!files.length) throw err(nodes.length ? 'Access is denied.' : 'Could not find ' + arg);
          for (const n of files) await V.remove(n.path);
        }
      } },
    { name: 'touch', usage: 'touch file [...]', desc: 'Create empty files that do not exist yet',
      async run(a, io, s) {
        if (!a.length) throw err(SYNTAX);
        for (const x of a) {
          const p = s.resolve(x);
          if (!(await V.exists(p))) await V.write(p, '');
        }
      } },
    { name: 'search', aliases: ['where'], usage: 'search text', desc: 'Find files and folders whose name contains text',
      async run(a, io) {
        const q = a.join(' ').trim();
        if (!q) throw err(SYNTAX);
        const r = await V.search(q, { limit: 50 });
        if (!r.length) return io.print(`No files found for "${q}".`);
        r.forEach((n) => io.print(winPath(n.path)));
      } },
    { name: 'info', usage: 'info path', desc: 'Show the size, type and date of a file or folder',
      async run(a, io, s) {
        const p = s.resolve(a.join(' '));
        const n = await V.stat(p);
        if (!n) throw err(PATH_NOT_FOUND);
        io.print('Name:      ' + n.name);
        io.print('Type:      ' + (n.type === 'dir' ? 'Folder' : n.mime || 'File'));
        if (n.type !== 'dir') io.print('Size:      ' + F.util.formatSize(n.size || 0));
        io.print('Modified:  ' + fmtDate(n.modified));
        io.print('Location:  ' + winPath(parentOf(p)));
      } },
    { name: 'open', usage: 'open file', desc: 'Open a file in the app that can read it',
      async run(a, io, s) {
        const p = s.resolve(a.join(' '));
        if (!(await V.exists(p))) throw err(NOT_FOUND);
        await F.apps.openFile(p);
      } },

    // Apps and system
    { name: 'start', usage: 'start app', desc: 'Open an app by name or id (see apps)',
      async run(a, io, s) {
        const name = a.join(' ').trim();
        if (!name) return io.print('Type start and an app name. Type apps to see them.');
        const key = name.toLowerCase();
        const app = F.apps.list().find((x) => x.id.toLowerCase() === key || x.name.toLowerCase() === key);
        if (app) return void F.apps.launch(app.id);
        const p = s.resolve(name);
        if (await V.exists(p)) return void (await F.apps.openFile(p));
        throw err(`Cannot find "${name}". Type apps to see the installed apps.`);
      } },
    { name: 'lock', usage: 'lock', desc: 'Lock FInix (your password unlocks it)', run() { F.lock.lockNow(); } },
    { name: 'msg', usage: 'msg text', desc: 'Show text as a notice', run: (a, io) => F.ui.toast(io.raw || 'Hello from FInix') },

    // Text
    { name: 'head', usage: 'head [lines] [file]', desc: 'Show the first lines of a file (default 10)',
      async run(a, io, s) {
        const { n, file } = lineArgs(a);
        (await linesFrom(io, s, file)).slice(0, n).forEach((l) => io.print(l));
      } },
    { name: 'tail', usage: 'tail [lines] [file]', desc: 'Show the last lines of a file (default 10)',
      async run(a, io, s) {
        const { n, file } = lineArgs(a);
        const lines = await linesFrom(io, s, file);
        lines.slice(Math.max(0, lines.length - n)).forEach((l) => io.print(l));
      } },
    { name: 'wc', usage: 'wc [file]', desc: 'Count lines, words and characters',
      async run(a, io, s) {
        const lines = await linesFrom(io, s, lineArgs(a).file);
        const text = lines.join('\n');
        const words = text.split(/\s+/).filter(Boolean).length;
        io.print(`${String(lines.length).padStart(8)} lines  ${String(words).padStart(8)} words  ${String(text.length).padStart(8)} characters`);
      } },
    { name: 'grep', usage: 'grep [-i] [-v] [-n] pattern [file]', desc: 'Show lines that match a pattern (-i ignore case, -v invert, -n numbers)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        if (!pos.length) throw err(SYNTAX);
        const ci = flags.has('i');
        let re;
        try { re = new RegExp(pos[0], ci ? 'i' : ''); } catch (e) { re = new RegExp(escRe(pos[0]), ci ? 'i' : ''); }
        const lines = await linesFrom(io, s, pos.slice(1).join(' '));
        lines.forEach((l, i) => {
          if (re.test(l) !== flags.has('v')) io.print(flags.has('n') ? `${i + 1}: ${l}` : l);
        });
      } },
    { name: 'find', usage: 'find [/i] [/v] [/c] "text" [file]', desc: 'Show lines that contain text (/i ignore case, /v invert, /c count)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        if (!pos.length) throw err(SYNTAX);
        const ci = flags.has('i');
        const key = ci ? pos[0].toLowerCase() : pos[0];
        const lines = await linesFrom(io, s, pos.slice(1).join(' '));
        const hits = lines.filter((l) => (ci ? l.toLowerCase() : l).includes(key) !== flags.has('v'));
        if (flags.has('c')) io.print(`---------- ${pos[1] ? nameOf(s.resolve(pos[1])) : 'INPUT'}: ${hits.length}`);
        else hits.forEach((l) => io.print(l));
      } },
    { name: 'sort', usage: 'sort [/r] [file]', desc: 'Sort lines (/r reverses the order)',
      async run(a, io, s) {
        const { flags, pos } = flagsAndArgs(a);
        const lines = (await linesFrom(io, s, pos.join(' '))).slice().sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
        if (flags.has('r')) lines.reverse();
        lines.forEach((l) => io.print(l));
      } },
    { name: 'uniq', usage: 'uniq [file]', desc: 'Remove repeated lines that sit next to each other',
      async run(a, io, s) {
        const lines = await linesFrom(io, s, flagsAndArgs(a).pos.join(' '));
        lines.forEach((l, i) => { if (i === 0 || l !== lines[i - 1]) io.print(l); });
      } },
    { name: 'upper', usage: 'upper [file]', desc: 'Change lines to capitals',
      async run(a, io, s) { (await linesFrom(io, s, a.join(' '))).forEach((l) => io.print(l.toUpperCase())); } },
    { name: 'lower', usage: 'lower [file]', desc: 'Change lines to small letters',
      async run(a, io, s) { (await linesFrom(io, s, a.join(' '))).forEach((l) => io.print(l.toLowerCase())); } },
    { name: 'rev', usage: 'rev [file]', desc: 'Reverse the characters in each line',
      async run(a, io, s) { (await linesFrom(io, s, a.join(' '))).forEach((l) => io.print([...l].reverse().join(''))); } },

    // Tools
    { name: 'calc', usage: 'calc expression', desc: 'Work out a sum, e.g. calc (2+3)*4^2 (also sqrt, abs, pi)',
      run(a, io) {
        const e = io.raw.trim();
        if (!e) throw err(SYNTAX);
        const r = evaluate(e);
        io.print(String(Number.isInteger(r) ? r : parseFloat(r.toFixed(10))));
      } },
    { name: 'base64', usage: 'base64 encode|decode text', desc: 'Encode or decode text in base64',
      run(a, io) {
        const mode = (a[0] || '').toLowerCase();
        const rest = io.raw.replace(/^\S*\s*/, '').trim();
        const text = !rest && io.stdin ? io.stdin.join('\n') : rest;
        if (mode === 'encode') {
          let bin = '';
          new TextEncoder().encode(text).forEach((b) => { bin += String.fromCharCode(b); });
          io.print(btoa(bin));
        } else if (mode === 'decode') {
          let bin;
          try { bin = atob(text); } catch (e) { throw err('Invalid base64 text.'); }
          io.print(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
        } else {
          throw err('Use base64 encode text, or base64 decode text.');
        }
      } },
  ];

  const BY_NAME = new Map();
  COMMANDS.forEach((c) => {
    c.aliases = c.aliases || [];
    BY_NAME.set(c.name, c);
    c.aliases.forEach((x) => BY_NAME.set(x, c));
  });

  function make(tag, cls, attrs) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]);
    return n;
  }

  F.apps.register({
    id: 'cmd', name: 'Command Prompt', icon: '⌨', description: 'Type commands to work with files, text, apps and tools',
    width: 720, height: 460, minWidth: 420, minHeight: 260, singleton: false,

    init(win) {
      let cwd = '/';
      const acc = F.account.info();
      const env = { USERNAME: acc ? acc.name : 'FInix user', COMPUTERNAME: 'FINIX', OS: 'FInix' };
      const history = [];
      let hIndex = -1, busy = false;

      const out = make('div', 'cmd-out', { role: 'log', 'aria-live': 'polite' });
      const promptEl = make('span', 'cmd-prompt');
      const input = make('input', 'cmd-input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Command' });
      const row = make('div', 'cmd-row');
      row.append(promptEl, input);
      const root = make('div', 'cmd-app');
      root.append(out, row);
      win.body.append(root);

      const print = (text, cls) => {
        const line = make('div', 'cmd-line' + (cls ? ' ' + cls : ''));
        line.textContent = text;
        out.append(line);
        while (out.childElementCount > 2000) out.firstElementChild.remove();
        out.scrollTop = out.scrollHeight;
      };
      const prompt = () => winPath(cwd) + '>';

      /** Turns "dir\file" or "file" into a path in the current folder. */
      function resolve(arg) {
        const p = String(arg).replace(/^[A-Za-z]:/, '').replace(/\\/g, '/');
        const base = p.startsWith('/') || cwd === '/' ? '' : cwd;
        return V.norm(base + '/' + p);
      }

      const session = {
        win, env, history, root,
        get cwd() { return cwd; },
        set cwd(v) { cwd = v; },
        resolve,
        clear() { out.replaceChildren(); },
        setPrompt() { promptEl.textContent = prompt(); },
        applyTheme(name) {
          root.style.setProperty('--cmd-fg', THEMES[name][0]);
          root.style.setProperty('--cmd-bg', THEMES[name][1]);
        },
      };
      session.setPrompt();

      const getVar = (k) => {
        if (k === 'CD') return winPath(cwd);
        return Object.prototype.hasOwnProperty.call(env, k) ? env[k] : undefined;
      };
      const expand = (s) => s.replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (m, k) => {
        const v = getVar(k.toUpperCase());
        return v === undefined ? m : v;
      });

      /** Writes command output to a file (for > and >>). */
      async function writeOut(target, lines, append) {
        const p = resolve(target);
        const ex = await V.stat(p);
        if (ex && ex.type === 'dir') throw err('Access is denied.');
        let content = lines.map((l) => l + '\n').join('');
        if (append && ex) content = (await V.readText(p)) + content;
        await V.write(p, content, { mime: 'text/plain' });
      }

      /** Runs one line: splits pipes, runs each command, then prints or saves the last output. */
      async function runLine(text) {
        const segs = splitTop(expand(text), '|');
        let piped = null;
        for (let i = 0; i < segs.length; i++) {
          const last = i === segs.length - 1;
          let seg = segs[i].trim();
          if (!seg) throw err(SYNTAX);
          let target = null, append = false;
          if (last) {
            const parts = splitTop(seg, '>');
            if (parts.length > 1) {
              if (parts.length === 2) { seg = parts[0]; target = parts[1]; }
              else if (parts.length === 3 && parts[1] === '') { seg = parts[0]; target = parts[2]; append = true; }
              else throw err(SYNTAX);
              target = tokenize(target)[0];
              if (!target) throw err(SYNTAX);
              seg = seg.trim();
            }
          }
          const m = /^(\S+)\s*([\s\S]*)$/.exec(seg);
          const def = BY_NAME.get(m[1].toLowerCase());
          if (!def) throw err(`'${m[1]}' is not recognized as a command. Type help to see the commands.`);
          const buf = [];
          const toTerminal = last && !target;
          const io = {
            stdin: piped,
            raw: m[2].trim(),
            print: (t) => (toTerminal ? print(String(t)) : buf.push(String(t))),
          };
          await def.run(tokenize(m[2]), io, session);
          if (last) { if (target) await writeOut(target, buf, append); }
          else piped = buf.join('\n').split('\n');
        }
      }

      async function execute(raw) {
        const text = raw.trim();
        print(prompt() + raw);
        if (!text) return;
        history.push(text);
        if (history.length > 200) history.shift();
        hIndex = -1;
        busy = true;
        input.disabled = true;
        try {
          await runLine(text);
        } catch (e) {
          print(e && e.message ? e.message : String(e), 'err');
        } finally {
          busy = false;
          input.disabled = false;
          input.focus();
        }
      }

      /** Tab: completes a command name, or a file or folder name in the typed path. */
      async function complete() {
        const v = input.value;
        const parts = v.split(' ');
        const word = parts[parts.length - 1];
        if (parts.length === 1) {
          const names = [...BY_NAME.keys()].filter((n) => n.startsWith(word.toLowerCase())).sort();
          if (names.length === 1) input.value = names[0] + ' ';
          else if (names.length > 1) { print(prompt() + v); print(names.join('   ')); }
          return;
        }
        const k = Math.max(word.lastIndexOf('/'), word.lastIndexOf('\\'));
        const dirPart = word.slice(0, k + 1), namePart = word.slice(k + 1).toLowerCase();
        const entries = await V.list(resolve(dirPart));
        const matches = entries.filter((n) => n.name.toLowerCase().startsWith(namePart));
        if (!matches.length) return;
        if (matches.length === 1) {
          const n = matches[0];
          const shown = n.name.includes(' ') ? `"${n.name}"` : n.name;
          parts[parts.length - 1] = dirPart + shown + (n.type === 'dir' ? '\\' : ' ');
          input.value = parts.join(' ');
        } else {
          print(prompt() + v);
          print(matches.map((n) => n.name + (n.type === 'dir' ? '\\' : '')).join('   '));
        }
      }

      input.addEventListener('keydown', (e) => {
        if (busy) { if (e.key !== 'Tab') e.preventDefault(); return; }
        const key = e.key.toLowerCase();
        if (e.key === 'Enter') {
          e.preventDefault();
          const line = input.value;
          input.value = '';
          execute(line);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (!history.length) return;
          hIndex = hIndex < 0 ? history.length - 1 : Math.max(0, hIndex - 1);
          input.value = history[hIndex];
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (hIndex < 0) return;
          hIndex++;
          if (hIndex >= history.length) { hIndex = -1; input.value = ''; }
          else input.value = history[hIndex];
        } else if (e.key === 'Tab') {
          e.preventDefault();
          complete();
        } else if (e.key === 'Escape') {
          input.value = '';
        } else if (e.ctrlKey && key === 'l') {
          e.preventDefault();
          session.clear();
        } else if (e.ctrlKey && key === 'c') {
          if (input.selectionStart !== input.selectionEnd) return;
          e.preventDefault();
          print(prompt() + input.value + '^C');
          input.value = '';
          hIndex = -1;
        }
      });

      root.addEventListener('click', () => {
        if (!window.getSelection().toString()) input.focus();
      });

      print(`FInix Command Prompt [Version ${F.version}]`);
      print('Type help to see the commands.');
      print('');
      setTimeout(() => input.focus(), 0);
      return null;
    },
  });

  // For tests and for other apps that want the command list.
  F.cmd = { commands: () => [...new Set(COMMANDS.map((c) => c.name))] };
})();
