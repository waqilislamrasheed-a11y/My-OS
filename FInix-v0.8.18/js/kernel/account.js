/* ==========================================================
   FInix kernel — account & password
   The password is never stored. Only a salted PBKDF2-SHA256
   hash is kept in this browser (localStorage: finix.account).

   Honest limit: this locks the screen, but the files are not
   encrypted. Anyone with access to this browser profile can
   still read the data, so it is not a security boundary.
   ========================================================== */
(function () {
  const F = window.FInix;
  const KEY = 'finix.account';
  const LOCK_KEY = 'finix.lockout';
  const ITER = 200000;
  const MIN_PW = 6;
  const enc = new TextEncoder();

  const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fromHex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function write(obj) {
    try { localStorage.setItem(KEY, JSON.stringify(obj)); }
    catch (e) { throw new Error('Could not save your account (browser storage is blocked)'); }
  }

  async function derive(password, salt, iter) {
    if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot hash passwords (needs a secure page)');
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, key, 256);
    return toHex(bits);
  }

  async function hashNew(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: toHex(salt), iter: ITER, hash: await derive(password, salt, ITER) };
  }

  function checkPassword(password) {
    if (!password || password.length < MIN_PW) throw new Error(`Use at least ${MIN_PW} characters`);
  }

  const exists = () => !!read();
  const info = () => { const a = read(); return a ? { name: a.name } : null; };

  async function create(name, password) {
    name = String(name || '').trim();
    if (!name) throw new Error('Enter your name');
    checkPassword(password);
    write({ v: 1, name: name.slice(0, 40), created: Date.now(), ...(await hashNew(password)) });
  }

  async function check(password) {
    const a = read();
    if (!a) return false;
    return (await derive(password || '', fromHex(a.salt), a.iter)) === a.hash;
  }

  async function changePassword(oldPw, newPw) {
    if (!(await check(oldPw))) throw new Error('The current password is wrong');
    checkPassword(newPw);
    write({ ...read(), ...(await hashNew(newPw)) });
  }

  function rename(name) {
    name = String(name || '').trim();
    if (!name) throw new Error('Enter your name');
    write({ ...read(), name: name.slice(0, 40) });
  }

  /* ---- throttling: after 5 wrong tries, wait longer each time ---- */
  function lockState() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; }
    catch (e) { return { fails: 0, until: 0 }; }
  }
  function saveLock(s) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  const waitLeft = () => Math.max(0, lockState().until - Date.now());
  function recordFail() {
    const s = lockState();
    s.fails += 1;
    if (s.fails >= 5) s.until = Date.now() + Math.min(15 * 60e3, 30e3 * 2 ** (s.fails - 5));
    saveLock(s);
  }
  const clearFails = () => saveLock({ fails: 0, until: 0 });

  /** Erase every file and setting FInix stores in this browser. */
  async function eraseAll() {
    await F.vfs.destroy();
    try { Object.keys(localStorage).filter((k) => k.startsWith('finix.')).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
  }

  F.account = {
    MIN_PW, exists, info, create, check, changePassword, rename,
    waitLeft, recordFail, clearFails, eraseAll,
  };
})();
