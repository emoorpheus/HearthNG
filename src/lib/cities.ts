// The city a fresh install starts with, and the picker's presets (W3: grouped by country, loaded lazily when the picker opens).
// Coordinates are approximate city centres; the weather service does not need more.

import type {City} from './weather';

/** The city a fresh install (and "Reset Hearth visual settings to default") starts with. The only city used at start-up. */
export const DEFAULT_CITY: City = {name: 'Delhi', lat: 28.6139, lon: 77.2090, detail: 'India'};

/** At most this many presets per country (checked by scripts/test-cities.mjs). */
export const MAX_CITIES_PER_COUNTRY = 50;

export interface Country {
	name: string;
	cities: City[];
}

const LOAD_TIMEOUT_MS = 5000;

let parsed: Country[] | null = null;
let loading: Promise<Country[]> | null = null;

/** Parses one country's data string: 'name|lat|lon|region;...'. Entries with bad numbers are skipped. */
export function parseCountry (country: string, data: string): Country {
	const cities: City[] = [];
	data.split(';').forEach((entry) => {
		const p = entry.split('|');
		const lat = parseFloat(p[1]);
		const lon = parseFloat(p[2]);
		if (!p[0] || isNaN(lat) || isNaN(lon)) return;
		cities.push({name: p[0], lat, lon, detail: p[3] ? p[3] + ', ' + country : country});
	});
	return {name: country, cities};
}

/** Parses and caches raw city data (used by loadCountries and unit tests). */
export function setCityData (data: Array<[string, string]>): Country[] {
	parsed = data.map((c) => parseCountry(c[0], c[1]));
	return parsed;
}

/** Returns already-loaded countries, or [] if city data has not been loaded yet. */
export function countries (): Country[] {
	return parsed || [];
}

/** Lazily loads `./data/cities.js` into `countries()`, deduplicating concurrent requests and never rejecting. */
export function loadCountries (): Promise<Country[]> {
	if (parsed) return Promise.resolve(parsed);
	if (loading) return loading;
	if (typeof document === 'undefined' || typeof window === 'undefined') return Promise.resolve([]);
	loading = new Promise<Country[]>((resolve) => {
		const w = window as any;
		const parent = document.head || document.body;
		if (!parent) { loading = null; resolve(parsed || []); return; }
		const s = document.createElement('script');
		let settled = false;
		let timer: number | undefined;
		const done = () => {
			if (settled) return;
			settled = true;
			if (timer !== undefined) {
				try { w.clearTimeout(timer); } catch (e) { /* ignored */ }
				timer = undefined;
			}
			w.__hearthCities = undefined;
			if (s.parentNode) s.parentNode.removeChild(s);
			loading = null;
			resolve(parsed || []);
		};
		w.__hearthCities = (data: unknown) => {
			if (Array.isArray(data)) setCityData(data as Array<[string, string]>);
		};
		s.onload = () => done();
		s.onerror = () => done();
		timer = w.setTimeout(() => done(), LOAD_TIMEOUT_MS);
		s.src = './data/cities.js';
		parent.appendChild(s);
	});
	return loading;
}
