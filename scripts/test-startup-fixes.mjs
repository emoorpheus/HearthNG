// Tests for Wave 1B startup, timer, caching, and render fixes.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

let fail = 0;
const eq = (a, b, m) => {
	const ok = JSON.stringify(a) === JSON.stringify(b);
	if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};

const bundle = async (entry, name, plugins = [], extra = {}) => {
	const out = new URL(`../node_modules/.cache-${name}-test.mjs`, import.meta.url).pathname;
	await build({
		entryPoints: [new URL(entry, import.meta.url).pathname],
		bundle: true,
		format: 'esm',
		outfile: out,
		platform: 'node',
		logLevel: 'error',
		plugins,
		...extra
	});
	return out;
};

// 1. src/i18n/pack.ts: readBundled() caches parsed JSON and invalidates on write/change.
{
	const store = {};
	globalThis.localStorage = {
		getItem: (k) => (k in store ? store[k] : null),
		setItem: (k, v) => { store[k] = String(v); },
		removeItem: (k) => { delete store[k]; }
	};
	const scripts = [];
	const origDoc = globalThis.document;
	const origWin = globalThis.window;
	globalThis.window = {};
	globalThis.document = {
		createElement: () => ({parentNode: null, src: '', onload: null, onerror: null}),
		head: {
			appendChild: (el) => {
				scripts.push(el);
				el.parentNode = globalThis.document.head;
				if (globalThis.window.__hearthLang) globalThis.window.__hearthLang('ru', {'pref.theme.label': 'Tema 2'});
				if (el.onload) el.onload();
			},
			removeChild: (el) => { el.parentNode = null; }
		}
	};
	const packOut = await bundle('../src/i18n/pack.ts', 'startup-pack');
	const pack = await import(pathToFileURL(packOut).href + '?v=1');
	const bigStrings = {'pref.theme.label': 'Tema 1', pad: 'x'.repeat(2000)};
	const bigJson = JSON.stringify({code: 'ru', v: pack.bundledVersion('ru'), strings: bigStrings});
	store[pack.BUNDLED_KEY] = bigJson;
	store[pack.ACTIVE_KEY] = 'ru';

	let parseCount = 0;
	const origParse = JSON.parse;
	JSON.parse = (text, reviver) => {
		if (typeof text === 'string' && text.indexOf('Tema 1') >= 0) parseCount++;
		return origParse(text, reviver);
	};
	try {
		pack.applyKeptAtStart();
		const ready1 = pack.bundledReady('ru');
		const ready2 = pack.bundledReady('ru');
		eq([ready1, ready2, parseCount], [true, true, 1], 'pack.readBundled parses hearth-langbundled-v1 only once across applyKeptAtStart + bundledReady');
		const loaded = await pack.loadBundled('ru');
		eq([loaded, pack.bundledReady('ru')], [true, true], 'pack.loadBundled updates cache and bundledReady reflects new entry');
		store[pack.BUNDLED_KEY] = JSON.stringify({code: 'ru', v: 'stale', strings: {}});
		eq(pack.bundledReady('ru'), false, 'pack.readBundled sees external storage change (stale version)');
	} finally {
		JSON.parse = origParse;
		globalThis.document = origDoc;
		globalThis.window = origWin;
	}
}

// 2. src/hooks/useKeys.ts: stable keydown listener across handler identity changes.
{
	const origWin = globalThis.window;
	const listeners = [];
	let adds = 0;
	let removes = 0;
	globalThis.window = {
		addEventListener: (type, fn) => { if (type === 'keydown') { adds++; listeners.push(fn); } },
		removeEventListener: (type, fn) => {
			if (type === 'keydown') {
				removes++;
				const i = listeners.indexOf(fn);
				if (i >= 0) listeners.splice(i, 1);
			}
		}
	};
	let refs = [];
	let refIdx = 0;
	let effects = [];
	let effIdx = 0;
	const preactHooksStub = {
		name: 'stub-preact-hooks',
		setup (b) {
			b.onResolve({filter: /^preact\/hooks$/}, () => ({path: 'preact-hooks', namespace: 'stub'}));
			b.onLoad({filter: /^preact-hooks$/, namespace: 'stub'}, () => ({
				loader: 'js',
				contents: `
					export const useRef = (v) => globalThis.__hk.useRef(v);
					export const useEffect = (fn, deps) => globalThis.__hk.useEffect(fn, deps);
				`
			}));
		}
	};
	globalThis.__hk = {
		useRef: (init) => {
			const i = refIdx++;
			if (!(i in refs)) refs[i] = {current: init};
			return refs[i];
		},
		useEffect: (fn, deps) => {
			const i = effIdx++;
			const prev = effects[i];
			const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((d, k) => d === prev.deps[k]);
			if (!same) {
				if (prev && typeof prev.cleanup === 'function') prev.cleanup();
				effects[i] = {deps, cleanup: fn()};
			}
		}
	};
	const useKeysOut = await bundle('../src/hooks/useKeys.ts', 'startup-usekeys', [preactHooksStub]);
	const {useKeys} = await import(pathToFileURL(useKeysOut).href + '?v=1');
	const calls = [];
	const h1 = (k) => { calls.push('h1:' + k); return true; };
	const h2 = (k) => { calls.push('h2:' + k); return true; };
	const renderKeys = (fn, active) => { refIdx = 0; effIdx = 0; useKeys(fn, active); };
	try {
		renderKeys(h1, true);
		renderKeys(h2, true);
		eq([adds, removes, listeners.length], [1, 0, 1], 'useKeys keeps single keydown listener when handler reference changes');
		let prevented = false;
		listeners[0]({keyCode: 37, preventDefault: () => { prevented = true; }});
		eq([calls, prevented], [['h2:left'], true], 'useKeys invokes latest handler via ref');
		renderKeys(h2, false);
		eq([adds, removes, listeners.length], [1, 1, 0], 'useKeys removes keydown listener when active becomes false');
	} finally {
		delete globalThis.__hk;
		globalThis.window = origWin;
	}
}

// 3. src/lib/keepalive.ts: skips relaunch when launchParams has keepAlive or after surviving hide/show.
{
	const store = {};
	globalThis.localStorage = {
		getItem: (k) => (k in store ? store[k] : null),
		setItem: (k, v) => { store[k] = String(v); },
		removeItem: (k) => { delete store[k]; }
	};
	const counts = {luna: 0, exec: 0};
	const kaStubs = {
		name: 'stub-keepalive-deps',
		setup (b) {
			b.onResolve({filter: /\.\/luna$/}, () => ({path: 'luna', namespace: 'stub'}));
			b.onResolve({filter: /\.\/apps$/}, () => ({path: 'apps', namespace: 'stub'}));
			b.onResolve({filter: /\.\/log$/}, () => ({path: 'log', namespace: 'stub'}));
			b.onLoad({filter: /^luna$/, namespace: 'stub'}, () => ({
				loader: 'js',
				contents: 'export const isWebOS = () => true; export const lunaCall = () => { globalThis.__ka.luna++; return Promise.resolve(); };'
			}));
			b.onLoad({filter: /^apps$/, namespace: 'stub'}, () => ({
				loader: 'js',
				contents: 'export const exec = () => { globalThis.__ka.exec++; return Promise.resolve(""); };'
			}));
			b.onLoad({filter: /^log$/, namespace: 'stub'}, () => ({
				loader: 'js',
				contents: 'export const log = () => {};'
			}));
		}
	};
	globalThis.__ka = counts;
	const origDoc = globalThis.document;
	const origWin = globalThis.window;
	const kaOut = await bundle('../src/lib/keepalive.ts', 'startup-keepalive', [kaStubs]);
	try {
		globalThis.document = {hidden: false};
		// Case A: launchParams has keepAlive: true
		globalThis.window = {PalmSystem: {launchParams: '{"keepAlive":true}'}};
		delete store['hearth-keepask-v1'];
		counts.luna = 0; counts.exec = 0;
		const ka1 = await import(pathToFileURL(kaOut).href + '?case=a');
		await ka1.askKeepAlive();
		eq([counts.luna, counts.exec], [0, 0], 'askKeepAlive skips relaunch when launchParams has keepAlive:true');

		// Case B: launchParams has keepAlive: false -> asks normally
		globalThis.window = {PalmSystem: {launchParams: '{"keepAlive":false}'}};
		delete store['hearth-keepask-v1'];
		counts.luna = 0; counts.exec = 0;
		const ka2 = await import(pathToFileURL(kaOut).href + '?case=b');
		await ka2.askKeepAlive();
		eq([counts.luna, counts.exec], [1, 1], 'askKeepAlive requests keepAlive when launchParams has keepAlive:false');

		// Case C: page already survived hide->show cycle
		globalThis.window = {PalmSystem: {launchParams: '{}'}};
		delete store['hearth-keepask-v1'];
		counts.luna = 0; counts.exec = 0;
		const ka3 = await import(pathToFileURL(kaOut).href + '?case=c');
		eq(typeof ka3.markKeepAliveSurvived, 'function', 'keepalive exports markKeepAliveSurvived');
		if (typeof ka3.markKeepAliveSurvived === 'function') ka3.markKeepAliveSurvived();
		await ka3.askKeepAlive();
		eq([counts.luna, counts.exec], [0, 0], 'askKeepAlive skips relaunch after surviving hide->show cycle');
	} finally {
		delete globalThis.__ka;
		globalThis.document = origDoc;
		globalThis.window = origWin;
	}
}

// 4. src/lib/lifemark.ts: defers initial noteLife() write until after first paint.
{
	await new Promise((r) => setTimeout(r, 10));
	const lifeOut = await bundle('../src/lib/lifemark.ts', 'startup-lifemark');
	const store = {};
	const tPrev = Date.now() - 10000;
	const prevRaw = JSON.stringify({t: tPrev, h: true});
	store['hearth-life-v1'] = prevRaw;
	globalThis.localStorage = {
		getItem: (k) => (k in store ? store[k] : null),
		setItem: (k, v) => { store[k] = String(v); }
	};
	const rafs = [];
	const timers = [];
	const origDoc = globalThis.document;
	const origWin = globalThis.window;
	globalThis.document = {hidden: false};
	globalThis.window = {
		requestAnimationFrame: (cb) => { rafs.push(cb); return rafs.length; },
		setTimeout: (cb) => { timers.push(cb); return timers.length; }
	};
	try {
		const life = await import(pathToFileURL(lifeOut).href + '?v=1');
		eq(store['hearth-life-v1'], prevRaw, 'lifemark does not overwrite localStorage synchronously on import');
		eq(life.previousLife(tPrev + 10000), 'previous page: last hidden 10s ago', 'lifemark.previousLife still reads prior life immediately');
		while (rafs.length) rafs.shift()();
		eq(store['hearth-life-v1'], prevRaw, 'lifemark waits for setTimeout after double rAF before writing');
		while (timers.length) timers.shift()();
		const after = JSON.parse(store['hearth-life-v1']);
		eq(after.h, false, 'lifemark writes current visibility after first paint');
		eq(life.previousLife(tPrev + 10000), 'previous page: last hidden 10s ago', 'lifemark.previousLife still reflects prior life after deferred write');
	} finally {
		globalThis.document = origDoc;
		globalThis.window = origWin;
	}
}

// 5. src/lib/cssvars.ts: startLegacyVars() disables and removes stray stylesheet <link>.
{
	const removed = [];
	const fakeLink = {
		disabled: false,
		parentNode: {removeChild: (el) => removed.push(el)}
	};
	const origDoc = globalThis.document;
	globalThis.document = {
		head: {appendChild: () => {}},
		createElement: () => ({id: '', textContent: ''}),
		querySelectorAll: (sel) => (sel === 'link[rel="stylesheet"]' ? [fakeLink] : [])
	};
	const legacyStub = {
		name: 'stub-legacy-feature',
		setup (b) {
			b.onResolve({filter: /\.\.\/config\/features$/}, () => ({path: 'features', namespace: 'stub'}));
			b.onLoad({filter: /^features$/, namespace: 'stub'}, () => ({loader: 'js', contents: 'export const LEGACY = true;'}));
		}
	};
	const cssOut = await bundle('../src/lib/cssvars.ts', 'startup-cssvars', [legacyStub]);
	try {
		const cv = await import(pathToFileURL(cssOut).href + '?v=1');
		cv.startLegacyVars('body { color: #fff; }');
		eq([fakeLink.disabled, removed.length], [true, 1], 'startLegacyVars disables and removes stray <link rel="stylesheet">');
	} finally {
		globalThis.document = origDoc;
	}
}

// 6. Contract checks for app.tsx, main.tsx, Clock.tsx, Row.tsx, HomePreview.tsx
{
	const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
	const mainSrc = read('../src/main.tsx');
	const appSrc = read('../src/app.tsx');
	const clockSrc = read('../src/components/Clock.tsx');
	const rowSrc = read('../src/components/Row.tsx');
	const previewSrc = read('../src/components/HomePreview.tsx');

	eq(mainSrc.includes('initialConfig={startConfig}'), true, 'main.tsx passes initialConfig={startConfig} to <App />');
	eq(appSrc.includes('useState<UserConfig>(() => initialConfig || loadConfig())'), true, 'app.tsx reuses initialConfig instead of calling loadConfig() twice');
	eq(appSrc.includes('didInitLook'), true, 'app.tsx tracks didInitLook to skip duplicate initial applyTheme/applyBackground');
	eq(appSrc.includes('everVisible = useRef(!document.hidden)'), true, 'app.tsx tracks everVisible to ignore initial hidden->visible display');
	eq(appSrc.includes('if (!keyedSinceStart.current) setHomeResets((n) => n + 1)'), true, 'checkColdBoot calls setHomeResets instead of setWakes');
	eq(appSrc.includes('woke ? TIMING.backgroundWorkMs : startDelay'), false, 'app list effect always uses startDelay(TIER2_MS, TIMING.backgroundWorkMs)');
	eq(appSrc.includes('hookRetryTimer') && appSrc.includes('samRetryTimer'), true, 'app.tsx separates hookRetryTimer and samRetryTimer');
	eq(appSrc.includes('!config.samHome) closeLgHome()'), true, 'closeLgHome guarded with !config.samHome');
	eq(appSrc.includes('config.closeHome && !config.replaceHome && !config.samHome && document.hidden'), true, 'closeHome visibility check guarded with !config.samHome');
	eq(appSrc.includes('if (!settingsOpen) return [];'), true, 'app.tsx lazily skips Settings-only structures when settingsOpen is false');
	eq(/const removeApp = useCallback\((?:(?!\}, \[)[\s\S])*?setConfig\(\(c\) =>/.test(appSrc), true, 'removeApp uses functional setConfig');
	eq(/const clockFit =|useLayoutEffect\(\(\) => \{[\s\S]*?el\.style\.marginLeft[\s\S]*?\}, \[/.test(clockSrc), true, 'Clock.tsx useLayoutEffect has explicit dependency array');
	eq(rowSrc.includes('useState(viewportWidth)'), true, 'Row.tsx initializes measured width from viewportWidth');
	eq(/useLayoutEffect\(\(\) => \{[\s\S]*?slots\.current = now;[\s\S]*?\}, \[/.test(rowSrc), true, 'Row.tsx move-mode useLayoutEffect has explicit dependency array');
	eq(/useLayoutEffect\(\(\) => \{[\s\S]*?cloneNode\(true\)[\s\S]*?\}, \[wallpaperRev, scale > 0\]\)/.test(previewSrc), true, 'HomePreview.tsx wallpaper clone effect depends only on wallpaperRev and scale > 0');
	eq(appSrc.includes('${config.fadeHeight}|${config.theme}'), true, 'app.tsx passes config.theme inside wallpaperRev for HomePreview');
}

process.exit(fail ? 1 : 0);
