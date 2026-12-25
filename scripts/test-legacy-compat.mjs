// Tests Chromium 38 legacy polyfills (scripts/legacy-polyfills.js), legacy cssvars batching (src/lib/cssvars.ts),
// and static ES5/API compatibility of dist/assets/app.legacy.js (or HEARTH_LEGACY_FILE) when present.   Run: npm test
import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {build} from 'esbuild';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');

let fail = 0;
const ok = (cond, m) => { if (!cond) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const eq = (a, b, m) => {
	const pass = JSON.stringify(a) === JSON.stringify(b);
	if (!pass) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};

// 1. Verify scripts/legacy-polyfills.js in a vm sandbox with Chromium 38-missing APIs stripped.
const polyPath = fileURLToPath(new URL('./legacy-polyfills.js', import.meta.url));
ok(existsSync(polyPath), 'scripts/legacy-polyfills.js exists');
if (existsSync(polyPath)) {
	const polySrc = readFileSync(polyPath, 'utf8');
	ok(polySrc.length < 25 * 1024, 'scripts/legacy-polyfills.js is compact (< 25 KB): ' + polySrc.length + ' B');

	// Verify scripts/legacy-polyfills.js itself parses strictly as ES5 syntax.
	const polyAst = babel.parseSync(polySrc, {babelrc: false, configFile: false, sourceType: 'script'});
	const polySyntaxErrors = [];
	const checkEs5Ast = (node, label) => {
		const seen = new Set();
		const walk = (n) => {
			if (!n || typeof n !== 'object' || seen.has(n)) return;
			seen.add(n);
			if (Array.isArray(n)) { for (const x of n) walk(x); return; }
			if (n.type === 'ArrowFunctionExpression') polySyntaxErrors.push(label + ': arrow function');
			else if (n.type === 'VariableDeclaration' && n.kind !== 'var') polySyntaxErrors.push(label + ': ' + n.kind);
			else if (n.type === 'TemplateLiteral') polySyntaxErrors.push(label + ': template literal');
			else if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') polySyntaxErrors.push(label + ': class');
			else if (n.type === 'ForOfStatement') polySyntaxErrors.push(label + ': for-of');
			else if (n.type === 'OptionalMemberExpression' || n.type === 'OptionalCallExpression') polySyntaxErrors.push(label + ': optional chaining');
			else if (n.type === 'LogicalExpression' && n.operator === '??') polySyntaxErrors.push(label + ': nullish coalescing');
			else if (n.type === 'SpreadElement' || n.type === 'RestElement') polySyntaxErrors.push(label + ': spread/rest');
			else if (n.type === 'ObjectProperty' && (n.shorthand || n.computed)) polySyntaxErrors.push(label + ': shorthand/computed prop');
			for (const k of Object.keys(n)) {
				if (k === 'loc' || k === 'start' || k === 'end') continue;
				walk(n[k]);
			}
		};
		walk(node);
	};
	checkEs5Ast(polyAst, 'legacy-polyfills.js');
	eq(polySyntaxErrors, [], 'scripts/legacy-polyfills.js contains pure ES5 syntax');

	// Create a fresh sandbox realm where all targeted polyfilled methods are explicitly deleted.
	const ctx = vm.createContext({});
	vm.runInContext(`
		Object.assign = undefined;
		Object.values = undefined;
		Object.entries = undefined;
		Object.getOwnPropertyDescriptors = undefined;
		Array.from = undefined;
		Array.prototype.find = undefined;
		Array.prototype.findIndex = undefined;
		Array.prototype.includes = undefined;
		Array.prototype.fill = undefined;
		String.prototype.startsWith = undefined;
		String.prototype.endsWith = undefined;
		String.prototype.includes = undefined;
		String.prototype.repeat = undefined;
		String.prototype.padStart = undefined;
		String.prototype.padEnd = undefined;
		Number.isNaN = undefined;
		Number.isFinite = undefined;
		Number.isInteger = undefined;
		Math.trunc = undefined;
		Math.sign = undefined;
		Promise.prototype['finally'] = undefined;
		function Element() {}
		Element.prototype = {};
	`, ctx);
	vm.runInContext(polySrc, ctx);

	const run = (expr) => vm.runInContext(expr, ctx);

	// Object.assign (including symbol copy and null/undefined sources)
	eq(run(`(function(){ var s = Symbol('k'); var t = {a:1}; var o = {b:2}; o[s] = 3; var r = Object.assign(t, null, undefined, o, {a:4}); return [r === t, r.a, r.b, r[s]]; })()`), [true, 4, 2, 3], 'Object.assign merges props, symbols and skips null/undefined');
	// Object.values / Object.entries
	eq(run(`Object.values({a:1, b:2})`), [1, 2], 'Object.values returns own enumerable values');
	eq(run(`Object.entries({a:1, b:2})`), [['a', 1], ['b', 2]], 'Object.entries returns own enumerable pairs');
	// Object.getOwnPropertyDescriptors (string + symbol)
	eq(run(`(function(){ var s = Symbol('s'); var o = {a:10}; o[s] = 20; var d = Object.getOwnPropertyDescriptors(o); return [d.a.value, d.a.enumerable, d[s].value]; })()`), [10, true, 20], 'Object.getOwnPropertyDescriptors returns string and symbol descriptors');
	// Array.from (array-like, string, Set, mapFn)
	eq(run(`Array.from({0:'a', 2:'c', length:3})`), ['a', null, 'c'], 'Array.from converts sparse array-like');
	eq(run(`Array.from('hi', function(c, i){ return c + i; })`), ['h0', 'i1'], 'Array.from handles string and mapFn');
	eq(run(`Array.from(new Set([1, 2, 2, 3]))`), [1, 2, 3], 'Array.from handles Set iterable');
	// Array.prototype.find / findIndex
	eq(run(`[1, 4, 6].find(function(x){ return x > 3; })`), 4, 'Array.prototype.find returns first match');
	eq(run(`[1, 2].find(function(x){ return x > 9; }) === undefined`), true, 'Array.prototype.find returns undefined when missing');
	eq(run(`[1, 4, 6].findIndex(function(x){ return x > 3; })`), 1, 'Array.prototype.findIndex returns first index');
	eq(run(`[].findIndex(function(){ return true; })`), -1, 'Array.prototype.findIndex returns -1 on empty array');
	// Array.prototype.includes (NaN, negative fromIndex, -0)
	eq(run(`[1, NaN, 3].includes(NaN)`), true, 'Array.prototype.includes matches NaN');
	eq(run(`[1, 2, 3].includes(2, -2)`), true, 'Array.prototype.includes handles negative fromIndex');
	eq(run(`[1, 2, 3].includes(1, -2)`), false, 'Array.prototype.includes respects negative fromIndex bound');
	eq(run(`[-0].includes(0)`), true, 'Array.prototype.includes treats -0 and +0 equal');
	// Array.prototype.fill
	eq(run(`[1, 2, 3, 4].fill(9, -3, -1)`), [1, 9, 9, 4], 'Array.prototype.fill handles negative start and end');
	// String.prototype.startsWith / endsWith / includes
	eq(run(`['abc'.startsWith('ab'), 'abc'.startsWith('bc', 1), 'abc'.startsWith('x')]`), [true, true, false], 'String.prototype.startsWith works with position');
	eq(run(`['abc'.endsWith('bc'), 'abc'.endsWith('ab', 2), 'abc'.endsWith('x')]`), [true, true, false], 'String.prototype.endsWith works with endPosition');
	eq(run(`['abc'.includes('bc'), 'abc'.includes('ab', 1), 'abc'.includes('')]`), [true, false, true], 'String.prototype.includes works with position');
	eq(run(`(function(){ try { 'a'.startsWith(/a/); return false; } catch (e) { return e instanceof TypeError; } })()`), true, 'String.prototype.startsWith throws TypeError for RegExp');
	// String.prototype.repeat
	eq(run(`['ab'.repeat(3), 'ab'.repeat(0), ''.repeat(5)]`), ['ababab', '', ''], 'String.prototype.repeat repeats and handles 0');
	eq(run(`(function(){ try { 'a'.repeat(-1); return false; } catch (e) { return e instanceof RangeError; } })()`), true, 'String.prototype.repeat throws RangeError for negative count');
	// String.prototype.padStart / padEnd
	eq(run(`['5'.padStart(3, '0'), 'abc'.padStart(2, '0'), '5'.padStart(6, 'ab'), '5'.padStart(3, '')]`), ['005', 'abc', 'ababa5', '5'], 'String.prototype.padStart covers standard and edge cases');
	eq(run(`['5'.padEnd(3, '0'), 'abc'.padEnd(2, '0'), '5'.padEnd(6, 'ab'), '5'.padEnd(3, '')]`), ['500', 'abc', '5ababa', '5'], 'String.prototype.padEnd covers standard and edge cases');
	// Number.isNaN / isFinite / isInteger
	eq(run(`[Number.isNaN(NaN), Number.isNaN('NaN'), Number.isNaN(0)]`), [true, false, false], 'Number.isNaN distinguishes NaN from strings');
	eq(run(`[Number.isFinite(42), Number.isFinite('42'), Number.isFinite(Infinity), Number.isFinite(NaN)]`), [true, false, false, false], 'Number.isFinite rejects non-numbers and Infinity');
	eq(run(`[Number.isInteger(4), Number.isInteger(4.0), Number.isInteger(4.5), Number.isInteger('4'), Number.isInteger(Infinity)]`), [true, true, false, false, false], 'Number.isInteger handles edge cases');
	// Math.trunc / Math.sign
	eq(run(`[Math.trunc(42.84), Math.trunc(-0.123), Object.is(Math.trunc(-0.123), -0), isNaN(Math.trunc(NaN))]`), [42, 0, true, true], 'Math.trunc preserves -0 and NaN');
	eq(run(`[Math.sign(3), Math.sign(-3), Math.sign(0), Object.is(Math.sign(-0), -0), isNaN(Math.sign(NaN))]`), [1, -1, 0, true, true], 'Math.sign preserves 0, -0 and NaN');
	// Promise.prototype.finally (resolve + reject + callback rejection)
	const finResults = await run(`
		(function () {
			var calls = [];
			var p1 = Promise.resolve(42)['finally'](function () { calls.push('r'); return 99; });
			var p2 = Promise.reject(new Error('boom'))['finally'](function () { calls.push('j'); });
			var p3 = Promise.resolve(1)['finally'](function () { throw new Error('fin'); });
			return Promise.all([
				p1.then(function (v) { return ['ok', v]; }),
				p2.then(function () { return ['unexpected']; }, function (e) { return ['err', e.message]; }),
				p3.then(function () { return ['unexpected']; }, function (e) { return ['finerr', e.message]; })
			]).then(function (res) { return {calls: calls, res: res}; });
		})()
	`);
	eq(finResults.res, [['ok', 42], ['err', 'boom'], ['finerr', 'fin']], 'Promise.prototype.finally preserves value/rejection and propagates callback error');
	eq(finResults.calls.sort(), ['j', 'r'], 'Promise.prototype.finally ran on both resolve and reject');
	// Element.prototype.matches / closest via webkitMatchesSelector (fresh realm where webkitMatchesSelector exists before polyfill loads)
	{
		const ctxW = vm.createContext({});
		vm.runInContext(`
			function Element() {}
			Element.prototype = {
				webkitMatchesSelector: function (sel) { return sel === '.' + this.tag; }
			};
		`, ctxW);
		vm.runInContext(polySrc, ctxW);
		eq(vm.runInContext(`
			(function () {
				var root = new Element(); root.nodeType = 1; root.tag = 'root';
				var mid = new Element(); mid.nodeType = 1; mid.tag = 'mid'; mid.parentNode = root; mid.parentElement = root;
				var leaf = new Element(); leaf.nodeType = 1; leaf.tag = 'leaf'; leaf.parentNode = mid; leaf.parentElement = mid;
				return [leaf.matches('.leaf'), leaf.matches('.mid'), leaf.closest('.root') === root, leaf.closest('.missing') === null];
			})()
		`, ctxW), [true, false, true, true], 'Element.prototype.matches and closest work via webkitMatchesSelector');
	}
	// Element.prototype.matches fallback via parentNode.querySelectorAll (realm without any *MatchesSelector)
	eq(run(`
		(function () {
			var a = new Element();
			var b = new Element();
			a.parentNode = {querySelectorAll: function (s) { return s === '.hit' ? [a] : []; }};
			b.parentNode = a.parentNode;
			return [a.matches('.hit'), b.matches('.hit')];
		})()
	`), [true, false], 'Element.prototype.matches falls back to parentNode.querySelectorAll');
}

// 2. Verify src/lib/cssvars.ts batchLegacyVars coalesces emits and skips unchanged textContent writes.
{
	let writes = 0;
	const styleEl = {id: '', textContent: ''};
	const wrappedStyle = {
		get id () { return styleEl.id; },
		set id (v) { styleEl.id = v; },
		get textContent () { return styleEl.textContent; },
		set textContent (v) { writes++; styleEl.textContent = v; }
	};
	const origDoc = globalThis.document;
	globalThis.document = {
		head: {appendChild: () => {}},
		createElement: () => wrappedStyle,
		querySelectorAll: () => []
	};
	const legacyStub = {
		name: 'stub-legacy-feature',
		setup (b) {
			b.onResolve({filter: /\.\.\/config\/features$/}, () => ({path: 'features', namespace: 'stub'}));
			b.onLoad({filter: /^features$/, namespace: 'stub'}, () => ({loader: 'js', contents: 'export const LEGACY = true;'}));
		}
	};
	const dir = fileURLToPath(new URL('../node_modules/', import.meta.url));
	const cssOut = dir + '.cache-legacy-cssvars-test.mjs';
	await build({entryPoints: [fileURLToPath(new URL('../src/lib/cssvars.ts', import.meta.url))], bundle: true, format: 'esm', outfile: cssOut, platform: 'node', plugins: [legacyStub], logLevel: 'error'});
	try {
		const cv = await import(pathToFileURL(cssOut).href + '?v=1');
		ok(typeof cv.batchLegacyVars === 'function', 'cssvars exports batchLegacyVars');
		cv.startLegacyVars('body { color: var(--fg, #fff); background: var(--bg, #000); }');
		const afterStart = writes;
		eq(afterStart, 1, 'startLegacyVars writes style once');
		if (typeof cv.batchLegacyVars === 'function') {
			cv.batchLegacyVars(() => {
				cv.setRootVars({'--fg': '#111'});
				cv.setRootVars({'--bg': '#222'});
				cv.varScope('box', {'--fg': '#333'});
			});
			eq(writes - afterStart, 1, 'batchLegacyVars coalesces multiple updates into a single style write');
			const afterBatch = writes;
			cv.setRootVars({'--fg': '#111'});
			cv.varScope('box', {'--fg': '#333'});
			eq(writes - afterBatch, 0, 'unchanged root vars and varScope skip style rewrites');
		}
	} finally {
		globalThis.document = origDoc;
	}
}

// 3. Statically scan dist/assets/app.legacy.js (or HEARTH_LEGACY_FILE) when present.
const legacyPath = resolve(process.env.HEARTH_LEGACY_FILE || 'dist/assets/app.legacy.js');
if (existsSync(legacyPath)) {
	const code = readFileSync(legacyPath, 'utf8');
	ok(code.length < 1100 * 1024, 'legacy bundle is under 1.1 MB: ' + Math.round(code.length / 1024) + ' KB');

	const ast = babel.parseSync(code, {babelrc: false, configFile: false, sourceType: 'script'});
	const es6Hits = [];
	const reflectHits = [];
	const seen = new Set();
	const walk = (n, parents) => {
		if (!n || typeof n !== 'object' || seen.has(n)) return;
		seen.add(n);
		if (Array.isArray(n)) { for (const x of n) walk(x, parents); return; }
		if (n.type === 'ArrowFunctionExpression') es6Hits.push('arrow');
		else if (n.type === 'VariableDeclaration' && n.kind !== 'var') es6Hits.push(n.kind);
		else if (n.type === 'TemplateLiteral') es6Hits.push('template');
		else if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') es6Hits.push('class');
		else if (n.type === 'ForOfStatement') es6Hits.push('for-of');
		else if (n.type === 'OptionalMemberExpression' || n.type === 'OptionalCallExpression') es6Hits.push('optional-chaining');
		else if (n.type === 'LogicalExpression' && n.operator === '??') es6Hits.push('nullish');
		else if (n.type === 'SpreadElement' || n.type === 'RestElement') es6Hits.push('spread/rest');
		else if (n.type === 'MemberExpression' && n.object && n.object.type === 'Identifier' && n.object.name === 'Reflect') {
			const inBabelHelper = parents.some((p) => p.type === 'FunctionDeclaration' && p.id && (p.id.name === '_isNativeReflectConstruct' || p.id.name === '_callSuper'));
			if (!inBabelHelper) reflectHits.push(n.property && (n.property.name || n.property.value));
		}
		parents.push(n);
		for (const k of Object.keys(n)) {
			if (k === 'loc' || k === 'start' || k === 'end') continue;
			walk(n[k], parents);
		}
		parents.pop();
	};
	walk(ast, []);
	eq(es6Hits, [], 'legacy bundle AST has zero ES6+ syntax');
	eq(reflectHits, [], 'legacy bundle has no unguarded Reflect.* usage outside Babel _isNativeReflectConstruct/_callSuper');

	// Strip comments and string literals? Check identifiers/member calls directly on AST instead!
	const bannedMembers = new Set(['fromEntries', 'allSettled', 'any', 'replaceAll', 'flat', 'flatMap', 'at']);
	const badCalls = [];
	const seen2 = new Set();
	const scanCalls = (n) => {
		if (!n || typeof n !== 'object' || seen2.has(n)) return;
		seen2.add(n);
		if (Array.isArray(n)) { for (const x of n) scanCalls(x); return; }
		if (n.type === 'Identifier' && n.name === 'structuredClone') badCalls.push('structuredClone');
		if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property && n.callee.property.type === 'Identifier') {
			const prop = n.callee.property.name;
			const obj = n.callee.object && n.callee.object.type === 'Identifier' ? n.callee.object.name : '';
			if (prop === 'fromEntries' && obj === 'Object') badCalls.push('Object.fromEntries');
			else if ((prop === 'allSettled' || prop === 'any') && obj === 'Promise') badCalls.push('Promise.' + prop);
			else if (bannedMembers.has(prop) && (prop === 'replaceAll' || prop === 'flat' || prop === 'flatMap' || prop === 'at')) badCalls.push('.' + prop + '(');
		}
		for (const k of Object.keys(n)) {
			if (k === 'loc' || k === 'start' || k === 'end') continue;
			scanCalls(n[k]);
		}
	};
	scanCalls(ast);
	eq(badCalls, [], 'legacy bundle has no unpolyfilled API calls');
} else {
	console.log('skip ' + legacyPath + ' not present');
}

process.exit(fail ? 1 : 0);
