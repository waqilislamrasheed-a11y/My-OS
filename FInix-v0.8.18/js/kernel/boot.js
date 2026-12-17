/* ==========================================================
   FInix kernel — boot sequence
   start-up animation (js/kernel/splash.js) runs from page load
   → storage, windows and shell are built behind it
   → the eye shuts and opens on the lock screen
     (first run: account setup) → first run: the Welcome note
   ========================================================== */
(function () {
  const F = window.FInix;

  async function boot() {
    F.splash.step(0.08, 'Loading settings');
    F.settings.load();
    F.settings.apply();

    let firstRun = false;
    F.splash.step(0.2, 'Opening your files');
    try {
      await F.vfs.init();
      firstRun = await F.vfs.seedDefaults();
    } catch (e) {
      console.error(e);
      F.splash.step(0, 'FInix needs browser storage (IndexedDB). Try a normal, non-private window.');
      return;
    }

    F.appInstall.scan().catch((e) => console.error(e));   // added apps appear in Launchpad

    F.splash.step(0.55, 'Preparing windows');
    F.wm.init();
    F.lock.init();
    F.shell.init();
    F.widgets.sync();

    F.splash.step(1, 'Ready');
    await F.splash.ready();                  // the intro has run its course

    let unlocked = null;
    await F.splash.finish(() => {            // the lids are shut: build the lock screen behind them
      unlocked = F.account.exists() ? F.lock.unlockScreen() : F.lock.setup();
    });
    await unlocked;                          // resolves when the account is created or unlocked

    if (firstRun) setTimeout(() => F.apps.openFile('/Documents/Welcome to FInix.txt'), 500);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
