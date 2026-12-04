/* VERSI: LIVE30 (2026-12-04) */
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
 */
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
  const snap = gxSchClean_(req.snap), body = JSON.stringify(snap), id = type + '|' + branch + '|' + date;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const old = gxSchLoad_(type, branch, date), changed = !old || JSON.stringify(old.snap) !== body;
    const rec = { at: Date.now(), by: user.name, snap: snap };
    gxSchCachePut_(gxSchKey_(type, branch, date), JSON.stringify(rec));
    const idx = gxSchIndex_(); idx[id] = rec.at;
    const keep = Utilities.formatDate(new Date(Date.now() - GX_SCH_DAYS * 86400000), 'Asia/Makassar', 'yyyy-MM-dd');
    Object.keys(idx).forEach(function (k) { if (k.split('|')[2] < keep) delete idx[k]; });
    CacheService.getScriptCache().put('gxsch_idx', JSON.stringify(idx), 21600);
    if (changed) {
      const all = gxSchDriveAll_(); all[id] = rec;
      Object.keys(all).forEach(function (k) { if (k.split('|')[2] < keep) delete all[k]; });
      gxSchFile_().setContent(JSON.stringify(all));
    }
    return gxJson_({ sched: { ok: true, changed: changed, rows: snap.rows.length } });
  } finally { lock.releaseLock(); }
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
  return {
    id: (woIds && woIds[String(r.wo || '').toUpperCase()]) || null,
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
    startDate: gxSchDay_(date),
    endDate: gxSchDay_(gxSchAdd_(date, 1)),
    createdAt: r.t ? f(r.t) : null,
    latitude: r.lat, longitude: r.lng,
    serviceLocation: { circuitId: r.cid || null, userId: r.uid || null, holderName: r.nm || null, packageName: r.vari || null,
      productVariant: { alias: r.vari || null, product: { name: r.prod || null } }, status: { name: r.acct || null } },
    technician: r.tech ? { employeeId: r.tid || null, fullName: r.tech } : null,
    technicians: techs,
    ids: {
      date: gxSchDay_(date),
      startDate: gxSchDay_(date),
      endDate: gxSchDay_(gxSchAdd_(date, 1)),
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
// All work orders of the snapshots of one day, in route order. Work orders of the day before that are not finished yet
// (work that runs past midnight) follow, with ids.carriedOver: true, unless the day itself already has them.
function gxSchAll_(date, now) {
  const idx = gxSchIndex_(), out = [], seen = {}, prev = gxSchAdd_(date, -1);
  const woIds = typeof gxWoIds_ === 'function' ? gxWoIds_() : {};
  const day = function (d, carry) {
    Object.keys(idx).sort().forEach(function (k) {
      const p = k.split('|'); if (p[2] !== d) return;
      const rec = gxSchLoad_(p[0], p[1], p[2]); if (!rec || !rec.snap) return;
      const S = rec.snap, add = function (r) {
        const key = p[0] + '|' + String(r.wo || '').toUpperCase();
        if (carry && (seen[key] || GX_SCH_OPEN.indexOf(r.code) === -1 || r.co != null)) return;
        seen[key] = true;
        const x = gxSchItem_(p[0], p[1], d, rec, r, now, woIds);
        if (carry) x.ids.carriedOver = true;
        out.push(x);
      };
      (S.rows || []).slice().sort(function (a, b) { return a.team - b.team || a.seq - b.seq; }).forEach(add);
      if (carry) return;
      (S.next || []).forEach(add);
      (S.cx || []).forEach(add);
    });
  };
  day(date, false);
  day(prev, true);
  return out;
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
  const norm = v => String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase();
  let list = gxSchAll_(date, now);
  if (number) {
    const hit = list.filter(function (x) { return norm(x.number) === norm(number); })[0];
    return hit ? gxSchOut_(200, 'OK', hit) : gxSchOut_(404, 'Work order ' + number + ' is not in the IDS schedule of ' + gxSchDay_(date), null);
  }
  if (cid) list = list.filter(function (x) { return norm(x.serviceLocation.circuitId) === norm(cid); });
  const types = String(p.typeCodes || p.type || '').toUpperCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (types.length) list = list.filter(function (x) { return types.indexOf(x.type.code) !== -1; });
  if (p.companyOffice || p.branch) { const b = norm(p.companyOffice || p.branch); list = list.filter(function (x) { return norm(x.companyOffice.name).indexOf(b) !== -1; }); }
  if (p.employeeId) {
    const id = norm(p.employeeId);
    list = list.filter(function (x) { return (x.ids.team && x.ids.team.technicians.some(function (t) { return norm(t.employeeId) === id; })) || (x.technician && norm(x.technician.employeeId) === id); });
  }
  if (p.team) list = list.filter(function (x) { return x.ids.team && String(x.ids.team.number) === String(p.team); });
  const st = String(p.status || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (st.length) list = list.filter(function (x) { return st.indexOf(x.ids.status.code) !== -1; });
  if (String(p.includeDeferred) === 'false') list = list.filter(function (x) { return x.ids.status.code !== 'next'; });
  if (String(p.includeCancelled) !== 'true') list = list.filter(function (x) { return x.ids.status.code !== 'cancel'; });
  const limit = Math.max(1, Math.min(500, Math.round(+p.limit || 100))), page = Math.max(1, Math.round(+p.page || 1)), total = list.length;
  return gxSchOut_(200, total ? 'OK' : 'No work orders in the IDS schedule for this query', list.slice((page - 1) * limit, page * limit),
    { page: page, limit: limit, total: total, totalPage: Math.ceil(total / limit) });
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
