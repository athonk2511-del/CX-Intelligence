globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = globalThis.location || { origin: '', href: '', search: '', pathname: '' };
const { earlyStops, addMonths } = await import('../gxdata.js');
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const NOW = new Date(2026, 11, 1), D = (y, m, d) => new Date(y, m - 1, d), f = d => d.toDateString();
eq('month end', [f(addMonths(D(2025, 11, 30), 3)), f(addMonths(D(2024, 11, 30), 3)), f(addMonths(D(2025, 1, 31), 1)), f(addMonths(D(2025, 10, 15), 3))], [f(D(2026, 2, 28)), f(D(2025, 2, 28)), f(D(2025, 2, 28)), f(D(2026, 1, 15))]);
let id = 0;
const R = (st, start, exp, o = {}) => { id++; return [o.co || ('-8.' + id + ', 115.' + id), st, o.name || ('Nama ' + id), o.ph || '', o.br || 'GlobalXtreme Bali', start, exp, o.plan || 'Lite 100', o.grace || '', o.prod || '', o.cid || ('C' + id)]; };
// An active account fixes the data date at 01/12/2026.
const run = (rows, cls = [], nx = []) => earlyStops(rows.concat([R('Active', '01/12/2026', '01/01/2027')]), cls, nx, NOW);
const T = (s, e, o) => run([R('Termination', s, e, o)]).all;
eq('exactly 3 months is within 3', T('15/01/2026', '15/04/2026'), [1, 0, 0, 0]);
eq('one day more', T('15/01/2026', '16/04/2026'), [0, 1, 0, 0]);
eq('exactly 6', T('15/01/2026', '15/07/2026'), [0, 1, 0, 0]);
eq('6 and a day', T('15/01/2026', '16/07/2026'), [0, 0, 1, 0]);
eq('exactly 12', T('15/01/2025', '15/01/2026'), [0, 0, 1, 0]);
eq('12 and a day', T('15/01/2025', '16/01/2026'), [0, 0, 0, 1]);
eq('leap day start', [T('29/02/2024', '28/02/2025'), T('29/02/2024', '01/03/2025')], [[0, 0, 1, 0], [0, 0, 0, 1]]);
eq('same day', T('15/01/2026', '15/01/2026'), [1, 0, 0, 0]);
eq('clock time is ignored', T('15/01/2026 08:00', '15/04/2026 23:59'), [1, 0, 0, 0]);
eq('grace does not stretch a paid 3 months', T('15/01/2026', '15/04/2026', { grace: '22/04/2026' }), [1, 0, 0, 0]);
eq('grace when expiration is empty', T('15/01/2026', '', { grace: '20/04/2026' }), [0, 1, 0, 0]);
eq('grace when expiration is before the start', T('15/01/2026', '01/01/2026', { grace: '20/04/2026' }), [0, 1, 0, 0]);
let r = run([R('Termination', '15/01/2026', ''), R('Termination', '', '15/04/2026'), R('Termination', '15/01/2026', '01/01/2026'), R('Termination', '15/01/2027', '15/03/2027')]);
eq('unusable dates are reported, not counted', [r.bridge.noEnd, r.bridge.noStart, r.bridge.future, r.bridge.stopped, r.ok], [2, 1, 1, 0, true]);
r = run([R('Termination', '15/10/2026', '15/10/2027')]); eq('expiration after the data date: counted up to the data date', [r.all, r.capped], [[1, 0, 0, 0], 1]);
r = run([R('Blocked', '15/01/2026', '15/03/2026', { grace: '22/04/2026' }), R('Change Ownership', '15/01/2026', '15/03/2026'), R('Cancel Installation', '15/01/2026', '16/01/2026'), R('Pending', '15/01/2026', '16/01/2026'), R('Termination in Progress', '15/01/2026', '15/03/2026'), R('Graced', '15/01/2026', '15/03/2026')]);
eq('blocked apart (by grace); others are not stops', [r.bridge.stopped, r.blocked, r.ownership, r.notStarted, r.active, r.ok], [0, [0, 1, 0, 0], 1, 2, 3, true]);
// swap, relocation, continuation
r = run([R('Termination', '15/01/2026', '15/03/2026'), R('Active', '16/03/2026', '16/03/2027')], ['swap'], [1]);
eq('swap: not a stop, the new account keeps the old start', [r.bridge.swap, r.bridge.stopped, r.cohorts.find(c => c.label === "Jan '26").n, r.cohorts.find(c => c.label === "Mar '26").n, r.returned], [1, 0, 1, 0, 0]);
r = run([R('Termination', '15/01/2024', '15/03/2024'), R('Active', '16/03/2026', '16/03/2027')], ['swap'], [1]);
eq('same address two years later: not a stop, start not taken over', [r.bridge.stopped, r.cohorts.find(c => c.label === "Mar '26").n, r.returned], [0, 1, 1]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { name: 'Budi', cid: 'A' }), R('Termination', '20/03/2025', '20/05/2025', { name: 'budi ', cid: 'B' })]);
eq('continued by an account that ended later: one stop, 4 months', [r.all, r.bridge.continued, r.ok], [[0, 1, 0, 0], 1, true]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { name: 'Budi' }), R('Termination', '30/03/2025', '20/05/2025', { name: 'Budi' })]);
eq('15 days later is a new customer', r.all, [2, 0, 0, 0]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { ph: '0812-3456-7890' }), R('Termination', '10/03/2025', '10/06/2025', { ph: '+62 812 3456 7890' }), R('Termination', '12/06/2025', '01/02/2026', { ph: '081234567890' })]);
eq('three in a row by phone: one stop, 12 to 13 months', [r.all, r.bridge.continued], [[0, 0, 0, 1], 2]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { name: 'Budi' }), R('Termination', '15/01/2025', '15/03/2025', { name: 'Budi' })]);
eq('two lines side by side are two stops', r.all, [2, 0, 0, 0]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { cid: 'X', name: 'N' }), R('Termination', '15/01/2025', '15/03/2025', { cid: 'X', name: 'N' })]);
eq('the same record twice is one stop', [r.all, r.bridge.duplicate, r.ok], [[1, 0, 0, 0], 1, true]);
r = run([R('Termination', '15/01/2025', '15/03/2025', { name: 'Ayu' }), R('Change Ownership', '16/03/2025', '20/05/2025', { name: 'Ayu' })]);
eq('continued, then handed over: no stop', [r.bridge.stopped, r.bridge.continued, r.ownership], [0, 1, 1]);
// rates: only whole start months that are old enough
r = run([R('Termination', '31/08/2026', '30/09/2026'), R('Termination', '02/09/2026', '30/09/2026'), R('Active', '05/08/2026', '')]);
eq('August 2026 is 3 months old on 1 December, September is not', [r.cohorts[r.cohorts.length - 1].label, r.rate[0].n, r.rate[0].stop, r.rate[0].rate], ["Aug '26", 2, 1, 0.5]);
eq('6-month rate stops at May', r.rate[1].label, "Jun '25 – May '26");
eq('12-month rate stops at November 2025', r.rate[2].label, "Dec '24 – Nov '25");
r = run([R('Termination', '10/01/2026', '10/03/2026'), R('Blocked', '10/01/2026', '', { grace: '10/04/2026' }), R('Active', '10/01/2026', ''), R('Active', '10/01/2026', '')]);
eq('rate with and without blocked', [r.rate[0].rate, r.rate[0].rateBlk], [0.25, 0.5]);
eq('last 12 months by stop month', run([R('Termination', '15/01/2025', '31/12/2025'), R('Termination', '15/01/2025', '01/01/2026')]).y12, [0, 0, 1, 0]);
// ---- independent recount on random data (day numbers, no shared code) ----
let sd = 7; const rnd = k => { sd = (sd * 1103515245 + 12345) % 2147483648; return Math.floor(sd / 2147483648 * k); };
const dstr = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
for (let round = 0; round < 40; round++) {
  const rows = [], N = 400, ST = ['Termination', 'Termination', 'Termination', 'Active', 'Active', 'Blocked', 'Change Ownership', 'Pending'];
  for (let i = 0; i < N; i++) {
    const s = new Date(2023, 0, 1 + rnd(1420)), len = rnd(500) - 5, e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + len), g = new Date(e.getFullYear(), e.getMonth(), e.getDate() + rnd(20));
    rows.push(R(ST[rnd(ST.length)], rnd(25) ? dstr(s) : '', rnd(15) ? dstr(e) : '', { grace: rnd(4) ? dstr(g) : '', br: ['GlobalXtreme Bali', 'GlobalXtreme Malang'][rnd(2)], plan: ['Lite 100', 'Signature', 'X'][rnd(3)] }));
  }
  const o = run(rows), ymd = t => { const m = /^(\d+)\/(\d+)\/(\d+)/.exec(t); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; };
  // n months later as yyyymmdd, clamped by a table of month lengths
  const plus = (v, k) => { let y = Math.floor(v / 10000), m = Math.floor(v / 100) % 100 + k, d = v % 100; while (m > 12) { m -= 12; y++; } const L = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; return y * 10000 + m * 100 + Math.min(d, L); };
  const want = [0, 0, 0, 0], bl = [0, 0, 0, 0], br = {}; let noEnd = 0, noStart = 0, fut = 0, term = 0; const AS = 20261201, coh = {};
  rows.forEach(x => {
    const t = x[1] === 'Termination', b = x[1] === 'Blocked', s = ymd(x[5]), e = ymd(x[6]), g = ymd(x[8]); if (t) term++;
    if (!t && !b && x[1] !== 'Active') return;
    if (!s) { if (t) noStart++; return; } if (s > AS) { if (t) fut++; return; }
    const key = Math.floor(s / 100); let hit = -1;
    if (t || b) { const c = (t ? [e, g] : [g, e]).filter(v => v && v >= s)[0]; if (!c) { if (t) { noEnd++; return; } } else { const z = Math.min(c, AS), w = z <= plus(s, 3) ? 0 : z <= plus(s, 6) ? 1 : z <= plus(s, 12) ? 2 : 3; if (t) { want[w]++; hit = w; br[x[4]] = (br[x[4]] || 0) + 1; } else bl[w]++; } }
    const q = coh[key] || (coh[key] = [0, 0, 0, 0]); q[0]++; if (hit >= 0) for (let k = hit; k < 3; k++) q[k + 1]++;
  });
  eq('random ' + round, [o.ok, o.all, o.blocked, o.bridge.noEnd, o.bridge.noStart, o.bridge.future, o.bridge.terminations, o.branches.reduce((a, z) => a + z.total, 0)], [true, want, bl, noEnd, noStart, fut, term, want.reduce((a, z) => a + z, 0)]);
  // 12 whole start months per horizon, summed by hand
  [[3, 202509, 202608], [6, 202506, 202605], [12, 202412, 202511]].forEach(([h, a, b], k) => { let nn = 0, ss = 0; Object.keys(coh).forEach(m => { if (+m >= a && +m <= b) { nn += coh[m][0]; ss += coh[m][k + 1]; } }); eq('random rate ' + h, [o.rate[k].n, o.rate[k].stop], [nn, ss]); });
  ['branches', 'packages'].forEach(g => [0, 1, 2].forEach(k => eq('random parts ' + g, [o[g].reduce((a, z) => a + z.rate[k].n, 0), o[g].reduce((a, z) => a + z.cum[k], 0)], [o.rate[k].n, o.cum[k]])));
}
print((n - bad) + ' of ' + n + ' checks passed');
