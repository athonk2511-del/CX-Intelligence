// Excel / CSV writer (gxexport.js) and the movement-history point picker (track.gs). From the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/export.test.mjs [out.xlsx]
// jsc has no TextEncoder / TextDecoder: small UTF-8 stand-ins.
if (typeof TextEncoder === 'undefined') {
  globalThis.TextEncoder = class { encode(s) { const u = unescape(encodeURIComponent(s)), b = new Uint8Array(u.length); for (let i = 0; i < u.length; i++) b[i] = u.charCodeAt(i); return b; } };
  globalThis.TextDecoder = class { decode(b) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); try { return decodeURIComponent(escape(s)); } catch (e) { return s; } } };
}
const X = await import('../gxexport.js');
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
eq('crc32 of "123456789"', X.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926');
const sheets = [
  { name: 'Work orders', cols: ['Nomor WO', 'Pelanggan', 'Skor', 'Google Maps'], rows: [['WWR-1', 'Putu & "Ayu" <Bali>', 700, 'https://www.google.com/maps?q=-8.6,115.2'], ['WWR-2', '=HACK()', 600.5, '']] },
  { name: 'Per/team:[x]', cols: ['Team', 'Jumlah'], rows: [['Team 1', 3]] },
  { name: 'Kosong', cols: ['A'], rows: [] },
];
const z = X.xlsx(sheets);
eq('zip starts with PK', [z[0], z[1], z[2], z[3]], [0x50, 0x4b, 3, 4]);
const txt = new TextDecoder().decode(z);
eq('three sheets and styles', ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml', 'xl/styles.xml', '[Content_Types].xml'].map(f => txt.includes(f)), [true, true, true, true, true]);
eq('text is escaped', txt.includes('Putu &amp; &quot;Ayu&quot; &lt;Bali&gt;'), true);
eq('numbers stay numbers', txt.includes('<v>600.5</v>'), true);
eq('a formula-like name stays text', txt.includes('<t xml:space="preserve">=HACK()</t>'), true);
eq('sheet name without forbidden characters', txt.includes('name="Per team  x"'), true);
eq('link is a hyperlink', txt.includes('HYPERLINK('), true);
const c = X.csv(sheets[0]);
eq('csv has BOM and header', c.slice(0, 9), '﻿Nomor WO');
eq('csv quotes and guards formulas', c.split('\r\n').slice(1, 3), ['WWR-1,"Putu & ""Ayu"" <Bali>",700,https://www.google.com/maps?q=-8.6,115.2'.replace('https://www.google.com/maps?q=-8.6,115.2', '"https://www.google.com/maps?q=-8.6,115.2"'), "WWR-2,'=HACK(),600.5,"]);
eq('negative numbers are not guarded', X.csv({ cols: ['a'], rows: [[-8.65]] }).split('\r\n')[1], '-8.65');
// --hex prints the file as hex, for checking it with another program.
if (typeof scriptArgs !== 'undefined' && scriptArgs[0] === '--hex') { let h = ''; for (let i = 0; i < z.length; i++) h += (z[i] < 16 ? '0' : '') + z[i].toString(16); print('HEX ' + h); }

// Movement history: which tracker positions are written.
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const G = gasStub(Date.UTC(2026, 11, 4, 2, 0));
const T = new Function('CacheService', 'PropertiesService', 'Utilities', readFile('apps-script/track.gs') + '\nreturn { gxTrlPick_, gxTrlM_ };')(G.CacheService, G.PropertiesService, G.Utilities);
const t0 = Date.UTC(2026, 11, 4, 1, 0), last = {};
const row = (emp, lat, lng, t, sp) => [emp, 'Nama ' + emp, lat, lng, t, sp == null ? null : sp];
eq('100 m east at Bali is about 100 m', Math.round(T.gxTrlM_(-8.65, 115.2, -8.65, 115.2 + 100 / (111320 * Math.cos(8.65 * Math.PI / 180))) ), 100);
let a = T.gxTrlPick_([row('E1', -8.65, 115.2, t0, 0), row('E2', null, null, null), row('E3', -8.6, 115.1, 0)], last);
eq('first point written; no position or no time skipped', Object.values(a).flat().map(r => r[0]), ['E1']);
eq('date key is WITA day', Object.keys(a), ['2026-12-04']);
a = T.gxTrlPick_([row('E1', -8.65001, 115.20001, t0 + 30000, 0)], last);
eq('standing still (2 m, 30 s): not written', Object.keys(a).length, 0);
a = T.gxTrlPick_([row('E1', -8.6501, 115.2001, t0 + 6 * 60000, 0)], last);
eq('standing still but 6 min later: written', Object.values(a).flat().length, 1);
a = T.gxTrlPick_([row('E1', -8.6501, 115.2041, t0 + 7 * 60000, 32.25)], last);
eq('moved about 440 m: written, speed rounded', Object.values(a).flat().map(r => [r[0], r[5]]), [['E1', 32.3]]);
a = T.gxTrlPick_([row('E1', -8.7, 115.3, t0 + 7 * 60000, 0)], last);
eq('same time again: not written', Object.keys(a).length, 0);
a = T.gxTrlPick_([row('E1', -8.7, 115.3, Date.UTC(2026, 11, 4, 16, 30), 0)], last);
eq('after midnight WITA: next day', Object.keys(a), ['2026-12-05']);
print((n - bad) + ' of ' + n + ' checks passed');
if (bad) throw new Error(bad + ' failed');
