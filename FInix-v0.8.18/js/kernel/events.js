/* FInix kernel — global namespace + tiny event bus */
(function () {
  const F = (window.FInix = window.FInix || {});
  F.version = '0.8.18';

  const handlers = {};

  F.events = {
    /** Subscribe. Returns an unsubscribe function. */
    on(name, fn) {
      (handlers[name] || (handlers[name] = new Set())).add(fn);
      return () => handlers[name] && handlers[name].delete(fn);
    },
    off(name, fn) {
      handlers[name] && handlers[name].delete(fn);
    },
    emit(name, payload) {
      if (!handlers[name]) return;
      [...handlers[name]].forEach((fn) => {
        try { fn(payload); } catch (e) { console.error('[events]', name, e); }
      });
    },
  };
})();
