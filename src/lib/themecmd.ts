// P79: loading a user theme (a zip in /media/developer/themes) on a rooted TV. Pure parts only: the shell commands run by
// lib/theme.ts and the parsers of their output. Nothing runs at start-up. The extractor is found at run time
// (`unzip`, else `busybox unzip`); which one this TV has is logged on the first load.

import type {ThemeData} from './themefile';

export const THEME_FOLDER = '/media/developer/themes';
export const THEME_WORK = '/tmp/hearth-theme';
export const THEME_STORE = '/media/developer/launcher-theme';
/** the manifest is read through exec in one piece: at most this many bytes (+1 to notice a bigger one) */
export const MANIFEST_READ = 3 * 1024 * 1024;
/** hard cap on total uncompressed size across all entries in a theme zip (32 MB) */
export const MAX_TOTAL_BYTES = 32 * 1024 * 1024;

const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** Makes the themes folder (once, when the picker opens) and lists it. */
export const LIST_COMMAND = `mkdir -p ${THEME_FOLDER} 2>/dev/null; ls -1 ${THEME_FOLDER} 2>/dev/null`;

export function parseZipNames (out: string): string[] {
	return out.split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => /\.zip$/i.test(l) && l.indexOf('/') === -1).sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
}

export const zipPath = (name: string): string => `${THEME_FOLDER}/${name}`;

const FIND_TOOL = 'T=none; if command -v unzip >/dev/null 2>&1; then T=unzip; elif command -v busybox >/dev/null 2>&1 && busybox --list 2>/dev/null | grep -qx unzip; then T=busybox; fi; echo "@@TOOL $T"';
const UNZIP = (args: string): string => `if [ "$T" = unzip ]; then unzip ${args}; else busybox unzip ${args}; fi`;

const LIST_ENTRY_RE = /^\s*(\d+)\s+\d{2,4}[-/]\d{2,4}[-/]\d{2,4}\s+\d{1,2}:\d{2}\s+(.+)$/;
const HEADER_RE = /^\s*Length\s+Date\s+Time\s+Name\s*$/;
const DASHES_RE = /^\s*[-]+(?:\s+[-]+)+\s*$/;
const SUMMARY_RE = /^\s*\d+\s+\d+\s+files?\s*$/;

function isSafeEntryName (rawName: string): boolean {
	if (/[\x00-\x1f\x7f]/.test(rawName)) return false;
	const name = rawName.replace(/\s+$/, '');
	if (!name || name.charAt(0) === '/' || name.indexOf('\\') !== -1) return false;
	const parts = name.split('/');
	for (let i = 0; i < parts.length; i++) if (parts[i] === '..') return false;
	return true;
}

/** Step 1: which extractor there is, and the zip's entries (names and sizes), before anything is extracted. */
export function inspectCommand (zip: string): string {
	return `Z=${q(zip)}; ${FIND_TOOL}; [ "$T" = none ] && exit 0; [ -f "$Z" ] || { echo "@@NOFILE"; exit 0; }; ${UNZIP('-l "$Z" 2>&1')}; echo "@@END"`;
}

export interface Inspection {
	tool: 'unzip' | 'busybox' | 'none';
	noFile: boolean;
	/** path -> size, folders left out */
	entries: Record<string, number>;
}

export function parseInspect (out: string): Inspection {
	const tool = /@@TOOL (\w+)/.exec(out);
	const kind = tool && (tool[1] === 'unzip' || tool[1] === 'busybox') ? tool[1] : 'none';
	const noFile = out.indexOf('@@NOFILE') !== -1;
	const entries: Record<string, number> = {};
	let total = 0;
	let bad = false;
	for (const raw of out.split('\n')) {
		const line = raw.replace(/\r$/, '');
		if (!line.trim() || /^@@(TOOL|NOFILE|END)\b/.test(line) || /^Archive:/.test(line) || HEADER_RE.test(line) || DASHES_RE.test(line) || SUMMARY_RE.test(line)) continue;
		const m = LIST_ENTRY_RE.exec(line);
		if (!m) { bad = true; break; }
		if (!isSafeEntryName(m[2])) { bad = true; break; }
		const name = m[2].replace(/\s+$/, '');
		const size = parseInt(m[1], 10);
		if (!isFinite(size) || size < 0 || m[1].length > 9) { bad = true; break; }
		total += size;
		if (total > MAX_TOTAL_BYTES) { bad = true; break; }
		if (name.charAt(name.length - 1) !== '/') entries[name] = size;
	}
	return {tool: kind, noFile, entries: bad ? {} : entries};
}

const VALIDATE_LISTING_AWK = [
	`BEGIN { max = ${MAX_TOTAL_BYTES}; total = 0; state = 0; count = 0; bad = 0 }`,
	'{ sub(/\\r$/, "") }',
	'state == 0 {',
	'  if ($0 ~ /^Archive:/) next',
	'  if ($0 ~ /^[[:space:]]*Length[[:space:]]+Date[[:space:]]+Time[[:space:]]+Name[[:space:]]*$/) next',
	'  if ($0 ~ /^[[:space:]]*[-]+([[:space:]]+[-]+)+[[:space:]]*$/) { state = 1; next }',
	'  if ($0 ~ /^[[:space:]]*$/) next',
	'  bad = 1; exit 1',
	'}',
	'state == 1 {',
	'  if ($0 ~ /^[[:space:]]*[-]+([[:space:]]+[-]+)+[[:space:]]*$/) { state = 2; next }',
	'  if (!match($0, /^[[:space:]]*[0-9]+[[:space:]]+[0-9]+[-\\/][0-9]+[-\\/][0-9]+[[:space:]]+[0-9]+:[0-9]+[[:space:]]+/)) { bad = 1; exit 1 }',
	'  head = substr($0, 1, RLENGTH)',
	'  rawname = substr($0, RLENGTH + 1)',
	'  if (rawname ~ /[\\001-\\037\\177]/) { bad = 1; exit 1 }',
	'  name = rawname; sub(/[[:space:]]+$/, "", name)',
	'  if (name == "" || name ~ /^\\// || name ~ /\\\\/) { bad = 1; exit 1 }',
	'  n = split(name, parts, "/")',
	'  for (i = 1; i <= n; i++) { if (parts[i] == "..") { bad = 1; exit 1 } }',
	'  match(head, /[0-9]+/)',
	'  szs = substr(head, RSTART, RLENGTH)',
	'  if (length(szs) > 9) { bad = 1; exit 1 }',
	'  total += szs + 0',
	'  if (total > max) { bad = 1; exit 1 }',
	'  count++',
	'  next',
	'}',
	'state == 2 {',
	'  if ($0 ~ /^[[:space:]]*[0-9]+[[:space:]]+[0-9]+[[:space:]]+files?[[:space:]]*$/ || $0 ~ /^[[:space:]]*$/) next',
	'  bad = 1; exit 1',
	'}',
	'END { if (bad || state != 2 || count == 0) exit 1 }'
].join('\n');

/** Step 2: validate archive listing (paths, control chars, total size), extract into a fresh temp folder, reject symlinks, then list files and print manifest.json. */
export function extractCommand (zip: string, tool: 'unzip' | 'busybox'): string {
	const W = THEME_WORK;
	const L = '/tmp/hearth-theme-list.$$';
	const safeTool = tool === 'busybox' ? 'busybox' : 'unzip';
	return `Z=${q(zip)}; T=${safeTool}; W=${W}; L="${L}"; rm -rf "$W" "$L"; mkdir -p "$W" || exit 0; `
		+ `${UNZIP('-l "$Z" > "$L" 2>&1')}; LRC=$?; `
		+ `if [ "$LRC" -ne 0 ]; then rm -f "$L"; echo "@@RC 1"; echo "@@END"; exit 0; fi; `
		+ `awk ${q(VALIDATE_LISTING_AWK)} "$L"; ARC=$?; rm -f "$L"; `
		+ `if [ "$ARC" -ne 0 ]; then rm -rf "$W"; echo "@@RC 1"; echo "@@END"; exit 0; fi; `
		+ `if [ "$T" = unzip ] && unzip -Z -l "$Z" 2>/dev/null | grep -q '^l'; then rm -rf "$W"; echo "@@RC 1"; echo "@@END"; exit 0; fi; `
		+ `${UNZIP('-o -q "$Z" -d "$W" >/dev/null 2>&1')}; URC=$?; `
		+ `DKB=$(du -sk "$W" 2>/dev/null | awk '{print $1}'); case "$DKB" in ''|*[!0-9]*) DKB=0 ;; esac; `
		+ `if [ "$URC" -ne 0 ] || [ -n "$(find "$W" -type l 2>/dev/null)" ] || [ "$DKB" -gt ${Math.ceil(MAX_TOTAL_BYTES / 1024)} ]; then rm -rf "$W"; echo "@@RC 1"; echo "@@END"; exit 0; fi; `
		+ `echo "@@RC 0"; cd "$W" || exit 0; `
		+ `find . -type f | while IFS= read -r f; do echo "@@F $(wc -c < "$f") $f"; done; echo "@@MANIFEST"; head -c ${MANIFEST_READ + 1} manifest.json 2>/dev/null; echo; echo "@@END"`;
}

export interface Extracted {
	ok: boolean;
	files: Record<string, number>;
	manifest: string;
}

export function parseExtract (out: string): Extracted {
	const rc = /@@RC (\d+)/.exec(out);
	const files: Record<string, number> = {};
	const head = out.slice(0, Math.max(0, out.indexOf('@@MANIFEST')) || out.length);
	for (const l of head.split('\n')) {
		const m = /^@@F\s+(\d+) \.\/(.+?)\s*$/.exec(l.replace(/\r$/, ''));
		if (m) files[m[2]] = parseInt(m[1], 10);
	}
	const a = out.indexOf('@@MANIFEST\n');
	const b = out.lastIndexOf('\n@@END');
	const manifest = a === -1 ? '' : out.slice(a + '@@MANIFEST\n'.length, b === -1 || b < a ? out.length : b);
	return {ok: !!rc && rc[1] === '0' && out.indexOf('@@END') !== -1, files, manifest};
}

/** Step 3 (the theme is valid): keep the extracted files where they survive a restart, replacing the earlier theme. */
export const STORE_COMMAND = `mkdir -p ${THEME_STORE} && [ -z "$(find ${THEME_WORK} -type l 2>/dev/null)" ] && rm -rf ${THEME_STORE}/current && cp -PR ${THEME_WORK} ${THEME_STORE}/current && rm -rf ${THEME_WORK} && test -f ${THEME_STORE}/current/manifest.json && echo stored`;
export const slugOk = (s: string): boolean => /^[a-z0-9-]{1,40}$/.test(s);
/** P81: keep the loaded theme's files as a saved theme / bring a saved theme back as the loaded one / drop the loaded one. */
export const saveCommand = (slug: string): string => !slugOk(slug) ? 'exit 1'
	: `S=${THEME_STORE}; mkdir -p $S/saved && rm -rf $S/saved/${slug} && cp -PR $S/current $S/saved/${slug} && test -f $S/saved/${slug}/manifest.json && echo saved`;
export const activateCommand = (slug: string): string => !slugOk(slug) ? 'exit 1'
	: `S=${THEME_STORE}; test -f $S/saved/${slug}/manifest.json && rm -rf $S/current && cp -PR $S/saved/${slug} $S/current && test -f $S/current/manifest.json && echo stored`;
export const deleteSavedCommand = (slug: string): string => !slugOk(slug) ? 'exit 1' : `rm -rf ${THEME_STORE}/saved/${slug}; echo deleted`;
export const MAKE_FOLDER_COMMAND = `mkdir -p ${THEME_FOLDER} 2>/dev/null; echo made`;
export const REMOVE_COMMAND = `rm -rf ${THEME_STORE}/current; echo removed`;
export const CLEAN_COMMAND = `rm -rf ${THEME_WORK}`;

/** What a theme holds, in words (for the pop-up after loading). */
export function themeSummary (t: ThemeData): string {
	const parts: string[] = [];
	if (t.colors && Object.keys(t.colors).length) parts.push('colours');
	if (t.fonts && ((t.fonts.files && t.fonts.files.length) || t.fonts.widget || t.fonts.names)) parts.push(t.fonts.files && t.fonts.files.length ? `${t.fonts.files.length} fonts` : 'fonts');
	if (t.iconStyle && Object.keys(t.iconStyle).length) parts.push('icon style');
	if (t.wallpaper && (t.wallpaper.file || t.wallpaper.folder)) parts.push(t.wallpaper.folder ? 'wallpaper slideshow' : 'wallpaper');
	if (t.icons && t.icons.length) parts.push(`${t.icons.length} icons`);
	if (t.apps && t.apps.length) parts.push(`${t.apps.length} apps`);
	if (t.cities && t.cities.length) parts.push(`${t.cities.length} cities`);
	return parts.length ? parts.join(', ') : 'no parts (the theme changes nothing)';
}
