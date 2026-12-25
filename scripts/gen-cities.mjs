// Generates public/data/cities.js from src/lib/citydata.ts so city presets load lazily when CityPicker opens.
// Run: node scripts/gen-cities.mjs (runs as part of `npm run build`).
import {buildSync} from 'esbuild';
import {mkdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const SRC = fileURLToPath(new URL('../src/lib/citydata.ts', import.meta.url));
const OUT_DIR = new URL('../public/data/', import.meta.url);
const OUT_FILE = new URL('cities.js', OUT_DIR);

export function readCityData () {
	const res = buildSync({entryPoints: [SRC], bundle: false, format: 'cjs', write: false, logLevel: 'error'});
	const mod = {exports: {}};
	vm.runInNewContext(res.outputFiles[0].text, {module: mod, exports: mod.exports});
	const data = mod.exports.CITY_DATA;
	if (!Array.isArray(data) || !data.length) throw new Error('CITY_DATA missing or empty');
	return data;
}

export const scriptText = (data) =>
	`window.__hearthCities&&window.__hearthCities(${JSON.stringify(data).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')});\n`;

if (process.argv[1] && process.argv[1].endsWith('gen-cities.mjs')) {
	const data = readCityData();
	mkdirSync(OUT_DIR, {recursive: true});
	writeFileSync(OUT_FILE, scriptText(data));
	console.log(`cities: ${data.length} countries -> public/data/cities.js`);
}
