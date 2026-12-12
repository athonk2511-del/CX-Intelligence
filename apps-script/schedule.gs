/* VERSI: LIVE33 (2026-12-12) */
/* CX Intelligence — IDS schedule API for GX One and the GX Technician app.
 *
 * Add this file to the proxy project (+ → Script, name it "schedule"). It needs roles.gs LIVE23. See SCHEDULE_API.md.
 *
 * Every open IDS screen sends the route of each team (POST action "sched"): order, ETA, finish, drive time and distance
 * from the previous stop, check-in and check-out, customer confirmation, dispatcher note and warnings. GX One reads it in
 * the shape of its own work-order API, through the IDS API gateway (gateway/ids-api-worker.js, a Cloudflare Worker):
 *
 *   GET https://<gateway>/api/v1/work-orders?date=02/12/2026&typeCodes=WWR,WCM&employeeId=...   Authorization: <GX_SCHEDULE_KEY>
 *   GET https://<gateway>/api/v1/work-orders/cid/<CID>
 *   GET https://<gateway>/api/v1/work-orders/<WO number>
 *
 * Apps Script cannot read request headers, so the gateway reads the Authorization header and posts
 * { action: "schedule", token, path, query } here (gxSchedApiPost_). The token never travels in a URL. A GET with the
 * token in the query string is refused. The gateway turns status.code into the HTTP status.
 *
 * Answer: { status: { code, message }, result: [...] or {...}, pagination: { page, limit, total, totalPage } }.
 *
 * Script properties used:
 *   GX_SCHEDULE_KEY   Secret key for GX One. Made by gxScheduleKey() (run it once in the editor).
 *   GX_SCHEDULE_FILE  Drive file that keeps the last snapshots when the cache is emptied. Made by this file.
 *
 * LIVE31 (requests of the GX One team; the IDS screens and what they send are unchanged):
 *   - id: GX One's id is kept in each snapshot (rec.ids) when it is first known, so it stays after the WO is Closed. A WO
 *     whose id is still unknown is looked up once on GX One (/work-orders/<WO number>, wo.gs gxWoIdFetch_).
 *   - date: the list of a date holds only the work orders in the team routes of that date's IDS list. H+1, cancelled and
 *     unfinished work of the day before are left out unless asked (includeDeferred / includeCancelled / includeCarriedOver).
 *     startDate and endDate are the days of the real (or planned) start and finish, not "the date and the day after".
 *   - A day's list is frozen after the work of that day (19:00 local, or 60 min after the latest shift end): a plan made
 *     that evening for the next day on the same board no longer replaces it. Check-in and check-out still update it.
 */
/*
 * LIVE33 (requests of the GX One team, 12 Dec 2026):
 *   - A query that finds no work order answers HTTP 404 "Result not found" (result [] and pagination with total 0).
 *   - startDate and endDate: the work orders of every IDS list from startDate to endDate (at most GX_SCH_RANGE_MAX days),
 *     newest day first (sort=asc for oldest first), so the technician app can show past and coming work. latestOnly=true
 *     keeps one entry per WO (its latest day).
 *   - Archive: a day that leaves the 3-day Drive copy is written to its own Drive file in the folder "IDS schedule archive"
 *     (script property GX_SCHEDULE_ARCHIVE; file ids per month in GX_SCH_ARCH_yyyy-MM). Older days of a range are read from
 *     there, several files at once. gxScheduleArchiveNow() archives the days of the Drive copy right away.
 */
const GX_SCH_RANGE_MAX = 93;          // days one query may cover
const GX_SCH_ID_FETCH = 20;          // missing GX One ids looked up per API call
const GX_SCH_FREEZE_MIN = 19 * 60;   // a day's list is frozen from this local time (or 60 min after the latest shift end)
const GX_SCH_TYPES = { WWR: 'Wiredown', WCM: 'Maintenance' };
const GX_SCH_PART = 90000;           // characters per cache entry
const GX_SCH_FRESH_MIN = 30;         // today's snapshot older than this is marked fresh: false
const GX_SCH_DAYS = 3;               // days kept in the Drive copy
// Customer confirmation, the same five choices as the dropdown on the IDS board: [API code, name].
const GX_SCH_CONF = { none: ['notContacted', 'Not contacted'], ok: ['confirmed', 'Confirmed'], noresp: ['noAnswer', 'No answer'],
  resched: ['rescheduleRequested', 'Asks to reschedule'], cancel: ['cancelled', 'Cancelled'] };
// Still to be worked on: a row of yesterday with one of these statuses is shown on the next day too (work past midnight).
const GX_SCH_OPEN = ['scheduled', 'late', 'onway', 'onsite', 'mass', 'break'];
const GX_SCH_STATUS = {
  scheduled: 'Terjadwal', late: 'Terlambat dari ETA', onway: 'Dalam perjalanan', onsite: 'Di lokasi pelanggan', done: 'Selesai',
  mass: 'Tertunda: tim menangani gangguan massal', break: 'Tertunda: tim sedang istirahat', resched: 'Pelanggan minta jadwal ulang',
  next: 'Ditunda ke hari kerja berikutnya (H+1)', cancel: 'Dibatalkan di IDS',
};

/* ---------- storage: script cache, with a Drive copy ---------- */
function gxSchKey_(type, branch, date) { return 'gxsch_' + type + '_' + date + '_' + String(branch).replace(/[^A-Za-z0-9]+/g, '').slice(0, 40); }
function gxSchCachePut_(key, s) {
  const c = CacheService.getScriptCache(), n = Math.ceil(s.length / GX_SCH_PART), m = {};
  for (let i = 0; i < n; i++) m[key + '_' + i] = s.slice(i * GX_SCH_PART, (i + 1) * GX_SCH_PART);
  m[key + '_n'] = String(n);
  c.putAll(m, 21600);
}
function gxSchCacheGet_(key) {
  const c = CacheService.getScriptCache(), n = +(c.get(key + '_n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + '_' + i);
  const got = c.getAll(keys); let s = '';
  for (let i = 0; i < n; i++) { if (got[keys[i]] == null) return null; s += got[keys[i]]; }
  try { return JSON.parse(s); } catch (e) { return null; }
}
// { 'type|branch|date': { at, by, snap } } of the last GX_SCH_DAYS days, in one Drive file.
function gxSchFile_() {
  const P = PropertiesService.getScriptProperties(), id = P.getProperty('GX_SCHEDULE_FILE');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) {} }
  const f = DriveApp.createFile('IDS schedule snapshot (jangan diubah).json', '{}', 'application/json');
  P.setProperty('GX_SCHEDULE_FILE', f.getId());
  return f;
}
function gxSchDriveAll_() { try { return JSON.parse(gxSchFile_().getBlob().getDataAsString() || '{}') || {}; } catch (e) { return {}; } }
// The list of snapshots: cache first, else the Drive copy.
function gxSchIndex_() {
  const c = CacheService.getScriptCache(), hit = c.get('gxsch_idx');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const all = gxSchDriveAll_(), idx = {};
  Object.keys(all).forEach(function (k) { idx[k] = all[k].at || 0; gxSchCachePut_(gxSchKey_.apply(null, k.split('|')), JSON.stringify(all[k])); });
  c.put('gxsch_idx', JSON.stringify(idx), 21600);
  return idx;
}
function gxSchLoad_(type, branch, date) {
  const k = gxSchKey_(type, branch, date), hit = gxSchCacheGet_(k);
  if (hit) return hit;
  const x = gxSchDriveAll_()[type + '|' + branch + '|' + date];
  if (x) gxSchCachePut_(k, JSON.stringify(x));
  return x || null;
}

/* ---------- archive: one Drive file per day, for the days older than the Drive copy (LIVE33) ---------- */
function gxSchArchFolder_() {
  const P = PropertiesService.getScriptProperties(), id = P.getProperty('GX_SCHEDULE_ARCHIVE');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('IDS schedule archive (jangan diubah)');
  P.setProperty('GX_SCHEDULE_ARCHIVE', f.getId());
  return f;
}
function gxSchArchIds_(month) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('GX_SCH_ARCH_' + month) || '{}') || {}; } catch (e) { return {}; }
}
// recs: { 'type|branch|date': rec } of one day. Merged into that day's file (a later state of a key replaces the older one).
function gxSchArchPut_(date, recs) {
  const P = PropertiesService.getScriptProperties(), m = date.slice(0, 7), ids = gxSchArchIds_(m);
  let f = null;
  if (ids[date]) { try { f = DriveApp.getFileById(ids[date]); } catch (e) { f = null; } }
  if (f) {
    let old = {}; try { old = JSON.parse(f.getBlob().getDataAsString() || '{}') || {}; } catch (e) { old = {}; }
    Object.keys(recs).forEach(function (k) { if (!old[k] || (recs[k].at || 0) >= (old[k].at || 0)) old[k] = recs[k]; });
    f.setContent(JSON.stringify(old));
  } else {
    f = gxSchArchFolder_().createFile('IDS schedule ' + date + '.json', JSON.stringify(recs), 'application/json');
    ids[date] = f.getId();
    P.setProperty('GX_SCH_ARCH_' + m, JSON.stringify(ids));
  }
}
// all: the Drive copy. Writes the days older than keep (keep empty: every day) to the archive.
function gxSchArchive_(all, keep) {
  const days = {};
  Object.keys(all).forEach(function (k) { const d = k.split('|')[2]; if (!keep || d < keep) (days[d] = days[d] || {})[k] = all[k]; });
  Object.keys(days).sort().forEach(function (d) { gxSchArchPut_(d, days[d]); });
  return Object.keys(days).sort();
}
// { date: { 'type|branch|date': rec } } of archived days, read several files at once (Drive API), else one by one.
function gxSchArchRead_(dates) {
  const out = {}, want = [], ids = {};
  dates.forEach(function (d) { const m = d.slice(0, 7); if (!ids[m]) ids[m] = gxSchArchIds_(m); if (ids[m][d]) want.push([d, ids[m][d]]); });
  const parse = function (t) { try { return JSON.parse(t || '{}') || {}; } catch (e) { return {}; } };
  for (let i = 0; i < want.length; i += 25) {
    const part = want.slice(i, i + 25);
    let res = null;
    try {
      const tok = ScriptApp.getOAuthToken();
      res = UrlFetchApp.fetchAll(part.map(function (w) { return { url: 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(w[1]) + '?alt=media', headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true }; }));
    } catch (e) { res = null; }
    part.forEach(function (w, j) {
      const r = res && res[j];
      if (r && r.getResponseCode() === 200) { out[w[0]] = parse(r.getContentText()); return; }
      try { out[w[0]] = parse(DriveApp.getFileById(w[1]).getBlob().getDataAsString()); } catch (e) {}
    });
  }
  return out;
}
// Run by hand once after deploying LIVE33: copies the days now in the Drive copy to the archive, so they stay after 3 days.
function gxScheduleArchiveNow() {
  const days = gxSchArchive_(gxSchDriveAll_(), '');
  Logger.log('Archived: ' + (days.length ? days.join(', ') : 'nothing (the Drive copy is empty)') + '\nFolder: ' + gxSchArchFolder_().getUrl());
}
// Where the snapshots of a day come from: the cache and the Drive copy for the last days, the archive for older days.
// Answers function (date) → [['type|branch|date', rec], ...] sorted by key.
function gxSchSrc_(dates, now) {
  const keep = Utilities.formatDate(new Date(now - GX_SCH_DAYS * 86400000), 'Asia/Makassar', 'yyyy-MM-dd');
  const old = dates.filter(function (d) { return d < keep; }), arch = old.length ? gxSchArchRead_(old) : {}, idx = gxSchIndex_();
  return function (d) {
    if (d < keep) { const a = arch[d] || {}; return Object.keys(a).sort().filter(function (k) { return k.split('|')[2] === d; }).map(function (k) { return [k, a[k]]; }); }
    return Object.keys(idx).sort().filter(function (k) { return k.split('|')[2] === d; }).map(function (k) { const p = k.split('|'); return [k, gxSchLoad_(p[0], p[1], p[2])]; });
  };
}

/* ---------- POST action "sched" from an IDS screen ---------- */
function gxSchClean_(snap) {
  const s = v => v == null ? '' : String(v).slice(0, 200), n = v => v == null || v === '' || !isFinite(+v) ? null : +v, L = v => Array.isArray(v) ? v : [];
  const job = r => ({ wo: s(r.wo).slice(0, 40), cid: s(r.cid).slice(0, 40), uid: s(r.uid).slice(0, 60), nm: s(r.nm), area: s(r.area), lat: n(r.lat), lng: n(r.lng), cat: s(r.cat).slice(0, 60),
    prob: s(r.prob), prio: s(r.prio).slice(0, 20), tier: s(r.tier).slice(0, 20), dow: s(r.dow).slice(0, 10), t: n(r.t), gs: s(r.gs).slice(0, 40), rep: s(r.rep).slice(0, 40), tech: s(r.tech).slice(0, 80),
    tid: s(r.tid).slice(0, 40), mates: s(r.mates), conf: s(r.conf).slice(0, 12), note: s(r.note), nb: s(r.nb).slice(0, 60), na: n(r.na), prod: s(r.prod).slice(0, 60), vari: s(r.vari).slice(0, 80), acct: s(r.acct).slice(0, 20) });
  return {
    v: 1,
    teams: L(snap.teams).slice(0, 80).map(t => ({ n: n(t.n), name: s(t.name).slice(0, 60), tx: L(t.tx).slice(0, 6).map(x => [s(x[0]).slice(0, 80), s(x[1]).slice(0, 40)]),
      hub: { name: s(t.hub && t.hub.name).slice(0, 80), lat: n(t.hub && t.hub.lat), lng: n(t.hub && t.hub.lng) }, s: n(t.s), e: n(t.e), lunch: Array.isArray(t.lunch) ? [n(t.lunch[0]), n(t.lunch[1])] : null, area: s(t.area).slice(0, 80) })),
    rows: L(snap.rows).slice(0, 3000).map(r => Object.assign(job(r), { team: n(r.team), seq: n(r.seq), of: n(r.of), code: s(r.code).slice(0, 12), eta: n(r.eta), end: n(r.end), dur: n(r.dur), hop: n(r.hop), km: n(r.km),
      road: !!r.road, prev: r.prev ? s(r.prev).slice(0, 40) : null, next: r.next ? s(r.next).slice(0, 40) : null, ahead: n(r.ahead), ci: n(r.ci), co: n(r.co), nw: !!r.nw, fl: L(r.fl).slice(0, 8).map(s) })),
    next: L(snap.next).slice(0, 3000).map(r => Object.assign(job(r), { code: 'next', why: s(r.why).slice(0, 20) })),
    cx: L(snap.cx).slice(0, 1000).map(r => ({ wo: s(r.wo).slice(0, 40), cid: s(r.cid).slice(0, 40), uid: s(r.uid).slice(0, 60), code: 'cancel' })),
  };
}
function gxSchedPost_(user, req) {
  const type = gxIdsType_(req.type);
  if (!gxIdsCanUse_(user, type) || user.role === 'viewer') return gxJson_({ error: 'UNAUTHORIZED' });
  const branch = String(req.branch || '').slice(0, 80), date = String(req.date || '').slice(0, 10);
  if (!branch || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !req.snap || typeof req.snap !== 'object') return gxJson_({ error: 'Bad schedule snapshot' });
  const id = type + '|' + branch + '|' + date;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const old = gxSchLoad_(type, branch, date), now = Date.now();
    let snap = gxSchClean_(req.snap);
    const frozen = !!(old && old.snap && gxSchFrozen_(branch, date, old.snap, now));
    if (frozen) snap = gxSchMerge_(old.snap, snap);
    const ids = gxSchIdsFor_(snap, old && old.ids), body = JSON.stringify(snap);
    const changed = !old || JSON.stringify(old.snap) !== body || JSON.stringify(old.ids || {}) !== JSON.stringify(ids);
    const rec = { at: now, by: user.name, snap: snap, ids: ids };
    if (frozen) rec.frozen = true;
    gxSchCachePut_(gxSchKey_(type, branch, date), JSON.stringify(rec));
    const idx = gxSchIndex_(); idx[id] = rec.at;
    const keep = Utilities.formatDate(new Date(Date.now() - GX_SCH_DAYS * 86400000), 'Asia/Makassar', 'yyyy-MM-dd');
    Object.keys(idx).forEach(function (k) { if (k.split('|')[2] < keep) delete idx[k]; });
    CacheService.getScriptCache().put('gxsch_idx', JSON.stringify(idx), 21600);
    if (changed) {
      const all = gxSchDriveAll_(); all[id] = rec;
      try { gxSchArchive_(all, keep); } catch (e) {}      // the days that leave the Drive copy go to the archive first
      Object.keys(all).forEach(function (k) { if (k.split('|')[2] < keep) delete all[k]; });
      gxSchFile_().setContent(JSON.stringify(all));
    }
    return gxJson_({ sched: { ok: true, changed: changed, rows: snap.rows.length } });
  } finally { lock.releaseLock(); }
}
// GX One ids of the work orders of a snapshot: the ones it already had (a Closed WO keeps its id), plus the ones wo.gs knows now.
function gxSchIdsFor_(snap, had) {
  const live = typeof gxWoIds_ === 'function' ? (function () { try { return gxWoIds_() || {}; } catch (e) { return {}; } })() : {};
  const out = {}, old = had || {};
  [].concat(snap.rows || [], snap.next || [], snap.cx || []).forEach(function (r) {
    const k = String(r.wo || '').toUpperCase(), v = old[k] || live[k];
    if (k && v) out[k] = String(v).slice(0, 80);
  });
  return out;
}
// Local midnight of an ISO day, in ms.
function gxSchMidnight_(iso, branch) {
  const p = String(iso).split('-'), off = gxSchTz_(branch)[0] === 'Asia/Jakarta' ? 7 : 8;
  return Date.UTC(+p[0], +p[1] - 1, +p[2]) - off * 3600000;
}
// True once the work of that day is over: the list of that day stays as it was worked.
function gxSchFrozen_(branch, date, snap, now) {
  const today = Utilities.formatDate(new Date(now), gxSchTz_(branch)[0], 'yyyy-MM-dd');
  if (date < today) return true;
  if (date > today) return false;
  let at = gxSchMidnight_(date, branch) + GX_SCH_FREEZE_MIN * 60000;
  (snap.teams || []).forEach(function (t) { if (t && t.e != null && t.e + 3600000 > at) at = t.e + 3600000; });
  return now >= at;
}
// Frozen day: keep its teams, routes, H+1 and cancelled list. Only progress of its own work orders is taken from the new
// snapshot (check-in, check-out, technician status, GX One status). New work orders (the next day's plan) are not added.
function gxSchMerge_(was, now) {
  const by = {}, U = v => String(v || '').toUpperCase();
  (now.rows || []).forEach(function (r) { by[U(r.wo)] = r; });
  const rows = (was.rows || []).map(function (r) {
    const n = by[U(r.wo)];
    if (!n) return r;
    const x = Object.assign({}, r);
    if (n.ci != null) x.ci = n.ci;
    if (n.co != null) x.co = n.co;
    if (x.co != null) x.code = 'done';
    else if (n.ci != null) x.code = n.code;
    if (n.gs) x.gs = n.gs;
    if (n.rep) x.rep = n.rep;
    return x;
  });
  return Object.assign({}, was, { rows: rows });
}

/* ---------- GET: the schedule in the shape of the GX One work-order API ---------- */
function gxSchTz_(branch) { return /malang|jakarta|jkt|surabaya/i.test(branch) ? ['Asia/Jakarta', 'WIB'] : ['Asia/Makassar', 'WITA']; }
function gxSchFmt_(ms, tz, f) { return ms == null ? null : Utilities.formatDate(new Date(ms), tz, f || 'dd/MM/yyyy HH:mm:ss'); }
function gxSchAdd_(iso, n) { const p = String(iso).split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.toISOString().slice(0, 10); }
function gxSchDay_(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || null); }
// One schedule row (or an H+1 / cancelled row) as a GX One work order with an "ids" block.
function gxSchItem_(type, branch, date, rec, r, now, woIds) {
  const tz = gxSchTz_(branch), T = (rec.snap.teams || [])[r.team] || null, f = ms => gxSchFmt_(ms, tz[0]), hmF = ms => gxSchFmt_(ms, tz[0], 'HH:mm');
  const fresh = date !== Utilities.formatDate(new Date(now), tz[0], 'yyyy-MM-dd') || now - (rec.at || 0) <= GX_SCH_FRESH_MIN * 60000;
  const techs = T ? T.tx.map(function (x, i) { return { employeeId: x[1] || null, fullName: x[0], primary: i === 0 }; }) : [];
  const step = 5 * 60000, live = ['scheduled', 'onway', 'mass', 'break', 'late'].indexOf(r.code) !== -1 && r.eta != null;
  const from = live ? Math.ceil(Math.max(r.eta, date === Utilities.formatDate(new Date(now), tz[0], 'yyyy-MM-dd') ? now : 0) / step) * step : null;
  const prev = r.prev ? (rec.snap.rows || []).filter(function (x) { return x.wo === r.prev; })[0] : null;
  const ll = (a, b) => a != null && b != null ? { latitude: a, longitude: b } : { latitude: null, longitude: null };
  const conf = GX_SCH_CONF[r.conf] || GX_SCH_CONF.none, start = r.ci != null ? r.ci : r.eta, finish = r.co != null ? r.co : r.end;
  // Days of the work itself: the day of the start (check-in, else ETA) and of the finish (check-out, else planned finish).
  // An H+1 row is not worked on this date: its earliest day is the next one. A cancelled row keeps the list date.
  const dIso = ms => gxSchFmt_(ms, tz[0], 'yyyy-MM-dd');
  let sIso = date, eIso = date;
  if (r.code === 'next') { sIso = eIso = gxSchAdd_(date, 1); }
  else if (r.code !== 'cancel') { sIso = start != null ? dIso(start) : date; eIso = finish != null ? dIso(finish) : sIso; if (eIso < sIso) eIso = sIso; }
  const k = String(r.wo || '').toUpperCase();
  return {
    id: (rec.ids && rec.ids[k]) || (woIds && woIds[k]) || null,
    number: r.wo,
    type: { code: type, name: GX_SCH_TYPES[type] },
    status: { name: r.gs || null },
    report: { status: { name: r.rep || null } },
    priority: { name: r.prio || r.tier || null },
    category: { name: r.cat || null },
    problem: r.prob || null,
    companyOffice: { name: /^globalxtreme\b/i.test(branch) ? branch : 'GlobalXtreme ' + branch },
    area: r.area || null,
    date: r.dow ? gxSchDay_(r.dow) : null,
    startDate: gxSchDay_(sIso),
    endDate: gxSchDay_(eIso),
    createdAt: r.t ? f(r.t) : null,
    latitude: r.lat, longitude: r.lng,
    serviceLocation: { circuitId: r.cid || null, userId: r.uid || null, holderName: r.nm || null, packageName: r.vari || null,
      productVariant: { alias: r.vari || null, product: { name: r.prod || null } }, status: { name: r.acct || null } },
    technician: r.tech ? { employeeId: r.tid || null, fullName: r.tech } : null,
    technicians: techs,
    ids: {
      date: gxSchDay_(date),
      startDate: gxSchDay_(sIso),
      endDate: gxSchDay_(eIso),
      startAt: start != null ? f(start) : null,
      endAt: finish != null ? f(finish) : null,
      carriedOver: false,
      status: { code: r.code, name: GX_SCH_STATUS[r.code] || r.code },
      sequence: r.seq != null ? r.seq : null,
      totalStops: r.of != null ? r.of : null,
      jobsBefore: r.ahead != null ? r.ahead : null,
      team: T ? { number: T.n, name: T.name, area: T.area || null, technicians: techs,
        hub: Object.assign({ name: T.hub.name || null }, ll(T.hub.lat, T.hub.lng)),
        shiftStart: hmF(T.s), shiftEnd: hmF(T.e), lunch: T.lunch && T.lunch[0] != null ? { from: hmF(T.lunch[0]), to: hmF(T.lunch[1]) } : null } : null,
      eta: r.eta != null ? f(r.eta) : null,
      etaWindow: live ? { from: hmF(from), to: hmF(from + 120 * 60000), timezone: tz[1] } : null,
      estimatedFinish: r.end != null ? f(r.end) : null,
      workMinutes: r.dur != null ? r.dur : null,
      travel: r.seq != null ? {
        from: prev ? Object.assign({ kind: 'workOrder', number: prev.wo }, ll(prev.lat, prev.lng)) : Object.assign({ kind: 'hub', name: T ? T.hub.name || null : null }, T ? ll(T.hub.lat, T.hub.lng) : ll(null, null)),
        driveMinutes: r.hop, distanceKm: r.km, source: r.road ? 'road' : 'estimate' } : null,
      previousNumber: r.prev || null,
      nextNumber: r.next || null,
      checkIn: r.ci != null ? f(r.ci) : null,
      checkOut: r.co != null ? f(r.co) : null,
      customerConfirmation: { code: conf[0], name: conf[1] },
      dispatcherNote: r.note ? { text: r.note, by: r.nb || null, at: r.na ? f(r.na) : null } : null,
      teamMembersInGxOne: r.mates ? r.mates.split(',').map(function (x) { const p = x.split('|'); return { fullName: p[0].trim(), employeeId: (p[1] || '').trim() || null }; }) : [],
      deferredReason: r.code === 'next' ? r.why || null : null,
      newToday: !!r.nw,
      warnings: r.fl || [],
      navigationUrl: r.lat != null && r.lng != null ? 'https://www.google.com/maps/dir/?api=1&destination=' + r.lat + ',' + r.lng : null,
      updatedAt: f(rec.at),
      fresh: fresh,
    },
  };
}
// The work orders of the IDS list of one day, in route order (team, then sequence).
// opt.deferred: add H+1 rows. opt.cancelled: add cancelled rows. opt.carried: add the unfinished work of the day before
// (ids.carriedOver: true), unless the day itself already has it. By default only the team routes of that date.
// A route row that was started on an earlier day (check-in before this date) is not work of this date and is left out.
// src (optional): gxSchSrc_; default the last days. opt.pre(type, branch, rec, row): a quick test on the raw row, so a long
// range builds only the work orders that can pass the filters.
function gxSchAll_(date, now, opt, src) {
  const o = opt || {}, out = [], seen = {}, prev = gxSchAdd_(date, -1), from = src || gxSchSrc_([date, prev], now);
  const woIds = typeof gxWoIds_ === 'function' ? (function () { try { return gxWoIds_() || {}; } catch (e) { return {}; } })() : {};
  const day = function (d, carry) {
    from(d).forEach(function (kr) {
      const k = kr[0], p = k.split('|'), rec = kr[1]; if (!rec || !rec.snap) return;
      const S = rec.snap, add = function (r) {
        const key = p[0] + '|' + String(r.wo || '').toUpperCase();
        if (seen[key]) return;
        if (carry && (GX_SCH_OPEN.indexOf(r.code) === -1 || r.co != null)) return;
        if (o.pre && !o.pre(p[0], p[1], rec, r)) return;
        const x = gxSchItem_(p[0], p[1], d, rec, r, now, woIds);
        if (!carry && r.code !== 'next' && r.code !== 'cancel' && gxSchIso_(x.startDate) < d) return;
        seen[key] = true;
        x._snap = k;
        if (carry) x.ids.carriedOver = true;
        out.push(x);
      };
      (S.rows || []).slice().sort(function (a, b) { return a.team - b.team || a.seq - b.seq; }).forEach(add);
      if (carry) return;
      if (o.deferred) (S.next || []).forEach(add);
      if (o.cancelled) (S.cx || []).forEach(add);
    });
  };
  day(date, false);
  if (o.carried) day(prev, true);
  return out;
}
function gxSchIso_(dmy) { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dmy || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
// Fills id: null of the answered work orders. Each WO is looked up on GX One at most once per 15 minutes; a found id is kept
// in its snapshot (cache and Drive), so it stays when the WO is Closed. Removes the helper field _snap.
function gxSchFillIds_(items) {
  const c = CacheService.getScriptCache(), want = [], seen = {};
  items.forEach(function (x) {
    const k = String(x.number || '').toUpperCase();
    if (!x.id && /^[A-Z]{3}-/.test(k) && !seen[k] && !c.get('gxsch_noid_' + k) && want.length < GX_SCH_ID_FETCH) { seen[k] = true; want.push(k); }
  });
  let got = {};
  if (want.length && typeof gxWoIdFetch_ === 'function') { try { got = gxWoIdFetch_(want) || {}; } catch (e) { got = {}; } }
  want.forEach(function (k) { if (!got[k]) c.put('gxsch_noid_' + k, '1', 900); });
  const bySnap = {};
  items.forEach(function (x) {
    const k = String(x.number || '').toUpperCase();
    if (!x.id && got[k]) { x.id = got[k]; if (x._snap) (bySnap[x._snap] = bySnap[x._snap] || {})[k] = got[k]; }
    delete x._snap;
  });
  const keys = Object.keys(bySnap);
  if (!keys.length) return;
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return; }
  try {
    const all = gxSchDriveAll_();
    let drive = false;
    keys.forEach(function (sk) {
      const p = sk.split('|'), rec = gxSchLoad_(p[0], p[1], p[2]); if (!rec) return;
      rec.ids = Object.assign({}, rec.ids || {}, bySnap[sk]);
      gxSchCachePut_(gxSchKey_(p[0], p[1], p[2]), JSON.stringify(rec));
      if (all[sk]) { all[sk].ids = Object.assign({}, all[sk].ids || {}, bySnap[sk]); drive = true; }
    });
    if (drive) gxSchFile_().setContent(JSON.stringify(all));
  } finally { lock.releaseLock(); }
}
function gxSchOut_(code, message, result, pagination) {
  const o = { status: { code: code, message: message }, result: result };
  if (pagination) o.pagination = pagination;
  return gxJson_(o);
}
function gxSchDate_(v, now) {
  const s = String(v || '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (m) return s;
  return s ? null : Utilities.formatDate(new Date(now), 'Asia/Makassar', 'yyyy-MM-dd');
}
// From the gateway (doPost): token from the Authorization header, path and query string of the request.
function gxSchedApiPost_(req) {
  const q = req && req.query && typeof req.query === 'object' ? req.query : {}, p = {};
  Object.keys(q).forEach(function (k) { if (k !== 'key' && k !== 'path' && k !== 'action' && q[k] != null) p[k] = String(q[k]); });
  p.key = String((req && req.token) || '');
  p.path = String((req && req.path) || 'work-orders');
  return gxSchedApi_({ parameter: p, viaGateway: true });
}
function gxSchedApi_(e) {
  if (!e || e.viaGateway !== true)
    return gxSchOut_(400, 'Use the IDS API gateway and send the token in the Authorization header. A token in the URL is not accepted.', null);
  const p = (e && e.parameter) || {}, now = Date.now(), key = String(p.key || '').trim().replace(/^bearer\s+/i, ''), sk = PropertiesService.getScriptProperties().getProperty('GX_SCHEDULE_KEY') || '';
  let ok = !!sk && key === sk;
  if (!ok) { const u = gxUser_(key); ok = !!u && u.role === 'admin'; }
  if (!ok) return gxSchOut_(401, 'Unauthorized', null);
  const path = String(p.path || '').replace(/^\/+|\/+$/g, ''), seg = path.split('/');
  const cid = seg[0] === 'work-orders' && seg[1] === 'cid' ? decodeURIComponent(seg[2] || '') : String(p.cid || '');
  const number = seg[0] === 'work-orders' && seg[1] && seg[1] !== 'cid' ? decodeURIComponent(seg[1]) : String(p.number || p.woNumber || '');
  const date = gxSchDate_(p.date, now);
  if (!date) return gxSchOut_(400, 'date must be dd/MM/yyyy or yyyy-MM-dd', null);
  const norm = v => String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase(), yes = v => String(v).toLowerCase() === 'true';
  const opt = { deferred: yes(p.includeDeferred), cancelled: yes(p.includeCancelled), carried: yes(p.includeCarriedOver) };
  // Range (LIVE33): startDate and/or endDate. One of them alone means that one day.
  const has = v => v != null && String(v).trim() !== '';
  let range = null;
  if (has(p.startDate) || has(p.endDate)) {
    const a = gxSchDate_(has(p.startDate) ? p.startDate : p.endDate, now), b = gxSchDate_(has(p.endDate) ? p.endDate : p.startDate, now);
    if (!a || !b) return gxSchOut_(400, 'startDate and endDate must be dd/MM/yyyy or yyyy-MM-dd', null);
    if (a > b) return gxSchOut_(400, 'startDate must not be after endDate', null);
    const span = Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
    if (span > GX_SCH_RANGE_MAX) return gxSchOut_(400, 'startDate to endDate may cover at most ' + GX_SCH_RANGE_MAX + ' days (asked: ' + span + ')', null);
    range = []; for (let d = a; d <= b; d = gxSchAdd_(d, 1)) range.push(d);
  }
  const asc = String(p.sort || '').toLowerCase() === 'asc';
  const days = range ? (asc ? range : range.slice().reverse()) : [date];
  // Quick tests on the raw rows (the same filters run again on the built work orders below).
  const types = String(p.typeCodes || p.type || '').toUpperCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  const office = p.companyOffice || p.branch ? norm(p.companyOffice || p.branch) : '', emp = p.employeeId ? norm(p.employeeId) : '';
  opt.pre = function (type, branch, rec, r) {
    if (types.length && types.indexOf(type) === -1) return false;
    if (office && norm(branch).indexOf(office) === -1) return false;
    if (cid && r.cid != null && norm(r.cid) !== norm(cid) && r.code !== 'cancel') return false;
    if (emp) {
      const T = r.team != null ? ((rec.snap.teams || [])[r.team] || null) : null;
      if (!(T && (T.tx || []).some(function (x) { return norm(x[1]) === emp; })) && !(r.tech && norm(r.tid) === emp)) return false;
    }
    return true;
  };
  const src = gxSchSrc_(days.concat(opt.carried ? days.map(function (d) { return gxSchAdd_(d, -1); }) : []), now);
  if (number) {
    // One WO: with a date or a range, only those days (H+1 and cancelled rows included; newest day first). Without them:
    // today, then tomorrow, then the earlier days still kept, so a Closed WO of the last days can still be traced.
    const dates = range ? range.slice().reverse() : String(p.date || '').trim() ? [date] : [date, gxSchAdd_(date, 1)].concat([1, 2, 3].map(function (n) { return gxSchAdd_(date, -n); }));
    const one = range ? src : gxSchSrc_(dates, now);
    let hit = null, weak = null;
    for (let i = 0; i < dates.length && !hit; i++) {
      gxSchAll_(dates[i], now, { deferred: true, cancelled: true, carried: opt.carried }, one).forEach(function (x) {
        if (norm(x.number) !== norm(number)) return;
        if (x.ids.status.code === 'next' || x.ids.status.code === 'cancel') { if (!weak) weak = x; } else if (!hit) hit = x;
      });
    }
    hit = hit || weak;
    if (hit) gxSchFillIds_([hit]);
    const where = range ? gxSchDay_(range[0]) + ' to ' + gxSchDay_(range[range.length - 1]) : dates.length > 1 ? 'the last days' : gxSchDay_(date);
    return hit ? gxSchOut_(200, 'OK', hit) : gxSchOut_(404, 'Result not found: work order ' + number + ' is not in the IDS schedule of ' + where, null);
  }
  let list = [];
  days.forEach(function (d) { list = list.concat(gxSchAll_(d, now, opt, src)); });
  if (cid) list = list.filter(function (x) { return norm(x.serviceLocation.circuitId) === norm(cid); });
  if (types.length) list = list.filter(function (x) { return types.indexOf(x.type.code) !== -1; });
  if (office) list = list.filter(function (x) { return norm(x.companyOffice.name).indexOf(office) !== -1; });
  if (emp) list = list.filter(function (x) { return (x.ids.team && x.ids.team.technicians.some(function (t) { return norm(t.employeeId) === emp; })) || (x.technician && norm(x.technician.employeeId) === emp); });
  if (p.team) list = list.filter(function (x) { return x.ids.team && String(x.ids.team.number) === String(p.team); });
  const st = String(p.status || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (st.length) list = list.filter(function (x) { return st.indexOf(x.ids.status.code) !== -1; });
  if (range && yes(p.latestOnly)) {
    // One entry per WO: the one of its latest day.
    const last = {};
    list.forEach(function (x, i) { const k = x.type.code + '|' + x.number, d = gxSchIso_(x.ids.date); if (!last[k] || d > last[k][0]) last[k] = [d, i]; });
    list = list.filter(function (x, i) { return last[x.type.code + '|' + x.number][1] === i; });
  }
  const limit = Math.max(1, Math.min(500, Math.round(+p.limit || 100))), page = Math.max(1, Math.round(+p.page || 1)), total = list.length;
  const part = list.slice((page - 1) * limit, page * limit), pg = { page: page, limit: limit, total: total, totalPage: Math.ceil(total / limit) };
  if (!part.length) return gxSchOut_(404, 'Result not found', [], pg);
  gxSchFillIds_(part);
  return gxSchOut_(200, 'OK', part, pg);
}

/* ---------- run by hand in the editor ---------- */
// Makes the key for GX One (once) and shows it in the log. Run it again to see the key; gxScheduleKeyNew() replaces it.
function gxScheduleKey() {
  const P = PropertiesService.getScriptProperties();
  if (!P.getProperty('GX_SCHEDULE_KEY')) P.setProperty('GX_SCHEDULE_KEY', 'sch-' + Utilities.getUuid().replace(/-/g, ''));
  Logger.log('GX_SCHEDULE_KEY: ' + P.getProperty('GX_SCHEDULE_KEY') + '\nBerikan hanya ke tim GX One, lewat jalur pribadi.');
}
function gxScheduleKeyNew() { PropertiesService.getScriptProperties().deleteProperty('GX_SCHEDULE_KEY'); gxScheduleKey(); }
// What the API holds now, per type, branch and day. No customer or technician is logged.
function gxScheduleTest() {
  const idx = gxSchIndex_(), now = Date.now(), L = ['Snapshot jadwal IDS:'];
  Object.keys(idx).sort().forEach(function (k) {
    const p = k.split('|'), rec = gxSchLoad_(p[0], p[1], p[2]), S = rec && rec.snap;
    L.push('  ' + p[0] + ' · ' + p[1] + ' · ' + gxSchDay_(p[2]) + ': ' + (S ? S.rows.length + ' WO di ' + S.teams.filter(function (t, i) { return S.rows.some(function (r) { return r.team === i; }); }).length + ' team, ' + S.next.length + ' H+1' : 'tidak terbaca') +
      ' · dikirim ' + Math.round((now - idx[k]) / 60000) + ' menit lalu');
  });
  if (L.length === 1) L.push('  belum ada. Buka IDS WWR atau WCM di dashboard (versi LIVE23), tunggu 1 menit, lalu jalankan lagi.');
  L.push('Kunci: ' + (PropertiesService.getScriptProperties().getProperty('GX_SCHEDULE_KEY') ? 'sudah dibuat' : 'BELUM, jalankan gxScheduleKey'));
  Logger.log(L.join('\n'));
}

// gxScheduleRangeTest: how long the API takes for the last 7, 30 and 60 days, all technicians and one technician
// (the first technician found today). Logs the time and the number of work orders. Run it by hand in the editor (LIVE33).
function gxScheduleRangeTest() {
  const sk = PropertiesService.getScriptProperties().getProperty('GX_SCHEDULE_KEY');
  if (!sk) { Logger.log('Run gxScheduleKey first.'); return; }
  const now = Date.now(), iso = n => Utilities.formatDate(new Date(now - n * 86400000), 'Asia/Makassar', 'yyyy-MM-dd'), L = [];
  const ask = q => { const t = Date.now(), r = gxSchedApiPost_({ token: sk, path: 'work-orders', query: q }); return [Date.now() - t, r.status.code, r.pagination ? r.pagination.total : 0, r]; };
  const today = ask({ limit: '1' }), first = today[3].result && today[3].result[0], emp = first && first.ids.team && first.ids.team.technicians[0] ? first.ids.team.technicians[0].employeeId : '';
  [7, 30, 60].forEach(function (n) {
    const a = ask({ startDate: iso(n - 1), endDate: iso(0) });
    L.push(n + ' days, all: ' + Math.round(a[0] / 100) / 10 + ' s, HTTP ' + a[1] + ', ' + a[2] + ' WO');
    if (emp) { const b = ask({ startDate: iso(n - 1), endDate: iso(0), employeeId: emp }); L.push(n + ' days, ' + emp + ': ' + Math.round(b[0] / 100) / 10 + ' s, HTTP ' + b[1] + ', ' + b[2] + ' WO'); }
  });
  const ids = {}; PropertiesService.getScriptProperties().getKeys().filter(function (k) { return /^GX_SCH_ARCH_/.test(k); }).forEach(function (k) { Object.assign(ids, gxSchArchIds_(k.slice(12))); });
  const d = Object.keys(ids).sort();
  L.push('Archived days: ' + d.length + (d.length ? ' (' + d[0] + ' to ' + d[d.length - 1] + ')' : '') + '. The last ' + GX_SCH_DAYS + ' days are read from the Drive copy.');
  Logger.log(L.join('\n'));
}
