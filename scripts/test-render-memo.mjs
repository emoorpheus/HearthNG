// Tests for Wave 2C: pure-Preact memo, WOFF2 fonts, font-display, CSS transitions, OLED layer cleanup, Clock/Home isolation.
import {build} from 'esbuild';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

let fail = 0;
const eq = (a, b, m) => {
	const ok = JSON.stringify(a) === JSON.stringify(b);
	if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};

const CONVERTED_FONTS = [
	'hearth-bigshoulders',
	'hearth-bricolage',
	'hearth-jetbrains',
	'hearth-jura',
	'hearth-lora',
	'hearth-outfit',
	'hearth-pixelify',
	'hearth-poiret',
	'hearth-poppins-500',
	'hearth-poppins-700',
	'hearth-tektur',
	'hearth-worksans'
];

// 1. Test src/lib/memo.ts shallow equality HOC (pure Preact, no preact/compat).
{
	const memoEntry = new URL('../src/lib/memo.ts', import.meta.url).pathname;
	if (!existsSync(memoEntry)) {
		eq(false, true, 'src/lib/memo.ts exists');
	} else {
		const out = new URL('../node_modules/.cache-render-memo-test.mjs', import.meta.url).pathname;
		await build({
			entryPoints: [memoEntry],
			bundle: true,
			format: 'esm',
			outfile: out,
			platform: 'node',
			logLevel: 'error'
		});
		const {memo} = await import(pathToFileURL(out).href + '?v=1');
		const Inner = function Sample (props) { return props; };
		const Wrapped = memo(Inner);
		eq(Wrapped.displayName, 'memo(Sample)', 'memo sets displayName from wrapped component');

		const sharedObj = {x: 1};
		const inst = new Wrapped({a: 1, b: sharedObj, c: null, d: undefined, e: NaN});
		eq(inst.shouldComponentUpdate({a: 1, b: sharedObj, c: null, d: undefined, e: NaN}), false, 'memo skips update when shallow-equal (including NaN/null/undefined)');
		eq(inst.shouldComponentUpdate({a: 2, b: sharedObj, c: null, d: undefined, e: NaN}), true, 'memo updates when a prop value changes');
		eq(inst.shouldComponentUpdate({a: 1, b: {x: 1}, c: null, d: undefined, e: NaN}), true, 'memo updates when object reference changes');
		eq(inst.shouldComponentUpdate({a: 1, b: sharedObj, c: null, d: undefined, e: NaN, f: true}), true, 'memo updates when a prop is added');
		eq(inst.shouldComponentUpdate({a: 1, b: sharedObj, c: null, d: undefined}), true, 'memo updates when a prop is removed');
		eq(inst.shouldComponentUpdate({a: 1, b: sharedObj, c: undefined, d: undefined, e: NaN}), true, 'memo distinguishes null from undefined');
		eq(inst.shouldComponentUpdate({a: 1, b: sharedObj, c: null, x: undefined, e: NaN}), true, 'memo detects replaced key even when both values are undefined');

		const instZero = new Wrapped({z: +0});
		eq(instZero.shouldComponentUpdate({z: -0}), true, 'memo distinguishes +0 from -0');
		eq(instZero.shouldComponentUpdate({z: +0}), false, 'memo matches +0 with +0');

		const vnode = inst.render();
		eq([vnode.type === Inner, vnode.props.a], [true, 1], 'memo render delegates to wrapped component with current props');
	}
}

// 2. Assert zero preact/compat imports anywhere in src/.
{
	const compatHits = [];
	const walk = (dir) => {
		for (const ent of readdirSync(dir, {withFileTypes: true})) {
			const full = dir + '/' + ent.name;
			if (ent.isDirectory()) walk(full);
			else if (/\.(ts|tsx|js|jsx|mjs)$/.test(ent.name)) {
				const txt = readFileSync(full, 'utf8');
				if (/preact\/compat/.test(txt)) compatHits.push(full);
			}
		}
	};
	walk(new URL('../src', import.meta.url).pathname);
	eq(compatHits, [], 'zero preact/compat imports in src/');
}

// 3. Assert all 12 converted .woff2 fonts exist with valid wOF2 magic, and zero .woff remain.
{
	const assetsDir = new URL('../src/assets', import.meta.url).pathname;
	const files = readdirSync(assetsDir);
	const remainingWoff = files.filter((f) => f.endsWith('.woff'));
	eq(remainingWoff, [], 'zero .woff files remain in src/assets/');

	const badWoff2 = [];
	for (const name of CONVERTED_FONTS) {
		const path = assetsDir + '/' + name + '.woff2';
		if (!existsSync(path)) { badWoff2.push(name + ':missing'); continue; }
		const buf = readFileSync(path);
		if (buf.length < 48 || buf.subarray(0, 4).toString('ascii') !== 'wOF2') badWoff2.push(name + ':bad-magic');
	}
	eq(badWoff2, [], 'all 12 converted .woff2 files exist with wOF2 signature');
}

// 4. Assert global.css and THIRD_PARTY_NOTICES.md have no .woff or format('woff') refs.
{
	const css = readFileSync(new URL('../src/theme/global.css', import.meta.url).pathname, 'utf8');
	const notices = readFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url).pathname, 'utf8');
	const woffRe = /\.woff(?!2)\b|format\(['"]woff['"]\)/g;
	eq(css.match(woffRe) || [], [], 'global.css has no .woff or format("woff") references');
	eq(notices.match(woffRe) || [], [], 'THIRD_PARTY_NOTICES.md has no .woff references');

	// font-display: swap everywhere
	eq(css.match(/font-display\s*:\s*block/g) || [], [], 'global.css has zero font-display: block');

	// Preserve all 13 Wave 1D Chrome 53 single-value font-weight fallbacks before two-value ranges.
	const headLines = css.split('\n').slice(0, 59).join('\n');
	const blocks = headLines.match(/@font-face\s*\{[^}]*\}/g) || [];
	const rangeBlocks = blocks.filter((b) => /font-weight:\s*\d+\s+\d+/.test(b));
	const missingFallback = rangeBlocks.filter((b) => !/font-weight:\s*\d+;\s*font-weight:\s*\d+\s+\d+/.test(b));
	eq([rangeBlocks.length, missingFallback.length], [13, 0], 'all 13 variable @font-face rules keep single-value font-weight fallback');

	// Non-composited transitions removed
	const badTrans = [];
	const transRe = /(?:^|[;{\s])(?:-webkit-)?transition\s*:\s*([^;}\n]+)/g;
	let m;
	while ((m = transRe.exec(css))) {
		const val = m[1];
		if (/\b(box-shadow|background|color|width)\b/.test(val)) badTrans.push(val.trim());
	}
	eq(badTrans, [], 'global.css has zero box-shadow, background, color, or width transitions');

	// Keep transform and opacity transitions
	eq(/\.row__track\s*\{[^}]*transition:\s*transform\b/.test(css), true, 'row__track keeps transform transition');
	eq(/\.tile__frame\s*\{[^}]*transition:\s*transform\b/.test(css), true, 'tile__frame keeps transform transition');
	eq(/\.labels-on-focus \.rows \.tile__label\s*\{[^}]*transition:\s*opacity\b/.test(css), true, 'labels-on-focus label keeps opacity transition');
	eq(/\.tab\s*\{[^}]*transition:\s*opacity\b/.test(css), true, 'tab keeps opacity transition');
	eq(/\.settings__button\s*\{[^}]*transition:\s*transform\b/.test(css), true, 'settings__button keeps transform transition');
	eq(/\.switch__knob\s*\{[^}]*transition:\s*transform\b/.test(css), true, 'switch__knob keeps transform transition');
	eq(/\.tile-edit__action\s*\{[^}]*transition:\s*transform\b/.test(css), true, 'tile-edit__action keeps transform transition');

	// OLED bare wallpaper resets GPU layer
	eq(/\.oled-bare\s+\.wallpaper\s*\{[^}]*-webkit-transform:\s*none[^}]*transform:\s*none[^}]*will-change:\s*auto/.test(css), true, '.oled-bare .wallpaper resets transform and will-change');

	// No CSS grid, gap, or inset introduced (strip comments first)
	const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
	eq(/display\s*:\s*(?:inline-)?grid\b|(?:^|[;{\s])(?:row-|column-)?gap\s*:|(?:^|[;{\s])inset\s*:/m.test(noComments), false, 'global.css uses no CSS grid, gap, or inset');
}

// 5. Component isolation & memoization contract checks.
{
	const read = (p) => readFileSync(new URL(p, import.meta.url).pathname, 'utf8');
	const clockSrc = read('../src/components/Clock.tsx');
	const homeSrc = read('../src/screens/Home.tsx');
	const rowSrc = read('../src/components/Row.tsx');
	const previewSrc = read('../src/components/HomePreview.tsx');

	eq(/useClock/.test(homeSrc), false, 'Home.tsx no longer imports or calls useClock');
	eq(/<Clock\b[^>]*\bpaused=\{paused\}/.test(homeSrc), true, 'Home.tsx passes paused={paused} to <Clock />');
	eq(/setProperty\(['"]--shift-x['"]/.test(homeSrc) && /setProperty\(['"]--shift-y['"]/.test(homeSrc), true, 'Home.tsx updates --shift-x/--shift-y via setProperty');
	eq(/useRef<HTMLDivElement>\(null\)/.test(homeSrc) && /ref=\{screenRef\}/.test(homeSrc), true, 'Home.tsx attaches ref to .screen root div for OLED shift');
	eq(/LEGACY/.test(homeSrc) && /varScope\(['"]shift['"]/.test(homeSrc), true, 'Home.tsx keeps LEGACY varScope fallback for OLED shift');

	eq(/useClock/.test(clockSrc), true, 'Clock.tsx runs useClock internally');
	eq(/\bnow\?:\s*Date/.test(clockSrc) && /\bpaused\?:\s*boolean/.test(clockSrc), true, 'Clock.tsx makes now optional and accepts paused');
	eq(/export const Clock\s*=\s*memo\(/.test(clockSrc), true, 'Clock is wrapped with memo');
	eq(/export const Row\s*=\s*memo\(/.test(rowSrc), true, 'Row is wrapped with memo');
	eq(/export const Home\s*=\s*memo\(/.test(homeSrc), true, 'Home is wrapped with memo');
	eq(/export const HomePreview\s*=\s*memo\(/.test(previewSrc), true, 'HomePreview is wrapped with memo');
}

process.exit(fail ? 1 : 0);
