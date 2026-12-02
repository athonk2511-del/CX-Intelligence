// Ticket files with and without "Created By", stacked in both orders. Run from the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/csv_columns.test.mjs
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
const C = await import('../gxcsv.js');
let n = 0, bad = 0; const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const OLD = ['No.', 'Ticket Number', 'Branch Office', 'Date', 'Customer', 'CID', 'Priority', 'Product', 'Product Variant', 'Phone Number', 'Email', 'MyGX App', 'CSO', 'CTSO', 'Type', 'Category', 'Problem', 'Via', 'Origin', 'Created', 'Send to CTSO', 'Created - Sent to CTSO', '1st CTSO Report', 'Send to CTSO - 1st Report', 'Solved', 'Send to CTSO - Solved', 'Solved by CSO', 'Solved by Billing', 'WO Created', 'WO Number', 'Status', 'Total Reports'];
const NEW = OLD.slice(0, 11).concat(['Created By']).concat(OLD.slice(11, 27), ['Solved by Dispatcher'], OLD.slice(27));
const row = (H, v) => H.map(h => v[h] == null ? '-' : v[h]);
const csv = (H, rows) => [H].concat(rows).map(r => r.map(x => '"' + x + '"').join(',')).join('\n');
const fOld = csv(OLD, [row(OLD, { 'No.': '1', 'Ticket Number': 'T1', Date: '05/10/2026', CSO: 'Ani', Type: 'Complaint', Category: 'Internet', Problem: 'No signal' })]);
const fNew = csv(NEW, [row(NEW, { 'No.': '1', 'Ticket Number': 'T2', Date: '05/11/2026', 'Created By': 'Rian', Type: 'Info', Category: 'Billing', Problem: 'Mechanism', 'Solved by Dispatcher': 'x' })]);
for (const [name, first, second] of [['new file first', fNew, fOld], ['old file first', fOld, fNew]]) {
  const T = { header: null, rows: [], width: 0 };
  await C.parseCSVInto(first, T); await C.parseCSVInto(second, T);
  const q = s => C.runQuery(T, s).rows;
  eq(name + ': M O P Q stay CSO, Type, Category, Problem', q('select B, M, O, P, Q order by B').map(r => r.join('|')), ['T1|Ani|Complaint|Internet|No signal', 'T2|-|Info|Billing|Mechanism']);
  const cb = C.colLetter(T, 'created by');
  eq(name + ': Created By at the end', [cb >= 'AF' && cb.length === 2, q('select B, ' + cb + ' order by B').map(r => r[1] == null ? '' : r[1])], [true, ['', 'Rian']]);
}
print((n - bad) + ' of ' + n + ' checks passed');
