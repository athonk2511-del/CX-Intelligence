/* VERSI: LIVE29 (2026-12-04) */
/* CX Intelligence — technician positions from the GX One tracker for the IDS, instead of Traccar.
 *
 * Add this file to the proxy project (+ → Script, name it "track"). It uses gxWoCall_ and GX_WO_TOKEN of wo.gs.
 * See TRACKER_SETUP.md.
 *
 * Script properties used:
 *   GX_TRACK_SOURCE  gxone = IDS uses the GX One tracker. Empty = Traccar, as before.
 *   GX_TRACK_MAP     Optional JSON that overrides the field mapping, for example {"emp":"employee.code","time":"lastSeen"}
 *   GX_TRACK_QUERY   Optional query string added to the position list, for example "companyOfficeIds=1".
 *
 * Movement history (LIVE29): every new snapshot also appends the positions that changed (moved 25 m or more, or every
 * 5 minutes while standing still) of the technicians the IDS follows, to the "IDS History" spreadsheet of history.gs, one
 * sheet "Trail yyyy-MM-dd" per day, kept 35 days. GET ?action=gxtrack&trail=yyyy-MM-dd[&emp=<employee id>] reads them.
 * Positions are written while at least one IDS or tracking screen is open; for a full day without open screens, add a
 * time-driven trigger on gxTrailTick (Triggers → Add trigger → gxTrailTick → Time-driven → Every minute).
 */
const GX_TRK = '/technician-trackings';
const GX_TRK_TTL = 25;             // seconds one snapshot is shared by every screen
const GX_TRK_PATHS = {
  emp: ['employeeId', 'employee.employeeId', 'technician.employeeId', 'employee.id', 'technician.id'],
  name: ['fullName', 'employee.fullName', 'technician.fullName', 'employeeName', 'technicianName', 'name', 'employee.name', 'technician.name'],
  lat: ['latitude', 'lat'], lng: ['longitude', 'lng', 'long', 'lon'],
  time: ['trackedAt', 'recordedAt', 'locatedAt', 'capturedAt', 'lastSeenAt', 'lastLocationAt', 'lastTrackedAt', 'lastUpdatedAt', 'trackingAt', 'timestamp', 'time', 'date', 'updatedAt', 'createdAt'],
  speed: ['speed', 'velocity'], battery: ['batteryLevel', 'battery', 'batteryPercentage'], acc: ['accuracy', 'horizontalAccuracy'],
  model: ['deviceModel', 'device.model', 'phoneModel'], charge: ['isCharging', 'charging'],
  jobs: ['activeWorkOrderCount'], came: ['arrivedCount'],
  office: ['companyOffice', 'employee.companyOffice', 'technician.companyOffice', 'branchOffice', 'branch'],
  on: ['trackingEnabled', 'isTrackingEnabled', 'setting.trackingEnabled'],
};
function gxTrkOn_() { return String(PropertiesService.getScriptProperties().getProperty('GX_TRACK_SOURCE') || '').trim().toLowerCase() === 'gxone'; }
function gxTrkMap_() {
  const s = PropertiesService.getScriptProperties().getProperty('GX_TRACK_MAP');
  if (!s) return {};
  try { return JSON.parse(s) || {}; } catch (e) { throw new Error('GX_TRACK_MAP is not valid JSON'); }
}

/* ---------- mapping (plain functions) ---------- */
function gxTrkPick_(o, key, map) {
  const paths = (map[key] ? [map[key]] : []).concat(GX_TRK_PATHS[key]);
  for (let i = 0; i < paths.length; i++) { const v = gxWoAt_(o, paths[i]); if (typeof v === 'boolean') return String(v); const s = gxWoText_(v); if (s) return s; }
  return '';
}
// The object that holds the coordinates: the row itself, or a part of it such as lastLocation.
function gxTrkSpot_(o, map, d) {
  if (!o || typeof o !== 'object' || Array.isArray(o) || (d || 0) > 3) return null;
  if (gxTrkPick_(o, 'lat', map) && gxTrkPick_(o, 'lng', map)) return o;
  const ks = Object.keys(o);
  for (let i = 0; i < ks.length; i++) { const r = gxTrkSpot_(o[ks[i]], map, (d || 0) + 1); if (r) return r; }
  return null;
}
function gxTrkMs_(s) {
  if (/^\d{10}$/.test(s)) return +s * 1000;
  if (/^\d{13}$/.test(s)) return +s;
  // Date text without a time is not a position time.
  return /\d{1,2}:\d{2}/.test(s) ? gxWoMs_(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d$/.test(s) || /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(s) ? s + ':00' : s) : NaN;
}
function gxTrkTime_(o, spot, map) {
  const keys = (map.time ? [map.time] : []).concat(GX_TRK_PATHS.time), src = spot === o ? [o] : [spot, o];
  for (let s = 0; s < src.length; s++) for (let i = 0; i < keys.length; i++) {
    const t = gxTrkMs_(gxWoText_(gxWoAt_(src[s], keys[i])));
    if (t > 0) return t;
  }
  return NaN;
}
// Newest usable position per technician: [employee id, name, lat, lng, time ms, speed km/h or null, battery or null, office,
// has work (open work orders or an arrival today), number of arrivals, phone model, charging (true, false or null)].
function gxTrkNormalize_(raw, map, now) {
  const by = {}, bad = { emp: 0, xy: 0, time: 0, future: 0, off: 0 };
  raw.forEach(function (o) {
    const emp = gxTrkPick_(o, 'emp', map), spot = gxTrkSpot_(o, map, 0);
    if (gxTrkPick_(o, 'on', map) === 'false') { bad.off++; return; }
    if (!emp) { bad.emp++; return; }
    const xy = spot && gxWoXY_(gxTrkPick_(spot, 'lat', map), gxTrkPick_(spot, 'lng', map));
    if (!xy) { bad.xy++; return; }
    const t = gxTrkTime_(o, spot, map);
    if (!(t > 0)) { bad.time++; return; }
    if (t > now + 5 * 60000) { bad.future++; return; }
    if (by[emp] && by[emp][4] >= t) return;
    const num = function (k) { const s = gxTrkPick_(spot, k, map) || gxTrkPick_(o, k, map); return s !== '' && isFinite(+s) ? +s : null; };
    by[emp] = [emp, gxTrkPick_(o, 'name', map) || emp, xy[0], xy[1], t, num('speed'), num('battery'), gxTrkPick_(o, 'office', map), (num('jobs') || 0) + (num('came') || 0) > 0, num('came') || 0,
      (gxTrkPick_(spot, 'model', map) || gxTrkPick_(o, 'model', map)).slice(0, 40), { 'true': true, '1': true, 'false': false, '0': false }[(gxTrkPick_(spot, 'charge', map) || gxTrkPick_(o, 'charge', map)).toLowerCase()]];
    if (by[emp][11] === undefined) by[emp][11] = null;
    if (by[emp][6] != null && by[emp][6] < 0) by[emp][6] = null;      // unknown on some phones
  });
  // Battery sent as a fraction (0 to 1) by every phone.
  const bat = Object.keys(by).map(function (k) { return by[k][6]; }).filter(function (v) { return v != null; });
  if (bat.length > 2 && Math.max.apply(null, bat) <= 1 && bat.some(function (v) { return v > 0 && v < 1; })) Object.keys(by).forEach(function (k) { if (by[k][6] != null) by[k][6] = Math.round(by[k][6] * 100); });
  const rows = Object.keys(by).sort().map(function (k) { return by[k]; }), issues = [];
  if (!raw.length) issues.push('The tracker answered no technician.');
  else if (!rows.length) issues.push('No usable position: ' + JSON.stringify(bad) + '.');
  if (bad.future > raw.length * 0.2) issues.push(bad.future + ' positions lie in the future: check the time zone of the tracker.');
  return { rows: rows, bad: bad, issues: issues };
}
// Only technicians the IDS has a reason to follow keep their position: those with work, and those linked to a team. The
// others stay as a name in the list of Teams & crew, without a location.
function gxTrkNeeded_(rows, linked) {
  return rows.map(function (r) { return r[8] || linked[String(r[0]).toLowerCase()] ? r.slice(0, 8).concat([r[10] || '', r[11] == null ? null : r[11]]) : [r[0], r[1], null, null, null, null, null, r[7], '', null]; });
}
function gxTrkNames_(raw, map) {
  const by = {};
  raw.forEach(function (o) { const emp = gxTrkPick_(o, 'emp', map), name = gxTrkPick_(o, 'name', map); if (emp && name) by[emp] = [emp, name, gxTrkPick_(o, 'office', map)]; });
  return Object.keys(by).sort().map(function (k) { return by[k]; });
}
// Since 2026-12-01 the technicians belong to the plan of a day (plan.tx); older plans keep them in the settings.
function gxTrkCrews_(types) {
  const out = [];
  types.forEach(function (t) { 
    const st = gxIdsLoad_(t), own = Object.keys(st.plans || {}).filter(function (n) { return n.indexOf('@') < 0 && st.plans[n] && st.plans[n].tx; });
    if (own.length) own.forEach(function (n) { out.push({ crew: st.plans[n].tx }); }); else out.push(st.cfg);
  });
  return out;
}
// Employee ids linked to a team in the shared IDS settings ("Name|employee id, ...").
function gxTrkLinked_(cfgs) {
  const out = {};
  cfgs.forEach(function (c) { ((c && c.crew) || []).forEach(function (x) { String((x && x.gx) || '').split(',').forEach(function (y) { const id = (y.split('|')[1] || '').trim().toLowerCase(); if (id) out[id] = true; }); }); });
  return out;
}
// Arrival times per work order, from /technician-trackings/<employee id>. A technician is asked only when the number of
// arrivals changed, or every 15 minutes while the phone is sending (arrivedCount also counts older visits, so one WO that
// closes and one that is reached can leave it unchanged). A few per read, the longest waiting first.
// st = { day, n: { employee id: [count, asked at] }, a: { WO: [ms, metres, employee id] } }
// of today; one(employee id) answers that technician's rows.
const GX_TRK_ARR = 5;
function gxTrkArrivals_(rows, st, now, one) {
  const day = Math.floor((now + 28800000) / 86400000), day0 = day * 86400000 - 28800000;
  if (!st || st.day !== day) st = { day: day, n: {}, a: {} };
  const was = function (r) { return st.n[r[0]] || [null, 0]; };
  rows.filter(function (r) { const w = was(r); return r[9] && (w[0] !== r[9] || (now - w[1] > 15 * 60000 && now - r[4] < 30 * 60000)); })
    .sort(function (a, b) { return was(a)[1] - was(b)[1]; }).slice(0, GX_TRK_ARR).forEach(function (r) {
    let list; try { list = one(r[0]); } catch (e) { return; }      // asked again at the next read
    list.forEach(function (o) {
      const wo = gxWoText_(gxWoAt_(o, 'number')).toUpperCase(), t = gxTrkMs_(gxWoText_(gxWoAt_(o, 'arrival.arrivedAt'))), m = gxWoText_(gxWoAt_(o, 'arrival.distanceMeters'));
      if (!/^(WWR|WCM)-/.test(wo) || !(t >= day0) || t > now + 5 * 60000) return;
      if (!st.a[wo] || t < st.a[wo][0]) st.a[wo] = [t, m !== '' && isFinite(+m) ? Math.round(+m) : null, r[0]];      // first arrival of the day
    });
    st.n[r[0]] = [r[9], now];
  });
  return st;
}
// Every page of one list. call(path, query) answers a parsed body.
function gxTrkPages_(call, path, query, max) {
  let raw = [], pages = 1, n = 0, total = null;
  for (let p = 1; p <= Math.min(pages, max || 10); p++) {
    const b = call(path, query + (query ? '&' : '') + 'page=' + p), rows = gxWoRows_(b), pg = gxWoPaging_(b);
    if (!rows) { const one = b && (b.result || b.data); if (pg.total === 0) break; if (one && typeof one === 'object') raw.push(one); break; }
    n++; raw = raw.concat(rows);
    if (pg.pages != null) pages = pg.pages;
    if (pg.total != null) total = pg.total;
    if (!rows.length) break;
  }
  return { raw: raw, pages: n, total: total, cut: pages > (max || 10) };
}

/* ---------- shared snapshot ---------- */
// GET action=gxtrack: { gxtrack: { on, at, rows, problem } }
function gxTrkGet_(user, p) {
  if (user.role !== 'admin' && !(user.menus || []).some(function (m) { return GX_TRACK_MENUS.indexOf(m) !== -1; })) return gxJson_({ error: 'UNAUTHORIZED' });
  // names=1: technicians to choose from in Teams & crew (id, name, office; no position), also while Traccar is still used.
  if (p && p.names) {
    const nc = CacheService.getScriptCache(), hit = nc.get('gxtrk_names');
    if (user.role === 'viewer') return gxJson_({ gxtrack: { names: [] } });
    if (hit) return gxJson_({ gxtrack: { names: JSON.parse(hit) } });
    try {
      const map = gxTrkMap_(), names = gxTrkNames_(gxTrkPages_(function (path, q) { return gxWoCall_(path, q, false); }, GX_TRK, 'limit=200').raw, map);
      nc.put('gxtrk_names', JSON.stringify(names), 600);
      return gxJson_({ gxtrack: { names: names } });
    } catch (e) { return gxJson_({ gxtrack: { names: [], problem: String(e.message || e).slice(0, 300) } }); }
  }
  if (!gxTrkOn_()) return gxJson_({ gxtrack: { on: false } });
  if (p && p.trail) return gxTrlGet_(p);
  const r = gxTrkSnap_(), s = r.s, problem = r.problem;
  return gxJson_({ gxtrack: { on: true, at: s ? s.at : 0, rows: s ? s.rows : null, arr: s && s.arr || {}, problem: problem || null } });
}

// The shared tracker snapshot: from the cache, or read again from GX One when older than GX_TRK_TTL seconds.
function gxTrkSnap_() {
  const c = CacheService.getScriptCache();
  let s = null, problem = c.get('gxtrk_err') || '';
  try { s = JSON.parse(c.get('gxtrk') || 'null'); } catch (e) {}
  if (!problem && (!s || Date.now() - s.at > GX_TRK_TTL * 1000) && !c.get('gxtrk_busy')) {
    c.put('gxtrk_busy', '1', 60);
    try {
      const map = gxTrkMap_(), extra = String(PropertiesService.getScriptProperties().getProperty('GX_TRACK_QUERY') || '').replace(/^[?&]+/, '');
      const all = gxTrkPages_(function (path, q) { return gxWoCall_(path, q, false); }, GX_TRK, 'limit=200' + (extra ? '&' + extra : ''));
      const nz = gxTrkNormalize_(all.raw, map, Date.now());
      if (nz.issues.length) throw new Error(nz.issues.join(' '));
      s = { at: Date.now(), rows: gxTrkNeeded_(nz.rows, gxTrkLinked_(gxTrkCrews_(['WWR', 'WCM']))) };
      // Arrivals never stop the positions: when they fail, the positions are answered without them.
      try {
        let st = null; try { st = JSON.parse(c.get('gxtrk_arr') || 'null'); } catch (e) {}
        st = gxTrkArrivals_(nz.rows, st, Date.now(), function (emp) { const b = gxWoCall_(GX_TRK + '/' + encodeURIComponent(emp), '', true); return b ? gxWoRows_(b) || [] : []; });
        c.put('gxtrk_arr', JSON.stringify(st), 21600);
        s.arr = st.a;
      } catch (e) { s.arr = {}; }
      c.put('gxtrk', JSON.stringify(s), 900);
      try { gxTrlRecord_(s.rows); } catch (e) {}   // history never stops the live positions
    } catch (e) { problem = String(e.message || e).slice(0, 300); c.put('gxtrk_err', problem, 30); }
    finally { c.remove('gxtrk_busy'); }
  }
  return { s: s, problem: problem };
}
// For a time-driven trigger: keeps the snapshot (and so the movement history) going when no screen is open.
function gxTrailTick() { if (gxTrkOn_()) gxTrkSnap_(); }

/* ---------- movement history ---------- */
const GX_TRL_KEEP = 35;            // days kept
const GX_TRL_MOVE = 25;            // metres moved before a new point is written
const GX_TRL_STILL = 5 * 60000;    // a point at least every 5 minutes while standing still
const GX_TRL_HEAD = ['employeeId', 'name', 'lat', 'lng', 'time', 'speed'];
function gxTrlDay_(t) { return Utilities.formatDate(new Date(t), 'Asia/Makassar', 'yyyy-MM-dd'); }
function gxTrlM_(a, b, c, d) { const R = 6371000, r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * R; }
// The points of rows (tracker rows [emp, name, lat, lng, time ms, speed, ...]) worth writing, given the last written point of each
// technician; updates last. Answers { 'yyyy-MM-dd': [[emp, name, lat, lng, time, speed], ...] }.
function gxTrlPick_(rows, last) {
  const add = {};
  (rows || []).forEach(function (r) {
    if (!r || r[2] == null || r[3] == null || !(r[4] > 0)) return;
    const emp = String(r[0]), p = last[emp];
    if (p && p[2] >= r[4]) return;
    if (p && gxTrlM_(p[0], p[1], r[2], r[3]) < GX_TRL_MOVE && r[4] - p[2] < GX_TRL_STILL) return;
    last[emp] = [r[2], r[3], r[4]];
    const day = gxTrlDay_(r[4]);
    (add[day] = add[day] || []).push([emp, String(r[1] || emp).slice(0, 60), Math.round(r[2] * 1e6) / 1e6, Math.round(r[3] * 1e6) / 1e6, r[4], r[5] == null ? '' : Math.round(r[5] * 10) / 10]);
  });
  return add;
}
function gxTrlSheet_(day, make) {
  const ss = gxHistSS_(), name = 'Trail ' + day;
  let sh = ss.getSheetByName(name);
  if (sh || !make) return sh;
  sh = ss.insertSheet(name); sh.appendRow(GX_TRL_HEAD); sh.setFrozenRows(1); sh.getRange('A:B').setNumberFormat('@');
  const old = Utilities.formatDate(new Date(Date.now() - GX_TRL_KEEP * 864e5), 'Asia/Makassar', 'yyyy-MM-dd');
  ss.getSheets().forEach(function (x) { const m = /^Trail (\d{4}-\d{2}-\d{2})$/.exec(x.getName()); if (m && m[1] < old) ss.deleteSheet(x); });
  return sh;
}
function gxTrlRecord_(rows) {
  if (typeof gxHistSS_ !== 'function') return;
  const c = CacheService.getScriptCache();
  let last = {}; try { last = JSON.parse(c.get('gxtrl_last') || '{}') || {}; } catch (e) {}
  const add = gxTrlPick_(rows, last);
  c.put('gxtrl_last', JSON.stringify(last), 21600);
  Object.keys(add).forEach(function (day) { const sh = gxTrlSheet_(day, true); sh.getRange(sh.getLastRow() + 1, 1, add[day].length, GX_TRL_HEAD.length).setValues(add[day]); });
}
// GET ?action=gxtrack&trail=yyyy-MM-dd[&emp=id]: { gxtrack: { trail: { day, techs: [{ emp, name, pts: [[time, lat, lng, speed]] }] } } }
function gxTrlGet_(p) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.trail)) ? String(p.trail) : '', emp = String(p.emp || '').trim().toLowerCase();
  if (!day) return gxJson_({ gxtrack: { trail: null, problem: 'Bad date' } });
  if (typeof gxHistSS_ !== 'function') return gxJson_({ gxtrack: { trail: null, problem: 'history.gs is not in the proxy project yet: movement history needs it.' } });
  let sh = null; try { sh = gxTrlSheet_(day, false); } catch (e) { return gxJson_({ gxtrack: { trail: null, problem: String(e.message || e).slice(0, 200) } }); }
  const by = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, GX_TRL_HEAD.length).getValues().forEach(function (r) {
    const id = String(r[0]); if (emp && id.toLowerCase() !== emp) return;
    const t = by[id] || (by[id] = { emp: id, name: String(r[1] || id), pts: [] });
    t.pts.push([+r[4], +r[2], +r[3], r[5] === '' ? null : +r[5]]);
  });
  const techs = Object.keys(by).map(function (k) { by[k].pts.sort(function (a, b) { return a[0] - b[0]; }); return by[k]; });
  return gxJson_({ gxtrack: { trail: { day: day, techs: techs } } });
}

/* ---------- run by hand in the editor ----------
 * gxTrackTest asks the four tracker endpoints once and logs their shape and what the IDS understands. No name, employee id
 * or coordinate is logged.
 */
function gxTrkShape_(o, L, pre, d) {
  Object.keys(o).forEach(function (k) {
    const v = o[k], p = pre + k;
    if (v && typeof v === 'object' && !Array.isArray(v) && d < 4) return gxTrkShape_(v, L, p + '.', d + 1);
    if (Array.isArray(v)) { L.push('  ' + p + ': list(' + v.length + ')'); if (v[0] && typeof v[0] === 'object' && d < 4) gxTrkShape_(v[0], L, p + '[].', d + 1); return; }
    L.push('  ' + p + ': ' + (v === null ? 'null' : typeof v === 'string' && /\d{1,4}[-\/]\d{1,2}[-\/]\d{1,4}|^\d{1,2}:\d{2}/.test(v) ? 'date text like ' + v.replace(/\d/g, '9').slice(0, 30) : typeof v));
  });
}
function gxTrackTest() {
  const L = [], map = gxTrkMap_(), now = Date.now();
  const ask = function (title, path, query) {
    L.push('', '== ' + title + (query ? '  (' + query + ')' : ''));
    try {
      const t = Date.now(), b = gxWoCall_(path, query, true);
      if (b === null) { L.push('Not found (404 answer of the API).'); return null; }
      const rows = gxWoRows_(b), one = !rows && (b.result || b.data);
      L.push('Top level: ' + Object.keys(b).join(', ') + ' · ' + (Date.now() - t) + ' ms · paging ' + JSON.stringify(gxWoPaging_(b)) + ' · ' + (rows ? rows.length + ' rows' : one ? 'one object' : 'empty'));
      const first = rows ? rows[0] : one;
      if (first && typeof first === 'object') { L.push('Fields:'); gxTrkShape_(first, L, '', 0); }
      return { rows: rows || (one ? [one] : []), body: b };
    } catch (e) { L.push('ERROR: ' + (e.message || e)); return null; }
  };
  const counts = function (rows, re) {
    const t = {};
    rows.forEach(function (o) { const w = function (x, pre, d) { Object.keys(x).forEach(function (k) { const v = x[k]; if (v && typeof v === 'object' && !Array.isArray(v) && d < 3) return w(v, pre + k + '.', d + 1); const p = pre + k; if (re.test(p) && (typeof v === 'boolean' || (typeof v === 'string' && v.length < 40))) { t[p] = t[p] || {}; t[p][v] = (t[p][v] || 0) + 1; } }); }; w(o, '', 0); });
    Object.keys(t).forEach(function (p) { if (Object.keys(t[p]).length <= 25) L.push('Values of ' + p + ': ' + JSON.stringify(t[p])); });
  };
  const list = ask('technician-trackings', GX_TRK, 'limit=200');
  let emp = '';
  if (list) {
    const rows = list.rows, nz = gxTrkNormalize_(rows, map, now);
    L.push('Understood: ' + nz.rows.length + ' technicians of ' + rows.length + ' rows; left out ' + JSON.stringify(nz.bad));
    const b = { 'under 2 min': 0, '2-5 min': 0, '5-10 min': 0, '10-60 min': 0, '1-12 h': 0, 'older': 0 };
    nz.rows.forEach(function (r) { const m = (now - r[4]) / 60000; b[m < 2 ? 'under 2 min' : m < 5 ? '2-5 min' : m < 10 ? '5-10 min' : m < 60 ? '10-60 min' : m < 720 ? '1-12 h' : 'older']++; });
    L.push('Age of the last position: ' + JSON.stringify(b));
    L.push('With open work (position sent to the IDS): ' + nz.rows.filter(function (r) { return r[8]; }).length + ' of ' + nz.rows.length);
    counts(rows, /^(department|division)\.name$/);
    L.push('With speed: ' + nz.rows.filter(function (r) { return r[5] != null; }).length + ', with battery: ' + nz.rows.filter(function (r) { return r[6] != null; }).length + ', with phone model: ' + nz.rows.filter(function (r) { return r[10]; }).length + ', charging: ' + nz.rows.filter(function (r) { return r[11] === true; }).length + ', name differs from employee id: ' + nz.rows.filter(function (r) { return r[1] !== r[0]; }).length);
    const off = {}; nz.rows.forEach(function (r) { const k = r[7] || '(empty)'; off[k] = (off[k] || 0) + 1; }); L.push('Office: ' + JSON.stringify(off));
    counts(rows, /status|state|enabled|type\.code|type\.name$/i);
    L.push(nz.issues.length ? 'PROBLEMS: ' + nz.issues.join(' ') : 'OK: positions can be used.');
    emp = nz.rows.length ? nz.rows[0][0] : rows.length ? gxTrkPick_(rows[0], 'emp', map) : '';
  }
  if (emp) {
    const busy = list.rows.filter(function (o) { return +gxWoAt_(o, 'arrivedCount') > 0; })[0], who = busy ? gxTrkPick_(busy, 'emp', map) : emp;
    const one = ask('technician-trackings/:employeeId', GX_TRK + '/' + encodeURIComponent(who), '');
    if (one) { L.push('With an arrival: ' + one.rows.filter(function (o) { return gxWoAt_(o, 'arrival.arrivedAt'); }).length + ' of ' + one.rows.length); counts(one.rows, /status\.name|isActive|hasDestination|type\.code|priority/); }
  }
  const day = Utilities.formatDate(new Date(now), 'Asia/Makassar', 'dd/MM/yyyy'), was = Utilities.formatDate(new Date(now - 86400000), 'Asia/Makassar', 'dd/MM/yyyy');
  let arr = null;
  ['fromDate=' + was + '&toDate=' + day + '&typeCodes=WWR', 'fromDate=' + was + '&toDate=' + day + '&search=&typeCodes=', 'fromDate=' + was + '&toDate=' + day, ''].some(function (q) { arr = ask('arrivals', GX_TRK + '/arrivals', q); return !!arr; });
  if (arr) counts(arr.rows, /status|state|arriv.*type|type\.code/i);
  const set = ask('settings', GX_TRK + '/settings', 'trackingEnabled=true&page=1&companyOfficeIds=1');
  if (set) counts(set.rows, /enabled|status|interval|radius|unit/i);
  // Do the names of the tracker equal the technician names of the work orders?
  try {
    const wo = gxWoReadOpen_(gxWoFetch_, gxWoMap_(), GX_WO_BUDGET, gxWoSince_()), norm = function (s) { return String(s).replace(/\s+/g, ' ').trim().toLowerCase(); };
    const names = {}; wo.raw.forEach(function (o) { const t = gxWoTech_(o, gxWoMap_()); if (t) names[norm(t)] = true; });
    const ids = {}; wo.raw.forEach(function (o) { const e = gxWoText_(gxWoAt_(o, 'technician.employeeId')); if (e) ids[e] = true; });
    const tr = list ? gxTrkNormalize_(list.rows, map, now).rows : [];
    L.push('', '== match with work orders', 'Technicians with open work: ' + Object.keys(names).length + '; found in the tracker by name ' + tr.filter(function (r) { return names[norm(r[1])]; }).length + ', by employee id ' + tr.filter(function (r) { return ids[r[0]]; }).length);
  } catch (e) { L.push('Match with work orders not tested: ' + (e.message || e)); }
  L.push('', 'Source now: ' + (gxTrkOn_() ? 'GX One tracker' : 'Traccar'));
  Logger.log(L.join('\n'));
}

/* ---------- switches, run by hand in the editor ----------
 * The Script properties page of Google shows at most 50 rows and is full of IDS plan parts, so the switches are set here:
 * pick a function → Run → read the log. No deploy is needed afterwards; reload the IDS screens.
 */
function gxSwitch_(key, value) {
  const P = PropertiesService.getScriptProperties();
  if (value) P.setProperty(key, value); else P.deleteProperty(key);
  ['gxtrk', 'gxtrk_err', 'gxtrk_busy', 'gxwo_err'].forEach(function (k) { CacheService.getScriptCache().remove(k); });
  gxStatus();
}
// How many teams of each IDS are linked to a GX One technician.
function gxLinkedTeams_(type) {
  const st = gxIdsLoad_(type, true), n = function (l) { return (l || []).filter(function (x) { return x && String(x.gx || '').trim(); }).length; };
  const plans = Object.keys(st.plans || {}).map(function (k) { return st.plans[k]; }).filter(function (P) { return P && P.tx; });
  return plans.length ? Math.max.apply(null, plans.map(function (P) { return n(P.tx); })) : n((st.cfg || {}).crew);
}
function gxTeams_(type) { return Math.round(+((gxIdsLoad_(type, true).cfg || {}).teams) || 0); }
// IDS uses the GX One tracker. Teams get their tracker when the dispatcher names them in the morning.
function gxTrackerOn() {
  gxSwitch_('GX_TRACK_SOURCE', 'gxone');
  if (!gxLinkedTeams_('WWR') && !gxLinkedTeams_('WCM')) Logger.log('Catatan: belum ada team yang berisi teknisi. Tracker team muncul setelah dispatcher mengisi nama atau teknisi di board.');
}
// Back to Traccar.
function gxTrackerOff() { gxSwitch_('GX_TRACK_SOURCE', ''); }
// Work orders from GX One (live), or back to the CSV files. Upload the newest CSV files before gxWoLiveOff.
function gxWoLiveOn() { gxSwitch_('GX_WO_MODE', 'live'); }
function gxWoLiveOff() { gxSwitch_('GX_WO_MODE', 'off'); }
// What is on now. Shows no token.
function gxStatus() {
  const P = PropertiesService.getScriptProperties();
  const plan = function (t) {
    const st = gxIdsLoad_(t, true);
    return t + ': ' + Math.round(JSON.stringify(st).length / 1000) + ' ribu karakter, disimpan terakhir ' + (st.at ? Utilities.formatDate(new Date(st.at), 'Asia/Makassar', 'dd/MM HH:mm:ss') : 'belum pernah') + (st.by ? ' oleh ' + st.by : '');
  };
  Logger.log(['Tracker IDS   : ' + (gxTrkOn_() ? 'GX One' : 'Traccar'),
    'Work order IDS: ' + { live: 'LIVE dari GX One', compare: 'file CSV (mode uji)', off: 'file CSV' }[gxWoMode_()],
    'Token GX One  : ' + (P.getProperty('GX_WO_TOKEN') ? 'terisi' : 'KOSONG'),
    'Team terhubung ke teknisi: WWR ' + gxLinkedTeams_('WWR') + ' dari ' + gxTeams_('WWR') + ', WCM ' + gxLinkedTeams_('WCM') + ' dari ' + gxTeams_('WCM'),
    'Plan bersama ' + plan('WWR'), 'Plan bersama ' + plan('WCM'),
    'Jumlah Script properties: ' + P.getKeys().length].join('\n'));
}
