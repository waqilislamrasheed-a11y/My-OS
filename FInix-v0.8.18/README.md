# FInix

A browser-based operating system built with **plain HTML, CSS and JavaScript** only.
No frameworks, no build step, no server.

Version 0.8.18: Command Prompt app (cmd) with 50 commands for folders, files, text, apps and tools. Supports pipes (|), > and >> redirection, %VARIABLES%, history, Tab completion, and a choice of colours.

Version 0.8.17: Added apps work when FInix is opened from a file: stylesheets and scripts are built in, and each app keeps its data in FInix (localStorage works inside apps).

Version 0.8.16: Added apps run. Each app in Applications appears in Launchpad and opens in its own window; apps are re-listed at startup and when folders change. Real folder drop is tested.

Version 0.8.15: Add App size limit raised from 25 MB to 50 MB per app.

Version 0.8.14: Add App (phase 1). Choose or drop a web app folder in Launchpad; FInix checks it and copies it into Applications. Launching comes next.

Version 0.8.13: Clock app with alarms that ring even when the window is closed, a timer, a stopwatch with laps, and a month calendar.

Version 0.8.12: Task Manager (open apps and windows, Quit, and Force Quit for a window stuck while closing). Version 0.8.11: Mission Control (Ctrl + Up or the grid icon in the menu bar) shows every desktop and open window. Version 0.8.10: Multiple desktops (up to four; switch with the numbers in the menu bar or Ctrl + Left / Right; right-click a number to remove one). Version 0.8.9: Spotlight search (Ctrl + Space or the search icon in the menu bar) finds apps, settings, actions and files. Launchpad moved to the Dock. Version 0.8.8: Dock editing (drag icons to reorder, drag one off the dock to remove it, Keep in Dock / Add to Dock from menus, reset from the dock's right-click menu). Version 0.8.7: Window snapping to screen corners (drag a window to a corner to fill a quarter). Version 0.8.6: Desktop widgets (clock and storage panel, Settings → Appearance). Version 0.8.5: Notification centre (click the clock). Version 0.8.4: Auto-lock (locks after 1–30 minutes idle). Version 0.8.3: Night mode (dark theme and warm tint at set times). Version 0.8.2: Quick Look (Space on a file). Version 0.8.1: Get Info. Earlier: wallpaper from your own photo, Sharingan and Six Eyes sound effects, switchable start-up animations (Sharingan, Six Eyes, Block build, Crafting grid, Creeper blast) with sound effects, password lock screen,
Write (word processor) and Code (editor with live preview).

## Run it

Open `index.html` in Chrome, Edge or Firefox (double-click is enough).
Your files are stored in the browser's IndexedDB, so use a normal (non-private) window.

The first time you open FInix, you create an account (name and password).
Next time, the lock screen asks for the password.

**About the password:** it is a lock for the screen only. It is stored as a
PBKDF2 hash, but your files are not encrypted. Anyone who can open this
browser profile can still read them. "Forgot password" erases all FInix data.

## Structure

```
index.html            page shell + script load order
css/base.css          design tokens (light/dark), shared buttons and inputs
css/splash.css        start-up animation: the eye opens (Sharingan)
css/shell.css         desktop, menu bar, dock, Launchpad, lock screen, windows
css/apps.css          styles for the built-in apps
css/write.css         Write
css/code.css          Code
js/kernel/
  events.js           global namespace (window.FInix) + event bus
  util.js             DOM builder el(), formatting, file icons
  settings.js         theme, accent, wallpaper, clock (localStorage)
  account.js          password hash, lockout, change password, erase
  lock.js             first-run setup and lock screen
  vfs.js              virtual file system on IndexedDB (files, folders, trash)
  ui.js               context menus, dialogs, toasts, file picker
  fsops.js            rename / delete / copy / paste / upload with dialogs
  wm.js               window manager (traffic lights, drag, resize, snap)
  apps.js             app registry, launcher, file associations
  shell.js            desktop icons, menu bar, dock, Launchpad
  splash-themes.js    start-up animation themes: Sharingan, Six Eyes, Block build, Crafting grid, Creeper blast, simple fade
  splash.js           start-up animation: progress, skip, preview, closing blink
  boot.js             boot sequence
js/apps/              one file per app (docx.js is the Word file reader and writer)
```

## Built in

- **Desktop:** menu bar (FInix menu, the focused app's menus, search, clock),
  dock with magnification, Launchpad (Ctrl+Space), wallpapers, light and dark themes, accent colours.
- **Lock screen:** Ctrl+Shift+L locks the screen. Five wrong passwords cause a short wait that grows longer.
- **Write:** rich text with a toolbar. Saves `.html`, opens `.html` and `.docx`, exports to Word (`.docx`).
- **Code:** project tree, tabs, syntax highlighting, line numbers, and a live preview.
  Linked `style.css` and `app.js` files are inlined into the preview. Markdown files show a rendered preview.
- **File Explorer, Notepad, Calculator, Image Viewer, Settings.**
- **Web Apps** (`js/apps/webhost.js`): add websites and open them in windows.
- **Photopea** (`js/apps/photopea.js`): edit images in Photopea inside a window.

Limits:
- Browsers block sound until the first click or key press, so the start-up waits for one press before it plays (every time the page loads).
- Images in the Code preview do not load from FInix files yet.
- Write exports bullet and numbered lists as text markers in Word.
- Importing a `.docx` keeps the text and bold, italic and underline, but drops list formatting and some styles.

## Writing an app (the App SDK)

```js
FInix.apps.register({
  id: 'myapp', name: 'My App', icon: '🧩', description: 'What it does',
  width: 700, height: 480, minWidth: 300, minHeight: 200,
  singleton: false,        // true = one window at a time
  opens: ['txt'],          // file extensions it can open
  init(win, args) {        // win.body is the empty content area
    win.body.textContent = 'Hello from My App';
    // args.path is set when the user opens a file with this app
    win.setMenus([{ label: 'File', items: [{ label: 'Close', action: () => win.close() }] }]);
  },
});
```

Then add `<script src="js/apps/myapp.js" defer></script>` to `index.html` before `boot.js`.

Useful APIs: `FInix.vfs` (read / write / list / move / copy / trash), `FInix.ui` (dialogs,
menus, toasts, `filePicker`), `FInix.apps.launch(id, args)`, `FInix.apps.openFile(path)`,
`win.setTitle()`, `win.setMenus()` (shows in the menu bar when the window is focused),
`win.on('close', fn)`, `win.beforeClose = async () => true | false`.

## Next

Paint, Sheets, a Photo Editor, and a Video Editor.
