// Tests for the dark mono icon conversion (src/lib/monoicon.ts).   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-monoicon-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/monoicon.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const {monoPixels, smoothAlpha, monoFor, unsubMono, clearMonoCache, cacheKeyOf, monoCacheSize} = await import(out + '?' + Date.now());
let bad = 0;
const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) bad++; };
const W = 32;
const make = (fn) => { const d = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) d.set(fn(x, y), (y * W + x) * 4); return d; };
const at = (d, x, y) => d[(y * W + x) * 4 + 3];
const red = [220, 20, 20, 255], white = [255, 255, 255, 255], blue = [0, 80, 255, 255], clear = [0, 0, 0, 0];
const inLogo = (x, y) => x > 10 && x < 22 && y > 10 && y < 22;

let d = make((x, y) => (inLogo(x, y) ? red : white));          // coloured logo on a white tile
monoPixels(d, W, W);
check('logo on a white tile becomes solid', at(d, 16, 16) === 255);
check('white background becomes empty', at(d, 2, 2) === 0);
check('the shape is white', d[(16 * W + 16) * 4] > 230 && d[(16 * W + 16) * 4 + 2] > 230);

d = make((x, y) => (inLogo(x, y) ? white : blue));             // white logo on a coloured tile
monoPixels(d, W, W);
check('white logo on a blue tile stays a solid shape', at(d, 16, 16) === 255 && at(d, 2, 2) === 0);

d = make((x, y) => (inLogo(x, y) ? red : clear));              // transparent icon: its own outline
monoPixels(d, W, W);
check('transparent icon keeps its outline', at(d, 16, 16) === 255 && at(d, 2, 2) === 0);

d = make((x, y) => ((x < 2 && y < 2) || (x > W - 3 && y < 2) ? clear : inLogo(x, y) ? white : blue));   // rounded corners
monoPixels(d, W, W);
check('transparent corners of a filled icon stay empty', at(d, 0, 0) === 0 && at(d, 16, 16) === 255);

d = make(() => white);                                          // a plain icon has no shape
monoPixels(d, W, W);
check('a plain icon becomes empty', at(d, 16, 16) === 0);
// P47: inner detail that differs from the logo's body brightness is cut out so the tile shows through.
const mark = (x, y) => x >= 15 && x <= 17 && y >= 15 && y <= 17;
d = make((x, y) => (mark(x, y) ? [90, 20, 20, 255] : inLogo(x, y) ? [250, 250, 250, 255] : blue));   // white logo, dark red mark, blue tile
monoPixels(d, W, W);
check('inner dark detail is cut out (P47)', at(d, 16, 16) < 20);
check('the logo body stays solid', at(d, 12, 12) >= 250);
d = make((x, y) => (inLogo(x, y) ? [20, 20, 20, 255] : clear));   // a dark logo on transparency still shows fully
monoPixels(d, W, W);
check('a dark single-colour logo stays solid', at(d, 16, 16) === 255);
// Z3: smoothing softens a hard edge, keeps solid and empty areas
d = make((x, y) => (x < 16 ? [255, 255, 255, 255] : [255, 255, 255, 0]));
smoothAlpha(d, W, W);
check('smoothing keeps the inside solid and the outside empty', at(d, 4, 16) === 255 && at(d, 28, 16) === 0);
check('smoothing gives the edge a middle value', at(d, 15, 16) > 128 && at(d, 15, 16) < 255 && at(d, 16, 16) > 0 && at(d, 16, 16) < 128);

// Wave 1 P0: hash keys, bounded cache, unsub/dedup, load timeout, canvas zeroing
let now = 0; let timers = []; let nextId = 1;
const createdCanvases = [];
const createdImages = [];
const storeMem = {};
globalThis.window = {
  setTimeout: (fn, ms) => { const id = nextId++; timers.push({id, at: now + ms, fn}); return id; },
  clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
  localStorage: {
    getItem: (k) => (k in storeMem ? storeMem[k] : null),
    setItem: (k, v) => { storeMem[k] = String(v); },
    removeItem: (k) => { delete storeMem[k]; }
  }
};
globalThis.Image = class FakeImage {
  constructor () { this.naturalWidth = 32; this.naturalHeight = 32; this.onload = null; this.onerror = null; this._src = ''; createdImages.push(this); }
  get src () { return this._src; }
  set src (v) { this._src = v; }
};
globalThis.document = {
  createElement: (tag) => {
    if (tag !== 'canvas') return {};
    const c = {
      width: 0, height: 0,
      getContext: () => ({
        imageSmoothingEnabled: false,
        drawImage: () => {},
        getImageData: () => ({data: new Uint8ClampedArray(32 * 32 * 4)}),
        putImageData: () => {}
      }),
      toDataURL: () => 'data:image/png;base64,OK'
    };
    createdCanvases.push(c);
    return c;
  }
};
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

check('cacheKeyOf returns compact deterministic hash without raw data:', (() => {
  if (typeof cacheKeyOf !== 'function') return false;
  const big = 'data:image/png;base64,' + 'A'.repeat(500);
  const k1 = cacheKeyOf(big);
  const k2 = cacheKeyOf(big);
  const k3 = cacheKeyOf('data:image/png;base64,' + 'B'.repeat(500));
  return k1 === k2 && k1 !== k3 && k1.length < 40 && k1.indexOf('data:') === -1;
})());

// Dedup + unsubMono
if (typeof unsubMono === 'function' && typeof clearMonoCache === 'function') {
  clearMonoCache();
  let callsA = 0, callsB = 0;
  const cbA = () => { callsA++; };
  const cbB = () => { callsB++; };
  const u = 'data:image/png;base64,DEDUP';
  monoFor(u, cbA);
  monoFor(u, cbA); // duplicate
  monoFor(u, cbB);
  unsubMono(u, cbB); // unsubscribed before load finishes
  advance(25000);
  createdImages[createdImages.length - 1].onload();
  advance(10);
  check('dedup invokes callback once and unsubMono skips unsubscribed callback', callsA === 1 && callsB === 0);
  const lastCanvas = createdCanvases[createdCanvases.length - 1];
  check('canvas dimensions are zeroed after encoding', lastCanvas && lastCanvas.width === 0 && lastCanvas.height === 0);

  // Load timeout (8000 ms) prevents queue stall
  clearMonoCache();
  const imgBefore = createdImages.length;
  let calls2 = 0;
  monoFor('data:image/png;base64,HANG', () => {});
  monoFor('data:image/png;base64,NEXT', () => { calls2++; });
  advance(25000); // start delay runs first job (HANG)
  check('timeout test started first image', createdImages.length === imgBefore + 1);
  advance(8000); // HANG times out at 8000 ms, NEXT runs
  advance(10);
  check('timed-out image clears src and advances queue to next image', createdImages[imgBefore].src === '' && createdImages.length === imgBefore + 2);
  createdImages[imgBefore + 1].onload();
  advance(10);
  check('next image after timeout completes and notifies subscriber', calls2 === 1);

  // Bounded in-memory cache (max 64 entries)
  clearMonoCache();
  for (let k in storeMem) delete storeMem[k];
  for (let i = 0; i < 66; i++) {
    const iconUrl = 'data:image/png;base64,ICON_' + i;
    monoFor(iconUrl, () => {});
    advance(25000);
    const img = createdImages[createdImages.length - 1];
    img.onload();
    advance(10);
  }
  check('in-memory cache bounds to 64 entries', monoCacheSize() === 64);
  clearMonoCache();
  for (let k in storeMem) delete storeMem[k];
  const beforeClearCheck = createdImages.length;
  check('clearMonoCache clears in-memory cache so icon re-queues', monoCacheSize() === 0 && monoFor('data:image/png;base64,ICON_65', () => {}) === null && (advance(25000), createdImages.length > beforeClearCheck));
} else {
  check('unsubMono and clearMonoCache are exported', false);
}

console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
