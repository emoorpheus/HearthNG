/* HearthNG notifications (com.hearthng.toast). The helper (watch.sh, guard.sh) launches this app instead of a system
 * notification:
 *   luna-send -n 1 luna://com.webos.applicationManager/launch \
 *     '{"id":"com.hearthng.toast","params":{"text":"Home screen is loading…","ms":2000}}'
 * The window floats over whatever is on screen and does not take the remote: _WEBOS_WINDOW_TYPE_FLOATING, needFocus
 * false, an empty input region (the technique of eArcNG and of Nikolay1243's eARC Volume Overlay, checked there on an
 * OLED65M59LA). It closes itself `ms` after it appears (500-10000, default 2000). The window comes up some time after
 * this script starts (OLED65M59LA, webOS 10.3.0: the surface manager showed it 1.32-1.34 s after the launch request,
 * the script runs 0.23 s after it), so on a cold launch the time counts from the script start plus `appearMs`
 * (0-5000, default 1100). A launch while it is on screen (relaunch) puts the new text up and starts `ms` again;
 * {"close":true} closes it at once. No CSS transform in toast.css: with one the window came up only ~8 s after the
 * launch. Written for old Chrome (ES5). */
(function () {
  'use strict';
  var CFG = { ms: 2000, minMs: 500, maxMs: 10000, fade: 150, longText: 70, appear: 1100, maxAppear: 5000, idleClose: 15000 };
  var box = document.getElementById('toast');
  var timers = {};
  var idle = false;
  var everActivated = false;
  var focusPending = false;
  var lastRelaunchSig = '';
  var lastRelaunchAt = 0;
  var lastRelaunchSrc = '';

  function later(name, fn, ms) { window.clearTimeout(timers[name]); timers[name] = window.setTimeout(fn, ms); }
  function cancel(name) { window.clearTimeout(timers[name]); delete timers[name]; }
  function cancelAll() { cancel('show'); cancel('hide'); cancel('close'); cancel('focus'); cancel('idle'); }
  function num(v, lo, hi, dflt) { var n = Number(v); return v !== undefined && v !== null && v !== '' && n >= lo && n <= hi ? n : dflt; }
  function paramsOf(input) {
    var p = input;
    try { if (typeof p === 'string') p = JSON.parse(p); } catch (e) { p = {}; }
    if (!p || typeof p !== 'object') p = {};
    if (p.params && typeof p.params === 'object') p = p.params;
    return p;
  }

  /* no input region and the default key mask: the remote stays with the app under the notification */
  function noInput() {
    if (!window.PalmSystem) return;
    if (PalmSystem.setInputRegion) PalmSystem.setInputRegion([{ x: 0, y: 0, width: 0, height: 0 }]);
    if (PalmSystem.setKeyMask) PalmSystem.setKeyMask(['KeyMaskDefault']);
  }
  /* a floating window without focus */
  function passive() {
    if (!window.PalmSystem) return;
    if (PalmSystem.setWindowProperty) {
      PalmSystem.setWindowProperty('needFocus', 'false');
      PalmSystem.setWindowProperty('_WEBOS_WINDOW_TYPE', '_WEBOS_WINDOW_TYPE_FLOATING');
    }
    noInput();
  }
  function releaseFocus() {
    focusPending = false;
    if (window.PalmSystem && PalmSystem.setWindowProperty) PalmSystem.setWindowProperty('needFocus', 'false');
    noInput();
  }

  function closeNow() {
    cancelAll();
    idle = false;
    focusPending = false;
    lastRelaunchSrc = '';
    window.close();
  }

  function enterIdle() {
    cancelAll();
    idle = true;
    focusPending = false;
    box.textContent = '';
    box.className = 'toast';
    // Do NOT call PalmSystem.hide(): webOS WAM suspends JS timers on hidden pages, which leaves the 33 MB process alive forever.
    if (document.hidden) { closeNow(); return; }
    later('idle', closeNow, CFG.idleClose);
  }

  function show(p) {
    var text = typeof p.text === 'string' ? p.text.slice(0, 300) : '';
    if (!text) {
      if (everActivated) enterIdle();
      else closeNow();
      return;
    }
    var wasIdle = idle;
    var needActivate = !everActivated;
    cancelAll();
    box.textContent = text;
    box.className = 'toast' + (p.kind === 'error' ? ' toast--error' : '') + (text.length > CFG.longText ? ' toast--long' : '') + (needActivate || wasIdle ? '' : ' toast--show');
    if (needActivate) {
      passive();
      // activate() only once on cold launch: calling it again while alive can steal focus from the app underneath
      if (window.PalmSystem && PalmSystem.activate) PalmSystem.activate();
      focusPending = true;
      later('focus', releaseFocus, 60);
      later('show', function () { box.className += ' toast--show'; }, 20);
    } else {
      if (wasIdle) later('show', function () { box.className += ' toast--show'; }, 20);
      if (focusPending) later('focus', releaseFocus, 60);
    }
    var delay = num(p.ms, CFG.minMs, CFG.maxMs, CFG.ms);
    if (!everActivated) delay += num(p.appearMs, 0, CFG.maxAppear, CFG.appear);   // cold launch: the window is not up yet
    everActivated = true;
    idle = false;
    later('hide', function () {
      box.className = box.className.replace(/ toast--show/g, '');
      later('close', enterIdle, CFG.fade);
    }, delay);
  }

  function handle(input) {
    var p = paramsOf(input);
    if (p.close === true || p.close === 'true') { closeNow(); return; }
    show(p);
  }

  function onRelaunch(input, src) {
    var p = paramsOf(input);
    var sig = '';
    var now = typeof Date !== 'undefined' && Date.now ? Date.now() : 0;
    try { sig = JSON.stringify(p); } catch (e) { sig = ''; }
    if (sig && lastRelaunchSrc && lastRelaunchSrc !== src && lastRelaunchSig === sig && now >= lastRelaunchAt && now - lastRelaunchAt < 50) return;
    lastRelaunchSrc = src;
    lastRelaunchSig = sig;
    lastRelaunchAt = now;
    handle(p);
  }

  window.webOSRelaunch = function () {
    var p = {};
    try { p = window.PalmSystem ? PalmSystem.launchParams : {}; } catch (e) { /* ignore */ }
    onRelaunch(p, 'fn');
    return true;
  };
  document.addEventListener('webOSRelaunch', function (event) {
    if (event && event.detail !== undefined) onRelaunch(event.detail, 'event');
  }, true);
  document.addEventListener('visibilitychange', function () {
    if (idle && document.hidden) closeNow();
  });

  var initial = {};
  try { initial = window.PalmSystem ? PalmSystem.launchParams : {}; } catch (e) { /* ignore */ }
  if (!window.PalmSystem && window.location.search) {       // a browser preview: ?text=...&ms=...
    initial = {};
    window.location.search.slice(1).split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) initial[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
  }
  handle(initial);
}());
