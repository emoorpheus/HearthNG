// Checks Chrome 53 compatibility for vite.config.ts loader/banner and dist/ outputs when present.
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';

const distDir = resolve(process.env.HEARTH_DIST || 'dist');

let fail = 0;
const eq = (a, b, m) => {
	const ok = JSON.stringify(a) === JSON.stringify(b);
	if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};

// 1. Verify vite.config.ts emits cssCodeSplit: false, conditional CSS loader, and Chrome 53 banner.
const viteSrc = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
eq(viteSrc.includes('cssCodeSplit: false'), true, 'vite.config.ts disables cssCodeSplit');
eq(viteSrc.includes('Object.getOwnPropertyDescriptors'), true, 'vite.config.ts defines Object.getOwnPropertyDescriptors banner');

// 2. Check dist/index.html conditional stylesheet + script loading.
const htmlPath = resolve(distDir, 'index.html');
if (existsSync(htmlPath)) {
	const html = readFileSync(htmlPath, 'utf8');
	eq(/<link\s+rel="stylesheet"/.test(html.replace(/<script>[\s\S]*?<\/script>/g, '')), false, 'dist/index.html has no static <link rel="stylesheet"> outside loader');
	eq(html.includes('style.css') && html.includes('app.legacy.js') && html.includes('CSS.supports'), true, 'dist/index.html loader conditionally injects style.css + app.js for Chrome 49+ and only app.legacy.js for legacy');
	// Execute inline loader script in a simulated Chrome 53 and Chromium 38 environment.
	const match = /<script>([\s\S]*?)<\/script>/.exec(html);
	if (match) {
		const runLoader = (supportsVars) => {
			let out = '';
			const ctx = {
				document: {write: (s) => { out += s; }},
				CSS: supportsVars ? {supports: () => true} : undefined
			};
			ctx.window = ctx;
			vm.runInNewContext(match[1], ctx);
			return out;
		};
		const modernOut = runLoader(true);
		const legacyOut = runLoader(false);
		eq(modernOut.includes('style.css') && modernOut.includes('app.js') && !modernOut.includes('app.legacy.js'), true, 'loader writes style.css + app.js when CSS custom properties are supported');
		eq(legacyOut.includes('app.legacy.js') && !legacyOut.includes('style.css'), true, 'loader writes only app.legacy.js when CSS custom properties are missing');
	}
} else {
	console.log('skip dist/index.html not present');
}

// 3. Check dist/assets/style.css exists and font URLs are valid relative paths.
const cssPath = resolve(distDir, 'assets/style.css');
if (existsSync(htmlPath)) {
	eq(existsSync(cssPath), true, 'dist/assets/style.css exists');
	if (existsSync(cssPath)) {
		const css = readFileSync(cssPath, 'utf8');
		const absUrls = (css.match(/url\((['"]?)\/(?!\/)/g) || []).length;
		eq(absUrls, 0, 'dist/assets/style.css has no absolute root-relative url(/...)');
		eq(/url\((['"]?)\.\/[^)]+\.woff2?/.test(css), true, 'dist/assets/style.css uses relative ./ font URLs');
	}
}

// 4. Check dist/assets/app.js in a vm sandbox lacking Object.getOwnPropertyDescriptors and Object.values.
const appPath = resolve(distDir, 'assets/app.js');
if (existsSync(appPath)) {
	const code = readFileSync(appPath, 'utf8');
	const defAt = code.indexOf('if(!Object.getOwnPropertyDescriptors)');
	const defSpaced = code.indexOf('if (!Object.getOwnPropertyDescriptors)');
	const polyAt = defAt >= 0 ? defAt : defSpaced;
	const firstUse = code.indexOf('=Object.getOwnPropertyDescriptors');
	const firstUseSpaced = code.indexOf('= Object.getOwnPropertyDescriptors');
	const useAt = firstUse >= 0 ? firstUse : firstUseSpaced;
	eq(polyAt >= 0 && (useAt < 0 || polyAt < useAt), true, 'app.js polyfills Object.getOwnPropertyDescriptors before esbuild hoisted reference');
	if (polyAt >= 0) {
		const braceStart = code.indexOf('{', polyAt);
		let depth = 0;
		let end = braceStart;
		for (let i = braceStart; i < code.length; i++) {
			if (code.charAt(i) === '{') depth++;
			else if (code.charAt(i) === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
		}
		if (code.charAt(end) === ';') end++;
		const polyCode = code.slice(polyAt, end);
		const ctx = {Object: Object.create(Object)};
		ctx.Object.getOwnPropertyDescriptors = undefined;
		ctx.Object.values = undefined;
		ctx.Object.getOwnPropertyNames = Object.getOwnPropertyNames;
		ctx.Object.getOwnPropertySymbols = Object.getOwnPropertySymbols;
		ctx.Object.getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
		vm.runInNewContext(polyCode, ctx);
		const sym = Symbol('s');
		const sample = {a: 1, [sym]: 2};
		const descs = ctx.Object.getOwnPropertyDescriptors(sample);
		eq([descs.a && descs.a.value, descs[sym] && descs[sym].value], [1, 2], 'Object.getOwnPropertyDescriptors polyfill returns own string and symbol descriptors');
	}
	const banned = [
		['Object.values(', /Object\.values\s*\(/],
		['Object.entries(', /Object\.entries\s*\(/],
		['Object.fromEntries(', /Object\.fromEntries\s*\(/],
		['Promise.allSettled(', /Promise\.allSettled\s*\(/],
		['Promise.any(', /Promise\.any\s*\(/],
		['.replaceAll(', /\.replaceAll\s*\(/]
	];
	for (const [label, re] of banned) {
		eq(re.test(code), false, `dist/assets/app.js has no unpolyfilled ${label}`);
	}
} else {
	console.log('skip dist/assets/app.js not present');
}

process.exit(fail ? 1 : 0);
