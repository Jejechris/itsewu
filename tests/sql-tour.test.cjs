const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, overrides = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: name => overrides[name] || require(name),
    process, globalThis: {}, performance, Response, Request, Headers,
    setTimeout, clearTimeout, AbortController,
    document: { querySelector: () => null, getElementById: () => null },
    fetch: (...args) => overrides.fetch(...args),
  }, { filename: file });
  return exports;
}
function dbModule() {
  const query = async (sql, params = []) => {
    await new Promise(r => setTimeout(r, params[0] === 'slow' ? 15 : 1));
    if (sql === 'FAIL') throw new Error('query rejected');
    return { rows: [], rowCount: 1, fields: [], command: sql.split(' ')[0] };
  };
  class Pool { query = query; async connect() { return { query, release() {} }; } }
  return load('src/lib/db.ts', { pg: { Pool } });
}
function uiModule(fetch) {
  return load('src/lib/sql-tour.ts', {
    react: { useRef: current => ({ current }), useEffect: callback => callback() }, fetch,
  });
}
const traced = () => new Request('https://example.test/api', { headers: { 'x-itsewu-tour': '1' } });

test('SQL traces belong to their own request under concurrent execution', async () => {
  const db = dbModule();
  const handler = db.withSqlTrace(async (req) => {
    const name = new URL(req.url).searchParams.get('name');
    await db.dbQuery('SELECT $1', [name], name);
    return Response.json({ ok: true });
  });
  const request = name => new Request(`https://example.test/?name=${name}`, { headers: { 'x-itsewu-tour': '1' } });
  const [slow, fast] = await Promise.all([handler(request('slow')), handler(request('fast'))]);
  for (const [res, expected] of [[slow, 'slow'], [fast, 'fast']]) {
    const data = await res.json();
    assert.equal(data.__sqlTrace.length, 1);
    assert.equal(data.__sqlTrace[0].params[0], expected);
  }
});

test('tracing preserves auth cookies, status and body; ordinary requests have no trace', async () => {
  const db = dbModule();
  const handler = db.withSqlTrace(async () => {
    await db.dbQuery('SELECT 1');
    return Response.json({ user: 'demo' }, { status: 201, headers: { 'set-cookie': 'session=abc; HttpOnly' } });
  });
  const response = await handler(traced());
  assert.equal(response.status, 201);
  assert.match(response.headers.get('set-cookie'), /session=abc/);
  assert.equal((await response.json()).user, 'demo');
  assert.equal('__sqlTrace' in await (await handler(new Request('https://example.test/'))).json(), false);
  const old = process.env.ALLOW_SQL_CONSOLE;
  try {
    process.env.ALLOW_SQL_CONSOLE = 'false';
    assert.equal('__sqlTrace' in await (await handler(traced())).json(), false);
  } finally {
    if (old === undefined) delete process.env.ALLOW_SQL_CONSOLE; else process.env.ALLOW_SQL_CONSOLE = old;
  }
});

test('failed transaction trace contains BEGIN, failed query and ROLLBACK', async () => {
  const db = dbModule();
  const handler = db.withSqlTrace(async () => {
    try { await db.withTransaction('demo', tx => tx.query('FAIL')); }
    catch { return Response.json({ ok: false }, { status: 400 }); }
  });
  const response = await handler(traced());
  assert.equal(response.status, 400);
  const data = await response.json();
  assert.equal(data.__sqlTrace.map(l => l.sql).join('|'), 'BEGIN;|FAIL|ROLLBACK;');
});

test('manual tour prepares the real form and waits for matching form completion', async () => {
  const ui = uiModule();
  let prepared = false, submitted = false, resolved = false;
  ui.useTourAction('login', () => { prepared = true; }, () => { submitted = true; });
  const action = ui.runTourAction('login', false, new AbortController().signal).then(() => { resolved = true; });
  assert.equal(prepared, true);
  ui.finishTourAction('other');
  await Promise.resolve();
  assert.equal(resolved, false);
  assert.equal(submitted, false);
  ui.finishTourAction('login');
  await action;
  assert.equal(resolved, true);
});

test('stopping autoplay cancels its delayed submit', async () => {
  const ui = uiModule();
  let submitted = false;
  ui.useTourAction('transfer', () => {}, () => { submitted = true; });
  const controller = new AbortController();
  const action = ui.runTourAction('transfer', true, controller.signal);
  controller.abort();
  await assert.rejects(action, /dihentikan/);
  assert.equal(submitted, false);
});

test('form/API failures reject the active step rather than marking it passed', async () => {
  const ui = uiModule();
  ui.useTourAction('dues', () => {}, () => {});
  const action = ui.runTourAction('dues', false, new AbortController().signal);
  ui.finishTourAction('dues', new Error('insufficient permission'));
  await assert.rejects(action, /insufficient permission/);
});

test('late response from an old step cannot contaminate the next step trace', async () => {
  let release;
  const ui = uiModule(async () => {
    await new Promise(r => { release = r; });
    return Response.json({ __sqlTrace: [{ sql: 'old query' }] });
  });
  ui.beginTourTrace();
  const oldRequest = ui.tourFetch('/api/test');
  ui.endTourTrace();
  ui.beginTourTrace();
  release();
  await oldRequest;
  assert.equal(ui.endTourTrace().length, 0);
});
