// Tests for Wave 1 P0 memory/leak/race fixes across backgrounds, bundledcopy, theme, luna, Tile, Wallpaper, and ExtraKeys.
import {build} from 'esbuild';
import {readFileSync} from 'fs';

let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

const srcDir = new URL('../src', import.meta.url).pathname;

// Shared fake browser environment
let timers = [];
let nextTimerId = 1;
let now = 0;
const rootVars = {};
const revoked = [];
let blobId = 0;

function resetTimers () { timers = []; nextTimerId = 1; now = 0; }
function advance (ms) {
  const end = now + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    const t = timers[0];
    if (!t || t.at > end) break;
    timers.shift(); now = t.at; t.fn();
  }
  now = end;
}

const origCreate = URL.createObjectURL;
const origRevoke = URL.revokeObjectURL;
URL.createObjectURL = () => `blob:leaktest-${++blobId}`;
URL.revokeObjectURL = (u) => { revoked.push(u); };

globalThis.window = globalThis;
globalThis.setTimeout = (fn, ms) => { const id = nextTimerId++; timers.push({id, at: now + (ms || 0), fn}); return id; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
globalThis.requestAnimationFrame = (fn) => globalThis.setTimeout(fn, 16);
globalThis.cancelAnimationFrame = (id) => globalThis.clearTimeout(id);
globalThis.performance = {now: () => now};
globalThis.localStorage = (() => {
  const m = {};
  return {getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }};
})();
globalThis.document = {
  hidden: false,
  baseURI: 'file:///app/index.html',
  documentElement: {style: {setProperty: (k, v) => { rootVars[k] = v; }}},
  head: {children: [], appendChild (el) { el.parentNode = this; this.children.push(el); }, removeChild (el) { this.children = this.children.filter((x) => x !== el); el.parentNode = null; }},
  createElement: (tag) => ({tag, children: [], appendChild (n) { this.children.push(n); }, parentNode: null}),
  createTextNode: (t) => ({textContent: t}),
  addEventListener: () => {},
  removeEventListener: () => {}
};

// 1. bundledcopy.ts: dropBundledCopy aborts active XHR and FileReader
{
  const out = new URL('../node_modules/.cache-leak-bundled.mjs', import.meta.url).pathname;
  await build({entryPoints: [`${srcDir}/lib/bundledcopy.ts`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
  const bc = await import(out + '?' + Date.now());
  let xhrAborted = 0, readerAborted = 0;
  let lastXhr = null, lastReader = null;
  globalThis.XMLHttpRequest = class {
    constructor () { this.response = {size: 10}; this.onload = null; this.onerror = null; lastXhr = this; }
    open () {}
    send () {}
    abort () { xhrAborted++; }
  };
  globalThis.FileReader = class {
    constructor () { this.result = ''; this.onload = null; this.onerror = null; lastReader = this; }
    readAsDataURL () {}
    abort () { readerAborted++; }
  };
  resetTimers();
  bc.saveBundledCopy('photo-01', 'file:///photo-01.jpg');
  advance(60000);
  eq(!!lastXhr, true, 'bundledcopy: XHR started');
  bc.dropBundledCopy();
  eq(xhrAborted, 1, 'bundledcopy: dropBundledCopy aborts active XHR');

  bc.saveBundledCopy('photo-02', 'file:///photo-02.jpg');
  advance(60000);
  lastXhr.onload();
  eq(!!lastReader, true, 'bundledcopy: FileReader started');
  bc.dropBundledCopy();
  eq(readerAborted, 1, 'bundledcopy: dropBundledCopy aborts active FileReader');
}

// 2. backgrounds.ts: earlyImage and photoHold released; --wallpaper-image cleared on gradient / OLED black
{
  const out = new URL('../node_modules/.cache-leak-bg.mjs', import.meta.url).pathname;
  await build({entryPoints: [`${srcDir}/lib/backgrounds.ts`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
  const bg = await import(out + '?' + Date.now());
  const imgs = [];
  globalThis.Image = class {
    constructor () { this.onload = null; this.onerror = null; this.complete = false; this.naturalWidth = 0; this._src = ''; imgs.push(this); }
    get src () { return this._src; }
    set src (v) { this._src = v; }
  };
  bg.startEarlyPhoto('photo-show', 'gradient');
  const earlyImg = imgs[imgs.length - 1];
  eq(!!earlyImg && earlyImg.src.length > 0, true, 'backgrounds: startEarlyPhoto creates earlyImage');
  bg.takeEarlyPhoto();
  eq([earlyImg.src, earlyImg.onload, earlyImg.onerror], ['', null, null], 'backgrounds: takeEarlyPhoto releases earlyImage');

  bg.startEarlyPhoto('photo-show', 'gradient');
  const earlyImg2 = imgs[imgs.length - 1];
  bg.applyBackground('charcoal', {wallpaperStart: '#000', wallpaperMid: '#000', wallpaperEnd: '#000'}, true, 100);
  eq([earlyImg2.src, rootVars['--wallpaper-image']], ['', 'none'], 'backgrounds: switching to plain/OLED clears earlyImage and --wallpaper-image');

  bg.applyBackground('photo-01', {wallpaperStart: '#000', wallpaperMid: '#000', wallpaperEnd: '#000'}, true, 100);
  const holdImg = imgs[imgs.length - 1];
  holdImg.onload();
  bg.applyBackground('theme', {wallpaperStart: '#000', wallpaperMid: '#000', wallpaperEnd: '#000'}, true, 100);
  eq([holdImg.src, holdImg.onload, holdImg.onerror, rootVars['--wallpaper-image']], ['', null, null, 'none'], 'backgrounds: switching to OLED/theme releases photoHold and clears --wallpaper-image');
}

// 3. theme.ts: resetThemeFonts revokes font blob URLs and discards stale async font loads
{
  const out = new URL('../node_modules/.cache-leak-theme.mjs', import.meta.url).pathname;
  let resolveChunks = null;
  await build({
    entryPoints: [`${srcDir}/lib/theme.ts`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
    plugins: [{name: 'stub', setup (b) {
      b.onResolve({filter: /^\.\/apps$/}, () => ({path: 'apps-stub', namespace: 'stub'}));
      b.onResolve({filter: /^\.\/wallpaper$/}, () => ({path: 'wp-stub', namespace: 'stub2'}));
      b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: `export const exec = () => Promise.resolve(''); export const shellQuote = (v) => v;`, loader: 'js'}));
      b.onLoad({filter: /.*/, namespace: 'stub2'}, () => ({contents: `export const baseName = (p) => p; export const fileUrl = (p) => 'file://' + p; export const isSafePath = () => true; export const mimeType = () => 'image/png'; export const readFileChunks = () => globalThis.__themeChunks();`, loader: 'js'}));
    }}]
  });
  const theme = await import(out + '?' + Date.now());
  globalThis.PalmServiceBridge = function () {};
  revoked.length = 0;
  localStorage.setItem('hearth-theme-v1', JSON.stringify({
    zip: 't.zip',
    theme: {name: 'T', fonts: {files: [{id: 'f1', label: 'F1', file: 'f1.woff2'}]}}
  }));
  globalThis.__themeChunks = () => Promise.resolve([new Uint8Array([1, 2, 3])]);
  theme.ensureThemeFonts(['f1']);
  await new Promise((r) => setImmediate(r));
  theme.resetThemeFonts();
  eq(revoked.length, 1, 'theme: resetThemeFonts revokes active font blob URL');

  // Stale async font load must be discarded without creating/leaking a URL or style node
  revoked.length = 0;
  const stylesBefore = document.head.children.length;
  globalThis.__themeChunks = () => new Promise((res) => { resolveChunks = res; });
  theme.ensureThemeFonts(['f1']);
  theme.resetThemeFonts();
  const blobsBefore = blobId;
  resolveChunks([new Uint8Array([4, 5, 6])]);
  await new Promise((r) => setImmediate(r));
  eq([blobId, document.head.children.length], [blobsBefore, stylesBefore], 'theme: stale async font load is discarded after resetThemeFonts');
  delete globalThis.PalmServiceBridge;
}

// 4. luna.ts: finish() clears bridge.onservicecallback = null
{
  const out = new URL('../node_modules/.cache-leak-luna.mjs', import.meta.url).pathname;
  await build({entryPoints: [`${srcDir}/lib/luna.ts`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
  const luna = await import(out + '?' + Date.now());
  let lastBridge = null;
  globalThis.PalmServiceBridge = class {
    constructor () { this.onservicecallback = null; lastBridge = this; }
    call () { this.onservicecallback('{"returnValue":true}'); }
    cancel () {}
  };
  await luna.lunaCall('luna://test/ok');
  eq(lastBridge.onservicecallback, null, 'luna: bridge.onservicecallback cleared on resolve');
  globalThis.PalmServiceBridge = class {
    constructor () { this.onservicecallback = null; lastBridge = this; }
    call () {}
    cancel () {}
  };
  resetTimers();
  const p = luna.lunaCall('luna://test/timeout', {}, 10);
  advance(10);
  let caught = false;
  try { await p; } catch { caught = true; }
  eq([caught, lastBridge.onservicecallback], [true, null], 'luna: bridge.onservicecallback cleared on timeout');
  delete globalThis.PalmServiceBridge;
}

// 5. Tile.tsx: unsubscribes from monoicon on unmount and when imageUrl changes
{
  const out = new URL('../node_modules/.cache-leak-tile.mjs', import.meta.url).pathname;
  const monoEvents = [];
  globalThis.__monoEvents = monoEvents;
  await build({
    entryPoints: [`${srcDir}/components/Tile.tsx`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
    jsx: 'automatic', jsxImportSource: 'preact',
    plugins: [{name: 'stub', setup (b) {
      b.onResolve({filter: /^\.\.\/lib\/monoicon$/}, () => ({path: 'mono-stub', namespace: 'stub'}));
      b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: `
        export const monoIconsOn = () => true;
        export const monoVersion = () => 1;
        export const monoFor = (u, cb) => { globalThis.__monoEvents.push(['sub', u, cb]); return null; };
        export const unsubMono = (u, cb) => { globalThis.__monoEvents.push(['unsub', u, cb]); };
      `, loader: 'js'}));
    }}]
  });
  const {Tile} = await import(out + '?' + Date.now());
  const tile = new Tile({model: {key: 'k1', label: 'A', imageUrl: 'icon1.png'}, focused: false});
  tile.render();
  tile.props = {model: {key: 'k1', label: 'A', imageUrl: 'icon2.png'}, focused: false};
  tile.render();
  tile.componentWillUnmount && tile.componentWillUnmount();
  eq(monoEvents.map((e) => [e[0], e[1]]), [['sub', 'icon1.png'], ['unsub', 'icon1.png'], ['sub', 'icon2.png'], ['unsub', 'icon2.png']], 'Tile: unsubscribes old icon on src change and current icon on unmount');
}

// 6. Wallpaper.tsx: 0 .wallpaper__layer divs in bare/gradient mode; wallpaper--fit stays accurate; fade-timer race cannot revoke active blob
{
  const out = new URL('../node_modules/.cache-leak-wp.mjs', import.meta.url).pathname;
  globalThis.__wpLoad = () => Promise.resolve({url: 'blob:new-1', snapshot: null});
  globalThis.__wpRelease = (u) => { revoked.push(u); };
  await build({
    entryPoints: [`${srcDir}/components/Wallpaper.tsx`], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
    jsx: 'automatic', jsxImportSource: 'preact',
    plugins: [{name: 'stub', setup (b) {
      b.onResolve({filter: /^preact\/hooks$/}, () => ({path: 'hooks-stub', namespace: 'hooks'}));
      b.onResolve({filter: /^\.\.\/lib\/wallpaper$/}, () => ({path: 'wp-stub', namespace: 'wp'}));
      b.onResolve({filter: /^\.\.\/lib\/backgrounds$/}, () => ({path: 'bg-stub', namespace: 'bg'}));
      b.onLoad({filter: /.*/, namespace: 'hooks'}, () => ({contents: `
        export const useRef = (init) => globalThis.__hooks.useRef(init);
        export const useState = (init) => globalThis.__hooks.useState(init);
        export const useEffect = (fn, deps) => globalThis.__hooks.useEffect(fn, deps);
      `, loader: 'js'}));
      b.onLoad({filter: /.*/, namespace: 'wp'}, () => ({contents: `
        export const clearWallpaperCache = () => {};
        export const listImages = () => Promise.resolve(['/a.jpg']);
        export const loadPicture = (p) => globalThis.__wpLoad(p);
        export const readWallpaperCache = () => null;
        export const releasePicture = (u) => globalThis.__wpRelease(u);
        export const createShuffleOrder = () => ({take: () => '/a.jpg', shown: () => {}});
        export const wallpaperCacheId = (m, p) => m + '|' + p;
        export const writeWallpaperCache = () => true;
        export const takeEarlyStatic = () => null;
        export const endEarlyStatic = () => {};
      `, loader: 'js'}));
      b.onLoad({filter: /.*/, namespace: 'bg'}, () => ({contents: `
        export const PHOTO_IDS = ['photo-01'];
        export const photoUrl = () => 'file:///p.jpg';
        export const nextPhoto = () => 0;
        export const takeEarlyPhoto = () => -1;
      `, loader: 'js'}));
    }}]
  });
  const {Wallpaper} = await import(out + '?' + Date.now());

  function makeHost () {
    const refs = []; const states = []; const effects = [];
    let ri = 0, si = 0, ei = 0;
    const makeEl = () => {
      const cls = new Set();
      return {
        style: {}, offsetWidth: 0,
        classList: {
          add: (...xs) => xs.forEach((x) => cls.add(x)),
          remove: (...xs) => xs.forEach((x) => cls.delete(x)),
          contains: (x) => cls.has(x)
        }
      };
    };
    globalThis.__hooks = {
      useRef: (init) => { if (!refs[ri]) refs[ri] = {current: init}; return refs[ri++]; },
      useState: (init) => {
        const idx = si++;
        if (!(idx in states)) states[idx] = typeof init === 'function' ? init() : init;
        return [states[idx], (v) => { states[idx] = typeof v === 'function' ? v(states[idx]) : v; }];
      },
      useEffect: (fn, deps) => { effects.push({idx: ei++, fn, deps}); }
    };
    const prevDeps = []; const cleanups = [];
    const render = (props) => {
      ri = 0; si = 0; ei = 0; effects.length = 0;
      const vnode = Wallpaper(props);
      // Bind refs on rendered DOM nodes
      const findLayers = (n) => {
        if (!n) return [];
        const list = Array.isArray(n) ? n : [n];
        const out = [];
        for (const x of list) {
          if (!x || typeof x !== 'object') continue;
          if (x.props && typeof x.props.class === 'string' && x.props.class.indexOf('wallpaper__layer') >= 0) out.push(x);
          if (x.props && x.props.children) out.push(...findLayers(x.props.children));
        }
        return out;
      };
      const layerNodes = findLayers(vnode);
      if (refs[2] && !refs[2].current) refs[2].current = makeEl();
      if (refs[0]) refs[0].current = layerNodes[0] ? (refs[0].current || makeEl()) : null;
      if (refs[1]) refs[1].current = layerNodes[1] ? (refs[1].current || makeEl()) : null;
      for (const e of effects) {
        const changed = !prevDeps[e.idx] || !e.deps || e.deps.length !== prevDeps[e.idx].length || e.deps.some((d, k) => d !== prevDeps[e.idx][k]);
        if (changed) {
          if (cleanups[e.idx]) cleanups[e.idx]();
          prevDeps[e.idx] = e.deps;
          cleanups[e.idx] = e.fn();
        }
      }
      return {vnode, layerCount: layerNodes.length, cls: vnode.props.class};
    };
    return {render, unmount: () => cleanups.forEach((c) => c && c())};
  }

  // Bare/gradient mode renders 0 .wallpaper__layer divs, keeps wallpaper--fit accurate
  resetTimers(); revoked.length = 0;
  const h1 = makeHost();
  const r1 = h1.render({config: {mode: 'gradient', path: '', recursive: false, intervalSec: 30, shuffle: false, fit: 'fit'}, opacity: 100, onProblem: () => {}});
  eq(r1.layerCount, 0, 'Wallpaper: renders 0 .wallpaper__layer divs in bare/gradient mode');
  eq(r1.cls.indexOf('wallpaper--fit') >= 0 && r1.cls.indexOf('wallpaper--bare') >= 0, true, 'Wallpaper: bare + fit classes set accurately');
  h1.unmount();

  // Image mode: fade-timer race cannot revoke active blob URL
  resetTimers(); revoked.length = 0;
  const h2 = makeHost();
  globalThis.__wpLoad = () => Promise.resolve({url: 'blob:active-A', snapshot: null});
  h2.render({config: {mode: 'image', path: '/a.jpg', recursive: false, intervalSec: 0, shuffle: false, fit: 'cover'}, opacity: 100, onProblem: () => {}});
  await new Promise((r) => setImmediate(r));
  advance(30); // active-A is on layer 0
  // Switch to gradient -> starts hide(0) timer (fadeMs + 250 = 1650 ms)
  h2.render({config: {mode: 'gradient', path: '', recursive: false, intervalSec: 0, shuffle: false, fit: 'cover'}, opacity: 100, onProblem: () => {}});
  // Before 1650 ms expires, switch to image B -> reuses layer 0 or 1; let's force active-B onto layer 0 by switching to B then verifying stale timer does not revoke active-B
  globalThis.__wpLoad = () => Promise.resolve({url: 'blob:active-B', snapshot: null});
  h2.render({config: {mode: 'image', path: '/b.jpg', recursive: false, intervalSec: 0, shuffle: false, fit: 'fit'}, opacity: 100, onProblem: () => {}});
  await new Promise((r) => setImmediate(r));
  globalThis.__wpLoad = () => Promise.resolve({url: 'blob:active-C', snapshot: null});
  h2.render({config: {mode: 'image', path: '/c.jpg', recursive: false, intervalSec: 0, shuffle: false, fit: 'fit'}, opacity: 100, onProblem: () => {}});
  await new Promise((r) => setImmediate(r));
  const rAfter = h2.render({config: {mode: 'image', path: '/c.jpg', recursive: false, intervalSec: 0, shuffle: false, fit: 'fit'}, opacity: 100, onProblem: () => {}});
  eq(rAfter.cls.indexOf('wallpaper--bare') === -1 && rAfter.cls.indexOf('wallpaper--fit') >= 0, true, 'Wallpaper: re-render with active photo does NOT re-add wallpaper--bare and keeps wallpaper--fit');
  advance(3000); // all fade timers expire
  eq(revoked.indexOf('blob:active-C'), -1, 'Wallpaper: stale fade timer never revokes active blob: URL');
  h2.unmount();
}

// 7. ExtraKeys.tsx: unmount calls endListening() and beginListening(forget) handles rejection
{
  const src = readFileSync(`${srcDir}/screens/ExtraKeys.tsx`, 'utf8');
  eq(/return\s*\(\)\s*=>\s*\{[^}]*alive\.current\s*=\s*false;[^}]*endListening\(\)/.test(src), true, 'ExtraKeys: unmount cleanup calls endListening()');
  eq(/beginListening\(forget\)\.then\([^)]*=>[^)]*\)\s*\.catch\(/.test(src) || /beginListening\(forget\)[\s\S]{0,120}\.catch\(/.test(src), true, 'ExtraKeys: beginListening(forget) has .catch handler');
}

URL.createObjectURL = origCreate;
URL.revokeObjectURL = origRevoke;
console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
