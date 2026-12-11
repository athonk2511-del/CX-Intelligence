/* VERSI: LIVE32 (2026-12-11) */
/* CX Intelligence — live work orders from GX One for the IDS.
 *
 * Add this file to the proxy project (Apps Script editor → + → Script, name it "wo"). See WO_LIVE_SETUP.md.
 * Reads three GX One endpoints: /work-orders (the list the plan is made from), /work-orders/cid/<CID> and
 * /work-orders/<WO number> (a dispatcher's search).
 * The GX One token stays in Script properties: it is never in the browser, in this repository or in a URL.
 *
 * Script properties used:
 *   GX_WO_TOKEN   GX One internal token, sent as the Authorization header. Set it by hand.
 *   GX_WO_MODE    off | compare | live. Empty = off until GX_WO_TOKEN is set, then live.
 *                 compare: the IDS keeps planning from the CSV files and shows how the live data differs.
 *                 live:    the IDS plans from GX One.
 *   GX_WO_QUERY   Optional query string added to the list calls, for example "companyOfficeIds=1".
 *   GX_WO_DAYS    Optional: open work orders created in the last so many days are read. Default 60 (more than the IDS max age).
 *   GX_WO_MAP     Optional JSON that overrides the field mapping, for example
 *                 {"wo":"number","cid":"customer.cid","status":"status.name","statusValues":{"3":"In Progress"}}
 *   GX_WO_PARALLEL  Optional "off": read GX One one page at a time again (as before LIVE32).
 *
 * LIVE32 (speed): the pages of the six lists are asked in parallel (page 1 of every list at once, then up to
 * GX_WO_BATCH pages of a list at once), and the work orders that left the list are confirmed in parallel too. A screen that
 * opens or presses Re-sync asks with fast=1: it gets the snapshot that is there at once and never waits for a read of
 * GX One; its next poll, a moment later and in the background, brings the newer one.
 */
const GX_WO_URL = 'https://api.globalxtreme-gateway.net/api/partner/v3/work-orders';
const GX_WO_TTL = 55;              // seconds one snapshot is shared by every screen
const GX_WO_LIMIT = 200;           // rows per page
const GX_WO_TYPES = ['WWR', 'WCM'];
// GX One status ids (checked 2026-11-30). The list holds every work order since the start, so only these are asked for.
const GX_WO_OPEN = { 1: 'Open', 2: 'In Progress', 3: 'Pending' };
const GX_WO_DETAIL = 15;           // work orders whose detail (team members, real check-in and check-out time) is asked per read
const GX_WO_CONFIRM = 25;          // work orders that left the list, confirmed one by one per read
const GX_WO_MAX_PAGES = 40;
const GX_WO_BUDGET = 150000;       // ms for one full read
const GX_WO_MENUS = ['map', 'dispatch', 'dispatchWcm'];
const GX_WO_BATCH = 3;             // pages of one list asked at once
const GX_WO_FAST_MAX = 30 * 60000; // fast=1 answers a snapshot up to this old without reading GX One

// Where each value may be found. The first path that holds a value wins; GX_WO_MAP puts its own path in front.
// Paths without a dot also match the snake_case / camelCase spelling of the same name.
const GX_WO_PATHS = {
  wo: ['wo_number', 'workOrderNumber', 'number', 'workOrder.number'],
  id: ['id', 'workOrderId', 'workOrder.id'],
  cid: ['cid', 'customer.cid', 'serviceLocation.cid', 'serviceLocation.circuitId', 'customerCid'],
  status: ['wo_status', 'workOrderStatus', 'status', 'statusName'],
  created: ['wo_created_at', 'createdAt', 'woCreated'],
  prio: ['priority', 'priorityName', 'customer.priority', 'serviceLocation.priority'],
  cat: ['analysis_category', 'analysis', 'analysisCategoryName', 'category'],
  sol: ['solution_category', 'solution', 'solutionCategoryName'],
  dow: ['date_of_work', 'workDate', 'date'],
  report: ['report.status', 'latest_report_status'],
  updated: ['updatedAt', 'updated_at'],
  tech: ['technician.fullName', 'technician_captain', 'technician.name'],
  techId: ['technician.employeeId'],
  lat: ['latitude', 'lat'],
  lng: ['longitude', 'lng'],
  uid: ['service_location_id', 'serviceLocation.locationId'],
  name: ['holder_name', 'serviceLocation.holderName'],
  area: ['area'],
  product: ['serviceLocation.productVariant.product', 'product'],
  variant: ['serviceLocation.productVariant.alias', 'serviceLocation.packageName', 'product_variant'],
  acct: ['service_location_status', 'serviceLocation.status'],
  branch: ['branch', 'branchOffice', 'branchName', 'companyOffice'],
};

function gxWoProp_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function gxWoMode_() {
  if (!gxWoProp_('GX_WO_TOKEN')) return 'off';
  const m = gxWoProp_('GX_WO_MODE').trim().toLowerCase();
  return m === 'compare' || m === 'off' ? m : 'live';
}
function gxWoMap_() {
  const s = gxWoProp_('GX_WO_MAP');
  if (!s) return {};
  try { return JSON.parse(s) || {}; } catch (e) { throw new Error('GX_WO_MAP is not valid JSON'); }
}

/* ---------- mapping (plain functions, no Apps Script services) ---------- */
function gxWoSnake_(s) { return s.replace(/([A-Z])/g, '_$1').toLowerCase(); }
function gxWoCamel_(s) { return s.replace(/_([a-z])/g, function (x, c) { return c.toUpperCase(); }); }
function gxWoAt_(o, path) {
  const ks = String(path).split('.');
  for (let i = 0; i < ks.length; i++) {
    if (o == null || typeof o !== 'object') return undefined;
    const k = ks[i];
    o = k in o ? o[k] : gxWoCamel_(k) in o ? o[gxWoCamel_(k)] : o[gxWoSnake_(k)];
  }
  return o;
}
// A value as text. Objects such as { id: 1, name: "Open" } give their name.
function gxWoText_(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(gxWoText_).filter(String).join(', ');
  if (typeof v === 'object') {
    const c = [v.name, v.label, v.title, v.value, v.code];
    for (let i = 0; i < c.length; i++) if (c[i] != null && typeof c[i] !== 'object' && String(c[i]).trim() !== '') return String(c[i]).trim();
    return '';
  }
  const s = String(v).trim();
  return s === '-' ? '' : s;
}
function gxWoPick_(o, key, map) {
  const paths = (map[key] ? [map[key]] : []).concat(GX_WO_PATHS[key]);
  for (let i = 0; i < paths.length; i++) { const s = gxWoText_(gxWoAt_(o, paths[i])); if (s) return s; }
  return '';
}
// One of the five GX One statuses, or '' when the text is not one this dashboard knows.
function gxWoStatus_(raw, map) {
  const vals = map.statusValues || {}, s = String(vals[raw] != null ? vals[raw] : raw).toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (/^cancel/.test(s)) return 'Cancelled';
  if (/^closed?$/.test(s)) return 'Closed';
  if (/^pending$/.test(s)) return 'Pending';
  if (/^(in progress|inprogress|on progress|started|checked in|checked out)$/.test(s)) return 'In Progress';
  if (/^open$/.test(s)) return 'Open';
  return '';
}
// Milliseconds timestamps, seconds timestamps and text dates, as text the dashboard can read.
function gxWoTime_(s) {
  if (/^\d{10}$/.test(s)) return new Date(+s * 1000).toISOString();
  if (/^\d{13}$/.test(s)) return new Date(+s).toISOString();
  // GX One writes every branch's clock times in WITA (checked 2026-11-30: a new Malang work order would lie in the future
  // if it were WIB), so the zone is added here and screens in WIB read the right moment.
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}:\d{2})$/);
  if (m) return m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + '+08:00';
  return s;
}
// A GX One time as milliseconds (clock times are WITA), NaN when it is not a date.
function gxWoMs_(s) {
  const t = gxWoTime_(s), m = t.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/);
  return Date.parse(m ? m[1] + 'T' + m[2] + '+08:00' : t);
}
// Coordinates inside Indonesia as [lat, lng], swapped ones put right; null when not usable (same rule as the customer map).
function gxWoXY_(a, o) {
  a = parseFloat(a); o = parseFloat(o);
  if (Math.abs(a) > 20 && Math.abs(o) <= 20) { const t = a; a = o; o = t; }
  return a > -12 && a < 7 && o > 94 && o < 142 ? [a, o] : null;
}
// The rows of one response body, wherever the API puts them.
function gxWoRows_(b) {
  const isRows = function (x) { return Array.isArray(x); };
  if (isRows(b)) return b;
  const c = [b && b.result, b && b.data];
  for (let i = 0; i < c.length; i++) {
    const x = c[i];
    if (isRows(x)) return x;
    if (x && typeof x === 'object') {
      const ks = ['data', 'items', 'rows', 'list', 'results', 'workOrders', 'work_orders', 'records'];
      for (let k = 0; k < ks.length; k++) if (isRows(x[ks[k]])) return x[ks[k]];
    }
  }
  return null;
}
// { pages, total, next } as far as the response tells.
function gxWoPaging_(b) {
  const spots = [];
  [b, b && b.result, b && b.data].forEach(function (x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    [x.pagination, x.meta, x.paging, x.page_info, x.pageInfo, x.meta && x.meta.pagination, x].forEach(function (y) { if (y && typeof y === 'object' && !Array.isArray(y)) spots.push(y); });
  });
  const num = function (names) {
    for (let i = 0; i < spots.length; i++) for (let k = 0; k < names.length; k++) { const v = spots[i][names[k]]; if (v !== null && v !== '' && typeof v !== 'object' && v !== undefined && isFinite(+v)) return +v; }
    return null;
  };
  let next;
  for (let i = 0; i < spots.length && next === undefined; i++) ['next_page', 'nextPage'].forEach(function (k) { if (next === undefined && k in spots[i]) next = spots[i][k]; });
  const out = { pages: num(['totalPage', 'totalPages', 'total_page', 'total_pages', 'lastPage', 'last_page', 'pageCount']), total: num(['total', 'totalData', 'total_data', 'totalRows', 'total_rows', 'totalCount', 'total_count', 'totalItems']), next: next };
  return out;
}
// Reads every page. get(page) answers the parsed body of one page. The result says whether it is the whole list.
function gxWoEnough_(n, total) { return total == null || n >= total - Math.max(2, Math.floor(total * 0.002)); }
// since: GX One lists newest first, so reading may stop at the first page that ends before since. Only while the rows
// really come in that order; otherwise every page is read.
function gxWoReadAll_(get, map, budget, since) {
  const t0 = Date.now(), seen = {}, raw = [], issues = [];
  let prev = Infinity, ordered = true;
  let page = 1, pages = null, total = null, complete = false, read = 0;
  const numOf = function (o, i) { return gxWoPick_(o, 'wo', map) || '#' + page + '.' + i; };
  for (;;) {
    const body = get(page), rows = gxWoRows_(body) || (gxWoPaging_(body).total === 0 ? [] : null);
    if (!rows) { issues.push('The answer has no list of work orders.'); break; }
    read++;
    const pg = gxWoPaging_(body);
    if (pg.pages != null) pages = pg.pages;
    if (pg.total != null) total = pg.total;
    let added = 0;
    rows.forEach(function (o, i) { const k = numOf(o, i); if (seen[k]) return; seen[k] = true; raw.push(o); added++; });
    if (!rows.length) { complete = total == null || raw.length >= total; break; }
    if (since) {
      rows.forEach(function (o) { const t = gxWoMs_(gxWoPick_(o, 'created', map)); if (!(t <= prev + 60000)) ordered = false; if (t < prev) prev = t; });   // a row that moved to the next page during the read may repeat
      if (ordered && prev < since) { complete = true; break; }
    }
    if (pages != null ? page >= pages : total != null ? raw.length >= total : pg.next !== undefined ? pg.next === null || pg.next === false || pg.next === '' : false) { complete = gxWoEnough_(raw.length, total); break; }   // work orders created during the read raise the total a little
    // No new row: the API ignores the page parameter. Without a total nobody can tell whether this is everything.
    if (!added) { if (total != null) complete = raw.length >= total; if (!complete) issues.push('Page ' + page + ' repeats page 1, so the list may be cut off.'); break; }
    if (read >= GX_WO_MAX_PAGES || Date.now() - t0 > budget) { issues.push('Stopped after ' + read + ' pages' + (pages ? ' of ' + pages : '') + '.'); break; }
    page++;
  }
  if (!complete && !issues.length) issues.push('Only ' + raw.length + ' of ' + total + ' work orders were received.');
  return { raw: raw, complete: complete, pages: read, total: total, issues: issues };
}
// The open work orders: one list per type and status, so a filter GX One would ignore is seen at once. get(type, status
// id, page) answers a parsed body. Every list is complete, or the whole read is refused.
// many (optional): many([[type, status id, page], ...]) answers [{ b: body } or { e: error }, ...] in the same order, read in
// parallel. Page 1 of every list is asked at once; a page that is not there yet is asked with the next GX_WO_BATCH - 1 pages
// of its list (never past the last page GX One gave). gxWoReadAll_ itself still reads the pages in order, so where it stops
// and what it checks are the same as with get.
function gxWoReadOpen_(get, map, budget, since, many) {
  const t0 = Date.now(), by = {}, out = { raw: [], complete: true, pages: 0, total: 0, issues: [], lists: [] };
  const pre = {}, last = {}, K = (ty, sid, p) => ty + '|' + sid + '|' + p;
  const keep = function (asks) {
    const got = many(asks);
    asks.forEach(function (a, i) {
      const g = got[i] || { e: new Error('GX One gave no answer.') };
      pre[K(a[0], a[1], a[2])] = g;
      if (g.b && a[2] === 1) { const pg = gxWoPaging_(g.b), n = pg.pages != null ? pg.pages : pg.total != null && pg.total >= 0 ? Math.max(1, Math.ceil(pg.total / GX_WO_LIMIT)) : null; if (n != null) last[a[0] + '|' + a[1]] = n; }
    });
  };
  if (many) {
    const first = []; GX_WO_TYPES.forEach(function (ty) { Object.keys(GX_WO_OPEN).forEach(function (sid) { first.push([ty, sid, 1]); }); });
    keep(first);
  }
  const from = function (ty, sid) {
    if (!many) return function (p) { return get(ty, sid, p); };
    return function (p) {
      if (!pre[K(ty, sid, p)]) {
        const n = last[ty + '|' + sid], asks = [];
        for (let q = p; q < p + GX_WO_BATCH && (n == null || q <= n || q === p); q++) asks.push([ty, sid, q]);
        keep(asks);
      }
      const g = pre[K(ty, sid, p)]; delete pre[K(ty, sid, p)];
      if (g.e) throw g.e;
      return g.b;
    };
  };
  GX_WO_TYPES.forEach(function (ty) { Object.keys(GX_WO_OPEN).forEach(function (sid) {
    const r = gxWoReadAll_(from(ty, sid), map, Math.max(1, budget - (Date.now() - t0)), since);
    // Older rows (some with numbers of an older system) are not for the IDS.
    if (since) r.raw = r.raw.filter(function (o) { return !(gxWoMs_(gxWoPick_(o, 'created', map)) < since); });
    const st = GX_WO_OPEN[sid], wrong = r.raw.filter(function (o) { return (gxWoText_(gxWoAt_(o, 'type.code')) || gxWoPick_(o, 'wo', map).slice(0, 3)).toUpperCase() !== ty || gxWoStatus_(gxWoPick_(o, 'status', map), map) !== st; }).length;
    out.pages += r.pages; out.total += r.total || 0; out.lists.push(ty + ' ' + st + ' ' + r.raw.length);
    if (wrong) out.issues.push('GX One answered ' + wrong + ' other work orders when asked for ' + ty + ' ' + st + '.');
    if (!r.complete) { out.complete = false; out.issues = out.issues.concat(r.issues.map(function (x) { return ty + ' ' + st + ': ' + x; })); }
    // Read twice when its status changed during the read: the later list wins.
    r.raw.forEach(function (o, i) { by[gxWoPick_(o, 'wo', map) || '#' + ty + sid + i] = o; });
  }); });
  out.raw = Object.keys(by).map(function (k) { return by[k]; });
  return out;
}
// Work orders that were open in the last snapshot and are not in this one leave the plan only when GX One itself says
// so. one(number) answers the row now, null when GX One does not know the number; an error keeps the last known row.
// Finished ones stay in the snapshot until the end of the day (WITA), with the time they finished, so the IDS can keep
// them in their team's route as checked out.
// GX One has no check-in or check-out time, only the time of the last change. For a change seen between two reads that time is
// used when it lies in between; otherwise the moment it was seen. Without an earlier read: the time of the last change.
function gxWoWhen_(upd, now, oldAt) { return !upd || (oldAt && upd < oldAt - 120000) ? now : Math.min(now, upd); }
/* Detail of one work order (seen 2026-12-01): technicians[] { employeeId, fullName, active, primary } and
 * reports[].properties.checkIn / checkOut { date, time }. { ci, co: ms or 0, mates: "Name|employee id, ...", tech, techId }. */
function gxWoClock_(p) {
  if (!p || typeof p !== 'object') return 0;
  const d = String(p.date || '').trim(), t = String(p.time || '').trim();
  const day = function (x) { const a = x.match(/^(\d{4})-(\d{2})-(\d{2})/), b = x.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})/); return a ? a[0] : b ? b[3] + '-' + b[2] + '-' + b[1] : ''; };
  if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(t)) return Date.parse(t) || 0;       // a full moment with its zone
  const c = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/), dd = day(t) || day(d);
  if (!c || !dd) return 0;
  return Date.parse(dd + 'T' + ('0' + c[1]).slice(-2) + ':' + c[2] + ':' + (c[3] || '00') + '+08:00') || 0;   // clock times are WITA
}
function gxWoLast_(o) {
  const l = Array.isArray(o.reports) ? o.reports.filter(function (x) { return x && typeof x === 'object'; }) : [];
  let best = null, bt = -Infinity;
  l.forEach(function (x) { const t = gxWoMs_(String(x.createdAt || '')); const v = isFinite(t) ? t : -1; if (!best || v > bt) { best = x; bt = v; } });
  return best;
}
function gxWoDetail_(o) {
  const r = gxWoLast_(o), pr = (r && r.properties) || {}, key = function (re) { const k = Object.keys(pr).filter(function (x) { return re.test(x); })[0]; return k ? gxWoClock_(pr[k]) : 0; };
  const list = (Array.isArray(o.technicians) ? o.technicians : []).filter(function (t) { return t && t.active !== false && String(t.fullName || '').trim(); });
  const cap = list.filter(function (t) { return t.primary === true; })[0] || list[0] || null, clean = function (x) { return String(x || '').replace(/[,|]/g, ' ').replace(/\s+/g, ' ').trim(); };
  return { ci: key(/^check[ _-]?(ed)?[ _-]?in$/i), co: key(/^check[ _-]?(ed)?[ _-]?out$/i), tech: cap ? clean(cap.fullName) : '', techId: cap ? clean(cap.employeeId) : '',
    mates: list.filter(function (t) { return t !== cap; }).map(function (t) { return clean(t.fullName) + (t.employeeId ? '|' + clean(t.employeeId) : ''); }).slice(0, 4).join(', ') };
}
// The detail answer has reports[] and technicians[] where the list has report and technician.
function gxWoFlat_(o) {
  if (!o || typeof o !== 'object' || (!Array.isArray(o.reports) && !Array.isArray(o.technicians))) return o;
  const x = Object.assign({}, o), d = gxWoDetail_(o);
  if (!x.report) x.report = gxWoLast_(o) || undefined;
  if (!x.technician && d.tech) x.technician = { fullName: d.tech, employeeId: d.techId };
  x._d = d;
  return x;
}
function gxWoExact_(r, d, t) {
  if (!d) return;
  if ((gxWoIn_(r) || gxWoDone_(r[2])) && d.ci > 0) r[21] = Math.min(t, d.ci);
  if ((r[2] === 'Checked Out' || r[2] === 'Closed') && d.co > 0) r[9] = Math.min(t, d.co);
  r[22] = d.mates || '-';      // '-': read, nobody else in the team
}
// Details are asked again only when something of the work order changed (r[23]). many(numbers) answers one body per number, null
// when that one could not be read. Those just checked in or out come first, so their first recorded time is the real one.
function gxWoDetails_(old, rows, many, t) {
  const was = {}; (old || []).forEach(function (r) { was[r[0]] = r; });
  const dayOf = function (n) { const d = new Date(t + 28800000 + n * 86400000).toISOString().slice(0, 10).split('-'); return [d.join('-'), d[2] + '/' + d[1] + '/' + d[0]]; }, near = dayOf(0).concat(dayOf(1));
  const todo = [];
  rows.forEach(function (r) {
    const w = was[r[0]], upd = r[24] || 0; r.length = Math.min(r.length, 24);
    while (r.length < 24) r.push('');
    if (r.x) { gxWoExact_(r, r.x, t); }
    else if (w && w !== r) { if (String(w[20] || w[19] || '') === String(r[20] || r[19] || '')) r[22] = w[22] || ''; r[23] = w[23] || ''; }
    const live = gxWoIn_(r) || r[2] === 'Checked Out', sig = [r[2], r[10], r[20] || r[19], upd].join('|');
    if (w === r || r[2] === 'Closed' || r[2] === 'Cancelled' || r[2] === 'Pending' || (!live && !r[19]) || r[23] === sig) return;
    if (r.x) { r[23] = sig; return; }
    todo.push({ r: r, sig: sig, p: (live && (!w || w[10] !== r[10] || w[2] !== r[2]) ? 4 : 0) + (live ? 1 : 0) + (near.indexOf(String(r[7]).slice(0, 10)) >= 0 ? 2 : 0), u: upd });
  });
  todo.sort(function (a, b) { return b.p - a.p || b.u - a.u; });
  const ask = todo.slice(0, GX_WO_DETAIL);
  if (!ask.length) return 0;
  let got; try { got = many(ask.map(function (x) { return x.r[0]; })); } catch (e) { return 0; }      // the list is used without details
  ask.forEach(function (x, i) {
    const b = got[i]; if (!b) return;
    const o = gxWoRaw_(b, x.r[0]); x.r[23] = x.sig;
    if (o && (Array.isArray(o.reports) || Array.isArray(o.technicians))) gxWoExact_(x.r, gxWoDetail_(o), t);
  });
  return ask.length;
}
function gxWoRaw_(b, no) { const l = gxWoOnes_(b, {}); return l.filter(function (o) { return gxWoPick_(o, 'wo', {}).toUpperCase() === no; })[0] || null; }
function gxWoIn_(r) { return r[2] === 'In Progress' && /^checked[ _-]?in$/i.test(r[10] || ''); }
function gxWoConfirm_(old, rows, one, since, at, oldAt) {
  const now = {}, was = {}, out = rows.slice(), n = { kept: 0, left: 0 }, t = at || Date.now(), day = Math.floor((t + 28800000) / 86400000) * 86400000 - 28800000;
  (old || []).forEach(function (r) { was[r[0]] = r; });
  const done = function (r) {
    if (!gxWoDone_(r[2])) return;
    const w = was[r[0]];
    if (w && gxWoDone_(w[2]) && w[9]) r[9] = w[9];        // the time it was first seen finished
    else r[9] = gxWoWhen_(r[9], t, w && oldAt);
  };
  // Check-in time, kept from the moment it was first seen until after the check-out.
  const came = function (r) {
    const w = was[r[0]];
    if (gxWoIn_(r)) r[21] = !w ? 0 : gxWoIn_(w) ? w[21] || 0 : gxWoWhen_(r[21], t, oldAt);      // not seen happening: the detail tells
    else r[21] = gxWoDone_(r[2]) && w && w[21] ? w[21] : 0;
  };
  rows.forEach(function (r) { now[r[0]] = true; done(r); came(r); });
  let asked = 0;
  (old || []).forEach(function (r) {
    if (now[r[0]] || (since && gxWoMs_(r[3]) < since)) return;
    if (r[2] === 'Closed' || r[2] === 'Cancelled') { if (r[9] >= day) out.push(r); return; }
    let x = r;
    if (asked < GX_WO_CONFIRM) { asked++; try { x = one(r[0]); } catch (e) { x = r; } }
    if (x) { done(x); if (x !== r) came(x); if (x[2] !== 'Closed' && x[2] !== 'Cancelled') n.kept++; else n.left++; out.push(x); } else n.left++;
  });
  out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  n.rows = out;
  return n;
}
// The technician a work order is assigned to now. GX One keeps the last name when that visit was cancelled or rescheduled
// (seen 2026-11-30): then nobody is assigned.
function gxWoTech_(o, map) { return /^(cancel|reschedul)/i.test(gxWoPick_(o, 'report', map)) ? '' : gxWoPick_(o, 'tech', map); }
// Finished for the IDS: closed, cancelled, or checked out in the technician app while still In Progress (2026-11-30).
function gxWoDone_(st) { return st === 'Closed' || st === 'Cancelled' || st === 'Checked Out'; }
// Work orders the IDS uses: [wo, cid, status, created, priority, category, solution, date of work, branch, finished at
// (ms, 0 when not finished), latest report status, latitude, longitude,
// user id, customer name, area, product, variant, account status, technician, technician's employee id, checked in at (ms, 0 when not),
// other team members, mark of the detail read, changed at (only until the details are read)]. The customer columns are what the IDS showed
// from the customer file before; the technician is the one assigned in GX One. Phone, address and notes never leave the proxy.
function gxWoNormalize_(raw, map) {
  const rows = [], bad = { status: {}, cid: 0, created: 0, wo: 0, prio: {}, noPrio: 0, noCat: 0, xy: 0, acct: {} }, n = { WWR: 0, WCM: 0 };
  raw.forEach(function (o) {
    o = gxWoFlat_(o);
    const wo = gxWoPick_(o, 'wo', map).toUpperCase(), ty = wo.slice(0, 3);
    if (!/^[A-Z]{3}-/.test(wo)) { bad.wo++; return; }
    if (ty !== 'WWR' && ty !== 'WCM') return;
    const rs = gxWoPick_(o, 'status', map);
    let st = gxWoStatus_(rs, map);
    if (!st) { const k = rs || '(empty)'; bad.status[k] = (bad.status[k] || 0) + 1; return; }
    if (st === 'In Progress' && /^checked[ _-]?out$/i.test(gxWoPick_(o, 'report', map))) st = 'Checked Out';
    const open = !gxWoDone_(st), cid = gxWoPick_(o, 'cid', map).replace(/\D/g, ''), cr = gxWoTime_(gxWoPick_(o, 'created', map));
    if (!cid) { if (open) bad.cid++; return; }
    if (open && !/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/.test(cr)) bad.created++;
    const pr = gxWoPick_(o, 'prio', map), ca = gxWoPick_(o, 'cat', map), so = gxWoPick_(o, 'sol', map);
    const xy = gxWoXY_(gxWoPick_(o, 'lat', map), gxWoPick_(o, 'lng', map)), acct = gxWoPick_(o, 'acct', map);
    if (open) {
      n[ty]++;
      if (!xy) bad.xy++;
      if (!/^active$|^blocked|terminat/i.test(acct)) bad.acct[acct || '(empty)'] = (bad.acct[acct || '(empty)'] || 0) + 1;
      if (!pr) bad.noPrio++; else if (!/vip|high|low|normal|medium|standard/i.test(pr)) bad.prio[pr] = (bad.prio[pr] || 0) + 1;
      if (!ca && !so) bad.noCat++;
    }
    const upd = gxWoMs_(gxWoPick_(o, 'updated', map)) || 0, row = [wo, cid, st, cr, pr, ca, so, gxWoPick_(o, 'dow', map), gxWoPick_(o, 'branch', map), open ? 0 : upd, gxWoPick_(o, 'report', map),
      xy ? xy[0] : null, xy ? xy[1] : null, gxWoPick_(o, 'uid', map), gxWoPick_(o, 'name', map), gxWoPick_(o, 'area', map), gxWoPick_(o, 'product', map), gxWoPick_(o, 'variant', map), acct, gxWoTech_(o, map), gxWoTech_(o, map) ? gxWoPick_(o, 'techId', map) : '', st === 'In Progress' && /^checked[ _-]?in$/i.test(gxWoPick_(o, 'report', map)) ? upd : 0, '', '', upd];
    if (o._d) row.x = o._d;
    rows.push(row);
  });
  rows.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  const issues = [], open = n.WWR + n.WCM;
  const names = Object.keys(bad.status);
  if (names.length) issues.push('Unknown work-order status: ' + names.slice(0, 8).map(function (k) { return '"' + k + '" (' + bad.status[k] + ')'; }).join(', ') + '. Add it to statusValues in GX_WO_MAP.');
  if (bad.wo) issues.push(bad.wo + ' rows have no readable WO number.');
  if (bad.cid > open * 0.02) issues.push(bad.cid + ' open work orders have no CID.');
  if (bad.created > open * 0.02) issues.push(bad.created + ' open work orders have no readable created date.');
  const pn = Object.keys(bad.prio);
  if (pn.length) issues.push('Unknown priority: ' + pn.slice(0, 8).join(', ') + '. The priority must be text (VIP, Highest, High, Normal, Low); set "prio" in GX_WO_MAP.');
  if (open && bad.noPrio === open) issues.push('No work order has a priority. Set "prio" in GX_WO_MAP.');
  if (open >= 20 && bad.xy > open * 0.2) issues.push(bad.xy + ' of ' + open + ' open work orders have no usable coordinates.');
  const an = Object.keys(bad.acct), ac = an.reduce(function (a, k) { return a + bad.acct[k]; }, 0);
  if (open >= 20 && ac > open * 0.2) issues.push(ac + ' of ' + open + ' open work orders have another account status: ' + an.slice(0, 6).map(function (k) { return k + ' (' + bad.acct[k] + ')'; }).join(', ') + '.');
  if (open >= 20 && bad.noCat === open) issues.push('No work order has a category. Set "cat" in GX_WO_MAP.');
  if (!open) issues.push('The API answered no open WWR or WCM work order.');
  return { rows: rows, n: n, issues: issues };
}
// A list that suddenly lost more than half of the open work orders of a type is not trusted until three reads agree.
function gxWoDrop_(old, n) {
  if (!old) return '';
  const t = ['WWR', 'WCM'].filter(function (k) { return (old[k] || 0) >= 20 && (n[k] || 0) < old[k] / 2; });
  return t.map(function (k) { return k + ' fell from ' + old[k] + ' to ' + n[k] + ' open'; }).join(', ');
}

// Run by hand: what the details of a few work orders give. Logs counts and the form of the times only, no names.
function gxWoTeamTest() {
  const L = [], map = gxWoMap_(), list = gxWoRows_(gxWoFetch_('WWR', '2', 1)) || [], rep = function (o) { return gxWoPick_(o, 'report', map); };
  const pick = list.filter(function (o) { return /^checked[ _-]?out$/i.test(rep(o)); }).slice(0, 5).concat(list.filter(function (o) { return /^checked[ _-]?in$/i.test(rep(o)); }).slice(0, 5));
  const got = gxWoMany_(pick.map(function (o) { return gxWoPick_(o, 'wo', map).toUpperCase(); })), mask = function (v) { return String(v == null ? 'null' : v).replace(/[0-9]/g, '9').replace(/[A-Za-z]+/g, 'a').slice(0, 30); };
  let n = 0, ci = 0, co = 0, out = 0, mates = 0; const forms = {}, keys = {};
  got.forEach(function (b, i) {
    const o = b && gxWoRaw_(b, gxWoPick_(pick[i], 'wo', map).toUpperCase()); if (!o) return;
    n++; const d = gxWoDetail_(o), r = gxWoLast_(o), p = (r && r.properties) || {}, isOut = /^checked[ _-]?out$/i.test(rep(pick[i]));
    if (d.ci) ci++; if (isOut) out++; if (d.co) co++; if (d.mates) mates++;
    Object.keys(p).forEach(function (k) { keys[k] = true; if (/^check/i.test(k) && p[k]) forms[k + ': ' + mask(p[k].date) + ' / ' + mask(p[k].time)] = true; });
  });
  L.push('Details read: ' + n + ' of ' + pick.length, 'Check-in time: ' + ci + ' of ' + n, 'Check-out time: ' + co + ' of ' + out + ' checked out', 'With a partner: ' + mates, 'Report parts: ' + Object.keys(keys).join(', '));
  Object.keys(forms).forEach(function (f) { L.push('  ' + f); });
  Logger.log(L.join('\n'));
}

/* ---------- API call, shared snapshot ---------- */
function gxWoSince_() { return Date.now() - Math.max(14, +gxWoProp_('GX_WO_DAYS') || 60) * 86400000; }
function gxWoListQuery_(ty, sid, page) {
  const extra = gxWoProp_('GX_WO_QUERY').replace(/^[?&]+/, '');
  return 'limit=' + GX_WO_LIMIT + '&typeCodes=' + ty + '&statusIds=' + sid + (extra ? '&' + extra : '') + '&page=' + page;
}
function gxWoFetch_(ty, sid, page) { return gxWoCall_('', gxWoListQuery_(ty, sid, page), false); }
function gxWoParallel_() { return gxWoProp_('GX_WO_PARALLEL').trim().toLowerCase() !== 'off'; }
// Several pages of the lists at once: [[type, status id, page], ...] → [{ b } or { e }, ...].
function gxWoFetchMany_(asks) { return gxWoCallMany_(asks.map(function (a) { return { path: '', query: gxWoListQuery_(a[0], a[1], a[2]), none: false }; })); }
function gxWoOneRow_(map) {
  return function (no) { const r = gxWoLookup_({ no: no, path: '/' + no }, map, function (path, query) { return gxWoCall_(path, query, true); }); if (r.unread) throw new Error('unreadable'); return r.rows[0] || null; };
}
// One GET. path is '' (list), '/cid/<cid>' or '/<WO number>'. none = true: HTTP 404 means "nothing found" and answers null.
function gxWoReq_(path, query) {
  return { url: GX_WO_URL + path + (query ? '?' + query : ''), method: 'get', headers: { Authorization: gxWoProp_('GX_WO_TOKEN'), Accept: 'application/json' }, muteHttpExceptions: true, followRedirects: false };
}
function gxWoCall_(path, query, none) { const q = gxWoReq_(path, query); return gxWoParse_(UrlFetchApp.fetch(q.url, q), none); }
// Several GETs at once: [{ path, query, none }] → [{ b: body or null } or { e: error }], same checks as gxWoCall_.
function gxWoCallMany_(reqs) {
  if (!reqs.length) return [];
  const res = UrlFetchApp.fetchAll(reqs.map(function (q) { return gxWoReq_(q.path, q.query); }));
  return res.map(function (r, i) { try { return { b: gxWoParse_(r, reqs[i].none) }; } catch (e) { return { e: e }; } });
}
function gxWoParse_(r, none) {
  const code = r.getResponseCode();
  let b = null;
  try { b = JSON.parse(r.getContentText()); } catch (e) {}
  const st = b && b.status && typeof b.status === 'object' ? +b.status.code : 200;
  if (code === 401 || code === 403 || st === 401 || st === 403) throw new Error('GX One rejected the token (HTTP ' + code + '). Renew GX_WO_TOKEN.');
  // A 404 counts as "nothing found" only as the API's own JSON answer: a wrong path answers plain text.
  if (none && b && (code === 404 || st === 404)) return null;
  if (code !== 200 || !b) throw new Error('GX One answered HTTP ' + code + (b ? '' : ' without JSON') + '.');
  if (st >= 400) throw new Error('GX One answered status ' + st + '.');
  return b;
}

// Several work orders at once; null for one that was not answered.
function gxWoMany_(nos) {
  return UrlFetchApp.fetchAll(nos.map(function (no) { return { url: GX_WO_URL + '/' + encodeURIComponent(no), method: 'get', headers: { Authorization: gxWoProp_('GX_WO_TOKEN'), Accept: 'application/json' }, muteHttpExceptions: true, followRedirects: false }; }))
    .map(function (r) { if (r.getResponseCode() !== 200) return null; try { return JSON.parse(r.getContentText()); } catch (e) { return null; } });
}

/* ---------- one customer or one work order, when a dispatcher searches ----------
 * GET action=wo&cid=<CID> or action=wo&no=<WO number>: { wo: { mode, lookup: { at, rows, more, unread } } }. Rows have the
 * same nine values as the list. Shown in the search only; the plan is always made from the list.
 */
function gxWoQueryOf_(p) {
  const cid = String(p.cid || '').replace(/\s/g, ''), no = String(p.no || '').trim().toUpperCase();
  if (/^\d{4,15}$/.test(cid)) return { cid: cid, path: '/cid/' + cid };
  if (/^(WWR|WCM)-[A-Z0-9][A-Z0-9-]{3,30}$/.test(no)) return { no: no, path: '/' + no };
  return null;
}
// The work orders of a lookup answer: a list, or one object under result / data.
function gxWoOnes_(b, map) {
  const rows = b ? gxWoRows_(b) : null;
  if (rows) return rows;
  const c = b ? [b.result, b.data, b.result && (b.result.workOrder || b.result.work_order), b.data && (b.data.workOrder || b.data.work_order)] : [];
  for (let i = 0; i < c.length; i++) if (c[i] && typeof c[i] === 'object' && !Array.isArray(c[i]) && /^[A-Z]{3}-/i.test(gxWoPick_(c[i], 'wo', map))) return [c[i]];
  return [];
}
// call(path, query) answers a parsed body or null. Only rows that really belong to the question are kept.
function gxWoLookup_(q, map, call) {
  const b = call(q.path, '');
  let raw = gxWoOnes_(b, map), more = false;
  const pg = b ? gxWoPaging_(b) : {};
  if (q.cid && raw.length) {
    const last = pg.pages || (pg.total > raw.length ? Math.ceil(pg.total / raw.length) : 1);
    for (let n = 2; n <= Math.min(last, 5); n++) raw = raw.concat(gxWoOnes_(call(q.path, 'page=' + n), map));
    more = last > 5;
  }
  // The answer for one CID may leave the CID out of each row.
  if (q.cid) raw = raw.map(function (o) { return gxWoPick_(o, 'cid', map) ? o : Object.assign({}, o, { cid: q.cid }); });
  const nz = gxWoNormalize_(raw, map);
  const seen = {}, rows = nz.rows.filter(function (r) { if (seen[r[0]]) return false; seen[r[0]] = true; return q.cid ? r[1] === q.cid : r[0] === q.no; });
  return { rows: rows, more: more, unread: raw.filter(function (o) { const w = gxWoPick_(o, 'wo', map).toUpperCase(); return /^(WWR|WCM)-/.test(w) && !seen[w]; }).length };
}
function gxWoLookupGet_(mode, p) {
  const q = gxWoQueryOf_(p);
  if (!q) return gxJson_({ wo: { mode: mode, lookup: { problem: 'Give a full CID or WO number.' } } });
  const c = CacheService.getScriptCache(), ck = 'gxwo_q_' + q.path;
  const hit = c.get(ck);
  if (hit) return gxJson_({ wo: { mode: mode, lookup: JSON.parse(hit) } });
  let out;
  try { out = gxWoLookup_(q, gxWoMap_(), function (path, query) { return gxWoCall_(path, query, true); }); out.at = Date.now(); }
  catch (e) { out = { problem: String(e.message || e).slice(0, 300) }; }
  try { c.put(ck, JSON.stringify(out), out.problem ? 10 : 30); } catch (e) {}
  return gxJson_({ wo: { mode: mode, lookup: out } });
}
function gxWoHash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)).slice(0, 20); }
const GX_WO_CHUNK = 30000;         // characters per cache entry (an entry holds at most 100 KB)
function gxWoLoad_() {
  const c = CacheService.getScriptCache();
  try {
    const h = JSON.parse(c.get('gxwo_h') || 'null');
    if (!h) return null;
    const ks = []; for (let i = 0; i < h.n; i++) ks.push('gxwo_' + h.id + '_' + i);
    const all = c.getAll(ks);
    let s = ''; for (let i = 0; i < ks.length; i++) { if (all[ks[i]] == null) return null; s += all[ks[i]]; }
    h.rows = JSON.parse(s);
    return h;
  } catch (e) { return null; }
}
function gxWoSave_(h, rows) {
  const c = CacheService.getScriptCache(), s = JSON.stringify(rows), m = {};
  h.n = Math.ceil(s.length / GX_WO_CHUNK); h.id = h.hash;
  for (let i = 0; i < h.n; i++) m['gxwo_' + h.id + '_' + i] = s.slice(i * GX_WO_CHUNK, (i + 1) * GX_WO_CHUNK);
  c.putAll(m, 21600);
  c.put('gxwo_h', JSON.stringify(h), 21600);
}
// GX One's own id of each work order ("127001-91d4…"), by WO number, for the IDS schedule API (schedule.gs). Kept in the script
// cache next to the rows; the rows themselves keep their columns.
// LIVE31: the list only holds open work orders, so a WO that is Closed left it and lost its id (the API answered id: null).
// Ids are now merged, not replaced: an id stays GX_WO_ID_KEEP days after its WO was last seen. Stored as
// { v: 2, m: { "WWR-…": [id, day last seen] } }. The IDS itself does not read these ids.
const GX_WO_ID_KEEP = 7;
function gxWoIdDay_() { return Math.floor(Date.now() / 86400000); }
function gxWoIdStore_() {
  const c = CacheService.getScriptCache(), n = +(c.get('gxwoid_n') || 0);
  if (!n) return {};
  const ks = []; for (let i = 0; i < n; i++) ks.push('gxwoid_' + i);
  const got = c.getAll(ks); let s = '';
  for (let i = 0; i < n; i++) { if (got[ks[i]] == null) return {}; s += got[ks[i]]; }
  let o; try { o = JSON.parse(s) || {}; } catch (e) { return {}; }
  if (o.v === 2 && o.m && typeof o.m === 'object') return o.m;
  // Older form { "WWR-…": id }: counted as seen today.
  const m = {}, d = gxWoIdDay_(); Object.keys(o).forEach(function (k) { if (typeof o[k] === 'string') m[k] = [o[k], d]; });
  return m;
}
function gxWoIdPut_(m) {
  const c = CacheService.getScriptCache(), s = JSON.stringify({ v: 2, m: m }), n = Math.max(1, Math.ceil(s.length / GX_WO_CHUNK)), x = {};
  for (let i = 0; i < n; i++) x['gxwoid_' + i] = s.slice(i * GX_WO_CHUNK, (i + 1) * GX_WO_CHUNK);
  x.gxwoid_n = String(n);
  c.putAll(x, 21600);
}
// found: { "WWR-…": id }. Adds them as seen today and drops ids not seen for GX_WO_ID_KEEP days.
function gxWoIdMerge_(found) {
  const d = gxWoIdDay_(), old = gxWoIdStore_(), m = {};
  Object.keys(old).forEach(function (k) { if (Array.isArray(old[k]) && d - (+old[k][1] || 0) <= GX_WO_ID_KEEP) m[k] = old[k]; });
  Object.keys(found).forEach(function (k) { m[k] = [found[k], d]; });
  gxWoIdPut_(m);
}
function gxWoIdSave_(raw, map) {
  const ids = {};
  raw.forEach(function (o) {
    const wo = gxWoPick_(o, 'wo', map).toUpperCase(), id = gxWoPick_(o, 'id', map);
    if (/^[A-Z]{3}-/.test(wo) && id && id.length <= 80) ids[wo] = id;
  });
  gxWoIdMerge_(ids);
}
function gxWoIds_() {
  const m = gxWoIdStore_(), o = {};
  Object.keys(m).forEach(function (k) { if (Array.isArray(m[k]) && m[k][0]) o[k] = m[k][0]; });
  return o;
}
// Ids of work orders the list no longer holds (Closed, Cancelled): read one by one from GX One's /work-orders/<WO number>.
// Answers { "WWR-…": id } for the ones found and keeps them. Used by the schedule API (schedule.gs) only.
function gxWoIdFetch_(nos) {
  if (!nos || !nos.length || gxWoMode_() === 'off') return {};
  const map = gxWoMap_(), want = nos.map(function (x) { return String(x).toUpperCase(); }), got = gxWoMany_(want), out = {};
  got.forEach(function (b, i) {
    const o = b && gxWoRaw_(b, want[i]), id = o ? gxWoPick_(o, 'id', map) : '';
    if (id && id.length <= 80) out[want[i]] = id;
  });
  if (Object.keys(out).length) gxWoIdMerge_(out);
  return out;
}
// The work orders gxWoConfirm_ will ask one by one, in its order: in the last snapshot, not in the new list, not older than
// since, not already Closed or Cancelled. Read in parallel beforehand (LIVE32).
function gxWoConfirmAsk_(old, rows, since) {
  const now = {}, out = [];
  rows.forEach(function (r) { now[r[0]] = true; });
  (old || []).forEach(function (r) {
    if (out.length >= GX_WO_CONFIRM || now[r[0]] || (since && gxWoMs_(r[3]) < since) || r[2] === 'Closed' || r[2] === 'Cancelled') return;
    out.push(r[0]);
  });
  return out;
}
function gxWoOneFrom_(pre, map) {
  const slow = gxWoOneRow_(map);
  return function (no) {
    const g = pre[no];
    if (!g) return slow(no);
    if (g.e) throw g.e;
    const r = gxWoLookup_({ no: no, path: '/' + no }, map, function () { return g.b; });
    if (r.unread) throw new Error('unreadable');
    return r.rows[0] || null;
  };
}
function gxWoRefresh_(old) {
  const at = Date.now(), since = gxWoSince_(), map = gxWoMap_(), par = gxWoParallel_();
  const all = gxWoReadOpen_(gxWoFetch_, map, GX_WO_BUDGET, since, par ? gxWoFetchMany_ : null), nz = gxWoNormalize_(all.raw, map), tRead = Date.now() - at;
  const issues = all.issues.concat(nz.issues), P = PropertiesService.getScriptProperties();
  let last = null; try { last = JSON.parse(P.getProperty('GX_WO_LAST') || 'null'); } catch (e) {}
  // A bad read never replaces the last good one: the caller keeps it and shows the reason.
  if (!all.complete || issues.length) throw new Error(issues.join(' '));
  const fell = gxWoDrop_(last && last.n, nz.n);
  if (fell && (last.low || 0) < 2) { last.low = (last.low || 0) + 1; P.setProperty('GX_WO_LAST', JSON.stringify(last)); throw new Error('Suspicious list, not used yet: ' + fell + ' (read ' + last.low + ' of 3).'); }
  let one = gxWoOneRow_(map);
  if (par) {
    const ask = gxWoConfirmAsk_(old && old.rows, nz.rows, since), pre = {};
    try { gxWoCallMany_(ask.map(function (no) { return { path: '/' + no, query: '', none: true }; })).forEach(function (g, i) { pre[ask[i]] = g; }); } catch (e) {}
    one = gxWoOneFrom_(pre, map);
  }
  const fix = gxWoConfirm_(old && old.rows, nz.rows, one, since, at, old && old.at);
  gxWoDetails_(old && old.rows, fix.rows, gxWoMany_, at);
  if (!last || last.low || last.n.WWR !== nz.n.WWR || last.n.WCM !== nz.n.WCM) P.setProperty('GX_WO_LAST', JSON.stringify({ n: nz.n }));
  const h = { at: at, since: since, hash: gxWoHash_(JSON.stringify(fix.rows)), counts: nz.n, pages: all.pages, ms: Date.now() - at, msList: tRead };
  gxWoSave_(h, fix.rows);
  try { gxWoIdSave_(all.raw, map); } catch (e) {}
  h.rows = fix.rows;
  return h;
}
// GET action=wo&since=<hash>: { wo: { mode, at, hash, counts, rows | same, problem } }
function gxWoGet_(user, p) {
  const mode = gxWoMode_();
  if (mode === 'off' || (user.role !== 'admin' && !(user.menus || []).some(function (m) { return GX_WO_MENUS.indexOf(m) !== -1; }))) return gxJson_({ wo: { mode: 'off' } });
  if (p.cid || p.no) return gxWoLookupGet_(mode, p);
  const c = CacheService.getScriptCache();
  let s = gxWoLoad_(), problem = c.get('gxwo_err') || '';
  const ttl = GX_WO_TTL * Math.max(1, Math.ceil(((s && s.pages) || 1) / 20));
  // fast=1 (a screen opening, Re-sync): answer what is there; the screen's next poll reads GX One in the background.
  const fast = String(p.fast || '') === '1' && s && Date.now() - s.at <= GX_WO_FAST_MAX;
  if (!fast && !problem && (!s || Date.now() - s.at > ttl * 1000)) {
    // One reader at a time; the others answer the snapshot that is there (or wait for the first one).
    const lock = LockService.getScriptLock();
    if (!c.get('gxwo_busy') && lock.tryLock(s ? 200 : 5000)) {
      let mine = false;
      try { if (!c.get('gxwo_busy')) { c.put('gxwo_busy', '1', 240); mine = true; } } finally { lock.releaseLock(); }   // the plan also uses this lock: never hold it during the read
      if (mine) {
        try { s = gxWoRefresh_(s); }
        catch (e) { problem = String(e.message || e).slice(0, 600); c.put('gxwo_err', problem, 60); }
        finally { c.remove('gxwo_busy'); }
      }
    }
    if (!s && !problem) { for (let i = 0; i < 10 && !s; i++) { Utilities.sleep(2000); s = gxWoLoad_(); problem = c.get('gxwo_err') || ''; if (problem) break; } if (!s && !problem) problem = 'The first read of GX One is still running.'; }
  }
  const out = { mode: mode, problem: problem || null };
  if (s) {
    out.at = s.at; out.since = s.since; out.hash = s.hash; out.counts = s.counts; out.readMs = s.ms != null ? s.ms : null;
    out.stale = Date.now() - s.at > ttl * 1000;
    if (p.since && p.since === s.hash) out.same = true; else out.rows = s.rows;
  }
  return gxJson_({ wo: out });
}

/* ---------- run by hand in the editor ----------
 * gxWoTest: calls the API once and logs the shape of the answer and what the IDS understands from it. Values of customer
 * fields are not logged, only their type, so the log can be shared.
 */
function gxWoTest() {
  const map = gxWoMap_(), b = gxWoFetch_('WWR', 1, 1), rows = gxWoRows_(b), L = [];
  const keys = function (o) { return o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).join(', ') : Array.isArray(o) ? 'list of ' + o.length : typeof o; };
  L.push('Top level: ' + keys(b), 'result: ' + keys(b.result), 'data: ' + keys(b.data), 'Paging: ' + JSON.stringify(gxWoPaging_(b)));
  L.push('Rows on page 1: ' + (rows ? rows.length : 'NOT FOUND'));
  if (rows && rows.length) {
    const walk = function (o, pre, d) {
      Object.keys(o).forEach(function (k) {
        const v = o[k], p = pre + k;
        if (v && typeof v === 'object' && !Array.isArray(v) && d < 3) walk(v, p + '.', d + 1);
        else L.push('  ' + p + ': ' + (v === null ? 'null' : Array.isArray(v) ? 'list(' + v.length + ')' : typeof v === 'string' && /^\d{4}-\d\d-\d\d|^\d\d\/\d\d\/\d{4}/.test(v) ? 'date text like ' + v.replace(/\d/g, '9') : typeof v));
      });
    };
    L.push('Fields of the first row:'); walk(rows[0], '', 0);
    L.push('Fields found (of ' + rows.length + ' rows):');
    Object.keys(GX_WO_PATHS).forEach(function (k) { L.push('  ' + k + ': ' + rows.filter(function (o) { return gxWoPick_(o, k, map); }).length); });
    const form = function (k) { const t = {}; rows.forEach(function (o) { const v = (gxWoPick_(o, k, map).replace(/\d+/g, '9').replace(/[A-Za-z]+/g, 'A') || '(empty)').slice(0, 24); t[v] = (t[v] || 0) + 1; }); return JSON.stringify(t); };
    L.push('Form of user id: ' + form('uid'), 'Form of CID: ' + form('cid'));
    L.push('Usable coordinates: ' + rows.filter(function (o) { return gxWoXY_(gxWoPick_(o, 'lat', map), gxWoPick_(o, 'lng', map)); }).length + ' of ' + rows.length);
    ['status', 'prio', 'cat', 'branch', 'product', 'acct'].forEach(function (k) { const t = {}; rows.forEach(function (o) { const v = gxWoPick_(o, k, map) || '(empty)'; t[v] = (t[v] || 0) + 1; }); L.push('Values of ' + k + ': ' + JSON.stringify(t)); });
  }
  const all = gxWoReadOpen_(gxWoFetch_, map, GX_WO_BUDGET, gxWoSince_()), nz = gxWoNormalize_(all.raw, map);
  L.push('Full read: ' + all.raw.length + ' rows, ' + all.pages + ' pages, complete: ' + all.complete + ' (open, last ' + Math.round((Date.now() - gxWoSince_()) / 86400000) + ' days; GX One holds ' + all.total + ' open in all): ' + all.lists.join(', '));
  // The form of WO numbers that cannot be read (digits as 9, letters as A), never the number itself.
  const forms = {};
  all.raw.forEach(function (o) { const w = gxWoPick_(o, 'wo', map); if (!/^[A-Z]{3}-/i.test(w)) { const k = (w.replace(/\d+/g, '9').replace(/[A-Za-z]+/g, 'A') || '(empty)').slice(0, 30); forms[k] = (forms[k] || 0) + 1; } });
  if (Object.keys(forms).length) L.push('Other WO number forms: ' + JSON.stringify(forms));
  const none = {}; all.raw.forEach(function (o) { if (!gxWoPick_(o, 'cid', map)) { const k = gxWoPick_(o, 'wo', map).slice(0, 3) + ' ' + gxWoPick_(o, 'cat', map); none[k] = (none[k] || 0) + 1; } });
  if (Object.keys(none).length) L.push('Without CID: ' + JSON.stringify(none));
  L.push('Open for IDS: WWR ' + nz.n.WWR + ', WCM ' + nz.n.WCM);
  // The two search endpoints, asked with the first work order of the list. Only found / not found is logged.
  const one = nz.rows[0];
  if (one) [['cid', { cid: one[1] }], ['WO number', { no: one[0] }]].forEach(function (x) {
    const q = gxWoQueryOf_(x[1]);
    if (!q) { L.push('Search by ' + x[0] + ': NOT TESTED, the list gives a value in another form.'); return; }
    try {
      const r = gxWoLookup_(q, map, function (path, query) { return gxWoCall_(path, query, true); });
      L.push('Search by ' + x[0] + ': ' + (r.rows.some(function (y) { return y[0] === one[0]; }) ? 'OK' : 'the work order of the list was NOT FOUND') + ', rows ' + r.rows.length + (r.unread ? ', not readable ' + r.unread : ''));
    } catch (e) { L.push('Search by ' + x[0] + ': ' + (e.message || e)); }
  });
  // Who is assigned: how many work orders have a technician, and how they spread. Names are shown as T1, T2, ...
  const tq = {}, tn = {};
  all.raw.forEach(function (o) {
    const k = gxWoPick_(o, 'wo', map).slice(0, 3) + ' ' + gxWoPick_(o, 'status', map) + ' / ' + gxWoPick_(o, 'report', map), t = gxWoPick_(o, 'tech', map), x = tq[k] || (tq[k] = [0, 0]);
    x[0]++; if (t) { x[1]++; tn[t] = (tn[t] || 0) + 1; }
  });
  L.push('Technician filled (type, status / report): ' + Object.keys(tq).sort().map(function (k) { return k + ': ' + tq[k][1] + ' of ' + tq[k][0]; }).join('; '));
  const tv = Object.keys(tn).map(function (k) { return tn[k]; }).sort(function (a, b) { return b - a; });
  L.push('Different technicians: ' + tv.length + '; work orders each: ' + tv.slice(0, 40).map(function (n, i) { return 'T' + (i + 1) + ' ' + n; }).join(', '));
  const td = {}; all.raw.forEach(function (o) { const v = o.technician, f = v === null || v === undefined ? 'empty' : Array.isArray(v) ? 'list' : typeof v; td[f] = (td[f] || 0) + 1; });
  L.push('Form of technician: ' + JSON.stringify(td));
  const acc = {}; all.raw.forEach(function (o) { const v = gxWoPick_(o, 'acct', map) || '(empty)'; acc[v] = (acc[v] || 0) + 1; });
  L.push('Account status of all open work orders: ' + JSON.stringify(acc));
  L.push('Without usable coordinates: ' + nz.rows.filter(function (r) { return r[11] == null; }).length + ' of ' + nz.rows.length + '; without name: ' + nz.rows.filter(function (r) { return !r[14]; }).length);
  const issues = all.issues.concat(nz.issues);
  L.push(issues.length ? 'PROBLEMS: ' + issues.join(' ') : 'OK: the IDS can use this data. Mode now: ' + gxWoMode_());
  Logger.log(L.join('\n'));
}

// gxWoSpeedTest: reads the open lists twice, one page at a time and in parallel, and logs how long each took and whether
// both gave the same work orders. Nothing is saved. Run it by hand in the editor (LIVE32).
function gxWoSpeedTest() {
  const map = gxWoMap_(), since = gxWoSince_(), L = [];
  const key = r => r.raw.map(function (o) { return gxWoPick_(o, 'wo', map).toUpperCase(); }).sort().join(',');
  let t = Date.now(); const a = gxWoReadOpen_(gxWoFetch_, map, GX_WO_BUDGET, since); const ta = Date.now() - t;
  t = Date.now(); const b = gxWoReadOpen_(gxWoFetch_, map, GX_WO_BUDGET, since, gxWoFetchMany_); const tb = Date.now() - t;
  L.push('One page at a time: ' + Math.round(ta / 100) / 10 + ' s, ' + a.pages + ' pages, ' + a.raw.length + ' WO, complete ' + a.complete);
  L.push('Parallel:           ' + Math.round(tb / 100) / 10 + ' s, ' + b.pages + ' pages, ' + b.raw.length + ' WO, complete ' + b.complete);
  L.push('Same work orders: ' + (key(a) === key(b) ? 'YES' : 'NO (WO may have changed between the two reads; run again)'));
  const s = gxWoLoad_();
  if (s && s.ms) L.push('Last full read of the shared snapshot: ' + Math.round(s.ms / 100) / 10 + ' s (lists ' + Math.round((s.msList || 0) / 100) / 10 + ' s).');
  Logger.log(L.join('\n'));
}
