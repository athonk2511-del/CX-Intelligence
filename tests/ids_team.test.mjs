// FO Maintenance role (roles.gs: role "team", action "idsteam") with stubbed Apps Script services. From the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/ids_team.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const NOW = Date.UTC(2026, 11, 3, 1, 0);   // 09:00 WITA, 3 Dec 2026
const G = gasStub(NOW);
const users = { a1: { name: 'Owner', role: 'admin', key: 'ka', menus: [] }, t1: { name: 'FO Andi', role: 'team', key: 'kt', menus: ['dispatchWcm'] },
  v1: { name: 'View', role: 'viewer', key: 'kv', menus: ['dispatchWcm'] }, d1: { name: 'Disp', role: 'dispatcher', key: 'kd', menus: ['dispatchWcm'] }, x1: { name: 'Odd', role: 'boss', key: 'kx', menus: ['dispatchWcm'] } };
G.props.set('GX_USERS', JSON.stringify(users));
const R = new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'ContentService', 'SpreadsheetApp', 'NOWMS',
  'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
  readFile('apps-script/roles.gs') + '\ngxJson_ = o => o; gxIsOwnerKey_ = () => false; return { doPost, gxUser_, gxIdsLoad_, gxIdsSave_ };')(G.CacheService, G.PropertiesService, G.DriveApp, G.LockService, G.Utilities, G.Logger, {}, {}, NOW);
const post = b => R.doPost({ postData: { contents: JSON.stringify(b) } });
eq('roles', ['ka', 'kt', 'kv', 'kd', 'kx'].map(k => R.gxUser_(k).role), ['admin', 'team', 'viewer', 'dispatcher', 'dispatcher']);
// A shared WCM plan: today for Bali, tomorrow for Bali, and an old one for Malang.
const plan = (date, extra) => ({ date, home: [0, 0], teams: [['WCM-1', 'WCM-2'], ['WCM-3']], next: ['WCM-9'], why: {}, manual: { 'WCM-2': 1 }, nm: ['Rinto K. & Mochammad', ''],
  tx: [{ gx: 'Rinto K. Nduhang|GX1, Mochammad Ade|GX2', gxd: date, gxn: 'Rinto K. & Mochammad', auto: 1, app: 'dev7' }, null], ev: [], ...extra });
const st0 = { rev: 5, at: 0, by: '', cfg: { teams: 2 }, revs: { cfg: 1, 'plan:Bali': 3, 'plan:Bali@2026-12-04': 1, 'plan:Malang': 2, 'meta:WCM-1': 1 },
  plans: { Bali: plan('2026-12-03'), 'Bali@2026-12-04': plan('2026-12-04', { day: true }), Malang: plan('2026-12-02') }, meta: { 'WCM-1': { conf: 'ok', stat: 'checkin' } }, log: [] };
R.gxIdsSave_('WCM', JSON.parse(JSON.stringify(st0)));
const load = () => R.gxIdsLoad_('WCM', true);
// FO Maintenance cannot use the normal plan save, history, tracking, schedule snapshot or AI.
['ids', 'idshist', 'track', 'sched', 'ai'].forEach(a => eq('team role blocked: ' + a, post({ action: a, key: 'kt', type: 'WCM', src: 'live', base: { 'plan:Bali': 3 }, parts: { 'plan:Bali': { date: 'x' } } }).error, 'View only: this account cannot change the plan.'));
eq('plan untouched after blocked saves', JSON.stringify(load().plans), JSON.stringify(st0.plans));
// Rename and technicians of one team.
let r = post({ action: 'idsteam', key: 'kt', type: 'WCM', plan: 'Bali', date: '2026-12-03', n: 1, name: '  Budi   & Wayan ', tx: { gx: 'Budi Santoso|GX5, Wayan|GX6', gxd: '2026-12-03', gxn: 'Budi & Wayan', auto: 0, off: 0 }, msg: 'Team 2 renamed to Budi & Wayan.' });
let S = load(), B = S.plans.Bali;
eq('saved', [r.error || null, B.nm, B.tx[1], S.revs['plan:Bali'], S.rev, S.by], [null, ['Rinto K. & Mochammad', 'Budi & Wayan'], { gx: 'Budi Santoso|GX5, Wayan|GX6', gxd: '2026-12-03', gxn: 'Budi & Wayan', auto: 0, off: 0 }, 4, 6, 'FO Andi']);
eq('the rest of the plan is the same', [B.teams, B.next, B.manual, B.home, B.tx[0], S.meta, S.cfg, S.plans.Malang, S.plans['Bali@2026-12-04']], [st0.plans.Bali.teams, st0.plans.Bali.next, st0.plans.Bali.manual, st0.plans.Bali.home, st0.plans.Bali.tx[0], st0.meta, st0.cfg, st0.plans.Malang, st0.plans['Bali@2026-12-04']]);
eq('logged with the user', [S.log[0].msg, S.log[0].by], ['Team 2 renamed to Budi & Wayan. (Bali)', 'FO Andi']);
// Extra fields sent along are ignored; existing tracker field of the team stays.
post({ action: 'idsteam', key: 'kt', type: 'WCM', plan: 'Bali', date: '2026-12-03', n: 0, tx: { gx: 'Rinto K. Nduhang|GX1', app: 'HACK', teams: [[]] }, teams: [[]], parts: { cfg: null } });
S = load(); B = S.plans.Bali;
eq('only gx fields of the team change', [B.tx[0], B.teams, S.cfg], [{ gx: 'Rinto K. Nduhang|GX1', gxd: '2026-12-03', gxn: 'Rinto K. & Mochammad', auto: 1, app: 'dev7' }, st0.plans.Bali.teams, st0.cfg]);
eq('name is cut to 40 letters', (post({ action: 'idsteam', key: 'kt', type: 'WCM', plan: 'Bali', date: '2026-12-03', n: 1, name: 'x'.repeat(80) }), load().plans.Bali.nm[1].length), 40);
eq('tomorrow\'s plan can be named', [post({ action: 'idsteam', key: 'kt', type: 'WCM', plan: 'Bali@2026-12-04', date: '2026-12-04', n: 0, name: 'Besok A' }).error || null, load().plans['Bali@2026-12-04'].nm[0]], [null, 'Besok A']);
const rv = load().rev;
eq('nothing changed: no new revision', [post({ action: 'idsteam', key: 'kt', type: 'WCM', plan: 'Bali@2026-12-04', date: '2026-12-04', n: 0, name: 'Besok A' }).error || null, load().rev], [null, rv]);
// Refused.
const err = b => post({ action: 'idsteam', type: 'WCM', plan: 'Bali', date: '2026-12-03', n: 0, name: 'Z', ...b }).error || null;
eq('refusals', [err({ key: 'kv' }), err({ key: 'nobody' }), err({ key: 'kt', type: 'WWR' }), err({ key: 'kt', plan: 'Malang', date: '2026-12-02' }), err({ key: 'kt', date: '2026-12-04' }), err({ key: 'kt', n: 9 }), err({ key: 'kt', n: -1 }), err({ key: 'kt', plan: 'Jakarta' })],
  ['View only: this account cannot change the plan.', 'UNAUTHORIZED', 'View only: this account cannot change the plan.', 'Plan hari yang sudah lewat tidak bisa diubah.', 'Plan Bali sudah berubah. Muat ulang halaman, lalu ulangi.', 'Team tidak ada di plan ini.', 'Bad request', 'Plan Jakarta sudah berubah. Muat ulang halaman, lalu ulangi.']);
eq('dispatcher and admin may use it too', [err({ key: 'kd', name: 'D' }), err({ key: 'ka', name: 'A' })], [null, null]);
eq('role editor stores the team role', (() => { const o = R.doPost({ postData: { contents: JSON.stringify({ action: 'users', key: 'ka', op: 'save', data: { id: 't1', name: 'FO Andi', role: 'team', menus: ['dispatchWcm', 'nope'] } }) } }); return o.users.find(u => u.id === 't1'); })().role, 'team');
print((n - bad) + ' of ' + n + ' checks passed');
