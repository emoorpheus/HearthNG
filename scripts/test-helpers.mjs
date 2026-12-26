// Tests for generated helper files (scripts/gen-helpers.mjs), on-demand helper loading (src/lib/helpertext.ts),
// helper stamps (src/config/helperstamps.ts), and PROBE_ENABLED gating (src/config/features.ts).   Run: npm test
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const srcRoot = join(root, 'src');
const helpersDir = join(root, 'public/helpers');
const genHelpersPath = join(root, 'scripts/gen-helpers.mjs');

const EXPECTED_HELPERS = [
	['src/homehook/apply.sh', 'homehook/apply.sh'],
	['src/homehook/diagnose.sh', 'homehook/diagnose.sh'],
	['src/homehook/guard.sh', 'homehook/guard.sh'],
	['src/homehook/homehook.sh', 'homehook/homehook.sh'],
	['src/homehook/stock.sh', 'homehook/stock.sh'],
	['src/homehook/stop.sh', 'homehook/stop.sh'],
	['src/homehook/watch.sh', 'homehook/watch.sh'],
	['src/takeover/shim.html', 'takeover/shim.html'],
	['src/takeover/takeover.sh', 'takeover/takeover.sh'],
	['src/homeapp/guard.sh', 'homeapp/guard.sh'],
	['docs/theme/theme-guide.md', 'theme/theme-guide.md'],
	['src/bootguard/guard.sh', 'bootguard/guard.sh'],
	['src/keepready/keepready.sh', 'keepready/keepready.sh'],
	['src/screensaver/screensaver.sh', 'screensaver/screensaver.sh'],
	['src/screensaver/main.qml', 'screensaver/main.qml'],
	['src/poweron/guard.sh', 'poweron/guard.sh'],
	['src/preload/preload.sh', 'preload/preload.sh'],
	['src/remap/keyfilter.js', 'remap/keyfilter.js'],
	['src/remap/apply.sh', 'remap/apply.sh']
];

const lf = (text) => text.replace(/\r\n?/g, '\n');

function scriptStamp (text) {
	let h = 5381;
	for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
	return `${text.length}-${h.toString(16)}`;
}

function walkTs (dir, out = []) {
	for (const name of readdirSync(dir)) {
		const full = join(dir, name);
		if (statSync(full).isDirectory()) walkTs(full, out);
		else if (/\.tsx?$/.test(name)) out.push(full);
	}
	return out;
}

function stripCommentsAndStrings (code) {
	return code
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/(^|[^:\\])\/\/.*$/gm, '$1')
		.replace(/'(?:\\.|[^'\\])*'/g, "''")
		.replace(/"(?:\\.|[^"\\])*"/g, '""')
		.replace(/`(?:\\.|[^`\\])*`/g, '``');
}

let fail = 0;
const eq = (a, b, m) => {
	const ok = JSON.stringify(a) === JSON.stringify(b);
	if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};

// 1. Zero ?raw imports remain in src/ except global.css?raw in src/main.tsx.
const rawHits = [];
for (const file of walkTs(srcRoot)) {
	const rel = relative(root, file).replace(/\\/g, '/');
	const lines = readFileSync(file, 'utf8').split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		if (/\?raw/.test(lines[i])) {
			const okCss = rel === 'src/main.tsx' && /global\.css\?raw/.test(lines[i]);
			if (!okCss) rawHits.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
		}
	}
}
eq(rawHits, [], 'no ?raw imports remain in src/ except global.css?raw in src/main.tsx');

// 2. Generate public/helpers/ and verify every loadHelper(...) / loadHelpers({...}) path in src/ matches its source (LF-normalized).
execFileSync(process.execPath, [genHelpersPath], {stdio: 'pipe'});
const srcByDst = new Map(EXPECTED_HELPERS.map(([src, dst]) => [dst, src]));
const referenced = new Set();
for (const file of walkTs(srcRoot)) {
	const text = readFileSync(file, 'utf8');
	for (const m of text.matchAll(/\bloadHelper\(\s*'([^']+)'\s*\)/g)) referenced.add(m[1]);
	for (const m of text.matchAll(/\bloadHelpers\(\s*\{([\s\S]*?)\}\s*\)/g)) {
		for (const p of m[1].matchAll(/:\s*'([^']+)'/g)) referenced.add(p[1]);
	}
}
eq(referenced.size, EXPECTED_HELPERS.length, `all ${EXPECTED_HELPERS.length} helper paths are referenced via loadHelper/loadHelpers`);
const missingOrMismatched = [];
for (const relPath of Array.from(referenced).sort()) {
	const dst = join(helpersDir, relPath);
	const srcRel = srcByDst.get(relPath);
	if (!existsSync(dst)) { missingOrMismatched.push(`missing output: ${relPath}`); continue; }
	if (!srcRel) { missingOrMismatched.push(`unknown canonical source: ${relPath}`); continue; }
	const got = readFileSync(dst, 'utf8');
	const want = lf(readFileSync(join(root, srcRel), 'utf8'));
	if (got !== want) missingOrMismatched.push(`content mismatch: ${relPath}`);
}
eq(missingOrMismatched, [], 'every referenced helper exists in public/helpers/ and matches its LF-normalized source');

// 3. Stale files inside public/helpers/ are removed when scripts/gen-helpers.mjs runs.
if (existsSync(helpersDir) && existsSync(join(root, 'scripts/gen-helpers.mjs'))) {
	const stale = join(helpersDir, '__stale_helper_check__.tmp');
	writeFileSync(stale, 'stale');
	execFileSync(process.execPath, [genHelpersPath], {stdio: 'pipe'});
	eq(existsSync(stale), false, 'gen-helpers.mjs removes stale files from public/helpers/');
} else {
	fail++;
	console.log('FAIL gen-helpers.mjs and public/helpers/ must exist');
}

// 4. ENGINE_SCRIPT_STAMP matches scriptStamp(lf(src/homehook/homehook.sh)).
const stampsFile = join(srcRoot, 'config/helperstamps.ts');
if (existsSync(stampsFile)) {
	const stampsText = readFileSync(stampsFile, 'utf8');
	const m = /ENGINE_SCRIPT_STAMP\s*=\s*'([^']+)'|ENGINE_SCRIPT_STAMP\s*=\s*"([^"]+)"/.exec(stampsText);
	const wantStamp = scriptStamp(lf(readFileSync(join(root, 'src/homehook/homehook.sh'), 'utf8')));
	eq(m ? (m[1] || m[2]) : null, wantStamp, 'ENGINE_SCRIPT_STAMP matches scriptStamp(lf(src/homehook/homehook.sh))');
} else {
	fail++;
	console.log('FAIL src/config/helperstamps.ts missing');
}

// 5. Chrome 53 syntax check on all new/modified .ts files.
const compatFiles = [
	'src/lib/helpertext.ts',
	'src/config/helperstamps.ts',
	'src/config/features.ts',
	'src/lib/homehook.ts',
	'src/lib/samhome.ts',
	'src/lib/homeapp.ts',
	'src/lib/bootguard.ts',
	'src/lib/keepready.ts',
	'src/lib/homeengine.ts',
	'src/lib/screensaver.ts',
	'src/lib/poweron.ts',
	'src/lib/preload.ts',
	'src/lib/remap.ts',
	'src/lib/themeexport.ts'
];
const banned = [
	['optional chaining (?.)', /\?\.(?![\s\d])/],
	['nullish coalescing (??)', /\?\?/],
	['Object.values(', /Object\.values\s*\(/],
	['Object.entries(', /Object\.entries\s*\(/],
	['Object.fromEntries(', /Object\.fromEntries\s*\(/],
	['Promise.allSettled(', /Promise\.allSettled\s*\(/],
	['Promise.any(', /Promise\.any\s*\(/],
	['.replaceAll(', /\.replaceAll\s*\(/]
];
const compatHits = [];
for (const rel of compatFiles) {
	const full = join(root, rel);
	if (!existsSync(full)) { compatHits.push(`${rel}: missing`); continue; }
	const stripped = stripCommentsAndStrings(readFileSync(full, 'utf8'));
	for (const [label, re] of banned) {
		if (re.test(stripped)) compatHits.push(`${rel}: contains ${label}`);
	}
}
eq(compatHits, [], 'all new/modified .ts files stay Chrome 53 compatible');

// 6. Runtime behavior of src/lib/helpertext.ts.
const helperOut = join(root, 'node_modules/.cache-helpertext-test.mjs');
if (existsSync(join(srcRoot, 'lib/helpertext.ts'))) {
	await build({
		entryPoints: [join(srcRoot, 'lib/helpertext.ts')],
		bundle: true,
		format: 'esm',
		outfile: helperOut,
		platform: 'node',
		logLevel: 'error',
		plugins: [{
			name: 'stub-helper-deps',
			setup (b) {
				b.onResolve({filter: /^\.\/apps$/}, () => ({path: 'apps-stub', namespace: 'stub'}));
				b.onLoad({filter: /^apps-stub$/, namespace: 'stub'}, () => ({
					loader: 'js',
					contents: `
						export const exec = (cmd, timeoutMs) => globalThis.__helperExec(cmd, timeoutMs);
						export const shellQuote = (v) => "'" + String(v).replace(/'/g, "'\\\\''") + "'";
					`
				}));
			}
		}]
	});
	const ht = await import(helperOut);
	const origXhr = globalThis.XMLHttpRequest;
	let xhrCalls = [];
	let execCalls = [];
	let xhrBehavior = () => ({status: 200, responseText: 'ok'});
	let execBehavior = () => Promise.resolve('from-exec');

	globalThis.__helperExec = (cmd, timeoutMs) => {
		execCalls.push({cmd, timeoutMs});
		return execBehavior(cmd, timeoutMs);
	};
	globalThis.XMLHttpRequest = class {
		open (method, url) { this._method = method; this._url = url; }
		send () {
			xhrCalls.push({method: this._method, url: this._url, timeout: this.timeout});
			const res = xhrBehavior(this._url);
			if (res.mode === 'error') { if (this.onerror) this.onerror(); return; }
			if (res.mode === 'timeout') { if (this.ontimeout) this.ontimeout(); return; }
			if (res.mode === 'throw') { throw new Error('sync xhr failure'); }
			this.status = res.status;
			this.responseText = res.responseText;
			if (this.onload) this.onload();
		}
	};

	try {
		// Unsafe path rejection
		const badPaths = ['../etc/passwd', '../passwd', 'a/..', './a', 'a;b', 'a/b;id', 'a/b c', '/etc/passwd', 'single', 'a/b/c', ''];
		let rejected = 0;
		for (const p of badPaths) {
			try { await ht.loadHelper(p); }
			catch { rejected++; }
		}
		eq([rejected, xhrCalls.length, execCalls.length], [badPaths.length, 0, 0], 'loadHelper rejects unsafe paths before calling XHR or exec');

		// XHR status 200 + LF normalization
		xhrBehavior = () => ({status: 200, responseText: 'line1\r\nline2\rline3'});
		const text200 = await ht.loadHelper('homehook/apply.sh');
		eq(text200, 'line1\nline2\nline3', 'loadHelper loads via XHR status 200 and normalizes line endings');
		eq(xhrCalls[0], {method: 'GET', url: './helpers/homehook/apply.sh', timeout: 8000}, 'loadHelper requests ./helpers/<relPath> with GET and timeout');

		// XHR status 0 with non-empty body (file:// on webOS)
		xhrBehavior = () => ({status: 0, responseText: 'file-ok\r\n'});
		eq(await ht.loadHelper('homehook/stock.sh'), 'file-ok\n', 'loadHelper accepts XHR status 0 with non-empty body');

		// No permanent caching in memory
		xhrBehavior = () => ({status: 200, responseText: 'first'});
		const c1 = await ht.loadHelper('homehook/stop.sh');
		xhrBehavior = () => ({status: 200, responseText: 'second'});
		const c2 = await ht.loadHelper('homehook/stop.sh');
		eq([c1, c2], ['first', 'second'], 'loadHelper does not permanently cache helper text in memory');

		// Fallback to exec on XHR error, timeout, bad status, empty body, and sync throw
		for (const [label, beh] of [
			['error', () => ({mode: 'error'})],
			['timeout', () => ({mode: 'timeout'})],
			['404', () => ({status: 404, responseText: 'nope'})],
			['empty', () => ({status: 0, responseText: ''})],
			['throw', () => ({mode: 'throw'})]
		]) {
			execCalls = [];
			xhrBehavior = beh;
			execBehavior = () => Promise.resolve('exec-body\r\n');
			const got = await ht.loadHelper('bootguard/guard.sh');
			eq(got, 'exec-body\n', `loadHelper falls back to exec on XHR ${label}`);
			eq(execCalls, [{cmd: "cat '/media/developer/apps/usr/palm/applications/com.hearthng.launcher/helpers/bootguard/guard.sh'", timeoutMs: 8000}], `loadHelper fallback quotes exact TV path on XHR ${label}`);
		}

		// Both XHR and exec return empty -> reject
		xhrBehavior = () => ({mode: 'error'});
		execBehavior = () => Promise.resolve('');
		let emptyFailed = false;
		try { await ht.loadHelper('homeapp/guard.sh'); } catch { emptyFailed = true; }
		eq(emptyFailed, true, 'loadHelper rejects when both XHR and exec return empty');

		// loadHelpers maps keys to loaded helper texts
		xhrBehavior = (url) => ({status: 200, responseText: 'body:' + url});
		const map = await ht.loadHelpers({a: 'remap/apply.sh', b: 'remap/keyfilter.js'});
		eq(map, {a: 'body:./helpers/remap/apply.sh', b: 'body:./helpers/remap/keyfilter.js'}, 'loadHelpers resolves a keyed map of helper texts');
	} finally {
		globalThis.XMLHttpRequest = origXhr;
	}
} else {
	fail++;
	console.log('FAIL src/lib/helpertext.ts missing');
}

// 7. PROBE_ENABLED gating in src/config/features.ts.
const featuresDefaultOut = join(root, 'node_modules/.cache-features-default.mjs');
const featuresOnOut = join(root, 'node_modules/.cache-features-on.mjs');
await build({entryPoints: [join(srcRoot, 'config/features.ts')], bundle: true, format: 'esm', outfile: featuresDefaultOut, platform: 'node', logLevel: 'error'});
await build({entryPoints: [join(srcRoot, 'config/features.ts')], bundle: true, format: 'esm', outfile: featuresOnOut, platform: 'node', logLevel: 'error', define: {__PROBE__: 'true'}});
const fDefault = await import(featuresDefaultOut);
const fOn = await import(featuresOnOut);
eq(fDefault.PROBE_ENABLED, false, 'PROBE_ENABLED defaults to false when __PROBE__ is undefined');
eq(fOn.PROBE_ENABLED, true, 'PROBE_ENABLED is true when __PROBE__ is true');

process.exit(fail ? 1 : 0);
