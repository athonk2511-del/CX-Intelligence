// Early stop report. Run from the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/early_stop.test.mjs
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = globalThis.location || { origin: '', href: '', search: '', pathname: '' };
const { earlyStops, addMonths } = await import('../gxdata.js');
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const NOW = new Date(2026, 11, 1), D = (y, m, d) => new Date(y, m - 1, d), f = d => d.toDateString();
eq('month end', [f(addMonths(D(2025, 11, 30), 3)), f(addMonths(D(2024, 11, 30), 3)), f(addMonths(D(2025, 1, 31), 1))], [f(D(2026, 2, 28)), f(D(2025, 2, 28)), f(D(2025, 2, 28))]);
let id = 0;
const R = (st, start, o = {}) => { id++; return [o.co || ('-8.' + id + ', 115.' + id), st, o.name || ('Nama ' + id), o.ph || '', o.br || 'GlobalXtreme Bali', start, o.exp || '', o.plan || 'Lite 100', o.grace || '', '', o.cid || ('C' + id)]; };
// A cancelled-free active account fixes the data date at 01/12/2026; it is taken off every count below.
const run = (rows, cls = [], nx = []) => earlyStops(rows.concat([R('Active', '01/12/2026')]), cls, nx, NOW);
const S = r => r.win.map(w => [w.term, w.blk]), N = r => r.win.map(w => w.n - 1);
const T = (s, o) => S(run([R('Termination', s, o)]));
// The case of 2026-12-01: active 1 Jan 2026, due 1 Jan 2027, expired 1 Feb 2027, terminated during the contract.
const C = (asof, st) => { const [d, m, y] = asof.split('/').map(Number); return S(earlyStops([R(st, '01/01/2026', { exp: '01/02/2027', grace: '01/02/2027' }), R('Active', asof)], [], [], new Date(y, m - 1, d))); };
eq('terminated, read on 15 Mar 2026', C('15/03/2026', 'Termination'), [[1, 0], [1, 0], [1, 0]]);
eq('terminated, read on 15 May 2026', C('15/05/2026', 'Termination'), [[0, 0], [1, 0], [1, 0]]);
eq('terminated, read on 1 Dec 2026', C('01/12/2026', 'Termination'), [[0, 0], [0, 0], [1, 0]]);
eq('terminated, read on 1 Mar 2027: not within 12 months', C('01/03/2027', 'Termination'), [[0, 0], [0, 0], [0, 0]]);
eq('still active', C('15/03/2026', 'Active'), [[0, 0], [0, 0], [0, 0]]);
eq('blocked', C('15/03/2026', 'Blocked'), [[0, 1], [0, 1], [0, 1]]);
// less than, not up to
eq('exactly 3 months ago is not less than 3', T('01/09/2026'), [[0, 0], [1, 0], [1, 0]]);
eq('a day less', T('02/09/2026'), [[1, 0], [1, 0], [1, 0]]);
eq('exactly 6 / a day less', [T('01/06/2026'), T('02/06/2026')], [[[0, 0], [0, 0], [1, 0]], [[0, 0], [1, 0], [1, 0]]]);
eq('exactly 12 / a day less', [T('01/12/2025'), T('02/12/2025')], [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [1, 0]]]);
eq('expiration, grace and clock time change nothing', [T('02/09/2026 23:59', { exp: '02/09/2030', grace: '02/10/2030' }), T('02/09/2026', { exp: '01/01/2020' })], [[[1, 0], [1, 0], [1, 0]], [[1, 0], [1, 0], [1, 0]]]);
let r = run([R('Termination', '01/09/2026')]); eq('first day of each window', r.from.map(f), [f(D(2026, 9, 2)), f(D(2026, 6, 2)), f(D(2025, 12, 2))]);
r = earlyStops([R('Termination', '30/11/2025'), R('Active', '28/02/2026')], [], [], D(2026, 2, 28)); eq('month end: 30 Nov to 28 Feb is 3 months', [S(r)[0], f(r.from[0])], [[0, 0], f(D(2025, 12, 1))]);
r = run([R('Graced', '01/11/2026'), R('Inactive', '01/11/2026'), R('Termination in Progress', '01/11/2026'), R(' termination ', '01/11/2026'), R('BLOCKED', '01/11/2026'), R('Pending', '01/11/2026'), R('Cancel Installation', '01/11/2026'), R('Termination', ''), R('Blocked', ''), R('Termination', '05/12/2026')]);
eq('status groups', [N(r)[0], S(r)[0], r.rec.notStarted, r.rec.noStart, r.noStartStop, r.rec.future, r.ok], [5, [1, 1], 2, 2, 2, 1, true]);
// change ownership
r = run([R('Change Ownership', '01/10/2026', { cid: 'X1' }), R('Termination', '10/10/2026', { cid: 'X1' }), R('Change Ownership', '01/02/2026')]);
eq('change ownership marked and left out, with the account under the same CID', [S(r)[2], N(r)[2], r.marks.ownership, r.rec.ownership, r.ignored.length, r.ok], [[0, 0], 0, [2, 2, 3], 3, 3, true]);
// relocation
const rel = (o1, o2, st = 'Termination', st2 = 'Active') => run([R(st, '10/01/2026', { name: 'Budi', cid: 'OLD1', exp: '01/02/2027', ...o1 }), R(st2, '01/10/2026', { name: ' budi', cid: 'NEW1', exp: '01/10/2027', ...o2 })]);
r = rel(); eq('relocation in mid-contract: left out, the new account is not a new customer', [S(r)[2], N(r), r.marks.relocation, r.kept, r.ignored[0].to, r.ok], [[0, 0], [0, 0, 1], [0, 0, 1], 1, 'NEW1', true]);
r = rel({}, {}, 'Blocked'); eq('blocked and moved', [S(r)[2], r.marks.relocation[2]], [[0, 0], 1]);
r = rel({}, {}, 'Termination', 'Blocked'); eq('moved, then blocked: one stop, at the old start', [S(r), r.marks.relocation[2]], [[[0, 0], [0, 0], [0, 1]], 1]);
r = rel({ name: 'A', ph: '0812-3456-7890' }, { name: 'B', ph: '+62 812 3456 7890' }); eq('by phone', r.marks.relocation[2], 1);
r = rel({ name: 'Other' }); eq('another customer', [S(r)[2], r.marks.relocation[2], N(r)], [[1, 0], 0, [1, 1, 2]]);
r = rel({}, {}, 'Termination', 'Termination'); eq('both ended: two accounts stopped', [S(r)[2], r.marks.relocation[2]], [[2, 0], 0]);
r = rel({ exp: '10/03/2026' }); eq('new account long after the old one ended: a stop, and a new customer', [S(r)[2], N(r)], [[1, 0], [1, 1, 2]]);
r = run([R('Termination', '10/05/2026', { name: 'Budi' }), R('Active', '10/01/2026', { name: 'Budi' })]); eq('an older second account is no relocation', [S(r)[2], r.marks.relocation[2]], [[1, 0], 0]);
r = run([R('Termination', '10/01/2020', { name: 'Budi', exp: '10/10/2026' }), R('Termination', '02/10/2026', { name: 'Budi2' }), R('Active', '05/10/2026', { name: 'Budi' })]); eq('an old customer who moved is not new', [N(r), S(r)[0]], [[1, 1, 1], [1, 0]]);
r = run([R('Termination', '10/10/2026', { name: 'Budi', co: '-8.1, 115.1' }), R('Active', '20/10/2026', { name: 'Budi', co: '-8.1, 115.1' })]); eq('same place: a swap', [S(r)[0], r.marks.swap[0], N(r)[0]], [[0, 0], 1, 1]);
r = run([R('Termination', '10/10/2026'), R('Active', '20/01/2020')], ['swap'], [1]); eq('swap found by the record scan', [S(r)[0], r.marks.swap[0], r.ok], [[0, 0], 1, true]);
r = run([R('Termination', '01/10/2026', { cid: 'D1' }), R('Termination', '01/10/2026', { cid: 'D1' }), R('Active', '01/08/2026', { cid: 'E1' }), R('Termination', '01/08/2026', { cid: 'E1' })]); eq('listed twice: once; running and terminated: reported', [S(r)[0], r.rec.duplicate, r.conflicts, r.ok], [[1, 0], 1, 1, true]);
r = run([R('Termination', '01/10/2026', { cid: '-' }), R('Termination', '01/10/2026', { cid: '-' }), R('Termination', '01/10/2026', { cid: '0' }), R('Termination', '01/10/2026', { cid: '0' })]); eq('a dash or zero is no CID', [S(r)[0], r.rec.duplicate], [[4, 0], 0]);
// ---- independent recount on random data, with dates as yyyymmdd numbers and no shared code ----
let sd = 7; const rnd = k => { sd = (sd * 1103515245 + 12345) % 2147483648; return Math.floor(sd / 2147483648 * k); };
const ds = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const ymd = t => { const m = /^(\d+)\/(\d+)\/(\d+)/.exec(t); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; };
const plus = (v, k) => { let y = Math.floor(v / 10000), m = Math.floor(v / 100) % 100 + k, d = v % 100; while (m > 12) { m -= 12; y++; } const L = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; return y * 10000 + m * 100 + Math.min(d, L); };
for (let q = 0; q < 60; q++) {
  const as = new Date(2026, q % 12, 1 + rnd(28)), AS = as.getFullYear() * 10000 + (as.getMonth() + 1) * 100 + as.getDate(), rows = [], ST = ['Termination', 'Active', 'Active', 'Active', 'Blocked', 'Change Ownership', 'Pending', 'Graced'];
  for (let i = 0; i < 500; i++) { const s = new Date(as.getFullYear(), as.getMonth(), as.getDate() - rnd(500)); rows.push(R(ST[rnd(8)], rnd(30) ? ds(s) : '', { exp: ds(new Date(s.getTime() + rnd(700) * 864e5)), name: 'N' + rnd(260), br: 'GlobalXtreme ' + ['Bali', 'Malang'][rnd(2)], plan: ['Lite', 'Signature'][rnd(2)] })); }
  rows.push(R('Active', ds(as), { name: 'fix' }));
  const o = earlyStops(rows, [], [], as);
  // Relocation by a plain search over all pairs.
  const X = rows.map(x => ({ st: x[1], nm: x[2], s: ymd(x[5]), e: x[6] })), day = t => { const m = /^(\d+)\/(\d+)\/(\d+)/.exec(t); return Math.round(Date.UTC(+m[3], +m[2] - 1, +m[1]) / 864e5); }, num = v => Math.round(Date.UTC(Math.floor(v / 1e4), Math.floor(v / 100) % 100 - 1, v % 100) / 864e5);
  const to = X.map((a, i) => { if (!(a.st === 'Termination' || a.st === 'Blocked') || !a.s) return -1; let best = -1; X.forEach((b, k) => { if (k === i || b.nm !== a.nm || !b.s || b.st === 'Change Ownership' || b.st === 'Termination' || (a.st === 'Blocked' && b.st === 'Blocked') || b.s <= a.s || num(b.s) > day(a.e) + 14) return; if (best < 0 || b.s < X[best].s) best = k; }); return best; });
  const begin = i => { let s = X[i].s; to.forEach((t, k) => { if (t === i) { const z = begin(k); if (z < s) s = z; } }); return s; };
  const want = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let nrel = 0;
  X.forEach((a, i) => { if (!a.s || a.st === 'Change Ownership' || a.st === 'Pending') return; if (to[i] >= 0) { nrel++; return; } const s = begin(i); [3, 6, 12].forEach((h, k) => { if (plus(s, h) > AS) { want[k][0]++; if (a.st === 'Termination') want[k][1]++; if (a.st === 'Blocked') want[k][2]++; } }); });
  eq('random ' + q, [o.ok, o.win.map(w => [w.n, w.term, w.blk]), o.rec.relocation], [true, want, nrel]);
}
print((n - bad) + ' of ' + n + ' checks passed');
