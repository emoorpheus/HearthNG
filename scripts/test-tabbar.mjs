// Tests for the Settings tab bar fit & edge-visibility helpers (src/lib/tabbar.ts) and full-width tab window styling.   Run: npm test
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
const out = new URL('../node_modules/.cache-tabbar-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/tabbar.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const {computeTabShift, tabVisibilities} = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

// Standard 7 Russian tabs total ~1450 px: all 7 fit inside full-width room (~1800 px), while old PANEL_W (~1304 px) clipped System.
const ruSpans = [
	{left: 0, width: 410},
	{left: 420, width: 165},
	{left: 595, width: 95},
	{left: 700, width: 140},
	{left: 850, width: 105},
	{left: 965, width: 165},
	{left: 1140, width: 155}
];
eq(computeTabShift(ruSpans, 0, 1800, 0), 0, 'all tabs fit in full-width tab bar: zero shift');
eq(tabVisibilities(ruSpans, 0, 1800), ['whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole'], 'every standard Russian tab is whole when tab bar uses full width');

// When extra tabs (e.g. Debug + Tests) overflow room, partially overlapping edge tabs stay 'partial' (show start or end) rather than disappearing.
const nineSpans = [
	...ruSpans,
	{left: 1305, width: 160},
	{left: 1475, width: 140}
];
// Use room = 1350 to simulate overflow: tab 7 starts at 1305 and ends at 1465 (overlaps right edge -> 'partial' showing start), tab 8 is off-screen right -> 'hidden'.
eq(computeTabShift(nineSpans, 0, 1350, 0), 0, 'active tab 0 keeps shift at 0');
eq(tabVisibilities(nineSpans, 0, 1350), ['whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'partial', 'hidden'], 'overflowed right edge tab stays partial (shows beginning), off-screen right is hidden');

// Selecting the last tab (8, ends at 1615) shifts to 1615 - 1350 = 265: tab 0 starts at 0 and ends at 410 (> 265), so it shows 'partial' (end of label) on the left edge!
const shiftEnd = computeTabShift(nineSpans, 8, 1350, 0);
eq(shiftEnd, 265, 'navigating to last tab shifts right edge cleanly into view');
eq(tabVisibilities(nineSpans, shiftEnd, 1350), ['partial', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole'], 'left edge tab shows partial (end of label) while all right tabs fit whole');

// Navigating back to tab 7 (left 1305 >= 265, right 1465 > 1350) keeps shift 265; moving to tab 1 (right <= 1350) or tab 0 resets to 0 cleanly.
eq(computeTabShift(nineSpans, 7, 1350, shiftEnd), shiftEnd, 'focusing an already whole tab does not jump the strip');
eq(computeTabShift(nineSpans, 1, 1350, shiftEnd), 0, 'returning to an early tab that fits from 0 restores full start of strip');
eq(computeTabShift(nineSpans, 0, 1350, shiftEnd), 0, 'returning to tab 0 resets shift to 0');

// Layout source checks: Settings.tsx must not cap settings__tabwin to PANEL_W.
const settingsSrc = readFileSync(new URL('../src/screens/Settings.tsx', import.meta.url), 'utf8');
const tabwinMatch = settingsSrc.match(/<div[^>]*class="settings__tabwin"[^>]*>/);
eq(!!tabwinMatch && !/PANEL_W/.test(tabwinMatch[0]), true, 'Settings.tsx tab window spans full settings width (not capped to PANEL_W)');

console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
