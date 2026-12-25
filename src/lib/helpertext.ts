// Loads helper scripts, QML, shim HTML, and docs from ./helpers/ on demand instead of keeping them in the JS bundle.
// Falls back to reading the installed app directory through Homebrew's root shell if XHR fails or returns empty.
// Never caches loaded text permanently in memory.

import {APP_ID} from '../config/constants';
import {exec, shellQuote} from './apps';

const HELPER_PATH_RE = /^[a-z0-9._-]+\/[a-z0-9._-]+$/i;
const APP_HELPERS_DIR = '/media/developer/apps/usr/palm/applications/' + APP_ID + '/helpers/';
const LOAD_TIMEOUT_MS = 8000;

const lf = (text: string): string => text.replace(/\r\n?/g, '\n');

export function isHelperPath (relPath: string): boolean {
	if (!HELPER_PATH_RE.test(relPath)) return false;
	const parts = relPath.split('/');
	return parts[0] !== '.' && parts[0] !== '..' && parts[1] !== '.' && parts[1] !== '..';
}

function readViaExec (relPath: string): Promise<string> {
	return exec('cat ' + shellQuote(APP_HELPERS_DIR + relPath), LOAD_TIMEOUT_MS).then((text) => {
		const normalized = lf(String(text || ''));
		if (!normalized) throw new Error('helper missing: ' + relPath);
		return normalized;
	});
}

export function loadHelper (relPath: string): Promise<string> {
	if (!isHelperPath(relPath)) return Promise.reject(new Error('invalid helper path: ' + relPath));
	if (typeof XMLHttpRequest === 'undefined') return readViaExec(relPath);
	return new Promise<string>((resolve, reject) => {
		let settled = false;
		const fallback = (): void => {
			if (settled) return;
			settled = true;
			readViaExec(relPath).then(resolve, reject);
		};
		try {
			const xhr = new XMLHttpRequest();
			xhr.open('GET', './helpers/' + relPath, true);
			xhr.timeout = LOAD_TIMEOUT_MS;
			xhr.onload = () => {
				if (settled) return;
				const text = xhr.responseText || '';
				if ((xhr.status === 200 || (xhr.status === 0 && text.length > 0)) && text.length > 0) {
					settled = true;
					resolve(lf(text));
				} else {
					fallback();
				}
			};
			xhr.onerror = fallback;
			xhr.ontimeout = fallback;
			xhr.send();
		} catch (e) {
			fallback();
		}
	});
}

export function loadHelpers<K extends string> (map: Record<K, string>): Promise<Record<K, string>> {
	const keys = Object.keys(map) as K[];
	return Promise.all(keys.map((k) => loadHelper(map[k]))).then((values) => {
		const out = {} as Record<K, string>;
		for (let i = 0; i < keys.length; i++) out[keys[i]] = values[i];
		return out;
	});
}
