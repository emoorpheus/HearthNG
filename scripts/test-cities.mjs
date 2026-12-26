// Tests for lazy city presets (W3): grouped by country, only shipped-language countries, at most 50 per country,
// Italy and Thailand have 50, data well formed, public/data/cities.js loads into window.__hearthCities,
// and loadCountries() handles success, deduplication, error and timeout cleanly.   Run: npm test
import {build, buildSync} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const dir = fileURLToPath(new URL('../node_modules/', import.meta.url));
const citiesEntry = fileURLToPath(new URL('../src/lib/cities.ts', import.meta.url));
const citydataEntry = fileURLToPath(new URL('../src/lib/citydata.ts', import.meta.url));
const genCitiesPath = fileURLToPath(new URL('./gen-cities.mjs', import.meta.url));
const citiesJsPath = fileURLToPath(new URL('../public/data/cities.js', import.meta.url));

await build({entryPoints: [citiesEntry], bundle: true, format: 'esm', outfile: dir + '.cache-cities-test.mjs', platform: 'node', logLevel: 'error'});
const c = await import(dir + '.cache-cities-test.mjs');

const dataBuild = buildSync({entryPoints: [citydataEntry], bundle: false, format: 'cjs', write: false, logLevel: 'error'});
const dataMod = {exports: {}};
vm.runInNewContext(dataBuild.outputFiles[0].text, {module: dataMod, exports: dataMod.exports});
const CITY_DATA = dataMod.exports.CITY_DATA;

let fail = 0;
const ok = (cond, m) => { if (!cond) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };

ok(Array.isArray(c.countries()) && c.countries().length === 0, 'countries() is empty before city data is loaded');
ok(typeof c.setCityData === 'function', 'setCityData is exported');
ok(typeof c.loadCountries === 'function', 'loadCountries is exported');
ok(c.DEFAULT_CITY.name === 'Delhi' && c.DEFAULT_CITY.detail === 'India', 'default city unchanged');
ok(c.parseCountry('X', 'A|1|2|R;bad|x|y|;|1|2|').cities.length === 1, 'bad entries are skipped');

const list = c.setCityData ? c.setCityData(CITY_DATA) : [];
const SHIPPED = ['Brazil','Egypt','France','Germany','India','Indonesia','Italy','Mexico','Poland','Russia','Saudi Arabia','Spain','Thailand','United Arab Emirates','United Kingdom','United States'];
ok(list.map((k) => k.name).join('|') === SHIPPED.join('|'), 'only the countries of the shipped languages are listed (' + list.length + ')');
ok(list.filter((k) => k.cities.length >= 48).length >= 13, 'most countries have about 50 cities');
ok(list.every((k) => k.cities.length >= 1 && k.cities.length <= c.MAX_CITIES_PER_COUNTRY), 'every country has 1..50 cities');
const names = list.map((k) => k.name);
ok(new Set(names).size === names.length, 'no country twice');
ok(names.join('|') === names.slice().sort((a, b) => a.localeCompare(b)).join('|'), 'countries are alphabetical');
const italy = list.filter((k) => k.name === 'Italy')[0];
ok(italy && italy.cities.length === 50, 'Italy has 50 cities');
ok(italy && italy.cities.some((x) => x.name === 'Rome' && x.detail === 'Lazio, Italy'), 'Italian detail is region, country');
ok(italy && italy.cities.every((x) => x.lat > 35 && x.lat < 48 && x.lon > 6 && x.lon < 19), 'Italian coordinates lie inside Italy\'s box');
ok(new Set(italy.cities.map((x) => x.name)).size === 50, 'no Italian city twice');
const thai = list.filter((k) => k.name === 'Thailand')[0];
ok(thai && thai.cities.length === 50, 'Thailand has 50 cities');
ok(thai && thai.cities.some((x) => x.name === 'Bangkok' && x.detail === 'Bangkok, Thailand'), 'Thai detail is province, country');
ok(thai && thai.cities.every((x) => x.lat > 5.5 && x.lat < 20.5 && x.lon > 97.3 && x.lon < 105.7), 'Thai coordinates lie inside Thailand\'s box');
ok(thai && new Set(thai.cities.map((x) => x.name)).size === 50, 'no Thai city twice');
ok(list.every((k) => k.cities.every((x) => isFinite(x.lat) && isFinite(x.lon) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180)), 'all coordinates are valid');
const india = list.filter((k) => k.name === 'India')[0];
ok(india && india.cities.some((x) => x.name === 'Delhi' && x.detail === 'India'), 'a city without a region has just the country as detail');
ok(india && india.cities.some((x) => x.name === 'Thiruvananthapuram' && x.detail === 'Kerala, India'), 'old preset kept with the same detail');
ok(c.countries() === list, 'parsed once, then kept');

// Generate and check public/data/cities.js in a vm sandbox.
execFileSync(process.execPath, [genCitiesPath], {stdio: 'pipe'});
ok(existsSync(citiesJsPath), 'public/data/cities.js exists');
let generatedScript = '';
if (existsSync(citiesJsPath)) {
	generatedScript = readFileSync(citiesJsPath, 'utf8');
	ok(!generatedScript.includes('\u2028') && !generatedScript.includes('\u2029'), 'public/data/cities.js escapes U+2028 and U+2029');
	let received = null;
	const sandbox = {window: {__hearthCities: (d) => { received = d; }}};
	vm.runInNewContext(generatedScript, sandbox);
	ok(Array.isArray(received) && JSON.stringify(received) === JSON.stringify(CITY_DATA), 'public/data/cities.js delivers exact CITY_DATA to window.__hearthCities');
}

// Fresh module checks for loadCountries() (success, dedup, error, timeout).
const loadFresh = async (tag) => import(dir + '.cache-cities-test.mjs?' + tag);

const withFakeDom = async (behavior, fn) => {
	const scripts = [];
	const removed = [];
	const timers = [];
	const cleared = [];
	const origWin = globalThis.window;
	const origDoc = globalThis.document;
	const fakeHead = {
		appendChild (el) {
			scripts.push(el);
			el.parentNode = fakeHead;
			behavior(el, fakeWin, timers);
		},
		removeChild (el) {
			removed.push(el);
			el.parentNode = null;
		}
	};
	const fakeWin = {
		setTimeout (cb, ms) {
			const id = timers.length + 1;
			timers.push({id, cb, ms, active: true});
			return id;
		},
		clearTimeout (id) {
			cleared.push(id);
			const t = timers.find((x) => x.id === id);
			if (t) t.active = false;
		}
	};
	globalThis.window = fakeWin;
	globalThis.document = {
		head: fakeHead,
		body: fakeHead,
		createElement () { return {src: '', onload: null, onerror: null, parentNode: null}; }
	};
	try {
		await fn({scripts, removed, timers, cleared, fakeWin});
	} finally {
		globalThis.window = origWin;
		globalThis.document = origDoc;
	}
};

if (typeof c.loadCountries === 'function' && generatedScript) {
	// Success + deduplication + caching
	const m1 = await loadFresh('ok');
	await withFakeDom(
		(el, fakeWin) => {
			Promise.resolve().then(() => {
				vm.runInNewContext(generatedScript, {window: fakeWin});
				if (el.onload) el.onload();
			});
		},
		async ({scripts, removed, fakeWin}) => {
			const p1 = m1.loadCountries();
			const p2 = m1.loadCountries();
			ok(scripts.length === 1 && scripts[0].src === './data/cities.js', 'loadCountries deduplicates concurrent requests and loads ./data/cities.js');
			const [r1, r2] = await Promise.all([p1, p2]);
			ok(r1 === r2 && r1.length === 16 && m1.countries() === r1, 'loadCountries populates and caches countries()');
			ok(removed.length === 1 && fakeWin.__hearthCities === undefined, 'loadCountries cleans up script tag and global callback on load');
			const r3 = await m1.loadCountries();
			ok(r3 === r1 && scripts.length === 1, 'subsequent loadCountries resolves cached data without re-injecting script');
		}
	);

	// Error path never rejects and cleans up
	const m2 = await loadFresh('err');
	await withFakeDom(
		(el) => { Promise.resolve().then(() => { if (el.onerror) el.onerror(); }); },
		async ({scripts, removed, fakeWin}) => {
			const res = await m2.loadCountries();
			ok(Array.isArray(res) && res.length === 0 && m2.countries().length === 0, 'loadCountries resolves [] on script error');
			ok(scripts.length === 1 && removed.length === 1 && fakeWin.__hearthCities === undefined, 'loadCountries cleans up on script error');
		}
	);

	// Timeout path resolves [] and cleans up
	const m3 = await loadFresh('timeout');
	await withFakeDom(
		(_el, _fakeWin, timers) => {
			Promise.resolve().then(() => {
				for (const t of timers) if (t.active) t.cb();
			});
		},
		async ({removed, timers, fakeWin}) => {
			const res = await m3.loadCountries();
			ok(timers.length === 1 && timers[0].ms === 5000, 'loadCountries registers a 5000 ms timeout');
			ok(Array.isArray(res) && res.length === 0, 'loadCountries resolves [] on timeout');
			ok(removed.length === 1 && fakeWin.__hearthCities === undefined, 'loadCountries cleans up on timeout');
		}
	);
}

// Check CityPicker imports loadCountries instead of calling countries() synchronously on startup paths.
const pickerSrc = readFileSync(fileURLToPath(new URL('../src/screens/CityPicker.tsx', import.meta.url)), 'utf8');
ok(pickerSrc.includes('loadCountries'), 'CityPicker calls loadCountries()');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
