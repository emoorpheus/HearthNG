# Changelog

## HearthNG 1.0.6 (based on Hearth 2.2.0)

Full performance, memory, security, and bundle-size overhaul, plus WAM-safe idle auto-close for `com.hearthng.toast` (`1.0.1`) and faster cached SAM takeover (`v14`).

- **Faster Startup & Boot (`takeover.sh` v14, `vite.config.ts`, `app.tsx`):**
  - Cached the working SAM rescan method in `$DIR/method`, cutting cold-boot rescan from ~19 s (`sam_nudge` fallback) to ~1 s on cached `block` boots.
  - Replaced synchronous `sleep` on empty foreground with cancelable async `empty_delayed`, added fast-path live bind-mount check before `stage()`, atomic `lock.d` locking with legacy file compat, `cmd_verify` foreground/active checks, `keepReady` flag support, watcher auto-restart on version bump, and BusyBox-safe `/proc` `kill_tree`.
  - Fixed initial hidden-launch visibility handling so `TIER2_MS` fires at ~20 s instead of ~5 s, split CSS out to `assets/style.css` (modern-only conditional loader), added a byte-0 Chrome 53 `Object.getOwnPropertyDescriptors` polyfill, paused the 1 s poll while hidden, cleaned nested `rAF`/retry timers, cached `readBundled()`, deferred `noteLife()`, and gated Settings memos behind `settingsOpen`.
- **Memory Leaks, Toast `1.0.1` & SSAP Hardening:**
  - `com.hearthng.toast` `1.0.1`: transparent 15 s idle state without `PalmSystem.hide()` (which freezes WAM JS timers on webOS 10.3.0), reusing the same PID with zero focus steal on repeat toasts, auto-closing to 0 MB RSS after 15 s idle or immediately when `idle && document.hidden`.
  - SSAP `service.js`: fixed `keeping()` early-release activity race, capped WebSocket buffers at 2 MB, fixed `sendText` stub, and deferred `evdev` fd close until active reads finish.
  - Fixed media/icon/DOM leaks across `backgrounds.ts`, `bundledcopy.ts`, `monoicon.ts` (hash keys, 64-entry LRU, `pending`-safe `unsubMono`, 8 s timeout, zeroed canvases), `Tile.tsx`, `wallpaper.ts` (12 MP cap under WAM 96 MB budget, Chromium 38 `dataUrlToBlob`), `Wallpaper.tsx` (0 `.wallpaper__layer` GPU layers on `oled-bare`), `theme.ts`, `luna.ts`, `log.ts`, `logfile.ts` (64 KB cap), and `ExtraKeys.tsx`.
- **Security, Shell Daemons & Compatibility:**
  - Hardened theme ZIP extraction (`themecmd.ts`: path/control-char/32 MB listing check, pre-extract symlink check, `du -sk`, `cp -PR`), split strict-TLS `fetchTextStrict` for updates, quoted `tvinput.ts`/`bootguardsh.ts`/`homehook.ts` commands, added explicit `undoallcmd.ts` folder/init.d lists and `/proc/mounts` check, aborted `writeHomeSetting` on unreadable `defaultApps`, fixed `com.webos.applicationManager` URIs (`screensaver.sh`, `probemappercmd.ts`), added whitespace-tolerant JSON parsing, added `BOOT_WAIT=15` guard in `poweron/guard.sh` and `homeapp/guard.sh`, added `mount.cifs` check + comma-escaped BusyBox fallback in `netfolder.sh`, rotated helper logs (64 KB), and replaced `Object.values` in `exitkey.ts`.
  - Stripped `.DS_Store` / `._*` in `scripts/package.sh`.
- **Bundle Size, Fonts & Render Polish:**
  - Externalized 19 helper assets into `helpers/` (loaded on demand via `helpertext.ts`), gated `PROBE_ENABLED` behind `__PROBE__` (default `false`), moved `citydata.ts` to lazy `data/cities.js`, and replaced `core-js-bundle` with a targeted 10 KB ES5 polyfill (`app.js` 861 KB -> 581 KB, −32.5%; `app.legacy.js` 1.29 MB -> 733 KB, −43.4%).
  - Converted 12 clock fonts from WOFF1 to WOFF2 (−69 KB), switched `@font-face` rules to `font-display: swap` with Chrome 53 `font-weight: 400` fallbacks, removed non-composited CSS transitions, reset `transform`/`will-change` on `.oled-bare .wallpaper`, added pure-Preact `memo`, isolated `useClock` inside `Clock`, and moved OLED pixel shift to DOM refs on modern builds.
  - Added Noto Sans Thai row to `THIRD_PARTY_NOTICES.md`.

## HearthNG 1.0.5 (based on Hearth 2.2.0)

Selected improvements ported from Hearth 2.3.0, hardened SAM takeover, Settings UI polish, Restart TV action, and package/tooling cleanup.

- **Widget Enhancements (from Hearth 2.3.0):** Added 7 date formats (`dateformat.ts`), language-neutral thermometer icons (`RangeGlyph`) for today's weather high/low, per-line font/size/weight settings for Date and Weather (`dateFont`, `dateSize`, `dateWeight`, `weatherFont`, `weatherSize`, `weatherWeight`), and font-aware thickness filtering (`fontWeights`/`nearestWeight`).
- **Wallpaper Opacity & Relaunch Burst Fix (from Hearth 2.3.0):** Applied `Wallpaper: opacity` veil to single built-in photos (`backgrounds.ts`) and restricted in-front highlight reset to genuine Home key presses so system relaunch bursts no longer jump focus back to the first tile.
- **SAM Takeover v13 (`takeover.sh`):** Added foreground recovery (`recover_front`), empty-foreground + `app_opening` / `tv_active` guards, `profile.blockedAppList` backup & restore (`backup_list`/`list_restore`), and a lighter `check_loop` (15 s interval with explicit `CHECK_PID` cleanup on exit).
- **Settings & System Polish:** Added *Restart the TV* action (`restartTv`), full-width Settings tab bar with partial edge peeks (`tabbar.ts`), and `reboot`/`cold` power-on reasons (`poweroncmd.ts`).
- **Build & Tooling Cleanup:** Removed 11 unused legacy `nature-*.jpg` wallpapers (−2.64 MB IPK size), fixed `probemore.ts` URLs to point to `emoorpheus/HearthNG`, and added `typescript5` devDependency so `npm test` / `lang-scan.mjs` runs cleanly without external workarounds.

## HearthNG 1.0.4 (based on Hearth 2.2.0)

Fixes for the self-updater, clock widget centering, Settings Essentials tab, complete Russian localization, and input-hook process re-injection reliability.

- **Clock Widget Centering (`Clock.tsx`):** Restored whole-pixel horizontal margin centering (`p9`) for `center` and `right` alignment after the 2.2.0 CSS update removed `translateX(-50%)`, fixing both the main home clock and Settings `WidgetPreview`.
- **Essentials Tab & Help Panels (`app.tsx`, `en.ts`, `ru.json`):** Restored the missing `Essentials` tab in Settings tabs and added complete help descriptions for HearthNG Look options (`preset`, `restoreLook`, `tileFrame`, `labelsOnFocus`).
- **Live Language Refresh on Misc Tiles (`app.tsx`):** Cloned `MISC_TILES` entries on language changes/loads so `Tile`'s `shouldComponentUpdate` immediately reflects translated labels (`Настройки HearthNG`, etc.).
- **Russian Localization Completed:** Translated all 259 missing UI labels, help texts, update prompts, network folder dialogs, essentials editor texts, and remote action descriptions (`docs/languages/packs/ru.json`, `public/languages/ru.js`).
- **Self-Updater Fixed (`repo/updates.json`, `updatecore.ts`, `probeinstallcmd.ts`):** Restricted update manifest and IPK verification strictly to `emoorpheus/HearthNG` releases and updated `repo/updates.json` + `repo/apps.json` so Check for updates tracks HearthNG releases rather than upstream `tld.my.customlauncher`.
- **Key Engine Re-Injection Resilience (`homehook.sh`):** Added live `/proc/$pid/maps` verification (`libinputhookpp.so`) for `lginput2` and `RELEASE` so restarted input daemons do not stay unhooked behind a stale `/tmp/inputhook` marker.

## HearthNG 1.0.3 (based on Hearth 2.2.0)

Integrated upstream Hearth 2.2.0 while strictly preserving user configuration and custom features, and resolved app kickout/reset race condition after TV turn-on/standby wake.

### HearthNG Improvements & Fixes

- **Helper 18-ng8 (Collision & App Kickout Resolution):**
  - **Eliminate app kickout after TV turn-on / long standby:** Fixed root cause where SAM's `last_input_handler` in `last_input` mode spawned `com.webos.app.home` and transient services (AirPlay, splash, inputcommon) dropped card windows to `(empty)` at ~43s after boot or standby wake. `watch.sh` no longer confuses transient background services with user apps, and automatically freezes LG Home and restores the running user app (`$LAUNCH_URI {"id":"$_target_app"}`) instead of opening HearthNG.
  - **Filter transient system services:** In `watch.sh`, `last_user_app` tracking now strictly filters out transient overlays and services (`airplay`, `com.webos.app.splash`, `com.webos.app.screensaver`, `com.webos.app.inputcommon`, `com.webos.app.notification`, `com.webos.app.voice`, `com.webos.app.toast`, `com.hearthng.toast`, `com.webos.service.*`).
  - **Extended cold-start protection window:** `app_opening()` debounce window extended from 8 s to 45 s to reliably cover cold boot and wake delays on heavier apps (Lampac, streaming apps).
  - **Wake loop active check:** `wake_open()` checks whether a real user app is already running before initiating any launcher launch on wake.
  - **Helper version bumped to `18-ng8`:** Installed helper on the TV automatically updates and restarts on launcher startup.
- **Upstream Hearth 2.2.0 Integration:**
  - Integrated Essentials tab and in-place Essentials editor (`EssentialsEdit`).
  - Integrated live previews and contextual Help panel in Settings.
  - Integrated *Most used* tile ordering (`orderByUsage`, `noteUsage`) replacing legacy recency.
  - Integrated Network folder support (SMB share for icons, wallpapers, themes).
  - Integrated unified *Map additional keys* (`ExtraKeys`, `maptargets`).
  - Integrated quiet mode auto power-off (`quietPowerOff`, `quietoff.ts`).
  - Integrated full cleanup of legacy update blockers and key filters (`retirePointerBlock`, `retireKeyFilter`, `cleanupOldBlock`).
  - Added Italian and Thai language packs with Noto Sans Thai fonts.
- **Preserved HearthNG Custom Capabilities:**
  - Complete Russian localization (`ru.json`, `ru.js`).
  - OLED Pure Black theme (`.oled-bare`, `.oled-black`).
  - Live HDMI video signal indicator dot (`hdmiSignalExist` / `signal`).
  - LG-style tile editing mode (`TileEdit`).
  - 100% backward-compatible config loading (`storage.ts` preserves all existing user preferences).

## 2.2.0

A bigger release: a calmer Settings screen with help and previews, an Essentials tab you can edit, *Most used* ordering, a network folder, many more buttons to map, and Italian and Thai language packs.

### Changes

- **Essentials tab.** A new first tab after Apps & Sources with the settings most people change: theme, wallpaper, widget, screen saver, quiet mode, icon size. *Edit Essentials* (last row) lets you add, remove and reorder its rows. The rows also stay in their own tabs.
- **Help and previews in Settings.** Every row can show a short help text beside the list, and rows that change how Home looks (icons, home row, margins, wallpaper, widget position, labels) show a live preview of the home screen. Settings use the full screen width, tab pills slide as you move, and the Magic Remote pointer scrolls the tab bar.
- **Row names say where they belong.** Rows with a general word now start with their area, for example *Home row: scroll speed*, *Widget: show the date*, *Weather: city*, *Screensaver: brightness*, *Favourites: side margin*. Nothing saved changes.
- **Most used** replaces *Order by last opened* (the switch keeps its place and its saved value). Apps you open most come first; favourites keep their places.
- **Network folder** (rooted, experimental). Use pictures, icons, themes, language files and screen saver pictures from a NAS or PC (SMB share, read only). If the share is not there, Hearth uses its built-in pictures. Thanks to Maksim (lordmax895-oss, pull request #53) for the way to connect.
- **Map additional keys** is rebuilt on the bundled key hook: four kinds of target (an app, an input, another remote button, a TV action such as *Screen off* or volume), a list of the TV's own inputs, and *Add a button* that only listens and does not start the app that button belongs to. Actions that are not tested on a TV are marked *untested*. The old *Reassign remote buttons* is gone: Hearth removes its filter once, keeps a backup of the old map, and asks you to map the buttons again. Thanks to Magic Mapper (afonsojramos, andrewfraley) for the ideas.
- **Home leaves Settings.** Press Home twice, or Back, to leave Settings. Settings no longer closes by itself when the TV sends Hearth a spurious relaunch.
- **Quiet mode** can switch the TV off a set time after the apps hide (*Quiet mode: switch the TV off after*). A pointer that wakes quiet mode uses up that one press and nothing else.
- **Uninstall Hearth and undo all system changes** (rooted, System tab, last row): takes back what Hearth changed on the TV, writes one log, restarts the TV when needed, and uninstalls Hearth.
- **Magic Remote pointer.** The pointer only moves the highlight in the middle of the home row; in the outer 20% the row scrolls smoothly, at the speed of *Home row: scroll speed*. A hover no longer jumps the row.
- **Screen saver.** The video stays inside its frame while the OLED care drift runs; the care frame is 12 px. Saver rows have help texts. The saver log says which app was in front when the saver started (for issue #48).
- **Slideshow *Each visit*** always shows a new picture: at once when Hearth is back in front after a minute or more away, and right after the first frames at a restart.
- **Widget size** goes from 40 to 200 on the scale shown; date and weather text grow with the clock. The favourites bottom margin starts at 30 on fresh installs.
- **Weather** tries three Open-Meteo hosts and remembers the one that worked (pull request #51, Maksim).
- **Cities.** The city list is now grouped by country, 50 cities each for the countries of the bundled languages, including Italy and Thailand. A saved city keeps working.
- **Languages.** Italian (pull request #55, doppiaRR) and Thai (pull request #56, MangaThatsFine) join French, Polish, Brazilian Portuguese, Indonesian, Spanish, German, Arabic and Russian. All new texts exist in every bundled language; texts in id, es, de, ar, ru, fr, it, pl and pt-BR are machine translated.
- **Guides.** The README and the guides explain the Essentials tab, help and previews, the network folder, key mapping and installing with webOS Dev Manager on a rooted TV.

### Fixes

- The highlight no longer jumps to the first app while you move along the row (a relaunch while Hearth was in front reset it). *When Home is pressed* now starts on the first app for fresh installs; saved values stay.
- Favourites: Up and Down glide instead of jerking.
- The Settings preview shows the wallpaper at once, not only after a change.
- *Block LG update pop-up* (2.1.5) is removed (LG's pop-up cannot be closed from outside). TVs that had it On are cleaned once at start and *Software update* works again.
- The clock, pop-ups and app monograms are drawn on whole pixels, so their text stays sharp.
- Helpers no longer keep the Homebrew Channel's open sockets: each one closes all file descriptors above 2 before it starts, so the TV's service hub cannot be held up by a leftover socket (seen as "root status pending" on a webOS 3.9 TV; not yet tested on a TV). Thanks to chriskoperdraad-tech (pull request #54).

### Texts

- New help texts and row names were machine translated into all bundled languages except Thai; the texts missing in the Italian pack were machine translated too. Corrections are welcome.

## HearthNG 1.0.1

Bugfix release: prevent launcher takeover and reload loop after TV idle/screensaver when launching apps.

- **Fix false standby on webOS Screen Saver:** `watch.sh` (`tv_active()`) now recognizes `"Screen Saver"` power state as active. Previously, when the screensaver kicked in, the helper misclassified the TV as entering standby, triggering `standby_begin()` and queuing a forced wake launch upon subsequent user activity.
- **App cold-start guard (`app_opening`):** Added launch marker `/tmp/launcher-opening` in `src/app.tsx`, `src/screens/Recents.tsx`, and `watch.sh`. On webOS 24/25 with low RAM/swap, cold-starting heavier apps can produce an empty foreground state for 1–2 seconds. The watcher now detects when an app launch was initiated within the last 8 seconds, ignoring empty foreground transitions and avoiding erroneous fallback to `com.hearthng.launcher`.
- **Increased empty foreground debounce:** Default `EMPTY_DELAY` increased from 0.2 s to 1.5 s in `watch.sh` to allow slow app window initialization to complete before triggering any launcher recovery.
- **Helper version bumped to `18-ng6`:** Existing installations automatically reapply the new scripts and restart the background watcher upon launcher startup.

## HearthNG 1.0.0 (based on Hearth 2.1.3)

First version of the HearthNG fork. Test build.

- New app ID `com.hearthng.launcher`, title HearthNG, version 1.0.0; the about line in Settings names the authors and the Hearth version it is based on: `HearthNG 1.0.0 by emoorpheus, based on Hearth 2.1.3 by rudra-avatar`. It installs next to Hearth, does not update it and does not take over its settings.
- *Replace LG Home (helper)*: LG Home's own process (webOS 25) is frozen while HearthNG is in front; checks after every launch, a restart of HearthNG and, as a last resort, LG Home with a notification; standby handled; a subscription that goes quiet is noticed within about 10 s and made again; a loading notification only when HearthNG is late (Russian or English by the TV's menu language); a watchdog that restarts the helper (at most 5 times per boot); an emergency exit (`stop.sh`, `stop.sh resume`) that survives a restart.
- Russian language bundled.
- Documentation: README and docs name the app HearthNG and have an *Authors* part (HearthNG by emoorpheus; Hearth by rudra-avatar and contributors; Hearth began as a fork of partridgeworks/webos-launcher; MIT). Lines about the original Hearth (its Homebrew Channel entry, its compatibility reports, its issue tracker) keep the name Hearth; the compatibility table is marked as Hearth's, HearthNG itself is tested on one TV. Example commands use `TV_IP` instead of an address.
- The texts name the app HearthNG (before: Hearth), in English and in the bundled languages (110–115 texts each); *Hearth* alone stays only where a text means the original Hearth (`tld.my.customlauncher`). The TV input is added as *HearthNG*. The language note points to `docs/language_packs.md` in the HearthNG source code (HearthNG has no GitHub Pages site). The helper's log lines and code comments are not changed.
- Power-on: `appinfo.json` has `"needNetworkToLaunchOnBoot": false`. Without it the TV's start-up screen (CoverUI) holds back the power-on app for up to 10 s while the network is not up; HearthNG does not need the network to open. On OLED65M59LA, webOS 10.3.0 (`/var/log/messages`, seconds after boot, one boot before and one after): HearthNG asked for at 23.7 s before, 16.2 s after; its window shown at 25.4 s before, 20.4 s after; the network came up at 30.0 s.
- A fresh install follows the TV: the interface language is the TV's menu language when it is one of the bundled ones (read from the settings service, `localeInfo.locales.UI`; `ru-RU` on OLED65M59LA, webOS 10.3.0), otherwise English. The browser's language is not used: the TV starts its web engine with `--lang=en-US` whatever the menu language is. A fresh install also starts with HearthNG's screen saver off and a plain black background (Hearth: screen saver on, the fish photo); *Reset visual settings* and the *Standard* preset now give the black background too. Saved settings are not changed. Every start writes the TV's menu language to the helper log.
- Own notifications: a second small app, `com.hearthng.toast` (`com.hearthng.toast_1.0.0_all.ipk`, not on the home screen), shows the helper's notifications for 2 s over any app, without taking the remote (the overlay way of [eArcNG](https://github.com/emoorpheus/eArcNG)). The window appears about 1.3 s after the launch, and the 2 s count from then (`appearMs`, 1100 ms by default). The notification has no CSS `transform`: with one, the TV (OLED65M59LA, webOS 10.3.0) put the window on the screen only about 8 s after the launch. Without the app, or when its launch is refused, the TV's notification as before. `TOAST_STYLE` (auto, own, system) and `TOAST_MS` for tests; `WATCH_TOAST="text" sh watch.sh` shows one notification. Helper version 18-ng2.
- Moving tiles the LG way: hold OK on a tile, then Left/Right move it, Up goes to the buttons above it (hide, uninstall, a star: OK adds the tile to the favourites, again takes it out), OK or Back ends it.
- *Uninstall apps* never removes the original Hearth (`tld.my.customlauncher`).
- Setting the Home app keeps the TV's other default-app entries: the TV's `setSystemSettings` replaces the whole `defaultApps` object, so a write of `home` alone erased `MembershipApp` (seen on webOS 10.3.0). HearthNG and its guard now read the object first and write it back with only `home` changed.
- *Map home button* and the extra buttons stay usable when the Input Hook app has its own button settings: HearthNG changes only the codes it is asked to and gives back the previous entry of a code when its setting is removed.
- *Replace LG Home (helper)* without a Home button setting: where the helper freezes LG Home (webOS 25), the warning says that the Home button then opens nothing (on OLED65M59LA, webOS 10.3.0, 0 of 5 presses did anything).
- Edit mode: the bin is shown only for apps that can be uninstalled.
- Edit mode: the round buttons above a tile at the screen edge are moved inwards, so none is cut off. Before, they were always centred over the tile, and over the first tile the left button reached past the screen edge (seen on OLED65M59LA, webOS 10.3.0, with two buttons; with three, 35 px of the first one were off the screen).
- Magic Remote pointer: hidden when HearthNG comes to the front, and once more when the TV turns it on itself within 0.6 s after that (on OLED65M59LA, webOS 10.3.0, the TV showed it 141–244 ms after every Home press mapped through Input Hook; a launch without the key showed none). The TV reports it by `cursorStateChange` or by the key codes 1536 (shown) and 1537 (gone), and both count: after a held Back had closed an app, only the key codes came. Later the pointer is left alone, so shaking the remote brings it back at once. One line about it in the helper log 3 s after.
- A held Back no longer closes HearthNG: the TV turns Back held for 1 s into Exit and closes the app in front unless its window takes Exit (`_WEBOS_ACCESS_POLICY_KEYS_EXIT`). HearthNG takes it (key code 1001) and only hides the pointer that the TV turns on with it, the same way as after Home. The first key codes it has no use for go to the helper log.
- *Replace LG Home (helper)*: when an app is closed and nothing is in front, the helper asks for HearthNG after 0.2 s instead of 0.5 s. On OLED65M59LA, webOS 10.3.0, the screen stayed empty 0.73–0.90 s in 18 of 22 such cases, 0.5 s of it this wait; in none of the 22 did another app come after the empty screen. Helper version 18-ng3.
- Languages: the copy of a bundled language kept on the TV is stamped with the version and a hash of its texts, so a build with new texts replaces it. Before, the stamp was the version only (1.0.0), and new texts stayed English.
- *Look, Preset*: Standard, OLED, OLED (minimal), Night, Minimal and Gallery set the colours and decorations in one go (sizes and places stay); *Your own* brings back the look you had. OLED (minimal) is the OLED look with icons at 70 %, no widget, no weather and Hearth's screen saver off; leaving it puts those four back, except one changed since. New switches *Icon outline* and *Name only under the selected icon*. With the one-colour icon styles, letter tiles of apps without a picture are one colour too.
- *When the TV turns on, open…*: an app the TV says is not installed (SAM's `getAppLoadStatus`: `exist` false) is named so. The row reads *(not installed)* for the chosen app, the list shows it, and the restart line says that until the restart the TV tries to open an app that is not installed. On OLED65M59LA, webOS 10.3.0, such a copy (the original Hearth's, for `tld.my.customlauncher`, which had been removed) made the TV show LG's Apps store with error -102. "(now)" and "Live TV or the last input" in that list are translated now.
- *Replace LG Home (helper)* and the original Hearth (`tld.my.customlauncher`), which writes its own helper into the same folder: when it is installed, or another launcher's helper is in the folder, switching the helper on says so first; the row reads *Another launcher's helper* for a helper that is not HearthNG's (before, it read *On* while that helper ran; the two are told apart by the launcher ID `watch.sh` opens by default). The watchdog (helper 18-ng4) shows a notification when another launcher's helper has replaced HearthNG's and LG Home is unfrozen; a missing `watch.sh` (the helper switched off) gives none.
- *Set HearthNG as the TV's Home app*: an app from before that the TV says is not installed is not given back to the Home button; LG Home is used instead. The start-up script of Hearth's P0.x packages (`80-boot-hearth`) made `tld.my.customlauncher` the Home app at every start.
- OLED black: pure black tiles, focus and Settings background; with the theme's own background, a flat black wallpaper without gradient, shading or text shadow.
- Hearth 2.0.2 taken over: French and Polish, *Uninstall apps*, wallpaper *Picture size*, a 20 s slideshow step, screen saver *Brightness* in 10 % steps, shorter screen saver row names, *Add Hearth as a TV input* as one On/Off row (HearthNG no longer takes itself out of the TV inputs at start). Russian texts for all of it.
- Hearth 2.1.0 taken over: Português (Brasil), the *Glyph* icon style, *Widget backdrop*, the wallpaper interval *Each visit*, a new row scroll speed *Fast* (the old *Fast* is *Max*), *Hide the Hearth Settings tile*, saving when the TV's storage is full, *Replace LG Home with SAM (experimental)* (it, the helper and the Home app setting grey each other out), the *Map home button* and *Map additional keys* fixes with the 2016 Magic Remote drawing, the webOS 3 fixes (HD panel, start-up warnings, boot guard) and the whole-session Debug report. Russian stays HearthNG's own translation (Hearth 2.1.0 brings a machine translation); the new texts are added to it.
- Not taken from Hearth 2.1.0: *Check for updates* (it installs the original Hearth, not HearthNG) and *Reorder home row* (holding OK already moves the tile in HearthNG's edit mode). From it the edit mode takes the saving: the order is written 0.7 s after the last step and at once when edit mode ends or HearthNG leaves the front, not after every step. Settings no longer has its own re-order screen (Hearth 2.1.0 removed it).
- *Hide the HearthNG Settings tile*: Settings opens from a gear among the buttons above the tile in edit mode (hold OK on an app, then Up); five presses of Down on the Home screen bring the tile back until HearthNG restarts.
- Not taken from Hearth 2.1.1: its one change, *Check for updates* also on TVs without root (HearthNG has no *Check for updates*).
- Hearth 2.1.2 taken over: *LG Home* as a job for *Map additional keys* (a warning first while a way of replacing LG Home is on), and on webOS 3 the LG Home tile sends the TV its Home key when the TV refuses to open LG Home (rooted TVs). Russian texts for it.
- Hearth 2.1.3 taken over: LG Home on webOS 3 sends the Home key to the devices named like a remote first, at most three, and tries the next when the TV logs no `NL_HOME_SHOWN` (script `lghome-v2`, so a TV with the older script gets the new one); the README and guides describe *Replace LG Home with SAM (experimental)*.

## 2.1.3

A small fix for the LG Home button on webOS 3 TVs.

### Fixes

- **LG Home on webOS 3 TVs** (rooted). Hearth now sends the Home key to the remote-control device of the TV first, and when the TV does not react it tries the next device. Before, on some TVs the key went to another device and nothing happened. Thanks to James18232, who debugged this on a webOS 3.4.3 TV: he sent the logs and the list of key devices, found that the remote is `event3`, and tested the fix by hand (issue #36).

### Guides

- The README and the guides now describe the *Replace LG Home with SAM (experimental)* option and credit Glasshouse for it. The recommended settings are now five, and SAM comes first because it avoids the flash of LG Home.

## 2.1.2

LG Home can now be opened from a remote button, and from the LG Home tile on webOS 3 TVs.

### New

- **LG Home** is a new job for *Map additional keys* (Settings, System, Remote control). Give a button of your remote this job and it opens LG's own home screen, on every webOS version. If a way of replacing LG Home is switched on, Hearth first warns that LG Home would not stay in front and lets you switch the replacement off first.

### Fixes

- **The LG Home tile on webOS 3 TVs** (rooted). webOS 3 has no LG Home app, so the tile could not open it. When the TV refuses the launch, Hearth now sends the TV its Home key instead. Thanks to James18232 for finding this way (issue #36).

## 2.1.1

A small fix.

### Fixes

- **Check for updates** also shows in Settings, System on TVs without root (it was missing there in 2.1.0). Without root it points you to the Homebrew Channel for the update.

## 2.1.0

A larger update: Hearth can now check for newer versions and install them itself, the home row can be re-ordered right on the Home screen, there is a new icon style, two more languages, and many fixes for webOS 3 TVs.

### Languages

- New: **Russian** (*Русский*, machine translated, shown with the *(machine translated)* mark) and **Português (Brasil)**, written and checked by assanches (issue #38), without the mark.
- Every language that comes with Hearth now has every text (French, Polish and Portuguese had a few gaps; they were filled by machine and are not yet checked by their authors, so corrections are welcome).

### Updates

- **Check for updates** is the first row of Settings, System. It looks only when you press OK and lists the newer versions with a short summary each.
- On a rooted TV, OK on the list asks *Install Hearth ...?* and installs the newest version, then shows the result. If that does not work, or the TV is not rooted, it opens the Homebrew Channel instead.

### Home screen

- **Reorder home row** moves apps right on the Home screen: hold OK on an app, choose *Reorder home row*, then OK picks an app up, the arrow keys move it, OK puts it down, Back exits. Favourites and the other apps keep their own order. This replaces the *Re-order* button in Settings and the four *Move* entries of the app menu.
- **Hide the Hearth Settings tile** (Look, Home row): removes the tile from the row. Hold OK on any app and choose *Hearth Settings* to open Settings; five presses of Down also bring the tile back until Hearth restarts.
- New icon style **Glyph**: just the shape, no tile. The focused icon only grows. *Icon tile: Dark* gives dark shapes and labels, *Light* gives light ones. Icons are drawn with smoother edges (they are made once again after the update).
- With the *Minimal* icon style the focused app grows a little more.
- *Row scroll speed*: there is a new **Fast** level and the old *Fast* is now called **Max**. Your saved choice keeps working as before.

### Widget and wallpaper

- **Widget backdrop** (Widget, Widget look): a soft dark or light glow behind the clock, date and weather so they read on bright pictures. Off, or 5 to 100. New installs start at 25; if you updated it stays Off until you turn it on.
- The wallpaper interval has a new level, **Each visit**: a new picture after a restart and after you were away for a minute or more.

### Settings

- The Settings background is a little more see-through.
- The colours of the picker screens (Recent apps, key drawings, pop-ups) are calmer.
- If Hearth cannot save your settings because the TV's storage is full, it now frees what it can rebuild, says so, and never writes an old copy over your newer choices.
- *Replace LG Home with SAM (experimental)* is back in System, TV start: a black stand-in is mounted in LG Home's place so the TV opens Hearth through it. It and the helper switch each other off (greyed out while the other is on).

### Remote and Home button

- **Map home button** now keeps listening when you press Home, shows the *Home button mapped* pop-up every time a button is mapped (also when it fails, with the reason), and while it listens the Home button no longer leaves Hearth. Detection of pressed buttons was rewritten.
- On webOS 3, *Map home button* picks the right button number from the key hook's log (it used a table slot, so the mapped Home button never fired). Thanks to chriskoperdraad-tech (pull request #37), who also tested and researched on a webOS 3.9 TV (issue #23).
- In *Map additional keys*, *Use the other method* now says plainly on a TV that cannot use it (webOS 3: no key filter list) and points to the first method; *Press a button* shows why it failed. A drawing of the 2016 Magic Remote was added. Thanks to Obednal97 (pull request #39, issue #36).

### webOS 3 TVs

- Fix for webOS 3 sets with an HD panel (such as the 32LJ600B): the screen was drawn shrunk into the top-left corner. Hearth no longer asks the TV for a fixed screen size. Reported by ggranata3 (issue #41). Reinstall the app to get it (the Homebrew Channel update does that).
- *Add Hearth as a TV input* and *When the TV turns on, open...* now warn on webOS 3 that some sets hang at start-up with them. On these TVs Hearth also keeps a small safeguard that takes the input or the power-on app out again if the TV does not reach Hearth after two start-ups (experimental; not yet tested on a TV that hangs). Reports: issues #23 and #43.

### Smaller changes

- The Debug tab's report file holds the whole session, not only the last lines.
- Many fixes and tests behind the scenes.

## 2.0.2

### Languages

- New languages that come with Hearth: **Français** (fr) and **Polski** (pl), written and checked by native speakers. Credits: Polish by sir_RAFIK (issue #35); French by Foxinou35 (issue #33). They carry no *(machine translated)* mark.

### Changes

- *Add Hearth as a TV input* is back in System, TV start, as one On/Off row (rooted TVs). Hearth no longer takes itself out of the TV inputs after an update.
- *Uninstall apps* button in Settings, Apps & Sources, Apps (rooted TVs): press it, then OK on an app to uninstall it, after a confirmation.
- Wallpaper *Picture size*: *Fill the screen* (as before) or *Fit* (the whole picture). Your wallpaper stays as it was until you change it.
- The wallpaper slideshow can change picture every 20 seconds.
- Screen saver *Brightness*: *Dim* now goes from 10% to 80% in steps of 10% (your saved choice is kept).
- Screen saver tab: the *Screen saver:* start of each row name is gone (the tab already says it).

## 2.0.1

### Fixes

- Updating from 1.2.0: a bundled photo you had chosen now maps to the same picture in 2.0 (before, some became another photo, and *Restore my settings from before the update* brought back the wrong one). The old *Nature 1* picture is no longer included and becomes the default photo. Thanks to Obednal97 for the report and the table (issue #32).

## 2.0.0

A big update: a new Settings layout, many more looks, a screen saver, a Home button that needs no other app, languages, and a full app list on TVs without root. Your apps, their order, names, favourites and TV-installed features are kept when you update. **Once**, the look, widget, wallpaper, home-row and quiet-mode values you had saved are reset to the new defaults (*Restore my settings from before the update* in Settings, Look brings them back once).

### New defaults

- A fresh install starts with the photo *Photo: 1*, a centred widget near the top, OLED black, weather off, quiet mode (apps hide after 20 s, the screen dims 20 s later), *When Home is pressed* = the app you opened last, the LG Home and System Settings tiles hidden, input status on, and the built-in video screen saver on (the TV switches off 5 minutes after it starts).
- *Reset look and clock* is now *Reset Hearth visual settings to default*.

### Settings

- New layout: tabs *Apps & Sources*, *Look*, *Widget*, *Wallpaper*, *Screen saver*, *System*. Rows live in groups that start closed and close again when you leave them; Back closes an open group first.
- *Show widget* switch; the widget has a live preview beside the list.
- Fewer rows: icon styles, shadow, fade, panel size and saver brightness are one row each.
- Settings background is a little more see-through; every row has one short description.

### Home screen

- **Favourites row:** hold OK on an app, *Add to favourites*. Home then shows only that row; Down shows all the other apps.
- **Order by last opened:** one switch puts the apps you opened last first.
- **When Home is pressed:** the highlight starts on the first app, or on the app you opened last. After switching the TV on it starts on the first app. A second Home press goes to the first app. (Idea and first code by Obednal97, pull request #20, built on an idea by iulyax27.)
- **Input status:** inputs with nothing plugged in are greyed out; a connected HDMI device's name shows under its input (rooted TVs). (Pull request #16 by Obednal97, adapted.)
- **Home row loops** (Right on the last app goes to the first); held keys start slowly and speed up; *Row scroll speed* (Slow, Medium, Fast); the Magic Remote pointer no longer runs away.
- App icons that change after an app update are noticed (pull request #21 by Obednal97). The Settings list keeps the rows above and below the highlighted one in view (pull request #17 by Obednal97).
- *Close all* in Recent apps closes the panel. Quiet mode also hides the bottom fade.

### Look and widget

- Themes: OLED black, Calm blue-grey, Midnight blue, Deep forest, **Deep teal** and **Warm graphite**. The light themes are gone (a saved one loads as OLED black).
- Icon styles: Original, Minimal, Dark mono, Soft mono, Accent mono, Gradient mono and **Tinted tile**; *Icon tile* Dark or Light; *Icon colour*; *Icon opacity*.
- **27 fonts** (ten new ones) for the widget and the app names; name font, size and thickness; widget alignment left, centre or right; widget colour *Follow theme* with its own ink on every theme; widget shadow levels.
- **Quiet mode** can also dim the screen (strength 10-80 %); **OLED shift** moves the clock and apps a few pixels each minute.
- Wallpaper: 25 new bundled photos (1920x1080), slideshows with subfolders and no picture-count limit, smooth cross-fade, and the chosen photo is painted in the very first frame.

### Custom themes (rooted TVs)

- Load a theme zip (Settings, Look, Theme): colours, widget colour, fonts, icon style, app pictures, app order and names, cities and a wallpaper or slideshow. *Save this theme*, browse saved themes with the arrows, *Delete this theme*.
- *Export theme base* writes your apps, names and icons as a starting zip for you or an AI helper. Format: `docs/theme/theme-guide.md`.

### Screen saver (rooted TVs, experimental)

- Replaces the TV's saver with your pictures, GIFs, videos or a slideshow, or the **built-in night fireplace video** (Night Stock Videos by Vecteezy). Own picture time, shuffle, fit or fill, OLED care, brightness, *Show it now*, and switch the TV off after a chosen time. A restart puts LG's saver back. On webOS 10 and newer it is untested.

### Home button, remote and TV start (rooted TVs)

- **Home button opens Hearth, no other app needed:** Hearth carries the Input Hook key hook (GPL-3.0, credited). *Map home button* finds LG's Home code (773, 774, 125) and maps it by itself, then a pop-up says whether it worked; a guide with a drawing of your remote helps when it does not. The mapping survives restarts. A separately installed Input Hook app with its own settings is never changed; Hearth then greys the rows out with the reason.
- **Map additional keys:** give the remote's colour buttons and other dedicated buttons a new job (open an app or input, Hearth, mute, or nothing). Home, arrows, OK, Back, power, volume, channels and numbers are never taken. (Pull requests #19 and #22 by Obednal97, adapted.)
- **When the TV turns on, open...:** the TV opens Hearth (or any app) at power-on, after one restart. It replaces *Add the launcher as a TV input*, which is gone (Hearth removes the old input once). (Method and first code from pull request #25 by Obednal97.)
- **Set Hearth as the TV's Home app** (experimental; worked on webOS 4.5, not on 7.6). (Pull request #18 by Obednal97.)
- **Replace LG Home (helper)** is one click and also starts the bundled key hook; the old *script and SAM* method was replaced (a TV that had it is cleaned up once). A new SAM option came later, in 2.0.3.
- **Keep Hearth ready** (experimental): asks the TV to keep Hearth in memory so Home opens it at once; a warning shows first, a failing step switches it off with the reason, and *Reopen Hearth if the TV closed it* is a second switch. Both grey out on a TV without a memory list.
- **LG preloaded apps** (experimental): see which apps LG keeps loaded in the background and switch some off; nothing is closed; *Everything back to LG's setting* undoes it. (Approach from Glasshouse.)

### Languages

- *Hearth language* (System, first row): English, languages that come with Hearth (no root: **Indonesian, Spanish, German, Arabic**; written by Claude, marked *(machine translated)* until a native speaker reviews them) and your own language file (rooted TVs). Every menu text can be translated; guide `docs/language_packs.md` and the *Translation* issue form. Scripts other than Latin, Cyrillic, Greek and Arabic are not supported yet; Arabic stays left to right.

### Without root

- The **full app list with icons now loads on a non-rooted TV** (*LG Connect Apps* switched on): newer LG firmware (webOS 11.2, 43.21.x) refuses a web page's own connection, so a small helper service packaged with Hearth makes it. Tested on a non-rooted LG TV, webOS 11.2.0, firmware 43.21.44. The method for the helper service is from free-my-tv pull request #285 by simbasjungles. TV icons are kept after the first load, so they show at once after a restart.
- *Open Hearth without root: guide* explains Quick Access (hold a number key 1-9) and the second-device watcher. Replacing LG Home without root is not possible; the guide says why.

### Faster start

- The Home button work goes first; the app list refresh, weather and other checks wait 20-30 s; the key hook and helper start after the first frame; saved wallpapers are painted by CSS before the first render; converted icons are saved between starts.

### Guides and reporting

- Guides on GitHub Pages: a beginner guide for people who have never done this before, a full guide to every feature, custom themes, language files and troubleshooting. The README is rewritten.
- *Compatibility report* form: tell us your TV, webOS, firmware and whether Hearth works. A maintainer checks the report and marks it `verified`; a workflow then adds it to the **Tested TVs** table by itself.
- Fixes: the key hook and the helper no longer overwrite each other's start-up link after a restart; the key hook start marker is written only after the hook is really up; held-key and pointer scrolling; the free-RAM reading is gone for good; scripts clean up their links and folders if Hearth is uninstalled without switching them off.

## 1.2.0

- **Edit names and icons** (Settings → Apps or Sources, hold OK on an item): rename an app or input, pick another icon (16 input symbols, the bundled app logos), or use your own picture from a USB drive or the TV (rooted TVs, saved inside Hearth's settings). *Use the app's / TV's name and icon* resets it. See the README, "Edit a name or icon".
- **Hearth for WebOS** is the public name; the README now explains the two ways to replace LG Home (helper script, SAM), their known problems, and a recommended setup with Input Hook. The Home key code is 773 on the test remote; others may differ.
- **Back on the home row** always opens the Recent apps panel; the old "jump to the first app" is gone.
- **Quiet mode** (apps fade after a chosen idle time, 10-60 s; off by default), **OLED shift** (slow pixel shift, on by default, with an off switch), **icon spacing**, **wallpaper opacity**, **name colour**, and **bundled photos** with a slideshow. Quiet mode and OLED shift follow ideas from iulyax27 (pull request #10).
- **Icon batches** and the Input Hook guide: thanks to iulyax27 (pull request #8).
- **Speed:** the clock redraws Home once a minute (it was once a second) and unchanged tiles are not redrawn (worst key delay on the reference TV 200 ms to 66 ms).
- **Credits:** Alejandro Morales (#1), chriskoperdraad-tech (#2, #3), ganondorft (#6), iulyax27 (#8, #10), community contribution (author not named); projects and ideas are listed in the README. Developed with Claude (Anthropic).
- **Recent apps panel:** Back on the home screen opens a panel along the bottom with the TV's recent apps (rooted TVs). OK opens one, holding OK closes it, ↑ reaches *Close all*, Back closes the panel. Width and height are in Settings → Look. The idea comes from a community contribution (1.6.0 build, author not named); the code is Hearth's own.
- **Icon shape** (Settings → Look): rounded or sharp square, squircle, circle, leaf, arch, teardrop. **Bottom fade** (Settings → Wallpaper): darkness and height. Both from the same contribution.
- **Ten more clock fonts** (Outfit, Work Sans, Bricolage Grotesque, Big Shoulders, Jura, Tektur, JetBrains Mono, Lora, Poiret One, Pixelify Sans) and **six clock thickness steps** (Thin to Bold), from the same contribution. **Widget shadow** switch: a slight drop shadow behind the time, date and weather (Settings → Wallpaper).
- **webOS 3.x (Chromium 38)** from the same install file: a loader picks `app.js` or the ES5 `app.legacy.js`; custom properties are emulated there; the helper script watches the system log for the Home bar (`HOOK_VERSION` 9). Ideas and the watcher lines from pull requests #2 and #3 by chriskoperdraad-tech. Users with two webOS 3 TVs report that it works.
- **Widget shadow strength** (Settings, Wallpaper) beside the shadow switch.
- **Experimental: app list without root** (Settings, Options, "Load app list from the TV without root (experimental)"): pairs with the TV's own remote-control service and reads the full app list; the order is Homebrew, then the TV, then the built-in list. Ideas from the public protocol; see README "Not rooted".
- **Quiet mode** brings the apps back when you return from an app (it used to stay hidden until a key was pressed). **Load app list from the TV without root (experimental)** is hidden on rooted TVs. Settings shows the TV's **IP** address at the bottom right; the wallpaper guide and README now point there instead of the Homebrew Channel.
- **Tests tab:** frame timer and key delay (idle, Settings, Home) and start-up times (tests 28-31), to measure speed on a real TV. "Run all tests" skips the tests that need you to act or run long (21, 26, 29-31), and every test is given up after two minutes.
- **Photo slideshow** now cross-fades and no longer redraws the whole launcher on each change.
- **webOS 11:** the root options no longer stay greyed out on a rooted webOS 11 TV once a one-time permission step is done: `tools/webos11-permission.sh` (inside the app; run it once over SSH, see "webOS 11" in the README). The "TV refused the command" message now says so. Thanks to ganondorft (pull request #6) for finding the cause and the fix.
- **Building on Windows:** the helper and start-up scripts are always written to the TV with plain line ends, and `.gitattributes` keeps `*.sh` files LF (also from pull request #6).

- **Replace LG Home with a script and SAM** (Settings → Options). Instead of reacting after LG Home has appeared, a small black stand-in is mounted over
  LG Home's own folder and the TV's app manager (SAM) is restarted once to read it, so the TV opens Hearth through LG Home's own place and **LG Home is never
  drawn** (Home, Back out of an app, waking the TV). A root watcher opens Hearth the moment the TV reports the stand-in in front. The mount lives in memory
  only; a link in the startup folder redoes it about 25 s into each start, and until then the watcher works as the helper script does. A start-up that does not
  finish is not repeated, and the method switches itself off if Hearth cannot be opened. It cannot be on together with the helper script: each greys the
  other out. Adapted from Glasshouse (see THIRD_PARTY_NOTICES.md); (this method was removed in 2.0.0).

- *Make this launcher the default instead of LG Home* is now **Replace LG Home with a helper script**. The helper now always starts at boot, so the
  *Start the launcher helper at boot* row is gone (installing the new version adds the boot link to an existing helper). Its description warns that LG Home can
  flash for a moment and points to the Input Hook app.

## 1.1.0

The launcher is now called **Hearth**, with a new icon, and it is faster, easier to set up and much more complete.

- **Weather** under the clock: temperature, conditions and today's high and low, from [Open-Meteo](https://open-meteo.com) (no account, no key). Choose a city from a list of about 75 or search for any place
  in the world. Celsius or Fahrenheit. It is read from a saved copy at start-up and refreshed in the background, so it never slows the home screen down.
- **Widget colour and opacity** (Settings → Wallpaper) for the clock, date and weather: white, warm white, ice blue, amber, grey, dark grey, black and three gradients (Ember, Ocean, Dusk), at 10 to 100 %.
  Readable on light pictures, and a description explains why.
- **Six clock fonts** (Inter, TV font, Poppins, Oswald, Roboto Mono, Cormorant Garamond).
- **Add Hearth as a TV input** so the TV can start straight into it (Options → Add the launcher as a TV input).
- **LG logo switch:** Options → *Show the LG logo when the TV starts* reads and changes LG's own (normally hidden) setting.
- **Refresh list** button in Settings → Apps, to find newly installed apps at once.
- **Move to end** in an app's menu (hold OK), **System Settings** tile, and **LG Home** moved before it.
- **Back on the home row** jumps to the first app.
- Icon size down to 50 % and side margin up to 300 px. **Reset look and clock** moved to the Look tab.
- **Install and update through the Homebrew Channel:** add this repository once and the Homebrew Channel shows new versions (see the README).

**Faster and smoother**
- The app list is checked and reloaded in the background a few seconds after Hearth appears, not at start-up, and merged into fewer calls. The saved full app list and its icons are never replaced by the small built-in list.
- Smoother scrolling along the row (only movement and fade are animated).
- The Home-button helper now starts about a second after Hearth appears, which removes the short flash of LG Home after boot, even with *Start the launcher helper at boot* switched off.

**Clearer messages and non-rooted TVs**
- Every failure now says what failed and why (service not running, no root, refused, too slow, or the command's own error), with a *Try again* in the wallpaper picker.
- Options that need a rooted TV are **greyed out with the reason** when the TV cannot run commands, so a non-rooted TV still gets the core launcher.

**Fixes**
- Settings → Options showed only its first row on some TVs (seen on webOS 6): the list now measures the real screen.
- Launching an app could leave the launcher reappearing in a loop until the TV was restarted: the helper no longer feeds back on itself.
- TV input add and remove now work (the app declares the `supportGIP` capability).
- After a restart the saved full app list and icons are kept when the Homebrew service is not up yet.
- Options order: TV input, live app list, helper (the "experimental" labels were removed from those three); the alternative home-app method is last.

**Tested on:** LG firmware 03.01.16 (webOS 8.0.0) and newer, webOS 6.x and webOS 4.x. Newer versions should work.

Co-authored-by: Claude (Anthropic) <noreply@anthropic.com>

## 1.0.0

First release of this fork of [partridgeworks/webos-launcher](https://github.com/partridgeworks/webos-launcher).

**Home screen**
- A centre clock (12-hour with a small AM/PM, or 24-hour) with the date, and one row of apps along the bottom, plus **LG Home** and **Settings** tiles.
- **OLED black** (default) or a calm blue-grey theme.
- Everything adjustable from the remote: clock size, thickness, colour, vertical and horizontal position, and whether to show the date and AM/PM;
  icon size; side and bottom margins; app order and which apps and HDMI inputs appear.

**Wallpaper**
- Plain background, one picture, or a **slideshow from a folder on a USB drive or the TV's storage**, with a folder browser, shuffle and an interval of 10 seconds to 1 hour (including 30 minutes).
- Pictures are read through the Homebrew Channel (the TV's web view cannot open files), shrunk if far larger than the screen, and skipped with a clear
  message if too big or not a picture.

**Speed and memory**
- The app list and the last wallpaper are cached, so the launcher draws its full screen at once; a black splash replaces the grey flash.
- While in the background the launcher lets go of its wallpaper and stops its clock.
- Optional **Close LG Home when the app opens**, and **Close LG Home now** (shows the memory freed).

**Experimental: making the launcher the TV's default**
- **Make this launcher the default instead of LG Home:** a small background helper opens the launcher whenever the TV brings LG Home to the front
  (Home, Back, boot). Nothing is replaced or mounted. **Start the launcher helper at boot** is a separate switch (one link in the startup folder).
  After opening the launcher the helper checks that it really appeared and asks again if not. The LG Home tile still opens LG's own Home.
  It writes a log and a `diagnose.sh` report for troubleshooting (see `src/homehook/README.md`). LG Home is never ended while it is the app in front.
- **Alternative method:** the TV's own home-app setting, which may only work on webOS 5 and newer (it did not on webOS 4).

**Targeted at older webOS:** built for, and tested on, an LG TV on webOS 4.x with the Homebrew Channel. Newer versions are untested.
- **Slideshow shuffle keeps its place** across restarts instead of starting a new order each time. Thanks to [@alejandro](https://github.com/alejandro) (pull request #1); the next picture now waits one interval after start-up instead of loading at once.
- **New defaults** for a fresh install and for *Reset look and clock*: clock follows the TV's 12/24-hour setting, weather on for Delhi with the city name and without high and low, icons at 90%, side margin 20 px, bottom margin 10 px. Reset now also restores the weather and the icon opacity. Existing settings are kept.
- **Smoother start and wallpaper changes:** the dark shade behind the clock and row is no longer drawn on light themes, nor on a plain pure-black background; a slideshow now fades the new picture in over the old one instead of fading both at once.
- README: how to copy your own wallpapers to the TV.
- Light themes: the pale glow behind the clock and the app row is gone, so dark wallpapers look right.
