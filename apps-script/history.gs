/* VERSI: LIVE13 (2026-12-01) */
/* CX Intelligence — daily history of the IDS plans.
 *
 * Add this file to the proxy project (+ → Script, name it "history"), then run gxHistSetup once.
 * Storage: one private spreadsheet "CX Intelligence · IDS History" (script property GX_HIST_SHEET), one row per day, IDS and
 * branch. Every open IDS screen sends the state of today's plan at most every 5 minutes; the last one of a day stays.
 */
const GX_HIST_CELL = 45000;       // characters per cell (a cell holds at most 50,000)
const GX_HIST_PARTS = 10;
const GX_HIST_HEAD = ['key', 'date', 'type', 'branch', 'savedAt', 'by', 'teams', 'wo', 'done', 'technicians'];

// Run once from the editor: creates the spreadsheet (or reuses it) and asks for permission.
function gxHistSetup() { Logger.log('IDS History: ' + gxHistSS_().getUrl()); }
function gxHistSS_() {
  const P = gxProps_(), id = P.getProperty('GX_HIST_SHEET');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create('CX Intelligence · IDS History');
  P.setProperty('GX_HIST_SHEET', ss.getId());
  const s = ss.getSheets()[0]; s.setName('Plans'); s.setFrozenRows(1);
  s.appendRow(GX_HIST_HEAD.concat(Array.from({ length: GX_HIST_PARTS }, function (x, i) { return 'json' + (i + 1); })));
  s.getRange('A:D').setNumberFormat('@');
  return ss;
}
function gxHistRows_(col, n) { const s = gxHistSS_().getSheetByName('Plans'), l = s.getLastRow(); return { s: s, v: l < 2 ? [] : s.getRange(2, col, l - 1, n).getValues() }; }
function gxHistDate_(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ''; }

// POST { action: 'idshist', type, branch, date, snap: { teams: [...], next: [...] }, sum: { teams, wo, done, technicians } }
function gxHistPost_(user, req) {
  const type = gxIdsType_(req.type), branch = String(req.branch || '').slice(0, 80), date = gxHistDate_(req.date);
  if (!gxIdsCanUse_(user, type)) return gxJson_({ error: 'UNAUTHORIZED' });
  if (!branch || !date || !req.snap || typeof req.snap !== 'object') return gxJson_({ error: 'Bad history' });
  const c = CacheService.getScriptCache(), key = type + '|' + branch + '|' + date, ck = 'gxhist_' + Utilities.base64EncodeWebSafe(key);
  if (c.get(ck) && !req.onlyNew) return gxJson_({ hist: { ok: true, skipped: true } });      // another screen has just saved it
  c.put(ck, '1', 240);
  const json = JSON.stringify(req.snap);
  if (json.length > GX_HIST_CELL * GX_HIST_PARTS) return gxJson_({ error: 'History of this day is too large.' });
  try {
    const sum = req.sum || {}, r = gxHistRows_(1, 1), at = r.v.map(function (x) { return String(x[0]); }).lastIndexOf(key);
    if (req.onlyNew && at >= 0) return gxJson_({ hist: { ok: true, skipped: true } });      // last state of a day nobody saved
    const parts = Array.from({ length: GX_HIST_PARTS }, function (x, i) { return json.slice(i * GX_HIST_CELL, (i + 1) * GX_HIST_CELL); }).map(function (p) { return p && /^[=+\-@']/.test(p) ? "'" + p : p; });
    const row = [key, date, type, branch, new Date().toISOString(), user.name, +sum.teams || 0, +sum.wo || 0, +sum.done || 0, String(sum.technicians || '').slice(0, 2000)].map(function (x) { return typeof x === 'string' && /^[=+@]/.test(x) ? "'" + x : x; }).concat(parts);
    if (at >= 0) r.s.getRange(at + 2, 1, 1, row.length).setValues([row]); else r.s.appendRow(row);
    return gxJson_({ hist: { ok: true } });
  } catch (e) { c.remove(ck); return gxJson_({ error: 'History not saved: ' + String(e.message || e).slice(0, 200) }); }
}
// GET action=idshist&type&branch&date=yyyy-mm-dd: one day. &month=yyyy-mm (or yyyy): the days that were saved.
function gxHistGet_(user, p) {
  const type = gxIdsType_(p.type), branch = String(p.branch || '');
  if (!gxIdsCanUse_(user, type)) return gxJson_({ error: 'UNAUTHORIZED' });
  if (!gxProps_().getProperty('GX_HIST_SHEET')) return gxJson_({ hist: { days: [], snap: null, off: true } });
  try {
    const day = function (v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Makassar', 'yyyy-MM-dd') : String(v); };
    const iso = function (v) { return v instanceof Date ? v.toISOString() : String(v || ''); };
    if (p.month) {
      const r = gxHistRows_(1, GX_HIST_HEAD.length);
      return gxJson_({ hist: { days: r.v.filter(function (x) { return x[2] === type && x[3] === branch && day(x[1]).indexOf(String(p.month)) === 0; })
        .map(function (x) { return { date: day(x[1]), at: iso(x[4]), teams: +x[6] || 0, wo: +x[7] || 0, done: +x[8] || 0, technicians: String(x[9] || '') }; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }) } });
    }
    const date = gxHistDate_(p.date), r = gxHistRows_(1, 1), at = r.v.map(function (x) { return String(x[0]); }).lastIndexOf(type + '|' + branch + '|' + date);
    if (!date || at < 0) return gxJson_({ hist: { snap: null } });
    const v = r.s.getRange(at + 2, 1, 1, GX_HIST_HEAD.length + GX_HIST_PARTS).getValues()[0];
    return gxJson_({ hist: { at: iso(v[4]), by: String(v[5] || ''), snap: JSON.parse(v.slice(GX_HIST_HEAD.length).join('')) } });
  } catch (e) { return gxJson_({ error: 'History not readable: ' + String(e.message || e).slice(0, 200) }); }
}
