/* ==========================================================
   FInix app — Calculator (standard, keyboard friendly, no eval)
   ========================================================== */
(function () {
  const F = window.FInix;
  const { el } = F.util;

  const KEYS = [
    ['%', 'CE', 'C', '⌫'],
    ['1/x', 'x²', '√', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '−'],
    ['1', '2', '3', '+'],
    ['±', '0', '.', '='],
  ];
  const OPS = ['÷', '×', '−', '+'];

  const fmt = (n) => String(parseFloat(n.toPrecision(14)));

  function compute(a, op, b) {
    switch (op) {
      case '+': return a + b;
      case '−': return a - b;
      case '×': return a * b;
      case '÷': return b === 0 ? null : a / b;
    }
    return b;
  }

  F.apps.register({
    id: 'calculator', name: 'Calculator', icon: '🧮', description: 'Standard calculator',
    width: 340, height: 520, minWidth: 280, minHeight: 420, singleton: true,

    init(win) {
      let cur = '0', acc = null, op = null, fresh = true, expr = '', error = null;

      const exprEl = el('div', { class: 'calc-expr' });
      const valEl = el('div', { class: 'calc-value', text: '0' });
      const keysEl = el('div', { class: 'calc-keys' });
      const root = el('div', { class: 'calc', tabindex: '0' }, el('div', { class: 'calc-display' }, exprEl, valEl), keysEl);
      win.body.append(root);

      function show() {
        const text = error || cur;
        valEl.textContent = text;
        const len = text.length;
        valEl.style.fontSize = len > 16 ? '20px' : len > 12 ? '26px' : len > 9 ? '32px' : '40px';
        exprEl.textContent = expr;
      }
      function reset() { cur = '0'; acc = null; op = null; fresh = true; expr = ''; error = null; }
      function fail(msg) { error = msg; acc = null; op = null; fresh = true; expr = ''; }

      function press(k) {
        if (error && k !== 'C' && k !== 'CE') reset();
        if (/^[0-9]$/.test(k)) {
          if (fresh) { cur = k; fresh = false; }
          else if (cur.replace(/[-.]/g, '').length < 16) cur = cur === '0' ? k : cur + k;
        } else if (k === '.') {
          if (fresh) { cur = '0.'; fresh = false; }
          else if (!cur.includes('.')) cur += '.';
        } else if (OPS.includes(k)) {
          const v = parseFloat(cur);
          if (op && !fresh) {
            const r = compute(acc, op, v);
            if (r === null) { fail('Cannot divide by zero'); show(); return; }
            acc = r; cur = fmt(r);
          } else if (!op) acc = v;
          op = k; fresh = true;
          expr = `${fmt(acc)} ${op}`;
        } else if (k === '=') {
          if (op === null) { expr = ''; fresh = true; show(); return; }
          const b = parseFloat(cur);
          const r = compute(acc, op, b);
          if (r === null) { fail('Cannot divide by zero'); show(); return; }
          expr = `${fmt(acc)} ${op} ${fmt(b)} =`;
          cur = fmt(r); acc = null; op = null; fresh = true;
        } else if (k === 'C') reset();
        else if (k === 'CE') { cur = '0'; fresh = true; error = null; }
        else if (k === '⌫') {
          if (!fresh) { cur = cur.length > 1 ? cur.slice(0, -1) : '0'; if (cur === '-' || cur === '') cur = '0'; }
        } else if (k === '±') {
          if (cur !== '0') cur = cur.startsWith('-') ? cur.slice(1) : '-' + cur;
        } else if (k === '%') {
          const v = parseFloat(cur);
          const r = op && acc !== null ? (acc * v) / 100 : v / 100;
          cur = fmt(r); fresh = false;
        } else if (k === '√') {
          const v = parseFloat(cur);
          if (v < 0) { fail('Invalid input'); show(); return; }
          expr = `√(${fmt(v)})`; cur = fmt(Math.sqrt(v)); fresh = true;
        } else if (k === 'x²') {
          const v = parseFloat(cur);
          expr = `sqr(${fmt(v)})`; cur = fmt(v * v); fresh = true;
        } else if (k === '1/x') {
          const v = parseFloat(cur);
          if (v === 0) { fail('Cannot divide by zero'); show(); return; }
          expr = `1/(${fmt(v)})`; cur = fmt(1 / v); fresh = true;
        }
        show();
      }

      KEYS.flat().forEach((k) => {
        let cls = '';
        if (/^[0-9.]$/.test(k)) cls = 'num';
        else if (OPS.includes(k)) cls = 'op';
        else if (k === '=') cls = 'eq';
        keysEl.append(el('button', { class: cls, text: k, onclick: () => { press(k); root.focus(); } }));
      });

      const MAP = { '*': '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'CE', '%': '%', ',': '.' };
      root.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        let k = null;
        if (/^[0-9.]$/.test(e.key)) k = e.key;
        else if (MAP[e.key]) k = MAP[e.key];
        if (k) { e.preventDefault(); press(k); }
      });

      show();
      setTimeout(() => root.focus(), 50);
    },
  });
})();
