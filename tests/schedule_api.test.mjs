// Schedule API (apps-script/schedule.gs) with stubbed Apps Script services. Run from the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/schedule_api.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const NOW = Date.UTC(2026, 11, 2, 2, 0);   // 10:00 WITA
const IDMAP = { 'WWR-1': '127001-91d4f719-0582-4d90-9a93-be36b60b65cf' }, FETCH = { map: {}, calls: [] };
const load = () => {
  const G = gasStub(NOW), users = { kd: { name: 'Disp', role: 'dispatcher', menus: ['dispatch', 'dispatchWcm'] }, ka: { name: 'Owner', role: 'admin', menus: '*' }, kv: { name: 'View', role: 'viewer', menus: ['dispatch'] } };
  const api = new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'USERS', 'NOWMS', 'IDMAP', 'FETCH',
    'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
    'function gxJson_(o) { return o; } function gxUser_(k) { return USERS[k] || null; } function gxIdsType_(t) { return t === "WCM" ? "WCM" : "WWR"; }\n' +
    'function gxWoIds_() { return Object.assign({}, IDMAP); }\n' +
    'function gxWoIdFetch_(nos) { FETCH.calls.push(nos.slice()); const o = {}; nos.forEach(function (k) { if (FETCH.map[k]) o[k] = FETCH.map[k]; }); return o; }\n' +
    'function gxIdsCanUse_(u, t) { return u.role === "admin" || (u.menus || []).indexOf(t === "WCM" ? "dispatchWcm" : "dispatch") !== -1; }\n' +
    readFile('apps-script/schedule.gs') + '\nreturn { gxSchedPost_, gxSchedApi_, gxSchedApiPost_, gxScheduleKey, gxScheduleTest, gxSchIndex_ };')(G.CacheService, G.PropertiesService, G.DriveApp, G.LockService, G.Utilities, G.Logger, users, NOW, IDMAP, FETCH);
  return { G, api, users };
};
let { G, api, users } = load();
const at = (h, m) => Date.UTC(2026, 11, 2, h - 8, m);   // WITA clock time of 2 Dec 2026
const snap = {
  teams: [{ n: 1, name: 'Awa & Ahmad', tx: [['Awa Saputra', 'GX0101'], ['Ahmad Basit', 'GX0102']], hub: { name: 'GlobalXtreme HQ', lat: -8.66, lng: 115.15 }, s: at(9, 0), e: at(17, 0), lunch: [at(12, 0), at(13, 0)], area: 'Kerobokan' },
    { n: 2, name: 'Team 2', tx: [], hub: { name: 'GlobalXtreme HQ', lat: -8.66, lng: 115.15 }, s: at(9, 0), e: at(17, 0), lunch: null, area: '' }],
  rows: [
    { wo: 'WWR-1', cid: '250 130 403', uid: 'budiG1A', nm: 'Budi', area: 'Kerobokan', lat: -8.65, lng: 115.16, cat: 'Wiredown', prob: 'LOS', prio: 'VIP', tier: 'VIP', dow: '2026-12-02', t: at(7, 12), gs: 'In Progress', rep: 'Checked Out',
      tech: 'Awa Saputra', tid: 'GX0101', mates: 'Ahmad Basit|GX0102', conf: 'ok', note: 'Bawa ONT cadangan', nb: 'Andry', na: at(8, 0), prod: 'Lite', vari: 'Lite 300', acct: 'Active',
      team: 0, seq: 1, of: 2, code: 'done', eta: at(9, 20), end: at(10, 5), dur: 45, hop: 20, km: 6.4, road: true, prev: null, next: 'WWR-2', ahead: 0, ci: at(9, 25), co: at(9, 58), nw: false, fl: ['Checked in 09:25'] },
    { wo: 'WWR-2', cid: '250 130 500', uid: 'sariG2A', nm: 'Sari', area: 'Canggu', lat: -8.64, lng: 115.13, cat: 'Wiredown', prob: '', prio: 'Normal', tier: 'Normal', dow: '', t: at(6, 0), gs: 'Open', rep: 'Open',
      tech: '', tid: '', mates: '', conf: 'none', note: '', nb: '', na: null, prod: 'Lite', vari: 'Lite 200', acct: 'Active',
      team: 0, seq: 2, of: 2, code: 'scheduled', eta: at(10, 31), end: at(11, 16), dur: 45, hop: 26, km: 8.2, road: false, prev: 'WWR-1', next: null, ahead: 0, ci: null, co: null, nw: true, fl: [] }],
  next: [{ wo: 'WWR-3', cid: '250 130 600', uid: 'aG3', nm: 'Ayu', area: 'Ubud', lat: -8.5, lng: 115.26, cat: 'Wiredown', prio: 'Low', tier: 'Low', conf: 'resched', why: 'customer' }],
  cx: [{ wo: 'WWR-9', cid: '250 130 900' }],
};
const post = (key, body) => api.gxSchedPost_(users[key] || null, body);
// What the gateway posts: token from the Authorization header, path and query string of the request.
const get = (q, path) => { const o = Object.assign({}, q), token = o.key, pp = o.path || path || 'work-orders'; delete o.key; delete o.path; return api.gxSchedApiPost_({ action: 'schedule', token, path: pp, query: o }); };
eq('viewer cannot send', post('kv', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap }), { error: 'UNAUTHORIZED' });
eq('bad date', post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2/12/2026', snap }), { error: 'Bad schedule snapshot' });
eq('stored', post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap }).sched, { ok: true, changed: true, rows: 2 });
eq('same again: no Drive write', [post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap }).sched.changed, G.writes], [false, 1]);
eq('no key', get({}).status, { code: 401, message: 'Unauthorized' });
eq('token in the URL (direct GET) is refused', api.gxSchedApi_({ parameter: { action: 'schedule', path: 'work-orders', key: 'anything' } }).status.code, 400);
api.gxScheduleKey(); const K = G.props.get('GX_SCHEDULE_KEY');
eq('key made and logged', [/^sch-[0-9a-f]{32}$/.test(K), G.log.indexOf(K) > 0], [true, true]);
let r = get({ key: K }, 'work-orders');
eq('list: only the team routes of the date, in route order (H+1 and cancelled left out)', [r.status, r.result.map(x => [x.number, x.ids.status.code, x.ids.sequence]), r.pagination], [{ code: 200, message: 'OK' }, [['WWR-1', 'done', 1], ['WWR-2', 'scheduled', 2]], { page: 1, limit: 100, total: 2, totalPage: 1 }]);
eq('includeDeferred=true adds H+1 last, dated the next day', get({ key: K, includeDeferred: 'true' }).result.map(x => [x.number, x.ids.status.code, x.startDate, x.endDate, x.ids.date]),
  [['WWR-1', 'done', '02/12/2026', '02/12/2026', '02/12/2026'], ['WWR-2', 'scheduled', '02/12/2026', '02/12/2026', '02/12/2026'], ['WWR-3', 'next', '03/12/2026', '03/12/2026', '02/12/2026']]);
const w2 = r.result[1];
eq('GX One fields', [w2.number, w2.type, w2.status, w2.report, w2.priority, w2.category, w2.companyOffice, w2.createdAt, w2.latitude, w2.serviceLocation, w2.technician],
  ['WWR-2', { code: 'WWR', name: 'Wiredown' }, { name: 'Open' }, { status: { name: 'Open' } }, { name: 'Normal' }, { name: 'Wiredown' }, { name: 'GlobalXtreme Bali' }, '02/12/2026 06:00:00', -8.64,
    { circuitId: '250 130 500', userId: 'sariG2A', holderName: 'Sari', packageName: 'Lite 200', productVariant: { alias: 'Lite 200', product: { name: 'Lite' } }, status: { name: 'Active' } }, null]);
eq('team and technicians', [w2.technicians, w2.ids.team.name, w2.ids.team.shiftStart, w2.ids.team.shiftEnd, w2.ids.team.lunch, w2.ids.team.hub],
  [[{ employeeId: 'GX0101', fullName: 'Awa Saputra', primary: true }, { employeeId: 'GX0102', fullName: 'Ahmad Basit', primary: false }], 'Awa & Ahmad', '09:00', '17:00', { from: '12:00', to: '13:00' }, { name: 'GlobalXtreme HQ', latitude: -8.66, longitude: 115.15 }]);
eq('ETA, window, finish, travel from the previous stop', [w2.ids.eta, w2.ids.etaWindow, w2.ids.estimatedFinish, w2.ids.workMinutes, w2.ids.travel, w2.ids.totalStops, w2.ids.newToday, w2.ids.fresh],
  ['02/12/2026 10:31:00', { from: '10:35', to: '12:35', timezone: 'WITA' }, '02/12/2026 11:16:00', 45, { from: { kind: 'workOrder', number: 'WWR-1', latitude: -8.65, longitude: 115.16 }, driveMinutes: 26, distanceKm: 8.2, source: 'estimate' }, 2, true, true]);
const w1 = r.result[0];
eq('first stop drives from the hub; check-in, check-out, note, GX One technician', [w1.ids.travel.from, w1.ids.travel.source, w1.ids.checkIn, w1.ids.checkOut, w1.ids.etaWindow, w1.ids.dispatcherNote, w1.technician, w1.ids.teamMembersInGxOne, w1.ids.customerConfirmation, w1.date, w1.ids.nextNumber],
  [{ kind: 'hub', name: 'GlobalXtreme HQ', latitude: -8.66, longitude: 115.15 }, 'road', '02/12/2026 09:25:00', '02/12/2026 09:58:00', null, { text: 'Bawa ONT cadangan', by: 'Andry', at: '02/12/2026 08:00:00' }, { employeeId: 'GX0101', fullName: 'Awa Saputra' }, [{ fullName: 'Ahmad Basit', employeeId: 'GX0102' }], { code: 'confirmed', name: 'Confirmed' }, '02/12/2026', 'WWR-2']);
eq('GX One id, start and end date = day of the work, start and end time', [w1.id, w2.id, w1.startDate, w1.endDate, w1.ids.startDate, w1.ids.endDate, w1.ids.startAt, w1.ids.endAt, w2.ids.startAt, w2.ids.endAt, w1.ids.carriedOver],
  ['127001-91d4f719-0582-4d90-9a93-be36b60b65cf', null, '02/12/2026', '02/12/2026', '02/12/2026', '02/12/2026', '02/12/2026 09:25:00', '02/12/2026 09:58:00', '02/12/2026 10:31:00', '02/12/2026 11:16:00', false]);
{ // work past midnight on the last day of the month: endDate is the next day only then
  const D = 29 * 864e5, s31 = { ...snap, next: [], cx: [], rows: snap.rows.map(x => ({ ...x, eta: x.eta + D, end: x.end + D, ci: x.ci && x.ci + D, co: x.co && x.co + D })) };
  s31.rows[1] = { ...s31.rows[1], eta: Date.UTC(2026, 11, 31, 15, 10), end: Date.UTC(2026, 11, 31, 16, 30) };   // 23:10 to 00:30 WITA
  post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-31', snap: s31 });
  eq('end date over a month end only when the work runs past midnight', get({ key: K, date: '31/12/2026' }).result.map(x => [x.number, x.startDate, x.endDate]), [['WWR-1', '31/12/2026', '31/12/2026'], ['WWR-2', '31/12/2026', '01/01/2027']]);
  eq('a list of another date with the times of 2 Dec: none of it is work of that date', (() => { post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-29', snap }); return get({ key: K, date: '29/12/2026' }).pagination.total; })(), 0);
}
eq('confirmation names match the IDS dropdown', ['none', 'noresp', 'cancel'].map(c => { post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-30', snap: { ...snap, next: [], cx: [], rows: [{ ...snap.rows[1], conf: c, eta: snap.rows[1].eta + 28 * 864e5, end: snap.rows[1].end + 28 * 864e5 }] } }); return get({ key: K, date: '30/12/2026' }).result[0].ids.customerConfirmation; }),
  [{ code: 'notContacted', name: 'Not contacted' }, { code: 'noAnswer', name: 'No answer' }, { code: 'cancelled', name: 'Cancelled' }]);
eq('navigation link', w1.ids.navigationUrl, 'https://www.google.com/maps/dir/?api=1&destination=-8.65,115.16');
const w3 = get({ key: K, includeDeferred: 'true' }).result[2];
eq('H+1 row', [w3.ids.status, w3.ids.sequence, w3.ids.team, w3.ids.travel, w3.ids.deferredReason, w3.ids.customerConfirmation.code], [{ code: 'next', name: 'Ditunda ke hari kerja berikutnya (H+1)' }, null, null, null, 'customer', 'rescheduleRequested']);
eq('by technician', get({ key: K, employeeId: 'gx0102' }, 'work-orders').result.map(x => x.number), ['WWR-1', 'WWR-2']);
eq('by technician: unknown', get({ key: K, employeeId: 'GX9' }, 'work-orders').pagination.total, 0);
eq('by CID path (spaces ignored)', get({ key: K }, 'work-orders/cid/250130500').result.map(x => x.number), ['WWR-2']);
eq('by WO path: one object', [get({ key: K }, 'work-orders/wwr-2').result.number, get({ key: K }, 'work-orders/WWR-77').status.code], ['WWR-2', 404]);
eq('path as a parameter (what the gateway sends)', [get({ key: K, action: 'schedule', path: 'work-orders/cid/250130500' }).result.map(x => x.number), get({ key: K, action: 'schedule', path: 'work-orders/WWR-2' }).result.number, get({ key: K, action: 'schedule', path: 'work-orders', limit: '1' }).pagination.totalPage], [['WWR-2'], 'WWR-2', 2]);
eq('action form', [get({ key: K, action: 'schedule', number: 'WWR-1' }).result.number, get({ key: K, action: 'schedule', cid: '250130403' }).result.length], ['WWR-1', 1]);
eq('filters', [get({ key: K, typeCodes: 'WCM' }).pagination.total, get({ key: K, companyOffice: 'bali' }).pagination.total, get({ key: K, team: '1' }).pagination.total, get({ key: K, status: 'scheduled,next' }).pagination.total,
  get({ key: K, status: 'scheduled,next', includeDeferred: 'true' }).pagination.total, get({ key: K, includeDeferred: 'false' }).pagination.total, get({ key: K, includeCancelled: 'true' }).pagination.total,
  get({ key: K, includeCancelled: 'true', includeDeferred: 'true' }).pagination.total], [0, 2, 2, 1, 2, 2, 3, 4]);
eq('paging', [get({ key: K, limit: '1', page: '2' }).result.map(x => x.number), get({ key: K, limit: '1' }).pagination], [['WWR-2'], { page: 1, limit: 1, total: 2, totalPage: 2 }]);
eq('next day: nothing of yesterday by default', [get({ key: K, date: '03/12/2026' }).result, get({ key: K, date: '04/12/2026' }).result, get({ key: K, date: '2026-12-02' }).pagination.total, get({ key: K, date: 'besok' }).status.code], [[], [], 2, 400]);
eq('next day: includeCarriedOver=true adds the unfinished stop of yesterday, with its own dates', get({ key: K, date: '03/12/2026', includeCarriedOver: 'true' }).result.map(x => [x.number, x.ids.carriedOver, x.startDate, x.endDate, x.ids.status.code]),
  [['WWR-2', true, '02/12/2026', '02/12/2026', 'scheduled']]);
eq('by WO number: with a date only that date; without a date the last days are searched', [get({ key: K, date: '03/12/2026' }, 'work-orders/WWR-2').status.code, get({ key: K, date: '03/12/2026', includeCarriedOver: 'true' }, 'work-orders/WWR-2').result.number,
  get({ key: K, date: '02/12/2026' }, 'work-orders/WWR-3').result.ids.status.code, get({ key: K, date: '02/12/2026' }, 'work-orders/WWR-9').result.ids.status.code, get({ key: K }, 'work-orders/WWR-1').result.ids.date],
  [404, 'WWR-2', 'next', 'cancel', '02/12/2026']);
eq('Authorization value from the gateway, with or without Bearer', [get({ key: 'Bearer ' + K }).status.code, get({ key: ' ' + K + ' ' }).status.code, get({ key: 'Bearer x' }).status.code], [200, 200, 401]);
eq('admin access key works too', get({ key: 'ka' }).status.code, 200);
eq('dispatcher key does not', get({ key: 'kd' }).status.code, 401);
// GX One id stays after the WO is Closed (it left GX One's open list, so wo.gs no longer knows it).
{
  delete IDMAP['WWR-1'];
  const closed = { ...snap, rows: [{ ...snap.rows[0], gs: 'Closed' }, snap.rows[1]] };
  post('kd', { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap: closed });
  eq('Closed WO keeps its GX One id', get({ key: K }, 'work-orders/WWR-1').result.id, '127001-91d4f719-0582-4d90-9a93-be36b60b65cf');
  // An id never seen in the list (the WO was already Closed) is read once from GX One and then kept.
  [...G.cache.keys()].filter(k => /^gxsch_noid_/.test(k)).forEach(k => G.cache.delete(k));   // earlier calls asked already
  FETCH.calls.length = 0; FETCH.map['WWR-2'] = '127009-2222';
  const a = get({ key: K }).result.map(x => [x.number, x.id]);
  FETCH.map = {};
  const b = get({ key: K }).result.map(x => [x.number, x.id]);
  eq('missing id: read from GX One once, then kept', [a, b, FETCH.calls], [[['WWR-1', '127001-91d4f719-0582-4d90-9a93-be36b60b65cf'], ['WWR-2', '127009-2222']], [['WWR-1', '127001-91d4f719-0582-4d90-9a93-be36b60b65cf'], ['WWR-2', '127009-2222']], [['WWR-2']]]);
  eq('id not found on GX One: asked once per 15 minutes', (() => { FETCH.calls.length = 0; get({ key: K, includeDeferred: 'true' }); get({ key: K, includeDeferred: 'true' }); return FETCH.calls; })(), [['WWR-3']]);
  IDMAP['WWR-1'] = '127001-91d4f719-0582-4d90-9a93-be36b60b65cf';
}
// A route row started on an earlier day is not work of this date.
{
  const D = 864e5, old = { ...snap, next: [], cx: [], rows: [{ ...snap.rows[1], wo: 'WCM-6', eta: snap.rows[1].eta - D, end: snap.rows[1].end - D }, { ...snap.rows[0], wo: 'WCM-5', ci: at(9, 0) - 2 * D, co: at(10, 0) - 2 * D }] };
  post('kd', { type: 'WCM', branch: 'GlobalXtreme Bali', date: '2026-12-01', snap: old });
  eq('row checked in on an earlier day is left out', get({ key: K, typeCodes: 'WCM', date: '01/12/2026' }).result.map(x => x.number), ['WCM-6']);
}
// Cache emptied (6 hours, or evicted): the Drive copy answers.
G.cache.clear();
eq('after the cache is emptied', get({ key: K }).result.map(x => x.number), ['WWR-1', 'WWR-2']);
// Old snapshots: 40 minutes without a new one today → fresh false; tomorrow's plan stays fresh.
post('kd', { type: 'WCM', branch: 'GlobalXtreme Malang', date: '2026-12-03', snap: { ...snap, next: [], rows: snap.rows.map(x => ({ ...x, wo: x.wo.replace('WWR', 'WCM'), code: 'scheduled', eta: x.eta + 864e5, end: x.end + 864e5, ci: null, co: null })) } });
const L2 = (() => { const S = gasStub(NOW + 40 * 60000); [...G.cache].forEach(([k, v]) => S.cache.set(k, v)); [...G.props].forEach(([k, v]) => S.props.set(k, v)); [...G.files].forEach(([k, v]) => S.files.set(k, v));
  return new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'NOWMS',
    'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\nfunction gxJson_(o) { return o; } function gxUser_() { return null; }\n' +
    readFile('apps-script/schedule.gs') + '\nreturn { gxSchedApi_, gxSchedApiPost_ };')(S.CacheService, S.PropertiesService, S.DriveApp, S.LockService, S.Utilities, S.Logger, NOW + 40 * 60000); })();
eq('stale today, tomorrow fine (Malang in WIB)', [L2.gxSchedApiPost_({ token: K, path: 'work-orders' }).result[1].ids.fresh, L2.gxSchedApiPost_({ token: K, path: 'work-orders', query: { date: '03/12/2026' } }).result.map(x => [x.number, x.ids.fresh, x.ids.eta, x.ids.etaWindow && x.ids.etaWindow.timezone])],
  [false, [['WCM-1', true, '03/12/2026 08:20:00', 'WIB'], ['WCM-2', true, '03/12/2026 09:31:00', 'WIB']]]);
// Cleaning: long text is cut, odd values dropped.
const big = post('ka', { type: 'WCM', branch: 'X', date: '2026-12-02', snap: { teams: [{ n: 1, name: 'x'.repeat(500), tx: 'nope' }], rows: [{ wo: 'W'.repeat(99), lat: 'abc', team: 0, seq: 1, fl: ['y'.repeat(999)] }], next: 'x', cx: null } });
eq('cleaned', big.sched.rows, 1);
const cl = get({ key: K, typeCodes: 'WCM', companyOffice: 'X' }).result[0];
eq('cleaned values', [cl.number.length, cl.latitude, cl.ids.team.name.length, cl.ids.team.technicians, cl.ids.warnings[0].length], [40, null, 60, [], 200]);
// Log of gxScheduleTest has no customer or technician names.
api.gxScheduleTest; const T0 = load(); T0.api.gxSchedPost_(T0.users.kd, { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap }); T0.api.gxScheduleTest();
eq('test log', [/WWR · GlobalXtreme Bali · 02\/12\/2026: 2 WO di 1 team, 1 H\+1/.test(T0.G.log), /Budi|Sari|Awa|GX0101/.test(T0.G.log)], [true, false]);
// roles.gs routes the path and the POST.
const R = new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'ContentService', 'SpreadsheetApp',
  readFile('apps-script/roles.gs') + readFile('apps-script/schedule.gs') + '\ngxJson_ = o => o; gxUser_ = k => k === "kd" ? { name: "D", role: "dispatcher", menus: ["dispatch"] } : null; return { doGet, doPost };')(G.CacheService, G.PropertiesService, G.DriveApp, G.LockService, G.Utilities, G.Logger, {}, {});
eq('roles.gs: GET with the token in the URL is refused', [R.doGet({ parameter: { key: K }, pathInfo: 'work-orders' }).status.code, R.doGet({ parameter: { key: K, action: 'schedule' } }).status.code], [400, 400]);
const gw = body => R.doPost({ postData: { contents: JSON.stringify(body) } });
eq('roles.gs: POST from the gateway reaches the API', [gw({ action: 'schedule', token: K, path: 'work-orders', query: {} }).pagination.total, gw({ action: 'schedule', token: 'x', path: 'work-orders' }).status.code,
  gw({ action: 'schedule', token: K, path: 'work-orders/WWR-2', query: {} }).result.number, gw({ action: 'schedule', token: K, path: 'work-orders', query: { key: 'kd', typeCodes: 'WCM' } }).pagination.total], [get({ key: K }).pagination.total, 401, 'WWR-2', get({ key: K, typeCodes: 'WCM' }).pagination.total]);
eq('roles.gs: POST sched', R.doPost({ postData: { contents: JSON.stringify({ action: 'sched', key: 'kd', src: 'live', type: 'WWR', branch: 'B', date: '2026-12-02', snap }) } }).sched.ok, true);
// wo.gs keeps GX One's id of each work order for the schedule API.
{
  const S = gasStub(NOW);
  const W = new Function('CacheService', 'PropertiesService', 'Utilities', 'Logger', readFile('apps-script/wo.gs') + '\nreturn { gxWoIdSave_, gxWoIds_, gxWoMap_: () => ({}) };')(S.CacheService, S.PropertiesService, S.Utilities, S.Logger);
  eq('wo.gs: no ids yet', W.gxWoIds_(), {});
  const raw = [{ id: '127001-91d4f719-0582-4d90-9a93-be36b60b65cf', number: 'wwr-1' }, { id: '127002-aaaa', workOrderNumber: 'WCM-7' }, { number: 'WWR-8' }, { id: 'x', number: 'bad' }];
  for (let i = 0; i < 3000; i++) raw.push({ id: '13' + i + '-91d4f719-0582-4d90-9a93-be36b60b65cf', number: 'WWR-' + (100000 + i) });
  W.gxWoIdSave_(raw, {});
  const ids = W.gxWoIds_();
  eq('wo.gs: ids by WO number, many cache parts', [ids['WWR-1'], ids['WCM-7'], ids['WWR-8'], ids.BAD, Object.keys(ids).length, +S.cache.get('gxwoid_n') > 1], ['127001-91d4f719-0582-4d90-9a93-be36b60b65cf', '127002-aaaa', undefined, undefined, 3002, true]);
}
// Evening: the day's list is frozen. A plan for the next day made on today's board does not replace it.
{
  const S = gasStub(NOW), T20 = Date.UTC(2026, 11, 2, 12, 0);   // 20:00 WITA
  const mk = (now) => new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'USERS', 'NOWMS',
    'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
    'function gxJson_(o) { return o; } function gxUser_(k) { return USERS[k] || null; } function gxIdsType_(t) { return t === "WCM" ? "WCM" : "WWR"; } function gxIdsCanUse_() { return true; }\n' +
    readFile('apps-script/schedule.gs') + '\nreturn { gxSchedPost_, gxSchedApiPost_ };')(S.CacheService, S.PropertiesService, S.DriveApp, S.LockService, S.Utilities, S.Logger, users, now);
  // Each instance sets the global Date clock when it is made: make it right before it is used.
  S.props.set('GX_SCHEDULE_KEY', 'k1');
  mk(NOW).gxSchedPost_(users.kd, { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap });
  const tomorrow = { ...snap, next: [], rows: [{ ...snap.rows[1], code: 'onsite', ci: at(19, 40), team: 0, seq: 1 }, { ...snap.rows[0], wo: 'WWR-50', code: 'scheduled', ci: null, co: null, team: 0, seq: 2 }] };
  const B = mk(T20), res = B.gxSchedPost_(users.kd, { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap: tomorrow });
  const out = B.gxSchedApiPost_({ token: 'k1', path: 'work-orders', query: { date: '02/12/2026', includeDeferred: 'true' } }).result;
  eq('frozen day: same work orders, check-in still updated, new plan not added', [res.sched.ok, out.map(x => [x.number, x.ids.status.code, x.ids.checkIn, x.ids.sequence])],
    [true, [['WWR-1', 'done', '02/12/2026 09:25:00', 1], ['WWR-2', 'onsite', '02/12/2026 19:40:00', 2], ['WWR-3', 'next', null, null]]]);
  eq('before 19:00 the snapshot is replaced as before', (() => { mk(NOW).gxSchedPost_(users.kd, { type: 'WWR', branch: 'GlobalXtreme Bali', date: '2026-12-02', snap: tomorrow }); return mk(NOW).gxSchedApiPost_({ token: 'k1', path: 'work-orders', query: {} }).result.map(x => x.number); })(), ['WWR-2', 'WWR-50']);
}
// wo.gs: ids are merged and kept 7 days after the WO left the open list; ids of Closed WO can be read one by one.
{
  const S = gasStub(NOW), D = 864e5;
  const mk = (now) => new Function('CacheService', 'PropertiesService', 'Utilities', 'Logger', 'NOWMS',
    'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
    readFile('apps-script/wo.gs') + '\ngxWoMap_ = () => ({}); gxWoMode_ = () => "live"; gxWoMany_ = nos => nos.map(no => no === "WWR-77" ? { status: { code: 200 }, result: { id: "127077-x", number: no } } : null);\nreturn { gxWoIdSave_, gxWoIds_, gxWoIdFetch_ };')(S.CacheService, S.PropertiesService, S.Utilities, S.Logger, now);
  const W = mk(NOW);
  W.gxWoIdSave_([{ id: 'id-1', number: 'WWR-1' }, { id: 'id-2', number: 'WWR-2' }], {});
  mk(NOW + 3 * D).gxWoIdSave_([{ id: 'id-2', number: 'WWR-2' }], {});
  eq('wo.gs: id of a WO that left the open list is kept', mk(NOW + 3 * D).gxWoIds_(), { 'WWR-1': 'id-1', 'WWR-2': 'id-2' });
  mk(NOW + 9 * D).gxWoIdSave_([{ id: 'id-2', number: 'WWR-2' }], {});
  eq('wo.gs: dropped after 7 days unseen', mk(NOW + 9 * D).gxWoIds_(), { 'WWR-2': 'id-2' });
  eq('wo.gs: id read from GX One one by one', [mk(NOW + 9 * D).gxWoIdFetch_(['wwr-77', 'WWR-78']), mk(NOW + 9 * D).gxWoIds_()['WWR-77']], [{ 'WWR-77': '127077-x' }, '127077-x']);
  S.cache.clear(); S.cache.set('gxwoid_n', '1'); S.cache.set('gxwoid_0', JSON.stringify({ 'WWR-5': 'old-5' }));
  eq('wo.gs: older stored form still read', mk(NOW).gxWoIds_(), { 'WWR-5': 'old-5' });
}
print(n - bad + ' of ' + n + ' checks passed');
