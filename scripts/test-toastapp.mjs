// Tests for toast/ (com.hearthng.toast, HearthNG's own notifications): appinfo.json, and toast.js run against a fake
// PalmSystem with fake timers (the window type and focus calls, the times, idle auto-close without PalmSystem.hide(),
// visibilitychange close guard, relaunch, dedupe, close).   Run: npm test
import {readFileSync} from 'fs';
import vm from 'vm';

let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
const dir = new URL('../toast/', import.meta.url);
const info = JSON.parse(readFileSync(new URL('appinfo.json', dir), 'utf8'));
const src = readFileSync(new URL('toast.js', dir), 'utf8');
const html = readFileSync(new URL('index.html', dir), 'utf8');
const css = readFileSync(new URL('toast.css', dir), 'utf8');

// ---- appinfo.json ----
eq(info.id, 'com.hearthng.toast', 'appinfo: id com.hearthng.toast (watch.sh and guard.sh launch this id)');
eq([info.type, info.main, info.visible, info.transparent, info.handlesRelaunch, info.noSplashOnLaunch, info.spinnerOnLaunch], ['web', 'index.html', false, true, true, true, false],
  'appinfo: web, index.html, no launch point (visible false), transparent, handles relaunch, no splash, no spinner');
eq([info.defaultWindowType, info.resolution], ['card', '1920x1080'], 'appinfo: a card window at 1920x1080 (toast.js makes it FLOATING), as eArcNG');
eq(/<script src="toast\.js"><\/script>/.test(html) && /id="toast"/.test(html), true, 'index.html loads toast.js and has the #toast box');
eq(/transform\s*:/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), false, 'toast.css has no CSS transform (with translateX(-50%) the TV showed the window only ~8 s after the launch)');
eq(/class="bar"><div id="toast"/.test(html) && /\.bar \{[^}]*text-align: center/.test(css) && /\.toast \{[^}]*display: inline-block/.test(css), true, 'the pill is centred by its .bar line (text-align, inline-block), not by a transform');
eq(/=>|\blet |\bconst |`/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false, 'toast.js is ES5 (no arrow functions, let, const or template strings)');

// ---- toast.js in a fake TV ----
function run (launchParams) {
  const calls = [];
  let now = 0; let timers = []; let nextId = 1;
  const box = {textContent: '', className: 'toast'};
  let clearCount = 0;
  const win = {
    closed: 0,
    setTimeout: (fn, ms) => { const id = nextId++; timers.push({id, at: now + ms, fn}); return id; },
    clearTimeout: (id) => { if (id !== undefined) clearCount++; timers = timers.filter((t) => t.id !== id); },
    close: () => { win.closed++; calls.push('close@' + now); },
    location: {search: ''}
  };
  win.PalmSystem = {
    launchParams: JSON.stringify(launchParams),
    setWindowProperty: (k, v) => calls.push(`prop ${k}=${v}@${now}`),
    setInputRegion: (r) => calls.push(`region ${JSON.stringify(r)}@${now}`),
    setKeyMask: (m) => calls.push(`keymask ${m.join(',')}@${now}`),
    activate: () => calls.push('activate@' + now),
    hide: () => calls.push('hide@' + now)
  };
  const listeners = {};
  const doc = {
    hidden: false,
    getElementById: () => box,
    addEventListener: (n, fn) => { listeners[n] = fn; }
  };
  win.window = win; win.document = doc;
  vm.runInNewContext(src, Object.assign(win, {document: doc, JSON, Number, Math, String, Date}));
  const advance = (ms) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift(); now = t.at; t.fn();
    }
    now = end;
  };
  const relaunch = (p) => { win.PalmSystem.launchParams = JSON.stringify(p); return win.webOSRelaunch(); };
  const fireDocRelaunch = (p) => { if (listeners.webOSRelaunch) listeners.webOSRelaunch({detail: p}); };
  const setHidden = (h) => { doc.hidden = h; if (listeners.visibilitychange) listeners.visibilitychange(); };
  return {calls, box, win, advance, relaunch, fireDocRelaunch, setHidden, now: () => now, timers: () => timers.length, clearCount: () => clearCount};
}

let r = run({text: 'Домашний экран загружается…', ms: 2000});
eq(r.box.textContent, 'Домашний экран загружается…', 'the text is shown');
eq(r.calls.slice(0, 5), ['prop needFocus=false@0', 'prop _WEBOS_WINDOW_TYPE=_WEBOS_WINDOW_TYPE_FLOATING@0', 'region [{"x":0,"y":0,"width":0,"height":0}]@0', 'keymask KeyMaskDefault@0', 'activate@0'],
  'at once: no focus, FLOATING, an empty input region, the default key mask, then activate() (as eArcNG)');
r.advance(60);
eq(r.calls.filter((c) => c.endsWith('@60')), ['prop needFocus=false@60', 'region [{"x":0,"y":0,"width":0,"height":0}]@60', 'keymask KeyMaskDefault@60'], 'after 60 ms the focus is given back again, no input region (as eArcNG)');
eq(r.box.className.indexOf('toast--show') !== -1, true, 'it fades in (toast--show)');
r.advance(3000);
eq([r.win.closed, r.box.className.indexOf('toast--show') !== -1], [0, true], '3060 ms: still on screen (2000 ms + 1100 ms for the window to come up)');
r.advance(40);
eq(r.box.className.indexOf('toast--show'), -1, '3100 ms: it fades out');
r.advance(150);
eq([r.win.closed, r.box.textContent, r.calls.filter((c) => c.indexOf('hide@') === 0).length], [0, '', 0],
  '3250 ms: enters transparent idle state without PalmSystem.hide() (avoids WAM timer freeze)');
eq(r.calls.filter((c) => c.indexOf('activate') === 0).length, 1, 'activate() only once on initial show');

// Relaunch during 15s idle window: displays instantly without activate() and without appearMs
r.advance(3000);
r.relaunch({params: {text: 'Again', ms: 1000}});
eq(r.box.textContent, 'Again', 'relaunch while idle: shows new text');
eq(r.calls.filter((c) => c.indexOf('activate') === 0).length, 1, 'relaunch while idle: no second activate() (zero focus steal)');
eq(r.box.className.indexOf('toast--show'), -1, 'relaunch while idle: starts without toast--show before 20 ms fade-in');
r.advance(20);
eq(r.box.className.indexOf('toast--show') !== -1, true, 'relaunch while idle: fades in after 20 ms');
r.advance(1129); // 1149 ms since relaunch
eq(r.box.textContent, 'Again', 'relaunch while idle: still visible at 1000+149 ms (no appearMs)');
r.advance(1);
eq([r.box.textContent, r.box.className.indexOf('toast--show'), r.win.closed], ['', -1, 0], 'relaunch while idle: clears into idle at 1000+150 ms');
r.advance(14999);
eq(r.win.closed, 0, 'relaunch while idle: stays open at 14999 ms idle');
r.advance(1);
eq(r.win.closed, 1, 'relaunch while idle: auto-closes after 15000 ms idle');

// Normal 15s idle auto-close without relaunch
r = run({text: 'IdleTest', ms: 1000, appearMs: 0});
r.advance(1150);
eq([r.box.textContent, r.calls.filter((c) => c.indexOf('hide@') === 0).length, r.win.closed], ['', 0, 0], 'idle test: clears at 1150 ms without PalmSystem.hide()');
r.advance(14999);
eq(r.win.closed, 0, 'idle test: still alive at 14999 ms after clear');
r.advance(1);
eq(r.win.closed, 1, 'idle test: auto-closes at 15000 ms after clear');

// visibilitychange while idle and hidden closes immediately so standby cannot freeze the timer
r = run({text: 'VisTest', ms: 1000, appearMs: 0});
r.advance(1150);
r.setHidden(true);
eq(r.win.closed, 1, 'visibilitychange: closes immediately when hidden while idle');

// visibilitychange while visible does not close mid-toast
r = run({text: 'VisActive', ms: 2000, appearMs: 0});
r.advance(100);
r.setHidden(true);
eq(r.win.closed, 0, 'visibilitychange: does not close while toast is actively showing');

// Empty {} or warm:true on cold launch closes immediately without activating
r = run({});
eq([r.win.closed, r.calls.filter((c) => c.indexOf('activate') === 0).length], [1, 0], 'no text: closes at once, never activated');
r = run({warm: true});
eq([r.win.closed, r.calls.filter((c) => c.indexOf('activate') === 0).length, r.calls.filter((c) => c.indexOf('hide@') === 0).length], [1, 0, 0], 'dead warm:true without text: closes at once without activate or hide');

// Empty {} relaunch while visible: cancels timers and enters idle (closes after 15s)
r = run({text: 'Shown', ms: 5000, appearMs: 0});
r.advance(100);
r.relaunch({});
eq([r.box.className.indexOf('toast--show'), r.box.textContent, r.calls.filter((c) => c.indexOf('hide@') === 0).length, r.win.closed], [-1, '', 0, 0], 'empty {} relaunch while visible: cancels timers and enters idle');
r.advance(15000);
eq(r.win.closed, 1, 'empty {} relaunch while visible: auto-closes after 15000 ms idle');

// Relaunch deduplication: window.webOSRelaunch and document webOSRelaunch event with same payload trigger show() once
r = run({text: 'Init', ms: 1000, appearMs: 0});
r.advance(1150);
r.relaunch({text: 'Dup', ms: 1000});
const clearsAfterFirst = r.clearCount();
r.fireDocRelaunch({params: {text: 'Dup', ms: 1000}});
eq(r.clearCount(), clearsAfterFirst, 'dedup: window.webOSRelaunch + document webOSRelaunch trigger show() only once');
r.advance(100);
r.fireDocRelaunch({text: 'Other', ms: 1000});
eq(r.box.textContent, 'Other', 'dedup: different payload on document event is still processed');

// Relaunch while visible resets timer and does not call activate() again
r = run({text: 'A', ms: 2000});
r.advance(1500);
eq(r.relaunch({params: {text: 'B', ms: 1000}}), true, 'relaunch is handled (webOSRelaunch returns true)');
eq(r.box.textContent, 'B', 'relaunch: the new text');
r.advance(900);
eq(r.box.textContent, 'B', 'relaunch while visible: still visible 900 ms later');
r.advance(300);
eq([r.box.textContent, r.win.closed], ['', 0], 'relaunch while visible: clears to idle 1000 + 150 ms after relaunch');
eq(r.calls.filter((c) => c.indexOf('activate') === 0).length, 1, 'relaunch while visible: no second activate()');

r = run({text: 'x', ms: 99999});
r.advance(3249);
eq(r.box.textContent, 'x', 'ms out of range (99999): still visible at 3249 ms (default 2000 ms)');
r.advance(1);
eq(r.box.textContent, '', 'ms out of range: cleared to idle at 3250 ms');
r = run({text: 'x', ms: 'abc'});
r.advance(3250);
eq(r.box.textContent, '', 'ms not a number: cleared to idle at 3250 ms');
r = run({text: 'x', ms: 1000, appearMs: 0});
r.advance(1149);
eq(r.box.textContent, 'x', 'appearMs 0: still visible at 1149 ms');
r.advance(1);
eq(r.box.textContent, '', 'appearMs 0: cleared to idle at 1150 ms');
r = run({text: 'x', ms: 1000, appearMs: 9999});
r.advance(2249);
eq(r.box.textContent, 'x', 'appearMs out of range (9999): still visible at 2249 ms (default 1100 ms)');
r.advance(1);
eq(r.box.textContent, '', 'appearMs out of range: cleared to idle at 2250 ms');
r = run({text: 'x'});
r.relaunch({close: true});
eq(r.win.closed, 1, '{"close":true}: closes at once');
r = run({text: 'x'.repeat(400), kind: 'error'});
eq([r.box.textContent.length, /toast--error/.test(r.box.className), /toast--long/.test(r.box.className)], [300, true, true], 'long text: cut to 300 characters, wrapped (toast--long); kind error: toast--error');

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
