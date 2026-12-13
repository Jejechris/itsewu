const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, overrides = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: name => overrides[name] || require(name),
    process, globalThis: {}, performance, Response, Request, Headers, Buffer,
    setTimeout, clearTimeout, AbortController,
    document: { querySelector: () => null, getElementById: () => null },
    fetch: (...args) => overrides.fetch(...args),
    ...overrides.__globals,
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

const setup = load('src/lib/workspace-setup.ts');

test('registration creates an account and session, with no implicit workspace', async () => {
  const queries = [], sessions = [];
  const route = load('src/app/api/auth/register/route.ts', {
    '@/lib/db': { withSqlTrace: fn => fn, withTransaction: async (_, run) => run({ query: async (sql) => {
      queries.push(sql); return { rows: [{ user_id: 42, nama: 'Siswa Baru', email: 'baru@example.test' }] };
    } }) },
    '@/lib/auth': { setSessionCookie: async id => sessions.push(id) },
    '@/lib/pg-error': { formatPgError: err => ({ message: err.message, status: 400 }) },
    bcryptjs: { hash: async () => 'hashed' },
  });
  const response = await route.POST(new Request('https://example.test/api/auth/register', {
    method: 'POST', body: JSON.stringify({ nama: 'Siswa Baru', email: 'baru@example.test', password: 'abcd' }),
  }));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).needsWorkspace, true);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /INSERT INTO users/);
  assert.equal(sessions[0], 42);
});

function workspaceRoute({ existing = false, user = true } = {}) {
  const queries = [];
  const route = load('src/app/api/workspaces/route.ts', {
    '@/lib/workspace-setup': setup,
    '@/lib/db': {
      withSqlTrace: fn => fn,
      withTransaction: async (_, run) => run({ query: async (sql, params) => {
        queries.push({ sql, params });
        if (/CANNOT_MATCH/.test(sql)) throw new Error('unexpected');
        if (/SELECT w.workspace_id/.test(sql)) return { rows: existing ? [{ workspace_id: 99 }] : [] };
        if (/INSERT INTO workspaces/.test(sql)) return { rows: [{ workspace_id: 22, nama: params[0], tipe: params[1] }] };
        if (/INSERT INTO categories/.test(sql)) return { rows: [{ category_id: queries.length }] };
        return { rows: [] };
      } }),
    },
    '@/lib/auth': { getSessionUser: async () => user ? { user_id: 42 } : null },
    '@/lib/pg-error': { formatPgError: err => ({ message: err.message, status: 400 }) },
  });
  return { route, queries };
}
function postWorkspace(route, body) {
  return route.POST(new Request('https://example.test/api/workspaces', { method: 'POST', body: JSON.stringify(body) }));
}

test('personal setup creates selected workspace, admin membership and starter categories without fake balances', async () => {
  const { route, queries } = workspaceRoute();
  const response = await postWorkspace(route, { tipe: 'PERSONAL', nama: 'Uang Saku', mode_anggota: 'AJUKAN', iuran_aktif: true, starter_categories: true, onboarding: true });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).workspace.tipe, 'PERSONAL');
  const insert = queries.find(q => /INSERT INTO workspaces/.test(q.sql));
  assert.equal(insert.params[2], null);
  assert.equal(insert.params[3], false);
  assert.equal(queries.filter(q => /INSERT INTO categories/.test(q.sql)).length, 4);
  assert.equal(queries.filter(q => /INSERT INTO workspace_members/.test(q.sql)).length, 1);
  assert.equal(queries.some(q => /INSERT INTO (transactions|budgets)/.test(q.sql)), false);
});

test('organization setup respects member mode, dues and empty-category choice', async () => {
  const { route, queries } = workspaceRoute();
  const response = await postWorkspace(route, { tipe: 'ORGANISASI', nama: 'OSIS', mode_anggota: 'LIHAT', iuran_aktif: true, starter_categories: false });
  assert.equal(response.status, 201);
  const insert = queries.find(q => /INSERT INTO workspaces/.test(q.sql));
  assert.equal(insert.params[2], 'LIHAT');
  assert.equal(insert.params[3], true);
  assert.equal(queries.some(q => /INSERT INTO categories/.test(q.sql)), false);
});

test('onboarding retry resumes existing workspace instead of creating a duplicate', async () => {
  const { route, queries } = workspaceRoute({ existing: true });
  const response = await postWorkspace(route, { tipe: 'ORGANISASI', nama: 'OSIS', onboarding: true });
  assert.equal((await response.json()).workspace.workspace_id, 99);
  assert.equal(queries.some(q => /INSERT INTO/.test(q.sql)), false);
  assert.match(queries[0].sql, /pg_advisory_xact_lock/);
});

test('invalid or unauthenticated setup performs no database writes', async () => {
  for (const body of [{ nama: '' }, { nama: 'A'.repeat(101) }, { nama: 'OSIS', tipe: 'INVALID' }, { nama: 'OSIS', mode_anggota: 'INVALID' }]) {
    const { route, queries } = workspaceRoute();
    assert.equal((await postWorkspace(route, body)).status, 400);
    assert.equal(queries.length, 0);
  }
  const { route, queries } = workspaceRoute({ user: false });
  assert.equal((await postWorkspace(route, { nama: 'OSIS' })).status, 401);
  assert.equal(queries.length, 0);
});

test('reset loads all scripts before mutation and uses one atomic transaction even with CRLF seed files', async () => {
  const queries = [], reads = [];
  class Pool {
    async connect() { return { query: async sql => { queries.push(sql); }, release() {} }; }
  }
  const db = load('src/lib/db.ts', {
    pg: { Pool },
    fs: { readFileSync: file => { reads.push(file); return reads.length === 2 ? 'BEGIN;\r\nSEED;\r\nCOMMIT;\r\n' : 'SCHEMA;'; } },
  });
  await db.resetDemoDatabase();
  assert.equal(reads.length, 3);
  assert.equal(queries[0], 'BEGIN');
  assert.match(queries[1], /advisory/);
  assert.equal(queries.at(-1), 'COMMIT');
  assert.equal(queries.slice(2, -1).some(sql => /BEGIN;|COMMIT;/.test(sql)), false);
});

test('failed seed rolls back database reset and never commits a partial schema', async () => {
  const queries = [];
  let released = false;
  class Pool { async connect() { return { query: async sql => { queries.push(sql); if (sql === 'BROKEN;') throw new Error('seed failed'); }, release() { released = true; } }; } }
  const db = load('src/lib/db.ts', { pg: { Pool }, fs: { readFileSync: () => 'BROKEN;' } });
  await assert.rejects(db.resetDemoDatabase(), /seed failed/);
  assert.equal(queries.at(-1), 'ROLLBACK');
  assert.equal(queries.includes('COMMIT'), false);
  assert.equal(released, true);
});

function hookHarness() {
  const slots = [], effects = [];
  let cursor = 0;
  const react = {
    useState: initial => {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef: initial => { const i = cursor++; return slots[i] ?? (slots[i] = { current: initial }); },
    useMemo: (fn, deps) => {
      const i = cursor++;
      if (!slots[i] || deps.some((d, j) => !Object.is(d, slots[i].deps[j]))) slots[i] = { value: fn(), deps };
      return slots[i].value;
    },
    useEffect: (fn, deps) => {
      const i = cursor++;
      if (!slots[i] || deps.some((d, j) => !Object.is(d, slots[i].deps[j]))) {
        slots[i]?.cleanup?.();
        slots[i] = { deps };
        effects.push(() => { slots[i].cleanup = fn(); });
      }
    },
  };
  return { react, render: (Component, props) => { cursor = 0; const tree = Component(props); while (effects.length) effects.shift()(); return tree; } };
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
function label(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(label).join('');
  return label(node.props?.children);
}

test('reset from step three resets both simulation panels to step one', async () => {
  const harnesses = [hookHarness(), hookHarness()];
  const target = new EventTarget();
  const state = load('src/lib/simulation-state.ts', { __globals: { window: target, Event } });
  const common = {
    '@/lib/simulation-state': state,
    '@/lib/demo-flow': load('src/lib/demo-flow.ts'),
    '@/lib/sql-tour': { endTourTrace() {}, beginTourTrace() {} },
    './TourSqlStage': { TourSqlStage: 'sql-stage' },
    '@/lib/sql-presentation': load('src/lib/sql-presentation.ts'),
    './SqlResultView': { SqlResultView: () => null },
    './ui/SlideOverSheet': { SlideOverSheet: 'section' },
    '@/lib/format': { formatRupiah: String },
    __globals: { window: target, Event },
  };
  const overlay = load('src/components/SqlTourOverlay.tsx', { ...common, react: harnesses[0].react }).SqlTourOverlay;
  const inspector = load('src/components/SqlInspector.tsx', { ...common, react: harnesses[1].react }).SqlInspector;
  const props = { open: true, logs: [], workspaces: [], onClose() {}, onRefresh() {}, onClear() {} };
  let tourTree = harnesses[0].render(overlay, props);
  const third = nodes(tourTree).find(n => n.type === 'button' && n.props.title?.startsWith('3.'));
  third.props.onClick();
  tourTree = harnesses[0].render(overlay, props);
  assert.match(label(tourTree), /Langkah 3\/29/);
  let inspectorTree = harnesses[1].render(inspector, props);
  const thirdFlow = nodes(inspectorTree).find(n => n.type === 'button' && label(n).includes('#3'));
  thirdFlow.props.onClick();
  inspectorTree = harnesses[1].render(inspector, props);
  assert.match(label(inspectorTree), /Langkah 3\/8/);
  state.announceSimulationReset();
  assert.match(label(harnesses[0].render(overlay, props)), /Langkah 1\/29/);
  assert.match(label(harnesses[1].render(inspector, props)), /Langkah 1\/8/);
});

test('a delayed response cannot publish results after the simulation was reset', async () => {
  const epoch = load('src/lib/simulation-state.ts').createSimulationEpoch();
  const old = epoch.current();
  let release;
  let result = 'step 3';
  const request = new Promise(r => { release = r; }).then(() => { if (epoch.isCurrent(old)) result = 'late result'; });
  epoch.invalidate(); result = 'step 1';
  release(); await request;
  assert.equal(result, 'step 1');
});

test('new user chooses and reviews workspace before any API call; double confirmation creates once', async () => {
  const harness = hookHarness();
  const calls = [], opened = [];
  let release;
  const Component = load('src/components/WorkspaceOnboarding.tsx', {
    react: harness.react,
    '@/lib/workspace-setup': setup,
    '@/lib/sql-tour': { useTourAction() {}, finishTourAction() {}, tourFetch: async (_, init) => {
      calls.push(JSON.parse(init.body));
      await new Promise(r => { release = r; });
      return Response.json({ workspace: { workspace_id: 27 } }, { status: 201 });
    } },
  }).WorkspaceOnboarding;
  const props = { user: { user_id: 42, nama: 'Siswa Baru' }, onCreated: async id => opened.push(id), onLogout() {} };
  const render = () => harness.render(Component, props);
  let tree = render();
  assert.equal(nodes(tree).find(n => n.type === 'button' && n.props.type === 'submit').props.disabled, true);
  nodes(tree).find(n => n.type === 'input' && n.props.value === 'PERSONAL').props.onChange();
  tree = render();
  await nodes(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  tree = render();
  nodes(tree).find(n => n.type === 'input' && n.props.maxLength === 100).props.onChange({ target: { value: 'Uang Saku Sekolah' } });
  tree = render();
  await nodes(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  tree = render();
  assert.equal(calls.length, 0);
  assert.match(label(tree), /Uang Saku Sekolah/);
  assert.match(label(tree), /Saldo dimulai dari Rp0/);
  const submit = nodes(tree).find(n => n.type === 'form').props.onSubmit;
  const saving = submit({ preventDefault() {} });
  await submit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tipe, 'PERSONAL');
  release(); await saving;
  assert.equal(opened[0], 27);
});

test('inspector ignores an actual in-flight step response after a reset event', async () => {
  const harness = hookHarness();
  const target = new EventTarget();
  const state = load('src/lib/simulation-state.ts', { __globals: { window: target, Event } });
  let release;
  const Component = load('src/components/SqlInspector.tsx', {
    react: harness.react,
    '@/lib/simulation-state': state,
    './TourSqlStage': { TourSqlStage: 'sql-stage' },
    '@/lib/sql-presentation': load('src/lib/sql-presentation.ts'),
    './SqlResultView': { SqlResultView: 'result-view' },
    './ui/SlideOverSheet': { SlideOverSheet: 'section' },
    '@/lib/format': { formatRupiah: String },
    __globals: { window: target, Event },
    fetch: async () => { await new Promise(r => { release = r; }); return Response.json({ ok: true, mutated: false }); },
  }).SqlInspector;
  const props = { open: true, logs: [], onRefresh() {}, onClose() {} };
  let tree = harness.render(Component, props);
  nodes(tree).find(n => n.type === 'button' && label(n).includes('#3')).props.onClick();
  tree = harness.render(Component, props);
  const request = nodes(tree).find(n => n.type === 'button' && label(n).includes('Jalankan Langkah Ini')).props.onClick();
  state.announceSimulationReset();
  release(); await request;
  tree = harness.render(Component, props);
  assert.match(label(tree), /Langkah 1\/8/);
  assert.equal(nodes(tree).some(n => n.type === 'result-view'), false);
});

test('demo recovery token is scoped, expires and rejects tampering or malformed signatures', () => {
  const access = load('src/lib/demo-access.ts');
  const token = access.createDemoAccess(1000);
  assert.equal(access.verifyDemoAccess(token, 2000), true);
  assert.equal(access.verifyDemoAccess(token, 86401000), false);
  assert.equal(access.verifyDemoAccess(token + '0', 2000), false);
  assert.equal(access.verifyDemoAccess(token.split('.')[0] + '.' + 'é'.repeat(64), 2000), false);
  assert.equal(access.verifyDemoAccess(undefined), false);
});

function dataRoute({ admin = true, empty = false } = {}) {
  const jar = new Map();
  const access = load('src/lib/demo-access.ts');
  const actions = [];
  let currentUser = admin ? { user_id: 1 } : null;
  const route = load('src/app/api/demo-data/route.ts', {
    'next/headers': { cookies: async () => ({ get: key => jar.has(key) ? { value: jar.get(key) } : undefined, set: (key, value) => jar.set(key, value) }) },
    '@/lib/auth': { getSessionUser: async () => currentUser, clearSessionCookie: async () => { currentUser = null; } },
    '@/lib/demo-access': access,
    '@/lib/pg-error': { formatPgError: error => ({ message: error.message, status: 400 }) },
    '@/lib/db': {
      withSqlTrace: fn => fn,
      dbQuery: async sql => ({ rows: sql.includes('NOT EXISTS') ? [{ empty }] : admin ? [{ one: 1 }] : [] }),
      clearDemoDatabase: async () => { actions.push('clear'); empty = true; currentUser = null; return {}; },
      resetDemoDatabase: async () => { actions.push('load'); empty = false; return {}; },
    },
  });
  const request = (body, origin) => new (require('next/server').NextRequest)('https://example.test/api/demo-data', {
    method: 'POST', body: JSON.stringify(body), headers: origin ? { origin } : {},
  });
  return { route, actions, request, jar };
}

test('emptying data retains a scoped recovery capability, allowing seed reload after every account was removed', async () => {
  const { route, actions, request } = dataRoute();
  assert.equal((await route.POST(request({ action: 'clear', confirm: 'KOSONGKAN' }))).status, 200);
  const status = await (await route.GET()).json();
  assert.equal(status.empty, true);
  assert.equal(status.canManage, true);
  assert.equal((await route.POST(request({ action: 'load' }))).status, 200);
  assert.equal(actions.join(','), 'clear,load');
});

test('data maintenance requires admin/recovery access, explicit clear confirmation and matching origin', async () => {
  const denied = dataRoute({ admin: false });
  assert.equal((await denied.route.POST(denied.request({ action: 'load' }))).status, 403);
  assert.equal(denied.actions.length, 0);
  const allowed = dataRoute();
  assert.equal((await allowed.route.POST(allowed.request({ action: 'clear' }))).status, 400);
  assert.equal((await allowed.route.POST(allowed.request({ action: 'clear', confirm: 'KOSONGKAN' }, 'https://other.test'))).status, 403);
  assert.equal(allowed.actions.length, 0);
  const old = process.env.ALLOW_SQL_CONSOLE;
  try {
    process.env.ALLOW_SQL_CONSOLE = 'false';
    assert.equal((await allowed.route.POST(allowed.request({ action: 'load' }))).status, 403);
  } finally { if (old === undefined) delete process.env.ALLOW_SQL_CONSOLE; else process.env.ALLOW_SQL_CONSOLE = old; }
});

test('empty-data operation truncates all eleven tables atomically while retaining schema and views', async () => {
  const queries = [];
  class Pool { async connect() { return { query: async sql => { queries.push(sql); return { rows: [], rowCount: 0 }; }, release() {} }; } }
  const db = load('src/lib/db.ts', { pg: { Pool } });
  await db.clearDemoDatabase();
  assert.equal(queries[0], 'BEGIN');
  assert.equal(queries.at(-1), 'COMMIT');
  const truncate = queries.find(sql => /TRUNCATE TABLE/.test(sql));
  for (const table of ['users','workspaces','workspace_members','categories','details','transactions','budgets','financial_goals','goal_contributions','iuran','iuran_shares']) assert.match(truncate, new RegExp(`\\b${table}\\b`));
  assert.match(truncate, /RESTART IDENTITY CASCADE/);
  assert.equal(queries.some(sql => /DROP/.test(sql)), false);
});

test('registration SQL trace hides credential parameters', async () => {
  const db = dbModule();
  const handler = db.withSqlTrace(async () => {
    await db.dbQuery('INSERT INTO users (nama, email, password_hash) VALUES ($1, $2, $3)', ['User', 'email', 'secret-hash']);
    return Response.json({ ok: true });
  });
  const body = await (await handler(traced())).json();
  assert.equal(JSON.stringify(body).includes('secret-hash'), false);
  assert.match(JSON.stringify(body), /disembunyikan/);
});

test('new-user tutorial visits core menus and can be completed or skipped', () => {
  const harness = hookHarness();
  const visited = [];
  let dismissed = 0;
  const Component = load('src/components/GettingStartedTutorial.tsx', {
    react: harness.react,
    __globals: { setTimeout: () => 0, clearTimeout() {} },
  }).GettingStartedTutorial;
  const props = { open: true, workspace: { tipe: 'PERSONAL', nama: 'Baru' }, onNavigate: tab => visited.push(tab), onDone: () => dismissed++ };
  let tree = harness.render(Component, props);
  assert.match(label(tree), /Saldo dimulai dari nol/);
  nodes(tree).find(n => n.type === 'button' && label(n) === 'Lewati tutorial').props.onClick();
  assert.equal(dismissed, 1);
  for (let i = 0; i < 5; i++) {
    nodes(tree).find(n => n.type === 'button' && label(n).includes('Berikutnya')).props.onClick();
    tree = harness.render(Component, props);
  }
  nodes(tree).find(n => n.type === 'button' && label(n).includes('Mulai mencatat')).props.onClick();
  assert.equal(dismissed, 2);
  assert.equal(visited.join(','), 'overview,transactions,budgets,special,master,reports');
});

test('autoplay starts registration at step one without clearing existing data and restores seeds at the end', async () => {
  const harness = hookHarness();
  const target = new EventTarget(); target.confirm = () => true; target.innerWidth = 1200;
  const state = load('src/lib/simulation-state.ts', { __globals: { window: target, Event } });
  const flow = load('src/lib/demo-flow.ts');
  const accounts = new Map();
  const budgets = new Set();
  let current = null, active = null, selectedKind, stagedName, memberAdded = false, pending = 0, dues = false;
  const actions = [];
  const dataActions = [];
  const navigate = async ({ workspaceName }) => {
    assert.ok(accounts.get(current)?.has(workspaceName), `workspace ${workspaceName} must be created and accessible to ${current}`);
    active = workspaceName;
  };
  const bridge = {
    beginTourTrace() {}, endTourTrace: () => [],
    tourFetch: async () => Response.json({ ok: false, code: '23514', constraint: 'chk_transactions_amount_pos' }),
    runTourAction: async (name, auto, signal, payload = {}) => {
      assert.equal(auto, true); assert.equal(signal.aborted, false);
      actions.push(name);
      if (name === 'register') { assert.equal(accounts.has(payload.email), false); accounts.set(payload.email, new Set()); current = payload.email; }
      else if (name === 'login') { assert.ok(accounts.has(payload.email)); current = payload.email; }
      else if (name === 'choose-workspace') selectedKind = payload.kind;
      else if (name === 'configure-workspace') { assert.equal(selectedKind, 'PERSONAL'); stagedName = payload.workspaceName; }
      else if (name === 'confirm-workspace') { assert.ok(stagedName); accounts.get(current).add(stagedName); active = stagedName; }
      else if (name === 'budget-create') budgets.add(payload.category);
      else if (name === 'shift-limit') { assert.ok(budgets.has('Makan') && budgets.has('Transportasi')); }
      else if (name === 'create-org') accounts.get(current).add(payload.workspaceName);
      else if (name === 'add-member') { assert.equal(current, [...accounts.keys()][0]); assert.ok(accounts.has(payload.email)); accounts.get(payload.email).add(active); memberAdded = true; }
      else if (name === 'insert-tx' && active === flow.ORG_DEMO) { assert.equal(current, [...accounts.keys()][1]); assert.equal(memberAdded, true); pending++; }
      else if (name === 'org-approval') { assert.equal(current, [...accounts.keys()][0]); assert.equal(pending, 1); pending--; }
      else if (name === 'iuran-create') { assert.equal(payload.memberEmail, [...accounts.keys()][1]); assert.equal(memberAdded, true); dues = true; }
      else if (name === 'iuran-lunas') { assert.equal(dues, true); dues = false; }
    },
  };
  let empty = false;
  const fetch = async (url, init) => {
    assert.equal(url, '/api/demo-data');
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body); dataActions.push(body.action);
      if (body.action === 'clear') { accounts.clear(); empty = true; }
      else { assert.equal(pending, 0); assert.equal(dues, false); empty = false; accounts.clear(); }
      return Response.json({ ok: true });
    }
    return Response.json({ empty, canManage: true });
  };
  const Component = load('src/components/SqlTourOverlay.tsx', {
    react: harness.react,
    '@/lib/simulation-state': state, '@/lib/demo-flow': flow, '@/lib/sql-tour': bridge,
    './TourSqlStage': { TourSqlStage: 'sql-stage' },
    '@/lib/sql-presentation': load('src/lib/sql-presentation.ts'),
    './SqlResultView': { SqlResultView: 'result-view' }, fetch,
    __globals: { window: target, Event, setTimeout: fn => { queueMicrotask(fn); return 0; }, clearTimeout() {} },
  }).SqlTourOverlay;
  const props = {
    open: true, workspaces: [], isAuthenticated: true, onClose() {},
    onShowLogin: async () => { current = null; },
    onNavigateUi: navigate, onOpenTransaction() {}, onDatabaseMutated: async () => { assert.ok(current); },
    onDemoReset: async () => { current = null; state.announceSimulationReset(); },
  };
  let tree = harness.render(Component, props);
  nodes(tree).find(n => n.type === 'button' && label(n).includes('Auto-Play')).props.onClick();
  for (let i = 0; i < 100; i++) { await new Promise(setImmediate); if (dataActions.includes('load')) break; }
  assert.ok(actions.length, label(harness.render(Component, props)));
  assert.equal(actions.filter(a => a === 'register').length, 2);
  assert.equal(actions.filter(a => a === 'confirm-workspace').length, 2);
  assert.equal(actions.includes('org-approval'), true);
  assert.equal(actions.includes('iuran-lunas'), true);
  assert.equal(dataActions.join(','), 'load');
  tree = harness.render(Component, props);
  assert.match(label(tree), /Demo selesai. Seed berhasil dimuat kembali/);
  assert.match(label(tree), /Langkah 1\/29/);
});

test('closing during step-one preparation prevents hidden registration and allows autoplay after reopening', async () => {
  const harness = hookHarness();
  const target = new EventTarget(); target.innerWidth = 1200;
  const state = load('src/lib/simulation-state.ts', { __globals: { window: target, Event } });
  let release, delay = true, actions = 0, dataRequests = 0;
  const Component = load('src/components/SqlTourOverlay.tsx', {
    react: harness.react, '@/lib/simulation-state': state, '@/lib/demo-flow': load('src/lib/demo-flow.ts'),
    '@/lib/sql-tour': { beginTourTrace() {}, endTourTrace: () => [], runTourAction: async name => { assert.equal(name, 'register'); actions++; throw new Error('test stop'); } },
    './TourSqlStage': { TourSqlStage: 'sql-stage' },
    '@/lib/sql-presentation': load('src/lib/sql-presentation.ts'),
    './SqlResultView': { SqlResultView: 'result-view' },
    fetch: async () => { dataRequests++; throw new Error('Autoplay must not call data management before registration'); },
    __globals: { window: target, Event },
  }).SqlTourOverlay;
  const props = { open: true, onShowLogin: async () => { if (delay) await new Promise(r => { release = r; }); }, onDemoReset: async () => {}, onClose() {} };
  let tree = harness.render(Component, props);
  nodes(tree).find(n => n.type === 'button' && label(n).includes('Auto-Play')).props.onClick();
  harness.render(Component, { ...props, open: false });
  release();
  await new Promise(setImmediate);
  assert.equal(actions, 0);
  delay = false;
  tree = harness.render(Component, props);
  nodes(tree).find(n => n.type === 'button' && label(n).includes('Auto-Play')).props.onClick();
  for (let i = 0; i < 10 && !actions; i++) await new Promise(setImmediate);
  assert.equal(actions, 1);
  assert.equal(dataRequests, 0);
});

test('each run starts with new registration addresses and uses them throughout the organization flow', () => {
  const { createDemoSteps } = load('src/lib/demo-flow.ts');
  const steps = createDemoSteps();
  const byId = id => steps.find(s => s.id === id);
  assert.equal(steps[0].action, 'register');
  const owner = steps[0].payload.email;
  const member = byId('register-member').payload.email;
  assert.notEqual(owner, createDemoSteps()[0].payload.email);
  assert.notEqual(member, owner);
  for (const id of ['owner-login', 'approve-login']) assert.equal(byId(id).payload.email, owner);
  for (const id of ['invite', 'member-login']) assert.equal(byId(id).payload.email, member);
  assert.equal(byId('dues').payload.memberEmail, member);
  assert.ok(byId('negative-test').sql.includes(owner));
});

test('presentation selects actual queries with explanations and ignores refresh noise', () => {
  const { selectTourQueries } = load('src/lib/demo-flow.ts');
  const trace = (...sql) => sql.map(sql => ({ sql, params: ['private'], status: 'OK' }));
  const login = selectTourQueries({action:'login'}, trace(
    'SELECT * FROM users ORDER BY user_id', 'SELECT password_hash FROM users WHERE LOWER(email) = LOWER($1)',
    'SELECT w.nama FROM workspace_members wm JOIN workspaces w ON true', 'SELECT * FROM v_cashflow_workspace'));
  assert.equal(login.length, 2);
  assert.match(login[0].explanation, /mencari akun lewat email/);
  assert.match(login[1].log.sql, /workspace_members/);
  assert.equal(login[0].log.sql, 'SELECT password_hash FROM users WHERE LOWER(email) = LOWER($1)');
  const org = selectTourQueries({action:'create-org'}, trace('BEGIN', 'INSERT INTO workspaces (nama)',
    'INSERT INTO workspace_members (role)', 'INSERT INTO categories', 'INSERT INTO categories', 'COMMIT'));
  assert.equal(org.map(q => q.log.sql).join(','), 'INSERT INTO workspaces (nama),INSERT INTO workspace_members (role)');
  const transfer = selectTourQueries({action:'shift-limit'}, trace('UPDATE budgets SET limit_amount = limit_amount - $1',
    'UPDATE budgets SET limit_amount = limit_amount + $1'));
  assert.equal(transfer.length, 2);
  assert.equal(selectTourQueries({action:'register'}, []).length, 0);
});

test('organization autoplay waits for a disabled submit and never retries an actual submission', async () => {
  const timers = new Map();
  let attempts = 0, sends = 0;
  const form = {
    querySelector: () => ({ disabled: ++attempts < 3 }),
    reportValidity: () => true,
    requestSubmit: () => { sends++; },
  };
  const ui = load('src/lib/sql-tour.ts', {
    react: { useRef: current => ({ current }), useEffect: callback => callback() },
    __globals: {
      document: { getElementById: () => form, querySelector: () => null },
      setTimeout: (fn, ms) => { timers.set(ms, fn); return ms; },
      clearTimeout: ms => timers.delete(ms),
    },
  });
  ui.useTourAction('create-org', () => {}, () => ui.submitTourForm('new-org-form'));
  const action = ui.runTourAction('create-org', true, new AbortController().signal);
  function tick(ms) { const fn = timers.get(ms); timers.delete(ms); fn(); }
  tick(2400);
  tick(250);
  assert.equal(sends, 0);
  tick(250);
  assert.equal(sends, 1);
  assert.equal(timers.has(250), false);
  ui.finishTourAction('create-org');
  await action;
  assert.equal(timers.size, 0);
});

test('the presentation renders complete SQL with readable values, preserving casts and literals', () => {
  const { displaySql, sqlFragments } = load('src/lib/sql-presentation.ts');
  const params = ["O'Neil $2", 25000, false, null, 5, 6, 7, 8, 9, '2026-12-13'];
  const sql = "SELECT '$1' AS sample, $1, $2, $3, $4, $10::DATE FROM users WHERE user_id = $5";
  const text = displaySql({ sql, params });
  assert.equal(text.replace(/\s+/g, ' '), "SELECT '$1' AS sample, 'O''Neil $2', 25000, FALSE, NULL, '2026-12-13'::DATE FROM users WHERE user_id = 5;");
  assert.equal(sqlFragments(text).map(x => x.text).join(''), text);
  assert.equal(params[0], "O'Neil $2");
  assert.match(displaySql({sql:'INSERT INTO users VALUES ($1)',params:['[disembunyikan]']}), /disembunyikan/);
});

test('autoplay waits for the presentation and reset cancels the pending slide', async () => {
  const target = new EventTarget();
  target.innerWidth = 1200;
  const state = load('src/lib/simulation-state.ts', { __globals: { window: target, Event } });
  const harness = hookHarness();
  const actions = [];
  const Component = load('src/components/SqlTourOverlay.tsx', {
    react: harness.react, '@/lib/simulation-state': state, '@/lib/demo-flow': load('src/lib/demo-flow.ts'),
    './TourSqlStage': { TourSqlStage: 'sql-stage' },
    '@/lib/sql-presentation': load('src/lib/sql-presentation.ts'),
    './SqlResultView': { SqlResultView: 'result-view' },
    '@/lib/sql-tour': { beginTourTrace() {}, endTourTrace: () => [{ sql:'INSERT INTO users VALUES ($1)', params:['[disembunyikan]'] }],
      runTourAction: async name => { actions.push(name); } },
    __globals: { window: target, Event, setTimeout: fn => { queueMicrotask(fn); return 0; } },
  }).SqlTourOverlay;
  const render = () => harness.render(Component, {open:true, onShowLogin:async () => {}});
  nodes(render()).find(n => n.type === 'button' && label(n).includes('Auto-Play')).props.onClick();
  await new Promise(setImmediate);
  const slide = () => nodes(render()).find(n => n.type === 'sql-stage');
  assert.equal(slide().props.automatic, true);
  assert.deepEqual(actions, ['register']);
  state.announceSimulationReset();
  await new Promise(setImmediate);
  assert.equal(slide(), undefined);
  assert.deepEqual(actions, ['register']);
});
