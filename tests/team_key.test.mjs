// FO Maintenance: which shared plan a view-only screen edits (gxdispatch.js planKey / canTeam). From the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/team_key.test.mjs
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = globalThis.location || { origin: '', href: '', search: '', pathname: '' };
globalThis.setInterval = globalThis.setInterval || (() => 0); globalThis.setTimeout = globalThis.setTimeout || (() => 0);
const { createDispatch } = await import('../gxdispatch.js');
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
// The real methods on a small stand-in object, so no browser or React is needed.
let err = ''; const D = (() => { try { return createDispatch({ type: 'WWR', React: {}, onChange() {} }); } catch (e) { err = String(e); return null; } })();
const M = D ? Object.getPrototypeOf(D) : null;
if (!M || !M.planKey) throw new Error('planner could not be loaded: ' + err);
const plan = date => ({ date, teams: [[], []], next: [], home: [0, 0], nm: [], tx: [] });
const today = plan('2026-12-03'), tomorrow = plan('2026-12-04'), old = plan('2026-12-02');
const mk = (P, ctx, o = {}) => Object.assign(Object.create(M), { st: { plans: { Bali: today, 'Bali@2026-12-04': tomorrow, Malang: old } }, _ctx: { name: 'Bali', P, ...ctx },
  readOnly: true, teamEdit: true, api: { team: () => {} }, _asDay: '2026-12-03' }, o);
const copy = P => ({ ...P, teams: P.teams.map(t => t.slice()) });
eq('today, stored plan', mk(today).planKey(today), 'Bali');
eq('today, view copy', mk(copy(today)).planKey(copy(today)), 'Bali');
eq('tomorrow, view copy (the 2026-12-03 bug)', mk(copy(tomorrow), { pkey: 'Bali@2026-12-04' }).planKey(copy(tomorrow)), 'Bali@2026-12-04');
eq('tomorrow, view copy without pkey', mk(copy(tomorrow)).planKey(copy(tomorrow)), 'Bali@2026-12-04');
eq('a plan of another date is not matched', mk(plan('2026-12-05')).planKey(plan('2026-12-05')), null);
let x = mk(copy(tomorrow), { pkey: 'Bali@2026-12-04' }); eq('FO Maintenance may edit tomorrow (copy)', x.canTeam(), true);
x = mk(copy(today)); eq('FO Maintenance may edit today (copy)', x.canTeam(), true);
x = mk(copy(old), { name: 'Malang' }); eq('past plan stays locked', x.canTeam(), false);
x = mk(copy(tomorrow), {}, { teamEdit: false }); eq('plain viewer stays locked', x.canTeam(), false);
print((n - bad) + ' of ' + n + ' checks passed');
if (bad) throw new Error(bad + ' failed');
