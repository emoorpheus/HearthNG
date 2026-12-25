// Security and Chrome 53 compatibility regression tests for Wave 1 (1D).   Run: npm test
import {build} from 'esbuild';
import {execFileSync, execSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

let fail = 0;
const eq = (a, b, m) => {
	const ok = JSON.stringify(a) === JSON.stringify(b);
	if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); }
	else console.log('ok  ', m);
};
const cache = (name) => new URL(`../node_modules/.cache-sec-${name}.mjs`, import.meta.url).pathname;
const rawPlugin = {name: 'raw', setup (b) {
	b.onResolve({filter: /\?raw$/}, (a) => ({path: join(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw-file'}));
	b.onLoad({filter: /.*/, namespace: 'raw-file'}, (a) => ({contents: readFileSync(a.path, 'utf8'), loader: 'text'}));
}};
const globBanner = {define: {'import.meta.glob': '__glob'}, banner: {js: 'const __glob = () => ({});'}};
const bundle = async (entry, name, plugins = []) => {
	const out = cache(name);
	await build({entryPoints: [new URL(`../${entry}`, import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error', plugins: [rawPlugin, ...plugins], ...globBanner});
	return import(out);
};
const stubPlugin = (map) => ({
	name: 'stub-map',
	setup (b) {
		for (const [filter, contents] of Object.entries(map)) {
			const re = new RegExp(filter);
			b.onResolve({filter: re}, (args) => ({path: args.path, namespace: 'stub:' + filter}));
			b.onLoad({filter: /.*/, namespace: 'stub:' + filter}, () => ({contents, loader: 'js'}));
		}
	}
});
const appsStubRealQuote = `
export let calls = [];
export let handler = () => Promise.resolve('');
export const setHandler = (fn) => { handler = fn; calls = []; };
export const shellQuote = (v) => "'" + String(v).replace(/'/g, "'\\\\''") + "'";
export const exec = (cmd, ms) => { calls.push({cmd, ms}); return handler(cmd, ms); };
`;

const dir = mkdtempSync(join(tmpdir(), 'hearth-sec-'));
const bin = join(dir, 'bin');
mkdirSync(bin);

// ---- 1. Whitespace-tolerant JSON matching ----
{
	// homekeycore OPEN_SCRIPT_TEXT
	const hk = await bundle('src/lib/homekeycore.ts', 'homekeycore');
	const luna = join(bin, 'luna-send');
	const callsFile = join(dir, 'hk-calls');
	const keepLog = join(dir, 'hk-keep.log');
	writeFileSync(luna, `#!/bin/sh
echo "$*" >> '${callsFile}'
case "$*" in
  *running*) printf '{\\n    "running": [\\n        {\\n            "id" : "com.hearthng.launcher",\\n            "processid" : "4242"\\n        }\\n    ]\\n}\\n' ;;
esac
`);
	chmodSync(luna, 0o755);
	const fakeUptime = join(dir, 'uptime');
	writeFileSync(fakeUptime, '123.4 1\n');
	const script = hk.OPEN_SCRIPT_TEXT.replace('/tmp/hearth-keep.log', keepLog).replace('/proc/uptime', fakeUptime);
	const sf = join(dir, 'open.sh');
	writeFileSync(sf, script);
	execFileSync('/bin/sh', [sf], {env: {PATH: `${bin}:/usr/bin:/bin`}});
	const hkCalls = readFileSync(callsFile, 'utf8');
	const hkLog = readFileSync(keepLog, 'utf8');
	eq(hkCalls.includes('keepAlive'), false, 'homekeycore OPEN_SCRIPT_TEXT matches spaced JSON id and uses plain launch');
	eq(hkLog.includes('4242'), true, 'homekeycore OPEN_SCRIPT_TEXT extracts spaced JSON processid');

	// uninstall.ts
	const un = await bundle('src/lib/uninstall.ts', 'uninstall', [stubPlugin({'^\\.\\/apps$': appsStubRealQuote})]);
	const unCalls = join(dir, 'un-calls');
	const unLog = join(dir, 'un.log');
	const unState = join(dir, 'un-state');
	writeFileSync(unState, '1');
	writeFileSync(luna, `#!/bin/sh
case "$*" in
  *getAppInfo*) if [ -f '${unState}' ]; then printf '{ "returnValue" : true, "appInfo" : {} }\\n'; else printf '{ "returnValue" : false }\\n'; fi ;;
  *dev/remove*) echo "dev" >> '${unCalls}'; rm -f '${unState}'; printf '{ "returnValue" : true }\\n' ;;
esac
`);
	chmodSync(luna, 0o755);
	const unCmd = un.uninstallCommand('org.example.app').split('/tmp/launcher-uninstall.log').join(unLog).split('sleep 2').join('sleep 0');
	const unOut = execSync(unCmd, {shell: '/bin/sh', env: {PATH: `${bin}:/usr/bin:/bin`}, encoding: 'utf8'});
	eq([un.parseUninstall(unOut), existsSync(unCalls) ? readFileSync(unCalls, 'utf8').trim() : ''], ['removed', 'dev'], 'uninstallCommand matches pretty-printed returnValue : true');

	// system.ts CLOSE_HOME_COMMAND
	const sys = await bundle('src/lib/system.ts', 'system', [stubPlugin({
		'^\\.\\/apps$': appsStubRealQuote,
		'^\\.\\/luna$': 'export const isWebOS = () => true;'
	})]);
	writeFileSync(luna, `#!/bin/sh\nprintf '{\\n  "appId" : "com.webos.app.home",\\n  "returnValue" : true\\n}\\n'\n`);
	chmodSync(luna, 0o755);
	const chOut = execSync(sys.CLOSE_HOME_COMMAND, {shell: '/bin/sh', env: {PATH: `${bin}:/usr/bin:/bin`}, encoding: 'utf8'}).trim();
	eq(chOut, 'skipped', 'CLOSE_HOME_COMMAND skips when getForegroundAppInfo JSON is pretty-printed');

	// poweroncmd.ts MISSING_CHECK
	const po = await bundle('src/lib/poweroncmd.ts', 'poweroncmd');
	const poRoot = join(dir, 'po');
	mkdirSync(join(poRoot, 'prefs'), {recursive: true});
	mkdirSync(join(poRoot, 'etc'), {recursive: true});
	mkdirSync(join(poRoot, 'dir'), {recursive: true});
	writeFileSync(join(poRoot, 'bootd'), `ELF ${poRoot}/prefs/bootd.json`);
	writeFileSync(join(poRoot, 'etc', 'bootd.json'), '{"common":{"firstAppByPowerOnReason":{"remoteKey":"{LAST_APP}"}}}');
	writeFileSync(join(poRoot, 'prefs', 'bootd.json'), '{\n  "common": {\n    "firstAppByPowerOnReason": {\n      "remoteKey" : "gone.app"\n    }\n  }\n}\n');
	writeFileSync(join(poRoot, 'loaded'), 'stock\n');
	writeFileSync(luna, `#!/bin/sh\nprintf '{ "returnValue" : true, "exist" : false }\\n'\n`);
	chmodSync(luna, 0o755);
	const poCmd = po.STATUS_COMMAND
		.split(po.POWER_ON_DIR).join(join(poRoot, 'dir'))
		.split(po.OVERRIDE_FILE).join(join(poRoot, 'prefs', 'bootd.json'))
		.split(po.BOOTD_FILE).join(join(poRoot, 'etc', 'bootd.json'))
		.split(po.BOOTD_BIN).join(join(poRoot, 'bootd'))
		.split(po.LOADED_FILE).join(join(poRoot, 'loaded'));
	const poStatus = po.parseStatus(execSync(poCmd, {shell: '/bin/sh', env: {PATH: `${bin}:/usr/bin:/bin`}, encoding: 'utf8'}));
	eq(poStatus && poStatus.missing, ['gone.app'], 'poweroncmd MISSING_CHECK matches pretty-printed remoteKey and exist : false');

	// system.ts writeHomeSetting aborts on GET_HOME_COMMAND failure or null parseDefaultApps
	// re-import stub via dedicated helper plugin so we can control exec
	const sysCtrlOut = cache('sysctrl');
	await build({
		entryPoints: [new URL('../src/lib/system.ts', import.meta.url).pathname],
		bundle: true, format: 'esm', outfile: sysCtrlOut, platform: 'node', logLevel: 'error',
		plugins: [stubPlugin({
			'^\\.\\/apps$': 'export const exec = (c, m) => globalThis.__sysExec(c, m);',
			'^\\.\\/luna$': 'export const isWebOS = () => true;'
		})]
	});
	const sysCtrl = await import(sysCtrlOut);
	let sysCalls = [];
	globalThis.__sysExec = (c) => { sysCalls.push(c); return Promise.reject(new Error('timeout')); };
	let rej1 = false;
	await sysCtrl.writeHomeSetting('com.hearthng.launcher').catch(() => { rej1 = true; });
	eq([rej1, sysCalls.length], [true, 1], 'writeHomeSetting rejects and never writes when GET_HOME_COMMAND fails');

	sysCalls = [];
	globalThis.__sysExec = (c) => { sysCalls.push(c); return Promise.resolve('{"returnValue": false}'); };
	let rej2 = false;
	await sysCtrl.writeHomeSetting('com.hearthng.launcher').catch(() => { rej2 = true; });
	eq([rej2, sysCalls.length], [true, 1], 'writeHomeSetting rejects and never writes when parseDefaultApps returns null');

	sysCalls = [];
	globalThis.__sysExec = (c) => { sysCalls.push(c); return Promise.resolve('{"settings":{"defaultApps":{"home":"com.webos.app.home","MembershipApp":"com.webos.app.overlaymembership"}}}'); };
	await sysCtrl.writeHomeSetting('com.hearthng.launcher');
	eq([sysCalls.length, sysCalls[1].includes('"MembershipApp":"com.webos.app.overlaymembership"')], [2, true], 'writeHomeSetting preserves sibling defaultApps when read succeeds');
}

// ---- 2. Root shell injection hardening ----
{
	const pwn = join(dir, 'pwn');
	const evilJson = JSON.stringify({
		appId: 'evil.app',
		pigImage: 'evil',
		mvpdIcon: 'evil',
		label: 'Evil',
		description: `safe'; touch '${pwn}'; echo $(touch '${pwn}')`
	});
	globalThis.__mockI18n = evilJson;
	const i18nStub = 'export const t = () => globalThis.__mockI18n;';
	const tv = await bundle('src/lib/tvinput.ts', 'tvinput-inj', [stubPlugin({
		'^\\.\\/apps$': appsStubRealQuote,
		'^\\.\\.\\/i18n$': i18nStub
	})]);
	const fakePub = join(bin, 'luna-send-pub');
	const tvArgs = join(dir, 'tv-args');
	writeFileSync(fakePub, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${tvArgs}'\necho '{"returnValue":true}'\n`);
	chmodSync(fakePub, 0o755);
	const addCmd = tv.addInputCommand();
	execSync(addCmd, {shell: '/bin/sh', env: {PATH: `${bin}:/usr/bin:/bin`}});
	eq(existsSync(pwn), false, 'tvinput blocks shell injection from localized description');
	const firstCall = existsSync(tvArgs) ? readFileSync(tvArgs, 'utf8').split('\n')[0] : '';
	eq(firstCall.includes('"appId":"com.hearthng.launcher"') && firstCall.includes('"pigImage":""') && firstCall.includes('"mvpdIcon":""') && firstCall.includes('"label":"HearthNG"'), true, 'tvinput forces appId/pigImage/mvpdIcon/label from code, ignoring translated overrides');

	globalThis.__mockI18n = '{not valid json';
	const fbCmd = tv.addInputCommand();
	eq(fbCmd.includes('HearthNG home screen') && fbCmd.includes('"appId":"com.hearthng.launcher"'), true, 'tvinput falls back to default description on corrupt JSON');

	// bootguardsh.ts
	globalThis.__mockI18n = evilJson;
	const bg = await bundle('src/lib/bootguardsh.ts', 'bootguard-inj', [stubPlugin({'^\\.\\.\\/i18n$': i18nStub})]);
	const steps = bg.installSteps('#!/bin/sh\n', {input: true, powerOn: false, tries: 0, reverted: false});
	const inputStep = steps.find((s) => s.name === 'write input.json');
	const b64 = /echo '([^']+)' \| base64 -d/.exec(inputStep.command)[1];
	const parsedInput = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
	eq([parsedInput.appId, parsedInput.pigImage, parsedInput.mvpdIcon, parsedInput.label], ['com.hearthng.launcher', '', '', 'HearthNG'], 'bootguardsh input.json ignores translated overrides');

	globalThis.__mockI18n = 'broken';
	const steps2 = bg.installSteps('#!/bin/sh\n', {input: true, powerOn: false, tries: 0, reverted: false});
	const b642 = /echo '([^']+)' \| base64 -d/.exec(steps2.find((s) => s.name === 'write input.json').command)[1];
	eq(JSON.parse(Buffer.from(b642, 'base64').toString('utf8')).description, 'HearthNG home screen', 'bootguardsh falls back to default description on corrupt JSON');

	// homehook.ts
	let hhCalls = [];
	globalThis.__hhExec = (cmd) => { hhCalls.push(cmd); return Promise.resolve(''); };
	const hh = await bundle('src/lib/homehook.ts', 'homehook-inj', [stubPlugin({
		'^\\.\\/apps$': 'export const exec = (c) => globalThis.__hhExec(c); export const shellQuote = (v) => "\'" + String(v).replace(/\'/g, "\'\\\\\'\'") + "\'";',
		'^\\.\\/luna$': 'export const isWebOS = () => true;'
	})]);
	hh.markOpeningApp("evil'; touch /tmp/pwn; '");
	eq(hhCalls.length, 0, 'markOpeningApp rejects invalid appId without calling exec');
	hh.markOpeningApp('com.example.app');
	eq(hhCalls.length === 1 && hhCalls[0].includes("'com.example.app'"), true, 'markOpeningApp accepts valid appId and shell-quotes it');
	hhCalls = [];
	hh.markAliveSoon('hello', true);
	eq(hhCalls.length === 1 && hhCalls[0].includes('/proc/self/fd/*') && hhCalls[0].includes('>/dev/null 2>&1 </dev/null'), true, 'markAliveSoon closes inherited fds and detaches stdio');
}

// ---- 3. Strict TLS in updates.ts, timeouts/fdclean in probeinstallcmd.ts, retry in install.ts ----
{
	const wn = await bundle('src/lib/weathernet.ts', 'weathernet-sec', [stubPlugin({'^\\.\\/apps$': appsStubRealQuote})]);
	const strict = wn.shellFetchStrictCommand('https://raw.githubusercontent.com/emoorpheus/HearthNG/main/repo/updates.json');
	eq(/(^|\s)(-k|-sk|--no-check-certificate)(\s|$)/.test(strict), false, 'shellFetchStrictCommand never passes -k, -sk, or --no-check-certificate');
	let badUrlThrew = false;
	try { wn.shellFetchStrictCommand("https://x.test/';id"); } catch { badUrlThrew = true; }
	eq(badUrlThrew, true, 'shellFetchStrictCommand rejects unsafe URL');

	// updates.ts end-to-end with failing XHR and rooted TV
	const updCalls = [];
	globalThis.__updExec = (cmd) => { updCalls.push(cmd); return Promise.resolve('{"format":1,"versions":[]}'); };
	const origXhr = globalThis.XMLHttpRequest;
	globalThis.XMLHttpRequest = class {
		open () {}
		send () { setTimeout(() => this.onerror && this.onerror(), 0); }
	};
	const upd = await bundle('src/lib/updates.ts', 'updates-sec', [stubPlugin({
		'^\\.\\/apps$': 'export const exec = (c) => globalThis.__updExec(c);',
		'^\\.\\/failure$': 'export const rootState = () => "yes";'
	})]);
	const res = await upd.checkUpdates();
	globalThis.XMLHttpRequest = origXhr;
	eq(res.ok, true, 'checkUpdates succeeds via strict shell fallback');
	eq(updCalls.length === 1 && !/(^|\s)(-k|-sk|--no-check-certificate)(\s|$)/.test(updCalls[0]), true, 'updates.ts never passes -k, -sk, or --no-check-certificate');

	// probeinstallcmd.ts timeouts and fdclean
	const pi = await bundle('src/lib/probeinstallcmd.ts', 'probeinstall-sec');
	const t = {url: 'https://github.com/emoorpheus/HearthNG/releases/download/v1.0.5/com.hearthng.launcher_1.0.5_all.ipk', sha: 'a'.repeat(64), version: '1.0.5'};
	const sc = pi.installScript(t);
	eq(sc.includes('-T 15') && sc.includes('--connect-timeout 10') && sc.includes('--max-time 60'), true, 'probeinstallcmd sets wget/curl download timeouts');
	eq(/(^|\s)(-k|-sk|--no-check-certificate)(\s|$)/.test(sc), false, 'probeinstallcmd never disables TLS verification');
	const ln = pi.installLaunch(t);
	eq(ln.includes('/proc/self/fd/*') && ln.includes('>/dev/null 2>&1 </dev/null'), true, 'probeinstallcmd installLaunch uses fdclean and detached redirects');

	// install.ts poll tolerates up to 2 consecutive transient exec errors
	const origWin = globalThis.window;
	globalThis.window = {setTimeout: (fn) => setTimeout(fn, 0)};
	let seq = [];
	globalThis.__instExec = (cmd) => {
		const next = seq.shift();
		return next instanceof Error ? Promise.reject(next) : Promise.resolve(next || '');
	};
	const inst = await bundle('src/lib/install.ts', 'install-sec', [stubPlugin({
		'^\\.\\/apps$': 'export const exec = (c) => globalThis.__instExec(c);'
	})]);
	const entry = {version: '1.0.5', date: '', summary: [], ipkUrl: t.url, sha256: t.sha, size: 100};
	const endedLog = '10:00:00 up=900 start target=1.0.5\n10:00:01 up=901 installed appinfo "version": "1.0.5"\n10:00:02 up=902 end\n@@size 100\n';
	seq = ['started', new Error('t1'), new Error('t2'), endedLog];
	const okOut = await inst.installUpdate(entry);
	eq(okOut.ok, true, 'install.ts tolerates 2 consecutive transient exec errors');
	seq = ['started', new Error('t1'), new Error('t2'), new Error('t3')];
	const failOut = await inst.installUpdate(entry);
	eq(failOut.ok, false, 'install.ts fails on 3 consecutive exec errors');
	globalThis.window = origWin;
}

// ---- 4. undoallcmd.ts /proc/mounts check & explicit deletion list ----
{
	const ua = await bundle('src/lib/undoallcmd.ts', 'undoall-sec');
	const script = ua.undoScript([]);
	eq(/rm -f \/var\/lib\/webosbrew\/init\.d\/\*-launcher-\*/.test(script), false, 'undoallcmd has no wildcard init.d deletion');
	eq(/rm -rf \/media\/developer\/launcher-\*/.test(script), false, 'undoallcmd has no wildcard launcher-* folder deletion');
	eq(script.includes('/var/lib/webosbrew/init.d/inputhook'), false, 'undoallcmd does not remove separate inputhook link');
	const expectedLinks = [
		'44-launcher-bootguard', '45-launcher-poweron', '46-launcher-homeapp', '46-launcher-samprobe',
		'47-launcher-remap', '47-launcher-takeover', '48-launcher-homehook', '49-launcher-homekey',
		'49-launcher-screensaver', '50-launcher-preload', '51-launcher-keepready'
	];
	const expectedFolders = [
		'launcher-bootguard', 'launcher-homeapp', 'launcher-homehook', 'launcher-homekey', 'launcher-keepready',
		'launcher-poweron', 'launcher-preload', 'launcher-remap', 'launcher-samprobe', 'launcher-screensaver',
		'launcher-standin', 'launcher-takeover', 'launcher-takeover-last.log', 'launcher-theme'
	];
	eq(expectedLinks.every((n) => script.includes(`/var/lib/webosbrew/init.d/${n}`)), true, 'undoallcmd explicitly names all 11 init.d links');
	eq(expectedFolders.every((n) => script.includes(`/media/developer/${n}`)), true, 'undoallcmd explicitly names all 14 launcher-* entries');

	// extract the left-over links and folders step and test against fake /proc/mounts
	const line = script.split('\n').find((l) => l.includes('skipped: a Hearth folder is still mounted'));
	const inner = line.slice(line.indexOf('( ') + 2, line.indexOf(' ) >>'));
	const testMount = (mountsContent) => {
		const mf = join(dir, 'mounts');
		writeFileSync(mf, mountsContent);
		const safeCmd = inner.replace(/\/proc\/mounts/g, mf).replace(/rm -f [^;]+; rm -rf [^;]+/, 'echo DELETED');
		return execSync(safeCmd, {shell: '/bin/sh', encoding: 'utf8'}).trim();
	};
	eq(testMount('/dev/root / ext4 rw 0 0\n'), 'DELETED', 'mount check allows cleanup when nothing is mounted');
	eq(testMount('/dev/sda1 /media/usb ext4 rw,comment=launcher-test 0 0\n'), 'DELETED', 'mount check ignores unrelated launcher- text in options');
	eq(testMount('tmpfs /usr/palm/applications/com.webos.app.home/qml tmpfs rw 0 0\n'), 'skipped: a Hearth folder is still mounted', 'mount check skips when com.webos.app.home bind mount exists');
	eq(testMount('tmpfs /usr/palm/applications/com.webos.app.screensaver tmpfs rw 0 0\n'), 'skipped: a Hearth folder is still mounted', 'mount check skips when screensaver bind mount exists');
	eq(testMount('tmpfs /etc/palm/memorymanager tmpfs rw 0 0\n'), 'skipped: a Hearth folder is still mounted', 'mount check skips when memorymanager bind mount exists');
	eq(testMount('/media/developer/launcher-takeover/shim /tmp/other none bind 0 0\n'), 'skipped: a Hearth folder is still mounted', 'mount check skips when mount source is under /media/developer/launcher-');
}

// ---- 5. probemappercmd.ts Luna URI ----
{
	const pm = await bundle('src/lib/probemappercmd.ts', 'probemapper-sec');
	eq(pm.REC_TEXT.includes('luna://com.webos.applicationManager/getForegroundAppInfo'), true, 'probemappercmd uses luna://com.webos.applicationManager/getForegroundAppInfo');
	eq(pm.REC_TEXT.includes('service.applicationmanager'), false, 'probemappercmd has no service.applicationmanager typo');
}

// ---- 6. Chrome 53 compatibility ----
{
	const exitSrc = readFileSync(new URL('../src/lib/exitkey.ts', import.meta.url).pathname, 'utf8');
	eq(/Object\.values\b/.test(exitSrc), false, 'exitkey.ts does not use Object.values (Chrome 53)');

	const cssRaw = readFileSync(new URL('../src/theme/global.css', import.meta.url).pathname, 'utf8');
	const cssTop = cssRaw.slice(0, cssRaw.indexOf('* { box-sizing: border-box; }'));
	const rangeMatches = [...cssTop.matchAll(/font-weight:\s*(\d{3}\s+\d{3})\s*;/g)];
	const multiOk = rangeMatches.length === 13 && rangeMatches.every((m) => {
		const before = cssTop.slice(Math.max(0, m.index - 40), m.index);
		return /font-weight:\s*\d{3}\s*;\s*$/.test(before);
	});
	eq(multiOk, true, 'all 13 variable @font-face rules in global.css lines 1-59 have single-value font-weight fallback');
}

rmSync(dir, {recursive: true, force: true});
if (fail) { console.log(`${fail} FAILED`); process.exit(1); }
console.log('all ok');
