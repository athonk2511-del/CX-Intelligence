// schedule.gs LIVE33: startDate/endDate ranges, 404 "Result not found", and the daily archive. Run from the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/schedule_range.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const NOW = Date.UTC(2026, 11, 12, 2, 0);   // Sat 12 Dec 2026 10:00 WITA
const users = { kd: { name: 'Dispatcher', role: 'dispatcher', menus: '*' } };
const G = gasStub(NOW), net = { calls: 0 };
const UrlFetchApp = { fetchAll: reqs => reqs.map(r => { net.calls++; const id = decodeURIComponent(r.url.replace(/^.*\/files\/|\?.*$/g, '')); return G.files.has(id) ? { getResponseCode: () => 200, getContentText: () => G.files.get(id) } : { getResponseCode: () => 404, getContentText: () => '' }; }) };
const ScriptApp = { getOAuthToken: () => 'tok' };
const load = (withNet) => new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'USERS', 'NOWMS', 'UrlFetchApp', 'ScriptApp',
  'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
  'function gxJson_(o) { return o; } function gxUser_(k) { return USERS[k] || null; } function gxIdsType_(t) { return t === "WCM" ? "WCM" : "WWR"; } function gxIdsCanUse_() { return true; }\n' +
  'function gxWoIds_() { return {}; } function gxWoIdFetch_() { return {}; }\n' +
  readFile('apps-script/schedule.gs') + '\nreturn { gxSchedPost_, gxSchedApiPost_, gxScheduleArchiveNow };')(G.CacheService, G.PropertiesService, G.DriveApp, G.LockService, G.Utilities, G.Logger, users, NOW,
  withNet ? UrlFetchApp : undefined, withNet ? ScriptApp : undefined);
const A = load(true), B = load(false);
G.props.set('GX_SCHEDULE_KEY', 'k1');
// One day's snapshot: team 0 = Awa (GX0101), team 1 = Budi (GX0201). Times at that day, WITA.
const day = (iso, jobs) => {
  const [y, m, d] = iso.split('-').map(Number), at = (h, mi) => Date.UTC(y, m - 1, d, h - 8, mi);
  const team = (k, name, id) => ({ n: k + 1, name, tx: [[name, id]], hub: { name: 'GlobalXtreme HQ', lat: -8.66, lng: 115.17 }, s: at(9, 0), e: at(17, 0), lunch: [at(12, 0), at(13, 0)], area: 'Kerobokan' });
  return { teams: [team(0, 'Awa Saputra', 'GX0101'), team(1, 'Budi Santoso', 'GX0201')], next: [], cx: [],
    rows: jobs.map(([wo, t, seq, code, done], i) => ({ wo, cid: '250' + i, uid: 'u' + i, nm: 'C' + i, team: t, seq, of: 3, code, eta: at(9 + seq, 0), end: at(10 + seq, 0), dur: 60, ci: done ? at(9 + seq, 5) : null, co: done ? at(9 + seq, 50) : null, dow: iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) })) };
};
const post = (iso, jobs) => A.gxSchedPost_(users.kd, { type: 'WWR', branch: 'GlobalXtreme Bali', date: iso, snap: day(iso, jobs) });
const get = (q, path, api) => (api || A).gxSchedApiPost_({ token: 'k1', path: path || 'work-orders', query: q });
post('2026-11-20', [['WWR-1', 0, 1, 'done', 1], ['WWR-2', 1, 1, 'done', 1]]);
post('2026-12-05', [['WWR-7', 0, 1, 'resched'], ['WWR-3', 1, 1, 'done', 1]]);
post('2026-12-10', [['WWR-7', 0, 1, 'done', 1], ['WWR-4', 0, 2, 'done', 1], ['WWR-5', 1, 1, 'done', 1]]);
post('2026-12-12', [['WWR-8', 0, 1, 'scheduled'], ['WWR-9', 1, 1, 'scheduled']]);
const dd = r => (r.result || []).map(x => [x.ids.date, x.number]);

eq('archive: days older than 3 days left the Drive copy and went to their own files', [Object.keys(JSON.parse(G.files.get(G.props.get('GX_SCHEDULE_FILE')))).sort(), Object.keys(JSON.parse(G.props.get('GX_SCH_ARCH_2026-11'))), Object.keys(JSON.parse(G.props.get('GX_SCH_ARCH_2026-12')))],
  [['WWR|GlobalXtreme Bali|2026-12-10', 'WWR|GlobalXtreme Bali|2026-12-12'], ['2026-11-20'], ['2026-12-05']]);
{ const r = get({ date: '11/12/2026' }); eq('a date without work orders: 404 Result not found', [r.status, r.result, r.pagination], [{ code: 404, message: 'Result not found' }, [], { page: 1, limit: 100, total: 0, totalPage: 0 }]); }
eq('a filter that finds nothing: 404', get({ employeeId: 'GX9999' }).status.code, 404);
eq('a page past the last: 404', get({ page: '5' }).status.code, 404);
{
  const r = get({ startDate: '01/11/2026', endDate: '12/12/2026', employeeId: 'GX0101' });
  eq('range of one technician: every day, newest first, route order', [r.status.code, dd(r), r.pagination.total],
    [200, [['12/12/2026', 'WWR-8'], ['10/12/2026', 'WWR-7'], ['10/12/2026', 'WWR-4'], ['05/12/2026', 'WWR-7'], ['20/11/2026', 'WWR-1']], 5]);
  eq('range: work dates and status of past days kept', r.result.slice(1, 4).map(x => [x.startDate, x.endDate, x.ids.status.code, x.ids.checkIn]),
    [['10/12/2026', '10/12/2026', 'done', '10/12/2026 10:05:00'], ['10/12/2026', '10/12/2026', 'done', '10/12/2026 11:05:00'], ['05/12/2026', '05/12/2026', 'resched', null]]);
}
eq('range: sort=asc', dd(get({ startDate: '2026-11-01', endDate: '2026-12-12', employeeId: 'GX0101', sort: 'asc' })).map(x => x[1]), ['WWR-1', 'WWR-7', 'WWR-7', 'WWR-4', 'WWR-8']);
eq('range: latestOnly keeps one entry per WO', dd(get({ startDate: '01/11/2026', endDate: '12/12/2026', employeeId: 'GX0101', latestOnly: 'true' })),
  [['12/12/2026', 'WWR-8'], ['10/12/2026', 'WWR-7'], ['10/12/2026', 'WWR-4'], ['20/11/2026', 'WWR-1']]);
eq('range: all technicians, 7 days', dd(get({ startDate: '06/12/2026', endDate: '12/12/2026' })).map(x => x[1]), ['WWR-8', 'WWR-9', 'WWR-7', 'WWR-4', 'WWR-5']);
eq('range: only startDate = that day', dd(get({ startDate: '05/12/2026' })), [['05/12/2026', 'WWR-7'], ['05/12/2026', 'WWR-3']]);
eq('range: a range without work orders: 404', get({ startDate: '21/11/2026', endDate: '04/12/2026' }).status, { code: 404, message: 'Result not found' });
eq('range: paging over days', [dd(get({ startDate: '01/11/2026', endDate: '12/12/2026', limit: '3', page: '2' })), get({ startDate: '01/11/2026', endDate: '12/12/2026', limit: '3' }).pagination],
  [[['10/12/2026', 'WWR-4'], ['10/12/2026', 'WWR-5'], ['05/12/2026', 'WWR-7']], { page: 1, limit: 3, total: 9, totalPage: 3 }]);
eq('range: checks', [get({ startDate: '12/12/2026', endDate: '01/12/2026' }).status, get({ startDate: '01/09/2026', endDate: '12/12/2026' }).status, get({ startDate: 'kemarin' }).status.code, get({ startDate: '10/09/2026', endDate: '11/12/2026' }).status.code],
  [{ code: 400, message: 'startDate must not be after endDate' }, { code: 400, message: 'startDate to endDate may cover at most 93 days (asked: 103)' }, 400, 200]);
eq('by WO number in a range: its latest day', [get({ startDate: '01/11/2026', endDate: '12/12/2026' }, 'work-orders/WWR-7').result.ids.date, get({ startDate: '01/12/2026', endDate: '06/12/2026' }, 'work-orders/WWR-7').result.ids.status.code,
  get({ startDate: '01/12/2026', endDate: '04/12/2026' }, 'work-orders/WWR-7').status], ['10/12/2026', 'resched', { code: 404, message: 'Result not found: work order WWR-7 is not in the IDS schedule of 01/12/2026 to 04/12/2026' }]);
{
  net.calls = 0; const a = dd(get({ startDate: '01/11/2026', endDate: '12/12/2026' })), c1 = net.calls;
  const b = dd(get({ startDate: '01/11/2026', endDate: '12/12/2026' }, null, B));
  eq('archive read: several files at once, same answer without the Drive API', [c1, a.length, JSON.stringify(a) === JSON.stringify(b)], [2, 9, true]);
}
{
  const r = A.gxScheduleArchiveNow(), arch = JSON.parse(G.props.get('GX_SCH_ARCH_2026-12'));
  eq('gxScheduleArchiveNow archives the days of the Drive copy too', Object.keys(arch).sort(), ['2026-12-05', '2026-12-10', '2026-12-12']);
}
eq('a later state of a day replaces the archived one; a past day stays frozen', (() => {
  post('2026-12-12', [['WWR-8', 0, 1, 'scheduled'], ['WWR-9', 1, 1, 'scheduled'], ['WWR-10', 1, 2, 'scheduled']]);
  post('2026-12-10', [['WWR-7', 0, 1, 'done', 1], ['WWR-60', 1, 2, 'scheduled']]);
  A.gxScheduleArchiveNow();
  const ids = JSON.parse(G.props.get('GX_SCH_ARCH_2026-12')), f = d => JSON.parse(G.files.get(ids[d]))['WWR|GlobalXtreme Bali|' + d].snap.rows.map(r => r.wo);
  return [f('2026-12-12'), f('2026-12-10')];
})(), [['WWR-8', 'WWR-9', 'WWR-10'], ['WWR-7', 'WWR-4', 'WWR-5']]);
print(n - bad + ' of ' + n + ' checks passed');
