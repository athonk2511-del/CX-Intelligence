// wo.gs LIVE32: parallel reads of GX One give the same snapshot as one page at a time, with fewer round trips, and fast=1
// answers without reading GX One. Run from the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/wo_speed.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const NOW = Date.UTC(2026, 11, 11, 2, 0);   // 10:00 WITA
const p2 = x => String(x).padStart(2, '0');
const stamp = ms => { const d = new Date(ms + 8 * 3600e3); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':00'; };
// A small GX One: lists per type and status id, newest first, 200 per page. Pending holds very old work orders too.
const ST = { 1: 'Open', 2: 'In Progress', 3: 'Pending' };
const mkDb = () => {
  const db = {}; let k = 0;
  [['WWR', 1, 450], ['WWR', 2, 30], ['WWR', 3, 520], ['WCM', 1, 210], ['WCM', 2, 0], ['WCM', 3, 90]].forEach(([ty, sid, cnt]) => {
    db[ty + sid] = Array.from({ length: cnt }, (x, i) => ({ id: '1' + (++k) + '-abc', number: ty + '-' + (100000 + k), cid: String(250000000 + k), status: ST[sid], type: { code: ty },
      createdAt: stamp(NOW - (i + 1) * (sid === 3 ? 4 : 1) * 3600e3 * 2), priority: 'Normal', category: 'Wiredown', latitude: -8.6, longitude: 115.1,
      serviceLocation: { status: 'Active', holderName: 'X', productVariant: { alias: 'Lite 300', product: { name: 'Lite' } } }, report: { status: 'Open' } }));
  });
  return db;
};
let DB = mkDb(), closed = {};
const net = { rounds: 0, calls: 0 };
const answer = url => {
  const u = new URL(url), path = u.pathname.replace(/^.*\/work-orders/, '');
  net.calls++;
  const js = o => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) });
  if (path) {
    const no = decodeURIComponent(path.slice(1)), o = closed[no] || Object.values(DB).flat().find(x => x.number === no);
    return o ? js({ status: { code: 200 }, result: o }) : { getResponseCode: () => 404, getContentText: () => JSON.stringify({ status: { code: 404 } }) };
  }
  const q = u.searchParams, list = DB[q.get('typeCodes') + q.get('statusIds')] || [], page = +q.get('page'), lim = +q.get('limit');
  return js({ status: { code: 200 }, result: list.slice((page - 1) * lim, page * lim), pagination: { page, limit: lim, total: list.length, totalPage: Math.ceil(list.length / lim) } });
};
const UrlFetchApp = { fetch: (url) => { net.rounds++; return answer(url); }, fetchAll: reqs => { net.rounds++; return reqs.map(r => answer(r.url)); } };
const load = (S, now) => new Function('CacheService', 'PropertiesService', 'Utilities', 'Logger', 'LockService', 'UrlFetchApp', 'NOWMS',
  'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
  'function gxJson_(o) { return o; }\n' + readFile('apps-script/wo.gs') +
  '\nreturn { gxWoReadOpen_, gxWoFetch_, gxWoFetchMany_, gxWoRefresh_, gxWoGet_, gxWoSave_, gxWoLoad_, gxWoSince_, gxWoMap_, GX_WO_BUDGET };')(S.CacheService, S.PropertiesService, S.Utilities, S.Logger, S.LockService, UrlFetchApp, now);
const stub = () => {
  const S = gasStub(NOW);
  S.Utilities.DigestAlgorithm = { SHA_256: 'sha256' };
  S.Utilities.computeDigest = (alg, s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return [h & 255, (h >> 8) & 255, (h >> 16) & 255, h >>> 24, s.length & 255]; };
  S.Utilities.base64EncodeWebSafe = b => b.map(x => p2(x.toString(16))).join('') + 'xxxxxxxxxxxxxxxxxxxx';
  S.Utilities.sleep = () => {};
  S.LockService = { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) };
  S.props.set('GX_WO_TOKEN', 't');
  return S;
};
const nums = r => r.raw.map(o => o.number).sort().join(',');
// 1. The open lists: same work orders, same pages, fewer round trips.
{
  const W = load(stub(), NOW), since = W.gxWoSince_();
  net.rounds = 0; net.calls = 0; const a = W.gxWoReadOpen_(W.gxWoFetch_, {}, W.GX_WO_BUDGET, since); const ra = net.rounds, ca = net.calls;
  net.rounds = 0; net.calls = 0; const b = W.gxWoReadOpen_(W.gxWoFetch_, {}, W.GX_WO_BUDGET, since, W.gxWoFetchMany_); const rb = net.rounds, cb = net.calls;
  eq('parallel read: same work orders, pages and checks', [nums(a) === nums(b), a.raw.length, b.pages === a.pages, b.complete, b.issues, b.lists], [true, a.raw.length, true, true, [], a.lists]);
  eq('parallel read: fewer round trips, few extra pages asked', [ra, rb, rb < ra / 2, cb - ca <= 6], [ca, rb, true, true]);
  print('  lists: one page at a time ' + ra + ' round trips; parallel ' + rb + ' round trips (' + cb + ' requests)');
}
// 2. A full refresh: the same snapshot with GX_WO_PARALLEL off and on, also when work orders left the list (Closed).
{
  const run = (par) => {
    DB = mkDb(); closed = {};
    const S = stub(); if (!par) S.props.set('GX_WO_PARALLEL', 'off');
    const W = load(S, NOW), h1 = W.gxWoRefresh_(null);
    // 40 open work orders were closed: they leave the list; 25 of them are confirmed one by one.
    DB.WWR1.splice(0, 40).forEach(o => { closed[o.number] = { ...o, status: 'Closed', updatedAt: stamp(NOW - 60000) }; });
    net.rounds = 0;
    const W2 = load(S, NOW + 90000), h2 = W2.gxWoRefresh_(h1);
    return { rows: JSON.stringify(h2.rows), n: h2.rows.length, closed: h2.rows.filter(r => r[2] === 'Closed').length, rounds: net.rounds, ms: typeof h2.ms };
  };
  const off = run(false), on = run(true);
  eq('refresh: same snapshot one page at a time and parallel', [on.rows === off.rows, on.n, on.closed], [true, off.n, off.closed]);
  eq('refresh: closed confirmed in one round trip, read time kept', [on.closed > 0, on.rounds < off.rounds / 2, on.ms], [true, true, 'number']);
  print('  refresh after 40 closed: one page at a time ' + off.rounds + ' round trips; parallel ' + on.rounds);
}
// 3. fast=1 never waits for GX One; without it the old behaviour (read when older than the interval).
{
  DB = mkDb(); closed = {};
  const S = stub(), user = { role: 'admin', menus: '*' };
  const W = load(S, NOW); W.gxWoRefresh_ && W.gxWoGet_(user, {});
  const later = load(S, NOW + 3 * 60000);
  net.calls = 0; const f = later.gxWoGet_(user, { fast: '1' }).wo;
  eq('fast=1: snapshot answered at once, marked stale, GX One not read', [net.calls, f.stale, !!f.rows, f.mode, typeof f.readMs], [0, true, true, 'live', 'number']);
  net.calls = 0; const g = load(S, NOW + 3 * 60000).gxWoGet_(user, {}).wo;
  eq('poll without fast: reads GX One when older than the interval', [net.calls > 0, g.stale], [true, false]);
  net.calls = 0; load(S, NOW + 50 * 60000).gxWoGet_(user, { fast: '1' });
  eq('fast=1 with a snapshot older than 30 minutes: reads GX One', net.calls > 0, true);
  const S2 = stub(); net.calls = 0; const e = load(S2, NOW).gxWoGet_(user, { fast: '1' }).wo;
  eq('fast=1 without any snapshot: reads GX One', [net.calls > 0, !!e.rows], [true, true]);
}
print(n - bad + ' of ' + n + ' checks passed');
