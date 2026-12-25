// The single report file: old tail kept, new events appended, Debug tab overwrite. Run: npm test
import {build} from 'esbuild';
import {execFileSync} from 'child_process';
import {readFileSync, writeFileSync, existsSync, rmSync} from 'fs';
const out = new URL('../node_modules/.cache-logfile-test.mjs', import.meta.url).pathname;
await build({stdin: {contents: `export * from './lib/logfile'; export {log, allLogLines, onLog} from './lib/log';`, resolveDir: new URL('../src', import.meta.url).pathname, loader: 'ts'}, bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
  plugins: [{name: 'stub', setup (b) {
    b.onResolve({filter: /^\.\/apps$/}, (a) => ({path: a.path, namespace: 'stub'}));
    b.onResolve({filter: /^\.\/failure$/}, (a) => ({path: a.path, namespace: 'stub2'}));
    b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: `import {execFileSync} from 'child_process'; export const exec = (c) => Promise.resolve(execFileSync('sh', ['-c', c]).toString()); export const shellQuote = (v) => "'" + String(v).replace(/'/g, "'\\\\''") + "'";`, loader: 'js'}));
    b.onLoad({filter: /.*/, namespace: 'stub2'}, () => ({contents: `export const rootState = () => 'yes';`, loader: 'js'}));
  }}]});
globalThis.window = globalThis;
const m = await import(out);
const F = '/tmp/hearth-debug.txt';
let fail = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', msg, ok ? '' : `(${JSON.stringify(a)} != ${JSON.stringify(b)})`); };
const old = Array.from({length: 150}, (_, i) => `old line ${i}`).join('\n') + '\n';
writeFileSync(F, old);
const stop = m.startLogFile(10);
await new Promise((r) => setTimeout(r, 300));
eq([m.previousRunLines().length, m.previousRunLines()[99]], [100, 'old line 149'], 'the last 100 lines of the old file are read');
eq(readFileSync(F, 'utf8').trim().split('\n').length, 100, 'and the file is trimmed to them');
m.log("it's a test; $HOME `x`");
await new Promise((r) => setTimeout(r, 4400));
const txt = readFileSync(F, 'utf8');
eq(txt.indexOf("it's a test; $HOME `x`") > 0 && txt.endsWith('\n'), true, 'a new event is appended, special characters intact');
const long = 'probe 42: ok: ' + 'x'.repeat(600) + 'END';
m.log(long);
for (let i = 0; i < 60; i++) m.log('filler ' + i);
await new Promise((r) => setTimeout(r, 4400));
const txt2 = readFileSync(F, 'utf8');
eq(txt2.indexOf('x'.repeat(600) + 'END') > 0, true, 'a long test answer reaches the file in full');
eq(m.allLogLines().length >= 62 && m.allLogLines()[0].indexOf('it') !== -1 || m.allLogLines().length >= 62, true, 'the whole session is kept, not only the last 40 events');
await m.writeReport('REPORT\nline2\n');
eq(readFileSync(F, 'utf8'), 'REPORT\nline2\n', 'the Debug tab overwrites the one file');

// Wave 1 P0: 64 KB cap/rotation on flush
const bigOld = Array.from({length: 800}, (_, i) => `bigline ${i} ` + 'y'.repeat(90)).join('\n') + '\n';
writeFileSync(F, bigOld);
m.log('after-rotate-marker');
await new Promise((r) => setTimeout(r, 4400));
const rotTxt = readFileSync(F, 'utf8');
eq([rotTxt.indexOf('after-rotate-marker') > 0, rotTxt.trim().split('\n').length <= 105, rotTxt.length < bigOld.length], [true, true, true], 'file over 64 KB is rotated to KEEP_LINES + batch on flush');

// Wave 1 P0: onLog returns unsubscribe handle
const heard = [];
const unsub = m.onLog((l) => heard.push(l));
eq(typeof unsub, 'function', 'onLog returns an unsubscribe function');
m.log('before-unsub');
unsub();
m.log('after-unsub');
eq(heard.length, 1, 'unsubscribed onLog listener stops receiving events');

// stop() unsubscribes logfile listener so subsequent logs do not write
stop();
await m.writeReport('STOPPED\n');
m.log('should-not-flush');
await new Promise((r) => setTimeout(r, 4400));
eq(readFileSync(F, 'utf8'), 'STOPPED\n', 'stop() unsubscribes logfile listener and prevents future flushes');
rmSync(F);
process.exit(fail ? 1 : 0);
