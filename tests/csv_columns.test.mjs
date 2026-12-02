// Ticket files as exported (January layout, and November with "Solved by Dispatcher"), stacked in both orders.
// Run from the repository root: /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/csv_columns.test.mjs
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
const C = await import('../gxcsv.js');
let n = 0, bad = 0; const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const JAN = ['No.', 'Ticket Number', 'Branch Office', 'Date', 'Customer', 'CID', 'Priority', 'Product', 'Product Variant', 'Phone Number', 'Email', 'Created By MyGX App', 'CSO', 'CTSO', 'Type', 'Category', 'Problem', 'Via Origin', 'Created', 'Send to CTSO', 'Created - Sent to CTSO', '1st CTSO Report', 'Send to CTSO - 1st Report', 'Solved', 'Send to CTSO - Solved', 'Solved by CSO', 'Solved by Billing Helpdesk', 'WO Created', 'WO Number', 'Status', 'Total Reports'];
const NOV = JAN.slice(0, 26).concat(['Solved by Dispatcher'], JAN.slice(26));
const row = (H, v) => H.map(h => v[h] == null ? '-' : v[h]);
const csv = (H, rows) => [H].concat(rows).map(r => r.map(x => '"' + x + '"').join(',')).join('\n');
const fJan = csv(JAN, [row(JAN, { 'No.': '1', 'Ticket Number': 'T1', Date: '01/01/2026', CSO: 'Joshua', Type: 'Info', Category: 'Billing', Problem: 'Post Payment', 'Via Origin': 'Web Page', Created: '01/01/2026 00:16:36', 'WO Number': 'WWR-1', Status: 'Closed' })]);
const fNov = csv(NOV, [row(NOV, { 'No.': '1', 'Ticket Number': 'T2', Date: '01/11/2026', 'Created By MyGX App': 'Rian Priyanto', Type: 'Complaint', Category: 'Internet Problem', Problem: "Can't Access Internet", 'Via Origin': 'Omnichannel Dashboard', Created: '01/11/2026 00:13:44', 'Solved by Dispatcher': 'x', 'WO Number': 'WCM-2', Status: 'Closed' })]);
for (const [name, first, second] of [['November first', fNov, fJan], ['January first', fJan, fNov]]) {
  const T = { header: null, rows: [], width: 0 };
  await C.parseCSVInto(first, T); await C.parseCSVInto(second, T);
  eq(name + ': L M O P Q R S AC AD in place', C.runQuery(T, 'select B, L, M, O, P, Q, R, S, AC, AD order by B').rows.map(r => r.join('|')),
    ['T1|-|Joshua|Info|Billing|Post Payment|Web Page|01/01/2026 00:16:36|WWR-1|Closed', "T2|Rian Priyanto|-|Complaint|Internet Problem|Can't Access Internet|Omnichannel Dashboard|01/11/2026 00:13:44|WCM-2|Closed"]);
}
print((n - bad) + ' of ' + n + ' checks passed');
