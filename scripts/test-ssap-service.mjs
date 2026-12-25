// Tests for services/com.hearthng.launcher.ssap/service.js (keeping race, ws buffer cap, sendText stub, evdev fd guards).
import {readFileSync} from 'fs';
import vm from 'vm';
import {EventEmitter} from 'events';
import crypto from 'crypto';

const src = readFileSync(new URL('../services/com.hearthng.launcher.ssap/service.js', import.meta.url), 'utf8');
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

eq(/=>|\blet |\bconst |`/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false, 'service.js is ES5 (old webOS runs Node 0.12)');

function loadService (opts = {}) {
  const handlers = {};
  const created = [];
  const completed = [];
  const sockets = [];
  const fsState = {
    openCalls: [],
    readCalls: [],
    closed: []
  };

  function FakeService () {
    this.activityManager = {
      create: (name, cb) => {
        const act = {name, id: created.length + 1};
        created.push({act, cb});
        if (opts.syncCreate) cb(act);
      },
      complete: (act, options, cb) => {
        // Support both complete(act, cb) and complete(act, options, cb)
        const hasOpts = typeof options === 'object' && options !== null;
        completed.push({act, opts: hasOpts ? options : undefined});
        const fn = hasOpts ? cb : options;
        if (typeof fn === 'function') fn();
      }
    };
    this.register = (name, fn) => { handlers[name] = fn; };
    this.call = () => {};
  }

  function makeSocket () {
    const s = new EventEmitter();
    s.writes = [];
    s.destroyed = false;
    s.setTimeout = () => {};
    s.write = (buf) => { s.writes.push(buf); };
    s.destroy = () => { s.destroyed = true; };
    sockets.push(s);
    return s;
  }

  const fakeNet = {
    connect: (_o, ready) => {
      if (opts.connectThrow) throw new Error('boom');
      const s = makeSocket();
      setTimeout(() => ready(), 0);
      return s;
    }
  };
  const fakeTls = {
    connect: (_o, ready) => {
      if (opts.connectThrow) throw new Error('boom');
      const s = makeSocket();
      setTimeout(() => ready(), 0);
      return s;
    }
  };
  const fakeFs = {
    readdirSync: () => (opts.devices || []),
    readFileSync: () => opts.deviceName || 'LGE Remote',
    openSync: () => 99,
    closeSync: (fd) => { fsState.closed.push(fd); },
    open: (path, _mode, cb) => { fsState.openCalls.push({path, cb}); },
    read: (fd, buf, off, len, pos, cb) => { fsState.readCalls.push({fd, buf, off, len, pos, cb}); }
  };

  let timers = [];
  let nextId = 1;
  let now = 1000;
  const fakeSetTimeout = (fn, ms) => { const id = nextId++; timers.push({id, at: now + ms, fn}); return id; };
  const fakeClearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };

  const req = (id) => {
    if (id === 'webos-service') return FakeService;
    if (id === 'net') return fakeNet;
    if (id === 'tls') return fakeTls;
    if (id === 'crypto') return crypto;
    if (id === 'fs') return fakeFs;
    throw new Error('unexpected require: ' + id);
  };

  const sandbox = {
    require: req,
    Buffer,
    console,
    Date: {now: () => now},
    process: {arch: 'arm', version: 'v0.12.2', getuid: () => 1000, exit: () => {}},
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout
  };
  vm.runInNewContext(src, sandbox);

  const advance = (ms) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift(); now = t.at; t.fn();
    }
    now = end;
  };

  return {handlers, created, completed, sockets, fsState, advance};
}

// 1. keeping() leak race: release() called BEFORE activityManager.create() callback resolves
{
  const s = loadService({connectThrow: true});
  let resp = null;
  s.handlers.list({
    payload: {route: {port: 3000, tls: false, origin: 'file://'}, register: '{}', uri: 'ssap://tv/getExternalInputList'},
    respond: (r) => { resp = r; }
  });
  // Fire the deferred end() from connectThrow BEFORE create() resolves
  s.advance(1);
  eq([!!resp, s.created.length, s.completed.length], [true, 1, 0], 'keeping race: list responded before create() callback ran');
  // Now create() resolves late
  s.created[0].cb(s.created[0].act);
  eq(s.completed.length, 1, 'keeping race: late create() callback completes the activity immediately');
  eq(s.completed[0] && s.completed[0].opts, {restart: false}, 'keeping race: complete() passes {restart: false}');
  // Calling create() callback again must NOT double-complete
  s.created[0].cb(s.created[0].act);
  eq(s.completed.length, 1, 'keeping race: complete() is guarded to run exactly once');
}

// 2. keeping() normal order: create() resolves BEFORE release()
{
  const s = loadService({connectThrow: true});
  s.handlers.list({
    payload: {route: {port: 3000, tls: false, origin: 'file://'}, register: '{}', uri: 'ssap://tv/getExternalInputList'},
    respond: () => {}
  });
  s.created[0].cb(s.created[0].act);
  eq(s.completed.length, 0, 'keeping normal: not completed while call is active');
  s.advance(1);
  eq([s.completed.length, s.completed[0].opts], [1, {restart: false}], 'keeping normal: completes once with {restart: false} on release');
}

// 3. wsOpen connect throw fallback returns sendText (no TypeError)
{
  const s = loadService({connectThrow: true});
  let resp = null;
  s.handlers.list({
    payload: {route: {port: 3000, tls: false, origin: 'file://'}, register: '{}', uri: 'ssap://tv/getExternalInputList'},
    respond: (r) => { resp = r; }
  });
  s.advance(10);
  eq(resp && resp.returnValue === false && /boom/.test(resp.errorText), true, 'connectThrow: cleanly finishes with error');
}

// 4. wsOpen caps incoming WebSocket buffer size at 2 MB and closes socket on overflow
{
  const s = loadService({syncCreate: true});
  let resp = null;
  s.handlers.list({
    payload: {route: {port: 3000, tls: false, origin: 'file://'}, register: '{}', uri: 'ssap://tv/getExternalInputList'},
    respond: (r) => { resp = r; }
  });
  s.advance(0);
  const sock = s.sockets[0];
  sock.emit('data', Buffer.from('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\n'));
  // Send a 64-bit WS frame header declaring a 3 MB payload (> 2 MB limit)
  const huge = Buffer.alloc(10);
  huge[0] = 0x81; huge[1] = 127; huge.writeUInt32BE(0, 2); huge.writeUInt32BE(3 * 1024 * 1024, 6);
  sock.emit('data', huge);
  eq([sock.destroyed, resp && resp.returnValue === false, /too large/i.test((resp && resp.errorText) || '')], [true, true, true], 'wsOpen: oversized frame header closes socket and rejects with too large');
}
{
  const s = loadService({syncCreate: true});
  let resp = null;
  s.handlers.list({
    payload: {route: {port: 3000, tls: false, origin: 'file://'}, register: '{}', uri: 'ssap://tv/getExternalInputList'},
    respond: (r) => { resp = r; }
  });
  s.advance(0);
  const sock = s.sockets[0];
  sock.emit('data', Buffer.from('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\n'));
  // Send > 2 MB raw chunk directly
  sock.emit('data', Buffer.alloc(2 * 1024 * 1024 + 1));
  eq([sock.destroyed, resp && resp.returnValue === false, /too large/i.test((resp && resp.errorText) || '')], [true, true, true], 'wsOpen: raw chunk over 2 MB closes socket and rejects');
}

// 5. evdev guards against late open and close-during-read race / double-close
{
  const s = loadService({devices: ['event0'], deviceName: 'LGE Remote', syncCreate: true});
  let resp = null;
  s.handlers.evdev({payload: {watchMs: 100}, respond: (r) => { resp = r; }});
  eq(s.fsState.openCalls.length, 1, 'evdev: opens device');
  // Simulate open completing for fd 7 and starting async read
  s.fsState.openCalls[0].cb(null, 7);
  eq(s.fsState.readCalls.length, 1, 'evdev: starts async read on fd 7');
  // Now timer finishes while read is in flight
  s.advance(100);
  eq([!!resp, s.fsState.closed.filter((x) => x === 7).length], [true, 0], 'evdev: defers closeSync(7) while async read is in flight');
  // Read completes -> fd 7 is closed exactly once
  s.fsState.readCalls[0].cb(null, 0);
  eq(s.fsState.closed.filter((x) => x === 7).length, 1, 'evdev: closes fd 7 once read returns');
}
{
  const s = loadService({devices: ['event0'], deviceName: 'LGE Remote', syncCreate: true});
  s.handlers.evdev({payload: {watchMs: 100}, respond: () => {}});
  s.advance(100);
  // Open resolves late after finish() already ran
  s.fsState.openCalls[0].cb(null, 12);
  eq(s.fsState.closed.filter((x) => x === 12).length, 1, 'evdev: late fs.open after finish() closes fd immediately');
}

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
