// VERSI: LIVE32 (2026-12-05)
// GlobalXtreme BI — IDS (Intelligence Dispatch System). One instance per work-order type: WWR and WCM run as separate pages.
// Grid first: open jobs (latest WO per CID, still open) are grouped into fixed grid cells. A busy cell (more than gridMin WO)
// gets its own anchor team, busy cells ranked by their total job score, then as many teams as it needs. A share of the teams
// (floatPct) is held back as floaters for isolated jobs. Teams with hours left take jobs from the 8 neighbouring cells only.
// Job score = priority tier + job type + aging (internal deferrals) + SLA-overdue booster; within a route higher scores go
// first. A planned lunch break is taken out of every team's day. Drive times: OSRM car routes (or a straight-line estimate)
// multiplied by a traffic factor for the zone: tourist centre, dense, medium or open land (from customer density per cell).

const SANS = "500 12px 'Inter',system-ui,sans-serif";
const MONO = "500 11px 'JetBrains Mono',ui-monospace,monospace";
const C = {   // theme tokens (CSS variables, see index.html) so the board follows dark / light mode
  ink: 'var(--gx-ink)', text: 'var(--gx-text)', muted: 'var(--gx-mut)', line: 'var(--gx-ln)', soft: 'var(--gx-sf2)', bg: 'var(--gx-soft)', paper: 'var(--gx-paper)', white: 'var(--gx-sf)',
  acc: '#F9C900', onAcc: '#0B0B0A', accDeep: 'var(--gx-acct)', good: '#22884A', goodBg: 'var(--gx-good-bg)', bad: '#CF3B2E', badBg: 'var(--gx-bad-bg)', badLine: 'var(--gx-bad-ln)',
  warn: 'var(--gx-warn)', warnBg: 'var(--gx-warn-bg)', warnLine: 'var(--gx-warn-ln)', vip: 'var(--gx-vip)', vipBg: 'var(--gx-vip-bg)',
};

export const TIERS = { VIP: { s: 10000, r: 5 }, Highest: { s: 800, r: 4 }, High: { s: 600, r: 3 }, Normal: { s: 400, r: 2 }, Low: { s: 200, r: 1 } };
export const CATS = {
  'Wiredown': { s: 500, lvl: 'Critical', d: 120, src: 'recorded' },
  'Perbaikan Power': { s: 400, lvl: 'High', d: 180, src: 'recorded' },
  'Pindah Jalur Kabel': { s: 300, lvl: 'Medium', d: 120, src: 'assumed' },
  'Perapian Kabel': { s: 100, lvl: 'Low', d: 60, src: 'assumed' },
  'Reposisi ONU': { s: 100, lvl: 'Low', d: 60, src: 'assumed' },
  'FO Project': { s: 50, lvl: 'Low', d: 360, src: 'recorded' },
  'Low/Unknown': { s: 100, lvl: 'Low', d: 60, src: 'assumed' },
};
export const AGING = 200;
// Job types are editable per IDS page (Settings → Job types): name, work time, priority level and the words that
// recognise it in the WO category / problem text (first match from the top wins). These are the defaults.
export const LEVELS = { Critical: 500, High: 400, Medium: 300, Low: 100 };
export const OTHER = 'Low/Unknown';
// Plus Code (Open Location Code, the "digital address" of Google Maps) of a point, 10 digits: about 14 x 14 m.
// Worked out here, no request to Google. short: without the first 4 digits, as Google shows it next to a place name.
const OLC = '23456789CFGHJMPQRVWX';
export function plusCode(lat, lng) {
  if (lat == null || lng == null || lat === '' || lng === '') return null;
  lat = +lat; lng = +lng;
  if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
  lat = Math.min(Math.max(lat, -90), 90); lng = ((lng + 180) % 360 + 360) % 360 - 180;
  let a = Math.floor((lat + 90) * 8000 + 1e-9), b = Math.floor((lng + 180) * 8000 + 1e-9), s = '';
  a = Math.min(a, 180 * 8000 - 1);
  for (let i = 4; i >= 0; i--) { const p = Math.pow(20, i); s += OLC[Math.floor(a / p) % 20] + OLC[Math.floor(b / p) % 20]; }
  const full = s.slice(0, 8) + '+' + s.slice(8);
  return { full, short: full.slice(4) };
}
export const DEF_TYPES = [
  { name: 'Perbaikan Power', min: 180, lvl: 'High', s: 400, words: 'power, listrik, adaptor, adapter, psu' },
  { name: 'Pindah Jalur Kabel', min: 120, lvl: 'Medium', s: 300, words: 'pindah jalur, reroute, re-route, jalur kabel' },
  { name: 'Perapian Kabel', min: 60, lvl: 'Low', s: 100, words: 'perapian, rapikan, rapi kabel' },
  { name: 'Reposisi ONU', min: 60, lvl: 'Low', s: 100, words: 'reposisi, pindah onu, pindah modem, relokasi onu' },
  { name: 'FO Project', min: 360, lvl: 'Low', s: 50, words: 'project' },
  { name: 'Wiredown', min: 120, lvl: 'Critical', s: 500, words: 'wiredown, wire down, wire-down, putus, los, redaman, fiber cut, kabel rusak, kabel jatuh, kabel turun' },
  { name: OTHER, min: 60, lvl: 'Low', s: 100, words: '' },
];
// Cell colour by density: number of open WO in the cell. VIP does not change the colour; VIP only goes first in the work order.
export const BANDS = [
  { min: 0, color: '#2E7D4F', label: '1–2 WO' },
  { min: 3, color: '#8DB33A', label: '3–4 WO' },
  { min: 5, color: '#E0A800', label: '5–7 WO' },
  { min: 8, color: '#D9480F', label: '8–11 WO' },
  { min: 12, color: 'var(--gx-bad)', label: '12+ WO' },
];
export const bandOf = s => { let b = BANDS[0]; BANDS.forEach(x => { if (s >= x.min) b = x; }); return b; };
const TYPES = {
  WWR: { name: 'wiredown', st: 'wd', info: 'wdInfo' },
  WCM: { name: 'maintenance', st: 'cm', info: 'cmInfo' },
};
const CONF = { none: 'Not contacted', ok: 'Confirmed', noresp: 'No answer', resched: 'Asks to reschedule', cancel: 'Cancelled' };
// Card colour by urgency (SLA left and urgent VIP). Red = do now; blue = safe, can be negotiated with the customer.
const URG = {
  red: { c: '#C92A2A', bg: 'var(--gx-bad-bg)', label: 'Act now', tip: 'SLA breached, will miss its SLA on this route, or urgent VIP (Wiredown / Power)' },
  orange: { c: '#E8590C', bg: 'var(--gx-warn-bg)', label: 'Due soon', tip: 'SLA due within the near-breach hours' },
  yellow: { c: '#E0A800', bg: 'var(--gx-acc-bg)', label: 'Due today', tip: 'SLA due before today\u2019s working hours end' },
  green: { c: '#2B8A3E', bg: 'var(--gx-good-bg)', label: 'Due tomorrow', tip: 'SLA due during the next working day' },
  blue: { c: '#1971C2', bg: 'var(--gx-info-bg)', label: 'Safe · negotiable', tip: 'SLA due later: can be rescheduled with the customer' },
  done: { c: '#8A8A85', bg: 'var(--gx-sf)', label: 'Done', tip: 'Checked out' },
};
const STAT = { none: 'Not started', start: 'On the way', checkin: 'Checked in', checkout: 'Checked out' };
// Version of this planner, stamped on plans it makes (shows in the change log which screens are up to date).
const MOD_V = '2026-12-08a';
// Longest note on a work order: about four lines on a board card, five in the list, so it is always shown in full.
const NOTE_MAX = 140;
// Built-in hubs per branch. The first hub is the default: every team departs from it unless another hub is assigned.
const BALI_RE = /bali|denpasar|badung|kerobokan/i;
const BASES = [
  [BALI_RE, [
    { name: 'GX HQ · Jl. Raya Kerobokan', lat: -8.663833327967687, lng: 115.1673543142895 },
    { name: 'GX GWK', lat: -8.80818374437819, lng: 115.163520401385 },
    { name: 'GX Gatsu', lat: -8.63480345205987, lng: 115.24986225895645 },
  ]],
  [/malang/i, [{ name: 'GX Malang', lat: -7.9797, lng: 112.6304 }]],
];
// Bumped when the built-in hubs change: saved Bali hub lists are replaced by the built-in ones and team hub assignments are
// cleared once (hub numbers change), so every browser starts from the same official hubs.
const HUB_V = '2026-10-24b';
// Settings that stay in this browser (view preferences and migration markers); everything else is shared.
const LOCAL_CFG = ['branch', 'cellA', 'routeA', 'defV', 'hubV'];
const POLL_MS = 10000;
// Tourist centres in Bali, approximate. Within tR km of one of these, drives get the tourist traffic factor. Assumption to be
// calibrated against real Traccar drive times.
const TOURIST = [
  ['Kuta', -8.7180, 115.1690], ['Legian', -8.7040, 115.1700], ['Seminyak', -8.6900, 115.1610], ['Canggu', -8.6480, 115.1380],
  ['Kerobokan', -8.6650, 115.1650], ['Jimbaran', -8.7900, 115.1600], ['Nusa Dua', -8.8000, 115.2300], ['Sanur', -8.6880, 115.2620],
  ['Ubud', -8.5069, 115.2625], ['Denpasar centre', -8.6560, 115.2160],
];
const DEF = {
  teams: 10, gridKm: 3, speed: 35, road: 1.3, roadOn: true, osrm: 'https://router.project-osrm.org',
  zTour: 2.0, zDense: 1.7, zMid: 1.4, zOpen: 1.2, tR: 2.5,
  maxHop: 30, ring: 1, ring2: 1, hop2: 45, homeDetour: 30, start: 540, end: 1020, lastBefore: 60, maxAge: 14, blocked: 'intracity', prog: true,   // blocked: false = none, 'intracity' = Intracity only, true = all
  dispPlan: false,   // dispatchers may change the planning setup (team count, hub, shift); off = admin only
  dur: Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v.d])), bases: {}, branch: '', crew: [], breakEst: 60, probEst: 30, massH: 6, massM: 300,
  lunchAt: 720, lunchMin: 60, gridMin: 3, floatPct: 10, slaB0: 300, slaBd: 200,
  sla: 12, slaVip: 6, nearH: 3, rebOn: true, rebAt: 720, nearM: 500, nearDelay: 60, ciM: 50, coM: 150, coKmh: 10, coMin: 10, coBack: 60, jobTypes: null,
  idleOn: true, idleStop: 30, idleHub: 20, idleHubLeft: 90, idleLong: 60, idleHubM: 300,   // technician alarms (2026-11-24)
  idleTeam: true,   // 2026-12-17: FO Maintenance screens get the technician alarm pop-up too and can close it
  ciEarly: 180,     // 2026-12-17: a check-in may be up to this many minutes before the team's shift start (early start)
};

const pad = n => String(n).padStart(2, '0');
const NEW_C = '#2F6FE0', NEW_BG = 'var(--gx-info-bg)';
const IDLE_T = { stop: 'berhenti lama', hub: 'kembali ke kantor', long: 'terlalu lama di WO' };
const IDLE_REASONS = ['Sudah dihubungi, lanjut ke WO berikutnya', 'Ambil material / peralatan', 'Kendaraan bermasalah', 'Menunggu pelanggan / akses lokasi', 'Pekerjaan memang rumit', 'Istirahat / makan', 'Cuaca / hujan', 'Diminta atasan / tugas lain', 'Tidak bisa dihubungi', 'Lainnya'];   // "BARU": WO from a later WO file upload, not checked yet
const hm = m => { m = Math.round(m); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
const dh = m => { m = Math.max(0, Math.round(m)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad(m % 60) + ' m'; };
// A technician's name for comparing (case and spaces do not matter) and as a short mark in the shared plan.
const techKey = s => String(s || '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
// A linked technician is kept as "Name|employee id". The id decides; the name only where one side has no id.
const linkOf = x => { const p = String(x || '').split('|'); return { name: p[0].trim(), id: (p[1] || '').trim().toLowerCase() }; };
const sameTech = (l, name, id) => { const k = String(id || '').trim().toLowerCase(); return l.id && k ? l.id === k : !!l.name && techKey(l.name) === techKey(name); };
const techMark = j => techHash(j.techId || j.tech);
const techHash = s => { let h = 7; for (const c of techKey(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const fmtN = v => Math.round(v).toLocaleString('en-US');
// Arrival punctuality (2026-12-15): check-in compared with a locked ETA. Within PUNCT_TOL minutes either way = on time.
const PUNCT_TOL = 30;
const PUNCT = { ontime: ['Tepat waktu', '#2E6B34'], early: ['Lebih cepat', '#1F5FAD'], late: ['Delay', '#B42318'], wait: ['Belum tiba, lewat ETA', '#7A4A10'], miss: ['Tidak didatangi', '#B42318'] };
const LATE_WHY = { prevlong: 'WO sebelumnya lebih lama dari perkiraan', drive: 'Perjalanan lebih lama dari perkiraan', latestart: 'Berangkat terlambat dari hub', mass: 'Menangani gangguan massal (gamas)',
  customer: 'Menunggu / permintaan pelanggan', location: 'Lokasi sulit ditemukan', tool: 'Kendaraan atau peralatan bermasalah', stop: 'Teknisi berhenti / tidak bergerak', other: 'Lainnya' };
const pctOf = (a, b) => b ? Math.round(a / b * 1000) / 10 + '%' : '—';
const punctCls = (ci, base) => base == null ? null : ci == null ? null : ci - base > PUNCT_TOL ? 'late' : base - ci > PUNCT_TOL ? 'early' : 'ontime';
const created = t => { if (!(t > 0)) return ''; const d = new Date(t); return pad(d.getDate()) + ' ' + d.toLocaleDateString('en-GB', { month: 'short' }) + ' ' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const nf1 = v => (Math.round(v * 10) / 10).toFixed(1);
// "lat, lng" as pasted from Google Maps (also "lat lng" or a maps link with @lat,lng or q=lat,lng). Indonesia only.
const parseLL = t => {
  const v = String(t || '').trim(); if (!v) return null;
  const m = /@?(-?\d{1,2}\.\d+)\s*[,; ]\s*(-?\d{2,3}\.\d+)/.exec(v);
  if (!m) return false;
  const lat = +m[1], lng = +m[2];
  return lat >= -11.5 && lat <= 6.5 && lng >= 94.5 && lng <= 141.5 ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : false;
};
const dd = m => m < 2880 ? dh(m) : Math.floor(m / 1440) + ' d';
const tierOf = raw => { const v = String(raw || '').toLowerCase(); return /vip/.test(v) ? 'VIP' : /highest/.test(v) ? 'Highest' : /high/.test(v) ? 'High' : /low/.test(v) ? 'Low' : /normal|medium|standard/.test(v) ? 'Normal' : null; };
function hav(a, b) {
  const t = Math.PI / 180, dl = (b.lat - a.lat) * t, dn = (b.lng - a.lng) * t;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dn / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x));
}
const pk = p => p.pk || (p.pk = p.lat.toFixed(5) + ',' + p.lng.toFixed(5));

// Plan storage. Kept behind one object so it can be swapped for a shared backend without touching the planner.
const store = {
  load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
  save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} },
};

/* ---------- road network (OSRM) ---------- */
class Road {
  constructor(onUpdate) { this.m = new Map(); this.geo = new Map(); this.q = []; this.run = false; this.done = 0; this.total = 0; this.err = null; this.ver = 0; this.onUpdate = onUpdate; }
  get(a, b) { return this.m.get(pk(a) + '>' + pk(b)) || null; }
  busy() { return this.run || this.q.length > 0; }
  push(fn) { this.q.push(fn); this.total++; this.pump(); }
  async pump() {
    if (this.run) return; this.run = true;
    while (this.q.length) {
      const fn = this.q.shift();
      try { await fn(); } catch (e) { this.err = e.message || String(e); }
      this.done++; this.ver++;
      if (this.q.length) { this.onUpdate(false); await new Promise(r => setTimeout(r, 1100)); }
    }
    this.run = false; this.onUpdate(true);
  }
  async table(url, pts) {
    const u = url.replace(/\/+$/, '') + '/table/v1/driving/' + pts.map(p => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';') + '?annotations=duration,distance';
    const r = await fetch(u);
    if (!r.ok) throw new Error('Road router HTTP ' + r.status);
    const j = await r.json();
    if (j.code !== 'Ok') throw new Error('Road router: ' + (j.message || j.code));
    const K = pts.map(pk);
    for (let i = 0; i < K.length; i++) for (let k = 0; k < K.length; k++) {
      const d = j.durations && j.durations[i] ? j.durations[i][k] : null, s = j.distances && j.distances[i] ? j.distances[i][k] : null;
      if (d != null) this.m.set(K[i] + '>' + K[k], { min: d / 60, km: s != null ? s / 1000 : null });
    }
    this.err = null;
  }
  async route(url, key, pts) {
    const u = url.replace(/\/+$/, '') + '/route/v1/driving/' + pts.map(p => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';') + '?overview=full&geometries=geojson';
    const r = await fetch(u);
    if (!r.ok) throw new Error('Road router HTTP ' + r.status);
    const j = await r.json();
    if (j.code === 'Ok' && j.routes && j.routes[0]) this.geo.set(key, j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]));
  }
}

export function createDispatch(o) { return new Dispatch(o); }

class Dispatch {
  constructor(o) {
    this.R = o.React; this.M = o.map; this.pal = o.palette; this.onChange = o.onChange;
    this.type = o.type === 'WCM' ? 'WCM' : 'WWR'; this.TY = TYPES[this.type];
    this.LS = 'gx.ids.' + this.type + '.v2';
    this.st = this.load();
    this.road = new Road(fin => this.roadTick(fin));
    this.ui = { settings: false, drag: null, drop: null, armed: false, msg: null, draft: null, nextAll: false, cellsAll: false };
    this.ver = 1; this._rq = new Set(); this._tq = new Set();
    // Shared plan: set by the host (api = { get(type, since), post(body) }); without it the plan stays in this browser.
    this.api = null; this.user = ''; this.active = false; this.dataAt = 0;
    this.shInit();
    this.loadHidden();
    this._poll = setInterval(() => this.shPoll(false), POLL_MS);
    // Hook for the technician mobile app: window.GXIDS.WWR.event({ app | team, type, time, note }).
    if (typeof window !== 'undefined') { window.GXIDS = window.GXIDS || {}; window.GXIDS[this.type] = { event: o => this.appEvent(o), types: ['break_start', 'break_end', 'problem_start', 'problem_end'] }; }
    this._tick = setInterval(() => { const P = this._ctx && this._ctx.P; if (P && Object.values(P.ev || {}).some(l => l.some(e => e.end == null))) { this.ver++; this.onChange(); } }, 60000);
  }

  /* ---------- persistence ---------- */
  load() {
    let s = store.load(this.LS);
    s = s && typeof s === 'object' ? s : {};
    const DEF_V = '2026-10-23';
    if (s.cfg && s.cfg.defV !== DEF_V) { ['traffic', 'anchorH', 'speed', 'maxHop', 'ring', 'ring2', 'hop2'].forEach(k => { delete s.cfg[k]; }); s.cfg.defV = DEF_V; }
    if (s.cfg && s.cfg.hubV !== HUB_V) {
      const b = { ...(s.cfg.bases || {}) };
      Object.keys(b).forEach(k => { if (BALI_RE.test(k)) delete b[k]; });
      s.cfg.bases = b;
      s.cfg.crew = (s.cfg.crew || []).map(x => x ? { ...x, base: undefined } : x);
    }
    const cfg = { ...DEF, ...(s.cfg || {}), defV: DEF_V, hubV: HUB_V };
    cfg.dur = { ...DEF.dur, ...((s.cfg || {}).dur || {}) };
    cfg.bases = { ...((s.cfg || {}).bases || {}) };
    return { cfg, plans: s.plans || {}, meta: s.meta || {}, log: Array.isArray(s.log) ? s.log.slice(0, 200) : [] };
  }
  save() {
    store.save(this.LS, this.st);
    if (this.sh && this.sh.on) { clearTimeout(this._pushT); this._pushT = setTimeout(() => this.shPush(), 400); }
  }
  changed(msg) { const P = this._ctx && this._ctx.P; if (P) { P.touched = true; if (P.day) this._npEdit = Date.now(); } if (msg) this.note(msg); this.ver++; this.save(); this.onChange(); }
  note(msg) {
    const d = new Date();
    this.st.log.unshift({ id: d.getTime().toString(36) + Math.random().toString(36).slice(2, 7), at: d.getTime(), by: this.user || '', t: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()), msg });
    this.st.log = this.st.log.slice(0, 200);
  }
  // Names and technicians belong to the plan of a day (2026-12-01): P.nm / P.tx. The settings keep hubs, shifts and
  // trackers only. Plans from before (or in CSV mode) still use the settings.
  own() { const x = this._ctx, P = x && x.P; return P && Array.isArray(P.tx) ? P : null; }
  // FO Maintenance (role team, 2026-12-03): a view-only screen that may change the names and GX One technicians of the teams
  // of today's or a later plan. Each change goes to the proxy alone (action idsteam), never the rest of the plan.
  canTeam() { const P = this.own(); return !!(this.readOnly && this.teamEdit && P && this.api && this.api.team && P.date >= this.today() && this.planKey(P)); }
  // The shared plan P belongs to. A view-only screen shows a copy (jobs it has no data for are left out), so match the
  // branch's plan of the same date when it is not the stored object itself.
  planKey(P) {
    if (!P) return null;
    const hit = Object.keys(this.st.plans).find(k => this.st.plans[k] === P); if (hit) return hit;
    const x = this._ctx || {}, name = x.name; if (!P.date) return null;
    return [x.pkey, name, name + '@' + P.date].find(k => { const Q = this.st.plans[k]; return Q && Q.date === P.date && Array.isArray(Q.tx); }) || null;
  }
  teamSend(n, msg) {
    const P = this.own(), key = P && this.planKey(P), sh = this.sh; if (!key) return;
    this._teamBusy = (this._teamBusy || 0) + 1; this.onChange();
    this.api.team({ type: this.type, plan: key, date: P.date, n, name: String((P.nm || [])[n] == null ? '' : P.nm[n]), tx: (P.tx || [])[n] || {}, msg })
      .then(out => { if (out && out.ids) this.shApply(out.ids); sh.msg = { at: Date.now(), text: 'Tersimpan: ' + msg } })
      .catch(err => { sh.msg = { at: Date.now(), text: 'Belum tersimpan: ' + ((err && err.message) || err) }; if (err && err.ids) this.shApply(err.ids); else this.shPoll(true); })
      .finally(() => { this._teamBusy = Math.max(0, (this._teamBusy || 0) - 1); this.onChange(); });
  }
  planNames() { const P = this.own(); return P ? P.nm || [] : this.st.cfg.names || []; }
  crewAll() { const P = this.own(), c = this.st.cfg.crew || []; return P ? Array.from({ length: Math.max(c.length, P.tx.length) }, (_, i) => this.crew(i)) : c; }
  putTx(P, i, patch) { const a = P.tx.slice(); while (a.length <= i) a.push(null); a[i] = { ...(a[i] || {}), ...patch }; P.tx = a; P.touched = true; if (P.day) this._npEdit = Date.now(); }
  putNm(P, i, v) { const a = (P.nm || []).slice(); while (a.length <= i) a.push(''); a[i] = v; P.nm = a; P.touched = true; if (P.day) this._npEdit = Date.now(); }
  tn(n) { const v = this.planNames()[n]; return v && String(v).trim() ? String(v).trim() : 'Team ' + (n + 1); }
  setName(n, v) {
    const gx = this.nameLinks(n, v, this.crewAll()); if (gx != null) this.putLinks(n, gx);
    this.rename(n, v);
    if (gx) this.note(this.tn(n) + ': teknisi GX One ' + gx.split(',').map(x => linkOf(x).name).join(', ') + ' dipasang dari nama team.');
  }
  rename(n, v) { const a = this.planNames().slice(), O = this.own(); a[n] = String(v || '').slice(0, 40); if (O) this.putNm(O, n, a[n]); else this.st.cfg.names = a; if (this.ui.draft) { const b = (this.ui.draft.names || []).slice(); b[n] = a[n]; this.ui.draft.names = b; if (this.ui.base) { const o = JSON.parse(this.ui.base), c = (o.names || []).slice(); c[n] = a[n]; o.names = c; this.ui.base = JSON.stringify(o); } this.keepDraft(); } this.ver++; this.save(); this.onChange(); }
  meta(key) { return this.st.meta[key] || (this.st.meta[key] = { conf: 'none', stat: 'none', aging: [] }); }

  /* ---------- trackers (Traccar devices) assigned to teams ---------- */
  // Live devices of this screen (null when tracking is not live: demo devices never count).
  devs() { return Array.isArray(this._devs) ? this._devs : null; }
  // Teams that can carry a tracker (2026-11-19): the "Available teams" setting or, when today's plan of any branch has
  // more team columns (teams in charge today), that number. Team details, tracker matching and auto-tagging use it.
  teamCount() {
    let n = Math.max(1, Math.round(+this.st.cfg.teams || 1));
    const day = this.today();
    Object.values(this.st.plans || {}).forEach(P => { if (P && Array.isArray(P.teams) && P.date >= day) n = Math.max(n, P.teams.length); });
    return Math.min(60, n);
  }
  // The tracker of team i, or null.
  trackerOf(i) {
    const L = this.devs(); if (!L) return null;
    const mine = L.filter(d => this.teamOfDevice(d) === i); if (mine.length < 2) return mine[0] || null;
    // Several technicians in one team (GX One tracker): the first linked one with a fresh position.
    const at = d => { const k = this.techNames(i).findIndex(x => sameTech(linkOf(x), d.name, d.uniqueId)); return k < 0 ? 99 : k; }, fresh = d => d.lat != null && d.last && Date.now() - d.last <= 10 * 60000;
    mine.sort((a, b) => at(a) - at(b)); return mine.find(fresh) || mine[0];
  }
  devLabel(d) { return d.name + (d.uniqueId ? ' (' + d.uniqueId + ')' : '') + ' · ' + (d.state || 'offline'); }
  // Tracker choice for a team in Teams & crew: a list of the live Traccar devices; typed ID when tracking is not live.
  gxTracker() { const L = this.devs(); return !!(L && L.some(d => d.src === 'gxone')); }
  trackerField(e, cr, upd, d, n, tx, nDet) {
    if (this.gxTracker()) {
      const names = String(cr.gx || '').split(',').map(linkOf).filter(x => x.name), mine = this.devs().filter(v => names.some(x => sameTech(x, v.name, v.uniqueId)));
      return [e('span', { key: 'gxt', style: { font: SANS, color: mine.some(v => v.state === 'online') ? C.good : C.muted } }, !names.length ? 'pilih teknisi GX One' : mine.length ? mine.map(v => v.name + ' · ' + (v.lat == null ? 'menunggu posisi' : v.state)).join(', ') : 'teknisi ini tidak ada di tracker GX One')];
    }
    const L = this.devs(), cur = String(cr.app || '');
    if (!L || !L.length) return [e('input', { key: 'cap', type: 'text', defaultValue: cur, placeholder: 'Traccar device identifier', 'aria-label': 'Team ' + (n + 1) + ' tracker', onBlur: ev => upd({ app: ev.target.value.trim() }), style: { ...tx, width: 190 } }),
      e('span', { key: 'capn', style: { font: SANS, color: C.muted } }, 'live tracking off: type the identifier')];
    const opts = [e('option', { key: '', value: '' }, 'No tracker')].concat(L.map(x => e('option', { key: 'd' + x.id, value: String(x.uniqueId || x.id) }, this.devLabel(x))));
    if (cur && !L.some(x => String(x.uniqueId || x.id) === cur || String(x.id) === cur)) opts.push(e('option', { key: 'old', value: cur }, cur + ' · tidak ditemukan di tracker'));
    const dup = cur && (d.crew || []).some((x, k) => k !== n && k < (nDet || Math.round(+d.teams || 1)) && x && String(x.app || '') === cur);
    return [e('select', { key: 'cap', value: cur, 'aria-label': 'Team ' + (n + 1) + ' tracker', onChange: ev => upd({ app: ev.target.value }), style: { padding: '4px 6px', border: '1px solid ' + (dup ? C.bad : C.line), borderRadius: 3, background: C.white, color: C.ink, font: SANS, maxWidth: 280 } }, ...opts),
      dup ? e('span', { key: 'capd', style: { font: SANS, color: C.bad } }, 'also used by another team') : null];
  }
  // Automatic check-in: a team's tracker parked within ciM metres of a job of its route that is not started or on the way.
  // Parked = speed 5 km/h or less, or two different positions in a row inside the radius (a drive-by is not a visit).
  // A GPS jump: a position farther than 300 m from the last good one at an implied speed above 130 km/h. Ignored by the
  // automatic check-in, check-out and back-on-site checks. Two jumpy positions that agree with each other are a real move.
  gpsJump(dv) {
    const G = this._gps || (this._gps = {}), g = G[dv.id];
    if (g && g.last === dv.last) return g.bad;
    if (!g) { G[dv.id] = { t: dv.last, lat: dv.lat, lng: dv.lng, last: dv.last, bad: false, cand: null }; return false; }
    const m = this.metres(g, dv), kmh = m / 1000 / (Math.max(1000, dv.last - g.t) / 3600e3);
    let bad = m > 300 && kmh > 130;
    if (bad && g.cand && this.metres(g.cand, dv) < 300) bad = false;
    if (bad) g.cand = { lat: dv.lat, lng: dv.lng }; else { g.t = dv.last; g.lat = dv.lat; g.lng = dv.lng; g.cand = null; }
    g.last = dv.last; g.bad = bad;
    return bad;
  }
  // Back on site: a WO checked out automatically goes back to Checked in when, within coBack minutes of the check-out,
  // its team's tracker is parked (5 km/h or slower) at the WO again: two positions in a row inside the check-out radius,
  // or one inside the check-in radius. Not when the team has checked in at another WO since (it moved on), after a
  // dispatcher took over (set the status by hand), or more than 3 times for one WO in a day. The check-in time stays;
  // the job is checked out again by the usual rule once the technician really leaves.
  autoReopen(P, minOf) {
    const cfg = this.st.cfg, win = Math.max(0, +cfg.coBack || 0), R = Math.max(0, +cfg.coM || 0), Rin = Math.max(0, +cfg.ciM || 0), J = this._J;
    if (!win) return;
    const S = this._roSeen || (this._roSeen = {}), day = this.today(), done = [];
    P.teams.forEach((ids, i) => {
      const dv = this.trackerOf(i);
      if (!dv || dv.lat == null || !dv.last || Date.now() - dv.last > 10 * 60000 || this.gpsJump(dv)) return;
      ids.forEach(k => {
        const j = J.by.get(k), mt = this.st.meta[k];
        if (!j || !mt || mt.stat !== 'checkout' || !mt.coAuto || mt.coAuto.src || mt.coDay !== day || mt.noAutoCo === day || mt.co == null) return;
        if (dv.last <= (mt.coAuto.fixAt || 0)) return;
        const fixMin = minOf(dv.last);
        if (fixMin - mt.co > win) { delete S[dv.id + '|' + k]; return; }
        if (mt.reopen && mt.reopen.day === day && mt.reopen.n >= 3) return;
        if (ids.some(o => o !== k && (x => x != null && x >= mt.co)(this.ciOf(J.by.get(o) || { key: o })))) return;
        const key = dv.id + '|' + k, rs = S[key] || (S[key] = { lastFix: 0, n: 0 });
        const d = this.metres(dv, j), parked = (+dv.speed || 0) <= 5;
        if (dv.last !== rs.lastFix) { rs.lastFix = dv.last; rs.n = d <= R && parked ? rs.n + 1 : 0; }
        if (!(rs.n >= 2 || (Rin && d <= Rin && parked))) return;
        const n = mt.reopen && mt.reopen.day === day ? mt.reopen.n + 1 : 1;
        mt.coUndo = { left: mt.co, back: Math.floor(fixMin), m: Math.round(d), dev: dv.name };
        mt.reopen = { day, n };
        mt.stat = 'checkin'; delete mt.co; delete mt.coDay; delete mt.coAuto;
        delete S[key];
        done.push(j.wo + ' (' + this.tn(i) + ', left ' + hm(mt.coUndo.left) + ', tracker ' + dv.name + ' back ' + mt.coUndo.m + ' m from the site at ' + hm(fixMin) + ')');
      });
    });
    if (done.length) this.reflow(P, 'Check-out undone automatically, technician back on site: ' + done.join('; ') + '. Ask the team whether there is a problem.');
  }
  // Automatic check-out (geofence exit, as in professional field-service tools): a checked-in WO is checked out when
  //  - its team's tracker is fresh (position at most 10 min old) and more than coM metres from the WO (an exit radius
  //    well above the check-in radius, so GPS drift while working never counts as leaving),
  //  - two positions in a row are outside (one stray GPS position never checks a job out; positions that jump faster
  //    than 130 km/h are ignored as GPS jumps) and the technician is driving away: coKmh or faster, or the distance
  //    growing between those positions (a 5-minute position can catch the motorbike at a red light),
  //  - and the job has been checked in for at least coMin minutes (a drive-by check-in is never closed by itself).
  // The check-out time is the moment of leaving, taken from the first position outside the radius: that time minus the
  // drive from the site at the measured speed, or (slow or unknown speed) halfway between the last position on site and
  // that first position outside; never before the last position on site nor before the check-in.
  // Back on site: an automatic check-out is undone when the tracker comes back and parks at the same WO within coBack
  // minutes (see autoReopen). A dispatcher who sets the job back to Checked in by hand switches the automatic check-out
  // off for that WO for the day (the dispatcher has taken over).
  autoCheckout(P) {
    const cfg = this.st.cfg, R = Math.max(0, +cfg.coM || 0), L = this.devs(), J = this._J;
    if (!R || !L || this.readOnly || !P || P.date !== this.today()) return;
    const S = this._coSeen || (this._coSeen = {}), day = this.today(), done = [];
    const minOf = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
    this.autoReopen(P, minOf);
    P.teams.forEach((ids, i) => {
      const dv = this.trackerOf(i);
      if (!dv || dv.lat == null || !dv.last || Date.now() - dv.last > 10 * 60000 || this.gpsJump(dv)) return;
      ids.forEach(k => {
        const j = J.by.get(k), mt = this.st.meta[k];
        if (!j || !mt || mt.stat !== 'checkin' || mt.ci == null || mt.ciDay !== day || mt.noAutoCo === day) return;
        const key = dv.id + '|' + k, cs = S[key] || (S[key] = { lastFix: 0, lastIn: null, out: 0, dist: null, first: null });
        const d = this.metres(dv, j), kmh = +dv.speed || 0;
        if (dv.last !== cs.lastFix) {
          cs.lastFix = dv.last;
          if (d <= R) { cs.lastIn = dv.last; cs.out = 0; cs.away = false; cs.first = null; }
          else { cs.away = cs.out > 0 && cs.dist != null && d > cs.dist + 20; cs.out++; if (!cs.first) cs.first = { t: dv.last, d, kmh }; }
          cs.dist = d;
        }
        if (d <= R) { if (mt.ciAuto && mt.ciAuto.src && mt.onSite !== day) { mt.onSite = day; this.save(); } return; }
        if (mt.ciAuto && mt.ciAuto.src && mt.onSite !== day) return;   // checked in by GX One before the tracker was there
        const fixMin = minOf(dv.last);
        if (fixMin - mt.ci < Math.max(0, +cfg.coMin || 0)) return;
        const fast = +cfg.coKmh || 10;
        if (cs.out < 2 || !(kmh >= fast || (cs.first && cs.first.kmh >= fast) || cs.away)) return;
        // Leaving time from the first position outside: back by the drive from the site (metres / (km/h -> m/min)), or
        // halfway from the last position on site when the speed says nothing (stopped at a light, slow traffic).
        const f = cs.first || { t: dv.last, d, kmh }, fMin = minOf(f.t), inMin = cs.lastIn ? minOf(cs.lastIn) : null;
        let left = f.kmh >= 5 ? fMin - f.d / (f.kmh * 1000 / 60) : inMin != null ? (inMin + fMin) / 2 : fMin;
        if (inMin != null) left = Math.max(left, inMin);
        left = Math.floor(Math.min(fMin, this.nowMin(), Math.max(left, mt.ci + 1)));
        mt.stat = 'checkout'; mt.co = left; mt.coDay = day; mt.coAuto = { m: Math.round(d), kmh: Math.round(kmh), dev: dv.name, seen: hm(fixMin), fixAt: dv.last };
        delete S[key];
        done.push(j.wo + ' (' + this.tn(i) + ', left ' + hm(left) + '; tracker ' + dv.name + ' ' + Math.round(d) + ' m away at ' + Math.round(kmh) + ' km/h, ' + hm(fixMin) + ')');
      });
    });
    if (done.length) this.reflow(P, 'Checked out automatically: ' + done.join('; ') + '.');
  }
  // Outages with a location, tracked like a WO but over a wider area (massM): checked in when the team's tracker is
  // parked inside the area; ended when it has left (two positions outside, driving or moving away, at least coMin
  // after arrival); undone (back on site) when it parks inside the area again within coBack minutes.
  autoMass(P) {
    const cfg = this.st.cfg, R = Math.max(0, +cfg.massM || 0), L = this.devs();
    if (!R || !L || this.readOnly || !P || P.date !== this.today()) return;
    const S = this._msSeen || (this._msSeen = {}), now = this.nowMin(), out = [];
    const minOf = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
    (P.teams || []).forEach((ids, i) => {
      const dv = this.trackerOf(i);
      if (!dv || dv.lat == null || !dv.last || Date.now() - dv.last > 10 * 60000 || this.gpsJump(dv)) return;
      (((P.ev || {})[i]) || []).filter(x => x.type === 'mass' && x.lat != null).forEach(ev => {
        const eff = this.massAt(P, i, ev), key = dv.id + '|m|' + ev.at, cs = S[key] || (S[key] = { lastFix: 0, inN: 0, out: 0, dist: null, first: null, lastIn: null });
        const d = this.metres(dv, ev), kmh = +dv.speed || 0, fix = minOf(dv.last), parked = kmh <= 5;
        if (dv.last !== cs.lastFix) {
          cs.lastFix = dv.last;
          if (d <= R) { cs.inN = parked ? cs.inN + 1 : 0; cs.lastIn = dv.last; cs.out = 0; cs.first = null; cs.away = false; }
          else { cs.inN = 0; cs.away = cs.out > 0 && cs.dist != null && d > cs.dist + 20; cs.out++; if (!cs.first) cs.first = { t: dv.last, d, kmh }; }
          cs.dist = d;
        }
        if (fix < eff.at) return;   // still finishing the WO on site
        // Arrival
        if (ev.ci == null && ev.endAt == null && d <= R && parked) {
          ev.ci = Math.floor(fix); ev.ciAuto = { m: Math.round(d), dev: dv.name };
          out.push(this.tn(i) + ' arrived at the mass outage ' + hm(ev.ci) + ' (tracker ' + dv.name + ' ' + Math.round(d) + ' m away)');
          return;
        }
        // Leaving
        if (ev.ci != null && ev.endAt == null && ev.noAutoCo !== this.today() && d > R && cs.out >= 2 && fix - ev.ci >= Math.max(0, +cfg.coMin || 0)) {
          const fast = +cfg.coKmh || 10;
          if (!(kmh >= fast || (cs.first && cs.first.kmh >= fast) || cs.away)) return;
          const f = cs.first || { t: dv.last, d, kmh }, fMin = minOf(f.t), inMin = cs.lastIn ? minOf(cs.lastIn) : null;
          let left = f.kmh >= 5 ? fMin - Math.max(0, f.d - R) / (f.kmh * 1000 / 60) : inMin != null ? (inMin + fMin) / 2 : fMin;
          if (inMin != null) left = Math.max(left, inMin);
          left = Math.floor(Math.min(fMin, now, Math.max(left, ev.ci + 1)));
          ev.endAt = left; ev.coAuto = { m: Math.round(d), kmh: Math.round(kmh), dev: dv.name, fixAt: dv.last };
          delete S[key];
          out.push(this.tn(i) + ' left the mass outage ' + hm(left) + ' (tracker ' + dv.name + ' ' + Math.round(d) + ' m away at ' + Math.round(kmh) + ' km/h)');
          return;
        }
        // Back on site
        const win = Math.max(0, +cfg.coBack || 0);
        if (win && ev.coAuto && ev.endAt != null && dv.last > (ev.coAuto.fixAt || 0) && fix - ev.endAt <= win && cs.inN >= 2
          && !ids.some(k => (x => x != null && x >= ev.endAt)(this.ciOf(this._J.by.get(k) || { key: k })))) {
          const n = ev.reopen && ev.reopen.day === this.today() ? ev.reopen.n + 1 : 1;
          if (n > 3) return;
          ev.coUndo = { left: ev.endAt, back: Math.floor(fix) }; ev.reopen = { day: this.today(), n };
          delete ev.endAt; delete ev.coAuto; delete S[key];
          out.push(this.tn(i) + ' back at the mass outage ' + hm(fix) + ' after leaving ' + hm(ev.coUndo.left) + ': still handling');
        }
      });
    });
    if (out.length) this.changed(out.join('; ') + '. ETAs after it moved.');
  }
  // Automatic tracker tagging (2026-11-19). Phones get swapped between teams, so a tracker is given to the team whose
  // work it is visiting: parked (two positions in a row) within the auto check-in radius of a team's FIRST WO not done
  // yet, or of a WO that team is checked in at. It then becomes that team's tracker (its old team loses it, the team's
  // previous tracker is released). Skipped when WO of two teams are inside the radius, when that team's own tracker is
  // online at the same WO, or when a dispatcher corrected an automatic tag by hand today (that team and that tracker
  // stay as set by hand for the rest of the day). The manual tracker choice in Team details always stays available.
  autoTag(P) {
    const R = Math.max(0, +this.st.cfg.ciM || 0), L = this.devs(), J = this._J, day = this.today();
    if (!R || !L || this.readOnly || !P || P.date !== day || !J || this.gxTracker()) return;   // GX One: the phone belongs to the technician, not to a team
    const TA = P.trkAuto || (P.trkAuto = {}), PIN = P.trkPin || {}, pinT = (PIN.t || {}), pinD = (PIN.d || {});
    const seen = this._tagSeen || (this._tagSeen = {}), done = [];
    const targets = [];
    P.teams.forEach((ids, i) => {
      if (pinT[i] === day) return;
      const open = ids.filter(k => this.coOf(J.by.get(k) || { key: k }) == null && (this.st.meta[k] || {}).stat !== 'checkout');
      const first = open.find(k => { const j = J.by.get(k); return j && isFinite(j.lat); });
      if (first) targets.push({ i, k: first, why: 'WO pertama' });
      ids.forEach(k => { const j = J.by.get(k); if (j && k !== first && isFinite(j.lat) && this.ciOf(j) != null && this.coOf(j) == null) targets.push({ i, k, why: 'sedang check-in' }); });
    });
    L.forEach(dv => {
      const key = this.devKey(dv);
      if (!key || pinD[key] === day || dv.lat == null || !dv.last || Date.now() - dv.last > 10 * 60000 || this.gpsJump(dv)) { delete seen[dv.id]; return; }
      const hits = targets.map(t => ({ ...t, j: J.by.get(t.k) })).map(t => ({ ...t, m: this.metres(dv, t.j) })).filter(t => t.m <= R);
      const teams = [...new Set(hits.map(h => h.i))];
      if (teams.length !== 1) { delete seen[dv.id]; return; }
      const best = hits.sort((a, b) => a.m - b.m)[0], i = best.i, cur = this.teamOfDevice(dv);
      if (cur === i) { delete seen[dv.id]; return; }
      const own = this.trackerOf(i);
      if (own && own.id !== dv.id && own.lat != null && own.last && Date.now() - own.last <= 10 * 60000 && this.metres(own, best.j) <= R * 2) { delete seen[dv.id]; return; }
      const prev = seen[dv.id];
      if (!prev || prev.i !== i || prev.last === dv.last) { seen[dv.id] = { i, last: dv.last }; return; }   // needs a second position
      delete seen[dv.id];
      const crew = (this.st.cfg.crew || []).slice(), was = cur >= 0 ? cur : null, old = String((crew[i] || {}).app || '');
      if (was != null) crew[was] = { ...(crew[was] || {}), app: '' };
      crew[i] = { ...(crew[i] || {}), app: key };
      this.st.cfg.crew = crew;
      if (was != null) delete TA[was];
      TA[i] = { dev: key, name: dv.name, wo: best.j.wo, why: best.why, m: Math.round(best.m), at: Date.now(), from: was, prev: old && old !== key ? old : null };
      done.push('tracker ' + dv.name + (dv.name !== key ? ' (' + key + ')' : '') + ' → ' + this.tn(i) + ' (berhenti ' + Math.round(best.m) + ' m dari ' + best.j.wo + ', ' + best.why + ')' +
        (was != null ? '; sebelumnya di ' + this.tn(was) : '') + (old && old !== key ? '; tracker lama ' + old + ' dilepas' : ''));
      targets.splice(0, targets.length, ...targets.filter(t => t.i !== i));
    });
    if (done.length) this.changed('Tracker dipasang otomatis: ' + done.join('; ') + '. Kalau salah, ubah di Teams & crew.');
  }
  // The automatic tag of team n when it is still the team's tracker, else null.
  autoTagOf(P, n) { const a = P && P.trkAuto && P.trkAuto[n]; return a && String(this.crew(n).app || '') === a.dev && P.date === this.today() ? a : null; }
  autoCheckin(P) {
    const R = Math.max(0, +this.st.cfg.ciM || 0), L = this.devs(), J = this._J;
    if (!R || !L || this.readOnly || !P || P.date !== this.today()) return;
    const seen = this._ciSeen || (this._ciSeen = {}), day = this.today(), done = [], made = [];
    P.teams.forEach((ids, i) => {
      const dv = this.trackerOf(i);
      if (!dv || dv.lat == null || !dv.last || Date.now() - dv.last > 10 * 60000 || this.gpsJump(dv)) return;
      let best = null;
      ids.forEach(k => {
        const j = J.by.get(k), mt = this.st.meta[k] || {};
        if (!j || !(mt.stat == null || mt.stat === 'none' || mt.stat === 'start') || mt.noAuto === day) return;
        const m = this.metres(dv, j);
        if (m <= R && (!best || m < best.m)) best = { k, j, m };
      });
      const prev = seen[dv.id];
      if (!best) { delete seen[dv.id]; return; }
      const parked = (dv.speed || 0) <= 5 || (prev && prev.k === best.k && prev.last !== dv.last);
      seen[dv.id] = { k: best.k, last: dv.last };
      if (!parked) return;
      const mt = this.meta(best.k), at = new Date(dv.last), min = at.getHours() * 60 + at.getMinutes();
      mt.stat = 'checkin'; mt.ci = min; mt.ciDay = day; mt.ciAuto = { m: Math.round(best.m), dev: dv.name };
      delete seen[dv.id];
      done.push(best.j.wo + ' (' + this.tn(i) + ', tracker ' + dv.name + ' ' + Math.round(best.m) + ' m away at ' + hm(min) + ')');
      made.push([i, best.k, min]);
    });
    if (done.length) {
      this.liftStarted(P);
      if (made.length && this._ctx && this._ctx.B) { const T = this.calc(P, this._ctx.B); made.forEach(([i, k, min]) => this.fuMake(P, T, i, k, min)); }
      this.changed('Checked in automatically: ' + done.join('; ') + '.');
    }
  }


  /* ---------- follow-up alert after an automatic check-in (2026-11-13) ----------
     When a team's tracker checks it in at WO A, every dispatcher screen of that branch gets a flashing pop-up with a
     ring: follow up the team's next customer (WO B) with an arrival window of ETA to ETA + 2 h. It closes on every
     screen once one dispatcher types the agent who takes the follow-up. Stored on WO A's shared record (meta.fu), so
     all screens see the same alert; the agent is also kept on WO B (meta.fuBy) and in the change log.
     WO B = the next job of the same team that is not started and whose customer is not Confirmed yet. If there is none,
     the pop-up only informs and closes with OK. Manual check-ins do not raise it. */
  fuNext(P, T, i, keyA) {
    const t = T[i]; if (!t) return null;
    const n = t.rows.findIndex(r => r.j.key === keyA);
    for (let q = n + 1; q < t.rows.length; q++) {
      const r = t.rows[q], mt = this.st.meta[r.j.key] || {};
      if (this.locked(r.j) || mt.cx || mt.conf === 'ok' || mt.conf === 'cancel') continue;
      return r;
    }
    return null;
  }
  fuMake(P, T, i, keyA, ciMin) {
    const r = this.fuNext(P, T, i, keyA), now = this.nowMin();
    const from = r ? Math.ceil(Math.max(r.arr, now) / 5) * 5 : null;
    this.meta(keyA).fu = { day: this.today(), at: Date.now(), ci: ciMin, team: i, tn: this.tn(i), branch: this._ctx.name,
      next: r ? r.j.key : null, from, to: from == null ? null : from + 120, agent: null, by: null, ackAt: null };
  }
  fuOpen() {
    if (this.readOnly || !this._ctx || !this._J) return [];
    const day = this.today(), name = this._ctx.name, J = this._Jt || this._J, out = [];
    Object.keys(this.st.meta).forEach(k => {
      const f = (this.st.meta[k] || {}).fu;
      if (!f || f.ackAt || f.day !== day || f.branch !== name) return;
      const a = J.by.get(k); if (!a) return;
      const b = f.next ? J.by.get(f.next) : null, mb = f.next ? this.st.meta[f.next] || {} : {};
      if (f.next && (!b || this.locked(b) || mb.cx || mb.conf === 'ok')) return;   // already handled another way
      out.push({ k, f, a, b });
    });
    return out.sort((x, y) => x.f.at - y.f.at);
  }
  fuAck(keyA, agent) {
    const mt = this.st.meta[keyA], f = mt && mt.fu; if (!f || f.ackAt) return;
    const J = this._Jt || this._J, a = J.by.get(keyA), b = f.next ? J.by.get(f.next) : null, who = String(agent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (b && !who) return;
    f.agent = who || null; f.by = this.user || ''; f.ackAt = Date.now();
    if (b) {
      this.meta(f.next).fuBy = { agent: who, at: Math.floor(this.nowMin()), day: f.day, after: a ? a.wo : '' };
      let L = []; try { L = store.load('gx.ids.agents') || []; } catch (e) {}
      store.save('gx.ids.agents', [who, ...L.filter(x => x !== who)].slice(0, 12));
    }
    this.ui.fuName = ''; this.ui.alertSel = null;
    this.changed(b ? 'Follow-up ' + b.wo + ' (' + (b.uid || b.cid) + ', ETA ' + hm(f.from) + '–' + hm(f.to) + ') taken by ' + who + ', after ' + f.tn + ' checked in at ' + (a ? a.wo : keyA) + '.'
      : f.tn + ' checked in at ' + (a ? a.wo : keyA) + ': no next customer to follow up (noted).');
  }
  // "Kriiiing": an old-bell ring made with Web Audio (no sound file). Browsers allow sound only after the page was
  // clicked once, so the first click on the dashboard unlocks it.
  ring(times) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = this._ac || (this._ac = new AC());
      if (ac.state === 'suspended') ac.resume();
      for (let n = 0; n < (times || 1); n++) this.ringOnce(ac, ac.currentTime + 0.05 + n * 1.5, 0.95);
    } catch (e) {}
  }
  ringOnce(ac, t0, len) {
    try {
      const out = ac.createGain();
      out.gain.setValueAtTime(0.0001, t0); out.gain.exponentialRampToValueAtTime(0.35, t0 + 0.03);
      out.gain.setValueAtTime(0.35, t0 + len - 0.15); out.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      const am = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
      lfo.frequency.value = 22; depth.gain.value = 0.5; am.gain.value = 0.5;
      lfo.connect(depth); depth.connect(am.gain);
      [1250, 1580, 2100].forEach((f, n) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = n ? 'sine' : 'triangle'; o.frequency.value = f; g.gain.value = n === 2 ? 0.15 : 0.4; o.connect(g); g.connect(am); o.start(t0); o.stop(t0 + len); });
      am.connect(out); out.connect(ac.destination); lfo.start(t0); lfo.stop(t0 + len);
    } catch (e) {}
  }
  fuTick() {
    const L = this.fuOpen().map(x => ({ k: x.k, at: x.f.at })).concat(this.idleOpen().map(x => ({ k: x.k, at: x.a.at }))), seen = this._fuSeen || (this._fuSeen = new Set());
    const fresh = L.some(x => !seen.has(x.k + '@' + x.at));
    L.forEach(x => seen.add(x.k + '@' + x.at));
    if (fresh) this.ring(3);   // three telephone rings per new alert, no repeat (2026-12-01)
    if (fresh) { this.ver++; this.onChange(); }
  }
  alertPick(k) { this.ui.alertSel = k; this.ui.fuName = ''; this.ui.idName = ''; this.ui.idWhy = ''; this.ui.idNote = ''; this.onChange(); }
  /* Running text at the bottom of the screen (2026-12-01), instead of the flashing pop-ups: every open follow-up and
     technician alarm, scrolling slowly, paused under the pointer. A click opens its form. */
  alertTicker(e) {
    if (!this.canIdle()) return null;
    const cust = j => j.wo + ' (' + (j.uid || 'CID ' + j.cid) + (j.name ? ' · ' + j.name : '') + ')';
    const items = this.fuOpen().map(x => ({ k: x.k, at: x.f.at, tag: 'FOLLOW-UP', bg: '#1C64B4', t: x.f.tn + ' check-in di ' + x.a.wo + ' pukul ' + hm(x.f.ci) + (x.b ? '. Follow-up ' + cust(x.b) + ', ETA ' + hm(x.f.from) + '–' + hm(x.f.to) : '. Tidak ada pelanggan berikutnya') }))
      .concat(this.idleOpen().map(x => ({ k: x.k, at: x.a.at, tag: IDLE_T[x.a.type].toUpperCase(), bg: '#B4231A', t: x.a.tn + ' ' + this.idleText(x.a) }))).sort((a, b) => b.at - a.at);
    if (this.ui.alertSel && !items.some(x => x.k === this.ui.alertSel)) this.ui.alertSel = null;   // closed by itself: never reopens by itself
    if (!items.length) return null;
    const one = (x, n) => e('button', { key: x.k, type: 'button', title: 'Klik untuk menangani', onClick: () => this.alertPick(this.ui.alertSel === x.k ? null : x.k),
      style: { display: 'inline-flex', alignItems: 'center', gap: 8, height: 30, padding: '0 22px 0 0', border: 0, background: 'none', color: '#FFFFFF', font: "500 12.5px 'Inter',system-ui,sans-serif", whiteSpace: 'nowrap', cursor: 'pointer', textDecoration: this.ui.alertSel === x.k ? 'underline' : 'none' } },
      e('span', { style: { padding: '1px 6px', borderRadius: 3, background: x.bg, font: "700 10px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.05em' } }, x.tag), x.t);
    return e('div', { key: 'ticker', style: { height: 34 } },   // keeps the last cards above the bar
      e('style', null, '@keyframes gxTicker{from{transform:translateX(0)}to{transform:translateX(-100%)}}.gx-tick:hover .gx-tick-in,.gx-tick:focus-within .gx-tick-in{animation-play-state:paused}@media (prefers-reduced-motion:reduce){.gx-tick{overflow-x:auto!important}.gx-tick-in{animation:none!important;padding-left:12px!important}}'),
      e('div', { role: 'region', 'aria-label': 'Alert dispatcher', style: { position: 'fixed', left: 0, right: 0, bottom: 0, height: 30, zIndex: 10000, display: 'flex', background: '#1B1B19', borderTop: '2px solid #F9C900', boxSizing: 'content-box' } },
        e('span', { style: { flex: 'none', display: 'flex', alignItems: 'center', padding: '0 12px', background: '#F9C900', color: '#0B0B0A', font: "700 11px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.06em' } }, 'ALERT ' + items.length),
        e('div', { className: 'gx-tick', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden' } },
          e('div', { className: 'gx-tick-in', style: { display: 'inline-flex', paddingLeft: '100%', animation: 'gxTicker ' + (16 + items.length * 12) + 's linear infinite' } }, ...items.map(one)))));
  }
  fuPopup(e) {
    if (!this.canIdle()) return null;
    if (!this._fuT && typeof window !== 'undefined') {
      this._fuT = setInterval(() => this.fuTick(), 5000);
      const unlock = () => { try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { this._ac = this._ac || new AC(); this._ac.resume(); } } catch (x) {} };
      if (window.addEventListener) { window.addEventListener('pointerdown', unlock, { once: true }); window.addEventListener('keydown', unlock, { once: true }); }
    }
    const L = this.fuOpen(), x = L.find(q => q.k === this.ui.alertSel); if (!x) return null;
    const { f, a, b } = x, J = this._Jt || this._J;
    let names = []; try { names = store.load('gx.ids.agents') || []; } catch (er) {}
    const who = this.ui.fuName || '', can = !b || who.trim().length > 0;
    const ln = (t, st) => e('div', { style: { font: "500 13px 'Inter',system-ui,sans-serif", color: C.ink, lineHeight: 1.45, ...st } }, t);
    const cust = j => (j.uid || '—') + ' · CID ' + j.cid + (j.name ? ' · ' + j.name : '') + (j.area ? ' · ' + j.area : '');
    const go = () => { if (can) this.fuAck(x.k, who); };
    return e('div', { key: 'fu', role: 'dialog', 'aria-label': 'Follow-up pelanggan berikutnya',
        style: { position: 'fixed', bottom: 44, left: '50%', transform: 'translateX(-50%)', width: 'min(560px, calc(100vw - 32px))', maxHeight: 'calc(100vh - 60px)', overflowY: 'auto', zIndex: 10001,
          background: C.white, border: '3px solid #D9483B', borderRadius: 6, boxShadow: '0 12px 40px rgba(0,0,0,0.28)', animation: 'gxFuFlash 1s ease-in-out infinite', overflow: 'hidden' } },
      e('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 12px', background: '#D9483B', color: C.white } },
        e('span', { style: { font: "700 12px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.1em' } }, b ? 'SEGERA FOLLOW-UP PELANGGAN BERIKUTNYA' : 'TEKNISI SUDAH CHECK-IN'),
        e('button', { type: 'button', 'aria-label': 'Tutup form', title: 'Tutup form (alert tetap ada di running text)', onClick: () => this.alertPick(null), style: { border: 0, background: 'none', color: '#FFFFFF', cursor: 'pointer', font: "700 15px 'Inter',system-ui,sans-serif", lineHeight: 1 } }, '×')),
      e('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px' } },
        ln([e('b', { key: 't' }, f.tn), ' sudah check-in di ', e('b', { key: 'w' }, a.wo), ' pukul ' + hm(f.ci) + '.']),
        ln(cust(a), { color: C.muted, fontSize: 12 }),
        b ? e('div', { style: { padding: '8px 10px', border: '1px solid #FEC84B', borderRadius: 4, background: 'var(--gx-acc-bg)', display: 'flex', flexDirection: 'column', gap: 4 } },
          ln(['Segera lakukan follow-up untuk pelanggan ', e('b', { key: 'b' }, b.wo), '.']),
          ln(cust(b), { fontSize: 12 }),
          ln(['Estimasi kedatangan teknisi: ', e('b', { key: 'e', style: { font: "700 15px 'JetBrains Mono',ui-monospace,monospace" } }, hm(f.from) + ' – ' + hm(f.to))])) :
          ln('Tidak ada pelanggan berikutnya yang perlu di-follow-up untuk team ini (semua sudah Confirmed, sudah berjalan, atau ini pekerjaan terakhir).', { color: C.muted }),
        b ? e('label', { style: { display: 'flex', flexDirection: 'column', gap: 3, font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink } }, 'Nama agent yang melakukan follow-up',
          e('input', { type: 'text', value: who, list: 'gx-fu-agents', maxLength: 40, autoFocus: true, placeholder: 'Ketik nama agent',
            onChange: ev => { this.ui.fuName = ev.target.value; this.onChange(); }, onKeyDown: ev => { if (ev.key === 'Enter') go(); },
            style: { padding: '6px 8px', border: '1px solid ' + C.line, borderRadius: 3, font: "500 13px 'Inter',system-ui,sans-serif", color: C.ink } }),
          e('datalist', { id: 'gx-fu-agents' }, ...names.map(n => e('option', { key: n, value: n })))) : null,
        e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } },
          e('button', { type: 'button', onClick: go, disabled: !can,
            style: { padding: '7px 14px', border: 0, borderRadius: 3, background: can ? '#D9483B' : 'var(--gx-sf2)', color: C.white, font: "600 13px 'Inter',system-ui,sans-serif", cursor: can ? 'pointer' : 'not-allowed' } },
            b ? 'Saya tangani · tutup alert' : 'OK, tutup'),
          b ? e('button', { type: 'button', onClick: () => this.locate(b), style: { padding: '6px 10px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, 'Lihat ' + b.wo) : null,
          b && !can ? e('span', { style: { font: SANS, color: C.bad } }, 'Isi nama agent untuk menutup alert.') : null)));
  }

  /* ---------- technician alarms (2026-11-24) ----------
     A team with WO left and time in its shift whose tracker:
       stop: stays in one place (within 150 m) longer than idleStop min, away from every WO and hub, while the team is not
             on a break, the planned lunch or a mass outage;
       hub:  stays at a hub (within idleHubM m) longer than idleHub min with at least idleHubLeft min of its shift left,
             after its day started (a WO checked in today, or 60 min after its shift start);
       long: is checked in at one of its WO longer than the planned duration + idleLong min.
     Raised once per stop (or per WO for "long"), shared by all screens through a record "~idle:<day>:<team>:<type>:<t>"
     in the WO records (meta), so every dispatcher screen rings the same pop-up until one dispatcher enters who called
     the team and what they said. An alarm whose cause ends (the tracker moves on, checks out, the shift ends) before
     anyone answers closes itself and stays in the day's history as "selesai sendiri". The stop time is measured by
     this screen from the tracker positions, so a screen opened later starts counting when it opens. */
  idleRecs(day) {
    const out = [], d = day || this.today(), name = this._ctx && this._ctx.name;
    Object.keys(this.st.meta).forEach(k => { const a = (this.st.meta[k] || {}).idle; if (k.startsWith('~idle:') && a && a.day === d && (!name || a.branch === name)) out.push({ k, a }); });
    return out.sort((x, y) => x.a.at - y.a.at);
  }
  idleCheck(P) {
    const cfg = this.st.cfg, L = this.devs(), J = this._J, day = this.today();
    if (this.readOnly || !L || !J || !P || P.date !== day || cfg.idleOn === false) return;
    const now = this.nowMin(), BS = this._BS || [], hubM = Math.max(50, +cfg.idleHubM || 300), R = Math.max(+cfg.ciM || 0, 100);
    const anc = this._dwell || (this._dwell = {}), recs = this.idleRecs(day), msgs = [];
    const allWo = [...P.teams.flat(), ...P.next].map(k => J.by.get(k)).filter(j => j && isFinite(j.lat));
    const openRec = (i, type) => recs.find(r => r.a.team === i && r.a.type === type && !r.a.ackAt && !r.a.endAt);
    const n = Math.min(P.teams.length, this.teamCount());
    for (let i = 0; i < n; i++) {
      const dv = this.trackerOf(i), ids = P.teams[i] || [];
      const left = ids.map(k => J.by.get(k)).filter(j => j && this.coOf(j) == null && (this.st.meta[j.key] || {}).stat !== 'checkout' && !(this.st.meta[j.key] || {}).cx);
      const end = this.tend(i), st0 = this.tstart(i);
      const usable = dv && dv.lat != null && dv.last && Date.now() - dv.last <= 20 * 60000 && !this.gpsJump(dv);
      const closeIf = (type, why) => { const r = openRec(i, type); if (r) { r.a.endAt = Date.now(); r.a.endWhy = why; msgs.push(this.tn(i) + ': alarm ' + IDLE_T[type] + ' selesai sendiri (' + why + ')'); } };
      if (!usable) { continue; }
      const key = this.devKey(dv);
      let A = anc[key];
      if (!A || this.metres(dv, A) > 150) { A = anc[key] = { lat: dv.lat, lng: dv.lng, since: Date.now() }; }
      const dwell = (Date.now() - A.since) / 60000;
      const onShift = now >= st0 && now < end;
      // long: checked in far past the planned duration
      const ciJ = left.find(j => this.ciOf(j) != null);
      if (ciJ && onShift) {
        const over = now - this.ciOf(ciJ) - this.dur(ciJ);
        if (over > (+cfg.idleLong || 60)) { if (!recs.some(r => r.a.team === i && r.a.type === 'long' && r.a.wo === ciJ.wo)) this.idleRaise(P, i, 'long', dv, { wo: ciJ.wo, woKey: ciJ.key, ci: this.ciOf(ciJ), dur: this.dur(ciJ), left: left.length }, msgs); }
      } else closeIf('long', ciJ ? 'shift selesai' : 'sudah check-out');
      if (!left.length || !onShift) { closeIf('stop', !left.length ? 'tidak ada WO tersisa' : 'shift selesai'); closeIf('hub', !left.length ? 'tidak ada WO tersisa' : 'shift selesai'); continue; }
      const hub = BS.find(b => b && isFinite(b.lat) && this.metres(dv, b) <= hubM);
      const atWo = allWo.some(j => this.metres(dv, j) <= R);
      // hub
      const started = ids.some(k => { const j = J.by.get(k); return j && this.ciOf(j) != null; }) || now >= st0 + 60;
      if (hub && started && end - now >= (+cfg.idleHubLeft || 0) && dwell >= (+cfg.idleHub || 20)) {
        if (!recs.some(r => r.a.team === i && r.a.type === 'hub' && r.a.since === A.since)) this.idleRaise(P, i, 'hub', dv, { since: A.since, place: hub.name || 'hub', left: left.length }, msgs);
      } else if (!hub) closeIf('hub', 'sudah meninggalkan ' + 'hub');
      // stop
      const busy = this.massOf(P, i) || this.baseEv(P, i).some(x => x.type === 'break' && now >= x.at && now < x.end);
      if (!hub && !atWo && !ciJ && !busy && end - now >= 30 && dwell >= (+cfg.idleStop || 30)) {
        if (!recs.some(r => r.a.team === i && r.a.type === 'stop' && r.a.since === A.since)) this.idleRaise(P, i, 'stop', dv, { since: A.since, left: left.length }, msgs);
      } else {
        const r = openRec(i, 'stop');
        if (r && (this.metres(dv, r.a) > 150 || atWo || ciJ)) closeIf('stop', atWo || ciJ ? 'sudah di lokasi WO' : 'sudah bergerak lagi');
      }
    }
    if (msgs.length) this.changed('Alarm teknisi: ' + msgs.join('; ') + '.');
  }
  idleRaise(P, i, type, dv, x, msgs) {
    const J = this._J, nx = (P.teams[i] || []).map(k => J.by.get(k)).find(j => j && this.coOf(j) == null && this.ciOf(j) == null && !(this.st.meta[j.key] || {}).cx);
    const at = Date.now(), k = '~idle:' + this.today() + ':' + i + ':' + type + ':' + (x.since || x.woKey || at);
    this.st.meta[k] = { conf: 'none', stat: 'none', aging: [], idle: { day: this.today(), branch: this._ctx.name, team: i, tn: this.tn(i), type, at, since: x.since || null, lat: dv.lat, lng: dv.lng,
      dev: dv.name, place: x.place || null, wo: x.wo || null, ci: x.ci != null ? x.ci : null, dur: x.dur || null, onSite: x.ci != null ? Math.round(this.nowMin() - x.ci) : null, left: x.left || 0, next: nx ? nx.wo : null, shiftEnd: this.tend(i),
      ackAt: null, agent: null, reason: null, note: null, by: null, endAt: null, endWhy: null } };
    msgs.push(this.tn(i) + ': ' + this.idleText(this.st.meta[k].idle));
  }
  idleText(a) {
    const ref = a.ackAt || a.endAt || Date.now(), mins = t => Math.max(1, Math.round((ref - t) / 60000));   // frozen once handled
    if (a.type === 'long') return 'sudah ' + Math.round((a.onSite || 0) + (ref - a.at) / 60000) + ' menit di ' + a.wo + ' (rencana ' + a.dur + ' menit), belum check-out';
    if (a.type === 'hub') return 'di ' + (a.place || 'kantor') + ' sejak ' + hm((t => t.getHours() * 60 + t.getMinutes())(new Date(a.since))) + ' (' + mins(a.since) + ' menit) padahal masih ada ' + a.left + ' WO';
    return 'berhenti di luar lokasi WO sejak ' + hm((t => t.getHours() * 60 + t.getMinutes())(new Date(a.since))) + ' (' + mins(a.since) + ' menit), masih ada ' + a.left + ' WO';
  }
  // Who answers technician alarms: dispatchers and admins, and FO Maintenance (role team) unless the admin turned it off.
  canIdle() { return !this.readOnly || !!(this.teamEdit && this.api && this.api.idle && this.st.cfg.idleTeam !== false); }
  idleOpen() { return this.canIdle() ? this.idleRecs().filter(r => !r.a.ackAt && !r.a.endAt) : []; }
  idleAck(k, agent, reason, note) {
    const r = (this.st.meta[k] || {}).idle; if (!r || r.ackAt) return;
    const who = String(agent || '').replace(/\s+/g, ' ').trim().slice(0, 40), why = String(reason || '').trim(); if (!who || !why) return;
    if (this.readOnly) return this.idleAckRemote(k, r, who, why, note);
    Object.assign(r, { agent: who, reason: why, note: String(note || '').trim().slice(0, 200) || null, by: this.user || '', ackAt: Date.now() });
    let L = []; try { L = store.load('gx.ids.agents') || []; } catch (e) {}
    store.save('gx.ids.agents', [who, ...L.filter(x => x !== who)].slice(0, 12));
    this.ui.idName = ''; this.ui.idWhy = ''; this.ui.idNote = ''; this.ui.alertSel = null;
    this.changed('Alarm ' + r.tn + ' (' + IDLE_T[r.type] + ') ditangani ' + who + ': ' + why + (r.note ? ' — ' + r.note : '') + '.');
  }
  // FO Maintenance: the alarm record alone goes to the proxy (action idsidle); the rest of the plan is never sent.
  idleAckRemote(k, r, who, why, note) {
    const sh = this.sh, nt = String(note || '').trim().slice(0, 200) || null;
    Object.assign(r, { agent: who, reason: why, note: nt, by: this.user || '', ackAt: Date.now() });
    let L = []; try { L = store.load('gx.ids.agents') || []; } catch (e) {}
    store.save('gx.ids.agents', [who, ...L.filter(x => x !== who)].slice(0, 12));
    this.ui.idName = ''; this.ui.idWhy = ''; this.ui.idNote = ''; this.ui.alertSel = null; this._teamBusy = (this._teamBusy || 0) + 1; this.onChange();
    const msg = 'Alarm ' + r.tn + ' (' + IDLE_T[r.type] + ') ditangani ' + who + ': ' + why + (nt ? ' — ' + nt : '');
    this.api.idle({ type: this.type, k, agent: who, reason: why, note: nt, msg })
      .then(out => { if (out && out.ids) this.shApply(out.ids); sh.msg = { at: Date.now(), text: 'Tersimpan: ' + msg }; })
      .catch(err => { r.ackAt = null; r.agent = null; r.reason = null; r.note = null; r.by = null; sh.msg = { at: Date.now(), text: 'Alarm belum tersimpan: ' + ((err && err.message) || err) }; if (err && err.ids) this.shApply(err.ids); else this.shPoll(true); })
      .finally(() => { this._teamBusy = Math.max(0, (this._teamBusy || 0) - 1); this.onChange(); });
  }
  idlePopup(e) {
    if (!this.canIdle()) return null;
    const L = this.idleOpen(), x = L.find(q => q.k === this.ui.alertSel); if (!x) return null;
    const a = x.a;
    let names = []; try { names = store.load('gx.ids.agents') || []; } catch (er) {}
    const who = this.ui.idName || '', why = this.ui.idWhy || '', note = this.ui.idNote || '', can = who.trim() && why && (why !== 'Lainnya' || note.trim());
    const ln = (t, st) => e('div', { style: { font: "500 13px 'Inter',system-ui,sans-serif", color: C.ink, lineHeight: 1.45, ...st } }, t);
    const inp = { padding: '6px 8px', border: '1px solid ' + C.line, borderRadius: 3, font: "500 13px 'Inter',system-ui,sans-serif", color: C.ink, background: C.white };
    const go = () => { if (can) this.idleAck(x.k, who, why, note); };
    const map = 'https://www.google.com/maps?q=' + a.lat + ',' + a.lng;
    return e('div', { key: 'idle', role: 'dialog', 'aria-label': 'Alarm teknisi',
        style: { position: 'fixed', bottom: 44, left: '50%', transform: 'translateX(-50%)', width: 'min(580px, calc(100vw - 32px))', maxHeight: 'calc(100vh - 60px)', zIndex: 10001,
          background: C.white, border: '3px solid #D9483B', borderRadius: 6, boxShadow: '0 12px 40px rgba(0,0,0,0.28)', animation: 'gxFuFlash 1s ease-in-out infinite', overflow: 'hidden' } },
      e('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 12px', background: '#D9483B', color: C.white } },
        e('span', { style: { font: "700 12px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.1em' } }, 'ALARM TEKNISI · ' + IDLE_T[a.type].toUpperCase()),
        e('button', { type: 'button', 'aria-label': 'Tutup form', title: 'Tutup form (alert tetap ada di running text)', onClick: () => this.alertPick(null), style: { border: 0, background: 'none', color: '#FFFFFF', cursor: 'pointer', font: "700 15px 'Inter',system-ui,sans-serif", lineHeight: 1 } }, '×')),
      e('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px' } },
        ln([e('b', { key: 't' }, a.tn), ' ' + this.idleText(a) + '.']),
        ln('Tracker ' + a.dev + ' · sisa shift sampai ' + hm(a.shiftEnd) + (a.next ? ' · WO berikutnya ' + a.next : ''), { color: C.muted, fontSize: 12 }),
        e('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
          e('a', { href: map, target: '_blank', rel: 'noopener', style: { font: SANS, color: C.ink } }, 'Lihat posisi di Google Maps')),
        ln('Hubungi team ini, lalu catat hasilnya:', { fontWeight: 600, fontSize: 12 }),
        e('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 } },
          e('input', { type: 'text', value: who, list: 'gx-fu-agents', maxLength: 40, placeholder: 'Nama agent yang menghubungi', onChange: ev => { this.ui.idName = ev.target.value; this.onChange(); }, style: inp }),
          e('select', { value: why, onChange: ev => { this.ui.idWhy = ev.target.value; this.onChange(); }, style: inp },
            ...['', ...IDLE_REASONS].map(r => e('option', { key: r || '0', value: r }, r || 'Hasil konfirmasi…')))),
        e('datalist', { id: 'gx-fu-agents' }, ...names.map(n => e('option', { key: n, value: n }))),
        e('input', { type: 'text', value: note, maxLength: 200, placeholder: why === 'Lainnya' ? 'Wajib: jelaskan alasannya' : 'Catatan (opsional)', onChange: ev => { this.ui.idNote = ev.target.value; this.onChange(); }, onKeyDown: ev => { if (ev.key === 'Enter') go(); }, style: inp }),
        e('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          e('button', { type: 'button', onClick: go, disabled: !can, style: { padding: '7px 14px', border: 0, borderRadius: 3, background: can ? '#D9483B' : 'var(--gx-sf2)', color: C.white, font: "600 13px 'Inter',system-ui,sans-serif", cursor: can ? 'pointer' : 'not-allowed' } }, 'Simpan · tutup alarm'),
          !can ? e('span', { style: { font: SANS, color: C.bad } }, 'Isi nama agent dan hasil konfirmasi.') : null)));
  }
  // The day's alarm history under the board: every alarm, who handled it and what the team said.
  idleBox(e) {
    const L = this.idleRecs(); if (!L.length) return null;
    const open = !!this.ui.idleHist, nOpen = L.filter(r => !r.a.ackAt && !r.a.endAt).length;
    const t = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    return e('div', { key: 'idlebox', style: { border: '1px solid ' + C.line, borderRadius: 4, background: C.white, padding: '6px 12px' } },
      e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: nOpen ? C.bad : C.ink } }, 'ALARM TEKNISI HARI INI · ' + L.length + (nOpen ? ' (' + nOpen + ' belum ditangani)' : '')),
        e('button', { type: 'button', onClick: () => { this.ui.idleHist = !open; this.onChange(); }, style: { padding: '3px 9px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, font: SANS, cursor: 'pointer' } }, open ? 'Sembunyikan' : 'Lihat riwayat')),
      open ? e('div', { style: { marginTop: 4 } }, ...L.slice().reverse().map(({ k, a }) => e('div', { key: k, style: { display: 'flex', flexWrap: 'wrap', gap: '2px 10px', padding: '5px 0', borderTop: '1px solid ' + C.soft, font: SANS, color: C.text } },
        e('span', { style: { font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, minWidth: 44 } }, t(a.at)),
        e('span', { style: { fontWeight: 600, color: C.ink, minWidth: 130 } }, a.tn),
        e('span', { style: { minWidth: 110, color: C.bad } }, IDLE_T[a.type]),
        e('span', { style: { flex: '1 1 260px' } }, this.idleText(a)),
        e('span', { style: { color: a.ackAt ? C.good : a.endAt ? C.muted : C.bad, flex: '1 1 220px' } },
          a.ackAt ? t(a.ackAt) + ' · ' + a.agent + ': ' + a.reason + (a.note ? ' — ' + a.note : '') : a.endAt ? t(a.endAt) + ' · selesai sendiri (' + a.endWhy + ')' : 'belum ditangani')))) : null);
  }

  /* ---------- what this screen shows on the map (per screen, not shared) ---------- */
  loadHidden() {
    const v = store.load('gx.ids.' + this.type + '.view') || {};
    this.ui.hidden = new Set(Array.isArray(v.teams) ? v.teams : []); this.ui.hideNext = !!v.next; this.ui.hideTech = !!v.tech; this.ui.mapOpen = !!v.open;
    this.ui.info = store.load('gx.ids.info') === true;
    this.ui.layout = store.load('gx.ids.layout') === 'list' ? 'list' : 'board';
  }
  setLayout(v) { this.ui.layout = v; store.save('gx.ids.layout', v); this.ui.drag = null; this.ui.drop = null; this.onChange(); }
  saveHidden() {
    store.save('gx.ids.' + this.type + '.view', { teams: [...this.ui.hidden], next: this.ui.hideNext, tech: this.ui.hideTech, open: !!this.ui.mapOpen });
    this._layer = null; this.ver++; this.onChange();
  }
  toggleTeam(n) { if (this.ui.hidden.has(n)) this.ui.hidden.delete(n); else this.ui.hidden.add(n); this.saveHidden(); }
  // The team a live Traccar device belongs to: the crew App ID equals the device identifier (or its Traccar id),
  // or the device name equals the team name.
  teamOfDevice(d) {
    if (d.src === 'gxone') { const t = this.techMap(this.teamCount()).find(d.name, d.uniqueId); return t == null ? -1 : t; }
    const uid = String(d.uniqueId == null ? '' : d.uniqueId).trim(), nm = String(d.name || '').trim().toLowerCase();
    const n = this.teamCount();
    // The assigned identifier wins over a device name that happens to equal a team name.
    for (let i = 0; i < n; i++) { const app = String(this.crew(i).app || '').trim(); if (app && (app === uid || app === String(d.id))) return i; }
    for (let i = 0; i < n; i++) if (nm && this.tn(i).toLowerCase() === nm) return i;
    return -1;
  }
  devKey(d) { return String(d.uniqueId == null || d.uniqueId === '' ? d.id : d.uniqueId).trim(); }
  // Working area of a team (2026-11-19): the area with the most WO in its route today (customer area, "Kelurahan" /
  // "Desa" left out). Ties go to the area of the earliest stop.
  areaName(a) { return String(a || '').trim().replace(/^(kelurahan|kel\.|desa|ds\.|kecamatan|kec\.)\s+/i, '').trim(); }
  workArea(P, n) {
    const ids = (P && P.teams && P.teams[n]) || [], J = this._J; if (!J || !ids.length) return null;
    const cnt = new Map();
    ids.forEach((k, pos) => { const j = J.by.get(k); const a = j && this.areaName(j.area); if (!a) return; const c = cnt.get(a) || { n: 0, pos }; c.n++; cnt.set(a, c); });
    if (!cnt.size) return null;
    const L = [...cnt.entries()].sort((x, y) => y[1].n - x[1].n || x[1].pos - y[1].pos);
    return { name: L[0][0], n: L[0][1].n, total: ids.length, others: L.slice(1).map(([a, c]) => a + ' ' + c.n) };
  }
  // Live technicians for the IDS map: hidden teams and the "Live technicians" switch apply. Only technicians of this work-order
  // type and branch (2026-12-01): the trackers of its teams, and technicians GX One gave one of its WO for today.
  mapDevices(list) {
    const x = this._ctx || {}, P = x.P, J = this._Jt || this._J;
    if (this.ui.hideTech || (P && P.day)) return [];
    const demo = !this.devs(), ids = new Set(), names = new Set(), put = l => { if (l.id) ids.add(l.id); else if (l.name) names.add(techKey(l.name)); };
    if (!demo && (!P || !J)) return [];
    if (!demo) J.list.forEach(j => {
      if (!this.techFor(P, j)) return;
      put({ name: j.tech, id: String(j.techId || '').trim().toLowerCase() });
      String(j.mates || '').split(',').forEach(y => { if (y.trim() && y.trim() !== '-') put(linkOf(y)); });
    });
    const gets = d => ids.has(String(d.uniqueId || '').trim().toLowerCase()) || names.has(techKey(d.name));
    const works = t => t < P.teams.length && (P.teams[t].length > 0 || !((P.tx || [])[t] || {}).auto);
    return (list || []).map(d => ({ d, t: this.teamOfDevice(d) }))
      .filter(v => (demo || (v.t >= 0 && works(v.t)) || (d => d.src === 'gxone' && gets(d))(v.d)) && (v.t < 0 || !this.ui.hidden.has(v.t)))
      .map(v => v.t < 0 ? v.d : { ...v.d, team: v.t, tag: this.tn(v.t), fill: this.pal[v.t % this.pal.length], alarm: this.alarmOf(v.t, v.d) });
  }
  // An open technician alarm of team t (2026-12-04): red siren on the map until its cause ends. Not for an offline tracker.
  alarmOf(t, d) {
    if (!d || d.state === 'offline' || t < 0) return null;
    const a = this.idleRecs(this.today()).map(r => r.a).filter(a => a.team === t && !a.endAt && (a.type === 'stop' || a.type === 'long' || a.type === 'hub')).pop();
    return a ? this.tn(t) + ': ' + (IDLE_T[a.type] || a.type) + (a.ackAt ? ' (sudah ditangani)' : '') : null;
  }

  /* ---------- shared plan (Apps Script) ----------
     The plan is split into parts: 'cfg' (settings shared by everyone), 'plan:<branch>' and 'meta:<WO>' (confirmation,
     technician status, aging). sh.snap holds the JSON of each part as last agreed with the server, sh.revs its server
     revision. A part whose JSON differs from its snapshot is an unsent change. Changes are sent with the revision they
     were made on; the server refuses a part that someone else changed in the meantime (a conflict), and this screen then
     shows their version. Every screen polls for changes every few seconds. */
  shInit() { this.sh = { on: false, ready: false, unsupported: false, rev: null, revs: {}, snap: {}, logSent: new Set(), busy: false, dirty: false, err: null, msg: null, at: 0, by: '', lastOk: 0 }; }
  sharedCfg(c) { const o = { ...c }; LOCAL_CFG.forEach(k => { delete o[k]; }); return o; }
  // One canonical text for the shared settings: defaults filled in, per-screen keys removed, keys sorted. Local and server
  // settings are compared in this form, so key order or a default added in a newer version never counts as a change
  // (that made screens re-send the settings every 10 s and overwrite each other's saves).
  cfgJson(v) {
    if (!v) return null;
    const full = this.sharedCfg({ ...DEF, ...v, dur: { ...DEF.dur, ...(v.dur || {}) }, bases: { ...(v.bases || {}) } });
    const sort = o => Array.isArray(o) ? o.map(sort) : o && typeof o === 'object' ? Object.keys(o).sort().reduce((a, k) => { if (o[k] !== undefined) a[k] = sort(o[k]); return a; }, {}) : o;
    return JSON.stringify(sort(full));
  }
  localParts() {
    const out = { cfg: this.cfgJson(this.st.cfg) };
    Object.keys(this.st.plans).forEach(n => { out['plan:' + n] = JSON.stringify(this.st.plans[n]); });
    Object.keys(this.st.meta).forEach(k => { out['meta:' + k] = JSON.stringify(this.st.meta[k]); });
    return out;
  }
  serverParts(ids) {
    const out = {};
    if (ids.cfg) out.cfg = this.cfgJson(ids.cfg);
    Object.keys(ids.plans || {}).forEach(n => { out['plan:' + n] = JSON.stringify(ids.plans[n]); });
    Object.keys(ids.meta || {}).forEach(k => { out['meta:' + k] = JSON.stringify(ids.meta[k]); });
    return out;
  }
  hasUnsent() {
    const cur = this.localParts(), sn = this.sh.snap;
    if (Object.keys(cur).some(id => cur[id] !== sn[id]) || Object.keys(sn).some(id => !(id in cur) && id !== 'cfg')) return true;
    return this.st.log.some(e => e.id && !this.sh.logSent.has(e.id));
  }
  setPart(id, json) {
    const v = json == null ? null : JSON.parse(json);
    if (id === 'cfg') {
      if (!v) return;
      const keep = {}; LOCAL_CFG.forEach(k => { if (k in this.st.cfg) keep[k] = this.st.cfg[k]; });
      this.st.cfg = { ...DEF, ...v, dur: { ...DEF.dur, ...(v.dur || {}) }, bases: { ...(v.bases || {}) }, ...keep };
    } else if (id.startsWith('plan:')) { const n = id.slice(5); if (v) this.st.plans[n] = v; else delete this.st.plans[n]; }
    else if (id.startsWith('meta:')) { const k = id.slice(5); if (v) this.st.meta[k] = v; else delete this.st.meta[k]; }
  }
  mergeLog(server) {
    const sh = this.sh, ids = new Set((server || []).map(e => e.id));
    (server || []).forEach(e => sh.logSent.add(e.id));
    const mine = this.st.log.filter(e => e.id && !ids.has(e.id) && !sh.logSent.has(e.id));
    this.st.log = mine.concat(server || []).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 200);
  }
  afterSync(ids) {
    const sh = this.sh;
    sh.rev = ids.rev || 0; sh.at = ids.at || 0; sh.by = ids.by || ''; sh.lastOk = Date.now(); sh.err = null;
    this._jobs = null; this._need = null; this._zone = null; this._zf = null; this._layer = null;
    store.save(this.LS, this.st); this.ver++;
  }
  // First contact: the server plan replaces whatever this browser had (an empty server is seeded from this browser).
  shTakeAll(ids) {
    const sh = this.sh, srv = this.serverParts(ids);
    this.st.plans = {}; this.st.meta = {};
    Object.keys(srv).forEach(id => this.setPart(id, srv[id]));
    sh.snap = { ...srv }; sh.revs = { ...(ids.revs || {}) };
    this.st.log = []; this.mergeLog(ids.log);
    this.afterSync(ids);
  }
  // Merge a newer server plan. sent = the parts this screen just sent (JSON), conflicts = parts the server refused.
  shApply(ids, sent, conflicts, ops) {
    const sh = this.sh, cur = this.localParts(), srv = this.serverParts(ids), cf = new Set(conflicts || []), lost = [];
    const all = new Set([...Object.keys(srv), ...Object.keys(cur), ...Object.keys(sh.snap)]);
    all.forEach(id => {
      const local = cur[id] ?? null, server = srv[id] ?? null, rev = (ids.revs || {})[id] || 0, wasSent = !!sent && Object.prototype.hasOwnProperty.call(sent, id);
      if (wasSent && !cf.has(id)) {
        if (local !== sent[id]) { sh.snap[id] = sent[id] ?? undefined; if (sent[id] == null) delete sh.snap[id]; sh.revs[id] = rev; return; } // edited again since: keep it
      } else if (!wasSent && !this.readOnly && local !== (sh.snap[id] ?? null)) return; // a local change not sent yet: keep it
      if (cf.has(id) && local !== server) lost.push(id);
      if (id === 'cfg' && server == null) return;
      this.setPart(id, server);
      if (server == null) { delete sh.snap[id]; if (rev) sh.revs[id] = rev; else delete sh.revs[id]; } else { sh.snap[id] = server; sh.revs[id] = rev; }
    });
    this.mergeLog(ids.log);
    this.afterSync(ids);
    const replayable = new Set((ops || []).map(o => 'plan:' + o.plan));
    // Automatic work two screens did at the same moment (tomorrow's plan, the change of day): the first one counts, silently.
    const quiet = Date.now() - (this._rolledAt || 0) < 90000, shown = lost.filter(id => !replayable.has(id) && !(quiet && id !== 'cfg') && !(/^plan:.*@/.test(id) && Date.now() - (this._npEdit || 0) > 15000));
    if (shown.length) {
      const what = shown.map(id => id === 'cfg' ? 'the settings' : id.startsWith('plan:') ? 'the ' + id.slice(5).replace('@', ' ') + ' plan' : 'work order ' + id.slice(5));
      sh.msg = { at: Date.now(), text: (ids.by ? ids.by : 'Someone') + ' changed ' + [...new Set(what)].join(', ') + ' at the same time. Their version is shown; redo your change if it is still needed.' };
    }
    return lost;
  }
  // Re-apply this screen's card moves on top of the plan someone else just saved.
  replay(ops, lost) {
    const J = this._Jt || this._J, done = [], skipped = [];
    this._replaying = true;
    try {
      ops.forEach(o => {
        if (lost.indexOf('plan:' + o.plan) === -1) return;
        const P = this.st.plans[o.plan], j = J && J.by.get(o.key);
        if (!P || !j || this.locked(j) || (o.dest !== 'next' && !P.teams[o.dest])) { skipped.push(o.key); return; }
        const list = (o.dest === 'next' ? P.next : P.teams[o.dest]).filter(k => k !== o.key);
        let idx = o.before ? list.indexOf(o.before) : list.length;
        if (idx < 0) idx = o.idx == null ? list.length : Math.min(o.idx, list.length);
        this._rpKey = o.plan; this.move(P, o.key, o.dest, idx, (j.wo || o.key) + ' move re-applied after a simultaneous change by ' + (this.sh.by || 'someone') + '.');
        done.push(o.key);
      });
    } finally { this._replaying = false; this._rpKey = null; }
    if (skipped.length) this.sh.msg = { at: Date.now(), text: (this.sh.by || 'Someone') + ' changed the plan at the same time. ' + skipped.length + ' of your moves could not be re-applied (job started or gone); check the board.' };
    else if (done.length) this.sh.msg = { at: Date.now(), text: 'Merged with ' + (this.sh.by || 'someone') + '\u2019s change made at the same time; your ' + (done.length === 1 ? 'move was' : done.length + ' moves were') + ' re-applied.' };
  }
  shPush() {
    const sh = this.sh;
    if (!this.api || !sh.on || this.readOnly) return;
    if (sh.busy) { sh.dirty = true; return; }
    if (this._heldIds && this._waitAt && Date.now() - this._waitAt < 20000) return;      // sent right after the waiting plan is in
    const cur = this.localParts(), parts = {}, base = {}, sent = {};
    new Set([...Object.keys(cur), ...Object.keys(sh.snap)]).forEach(id => {
      const l = cur[id] ?? null;
      if (l === (sh.snap[id] ?? null) || (id === 'cfg' && l == null)) return;
      parts[id] = l == null ? null : JSON.parse(l); base[id] = sh.revs[id] || 0; sent[id] = l;
    });
    const log = this.st.log.filter(e => e.id && !sh.logSent.has(e.id)).map(e => ({ id: e.id, at: e.at, t: e.t, msg: e.msg }));
    if (!Object.keys(parts).length && !log.length) return;
    sh.busy = true; sh.dirty = false;
    const ops = (sh.ops || []).splice(0);
    this.api.post({ type: this.type, base, parts, log }).then(out => {
      log.forEach(e => sh.logSent.add(e.id));
      const lost = this.shApply(out.ids, sent, out.conflicts, ops);
      if (lost.length) this.replay(ops, lost);
    }).catch(err => { sh.err = err.message || String(err); sh.dirty = true; sh.ops = ops.concat(sh.ops || []); })
      .finally(() => { sh.busy = false; this.onChange(); if (sh.dirty) { clearTimeout(this._pushT); this._pushT = setTimeout(() => this.shPush(), sh.err ? 8000 : 50); } });
  }
  // A card is being dragged (at most 20 s: a drag whose card was removed never reports its end).
  dragging() { const k = this.ui.drag || null; if (k !== this._dragK) { this._dragK = k; this._dragAt = Date.now(); } return !!k && Date.now() - this._dragAt < 20000; }
  // Another screen planned with newer work orders than this one holds: that plan is shown once this screen has them too,
  // instead of a board with gaps. At most 20 s.
  waitData(ids) {
    const x = this._ctx, J = this._Jt || this._J, host = this._host, N = x && (ids.plans || {})[x.name], O = x && this.st.plans[x.name];
    const need = () => {
      if (this.readOnly || !this.active || !host || !host.idsBehind || !J || !O || !N || N.date !== O.date || !Array.isArray(N.teams) || !Array.isArray(N.next) || !x.m || x.m.woSrc !== 'api' || !((N.dataAt || 0) > (this.dataAt || 0))) return false;
      const known = new Set([...N.teams.flat(), ...N.next]), cx = k => !!(((ids.meta || {})[k] || this.st.meta[k] || {}).cx);
      return [...known].some(k => !J.by.has(k) && !cx(k)) || J.list.some(j => !known.has(j.key) && !(N.gone || {})[j.key]);
    };
    if (!need()) return false;
    if (!this._waitAt) this._waitAt = Date.now();
    if (Date.now() - this._waitAt > 20000) return false;
    host.idsBehind();
    clearTimeout(this._waitT); this._waitT = setTimeout(() => this.waitDone(), 3100);
    return true;
  }
  // Changes made on this screen while the plan was waiting are put on top of it: events (break, problem, outage), names and
  // technicians, and card moves. Anything else that changed the routes is reported, as with two changes at the same moment.
  applyHeld(ids) {
    const sh = this.sh, name = this._ctx && this._ctx.name, id = 'plan:' + name, local = this.localParts()[id], base = sh.snap[id], S = (ids.plans || {})[name];
    if (!S || !local || !base || local === base) return this.shApply(ids);
    const L = JSON.parse(local), B = JSON.parse(base), J = x => JSON.stringify(x === undefined ? null : x), ops = sh.ops || [], mine = ops.filter(o => o.plan === name);
    sh.ops = ops.filter(o => o.plan !== name); sh.snap[id] = local;
    this.shApply(ids);
    const P = this.st.plans[name], same = Array.isArray(P.teams) && P.teams.length === L.teams.length; let put = false;
    ['ev', 'nm', 'tx', 'reb'].forEach(k => { if (J(L[k]) === J(B[k])) return; if (J(S[k]) === J(B[k]) && (same || k === 'reb')) { P[k] = L[k]; put = true; } else if (J(S[k]) !== J(L[k])) put = put || null; });
    if (this._ctx && !this._ctx.P.day) this._ctx.P = P;
    if (put) this.save();
    if (mine.length) this.replay(mine, [id]);
    else if (put === null || J([L.teams, L.next]) !== J([B.teams, B.next])) sh.msg = { at: Date.now(), text: (ids.by || 'Someone') + ' changed the ' + name + ' plan at the same time. Their version is shown; redo your change if it is still needed.' };
  }
  // Newer work orders are about to be shown: the waiting plan goes in first, so this screen does not place them itself.
  takeHeld(at) {
    const h = this._heldIds, N = h && this._ctx && (h.plans || {})[this._ctx.name];
    if (!h || (N && (N.dataAt || 0) > at)) return;
    this._heldIds = null; this._waitAt = 0; clearTimeout(this._waitT);
    if (!this.sh.busy && (h.rev || 0) > (this.sh.rev || 0)) { this.applyHeld(h); setTimeout(() => this.shPoll(true), 0); }
  }
  waitDone() { if (this._waitAt) { clearTimeout(this._waitT); this.shPoll(true); } }
  shPoll(force) {
    const sh = this.sh;
    if (!this.api || sh.busy || sh.unsupported) return;
    if (!force && (!this.active || (typeof document !== 'undefined' && document.visibilityState === 'hidden'))) return;
    if (this._polling) return;
    this._polling = true;
    const before = [sh.rev, sh.err, sh.on, sh.ready, sh.busy, sh.unsupported].join('|');
    this.api.get(this.type, sh.rev).then(ids => {
      if (!ids) { sh.unsupported = true; sh.ready = true; return; }
      const first = sh.rev === null;
      sh.on = true; sh.ready = true;
      if (first) { if ((ids.rev || 0) === 0) { sh.rev = 0; sh.lastOk = Date.now(); this.shPush(); } else this.shTakeAll(ids); }
      else if (!ids.same) { if (this.dragging() || this.waitData(ids)) { sh.lastOk = Date.now(); this._heldIds = this._waitAt ? ids : null; return; } const w = this._waitAt; this._heldIds = null; this._waitAt = 0; if (w) this.applyHeld(ids); else this.shApply(ids); }
      else { sh.lastOk = Date.now(); sh.err = null; }
      if (!sh.busy && this.hasUnsent()) this.shPush();
    }).catch(err => { sh.err = err.message || String(err); sh.ready = true; })
      .finally(() => { this._polling = false; if ([sh.rev, sh.err, sh.on, sh.ready, sh.busy, sh.unsupported].join('|') !== before || this.hasUnsent()) this.onChange(); });   // 2026-12-18: no full redraw for an unchanged plan
  }
  syncText() {
    const sh = this.sh;
    if (!this.api) return null;
    if (sh.unsupported) return ['warn', 'This plan is saved in this browser only. Update the Apps Script proxy (ROLE_SETUP.md, step 1) to share it.'];
    if (!sh.on) return sh.err ? ['bad', 'Shared plan not reachable: ' + sh.err + '. Changes stay on this screen until it is back.'] : ['muted', 'Connecting to the shared plan…'];
    const t = sh.at ? new Date(sh.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
    if (sh.err) return ['bad', 'Shared plan offline (' + sh.err + '). Your changes are kept and will be sent when it is back.'];
    if (this.readOnly) return ['good', (this.teamEdit ? 'View only, nama & teknisi team bisa diubah' + (this._teamBusy ? ' · menyimpan…' : '') : 'View only') + ' · shared plan · last change ' + (t || '—') + (sh.by ? ' by ' + sh.by : '') + ' · updates every 10 s'];
    if (sh.busy || this.hasUnsent()) return ['muted', 'Shared plan · saving…'];
    return ['good', 'Shared plan · everyone sees the same board · last change ' + (t || '—') + (sh.by ? ' by ' + sh.by : '')];
  }

  /* ---------- jobs from the map data ---------- */
  branchIdx(m, hostBi) {
    if (hostBi >= 0) return hostBi;
    const want = this.st.cfg.branch;
    let bi = want ? m.branches.indexOf(want) : -1;
    if (bi < 0) bi = m.branches.findIndex(b => /bali/i.test(b));
    if (bi < 0) bi = 0;
    return bi;
  }
  // Latest work order of this type per CID (by timestamp); kept only while that latest order is still open or in progress.
  jobs(m, bi) {
    const cfg = this.st.cfg, ST = m[this.TY.st], INFO = m[this.TY.info];
    // Cancelled WO (meta.cx) are left out of every list: no team, no H+1, no map pin, no ETA. They stay aside in J.cx so
    // a dispatcher can restore one, until the WO is closed in the source data.
    const cxKeys = Object.keys(this.st.meta).filter(k => this.st.meta[k] && this.st.meta[k].cx).sort().join(',');
    const fKeys = Object.keys(this.st.meta).filter(k => this.st.meta[k] && this.st.meta[k].force).sort().join(',');
    // Live data: a WO finished today (Closed, or Checked Out in the technician app) stays in its team's route until the end
    // of the day, because the ETA of the next stop starts from where and when this one ended.
    const finP = m.woFin && this.st.plans[m.branches[bi]], finK = finP && finP.date === this.today() && Array.isArray(finP.teams) ? finP.teams.flat().filter(k => m.woFin.has(k)) : [];
    // 2026-12-08: a WO finished today in GX One by a technician linked to a team joins that team's list even when it was
    // never in the plan (assigned directly in GX One). Its drive and work time count like any other finished job.
    const finT = [];
    if (finK && finP && finP.date === this.today() && Array.isArray(finP.teams) && finP.teams.length) {
      const tm = this.techMap(finP.teams.length, finP), day = this.today(), inK = new Set(finK);
      m.woFin.forEach((w, k) => { if (!inK.has(k) && String(k).slice(0, 3) === this.type && w.tech && w.fin && ymd(new Date(w.fin)) === day && tm.find(w.tech, w.techId) != null) finT.push(k); });
    }
    const sig = [bi, cfg.maxAge, cfg.blocked, cfg.prog, cfg.gridKm, JSON.stringify(cfg.jobTypes || null), cxKeys, fKeys, finK.join(','), finT.join(','), m.woCx ? m.woCx.size : 0, m.woSt ? m.woSt.size : 0, m.woOpen ? m.woOpen[this.type].size : 0, finP && finP.js ? Object.keys(finP.js).length : 0, finP && finP.teams ? finP.teams.flat().length : 0].join('|');
    if (this._jobs && this._jobs.m === m && this._jobs.sig === sig) return this._jobs.v;
    if (this._zm !== m || this._zbi !== bi || this._zg !== cfg.gridKm) { this._zm = m; this._zbi = bi; this._zg = cfg.gridKm; this._zone = null; }
    const now = Date.now(), maxMs = (+cfg.maxAge || 0) * 86400e3;
    const list = [], cx = [], skipped = { old: 0, status: 0, noPrio: 0, unknown: 0 };
    // 2026-11-14 rules (from the dispatch team): Pending orders (rescheduled by dispatch) always join, and always in H+1;
    // Blocked accounts join only for Intracity (setting); max age 14 days. A WO added by hand ("Masukkan ke IDS",
    // meta.force) skips these filters until it is closed in the data.
    const prods = m.products || [], intra = i => /intracity/i.test(((prods[m.product ? m.product[i] : -1]) || {}).key || '');
    const blockOk = i => cfg.blocked === true || (cfg.blocked === 'intracity' && intra(i));
    const OPEN = m.woOpen && m.woOpen[this.type], seenK = new Set();
    if (ST && INFO) for (let i = 0; i < m.count; i++) {
      if (m.branch[i] !== bi) continue;
      // 2026-12-17: every open WO of this customer becomes its own job (before: only the newest WO of the CID, so an
      // older open WO was missing, and lost for good once the newest one closed).
      const all = OPEN ? OPEN.get(String(m.cid[i])) : null;
      const ws = all && all.length ? all.slice().sort((a, b) => (b.t || 0) - (a.t || 0)) : INFO[i] && ST[i] >= 0 && ST[i] <= 1 ? [INFO[i]] : [];
      for (const w of ws) {
      const state = all ? w.state : ST[i];
      if (!w || state < 0 || state > 1) continue;
      const fz = (this.st.meta[String(w.wo || (this.type + '-' + m.cid[i]))] || {}).force, pend = !!w.pend || /pending|re-?schedul/i.test(String(w.raw || ''));
      if (state === 1 && !cfg.prog && !pend && !fz) continue;
      if (!fz && (m.status[i] === 2 || (m.status[i] === 1 && !blockOk(i)))) { skipped.status++; continue; }
      if (!fz && maxMs && w.t > 0 && now - w.t > maxMs) { skipped.old++; continue; }
      const tier = tierOf(w.prio), cat = this.catOf(w.cat, w.prob);
      if (!tier) skipped.noPrio++;
      if (cat === OTHER) skipped.unknown++;
      const j = { key: String(w.wo || (this.type + '-' + m.cid[i])), i, type: this.type, wo: w.wo || '—', cid: String(m.cid[i]), uid: m.uid[i] || '', name: m.name[i] || '', area: m.area ? m.area[i] || '' : '',
        lat: m.lat[i], lng: m.lng[i], t: w.t || 0, raw: w.raw || '', prog: state === 1, cat, prob: w.prob || w.cat || '', prio: w.prio || '', noPrio: !tier, tier: tier || 'Normal',
        pend, forced: !!fz, tech: w.tech || '', techId: w.techId || '', mates: w.mates || '', dow: w.dow || '' };
      const c = this.M.cellOf(j.lat, j.lng, cfg.gridKm * 1000);
      j.cell = { c: c[0], r: c[1], key: c[0] + ',' + c[1] };
      if ((this.st.meta[j.key] || {}).cx) { cx.push(j); continue; }
      if (seenK.has(j.key)) continue;
      seenK.add(j.key); list.push(j);
      }
    }
    // Added by hand although the customer has no point on the map (no coordinates, or a status the map does not load):
    // no location, no ETA travel from the map (a fixed drive time is used), always starts in H+1.
    const woBy = m.woBy && m.woBy[this.type], bname = m.branches[bi] || '', have = new Set(list.concat(cx).map(j => j.key));
    Object.keys(this.st.meta).forEach(k => {
      const f = (this.st.meta[k] || {}).force;
      if (!f || !f.offMap || f.type !== this.type || f.branch !== bname || have.has(k)) return;
      const w = woBy && woBy.get(String(f.cid)); if (!w || String(w.wo) !== k || w.state > 1) return;
      const tier = tierOf(w.prio), cat = this.catOf(w.cat, w.prob), ll = isFinite(f.lat) && isFinite(f.lng);
      const j = { key: k, i: -1, type: this.type, wo: w.wo, cid: String(f.cid), uid: f.uid || '', name: f.name || '', area: f.area || '', lat: ll ? +f.lat : NaN, lng: ll ? +f.lng : NaN, t: w.t || 0, raw: w.raw || '',
        prog: w.state === 1, cat, prob: w.prob || w.cat || '', prio: w.prio || '', noPrio: !tier, tier: tier || 'Normal', pend: !!w.pend || /pending|re-?schedul/i.test(String(w.raw || '')), forced: true, offMap: true, noLoc: !ll, dow: w.dow || '',
        cell: { c: null, r: null, key: 'noloc' } };
      if (ll) { const c = this.M.cellOf(j.lat, j.lng, cfg.gridKm * 1000); j.cell = { c: c[0], r: c[1], key: c[0] + ',' + c[1] }; }
      if ((this.st.meta[k] || {}).cx) cx.push(j); else list.push(j);
    });
    if (finK.length || finT.length) {
      const ix = this.cidIndex(m), in_ = new Set(list.concat(cx).map(j => j.key)), isT = new Set(finT);
      finK.concat(finT).forEach(k => {
        const w = m.woFin.get(k), i = ix.get(String(w.cid)); if (i == null || in_.has(k) || (this.st.meta[k] || {}).cx) return;
        if (isT.has(k) && m.branch[i] !== bi) return;
        in_.add(k);
        const tier = tierOf(w.prio), c = this.M.cellOf(m.lat[i], m.lng[i], cfg.gridKm * 1000);
        list.push({ key: k, i, type: this.type, wo: w.wo, cid: String(m.cid[i]), uid: m.uid[i] || '', name: m.name[i] || '', area: m.area ? m.area[i] || '' : '', lat: m.lat[i], lng: m.lng[i], t: w.t || 0, raw: w.raw || '',
          prog: false, cat: this.catOf(w.cat, w.prob), prob: w.prob || w.cat || '', prio: w.prio || '', noPrio: !tier, tier: tier || 'Normal', pend: false, forced: false, fin: w.fin, tech: w.tech || '', techId: w.techId || '', mates: w.mates || '', finT: isT.has(k), cell: { c: c[0], r: c[1], key: c[0] + ',' + c[1] } });
      });
    }
    // 2026-12-15: a WO of today's team lists that left the live data while not open (Closed in GX One, but its row or its
    // customer could not be read back) stays in its team as a finished job, from what the plan kept of it (P.js). Before,
    // it left the list. A WO still in the data with an open status (filtered by the settings) or cancelled is not kept.
    if (finP && finP.date === this.today() && Array.isArray(finP.teams) && finP.js) {
      const in_ = new Set(list.concat(cx).map(j => j.key)), day = this.today();
      finP.teams.flat().forEach(k => {
        if (in_.has(k)) return;
        const sn = finP.js[k], mt = this.st.meta[k] || {}; if (!sn || mt.cx) return;
        const K = String(k).toUpperCase(), st = m.woSt ? m.woSt.get(K) : undefined;
        if (m.woCx && m.woCx.has(K)) return;
        if (st != null && !/closed|checked out/i.test(String(st))) return;
        const w = m.woFin && m.woFin.get(k), co = mt.co != null && mt.coDay === day ? new Date(day + 'T' + hm(+mt.co) + ':00').getTime() : 0;
        const fin = (w && w.fin) || co || (finP.lost && finP.lost[k]) || Date.now();
        const [wo, cid, uid, name, area, lat, lng, cat, prob, tier, t, tech, techId] = sn, c = this.M.cellOf(lat, lng, cfg.gridKm * 1000);
        in_.add(k);
        list.push({ key: k, i: -1, type: this.type, wo, cid: String(cid), uid: uid || '', name: name || '', area: area || '', lat, lng, t: t || 0, raw: st || 'Closed', prog: false, cat, prob: prob || cat || '', prio: tier || '',
          noPrio: false, tier: tier || 'Normal', pend: false, forced: false, fin, tech: (w && w.tech) || tech || '', techId: (w && w.techId) || techId || '', mates: '', lost: true, cell: { c: c[0], r: c[1], key: c[0] + ',' + c[1] } });
      });
    }
    // 2026-12-08: WO of today's teams cancelled in GX One: what the greyed card needs (the WO itself is no job any more).
    const cxg = new Map();
    if (m.woCx && m.woCx.size && finP && finP.date === this.today() && Array.isArray(finP.teams)) {
      const ix = this.cidIndex(m);
      finP.teams.flat().forEach(k => {
        const w = m.woCx.get(String(k).toUpperCase()); if (!w) return;
        const i = ix.get(String(w.cid));
        cxg.set(k, { key: k, wo: w.wo, cid: String(w.cid || ''), uid: i != null ? m.uid[i] || '' : '', name: i != null ? m.name[i] || '' : '', area: i != null && m.area ? m.area[i] || '' : '', cat: this.catOf(w.cat, w.prob), raw: w.raw || 'Cancelled' });
      });
    }
    const v = { list, by: new Map(list.map(j => [j.key, j])), skipped, cx, cxBy: new Map(cx.map(j => [j.key, j])), cxg };
    this._jobs = { m, sig, v }; this._need = null;
    return v;
  }
  // Start points of a branch. Several bases are allowed; each team leaves from the base nearest to its first cell.
  bases(m, bi, J) {
    const name = m.branches[bi] || '', saved = this.st.cfg.bases[name];
    const list = (Array.isArray(saved) ? saved : saved ? [saved] : []).filter(b => b && isFinite(b.lat) && isFinite(b.lng));
    if (list.length) return list.map((b, n) => ({ ...b, name: b.name || name + ' base ' + (n + 1), guess: false }));
    const hit = BASES.find(([re]) => re.test(name));
    if (hit) return hit[1].map(b => ({ ...b, guess: false }));
    const L = J.list.filter(j => !j.noLoc), n = L.length || 1;
    return [{ name: name + ' centre of jobs', lat: L.reduce((a, j) => a + j.lat, 0) / n || -8.67, lng: L.reduce((a, j) => a + j.lng, 0) / n || 115.17, guess: true }];
  }
  base(m, bi, J) { return this.bases(m, bi, J)[0]; }
  // Per-team setup: start base, shift start and the technician app ID that sends break / problem events.
  crew(i) {
    const c0 = (this.st.cfg.crew || [])[i] || {}, P = this.own(); if (!P) return c0;
    const t = P.tx[i] || {}, s = P.su && Array.isArray(P.su.crew) ? P.su.crew[i] || {} : null;
    const c = s ? { ...c0, base: s.base != null ? s.base : '', start: s.start != null ? s.start : '', end: s.end != null ? s.end : '' } : c0;
    return { ...c, gx: t.gx || '', gxd: t.gxd || '', gxn: t.gxn || '' };
  }
  /* Team setup per plan (2026-12-17): each day's plan keeps its own number of teams, hubs and shifts (P.su), so a
     change for H+1 never alters today or an earlier day. The settings stay the default for a plan that has none yet. */
  suOf(P) { return P && P.su ? P.su : null; }
  nTeams(P) { const s = this.suOf(P === undefined ? this.own() : P); return Math.max(1, Math.round(+(s && s.teams != null ? s.teams : this.st.cfg.teams) || 1)); }
  dStart() { const s = this.suOf(this.own()); return s && isFinite(s.start) ? +s.start : this.st.cfg.start; }
  dEnd() { const s = this.suOf(this.own()); return s && isFinite(s.end) ? +s.end : this.st.cfg.end; }
  suSnap(n, from) {
    const cfg = this.st.cfg, src = from && from.su;
    if (src) return JSON.parse(JSON.stringify(src));
    const k = Math.max(1, Math.round(+(n != null ? n : cfg.teams) || 1)), cr = cfg.crew || [], v = x => x == null ? '' : x;
    return { teams: k, start: cfg.start, end: cfg.end, crew: Array.from({ length: k }, (_, i) => ({ base: v((cr[i] || {}).base), start: v((cr[i] || {}).start), end: v((cr[i] || {}).end) })) };
  }
  // Departure hub of a team: the hub assigned in Crew settings (or on the board), else the first hub = default
  // (GlobalXtreme HQ Kerobokan for Bali). The team departs from and returns to this hub every day.
  hubOf(i) { const BS = this._BS || [], b = this.crew(i).base; return b != null && b !== '' && +b >= 0 && BS[+b] ? +b : 0; }
  tbase(P, i) { const BS = this._BS || []; return BS[this.hubOf(i)] || BS[0]; }
  // Hubs in use by the available teams: used to estimate how many teams a cell needs.
  usedHubs() { const BS = this._BS || [], n = this.nTeams(), set = new Set(); for (let i = 0; i < n; i++) set.add(this.hubOf(i)); return [...set].map(k => BS[k]).filter(Boolean); }
  nearUsedHub(j, B) { let best = null, bt = Infinity; this.usedHubs().forEach(h => { const t = this.travel(h, j); if (t < bt) { bt = t; best = h; } }); return best || B; }
  tstart(i) { const c = this.crew(i); return isFinite(c.start) && c.start !== '' ? +c.start : this.dStart(); }
  // Shift end of a team: its own end time, else its start plus the default shift length.
  tend(i) {
    const c = this.crew(i), st = this.tstart(i), len = this.dEnd() - this.dStart();
    const e = isFinite(c.end) && c.end !== '' && c.end !== null ? +c.end : st + len;
    return e > st ? e : st + len;
  }
  // Latest time a job may start for a team: lastBefore minutes before its shift end. The job may finish after the shift.
  tlast(i) { return (i != null ? this.tend(i) : this.dEnd()) - Math.max(0, +this.st.cfg.lastBefore || 0); }
  // One-time switch to the 2026-11-14 rules agreed with the dispatch team, done by the first admin screen that opens IDS
  // after the shared plan is loaded: max age at least 14 days, Blocked accounts = Intracity only, In Progress orders on.
  migrateRules() {
    const c = this.st.cfg;
    if (c.rulesV === 2 || this.limited || this.readOnly || (this.api && !(this.sh && this.sh.ready))) return;
    c.rulesV = 2;
    if (+c.maxAge > 0 && +c.maxAge < 14) c.maxAge = 14;
    if (c.blocked !== true) c.blocked = 'intracity';
    c.prog = true; this._jobs = null;
    setTimeout(() => this.changed('Work-order rules updated for the dispatch team: max age 14 days, Blocked accounts = Intracity only, In Progress and Pending orders included (Pending always in H+1).'), 0);
  }
  // Planning setup (number of teams, hubs, shifts) is admin-only unless the admin lets dispatchers change it.
  canPlan() { return !this.readOnly && (!this.limited || !!this.st.cfg.dispPlan); }
  setCrew(i, patch) { const a = (this.st.cfg.crew || []).slice(); a[i] = { ...(a[i] || {}), ...patch }; this.st.cfg.crew = a; }
  nowMin() { if (this._asDay) return 1439; const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; }
  // Planned lunch, taken out of every team's day. Replaced by the real break once the technician app reports one.
  // Lunch sits the same time after shift start as in the default shift (12:00 for 09:00 = 3 h in).
  lunchE(i) {
    const c = this.st.cfg, n = +c.lunchMin || 0, at = (i != null ? this.tstart(i) : c.start) + ((+c.lunchAt || 720) - c.start);
    return n > 0 ? [{ type: 'break', at, end: at + n, planned: true }] : [];
  }
  evList(P, i) {
    const base = this.baseEv(P, i);
    return base.concat((((P && P.ev) || {})[i] || []).filter(e => e.type === 'mass').map(e => this.massEff(e, base, this.massFrom(P, i, e)))).sort((a, b) => a.at - b.at);
  }
  // Where a team drives to an outage from: the WO it finishes first, else the last WO it checked in at before the call,
  // else its hub.
  massFrom(P, i, e) {
    const J = this._J; if (!J || !P) return null;
    const a = e.after && J.by.get(e.after); if (a) return a;
    let best = null, bt = -1;
    (P.teams[i] || []).forEach(k => { const j = J.by.get(k), c = j && this.ciOf(j); if (c != null && c <= e.at && c > bt) { bt = c; best = j; } });
    return best || this.tbase(P, i);
  }
  // Breaks, problems and the planned lunch of a team (everything but mass outages), in time order.
  baseEv(P, i) {
    const real = (((P && P.ev) || {})[i] || []).filter(e => e.type !== 'mass');
    return real.concat(real.some(e => e.type === 'break') ? [] : this.lunchE(i)).slice().sort((a, b) => a.at - b.at);
  }
  massAt(P, i, e) { return this.massEff(e, this.baseEv(P, i), this.massFrom(P, i, e)); }
  // Mass outage as it really runs: a team that was working on a WO when it was called finishes that WO first, so the
  // outage starts at that WO's check-out (or its projected finish, not before now, while it is still checked in).
  // It lasts its handling time from that start, or ends when a dispatcher ends it.
  massEff(e, base, from) {
    let at = e.at, wait = null;
    const j = e.after && this._J ? this._J.by.get(e.after) : null;
    if (j) {
      const co = this.coOf(j), ci = this.ciOf(j);
      // Projected finish of the WO on site, with the breaks and problems that fall inside it (same as its card).
      let pf = null;
      if (ci != null) { pf = ci + this.dur(j); (base || []).forEach(x => { if (x.at >= ci && x.at < pf) pf += this.evDur(x); }); }
      const fin = co != null ? co : pf != null ? Math.max(pf, this.nowMin()) : null;
      if (fin != null && fin > at) { at = fin; wait = co != null ? null : j.wo; }
    }
    // With a location: the team drives there from its last stop, handling starts on arrival (tracker or dispatcher
    // check-in, else the estimated drive) and lasts the handling time; it ends when the team leaves (check-out).
    const drive = e.lat != null && from ? this.travel(from, e) : 0;
    const arr = e.ci != null ? Math.max(at, e.ci) : at + drive;
    const end = e.endAt != null ? Math.max(at, e.endAt) : arr + Math.max(30, +e.dur || 360);
    return { ...e, at, arr, end, drive, wait, orig: e };
  }
  // A team's running state for planning: { ids, t (free from), pos, E (breaks/problems), k (cursor into E) }.
  fresh(i, P, B) { return { i, ids: [], t: i != null ? this.tstart(i) : this.st.cfg.start, last: this.tlast(i), pos: B, E: i != null ? this.evList(P, i) : this.lunchE(), k: { i: 0 } }; }
  fit(s, j) { const k = { i: s.k.i }, hop = this.travel(s.pos, j), sp = this.real(j, s.E, k, this.step(s.E, k, s.t, hop, this.dur(j), j)); return { arr: sp.arr, end: sp.end, hop, ki: k.i, last: s.last }; }
  // Check-out time typed by the dispatcher for today (minutes since midnight), or null.
  coOf(j) {
    const mt = this.st.meta[j.key];
    if (mt && mt.stat === 'checkout' && mt.co != null && mt.coDay === this.today()) return +mt.co;
    return j.fin && !(mt && mt.gx === j.fin) ? this.finMin(j) : null;   // finished in GX One, not written to the plan yet
  }
  // Minute of today at which GX One showed the WO finished: never in the future, never before its check-in.
  finMin(j) {
    const d = new Date(j.fin), now = Math.floor(this.nowMin()), ci = this.ciOf(j);
    const t = ymd(d) === this.today() ? d.getHours() * 60 + d.getMinutes() : now;
    return Math.max(ci != null ? Math.min(ci + 1, now) : 0, Math.min(now, t));
  }
  // The tracker sets check-in and check-out; GX One confirms them (2026-11-30). null: nothing to say (not live, WO not in
  // the GX One list, or the technician still has a few minutes to press the button).
  gxCheck(j) {
    const m = this._ctx && this._ctx.m, g = m && m.woRep && m.woRep.get(String(j.wo).toUpperCase()); if (!g) return null;
    const mt = this.st.meta[j.key] || {}, now = this.nowMin(), GRACE = 10, rep = g.rep || g.st, out = /^(checked out|closed)$/i;
    const inn = /^checked in$/i.test(rep), done = out.test(rep) || g.st === 'Closed' || g.st === 'Checked Out';
    if (mt.stat === 'checkout') {
      if (done) return { ok: true, what: 'co', t: 'GX One: ' + (g.st === 'Closed' ? 'Closed' : 'Checked Out') + ', sesuai' };
      const co = this.coOf(j); if (co != null && now - co < GRACE) return null;
      return { ok: false, what: 'co', t: 'Check-out belum sesuai GX One (' + rep + ')' };
    }
    if (mt.stat === 'checkin') {
      if (inn || done) return { ok: true, what: 'ci', t: 'GX One: ' + (done ? 'Checked Out' : 'Checked In') + ', sesuai' };
      const ci = this.ciOf(j); if (ci != null && now - ci < GRACE) return null;
      return { ok: false, what: 'ci', t: 'Check-in belum sesuai GX One (' + rep + ')' };
    }
    return inn && !j.pend ? { ok: false, what: 'no', t: 'GX One: Checked In, tracker belum mendeteksi' } : null;
  }
  /* ---------- technician assigned in GX One (2026-11-30) ----------
     A team is linked to one or more GX One technicians in Team details. A work order assigned to one of them joins that
     team. Applied once per assignment (P.gxT remembers it), so a dispatcher can move the WO afterwards; a new technician
     in GX One moves it again. Nothing happens for technicians that are not linked. */
  techNames(i, P) { const g = P && Array.isArray(P.tx) ? (P.tx[i] || {}).gx : this.crew(i).gx; return String(g || '').split(',').map(x => x.trim()).filter(Boolean); }
  techMap(nT, P) {
    const ids = new Map(), names = new Map(), bare = new Map(), put = (m, k, i) => { if (k && !m.has(k)) m.set(k, i); };
    for (let i = 0; i < nT; i++) this.techNames(i, P).forEach(x => { const l = linkOf(x); put(ids, l.id, i); put(names, techKey(l.name), i); if (!l.id) put(bare, techKey(l.name), i); });
    return { size: names.size, find: (name, id) => { id = String(id || '').trim().toLowerCase(); const k = techKey(name); return id ? (ids.has(id) ? ids.get(id) : bare.get(k)) : names.get(k); } };
  }
  // The team a WO belongs to by its GX One technician, null when it has none, is not linked, or must not be moved.
  techTeam(P, j, map) {
    if (!j || !j.tech || j.fin || j.pend || j.noLoc || !this.isLive() || (P.doneK && P.doneK[j.key])) return null;
    const i = (map || this.techMap(P.teams.length)).find(j.tech, j.techId);
    return i == null || i >= P.teams.length ? null : i;
  }
  // Assignment already handled for this WO: moved ("mark") or there before the team was linked ("=mark").
  techDone(P, j) { const g = (P.gxT || {})[j.key], m = techMark(j); return g === m || g === '=' + m; }
  linkMark(P, i, j) { const x = this.techNames(i).map(linkOf).find(l => sameTech(l, j.tech, j.techId)); return x ? techHash(x.id || x.name) : null; }
  techPut(P, i, j) {
    P.teams[i].push(j.key); delete P.why[j.key];
    (P.gxT || (P.gxT = {}))[j.key] = techMark(j);
    if (!P.home[i] && j.cell.c != null) { P.home[i] = j.cell.key; P.tb[i] = this.hubOf(i); if (P.role) P.role[i] = 'floater'; }
  }
  /* ---------- names and technicians from GX One (2026-12-01) ----------
     A team takes the technician GX One assigned to most of its WO: its name (when nobody typed one) and, with the GX One
     tracker, its tracker. Only assignments for the day of the plan count: date of work of that day, checked in or out that
     day, or a technician that changed since the day began (P.gxB). Choices made by hand are never replaced. */
  techFor(P, j) {
    if (!j || !j.tech || j.pend) return false;
    const g = this.gxRep(j);
    if (P.date === this.today() && (j.fin || this.gxIn(g))) return true;
    if (j.dow) { if (j.dow === P.date) return true; if (P.day) return false; }
    else if (P.day) return false;
    const b = (P.gxB || {})[j.key];
    return b === undefined ? !(j.dow && j.dow < P.date) : b !== techMark(j);
  }
  shortName(n) { return String(n).replace(/[,|]/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 40); }
  autoLink(P, J) {
    if (this.readOnly || !this.isLive() || !P || !Array.isArray(P.tx) || P.date < this.today()) return;
    if (P.day && (!this.active || this.behind)) return;
    const tx = i => P.tx[i] || {}, nm = i => String((P.nm || [])[i] || '').trim(), idOf = j => j.techId ? '#' + j.techId.toLowerCase() : techKey(j.tech), linkId = x => { const l = linkOf(String(x).split(',')[0]); return l.id ? '#' + l.id : techKey(l.name); };
    const hand = i => !!tx(i).off || (!!tx(i).gx && !tx(i).auto), cnt = P.teams.map(() => new Map()), who = new Map();
    P.teams.forEach((ids, i) => ids.forEach((k, pos) => {
      const j = J.by.get(k); if (!this.techFor(P, j)) return;
      const id = idOf(j), c = cnt[i].get(id) || { n: 0, open: 0, pos }; c.n++; (c.mates || (c.mates = [])).push(j.mates || ''); if (!j.fin && this.coOf(j) == null) c.open++; cnt[i].set(id, c); who.set(id, j);
    }));
    const taken = new Set(), set = {}, live = i => P.date === this.today() && P.teams[i].some(k => { const j = J.by.get(k); return j && this.ciOf(j) != null; });
    P.teams.forEach((t, i) => { if (hand(i)) String(tx(i).gx || '').split(',').forEach(x => { if (x.trim()) taken.add(linkId(x)); }); });
    // What is linked stays, unless its technician has no work left in the team while another one has, or clearly works
    // for another team that has not started.
    P.teams.forEach((t, i) => {
      if (hand(i) || !tx(i).gx) return;
      const id = linkId(tx(i).gx), c = cnt[i].get(id), others = [...cnt[i].entries()].some(([q, x]) => q !== id && x.open > 0);
      const best = Math.max(0, ...P.teams.map((u, n) => n !== i && !hand(n) ? (cnt[n].get(id) || { n: 0 }).n : 0));
      if ((!(c && c.open) && others && !(c && c.n && !c.open && P.teams[i].some(k => { const j = J.by.get(k); return j && this.ciOf(j) != null && this.coOf(j) == null; }))) || (best >= (c ? c.n : 0) + 2 && !live(i))) return;
      if (!taken.has(id)) { taken.add(id); set[i] = id; }
    });
    const all = [];
    P.teams.forEach((t, i) => { if (!hand(i) && !set[i]) cnt[i].forEach((c, id) => all.push({ i, id, ...c })); });
    all.sort((a, b) => b.n - a.n || a.pos - b.pos || a.i - b.i);
    all.forEach(x => { if (set[x.i] || taken.has(x.id)) return; set[x.i] = x.id; taken.add(x.id); });
    // Partners: the other members GX One lists on at least half of that technician's WO in the team.
    const members = i => {
      const c = cnt[i].get(set[i]), L = ((c && c.mates) || []).filter(Boolean).map(x => x === '-' ? '' : x), n = new Map(), out = [];
      L.forEach(x => x.split(',').forEach(y => { const v = y.trim(); if (v) n.set(v, (n.get(v) || 0) + 1); }));
      n.forEach((q, v) => { const id = linkId(v); if (q * 2 >= L.length && !taken.has(id) && out.length < 3) { taken.add(id); out.push(v); } });
      return out;
    };
    const msg = [];
    P.teams.forEach((t, i) => {
      const id = set[i], cur = tx(i).gx ? linkId(tx(i).gx) : '';
      if (hand(i)) return;
      const j0 = id && who.get(id), known = id && (cnt[i].get(id) || { mates: [] }).mates.some(Boolean), list = j0 ? [j0.tech.replace(/[,|]/g, ' ').trim() + (j0.techId ? '|' + j0.techId : '')].concat(members(i)) : [];
      // Same technician: only rewritten when the members are known and differ.
      if ((id || '') === cur && (!id || !j0 || !known || list.join(', ') === String(tx(i).gx || ''))) return;
      const was = this.as(P, J, () => this.tn(i)), mine = !nm(i) || nm(i) === String(tx(i).gxn || '');
      if (!id) { if (tx(i).auto) { this.putTx(P, i, { gx: '', gxn: '', auto: 0 }); if (mine) this.putNm(P, i, ''); msg.push(was + ': teknisi dilepas'); } return; }
      const j = who.get(id); if (!j) return;
      const ns = list.map(x => linkOf(x).name), two = ns.map(x => this.shortName(x)).join(' & '), name = (two.length <= 40 ? two : ns.map(x => x.split(/\s+/)[0]).join(' & ')).slice(0, 40);
      this.putTx(P, i, { gx: list.join(', '), gxd: P.date, auto: 1, at: Date.now(), ...(mine ? { gxn: name } : {}) });
      if (mine) this.putNm(P, i, name);
      msg.push(was + (mine && was !== name ? ' → ' + name : ' (' + ns.join(', ') + ')'));
    });
    if (!msg.length) return;
    this._npEdit = 0;      // automatic: a simultaneous change by another screen is merged silently
    this.note('Team dari GX One ' + this.fmtDay(P.date, true) + ': ' + msg.slice(0, 15).join(', ') + (msg.length > 15 ? ', …' : '') + '.');
    this.ver++; this.save();
  }
  // Back to GX One after a choice by hand.
  linkAuto(n) { const O = this.own(); if (!O || (this.readOnly && !this.canTeam())) return; const t = O.tx[n] || {}, keep = String((O.nm || [])[n] || '').trim(); if (!keep || keep === t.gxn || techKey(keep) === techKey(String(t.gx || '').split(',').map(x => this.shortName(linkOf(x).name)).join(' & '))) this.putNm(O, n, ''); this.putTx(O, n, { gx: '', gxn: '', auto: 0, off: 0 }); const msg = this.tn(n) + ': teknisi mengikuti GX One lagi.'; this.changed(msg); if (this.readOnly) this.teamSend(n, msg); }
  autoTech(P) {
    if (this.readOnly || !P || !this.isLive() || P.date < this.today()) return;
    const J = this._J, map = this.techMap(P.teams.length), G = P.gxT || (P.gxT = {}), L = P.gxL || {}, mv = [];
    let dirty = false;
    Object.keys(G).forEach(k => { const j = J.by.get(k); if (!j || !j.tech) { delete G[k]; dirty = true; } });
    if (map.size) J.list.slice().sort(this.cmp).forEach(j => {
      const k = j.key, i = this.techTeam(P, j, map); if (i == null || this.techDone(P, j)) return;
      // Assigned before its technician was linked to this team: the area plan stays.
      if (L[this.linkMark(P, i, j)] !== i) { G[k] = '=' + techMark(j); dirty = true; return; }
      const cur = P.teams.findIndex(t => t.includes(k)), nx = P.next.includes(k);
      if (cur >= 0 && cur !== i && !this.techNames(cur).length && (P.tx || [])[i] && P.tx[i].auto && Date.now() - (P.tx[i].at || 0) < 15 * 60000) return;   // names still coming in
      if ((cur < 0 && !nx) || (cur >= 0 && this.locked(j)) || (nx && P.why[k] === 'customer')) return;
      if (cur === i) { G[k] = techMark(j); dirty = true; return; }
      P.teams = P.teams.map(t => t.filter(x => x !== k)); P.next = P.next.filter(x => x !== k);
      this.techPut(P, i, j);
      mv.push(j.wo + ' → ' + this.tn(i) + ' (' + j.tech + ', dari ' + (cur >= 0 ? this.tn(cur) : 'H+1') + ')');
    });
    const now = {};
    for (let i = 0; i < P.teams.length; i++) this.techNames(i).map(linkOf).forEach(l => { const m = techHash(l.id || l.name); if (!(m in now)) now[m] = i; });
    if (JSON.stringify(now) !== JSON.stringify(L)) { P.gxL = now; dirty = true; }
    if (mv.length) {
      P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; if (P.role) P.role[i] = null; } });
      this.changed('Teknisi GX One: ' + mv.length + ' WO ditempatkan ke team teknisinya: ' + mv.slice(0, 15).join(', ') + (mv.length > 15 ? ', …' : '') + '.');
    } else if (dirty) this.save();
  }
  // Technicians of this branch's open work orders, with how many each has.
  techList() {
    const n = new Map(), J = this._Jt || this._J;
    if (J) J.list.forEach(j => { if (j.tech && !j.fin) { const k = j.techId ? '#' + j.techId.toLowerCase() : techKey(j.tech), x = n.get(k) || { name: j.tech, id: j.techId || '', n: 0 }; x.n++; n.set(k, x); } });
    if (this.gxTracker()) this.devs().forEach(v => { const k = '#' + String(v.uniqueId).toLowerCase(); if (!n.has(k)) n.set(k, { name: v.name, id: String(v.uniqueId), n: 0 }); });
    (this._techAll || []).forEach(t => { const k = '#' + String(t.id).toLowerCase(); if (!n.has(k)) n.set(k, { name: t.name, id: String(t.id), office: t.office, n: 0 }); else n.get(k).office = t.office; });
    return [...n.entries()].map(([k, x]) => ({ k, ...x })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }
  // The full technician list, once per screen, when Teams & crew is open.
  loadTech() {
    if (this._techAll || this._techBusy || !this.techSrc || (this.readOnly && !this.teamEdit) || !(this.isLive() || this.gxTracker())) return;
    this._techBusy = true;
    this.techSrc().then(l => { this._techAll = l; this._techErr = ''; }).catch(e => { this._techErr = (e && e.message) || 'failed'; this._techTry = (this._techTry || 0) + 1; })
      .finally(() => { this._techBusy = (this._techTry || 0) >= 2 && !this._techAll; this.onChange(); });
  }
  // The technicians a team name means ("Awa & Ahmad Basitul"): each part is taken when exactly one technician of this branch
  // fits and is not in another team. used = links of the other teams.
  techMatch(nm, used) {
    const br = String((this._ctx && this._ctx.name) || '').toLowerCase(), words = s => techKey(s).split(/[^a-z0-9']+/).filter(Boolean), got = [], no = [];
    nm = String(nm || '').trim(); if (!nm || /^team\s*\d+$/i.test(nm)) return { got, no };
    const all = this.techList().filter(t => !t.office || !br || t.office.toLowerCase().includes(br)), taken = used.slice();
    nm.split(/&|\+|\/|,|;|\bdan\b|\band\b/i).map(x => x.trim()).filter(Boolean).forEach(part => {
      const w = words(part).filter(x => x.length >= 3);
      const fit = w.length ? all.filter(t => !taken.some(u => sameTech(u, t.name, t.id)) && w.every(x => words(t.name).some(y => y === x || (x.length >= 4 && y.startsWith(x))))) : [];
      const exact = fit.filter(t => w.every(x => words(t.name).includes(x))), pick = fit.length === 1 ? fit[0] : exact.length === 1 ? exact[0] : null;
      if (!pick) { no.push(part + (fit.length > 1 ? ' (' + fit.length + ' orang cocok)' : '')); return; }
      const link = pick.name.replace(/[,|]/g, ' ') + (pick.id ? '|' + pick.id : ''); got.push(link); taken.push(linkOf(link));
    });
    return { got, no };
  }
  otherLinks(crew, n) { const out = []; (crew || []).forEach((c, i) => { if (i !== n) String((c && c.gx) || '').split(',').forEach(x => { if (x.trim()) out.push(linkOf(x)); }); }); return out; }
  techFill(d, nDet) {
    const crew = (d.crew || []).slice(), done = [], miss = [];
    for (let n = 0; n < nDet; n++) {
      const nm = String((d.names || [])[n] || '').trim();
      if (!nm || String((crew[n] && crew[n].gx) || '').trim()) continue;
      const r = this.techMatch(nm, this.otherLinks(crew, n));
      if (r.got.length) { crew[n] = { ...(crew[n] || {}), gx: r.got.join(', ') }; done.push(nm); }
      if (r.no.length) miss.push(nm + ': ' + r.no.join(', '));
    }
    d.crew = crew;
    this.ui.techMsg = done.length + ' team terisi otomatis, belum disimpan. Cek namanya satu per satu, lalu klik Save team details.' + (miss.length ? ' Belum ketemu: ' + miss.join('; ') + '. Pilih manual.' : '');
    this.onChange();
  }
  // Daily routine (2026-12-01): the plan is made by area without names; in the morning the dispatcher puts names on the
  // teams. A name typed on a team links its technicians (and so their trackers); an emptied name removes them.
  nameLinks(n, name, crew) {
    if (!this.isLive() && !this.gxTracker()) return null;
    const c = crew[n] || {};
    if (!String(name || '').trim()) return c.gx ? '' : null;
    const r = this.techMatch(name, this.otherLinks(crew, n));
    if (r.got.length) return r.got.join(', ');
    return c.gx && c.gxd !== ((this.own() || {}).date || this.today()) ? '' : null;      // another name than yesterday: yesterday's technicians do not stay
  }
  putLinks(n, gx) {
    const set = a => { const x = (a || []).slice(); x[n] = { ...(x[n] || {}), gx, gxd: (this.own() || {}).date || this.today() }; return x; };
    const O = this.own(); if (O) this.putTx(O, n, { gx, gxd: O.date, auto: 0, off: gx ? 0 : 1 }); else this.st.cfg.crew = set(this.st.cfg.crew);
    if (this.ui.draft) { this.ui.draft.crew = set(this.ui.draft.crew); if (this.ui.base) { const o = JSON.parse(this.ui.base); o.crew = set(o.crew); this.ui.base = JSON.stringify(o); } this.keepDraft(); }
  }
  // Technician chosen in the header of a team: an unnamed team gets its name from the technicians.
  techPick(n, v) {
    const links = this.techNames(n).concat([v]); this.putLinks(n, links.join(', '));
    const short = links.map(x => linkOf(x).name.split(/\s+/).slice(0, 2).join(' ')).join(' & ').slice(0, 40), was = String(this.planNames()[n] || '').trim();
    if (!was || was === this.crew(n).gxn) { const O = this.own(); if (O) this.putTx(O, n, { gxn: short }); else { const c = this.st.cfg.crew.slice(); c[n] = { ...c[n], gxn: short }; this.st.cfg.crew = c; } this.rename(n, short); }
    const msg = this.tn(n) + ': teknisi GX One ' + linkOf(v).name + ' dipasang.';
    this.changed(msg); if (this.readOnly) this.teamSend(n, msg);
  }
  techDrop(n, k) { const l = this.techNames(n), x = l[k]; this.putLinks(n, l.filter((y, i) => i !== k).join(', ')); const msg = this.tn(n) + ': teknisi GX One ' + linkOf(x).name + ' dilepas.'; this.changed(msg); if (this.readOnly) this.teamSend(n, msg); }
  techHead(e, P, n) {
    if (!this.isLive() && !this.gxTracker()) return null;
    const mine = this.techNames(n), ro = this.readOnly && !this.canTeam(), dv = this.gxTracker() ? this.devs() : null;
    if (ro && !mine.length) return null;
    const other = this.otherLinks(this.crewAll(), n), opts = ro ? [] : this.techList().filter(t => !mine.some(x => sameTech(linkOf(x), t.name, t.id)) && !other.some(o => sameTech(o, t.name, t.id)));
    const br = String((this._ctx && this._ctx.name) || '').toLowerCase(), here = opts.filter(t => !t.office || !br || t.office.toLowerCase().includes(br)).sort((a, b) => a.name.localeCompare(b.name));
    return e('div', { key: 'th', style: { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' } },
      ...mine.map((x, i) => { const l = linkOf(x), t = dv && dv.find(v => sameTech(l, v.name, v.uniqueId)), on = t && t.state === 'online';
        return e('span', { key: 't' + i, title: ((this.own() || { tx: [] }).tx[n] || {}).auto ? 'Otomatis dari penugasan GX One' + (dv ? ' · tracker ' + (t ? (t.lat == null ? 'menunggu posisi' : t.state) : 'tidak ada') : '') : dv ? (t ? (t.lat == null ? 'menunggu posisi' : t.state) : 'tidak ada di tracker GX One') : 'Teknisi GX One', style: { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '1px 6px', borderRadius: 3, background: C.soft, color: C.ink, font: "500 11px 'Inter',system-ui,sans-serif" } },
          dv ? e('span', { style: { width: 7, height: 7, borderRadius: '50%', background: on ? C.good : t && t.lat != null ? C.warn : '#9A9A95' } }) : null, l.name,
          ro ? null : e('button', { type: 'button', 'aria-label': 'Lepas ' + l.name, onClick: () => this.techDrop(n, i), style: { border: 0, padding: 0, background: 'none', color: 'inherit', cursor: 'pointer', font: SANS } }, '×')); }),
      ((this.own() || { tx: [] }).tx[n] || {}).auto ? e('span', { key: 'ag', title: 'Otomatis dari penugasan GX One', style: { font: "700 9.5px 'JetBrains Mono',ui-monospace,monospace", color: C.good } }, 'GX') : null,
      !ro && this.own() && (t => t.off || (t.gx && !t.auto))((this.own().tx[n]) || {}) ? e('button', { key: 'fg', type: 'button', title: 'Pakai lagi teknisi dari penugasan GX One', onClick: () => this.linkAuto(n), style: { border: 0, padding: 0, background: 'none', color: C.muted, textDecoration: 'underline', cursor: 'pointer', font: "500 11px 'Inter',system-ui,sans-serif" } }, 'ikuti GX One') : null,
      ro ? null : e('select', { key: 'ts', value: '', 'aria-label': this.tn(n) + ': pasang teknisi', onChange: ev => { if (ev.target.value) this.techPick(n, ev.target.value); }, style: { padding: '2px 4px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: mine.length ? C.muted : C.ink, font: "500 11px 'Inter',system-ui,sans-serif", maxWidth: 130 } },
        e('option', { value: '' }, '+ teknisi'), ...here.map(t => e('option', { key: t.k, value: t.name.replace(/[,|]/g, ' ') + (t.id ? '|' + t.id : '') }, t.name + (t.n ? ' (' + t.n + ' WO)' : '')))));
  }
  // Team details: the GX One technicians of a team as removable chips, and a list to add one.
  techField(e, cr, upd, d, n, nDet) {
    if (!this.isLive() && !this.gxTracker()) return [];
    const mine = String(cr.gx || '').split(',').map(x => x.trim()).filter(Boolean), other = [];
    (d.crew || []).slice(0, nDet).forEach((c, i) => { if (i !== n) String((c && c.gx) || '').split(',').forEach(x => { if (x.trim()) other.push(linkOf(x)); }); });
    const inOther = l => other.some(o => sameTech(o, l.name, l.id)), opts = this.techList().filter(t => !mine.some(x => sameTech(linkOf(x), t.name, t.id)) && !inOther(t));
    return [e('span', { key: 'gxl', style: { font: SANS, color: C.muted } }, 'Teknisi GX One'),
      ...mine.map((x, i) => e('span', { key: 'gx' + i, style: { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 7px', borderRadius: 3, background: inOther(linkOf(x)) ? C.badBg : C.soft, color: inOther(linkOf(x)) ? C.bad : C.ink, font: SANS } }, linkOf(x).name,
        e('button', { type: 'button', 'aria-label': 'Lepas ' + linkOf(x).name, onClick: () => upd({ gx: mine.filter((y, q) => q !== i).join(', ') }), style: { border: 0, padding: 0, background: 'none', color: 'inherit', cursor: 'pointer', font: SANS } }, '×'))),
      e('select', { key: 'gxs', value: '', 'aria-label': 'Team ' + (n + 1) + ' GX One technician', onChange: ev => { if (ev.target.value) upd({ gx: mine.concat([ev.target.value]).join(', ') }); }, style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, maxWidth: 220 } },
        e('option', { value: '' }, mine.length ? '+ teknisi lain' : '+ pilih teknisi'), ...opts.map(t => e('option', { key: t.k, value: t.name.replace(/[,|]/g, ' ') + (t.id ? '|' + t.id : '') }, t.name + ' (' + t.n + ' WO)')))];
  }
  // Arrival time of GX One against the check-in here (2026-12-01): a comparison only, nothing is changed by it.
  gxArrival(j) {
    const a = this._arr && this._arr[String(j.wo).toUpperCase()]; if (!a) return null;
    const d = new Date(a[0]); if (ymd(d) !== this.today()) return null;
    const min = d.getHours() * 60 + d.getMinutes(), ci = this.ciOf(j), mt = this.st.meta[j.key] || {}, at = 'Tiba menurut GX One ' + hm(min) + (a[1] != null ? ' (' + a[1] + ' m dari lokasi)' : '');
    if (ci == null) return mt.stat === 'checkout' ? { ok: true, t: at } : this.nowMin() - min < 10 ? null : { ok: false, t: at + ', belum check-in di IDS' };
    const diff = Math.round(ci - min);
    return Math.abs(diff) <= 15 ? { ok: true, t: at + ', sesuai check-in' } : { ok: false, t: at + ', check-in IDS ' + hm(ci) + ' (' + Math.abs(diff) + ' menit lebih ' + (diff > 0 ? 'lambat' : 'awal') + ')' };
  }
  // Finished in GX One (Closed, or Checked Out in the technician app): checked out in the plan for everyone. Done once per
  // WO, so a dispatcher can still set it back by hand. A check-out the plan already has (tracker, dispatcher) is kept.
  // First one wins (2026-12-01): a check-in or check-out GX One shows before the tracker (or a dispatcher) recorded it is
  // taken over with GX One's time; one that is already recorded keeps its own time.
  gxIn(g) { return !!g && g.ci > 0 && g.st === 'In Progress' && /^checked[ _-]?in$/i.test(g.rep) && ymd(new Date(g.ci)) === this.today(); }
  gxMin(ms) { const d = new Date(ms); return Math.min(Math.floor(this.nowMin()), d.getHours() * 60 + d.getMinutes()); }
  gxRep(j) { const m = this._ctx && this._ctx.m; return (m && m.woRep && m.woRep.get(String(j.wo).toUpperCase())) || null; }
  autoGxIn(P) {
    if (this.readOnly || !this.isLive() || !P || P.date !== this.today()) return;
    const day = this.today(), J = this._J, done = [], made = [];
    P.teams.forEach((ids, i) => ids.forEach(k => {
      const j = J.by.get(k), g = j && !j.fin && !j.pend ? this.gxRep(j) : null; if (!this.gxIn(g)) return;
      const mt = this.st.meta[k] || {};
      if (!(mt.stat == null || mt.stat === 'none' || mt.stat === 'start') || mt.cx || mt.noAuto === day || mt.gxCi === g.ci) return;
      const x = this.meta(k), min = this.gxMin(g.ci);
      x.stat = 'checkin'; x.ci = min; x.ciDay = day; x.ciAuto = { src: 'gx' }; x.gxCi = g.ci; delete x.co; delete x.coDay; delete x.coAuto;
      done.push(j.wo + ' (' + this.tn(i) + ' ' + hm(min) + ')'); made.push([i, k, min]);
    }));
    if (!done.length) return;
    this.liftStarted(P);
    const T = this.calc(P, this._ctx.B); made.filter(x => this.nowMin() - x[2] <= 20).forEach(([i, k, min]) => this.fuMake(P, T, i, k, min));
    this.changed('Check-in dari GX One: ' + done.join('; ') + '.');
  }
  autoGx(P) {
    if (this.readOnly || !P || P.date !== this.today()) return;
    const done = [], day = this.today(), J = this._J;
    P.teams.forEach((ids, i) => ids.forEach(k => {
      const j = J.by.get(k); if (!j || !j.fin) return;
      const mt = this.meta(k); if (mt.gx === j.fin) return;
      if (!(mt.stat === 'checkout' && mt.co != null && mt.coDay === day)) {
        const g = this.gxRep(j), co = this.finMin(j), ci = g && g.ci > 0 && ymd(new Date(g.ci)) === day ? this.gxMin(g.ci) : null;
        if (!(mt.ci != null && mt.ciDay === day) && ci != null && ci <= co) { mt.ci = ci; mt.ciDay = day; mt.ciAuto = { src: 'gx' }; }
        mt.stat = 'checkout'; mt.co = co; mt.coDay = day; mt.coAuto = { src: 'gx' };
      }
      mt.gx = j.fin;
      done.push(j.wo + ' (' + this.tn(i) + ', ' + (j.raw || 'Closed') + ' ' + hm(mt.co) + ')');
    }));
    if (done.length) this.reflow(P, 'Finished in GX One: ' + done.join('; ') + '.');
  }
  // Check-in (arrival) time of today, kept after the check-out, or null.
  ciOf(j) { const mt = this.st.meta[j.key]; return mt && (mt.stat === 'checkin' || mt.stat === 'checkout') && mt.ci != null && mt.ciDay === this.today() ? +mt.ci : null; }
  // Replace the projection with what really happened: a checked-out job ends at its check-out time (earlier or later than
  // projected); a job checked in, or on the way, is still running, so it cannot end before now (+ its work time when the
  // technician has not arrived yet). Everything after it in the route moves with it.
  real(j, E, k, sp) {
    const st = (this.st.meta[j.key] || {}).stat, co = this.coOf(j), proj = sp.end;
    // Breaks and problems are counted again from the real times: the projection may have put them inside this job.
    const from = t => { let n = 0; while (n < E.length && E[n].at < t) n++; return n; };
    if (co != null) {
      const ci = this.ciOf(j);
      sp.arr = ci != null && ci <= co ? ci : Math.min(sp.arr, co); sp.end = co;
      sp.hit = E.filter(x => x.at >= sp.arr && x.at < co && x.type !== 'mass'); sp.dl = 0;
      // Breaks / problems before the check-out are inside the real time; later ones move the next jobs. A mass outage
      // called while the team worked here starts after this job, so it stays for the next job.
      let n = 0; while (n < E.length && E[n].at < co && !(E[n].type === 'mass' && E[n].at >= sp.arr)) n++;
      k.i = n;
    } else if (st === 'checkin') {
      const ci = this.ciOf(j);
      if (ci != null) {
        let n = from(ci), end = ci + this.dur(j), dl = 0; const hit = [];
        while (n < E.length && E[n].at < end && E[n].type !== 'mass') { const x = this.evDur(E[n]); hit.push(E[n++]); end += x; dl += x; }
        sp.arr = ci; sp.end = end; sp.hit = hit; sp.dl = dl; k.i = n;
      }
      sp.end = Math.max(sp.end, this.nowMin());
    } else if (st === 'start') {
      sp.arr = Math.max(sp.arr, this.nowMin()); sp.end = Math.max(sp.end, sp.arr + this.dur(j));
    }
    sp.proj = proj;
    return sp;
  }
  // A job fits when it can start by the team's last-start time; finishing after the shift end is allowed.
  ok(f) { return f.arr <= f.last; }
  put(s, j, f) { s.ids.push(j.key); s.t = f.end; s.pos = j; s.k.i = f.ki; }
  evDur(e) { return e.end != null ? Math.max(0, e.end - e.at) : Math.max(e.est || 0, this.nowMin() - e.at); }
  // Breaks and problems push back the job they fall in and everything after it.
  // A mass outage that comes before the end of a job that has not started, or that has already begun, takes the team
  // away first: the job starts after the outage plus the drive (a job still not started is pending, whatever its old ETA). It never interrupts a job (that job is finished first). The planned lunch that
  // falls inside an outage is not added again.
  step(E, k, t, hop, dur, j) {
    let arr = t + hop, dl = 0, hit = [], mEnd = -1, mHop = null;
    const now = this.nowMin(), takes = x => x.type === 'mass' && (x.at < arr + dur || x.at <= now);
    for (;;) {
      // A mass outage further down the list that takes the team before this job: events before it (lunch, breaks) were
      // taken while the job was still waiting and do not move this job; the outage does.
      let mi = -1; for (let n = k.i; n < E.length && mi < 0; n++) if (takes(E[n]) && E[n].at > arr) mi = n;
      if (mi > k.i && E[k.i].at > arr) k.i = mi;
      if (!(k.i < E.length && (E[k.i].at <= arr || takes(E[k.i])))) break;
      const ev = E[k.i++];
      if (ev.planned && ev.at < mEnd) continue;
      const x = this.evDur(ev); hit.push(ev);
      if (ev.type === 'mass') { const back = ev.lat != null && j ? this.travel(ev, j) : hop, s0 = Math.max(ev.at, t), na = Math.max(arr, s0 + x + back); dl += na - arr; arr = na; mEnd = s0 + x; if (ev.lat != null && j) mHop = back; }
      else { arr += x; dl += x; }
    }
    let end = arr + dur;
    while (k.i < E.length && E[k.i].at < end && E[k.i].type !== 'mass') { const ev = E[k.i++]; if (ev.planned && ev.at < mEnd) continue; const x = this.evDur(ev); hit.push(ev); end += x; dl += x; }
    return { arr, end, dl, hit, mHop };
  }
  nearBase(j) { const BS = this._BS || []; let bi = 0, bt = Infinity; BS.forEach((b, n) => { const t = this.travel(b, j); if (t < bt) { bt = t; bi = n; } }); return bi; }
  draftBases(d, name) {
    let v = d.bases[name];
    if (!Array.isArray(v)) { v = v && isFinite(v.lat) ? [v] : (this._BS || []).map(b => ({ name: b.name, lat: b.lat, lng: b.lng })); d.bases = { ...d.bases, [name]: v }; }
    return v;
  }

  /* ---------- scoring ---------- */
  aging(j) { const a = this.st.meta[j.key]; return a && a.aging ? a.aging.length : 0; }
  // The job types in use: saved list, or the defaults with any work times saved by the older Duration setting.
  types() {
    const c = this.st.cfg;
    if (Array.isArray(c.jobTypes) && c.jobTypes.length) { if (this._ty && this._ty.src === c.jobTypes) return this._ty.v; }
    else if (this._ty && this._ty.src === c.dur) return this._ty.v;
    const base = Array.isArray(c.jobTypes) && c.jobTypes.length ? c.jobTypes : DEF_TYPES.map(t => ({ ...t, min: +(c.dur || {})[t.name] || t.min }));
    const list = base.filter(t => t && t.name && t.name !== OTHER).map(t => ({ ...t }));
    list.push({ ...(base.find(t => t && t.name === OTHER) || DEF_TYPES[DEF_TYPES.length - 1]), name: OTHER, words: '' });
    list.forEach(t => {
      t.min = Math.max(10, +t.min || 60); t.s = isFinite(+t.s) ? +t.s : LEVELS[t.lvl] || 100;
      const ws = String(t.words || '').split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
      t.re = ws.length ? new RegExp('(^|[^a-z0-9])(' + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')).join('|') + ')(?![a-z0-9])') : null;
    });
    const v = { list, by: new Map(list.map(t => [t.name, t])) };
    this._ty = { src: Array.isArray(c.jobTypes) && c.jobTypes.length ? c.jobTypes : c.dur, v };
    return v;
  }
  cat(name) { const T = this.types(); return T.by.get(name) || T.by.get(OTHER); }
  catOf(a, b) { const v = (String(a || '') + ' ' + String(b || '')).toLowerCase(), T = this.types(); const t = T.list.find(x => x.re && x.re.test(v)); return t ? t.name : OTHER; }
  score(j) { return TIERS[j.tier].s + this.cat(j.cat).s + AGING * this.aging(j) + this.slaBoost(j); }
  // Overdue booster: slaB0 once the SLA is breached, plus slaBd for every full working day past it.
  slaBoost(j) {
    const c = this.st.cfg, r = this.rem(j);
    if (!(r < 0)) return 0;
    return (+c.slaB0 || 0) + (+c.slaBd || 0) * Math.floor(-r / Math.max(60, c.end - c.start));
  }
  urgent(j) { return this.cat(j.cat).s >= 400; }
  vipLate(j) { return j.tier === 'VIP' && !this.urgent(j); }
  // Locked = the team has started it (dispatcher's technician status or the tracker). "In Progress" in the source data
  // is shown as information only: there it can mean assigned, not on site (2026-11-12).
  locked(j) { const mt = this.st.meta[j.key] || {}, s = mt.stat; return (!!j.fin && mt.gx !== j.fin) || s === 'start' || s === 'checkin' || s === 'checkout'; }
  // Started jobs first, in the order they really happened: checked out (by check-out time), then the job the team is
  // working on (checked in / In Progress), then the one it is driving to. The other jobs keep their order after them.
  lockRank(j) { const co = this.coOf(j), s = (this.st.meta[j.key] || {}).stat; return co != null ? co : s === 'start' ? 3000 : 2000; }
  // Started work moves to the top of its team in the order it really happened (checked out by time, then checked in /
  // In Progress, then on the way). Only those cards move; the rest keep the dispatcher's order and stay in their team.
  liftStarted(P) { P.teams = P.teams.map(t => t.length ? this.lockFirst(t) : t); }
  lockFirst(ids) {
    const by = k => this._J.by.get(k), lk = ids.filter(k => by(k) && this.locked(by(k)));
    if (!lk.length) return ids;
    const pos = new Map(ids.map((k, n) => [k, n]));
    lk.sort((a, b) => this.lockRank(by(a)) - this.lockRank(by(b)) || pos.get(a) - pos.get(b));
    return lk.concat(ids.filter(k => !lk.includes(k)));
  }
  cmp = (a, b) => this.score(b) - this.score(a) || this.cat(b.cat).s - this.cat(a.cat).s || TIERS[b.tier].r - TIERS[a.tier].r || a.t - b.t;
  dur(j) { return this.cat(j.cat).min; }

  /* ---------- SLA ---------- */
  // SLA clock: from WO Created until WO Closed (closed WO leave the list), counted only inside working hours (start–end)
  // and paused while the customer asks to reschedule. VIP slaVip hours, everything else sla hours. "Soon" = nearH h or less left.
  slaMin(j) { const c = this.st.cfg; return (j.tier === 'VIP' ? c.slaVip : c.sla) * 60; }
  bizMin(a, b) {
    if (!(b > a)) return 0;
    const c = this.st.cfg, W = Math.max(0, c.end - c.start), cl = m => Math.min(c.end, Math.max(c.start, m));
    const A = new Date(a), Bd = new Date(b), ma = A.getHours() * 60 + A.getMinutes() + A.getSeconds() / 60, mb = Bd.getHours() * 60 + Bd.getMinutes() + Bd.getSeconds() / 60;
    const days = Math.round((new Date(Bd.getFullYear(), Bd.getMonth(), Bd.getDate()) - new Date(A.getFullYear(), A.getMonth(), A.getDate())) / 864e5);
    return days === 0 ? Math.max(0, cl(mb) - cl(ma)) : (c.end - cl(ma)) + (days - 1) * W + (cl(mb) - c.start);
  }
  rem(j) {
    if (!(j.t > 0)) return Infinity;
    const now = Date.now(), pz = ((this.st.meta[j.key] || {}).pz) || [];
    const used = this.bizMin(j.t, now) - pz.reduce((s, p) => s + this.bizMin(Math.max(p.a, j.t), p.b || now), 0);
    return this.slaMin(j) - Math.max(0, used);
  }
  soon(j) { const r = this.rem(j); return r >= 0 && r <= this.st.cfg.nearH * 60; }
  breached(j) { return this.rem(j) < 0; }
  urg = (a, b) => (this.soon(b) - this.soon(a)) || (this.soon(a) ? this.rem(a) - this.rem(b) : 0) || this.cmp(a, b);

  /* ---------- drive time ---------- */
  roadHit(a, b) { return this.st.cfg.roadOn ? this.road.get(a, b) : null; }
  // Car drive time, free-flow (OSRM or straight line ÷ speed), times the average traffic factor of the two end zones.
  travel(a, b) {
    if (!a || !b || !isFinite(a.lat) || !isFinite(b.lat)) return Math.max(5, +this.st.cfg.noLocMin || 30);   // a WO without location
    const cfg = this.st.cfg, r = this.roadHit(a, b), f = (this.zoneF(a) + this.zoneF(b)) / 2;
    if (r) return Math.max(r.min < 0.5 ? 0 : 1, Math.round(r.min * f));
    const d = hav(a, b) * cfg.road;
    return d < 0.05 ? 0 : Math.max(3, Math.round(d / Math.max(5, cfg.speed) * 60 * f));
  }
  // Traffic zone of a point: tourist centre (within tR km), else by customer density of its grid cell: top quarter of
  // cells = dense, next third = medium, the rest (rice fields, open land) = open.
  zoneOf(p) {
    const c = this.st.cfg;
    if (TOURIST.some(t => hav(p, { lat: t[1], lng: t[2] }) <= (+c.tR || 2.5))) return 'tour';
    const Z = this.zoneMap(); if (!Z) return 'mid';
    const k = this.M.cellOf(p.lat, p.lng, c.gridKm * 1000), n = Z.n.get(k[0] + ',' + k[1]) || 0;
    return n >= Z.hi ? 'dense' : n >= Z.mid ? 'mid' : 'open';
  }
  zoneF(p) {
    if (!p || !isFinite(p.lat)) return 1.4;
    const c = this.st.cfg, key = p.zk || (p.zk = p.lat.toFixed(4) + ',' + p.lng.toFixed(4)), Z = this.zoneMap(), cache = Z ? Z.f : (this._zf || (this._zf = new Map()));
    let z = cache.get(key); if (!z) { z = this.zoneOf(p); cache.set(key, z); }
    return +({ tour: c.zTour, dense: c.zDense, mid: c.zMid, open: c.zOpen }[z]) || 1.4;
  }
  zoneMap() {
    if (this._zone) return this._zone;
    const m = this._zm, bi = this._zbi, c = this.st.cfg;
    if (!m || !m.count) return null;
    const n = new Map();
    for (let i = 0; i < m.count; i++) {
      if (m.branch[i] !== bi || !isFinite(m.lat[i]) || !isFinite(m.lng[i])) continue;
      const k = this.M.cellOf(m.lat[i], m.lng[i], c.gridKm * 1000), key = k[0] + ',' + k[1];
      n.set(key, (n.get(key) || 0) + 1);
    }
    const v = [...n.values()].sort((a, b) => a - b), q = x => v.length ? v[Math.min(v.length - 1, Math.floor(v.length * x))] : Infinity;
    this._zone = { n, hi: q(0.75), mid: q(0.42), f: new Map() };
    return this._zone;
  }
  km(a, b) { if (!a || !b || !isFinite(a.lat) || !isFinite(b.lat)) return 0; const r = this.roadHit(a, b); return r && r.km != null ? r.km : hav(a, b) * this.st.cfg.road; }
  isRoad(a, b) { if (!a || !b || !isFinite(a.lat) || !isFinite(b.lat)) return false; return !!this.roadHit(a, b) || hav(a, b) < 0.05; }
  // Road-time matrices, one per compact block of neighbouring cells (≤ 90 points incl. the base). Pairs across blocks fall back to the estimate.
  ensureRoad(J, B) {
    const cfg = this.st.cfg;
    if (!cfg.roadOn || !J.list.length) return;
    const byCell = new Map();
    J.list.forEach(j => { if (j.noLoc || j.cell.c == null) return; if (!byCell.has(j.cell.key)) byCell.set(j.cell.key, { c: j.cell, pts: new Map() }); byCell.get(j.cell.key).pts.set(pk(j), j); });
    const left = [...byCell.values()].sort((a, b) => b.pts.size - a.pts.size), MAX = Math.max(20, 90 - (this._BS || [B]).length);
    while (left.length) {
      const seed = left[0].c;
      const dd = x => Math.max(Math.abs(x.c.c - seed.c), Math.abs(x.c.r - seed.r));
      left.sort((a, b) => dd(a) - dd(b) || b.pts.size - a.pts.size);
      let blk = [];
      while (left.length && (blk.length + left[0].pts.size <= MAX || !blk.length)) blk = blk.concat([...left.shift().pts.values()]);
      for (let s = 0; s < blk.length; s += MAX) {
        const pts = (this._BS || [B]).concat(blk.slice(s, s + MAX));
        const sig = cfg.osrm + '|' + pts.map(pk).sort().join(';');
        if (this._tq.has(sig)) continue;
        this._tq.add(sig);
        this.road.push(() => this.road.table(cfg.osrm, pts));
      }
      left.sort((a, b) => b.pts.size - a.pts.size);
    }
  }
  routeKey(ids, B) { return [B].concat(ids.map(k => this._J.by.get(k)).filter(Boolean)).map(pk).join(';'); }
  ensureRoutes(P, B) {
    const cfg = this.st.cfg;
    if (!cfg.roadOn || this.road.busy()) return;
    P.teams.forEach((ids, ti) => {
      if (!ids.length) return;
      const B = this.tbase(P, ti), key = this.routeKey(ids, B);
      if (this.road.geo.has(key) || this._rq.has(key)) return;
      this._rq.add(key);
      const pts = [B].concat(ids.map(k => this._J.by.get(k)).filter(j => j && !j.noLoc));
      this.road.push(() => this.road.route(cfg.osrm, key, pts));
    });
  }
  roadTick(fin) {
    this._need = null; this.ver++;
    const x = this._ctx;
    if (fin && x) {
      const P = this.st.plans[x.name];
      if (P && P.prov) {
        P.prov = false;
        if (this.road.m.size) {
          // Only a plan nobody has touched yet (created in the last 3 minutes, no changes) is re-run with road times.
          if (!this.readOnly && !Object.keys(P.manual || {}).length && !P.touched && Date.now() - (P.born || 0) < 180000) { const J = this._Jt || this._J; this.as(P, J, () => this.autoPlan(P, J, x.B, true)); this.note('New plan re-run with road drive times.'); }
          else this.note('Road drive times loaded: ETAs updated, the order of the jobs was kept.');
        }
        this.save();
      }
    }
    this.onChange();
  }

  /* ---------- grid cells ---------- */
  ringK(a, b) { const p = String(a).split(','), q = String(b).split(','); return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); }
  cellName(j) { return j.cell.c == null ? 'No location' : this.M.cellLabel(j.cell.key); }
  group(list) {
    const g = new Map();
    list.forEach(j => {
      if (!g.has(j.cell.key)) g.set(j.cell.key, { key: j.cell.key, jobs: [], score: 0, vip: 0, areas: new Set() });
      const x = g.get(j.cell.key); x.jobs.push(j); x.score += this.score(j); if (j.tier === 'VIP') x.vip++; if (j.area) x.areas.add(j.area);
    });
    return [...g.values()].sort((a, b) => b.jobs.length - a.jobs.length || b.score - a.score);
  }
  state(ids, B, i, P) {
    const s = this.fresh(i, P, B);
    ids.forEach(k => { const j = this._J.by.get(k); if (!j) return; this.put(s, j, this.fit(s, j)); });
    s.ids = ids;
    return s;
  }
  // Greedy: each job (already in score order) goes to the team that would finish it earliest within working hours.
  packInto(S, jobs) {
    const left = [];
    jobs.forEach(j => {
      let best = null;
      S.forEach(s => { const f = this.fit(s, j); if (this.ok(f) && (!best || f.end < best.f.end)) best = { s, f }; });
      if (best) this.put(best.s, j, best.f); else left.push(j);
    });
    return left;
  }
  // Working minutes in a team day, after the planned lunch.
  dayMin() { const c = this.st.cfg; return Math.max(60, c.end - c.start - (+c.lunchMin || 0)); }
  // Teams a cell needs: the smallest number of teams that fits every job of the cell into today's hours.
  needOf(jobs, B) {
    const cfg = this.st.cfg;
    if (!jobs.length) return { n: 0, left: 0, finish: cfg.start };
    let n = Math.max(1, Math.ceil(jobs.reduce((a, j) => a + this.dur(j), 0) / this.dayMin())), r = null;
    for (; n <= jobs.length; n++) {
      const S = Array.from({ length: n }, () => this.fresh(null, null, B));
      const left = this.packInto(S, jobs);
      r = { n, left: left.length, finish: Math.max(...S.map(s => s.t)) };
      if (!left.length) break;
    }
    return r;
  }
  // Busy cells: a cell holding more than gridMin open WO gets its own anchor team. Busy cells are ranked by the total score
  // of their jobs, so with too few teams the most important cells are staffed first. Other cells are sparse: their jobs go
  // to anchor teams in a neighbouring cell (8 directions) or to floaters.
  clusters(list, B) {
    const cfg = this.st.cfg, min = Math.max(0, Math.round(+cfg.gridMin || 0)), out = [], sparse = [];
    this.group(list).forEach(g => {
      // A cell holding an urgent VIP (Wiredown / Power) always counts as busy, so it gets a team even when it is quiet.
      if (g.jobs.length <= min && !g.jobs.some(j => j.tier === 'VIP' && this.urgent(j))) { sparse.push(...g.jobs); return; }
      const jobs = g.jobs.slice().sort(this.cmp), live = jobs.map(j => this.rem(j)).filter(r => r >= 0);
      const nd = this.needOf(jobs, this.nearUsedHub(jobs[0], B));
      out.push({ key: g.key, cells: [g.key], vipOnly: g.jobs.length <= min, jobs, load: jobs.reduce((a, j) => a + this.dur(j), 0), total: g.score, minRem: live.length ? Math.min(...live) : Infinity, breached: jobs.filter(j => this.breached(j)).length, need: nd.n, finish: nd.finish, left: nd.left });
    });
    out.sort((a, b) => b.total - a.total || b.jobs.length - a.jobs.length);
    const of = new Map(); out.forEach(c => of.set(c.key, c));
    return { list: out, of, sparse: sparse.sort(this.cmp) };
  }
  clusterInfo(B) {
    const sig = this.cfgSig();
    if (this._need && this._need.J === this._J && this._need.rv === this.road.ver && this._need.cv === sig) return this._need.v;
    const v = this.clusters(this._J.list, B);
    this._need = { J: this._J, rv: this.road.ver, cv: sig, v };
    return v;
  }
  cfgSig() { const c = this.st.cfg; return [c.start, c.end, c.lastBefore, JSON.stringify(c.crew || []), c.zTour, c.zDense, c.zMid, c.zOpen, c.tR, c.homeDetour, c.speed, c.road, c.roadOn, c.gridMin, c.lunchAt, c.lunchMin, c.slaB0, c.slaBd, c.sla, c.slaVip, c.nearH, c.nearM, c.nearDelay, Math.floor(Date.now() / 600000), JSON.stringify(c.dur), JSON.stringify(c.jobTypes || null), JSON.stringify(Object.values(this.st.meta).map(x => (x && x.aging ? x.aging.length : 0)))].join('|'); }

  /* ---------- planning ---------- */
  today() { return this._asDay || ymd(new Date()); }
  // The working day n days after today (local time), as yyyy-mm-dd.
  dayAfter(n) { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  // A plan prepared ahead for a later working day (usually the evening before).
  future(P) { return !!P && P.date > this.today(); }
  fmtDay(s, short) { const [y, mo, d] = String(s).split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString('en-GB', short ? { weekday: 'short', day: '2-digit', month: 'short' } : { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }); }
  // A plan belongs to the working day it was made for (P.date), not to the day the screen is opened. A new day never
  // replaces a plan by itself: a dispatcher prepares the next day's plan with "Prepare plan" (usually the evening
  // before); the morning keeps that plan as it is. Only when the last plan is from an earlier day does the board ask
  // a dispatcher to make today's plan. The very first plan of a branch is still made by itself.
  plan(m, bi, J, B) {
    const name = m.branches[bi] || 'Branch', day = this.today();
    let P = this.st.plans[name];
    this.stale = null;
    this.rolling = null;
    if (P && Array.isArray(P.home) && P.date < day) {
      this.stale = P.date; this.behind = false;
      if (!this.isLive() || this.readOnly) return null;
      return this.rollDay(name, P, J, B) ? this.plan(m, bi, J, B) : null;
    }
    // Viewers never build or change a plan: they see the shared one exactly as the dispatchers left it.
    if (this.readOnly) { this.behind = false; return P && P.date >= day && Array.isArray(P.home) ? P : null; }
    if (P && !Array.isArray(P.home)) P = null;
    if (!P) return this.makePlan(name, day, J, B, []);
    if (this.isLive() && !Array.isArray(P.tx)) {   // once: the names and technicians of the settings belong to this plan
      P.nm = (this.st.cfg.names || []).slice(); P.tx = (this.st.cfg.crew || []).map(x => x && (x.gx || x.gxn) ? { gx: x.gx || '', gxd: x.gxd || '', gxn: x.gxn || '' } : null);
      this.save();
    }
    if (!P.su && P.date >= day && !P.day) { P.su = this.suSnap(Math.max(P.teams.length, Math.round(+this.st.cfg.teams || 1))); this.save(); }
    this._ctx.P = P;
    if (!Array.isArray(P.tb)) P.tb = P.teams.map(() => 0);
    if (!Array.isArray(P.role)) P.role = P.teams.map((t, i) => P.home[i] ? 'anchor' : null);
    this.syncTeams(P);
    // One-time repair (2026-10-25): screens that read work orders from the old sheet marked CSV work orders as
    // closed. Forget those marks so the missing work orders are added back.
    if (P.goneV !== 2) { P.gone = {}; P.goneV = 2; }
    const known = new Set([...P.teams.flat(), ...P.next]);
    // Work orders that this screen's data does not have (unknown) or has but the plan does not (fresh). When the plan was
    // last built from newer data than this screen holds, this screen reloads its data first instead of changing the plan,
    // so an older screen never removes new work orders or brings back closed ones.
    const gone = P.gone || (P.gone = {});
    const isCx = k => !!(this.st.meta[k] || {}).cx;
    // 2026-11-19: a WO that dropped out because an earlier WO file did not list it comes back as soon as a NEWER WO file
    // lists it open again (it is marked BARU). A WO taken out because it was checked out in IDS stays out (the data
    // often still says Open after the visit); the dispatcher sees why in the "WO tertahan" panel and can add it back.
    const upAt = m.woUpdated || 0;
    Object.keys(gone).forEach(k => { if (upAt > gone[k] && J.by.has(k) && !known.has(k) && (this.st.meta[k] || {}).stat !== 'checkout' && !(m.woSrc === 'api' && P.doneK && P.doneK[k])) delete gone[k]; });   // live: every snapshot is newer, so finished work of the day before stays out until a dispatcher adds it
    const unknown = [...known].filter(k => !J.by.has(k) && !isCx(k));
    const fresh = J.list.filter(j => !known.has(j.key) && !gone[j.key] && !j.finT), inTeam = new Set(P.teams.flat()), finNew = J.list.filter(j => j.finT && !inTeam.has(j.key) && !(gone[j.key] && P.doneK && P.doneK[j.key]));   // 2026-12-15: a WO that dropped out earlier today comes back once GX One shows it finished by a team's technician   // also from H+1: done today by the team's technician
    this.behind = (unknown.length > 0 || fresh.length > 0) && (P.dataAt || 0) > (this.dataAt || 0) + (m.woSrc === 'api' ? 0 : 60000) && !this.skewOK;   // live: snapshot times come from one clock, so no tolerance
    if (this.behind) return P;
    let drop = unknown.length > 0 || [...known].some(isCx);
    const now = Date.now();
    unknown.forEach(k => { gone[k] = now; });
    [...known].filter(isCx).forEach(k => { delete P.manual[k]; delete P.why[k]; });
    Object.keys(gone).forEach(k => { if (now - gone[k] > 3 * 864e5 && !(m.woSrc === 'api' && P.doneK && P.doneK[k] && J.by.has(k))) delete gone[k]; });
    // 2026-12-15: what is needed to keep a team's WO in its list if its row later cannot be read back (see jobs()).
    let jsCh = false;
    if (P.date === day) {
      const JS = P.js || (P.js = {}), LO = P.lost || (P.lost = {});
      P.teams.forEach(t => t.forEach(k => {
        const j = J.by.get(k); if (!j) return;
        if (j.lost) { if (!LO[k]) { LO[k] = Date.now(); jsCh = true; } return; }
        if (!JS[k] && isFinite(j.lat) && isFinite(j.lng)) { JS[k] = [j.wo, j.cid, j.uid || '', String(j.name || '').slice(0, 60), j.area || '', +(+j.lat).toFixed(6), +(+j.lng).toFixed(6), j.cat || '', j.prob || '', j.tier || '', j.t || 0, j.tech || '', j.techId || '']; jsCh = true; }
      }));
    }
    // 2026-12-08: a WO of today's team list cancelled in GX One stays in that list as a greyed card (0 min).
    if (P.date === day && J.cxg && J.cxg.size) P.teams.forEach((t, i) => t.forEach(k => { if (!J.by.has(k) && J.cxg.has(k)) this.ghostAdd(P, i, k, 'cancel', J.cxg.get(k), 'Cancelled di GX One'); }));
    P.teams = P.teams.map(t => t.filter(k => J.by.has(k)));
    P.next = P.next.filter(k => J.by.has(k));
    const resch = P.date === day ? this.gxResched(P, J) : 0;
    P.teams.forEach((t, i) => { if (!t.length) P.home[i] = null; });
    const ghTidy = this.ghostTidy(P);
    if (drop || fresh.length) P.dataAt = Math.max(P.dataAt || 0, this.dataAt || 0);
    if (fresh.length) {
      // Marked "BARU" until a dispatcher checks it (2026-11-17): up = when the WO file was uploaded, at = when it joined.
      const add = P.added || (P.added = {}), at = Date.now(), up = m.woUpdated || at;
      fresh.forEach(j => { add[j.key] = { at, up }; });
      fresh.sort(this.cmp).forEach(j => { if (this.aside(P, j)) { P.next.push(j.key); P.why[j.key] = j.pend ? 'pending' : 'manual'; return; } if (!this.place(P, j, B)) { P.next.push(j.key); P.why[j.key] = 'internal'; } });
      // The log names each new WO and where it went, so the change log alone shows what an upload changed.
      const to = j => { const n = P.teams.findIndex(t => t.includes(j.key)); return j.wo + ' → ' + (n >= 0 ? this.tn(n) : 'H+1'); };
      this.note(fresh.length + ' new work order' + (fresh.length > 1 ? 's' : '') + ' added to the ' + name + ' plan: ' + fresh.slice(0, 15).map(to).join(', ') + (fresh.length > 15 ? ', …' : '') + '.');
    }
    // One-time catch-up (2026-11-17): WO that joined today's plan before the BARU mark existed (screens on the old
    // version placed them silently). Any WO created after the plan was made cannot be part of the base plan, so it is
    // marked too. A WO Created value without a time counts from the start of that day.
    if (P.addedV !== 1) {
      P.addedV = 1;
      const add = P.added || (P.added = {}), born = P.born || 0, late = [];
      [...P.teams.flat(), ...P.next].forEach(k => {
        const j = J.by.get(k); if (!j || add[k] || P.manual[k] || this.ciOf(j) != null || !(j.t > 0)) return;
        if (j.t > born) { add[k] = { at: Date.now(), up: m.woUpdated || Date.now(), late: true, made: j.t }; late.push(j); }
      });
      if (late.length) {
        const to = j => { const n = P.teams.findIndex(t => t.includes(j.key)); return j.wo + ' → ' + (n >= 0 ? this.tn(n) : 'H+1'); };
        this.note(late.length + ' WO yang masuk setelah plan dibuat ditandai BARU: ' + late.slice(0, 15).map(to).join(', ') + (late.length > 15 ? ', …' : '') + '.');
      }
      this._lateMarked = late.length;
    }
    const finPut = finNew.length && P.date === day ? this.gxFinPut(P, J, finNew) : 0;
    const filled = this.fillIdle(P, J);
    let tidied = false;
    if (P.added) { const inPlan = new Set([...P.teams.flat(), ...P.next]); Object.keys(P.added).forEach(k => { if (!inPlan.has(k)) { delete P.added[k]; tidied = true; } }); }
    if (fresh.length || drop || filled || tidied || resch || ghTidy || finPut || jsCh || this._lateMarked !== undefined) { this._lateMarked = undefined; this.save(); }
    return P;
  }
  // A WO that joined the plan after it was made (a later WO file upload) and that nobody has checked yet. The mark goes
  // when a dispatcher clicks "Sudah dicek", moves the WO by hand, or the technician checks in.
  isNew(P, j) {
    const a = P && P.added && P.added[j.key]; if (!a) return null;
    const mt = this.st.meta[j.key];
    if ((mt && mt.seenNew >= a.at) || this.ciOf(j) != null) return null;
    return a;
  }
  newList(P) { const J = this._J; return Object.keys((P && P.added) || {}).map(k => J && J.by.get(k)).filter(j => j && this.isNew(P, j)); }
  seenNew(P, js) {
    if (this.readOnly || !js.length) return;
    js.forEach(j => { this.meta(j.key).seenNew = P.added[j.key].at; });
    const w = j => j.wo + ' (' + (j.uid || j.cid) + ')';
    this.changed(js.length === 1 ? 'WO baru ' + w(js[0]) + ' ditandai sudah dicek.' : js.length + ' WO baru ditandai sudah dicek: ' + js.slice(0, 12).map(w).join(', ') + (js.length > 12 ? ', …' : '') + '.');
  }
  newBadge(e, P, j) {
    const a = this.isNew(P, j); if (!a) return null;
    const d = new Date(a.late ? a.made : a.up), t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return e('span', { key: 'new', title: a.late ? 'WO dibuat setelah plan hari ini dibuat (' + t + '), jadi masuk lewat upload berikutnya dan ditempatkan IDS otomatis. Cek tim dan urutannya, lalu klik Sudah dicek.' : 'WO tambahan dari upload file WO ' + t + '. Cek tim dan urutannya, lalu klik Sudah dicek.',
      style: { padding: '1px 7px', borderRadius: 3, background: NEW_C, color: '#FFFFFF', font: "700 10.5px 'Inter',system-ui,sans-serif", letterSpacing: '0.04em', whiteSpace: 'nowrap' } },
      a.late ? 'BARU · WO dibuat ' + t : 'BARU · ' + (this.isLive() ? 'GX One ' : 'upload ') + t);
  }
  // "WO baru" panel above the board: every unchecked WO from later uploads, newest upload first, where IDS put it.
  newBox(e, P, T) {
    const L = this.newList(P); if (!L.length) return null;
    const ro = this.readOnly, open = this.ui.newOpen !== false, where = new Map();
    T.forEach((t, n) => t.rows.forEach((r, i) => where.set(r.j.key, { n, i, r })));
    const btn = (key, label, onClick, solid) => e('button', { key, type: 'button', onClick, style: { padding: '3px 9px', border: '1px solid ' + NEW_C, borderRadius: 3, background: solid ? NEW_C : C.white, color: solid ? '#FFFFFF' : NEW_C, font: "600 11.5px 'Inter',system-ui,sans-serif", cursor: 'pointer', whiteSpace: 'nowrap' } }, label);
    const groups = new Map();
    L.forEach(j => { const a = P.added[j.key], up = a.late ? 0 : a.up; if (!groups.has(up)) groups.set(up, []); groups.get(up).push(j); });
    const nT = P.teams.length, moveOpts = { '': 'Move to…' };
    for (let n = 0; n < nT; n++) { moveOpts[n + ':next'] = this.tn(n) + ' · next stop'; moveOpts[n + ':last'] = this.tn(n) + ' · last stop'; }
    const day = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
    const row = j => {
      const w = where.get(j.key), lk = this.locked(j) && !P.next.includes(j.key);
      const place = w ? this.tn(w.n) + ' · stop ' + (w.i + 1) + ' · ETA ' + hm(w.r.arr) : P.next.includes(j.key) ? 'H+1 · ' + ({ pending: 'Pending', customer: 'customer request', manual: 'no location' }[P.why[j.key]] || 'tidak muat hari ini') : '—';
      const opts = { ...moveOpts }; if (!P.next.includes(j.key)) opts.next = 'Defer H+1';
      return e('div', { key: j.key, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', padding: '6px 0', borderTop: '1px solid ' + C.soft } },
        e('span', { style: { font: "600 12.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, minWidth: 150 } }, j.wo),
        e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.ink, minWidth: 120 } }, (j.uid || j.name || '—') + ' · CID ' + j.cid),
        e('span', { style: { font: SANS, color: C.muted, minWidth: 130 } }, [j.tier, j.cat, j.area].filter(Boolean).join(' · ')),
        e('span', { style: { font: "600 12px 'Inter',system-ui,sans-serif", color: w ? C.ink : C.warn, flex: '1 1 200px' } }, '→ ' + place),
        e('span', { style: { display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' } },
          btn('sh', 'Lihat', () => this.showOnBoard(j)),
          ro || lk ? null : e('select', { key: 'mv', value: '', 'aria-label': 'Move to', onChange: ev => { const v = ev.target.value; if (v === '') return; if (v === 'next') return this.move(P, j.key, 'next', null); const [t, x] = v.split(':'); this.move(P, j.key, +t, x === 'next' ? this.nextSlot(P, +t, j.key) : null); },
            style: { padding: '3px 5px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, fontSize: 11.5, cursor: 'pointer' } }, ...Object.entries(opts).map(([k, v]) => e('option', { key: k, value: k }, v))),
          ro ? null : btn('ok', '✓ Sudah dicek', () => this.seenNew(P, [j]), true)));
    };
    return e('div', { key: 'newbox', style: { border: '2px solid ' + NEW_C, borderRadius: 4, background: NEW_BG, padding: '8px 12px' } },
      e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        e('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          e('span', { style: { padding: '2px 8px', borderRadius: 3, background: NEW_C, color: '#FFFFFF', font: "700 12px 'Inter',system-ui,sans-serif" } }, 'WO BARU · ' + L.length),
          e('span', { style: { font: SANS, color: C.text } }, 'Masuk dari ' + (this.isLive() ? 'GX One' : 'upload file WO') + ' setelah plan dibuat dan sudah ditempatkan IDS otomatis. Cek tim dan urutannya, pindahkan kalau perlu, lalu klik Sudah dicek.')),
        e('span', { style: { display: 'flex', gap: 6 } },
          btn('tg', open ? 'Sembunyikan' : 'Tampilkan', () => { this.ui.newOpen = !open; this.onChange(); }),
          ro ? null : btn('all', '✓ Tandai semua sudah dicek (' + L.length + ')', () => this.seenNew(P, L), true))),
      open ? e('div', { style: { marginTop: 4 } }, ...[...groups.entries()].sort((a, b) => b[0] - a[0]).map(([up, js]) => {
        const d = new Date(up);
        return e('div', { key: 'g' + up, style: { marginTop: 6 } },
          e('div', { style: { font: "600 11px 'JetBrains Mono',ui-monospace,monospace", color: NEW_C, textTransform: 'uppercase', letterSpacing: '0.04em' } }, up ? (this.isLive() ? 'Masuk dari GX One ' : 'Upload file WO ') + day(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' · ' + js.length + ' WO' : 'Masuk sebelum tanda BARU aktif · WO dibuat setelah plan dibuat · ' + js.length + ' WO'),
          ...js.sort((a, b) => (where.has(a.key) ? 0 : 1) - (where.has(b.key) ? 0 : 1) || this.cmp(a, b)).map(row));
      })) : null);
  }
  // No WO waits in H+1 while a team has nothing to do (2026-11-16). A team is idle when it has no unfinished work: no job
  // at all (a team added after the plan was made, or one the plan left empty) or every job checked out. H+1 work with an
  // internal reason goes to idle teams, highest score first, spread so every idle team gets work before one takes
  // more; it is added at the end of their route, so no other team changes. Held back: Pending (rescheduled by dispatch),
  // customer reschedules, no location, and WO a dispatcher moved to H+1 by hand.
  fillIdle(P, J) {
    if (this.readOnly || !P || !Array.isArray(P.teams) || !P.next || !P.next.length) return 0;
    if (this.api && !(this.sh && this.sh.ready)) return 0;
    if (P.date && P.date < this.today()) return 0;
    this.syncTeams(P);
    const done = k => { const j = J.by.get(k); return !j || this.coOf(j) != null; };
    const idle = P.teams.map((t, i) => i).filter(i => P.teams[i].every(done));
    if (!idle.length) return 0;
    const pool = P.next.filter(k => (P.why[k] || 'internal') === 'internal' && !P.manual[k] && !this.forNext(P, k)).map(k => J.by.get(k)).filter(j => j && !j.pend && !j.noLoc).sort(this.cmp);
    if (!pool.length) return 0;
    const cfg = this.st.cfg, empty = new Set(idle.filter(i => !P.teams[i].length)), got = {}, S = new Map();
    const st = i => { if (!S.has(i)) S.set(i, this.fromNow(P, this.state(P.teams[i], this.tbase(P, i), i, P))); return S.get(i); };
    const moved = [];
    pool.forEach(j => {
      let best = null;
      idle.forEach(i => {
        const s = st(i), f = this.fit(s, j); if (!this.ok(f)) return;
        if (got[i] && f.hop > (+cfg.hop2 || Infinity)) return;
        const key = [got[i] ? 1 : 0, f.hop, f.end];
        if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && (key[1] < best.key[1] || (key[1] === best.key[1] && key[2] < best.key[2])))) best = { i, s, f, key };
      });
      if (!best) return;
      this.put(best.s, j, best.f); got[best.i] = (got[best.i] || 0) + 1;
      P.next = P.next.filter(k => k !== j.key); delete P.why[j.key];
      if (!P.home[best.i] && j.cell.c != null) { P.home[best.i] = j.cell.key; P.tb[best.i] = this.hubOf(best.i); if (P.role) P.role[best.i] = 'floater'; }
      moved.push(j.wo + ' → ' + this.tn(best.i));
    });
    // Teams that were completely empty were not briefed yet: their new route is put in a sensible driving order.
    Object.keys(got).forEach(i => { i = +i; if (empty.has(i) && P.teams[i].length > 1) P.teams[i] = this.tidy(P.teams[i], this.tbase(P, i)); });
    if (moved.length) this.note(moved.length + ' WO from H+1 given to idle team' + (Object.keys(got).length > 1 ? 's' : '') + ': ' + moved.slice(0, 8).join(', ') + (moved.length > 8 ? ' …' : '') + '.');
    return moved.length;
  }
  rollover(P, J) {
    let n = 0;
    const age = k => { if (!J.by.has(k)) return; const mt = this.meta(k); if (!mt.aging.includes(P.date)) { mt.aging.push(P.date); n++; } };
    P.next.forEach(k => { if (P.why[k] !== 'customer') age(k); });
    P.teams.flat().forEach(k => { const j = J.by.get(k); if (j && !j.prog && (this.st.meta[k] || {}).stat !== 'checkout') age(k); });
    Object.keys(this.st.meta).forEach(k => {
      const mt = this.st.meta[k];
      if (!this.otherBranchForce(k) && !J.by.has(k) && !(J.cxBy && J.cxBy.has(k)) && Object.values(this.st.plans).every(p => p === P || ![...p.teams.flat(), ...p.next].includes(k))) { delete this.st.meta[k]; return; }
      if (!mt.cx) mt.conf = 'none'; mt.stat = 'none'; delete mt.co; delete mt.coDay; delete mt.ci; delete mt.ciDay; delete mt.ciAuto; delete mt.noAuto; delete mt.coAuto; delete mt.noAutoCo; delete mt.coUndo; delete mt.reopen; delete mt.gx;
    });
    if (n) this.note(n + ' job' + (n > 1 ? 's' : '') + ' from ' + P.date + ' carried over with aging +' + AGING + ' (internal reason).');
  }
  // A new plan of branch `name` for working day `day`. `done` are work orders already checked out on the previous plan:
  // they are left out (and kept out when the data still lists them as open) so finished work is not sent out again.
  /* ---------- Closed / Cancelled / Rescheduled stay in the team list (2026-12-08) ----------
     Closed: the job stays a normal row, drive and work time counted (the technician went and sent the report).
     Cancelled (GX One or IDS) and Rescheduled (GX One Pending / Rescheduled, or IDS "Asks to reschedule"): the job leaves
     the route, so no drive and no work time are counted and the next ETAs move up, but a greyed card stays where it was
     for the rest of the day. A rescheduled WO is in H+1 as well, as a normal job. */
  ghostAdd(P, i, k, kind, j, why) {
    const G = P.ghost || (P.ghost = {}), L = G[i] || (G[i] = []);
    if (L.some(g => g.k === k)) return;
    const t = P.teams[i] || [], n = t.indexOf(k);
    L.push({ k, kind, why, at: Date.now(), after: n > 0 ? t[n - 1] : null, n: n < 0 ? t.length : n, wo: (j && j.wo) || k, uid: (j && j.uid) || '', cid: (j && j.cid) || '',
      name: (j && j.name) || '', area: (j && j.area) || '', cat: (j && j.cat) || '', by: this.user || '' });
  }
  ghostDrop(P, k) { const G = P.ghost || {}; Object.keys(G).forEach(i => { G[i] = (G[i] || []).filter(g => g.k !== k); if (!G[i].length) delete G[i]; }); }
  // A greyed card goes when its WO is back in a team (restored, or moved back by a dispatcher) or the team no longer exists.
  ghostTidy(P) {
    const G = P.ghost; if (!G) return false;
    const live = new Set(P.teams.flat()); let ch = false;
    Object.keys(G).forEach(i => {
      const keep = +i < P.teams.length ? (G[i] || []).filter(g => !live.has(g.k)) : [];
      if (keep.length !== (G[i] || []).length) { ch = true; if (keep.length) G[i] = keep; else delete G[i]; }
    });
    return ch;
  }
  ghosts(P, i) { return (P && P.ghost && P.ghost[i]) || []; }
  // GX One status Pending / Rescheduled reached while the WO was in a team list of today: out of the route (greyed card)
  // and into H+1. Only on the change: a WO that was already Pending when a dispatcher put it in a team stays there.
  gxResched(P, J) {
    const first = !P.pendS, prev = P.pendS || {}, now = {}, moved = [];
    P.teams.forEach((t, i) => t.slice().forEach(k => {
      const j = J.by.get(k); if (!j || !j.pend) return;
      now[k] = 1;
      if (first || prev[k] || !this.aside(P, j) || this.ciOf(j) != null || this.coOf(j) != null) return;
      this.ghostAdd(P, i, k, 'resched', j, 'GX One: ' + (j.raw || 'Pending'));
      P.teams[i] = P.teams[i].filter(x => x !== k); P.next.push(k); P.why[k] = 'pending'; delete P.manual[k];
      moved.push(j.wo + ' (' + this.tn(i) + ')');
    }));
    P.next.forEach(k => { const j = J.by.get(k); if (j && j.pend) now[k] = 1; });
    const ch = first || JSON.stringify(now) !== JSON.stringify(prev);
    P.pendS = now;
    if (moved.length) this.note('Rescheduled di GX One, keluar dari route dan masuk H+1 (kartu abu-abu tetap di list team): ' + moved.join(', ') + '.');
    return ch || moved.length > 0;
  }
  // Finished in GX One by a linked technician, never in the plan: into that team's list in the order of the day.
  gxFinPut(P, J, list) {
    const tm = this.techMap(P.teams.length, P), out = [], day = this.today();
    const at = j => { const g = this.gxRep(j), ci = g && g.ci > 0 && ymd(new Date(g.ci)) === day ? this.gxMin(g.ci) : null; return ci != null ? ci : this.finMin(j); };
    list.slice().sort((a, b) => a.fin - b.fin).forEach(j => {
      const i = tm.find(j.tech, j.techId);
      if (i == null || i >= P.teams.length) { (P.gone || (P.gone = {}))[j.key] = Date.now(); return; }
      P.next = P.next.filter(k => k !== j.key); if (P.gone) delete P.gone[j.key];
      const t = P.teams[i], T = at(j); let pos = 0;
      t.forEach((k, n) => { const x = J.by.get(k); if (!x) return; const co = this.coOf(x), d = co != null ? co : this.ciOf(x); if (d != null && d <= T) pos = n + 1; });
      t.splice(pos, 0, j.key); delete P.why[j.key];
      (P.gxT || (P.gxT = {}))[j.key] = techMark(j);
      if (!P.home[i] && j.cell.c != null) { P.home[i] = j.cell.key; if (P.tb) P.tb[i] = this.hubOf(i); }
      out.push(j.wo + ' → ' + this.tn(i));
    });
    if (out.length) this.note('WO yang di-assign langsung di GX One dan sudah ' + (list[0].raw || 'Closed') + ' dimasukkan ke list team teknisinya: ' + out.join(', ') + '.');
    return out.length;
  }
  makePlan(name, day, J, B, done, hold) {
    const ahead = day > this.today(), now = Date.now(), gone = {};
    const doneK = {}; (done || []).forEach(k => { gone[k] = now; doneK[k] = 1; });
    const JJ = done && done.length ? { ...J, list: J.list.filter(j => !gone[j.key]) } : J;
    const P = this.st.plans[name] = { date: day, teams: [], home: [], next: [], why: {}, manual: {}, prov: this.st.cfg.roadOn && this.road.busy(), reb: !ahead && this.nowMin() >= this.st.cfg.rebAt ? day : null };
    if (this.isLive()) { P.nm = []; P.tx = []; this._ctx.P = P; }
    this.autoPlan(P, JJ, B, false);
    if (!P.su) P.su = this.suSnap(); P.dataAt = this.dataAt || 0; P.doneK = doneK; P.hold = hold || {}; P.gone = gone; P.goneV = 2; P.addedV = 1; P.born = now; P.touched = false; P.v = MOD_V;
    this.note(this.type + ' plan for ' + name + ' on ' + this.fmtDay(day) + ' created: ' + P.teams.reduce((a, t) => a + t.length, 0) + ' jobs scheduled, ' + P.next.length + ' deferred' + (P.prov ? ' (provisional until road times load).' : '.'));
    this.save();
    return P;
  }
  /* ---------- a plan per date (2026-12-01, live mode) ----------
     plans[branch] is today's plan, plans[branch + '@' + date] tomorrow's (P.day = that date). Tomorrow's plan holds the WO
     of today's H+1 list (and, once a team's shift is over, the WO it never started), in teams by area, without names.
     It follows the H+1 list by itself; a dispatcher can already change it, name its teams and confirm customers. When
     the date changes it becomes today's plan; the WO left over from the day before are placed by area, marked "Terlewat". */
  nextKey() { return this._ctx.name + '@' + this.dayAfter(1); }
  // Already promised for tomorrow: never pulled into an idle team of today.
  forNext(P, k) {
    if (!this.isLive() || !P || P.day || !this._ctx) return false;
    const N = this.st.plans[this.nextKey()];
    return !!(N && N.manual && N.manual[k]) || (this.st.meta[k] || {}).conf === 'ok';
  }
  pickJobs(J, keys) {
    const sig = [...keys].sort().join(','), c = this._nj;
    if (c && c.J === J && c.sig === sig) return c.v;
    const list = J.list.filter(j => keys.has(j.key)), v = { ...J, list, by: new Map(list.map(j => [j.key, j])), cx: [], cxBy: new Map() };
    this._nj = { J, sig, v }; return v;
  }
  // Run a planning step as if plan N (with its names) and its jobs were on screen.
  as(N, J, fn) { const x = this._ctx, P0 = x.P, J0 = this._J; x.P = N; this._J = J; try { return fn(); } finally { x.P = P0; this._J = J0; } }
  nextPlan(P, J, B) {
    if (!this.isLive() || !P || P.day || P.date !== this.today()) return null;
    const day = this.dayAfter(1), name = this._ctx.name, key = name + '@' + day, now = this.nowMin(), G = P.gone || {};
    const write = !this.readOnly && this.active && !this.behind && (!this.api || (this.sh && this.sh.ready));
    let N = this.st.plans[key], dirty = false;
    if (N && !Array.isArray(N.home)) N = null;
    const late = P.teams.flatMap((ids, i) => now >= this.tend(i) + 30 ? ids.filter(k => { const j = J.by.get(k); return j && !this.locked(j) && !j.fin && this.coOf(j) == null; }) : []);
    const want = new Set(P.next.concat(late).filter(k => J.by.has(k) && !(G[k] && P.doneK && P.doneK[k])));
    const NJ = this.pickJobs(J, want);
    if (!write) {
      if (!N) return null;
      const V = { ...N, teams: N.teams.map(t => t.filter(k => NJ.by.has(k))), next: N.next.filter(k => NJ.by.has(k)) };
      return { P: V, J: NJ, key };
    }
    Object.keys(this.st.plans).forEach(k => { if (k.startsWith(name + '@') && k !== key) { delete this.st.plans[k]; dirty = true; } });
    const build = first => {
      const tx = N.tx, nm = N.nm;
      this.as(N, J, () => this.autoPlan(N, NJ, B, false));
      N.tx = tx; N.nm = nm; N.built = Date.now(); N.prov = this.st.cfg.roadOn && this.road.busy(); N.touched = false;
      if (first) this.note(this.type + ' plan ' + name + ' untuk ' + this.fmtDay(day) + ' dibuat otomatis per area: ' + N.teams.reduce((a, t) => a + t.length, 0) + ' WO di ' + N.teams.filter(t => t.length).length + ' team, ' + N.next.length + ' belum muat.');
      dirty = true;
    };
    if (!N) {
      N = this.st.plans[key] = { day, date: day, teams: [], home: [], tb: [], role: [], next: [], why: {}, manual: {}, over: {}, nm: [], tx: [], gxT: {}, gxL: {}, ev: {}, hold: {}, doneK: {}, gone: {}, goneV: 2, addedV: 1, born: Date.now(), v: MOD_V, su: this.suSnap(null, P) };
      build(true);
    } else {
      if (!N.su) { N.su = this.suSnap(null, P); dirty = true; }
      const nT = this.nTeams(N), n0 = N.teams.length;
      if (n0 > nT) { N.teams.slice(nT).flat().forEach(k => { N.next.push(k); N.why[k] = 'internal'; }); ['teams', 'home', 'tb', 'role'].forEach(f => { N[f] = (N[f] || []).slice(0, nT); }); dirty = true; }
      this.syncTeams(N); if (N.teams.length !== n0) dirty = true;
      const seen = new Set(), keep = k => { if (!want.has(k) || seen.has(k)) return false; seen.add(k); return true; };
      const before = N.teams.flat().length + N.next.length;
      N.teams = N.teams.map(t => t.filter(keep)); N.next = N.next.filter(keep);
      const gone = before - seen.size, add = [...want].filter(k => !seen.has(k)).concat(N.next.filter(k => N.why[k] === 'pending' && !this.aside(N, J.by.get(k))));
      const free = !N.touched && !Object.keys(N.manual || {}).length;
      // 2026-12-17: once built, the next day's plan is never rebuilt by itself (before: every data refresh more than 10 min
      // after the build reshuffled an untouched plan, so a reload at night moved every team). New WO are added to teams
      // with hours left, closed ones drop out; only Re-plan rebuilds it. Road drive times may still re-run a fresh plan.
      if (free && N.prov && this.road.m.size && !this.road.busy() && Date.now() - (N.built || 0) < 180000) build(false);
      else if (add.length || gone) {
        N.teams.forEach((t, i) => { if (!t.length) { N.home[i] = null; if (N.role) N.role[i] = null; } });
        const js = add.map(k => J.by.get(k)).sort(this.cmp); N.next = N.next.filter(k => !add.includes(k));
        this.as(N, J, () => js.forEach(j => {
          delete N.why[j.key];
          if (this.aside(N, j)) { N.next.push(j.key); N.why[j.key] = j.pend ? 'pending' : 'manual'; }
          else if (!this.place(N, j, B)) { N.next.push(j.key); N.why[j.key] = 'internal'; }
        }));
        Object.keys(N.manual).forEach(k => { if (!want.has(k)) delete N.manual[k]; });
        Object.keys(N.why).forEach(k => { if (!N.next.includes(k)) delete N.why[k]; });
        dirty = true;
      }
    }
    const over = {}; late.forEach(k => { over[k] = P.date; }); P.next.forEach(k => { if (P.over && P.over[k] && want.has(k)) over[k] = P.over[k]; });
    if (JSON.stringify(over) !== JSON.stringify(N.over || {})) { N.over = over; dirty = true; }
    if (dirty) this.save();
    return { P: N, J: NJ, key };
  }
  // The date changed: close the old plan and start today's, by the first dispatcher screen with the latest plan and data.
  rollDay(name, O, J, B) {
    const day = this.today(), sh = this.sh, wait = (t, force) => { this.rolling = { t, force }; clearTimeout(this._rollT); this._rollT = setTimeout(() => this.onChange(), 3000); return false; };
    if (!this.active) return wait('Menyiapkan plan hari ini…');
    if (this.api && !sh.unsupported && !(sh.on && Date.now() - (sh.lastOk || 0) < 30000)) {
      if (Date.now() - (this._rollPoll || 0) > 4000) { this._rollPoll = Date.now(); setTimeout(() => this.shPoll(true), 0); }
      return wait('Memuat plan bersama terbaru sebelum menyiapkan plan hari ini…' + (sh.err ? ' (' + sh.err + ')' : ''));
    }
    if (!this.ui.rollForce && Date.now() - (this.dataAt || 0) > 15 * 60000) {
      if (this._host && this._host.idsBehind) this._host.idsBehind();
      return wait('Memuat data WO terbaru dari GX One sebelum menyiapkan plan hari ini…', true);
    }
    const W = this._rollAt || (this._rollAt = {}), wk = name + '|' + day;
    if (!W[wk]) W[wk] = Date.now() + (this.api ? Math.random() * 9000 : 0);   // two screens rarely start at the same moment
    if (Date.now() < W[wk] && !this.ui.rollForce) return wait('Menyiapkan plan hari ini…');
    this.ui.rollForce = false;
    this.ui.settings = false; this.ui.drag = null; this.ui.drop = null;
    const from = O.date, N0 = this.st.plans[name + '@' + day], N = N0 && Array.isArray(N0.home) ? N0 : null, out = {};
    O.teams.flat().forEach(k => { const j = J.by.get(k); if (j && ((this.st.meta[k] || {}).stat === 'checkout' || j.fin)) out[k] = 1; });
    Object.keys(O.doneK || {}).concat(Object.keys(O.hold || {})).forEach(k => { if (J.by.has(k) && (O.gone || {})[k] && !O.teams.some(t => t.includes(k)) && !O.next.includes(k)) out[k] = 1; });
    const left = O.teams.flat().filter(k => J.by.has(k) && !out[k]);
    this.histFinal(O, J, B);
    this.rollMeta(O, N, J);
    let P;
    if (N) {
      const seen = new Set(), keep = k => { if (!J.by.has(k) || out[k] || seen.has(k)) return false; seen.add(k); return true; };
      P = JSON.parse(JSON.stringify(N)); ['day', 'built', 'prov', 'touched'].forEach(f => { delete P[f]; });
      P.teams = P.teams.map(t => t.filter(keep)); P.next = P.next.filter(keep);
      P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; if (P.role) P.role[i] = null; } });
      const now = Date.now(), gone = {}; Object.keys(out).forEach(k => { gone[k] = now; });
      Object.assign(P, { date: day, ev: {}, gone, doneK: { ...out }, hold: {}, goneV: 2, addedV: 1, born: now, dataAt: this.dataAt || 0, prov: false, reb: day, touched: false, added: {} });
      this.st.plans[name] = P;
      this.as(P, J, () => {
        this.syncTeams(P);
        left.filter(k => !seen.has(k)).map(k => J.by.get(k)).sort(this.cmp).forEach(j => {
          if (this.aside(P, j)) { P.next.push(j.key); P.why[j.key] = j.pend ? 'pending' : 'manual'; }
          else if (!this.place(P, j, B)) { P.next.push(j.key); P.why[j.key] = 'internal'; }
        });
      });
    } else P = this.makePlan(name, day, J, B, Object.keys(out), {});
    P.gxB = {}; J.list.forEach(j => { if (j.tech) P.gxB[j.key] = techMark(j); });   // assignments from before this day
    P.over = {}; left.forEach(k => { P.over[k] = from; });
    const all = new Set([...P.teams.flat(), ...P.next]);
    [O.over, N && N.over].forEach(v => Object.keys(v || {}).forEach(k => { if (all.has(k) && !P.over[k]) P.over[k] = v[k]; }));
    Object.keys(this.st.plans).forEach(k => { if (k.startsWith(name + '@') && k.slice(name.length + 1) <= day) delete this.st.plans[k]; });
    this._rolledAt = Date.now(); this.stale = null; this._nj = null; this._need = null; this._layer = null;
    const nl = left.filter(k => all.has(k)).length;
    this.note('Hari baru: plan ' + this.type + ' ' + name + ' ' + this.fmtDay(day) + ' dibuat otomatis per area' + (N ? ' dari plan besok' : '') + ': ' + P.teams.flat().length + ' WO di ' + P.teams.filter(t => t.length).length + ' team, ' + P.next.length + ' H+1' + (nl ? '; ' + nl + ' WO terlewat dari ' + this.fmtDay(from, true) + ' masuk ke team area hari ini' : '') + '. Nama team dan teknisi ' + ((P.nm || []).some(Boolean) ? 'memakai yang sudah diisi.' : 'dikosongkan.'));
    this.ver++; this.save();
    return true;
  }
  // Statuses of the day that ended are cleared, for the WO of that plan only (other branches keep theirs). Confirmations
  // given for tomorrow's WO stay, notes always stay.
  rollMeta(O, N, J) {
    const day = this.today(), nx = new Set(O.next), mine = new Set([...O.teams.flat(), ...O.next]), cus = k => !!(N && N.next.includes(k) && N.why[k] === 'customer');
    const age = k => { if (!J.by.has(k)) return; const mt = this.meta(k); if (!mt.aging) mt.aging = []; if (!mt.aging.includes(O.date)) mt.aging.push(O.date); };
    O.next.forEach(k => { if (O.why[k] !== 'customer') age(k); });
    O.teams.flat().forEach(k => { const j = J.by.get(k); if (j && !j.prog && !j.fin && (this.st.meta[k] || {}).stat !== 'checkout') age(k); });
    const others = Object.keys(this.st.plans).filter(n => this.st.plans[n] !== O && this.st.plans[n] !== N && Array.isArray(this.st.plans[n].teams)).map(n => new Set([...this.st.plans[n].teams.flat(), ...this.st.plans[n].next]));
    Object.keys(this.st.meta).forEach(k => {
      const mt = this.st.meta[k];
      if (k.startsWith('~idle:')) { if (!mt.idle || mt.idle.day < day) delete this.st.meta[k]; return; }
      if (others.some(s => s.has(k)) || this.otherBranchForce(k)) return;
      if (!J.by.has(k)) { if (!(J.cxBy && J.cxBy.has(k)) && !(mt.cx && Date.now() - mt.cx.at < 14 * 864e5)) delete this.st.meta[k]; return; }
      if (!mt.cx) mt.conf = mine.has(k) && nx.has(k) && (mt.conf !== 'resched' || cus(k)) ? mt.conf || 'none' : 'none';
      mt.stat = 'none'; ['co', 'coDay', 'ci', 'ciDay', 'ciAuto', 'noAuto', 'coAuto', 'noAutoCo', 'coUndo', 'reopen', 'gx', 'gxCi', 'onSite', 'fu'].forEach(f => { delete mt[f]; });
    });
  }

  /* ---------- daily history (apps-script/history.gs) ---------- */
  // One row per WO: [wo, cid, uid, name, area, type, tier, eta, end, check-in, check-out, status, confirmation, GX One, technician, over, note]
  histSnap(P, T, J) {
    const m = this._ctx.m, at = new Map(); T.forEach(t => t.rows.forEach(r => at.set(r.k, r)));
    const row = k => {
      const j = J.by.get(k), mt = this.st.meta[k] || {}, r = at.get(k), g = j && m.woRep && m.woRep.get(String(j.wo).toUpperCase()), o = j || { key: k }, ci = this.ciOf(o), co = this.coOf(o);
      return [j ? j.wo : k, j ? j.cid : '', j ? j.uid : '', j ? j.name : '', j ? j.area : '', j ? j.cat : '', j ? j.tier : '', r ? Math.round(r.arr) : null, r ? Math.round(r.end) : null, ci == null ? null : Math.round(ci), co == null ? null : Math.round(co), mt.stat || 'none', mt.conf || 'none', g ? g.rep || g.st : '', j ? j.tech || '' : '', (P.over && P.over[k]) || '', mt.note || '',
        // 2026-12-15: created in GX One, locked plan ETA, promised ETA and where the promise came from
        j && j.t > 0 ? j.t : null, P.e0 && P.e0[k] != null ? +P.e0[k] : null, P.e1 && P.e1[k] ? P.e1[k].m : null, P.e1 && P.e1[k] ? (P.e1[k].s === 'co' ? 'Check-out ' + (P.e1[k].after || 'WO sebelumnya') : 'Awal shift') : '',
        // 2026-12-16: reason of a late arrival (code, dispatcher note, 1 = read automatically)
        ...lw(k)];
    };
    const lw = k => {
      const i = P.teams.findIndex(t => t.includes(k)), t = T[i], idx = t ? t.rows.findIndex(r => r.k === k) : -1, j = J.by.get(k);
      if (idx < 0 || !j) return ['', '', 0];
      const x = this.punct(P, j, true); if (![x.plan, x.prom].some(y => y && (y.cls === 'late' || y.cls === 'wait'))) return ['', '', 0];
      const w = this.lateWhyOf(P, i, t.rows, idx); return [w.r, w.note || '', w.auto ? 1 : 0];
    };
    const teams = P.teams.map((ids, i) => ({ n: this.tn(i), t: this.techNames(i).map(x => linkOf(x).name).join(', '), h: (this.tbase(P, i) || {}).name || '', a: (this.workArea(P, i) || {}).name || '', rows: ids.map(row) })).map((t, i) => t.rows.length || t.t || t.n !== 'Team ' + (i + 1) ? t : null).filter(Boolean);
    const ghost = [];
    P.teams.forEach((ids, i) => this.ghosts(P, i).forEach(g => ghost.push([g.wo, g.cid, g.uid, g.name, g.area, g.cat, g.kind, g.why || '', g.at || 0, this.tn(i)])));
    return { v: 1, teams, ghost, next: P.next.map(k => { const j = J.by.get(k); return j ? [j.wo, j.cid, j.uid, j.name, j.area, j.cat, j.tier, P.why[k] || ''] : [k, '', '', '', '', '', '', '']; }) };
  }
  histSum(snap) {
    const L = snap.teams.filter(t => t.rows.length), rows = L.flatMap(t => t.rows);
    return { teams: L.length, wo: rows.length, done: rows.filter(r => r[10] != null || r[11] === 'checkout').length, technicians: snap.teams.map(t => t.t ? t.n + ': ' + t.t : /^Team \d+$/.test(t.n) ? '' : t.n).filter(Boolean).join('; ') };
  }
  histPublish(P, T) {
    if (!this.api || !this.api.histPost || !this.isLive() || this.readOnly || !this.active || !this.sh.on || P.day || P.date !== this.today()) return;
    const k = this._ctx.name + '|' + P.date, H = this._hp || (this._hp = {}), last = H[k];
    if (last && (last.busy || Date.now() - last.at < 5 * 60000)) return;
    let snap; try { snap = this.histSnap(P, T, this._J); } catch (e) { return; }
    const sig = JSON.stringify(snap); if (last && last.sig === sig) return;
    H[k] = { at: Date.now(), sig, busy: true };
    this.api.histPost({ type: this.type, branch: this._ctx.name, date: P.date, snap, sum: this.histSum(snap) })
      .then(h => { this._histErr = h && h.off ? 'off' : ''; }).catch(e => { H[k].sig = ''; this._histErr = (e && e.message) || 'failed'; }).finally(() => { H[k].busy = false; });
  }
  // The last state of a day that no screen saved (kept only when the history has nothing for that date).
  histFinal(O, J, B) {
    if (!this.api || !this.api.histPost) return;
    try {
      const V = { ...O, teams: O.teams.map(t => t.filter(k => J.by.has(k))) };
      const snap = this.as(O, J, () => { this._asDay = O.date; try { return this.histSnap(O, this.calc(V, B), J); } finally { this._asDay = null; } });
      this.api.histPost({ type: this.type, branch: this._ctx.name, date: O.date, snap, sum: this.histSum(snap), onlyNew: true }).catch(() => {});
    } catch (e) { this._asDay = null; }
  }
  histLoad(key, q) {
    const H = this._hist || (this._hist = {}), k = this._ctx.name + '|' + key, c = H[k];
    if (c && (c.busy || (c.err ? Date.now() - c.at < 20000 : Date.now() - c.at < 5 * 60000))) return c;
    const n = H[k] = { busy: true, v: c && c.v, at: Date.now() };
    if (!this.api || !this.api.hist) { n.busy = false; n.err = 'plan bersama tidak aktif'; return n; }
    this.api.hist(this.type, this._ctx.name, q).then(v => { n.v = v; n.err = ''; }).catch(e => { n.err = (e && e.message) || 'gagal'; }).finally(() => { n.busy = false; n.at = Date.now(); this.onChange(); });
    return n;
  }

  /* ---------- date / month / year filter above the board ---------- */
  dayKind() {
    if (!this.isLive() || !this.ui.day) return 'today';
    const d = this.ui.day, t = this.today();
    return d.length === 7 ? 'month' : d === t ? 'today' : d < t ? 'past' : d === this.dayAfter(1) ? 'next' : 'later';
  }
  setDay(d) {
    const t = this.today(), m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(d || ''); if (!m) return;
    if (m[3]) { const max = new Date(+m[1], +m[2], 0).getDate(); d = m[1] + '-' + m[2] + '-' + pad(Math.min(+m[3], max)); }
    this.ui.day = d === t ? null : d; this.ui.settings = false; this.ui.draft = null; this.ui.drag = null; this.ui.drop = null; this.ui.armed = false; this._layer = null; this._need = null; this.ver++; this.onChange();
  }
  dayText(d) { const [y, mo, x] = d.split('-').map(Number); return x ? new Date(y, mo - 1, x).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : new Date(y, mo - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }); }
  dayBar(e, N) {
    if (!this.isLive()) return null;
    const t = this.today(), cur = this.ui.day || t, [y, mo, dd0] = cur.split('-'), kind = this.dayKind(), tm = this.dayAfter(1);
    const sel = (k, label, val, opts, fn) => e('label', { key: k, style: { display: 'inline-flex', alignItems: 'center', gap: 5, font: SANS, color: C.muted } }, label,
      e('select', { value: val, 'aria-label': label, onChange: ev => fn(ev.target.value), style: { padding: '5px 7px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, ...opts.map(o => e('option', { key: o[0], value: o[0] }, o[1]))));
    const b = (k, label, d, on) => e('button', { key: k, type: 'button', 'aria-pressed': !!on, onClick: () => this.setDay(d), style: { padding: '5px 10px', border: '1px solid ' + (on ? C.ink : C.line), borderRadius: 3, background: on ? C.ink : C.white, color: on ? C.white : C.ink, font: SANS, cursor: 'pointer', whiteSpace: 'nowrap' } }, label);
    const step = n => { if (kind === 'month') { const d = new Date(+y, +mo - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); } return ymd(new Date(+y, +mo - 1, +dd0 + n)); };
    const days = new Date(+y, +mo, 0).getDate(), Y = new Date().getFullYear(), y0 = Math.min(2026, +y), yrs = Array.from({ length: Math.max(Y + 1, +y) - y0 + 1 }, (_, i) => String(y0 + i));
    const nWo = N ? N.P.teams.flat().length : 0, nTm = N ? N.P.teams.filter(x => x.length).length : 0;
    const note = { today: 'Plan hari ini', next: 'Plan besok, dibuat otomatis per area', past: 'History (tidak bisa diubah)', later: 'Belum ada plan per team', month: 'Rekap bulan' }[kind];
    return e('div', { key: 'daybar', role: 'group', 'aria-label': 'Filter tanggal plan', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', padding: '8px 10px', border: '1px solid ' + (kind === 'today' ? C.line : C.accDeep), borderRadius: 4, background: kind === 'today' ? C.paper : 'var(--gx-acc-bg)' } },
      b('pv', '◀', step(-1)),
      sel('d', 'Tanggal', kind === 'month' ? '' : dd0, [['', 'Semua']].concat(Array.from({ length: days }, (_, i) => [pad(i + 1), String(i + 1)])), v => this.setDay(y + '-' + mo + (v ? '-' + v : ''))),
      sel('m', 'Bulan', mo, Array.from({ length: 12 }, (_, i) => [pad(i + 1), new Date(2026, i, 1).toLocaleDateString('id-ID', { month: 'long' })]), v => this.setDay(y + '-' + v + (kind === 'month' ? '' : '-' + dd0))),
      sel('y', 'Tahun', y, yrs.map(v => [v, v]), v => this.setDay(v + '-' + mo + (kind === 'month' ? '' : '-' + dd0))),
      b('nx', '▶', step(1)),
      b('td', 'Hari ini', t, kind === 'today'), b('tm', 'Besok' + (N ? ' · ' + nWo + ' WO di ' + nTm + ' team' : ''), tm, kind === 'next'),
      e('span', { key: 'tx', style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.ink } }, this.dayText(cur)),
      e('span', { key: 'nt', style: { font: SANS, color: C.muted } }, note + (kind === 'today' && this._histErr === 'off' ? ' · history belum aktif (history.gs)' : kind === 'today' && this._histErr ? ' · history belum tersimpan: ' + this._histErr : '')));
  }
  histTable(e, heads, rows) {
    const th = { padding: '5px 6px', textAlign: 'left', font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted, borderBottom: '1px solid ' + C.line, whiteSpace: 'nowrap' }, td = { padding: '5px 6px', font: SANS, color: C.text, borderBottom: '1px solid ' + C.soft, verticalAlign: 'top' };
    return e('div', { style: { overflowX: 'auto' } }, e('table', { style: { width: '100%', borderCollapse: 'collapse' } },
      e('thead', null, e('tr', null, ...heads.map(h => e('th', { key: h, style: th }, h)))),
      e('tbody', null, ...rows.map((r, i) => e('tr', { key: i }, ...r.map((c, n) => e('td', { key: n, style: n === 0 ? { ...td, whiteSpace: 'nowrap' } : td }, c)))))));
  }
  histState(r, past) {
    const [ci, co, st, conf] = [r[9], r[10], r[11], r[12]];
    if (co != null || st === 'checkout') return ['Selesai' + (co != null ? ' ' + hm(co) : ''), C.good];
    if (ci != null || st === 'checkin') return ['Check-in' + (ci != null ? ' ' + hm(ci) : '') + ', belum check-out', C.warn];
    if (st === 'start') return ['Dalam perjalanan', C.warn];
    if (conf === 'resched') return ['Pelanggan minta reschedule', C.warn];
    if (conf === 'cancel') return ['Dibatalkan', C.muted];
    return past ? ['Terlewat', C.bad] : ['Belum dikerjakan', C.muted];
  }
  /* ---------- download of past days (2026-12-14) ----------
     One saved day, or every saved day of a month, as the same kind of Excel / CSV as today's board: every WO of every team
     with its status at the end of that day (done, checked in, missed...), the H+1 list and the cancelled / rescheduled ones. */
  histExport(days, label) {
    const tm = v => v == null || !isFinite(v) ? '' : hm(v), branch = this._ctx.name || '';
    const why = { pending: 'Pending', customer: 'Permintaan pelanggan', manual: 'Tanpa lokasi / ditambah manual', internal: 'Tidak muat' };
    const cols = ['Tanggal', 'Cabang', 'Tipe', 'Team', 'Teknisi (team)', 'Hub', 'Area kerja', 'Urutan', 'Nomor WO', 'CID', 'User ID', 'Pelanggan', 'Area', 'Pekerjaan', 'Prioritas',
      'ETA', 'Perkiraan selesai', 'Check-in', 'Check-out', 'Lama di lokasi (menit)', 'Hasil akhir hari itu', 'Status teknisi', 'Status pelanggan', 'Status GX One', 'Teknisi GX One',
      'Terlewat dari tanggal', 'Alasan H+1 / batal', 'Catatan', 'Tersimpan terakhir',
      'Dibuat di GX One', 'ETA (dikunci)', 'ETA dikunci saat', 'Selisih vs ETA (menit)', 'Ketepatan kedatangan',
      'Alasan terlambat', 'Catatan alasan', 'Alasan dari'];
    const whyN = {}; let lateN = 0;
    const WX = r => { const c = r[21] || ''; if (!c) return ['', '', '']; lateN++; whyN[c] = (whyN[c] || 0) + 1; return [LATE_WHY[c] || c, r[22] || '', r[23] ? 'Otomatis' : 'Dispatcher']; };
    const PX = r => { const x = this.histPunct(r), f = y => y ? [tm(y.base), y.d == null ? '' : y.d, y.cls ? PUNCT[y.cls][0] : ''] : ['', '', ''], a = f(x.plan), b = f(x.prom);
      return { x, cells: [created(r[17]), b[0], x.prom ? x.prom.src || '' : '', b[1], b[2]] }; };
    const cnt = () => ({ prom: { ontime: 0, late: 0, early: 0, miss: 0 } }), add = (c, x) => ['prom'].forEach(b => { const y = x[b]; if (y && y.cls && c[b][y.cls] != null) c[b][y.cls]++; });
    const cntCells = c => ['prom'].flatMap(b => [c[b].ontime, c[b].late, c[b].early, c[b].miss]);
    const pad8 = ['', '', '', '', ''];
    const wo = [], per = [], day = [];
    days.forEach(({ date, snap, at }) => {
      if (!snap) return;
      const saved = at ? new Date(at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      const dc = cnt();
      (snap.teams || []).forEach(t => {
        let done = 0; const tc = cnt();
        (t.rows || []).forEach((r, k) => {
          const st = this.histState(r, true)[0]; if (r[10] != null || r[11] === 'checkout') done++;
          const px = PX(r); add(tc, px.x); add(dc, px.x);
          wo.push([date, branch, this.type, t.n, t.t || '', t.h || '', t.a || '', k + 1, r[0], r[1], r[2] || '', r[3] || '', r[4] || '', r[5] || '', r[6] || '',
            tm(r[7]), tm(r[8]), tm(r[9]), tm(r[10]), r[9] != null && r[10] != null ? Math.max(0, Math.round(r[10] - r[9])) : '', st, STAT[r[11]] || '', CONF[r[12]] || '', r[13] || '', r[14] || '',
            r[15] || '', '', r[16] || '', saved, ...px.cells, ...WX(r)]);
        });
        if ((t.rows || []).length || t.t) per.push([date, branch, this.type, t.n, t.t || '', t.h || '', t.a || '', (t.rows || []).length, done, (t.rows || []).length - done, ...cntCells(tc)]);
      });
      (snap.ghost || []).forEach(g => wo.push([date, branch, this.type, g[9] || '', '', '', '', '', g[0], g[1], g[2] || '', g[3] || '', g[4] || '', g[5] || '', '', '', '', '', '', '',
        g[6] === 'cancel' ? 'Cancelled (tidak dikerjakan)' : 'Rescheduled (tidak dikerjakan)', '', '', '', '', '', g[7] || '', '', saved, ...pad8, '', '', '']));
      (snap.next || []).forEach(r => wo.push([date, branch, this.type, 'H+1', '', '', '', '', r[0], r[1], r[2] || '', r[3] || '', r[4] || '', r[5] || '', r[6] || '', '', '', '', '', '',
        'Tidak dijadwalkan hari itu (H+1)', '', '', '', '', '', why[r[7]] || 'Tidak muat', '', saved, ...pad8, '', '', '']));
      const S = this.histSum(snap);
      day.push([date, branch, this.type, S.teams, S.wo, S.done, S.wo - S.done, (snap.next || []).length, (snap.ghost || []).filter(g => g[6] === 'cancel').length, (snap.ghost || []).filter(g => g[6] !== 'cancel').length, S.technicians, saved, ...cntCells(dc)]);
    });
    // Percentages over the whole download, and the reasons of the late ones.
    const tot = cnt(); day.forEach(r => { const v = r.slice(-4); ['prom'].forEach((b, bi) => { ['ontime', 'late', 'early', 'miss'].forEach((c, ci) => { tot[b][c] += +v[bi * 4 + ci] || 0; }); }); });
    const rep = [];
    [['vs ETA', 'prom']].forEach(([l, b]) => { const y = tot[b], n = y.ontime + y.late + y.early + y.miss;
      rep.push([l, n, y.ontime, pctOf(y.ontime, n), y.late, pctOf(y.late, n), y.early, pctOf(y.early, n), y.miss, pctOf(y.miss, n)]); });
    const why2 = Object.keys(whyN).sort((a, b) => whyN[b] - whyN[a]).map(k => [LATE_WHY[k] || k, whyN[k], pctOf(whyN[k], lateN)]);
    return {
      file: 'IDS ' + this.type + ' ' + (branch || 'semua') + ' history ' + label,
      sheets: [
        { name: 'Work orders', cols, rows: wo, widths: { 'Pelanggan': 26, 'Nomor WO': 22, 'Teknisi (team)': 30, 'Teknisi GX One': 26, 'Catatan': 30, 'Area': 22, 'Hasil akhir hari itu': 30, 'Alasan H+1 / batal': 28 } },
        { name: 'Per hari', cols: ['Tanggal', 'Cabang', 'Tipe', 'Team', 'WO di team', 'Selesai', 'Belum selesai', 'H+1', 'Cancelled', 'Rescheduled', 'Teknisi', 'Tersimpan terakhir', 'Tepat waktu', 'Delay', 'Lebih cepat', 'Tidak didatangi'], rows: day, widths: { 'Teknisi': 60 } },
        { name: 'Ketepatan', cols: ['Patokan', 'WO dinilai', 'Tepat waktu', '% tepat waktu', 'Delay', '% delay', 'Lebih cepat', '% lebih cepat', 'Tidak didatangi', '% tidak didatangi'], rows: rep },
        { name: 'Alasan terlambat', cols: ['Alasan', 'Jumlah WO', '% dari WO terlambat'], rows: why2, widths: { 'Alasan': 44 } },
        { name: 'Per team', cols: ['Tanggal', 'Cabang', 'Tipe', 'Team', 'Teknisi', 'Hub', 'Area kerja', 'Jumlah WO', 'Selesai', 'Belum selesai', 'Tepat waktu', 'Delay', 'Lebih cepat', 'Tidak didatangi'], rows: per, widths: { 'Teknisi': 34 } },
      ],
    };
  }
  // Every saved day of a month, read one by one (the history answers one day at a time).
  async histMonthExport(kind, month, dates) {
    if (!this.onExport || !this.api || !this.api.hist || this.ui.hx) return;
    const out = [];
    this.ui.hx = { n: 0, of: dates.length, err: '' }; this.onChange();
    try {
      for (const date of dates) {
        const v = await this.api.hist(this.type, this._ctx.name, { date });
        if (v && v.snap) out.push({ date, snap: v.snap, at: v.at });
        this.ui.hx.n++; this.onChange();
      }
      if (!out.length) throw new Error('tidak ada history tersimpan di bulan ini');
      this.onExport(kind, this.histExport(out, month));
      this.ui.hx = null;
    } catch (e) { this.ui.hx = { n: 0, of: 0, err: (e && e.message) || 'gagal' }; setTimeout(() => { this.ui.hx = null; this.onChange(); }, 8000); }
    this.onChange();
  }
  histBtns(e, title, go) {
    if (!this.onExport) return null;
    const busy = !!(this.ui.hx && this.ui.hx.of), b = (k, label) => e('button', { key: k, type: 'button', disabled: busy, title: title + ' (' + label + ')', onClick: () => go(k),
      style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', border: '1px solid ' + C.line, borderRadius: 999, background: C.white, color: C.ink, font: "600 12px 'Inter',system-ui,sans-serif", cursor: busy ? 'wait' : 'pointer', whiteSpace: 'nowrap', opacity: busy ? 0.6 : 1 } },
      e('span', { 'aria-hidden': 'true' }, '\u2193'), label);
    const hx = this.ui.hx;
    return e('div', { key: 'hexp', role: 'group', 'aria-label': 'Download history', style: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } }, b('xlsx', 'Excel'), b('csv', 'CSV'),
      hx ? e('span', { style: { font: SANS, color: hx.err ? C.bad : C.muted } }, hx.err ? 'Download gagal: ' + hx.err + '.' : 'Mengambil history ' + hx.n + '/' + hx.of + ' hari…') : null);
  }
  // Punctuality of a saved row: { plan, prom } with cls ontime / early / late / miss (never arrived, not cancelled).
  histPunct(r) {
    const ci = r[9] != null ? +r[9] : null, gone = r[12] === 'cancel' || r[12] === 'resched';
    const one = base => { if (base == null) return null; const c = punctCls(ci, base); return { base, d: ci == null ? null : Math.round(ci - base), cls: c || (ci == null && r[10] == null && !gone ? 'miss' : null) }; };
    const b = r[19] != null ? +r[19] : r[18] != null ? +r[18] : null;
    return { plan: null, prom: b != null ? { ...one(b), src: r[19] != null ? r[20] || '' : 'ETA plan' } : null };
  }
  histView(e, P, N, J) {
    const kind = this.dayKind(), d = this.ui.day, msg = (t, tone) => e('p', { key: 'm', style: { margin: '10px 0', font: "400 13px/1.6 'Inter',system-ui,sans-serif", color: tone || C.muted } }, t);
    const off = 'History belum aktif: tambahkan file history.gs di Apps Script, jalankan gxHistSetup satu kali, lalu deploy versi baru.';
    if (kind === 'later') {
      const L = J.list.filter(j => j.dow === d && !j.fin).sort((a, b) => a.area.localeCompare(b.area) || this.cmp(a, b));
      return e('div', { key: 'hv' }, msg('Plan per team untuk tanggal ini dibuat otomatis satu hari sebelumnya, dari WO H+1 per area. ' + (L.length ? 'WO dengan date of work tanggal ini di GX One: ' + L.length + '.' : 'Belum ada WO dengan date of work tanggal ini di GX One.')),
        L.length ? this.histTable(e, ['WO', 'Pelanggan', 'Area', 'Job', 'Prioritas', 'Status GX One', 'Teknisi GX One'], L.map(j => [j.wo, (j.uid || j.name || '—') + ' · CID ' + j.cid, j.area, j.cat, j.tier, j.raw, j.tech || '—'])) : null);
    }
    if (kind === 'month') {
      const h = this.histLoad(d, { month: d }), t = this.today(), by = {};
      ((h.v && h.v.days) || []).forEach(x => { by[x.date] = [x.teams, x.wo, x.done, x.technicians]; });
      if (P && P.date === t && t.startsWith(d)) { const T = P.teams.flat(); by[t] = [P.teams.filter(x => x.length).length, T.length, T.filter(k => this.coOf(J.by.get(k) || { key: k }) != null).length, 'Hari ini']; }
      if (N && N.P.date.startsWith(d)) by[N.P.date] = [N.P.teams.filter(x => x.length).length, N.P.teams.flat().length, 0, 'Besok (plan otomatis)'];
      const dow = {}; J.list.forEach(j => { if (j.dow && !j.fin && j.dow.startsWith(d) && j.dow > this.dayAfter(1)) dow[j.dow] = (dow[j.dow] || 0) + 1; });
      Object.keys(dow).forEach(x => { if (!by[x]) by[x] = ['—', dow[x], 0, 'date of work di GX One']; });
      const L = Object.keys(by).sort(), saved = ((h.v && h.v.days) || []).map(x => x.date).filter(x => x < t).sort();
      return e('div', { key: 'hv' }, saved.length ? e('div', { key: 'hb', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '6px 0' } },
          e('span', { style: { font: SANS, color: C.muted } }, 'Download semua hari yang tersimpan di bulan ini (' + saved.length + ' hari, sebelum hari ini):'),
          this.histBtns(e, 'Download history ' + d, k => this.histMonthExport(k, d, saved))) : null,
        h.busy ? msg('Memuat history…') : null, h.err ? msg('History tidak bisa dibuka: ' + h.err + '.', C.bad) : null, h.v && h.v.off ? msg(off, C.warn) : null,
        L.length ? this.histTable(e, ['Tanggal', 'Team', 'WO', 'Selesai', 'Belum', 'Teknisi', ''], L.map(x => [this.dayText(x), by[x][0], by[x][1], by[x][2], x <= t ? by[x][1] - by[x][2] : '—', by[x][3] || '—',
          e('button', { type: 'button', onClick: () => this.setDay(x), style: { padding: '2px 9px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, 'Buka')])) : h.busy ? null : msg('Belum ada data di bulan ini.'));
    }
    const h = this.histLoad(d, { date: d }), sn = h.v && h.v.snap;
    if (!sn) return e('div', { key: 'hv' }, h.busy ? msg('Memuat history…') : h.err ? msg('History tidak bisa dibuka: ' + h.err + '.', C.bad) : h.v && h.v.off ? msg(off, C.warn) : msg('Tidak ada history tersimpan untuk tanggal ini. History mulai tersimpan sejak versi LIVE13 aktif, selama ada layar IDS yang dibuka hari itu.'));
    const q = String(this.ui.histQ || '').trim().toLowerCase(), hit = r => !q || r.some(x => String(x == null ? '' : x).toLowerCase().includes(q));
    const teams = sn.teams.map(t => ({ ...t, show: !q || [t.n, t.t].some(x => String(x).toLowerCase().includes(q)) ? t.rows : t.rows.filter(hit) })).filter(t => t.show.length || (!q && t.t));
    const sum = this.histSum(sn), nx = (sn.next || []).filter(hit), tm = x => x == null ? '—' : hm(x);
    return e('div', { key: 'hv', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
      e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px 14px', alignItems: 'center' } },
        e('span', { style: { font: "600 13px 'Inter',system-ui,sans-serif", color: C.ink } }, sum.teams + ' team · ' + sum.wo + ' WO · ' + sum.done + ' selesai · ' + (sum.wo - sum.done) + ' belum selesai'),
        (() => { const c = { prom: {} }; sn.teams.forEach(t => t.rows.forEach(r => { const x = this.histPunct(r); ['prom'].forEach(b => { const y = x[b]; if (y && y.cls) c[b][y.cls] = (c[b][y.cls] || 0) + 1; }); }));
          const f = (b, lab) => { const tot = Object.keys(c[b]).reduce((a, k) => a + c[b][k], 0); return tot ? lab + ': ' + ['ontime', 'late', 'early', 'miss'].map(k => PUNCT[k][0] + ' ' + (c[b][k] || 0) + ' (' + pctOf(c[b][k] || 0, tot) + ')').join(' · ') : ''; };
          const w = {}; let nl = 0; sn.teams.forEach(t => t.rows.forEach(r => { if (r[21]) { w[r[21]] = (w[r[21]] || 0) + 1; nl++; } }));
          const wt = nl ? 'Alasan terlambat: ' + Object.keys(w).sort((a, b) => w[b] - w[a]).map(k => (LATE_WHY[k] || k) + ' ' + w[k] + ' (' + pctOf(w[k], nl) + ')').join(' · ') : '';
          const t = [f('prom', 'Vs ETA')].filter(Boolean).join('  |  ');
          return t ? e('span', { style: { display: 'flex', flexDirection: 'column', gap: 2, font: "600 12px 'Inter',system-ui,sans-serif", color: C.text } }, e('span', null, t), wt ? e('span', { style: { color: C.muted } }, wt) : null) : null; })(),
        e('span', { style: { font: SANS, color: C.muted } }, 'Tersimpan terakhir ' + (h.v.at ? new Date(h.v.at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')),
        this.histBtns(e, 'Download history ' + d, k => this.onExport(k, this.histExport([{ date: d, snap: sn, at: h.v.at }], d))),
        e('input', { type: 'search', value: this.ui.histQ || '', placeholder: 'Cari WO, pelanggan, team, teknisi…', 'aria-label': 'Cari di history', onChange: ev => { this.ui.histQ = ev.target.value; this.onChange(); }, style: { flex: '1 1 220px', maxWidth: 340, padding: '6px 9px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS } })),
      ...teams.map((t, i) => e('section', { key: 't' + i, style: { border: '1px solid ' + C.line, borderRadius: 4, background: C.white, padding: '8px 10px' } },
        e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '3px 12px', marginBottom: 4 } },
          e('span', { style: { font: "700 13px 'Inter',system-ui,sans-serif", color: C.ink } }, t.n),
          e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: t.t ? C.ink : C.muted } }, 'Teknisi: ' + (t.t || (/^Team \d+$/.test(t.n) ? 'belum diisi' : t.n))),
          e('span', { style: { font: SANS, color: C.muted } }, [t.a, t.h, t.rows.length + ' WO'].filter(Boolean).join(' · '))),
        t.show.length ? this.histTable(e, ['WO', 'Dibuat', 'Pelanggan', 'Area', 'Job', 'ETA', 'Check-in', 'Check-out', 'Status', 'Ketepatan', 'GX One', 'Teknisi GX One', 'Catatan'], t.show.map(r => { const s = this.histState(r, true), px = this.histPunct(r), pc = y => y && y.cls ? e('span', { style: { color: PUNCT[y.cls][1], fontWeight: 600 } }, PUNCT[y.cls][0] + (y.d != null && y.cls !== 'ontime' ? ' ' + (y.d > 0 ? '+' : '') + y.d + 'm' : '')) : '—'; return [
          r[0], created(r[17]) || '—', (r[2] || r[3] || '—') + ' · CID ' + r[1], r[4], r[5] + ' · ' + r[6], tm(r[7]), tm(r[9]), tm(r[10]), e('span', { style: { color: s[1], fontWeight: 600 } }, s[0]), e('span', null, pc(px.prom)), r[13] || '—', r[14] || '—', [r[15] ? 'Terlewat dari ' + r[15] : '', r[16]].filter(Boolean).join('. ') || '—']; })) : null)),
      nx.length ? e('section', { key: 'nx', style: { border: '1px solid ' + C.warnLine, borderRadius: 4, background: C.white, padding: '8px 10px' } },
        e('div', { style: { font: "700 13px 'Inter',system-ui,sans-serif", color: C.warn, marginBottom: 4 } }, 'H+1 pada hari itu · ' + nx.length + ' WO'),
        this.histTable(e, ['WO', 'Pelanggan', 'Area', 'Job', 'Prioritas', 'Alasan'], nx.map(r => [r[0], (r[2] || r[3] || '—') + ' · CID ' + r[1], r[4], r[5], r[6], { pending: 'Pending', customer: 'permintaan pelanggan', manual: 'tanpa lokasi' }[r[7]] || 'tidak muat'])) ) : null);
  }
  // WO left over from an earlier day.
  overBadge(e, P, j) {
    const d = P && P.over && P.over[j.key]; if (!d || this.coOf(j) != null) return null;
    return e('span', { key: 'ov', title: 'Tidak selesai di plan ' + this.dayText(d) + '. Ditempatkan lagi ke team area ini, bukan ke team hari itu.', style: { padding: '1px 7px', borderRadius: 3, background: C.bad, color: '#FFFFFF', font: "700 10.5px 'Inter',system-ui,sans-serif", letterSpacing: '0.04em', whiteSpace: 'nowrap' } }, 'TERLEWAT ' + this.dayText(d).split(' ').slice(1, 3).join(' '));
  }
  // Checked out on this plan (tracker or dispatcher) while GX One has not confirmed it: where each one stood. It keeps that
  // place, at the top of its team, and is never sent to another team or to H+1. Earlier ones still open are carried along.
  holdOf(P, done) {
    const out = {}, J = this._J;
    if (!this.isLive()) return out;
    Object.keys(P.hold || {}).forEach(k => { if (J.by.has(k) && !(P.teams || []).some(t => t.includes(k))) out[k] = P.hold[k]; });
    P.teams.forEach((ids, i) => ids.forEach((k, n) => {
      const j = J.by.get(k), mt = this.st.meta[k] || {}; if (!j || j.fin || !done.includes(k)) return;
      out[k] = { i, n, name: this.tn(i), co: mt.co != null ? mt.co : null, day: P.date };
    }));
    return out;
  }
  // The held ones of team i that GX One still has open, in the order the team worked.
  holds(P, i) {
    if (!P.hold || !this.isLive()) return [];
    const J = this._J, nT = P.teams.length;
    return Object.keys(P.hold).filter(k => Math.min(P.hold[k].i, nT - 1) === i && P.doneK && P.doneK[k] && J.by.has(k) && !P.next.includes(k) && !P.teams.some(t => t.includes(k)))
      .sort((a, b) => P.hold[a].day < P.hold[b].day ? -1 : P.hold[a].day > P.hold[b].day ? 1 : P.hold[a].n - P.hold[b].n);
  }
  // Their cards: no ETA and no work time, so the route of the day is not changed by them.
  holdCards(e, P, i, span) {
    return this.holds(P, i).map(k => {
      const j = this._J.by.get(k), h = P.hold[k], g = this.gxCheck(j), m = this._ctx.m, r = m.woRep && m.woRep.get(String(j.wo).toUpperCase());
      const inner = e('div', { key: 'i', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '3px 8px', padding: '7px 9px', border: '1px dashed ' + C.warn, borderLeft: '4px solid ' + C.warn, borderRadius: 3, background: C.warnBg, font: SANS, color: C.text } },
        e('span', { style: { font: "700 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.warn, letterSpacing: '0.06em' } }, 'TERTAHAN'),
        e('span', { style: { font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink } }, j.wo),
        e('span', null, (j.uid || j.name || '—') + ' · CID ' + j.cid),
        e('span', { style: { flexBasis: '100%', color: C.muted } }, 'Check-out ' + (h.co != null ? hm(h.co) + ' ' : '') + this.fmtDay(h.day, true) + ', GX One masih ' + ((r && (r.rep || r.st)) || j.raw || 'open') + '. Tidak dihitung di ETA.'),
        this.readOnly ? null : e('button', { type: 'button', onClick: () => this.forceIn({ w: { wo: j.wo }, cid: j.cid, uid: j.uid, name: j.name, area: j.area, can: true, reasons: ['Check-out belum sesuai GX One.'], held: true }), style: { padding: '2px 8px', border: '1px solid ' + C.warn, borderRadius: 3, background: C.white, color: C.warn, font: SANS, cursor: 'pointer' } }, 'Kembalikan ke plan'));
      return span ? e('tr', { key: 'brkhold' + k, id: 'ids-hold-' + k }, e('td', { colSpan: span, style: { padding: '4px 6px' } }, inner)) : e('div', { key: 'brkhold' + k, id: 'ids-hold-' + k, style: { marginBottom: 6 } }, inner);
    });
  }
  // "Prepare plan": closes the current plan of the branch (jobs not done carry over with aging; statuses, check-in/out
  // times and customer confirmations of that day are cleared) and makes the plan for working day `day`. That plan is
  // kept as it is when its day comes; afterwards only Re-plan, Rebalance or a planning-setting Save change it.
  // Two clicks when it replaces today's plan; one click when the last plan is already from an earlier day.
  prepare(day) {
    const x = this._ctx, today = this.today();
    if (!x || !this._J || this.readOnly || this.behind || !day || day < today) return;
    const old = this.st.plans[x.name], live = old && Array.isArray(old.home) ? old : null;
    if (live && live.date >= day) return;
    if (live && live.date === today && !this.ui.prepArmed) {
      this.ui.prepArmed = true; clearTimeout(this._parm);
      this._parm = setTimeout(() => { this.ui.prepArmed = false; this.onChange(); }, 6000);
      return this.onChange();
    }
    clearTimeout(this._parm); this.ui.prepArmed = false;
    const done = live ? live.teams.flat().filter(k => (this.st.meta[k] || {}).stat === 'checkout') : [];
    const hold = live ? this.holdOf(live, done) : {};
    Object.keys(hold).forEach(k => { if (!done.includes(k)) done.push(k); });
    if (live) this.rollover(live, this._J);
    const P = this.makePlan(x.name, day, this._J, x.B, done, hold);
    this.note('Plan prepared by hand for ' + this.fmtDay(day) + (live ? '; the plan of ' + this.fmtDay(live.date) + ' was closed' : '') + (done.length ? ' (' + done.length + ' checked-out WO left out)' : '') + '.');
    this.ui.prepDay = null; this.stale = null;
    this._ctx.P = P; this.ver++; this.save(); this.onChange();
  }
  // "Keep this plan for today": the last plan is from an earlier day, but it is the schedule the dispatchers made the
  // evening before and sent to the field (planned on that day's board instead of with Prepare plan). It becomes today's
  // plan with the same teams and the same order: no re-plan. Work orders checked out on that day are taken out. Jobs that
  // were started or checked in on that day but not finished slipped a day: aging +200 (internal), like the day close.
  // Jobs nobody touched keep their score (no aging). Customer confirmations and notes stay (the evening follow-up is
  // for today); technician statuses, check-in/out times and breaks of that day are cleared. Closed work orders drop out
  // and new ones are added at the end of a fitting route, as on any morning.
  carryOver() {
    const x = this._ctx, today = this.today();
    if (!x || !this._J || this.readOnly || this.behind) return;
    const P = this.st.plans[x.name];
    if (!P || !Array.isArray(P.home) || P.date >= today) return;
    const J = this._J, from = P.date, done = [], slip = [];
    const hold = this.holdOf(P, P.teams.flat().filter(k => (this.st.meta[k] || {}).stat === 'checkout'));
    P.teams = P.teams.map(ids => ids.filter(k => {
      const st = (this.st.meta[k] || {}).stat;
      if (st === 'checkout') { done.push(k); return false; }
      if (st === 'start' || st === 'checkin') { const mt = this.meta(k); if (J.by.has(k) && !mt.aging.includes(from)) { mt.aging.push(from); slip.push(k); } }
      return true;
    }));
    P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; if (P.role) P.role[i] = null; } });
    const inPlan = new Set([...P.teams.flat(), ...P.next]);
    Object.keys(this.st.meta).forEach(k => {
      const mt = this.st.meta[k];
      if (!this.otherBranchForce(k) && !J.by.has(k) && !(J.cxBy && J.cxBy.has(k)) && !inPlan.has(k) && Object.values(this.st.plans).every(p => p === P || ![...p.teams.flat(), ...p.next].includes(k))) { delete this.st.meta[k]; return; }
      mt.stat = 'none'; delete mt.co; delete mt.coDay; delete mt.ci; delete mt.ciDay; delete mt.ciAuto; delete mt.noAuto; delete mt.coAuto; delete mt.noAutoCo; delete mt.coUndo; delete mt.reopen; delete mt.gx;
    });
    const gone = P.gone || (P.gone = {}), now = Date.now();
    P.doneK = {}; P.hold = hold; done.concat(Object.keys(hold)).forEach(k => { gone[k] = now; P.doneK[k] = 1; });
    P.date = today; P.ev = {}; delete P.ghost; delete P.pendS; delete P.e0; delete P.e1; delete P.epre; delete P.js; delete P.lost; P.prov = false; P.reb = this.nowMin() >= this.st.cfg.rebAt ? today : null; P.touched = true; P.v = MOD_V;
    this.stale = null; this.ui.newArmed = false;
    this.note('Plan of ' + this.fmtDay(from) + ' kept for ' + this.fmtDay(today) + ' as it was (same teams and order, no re-plan)' + (done.length ? '; ' + done.length + ' checked-out WO taken out' : '') + (slip.length ? '; ' + slip.length + ' WO started but not finished on ' + this.fmtDay(from, true) + ' got aging +' + AGING : '') + '. Customer confirmations and notes kept.');
    this.ver++; this.save(); this.onChange();
  }
  // Short message for actions that are not possible right now (shown on the Shared line).
  block(text) { this.sh.msg = { text, at: Date.now() }; this.onChange(); }
  // Kept out of the teams: no location, or Pending unless GX One gives it this very working day as date of work (2026-12-01).
  aside(P, j) { return !!j.noLoc || (!!j.pend && !(this.isLive() && j.dow && j.dow === P.date)); }
  // 1. Busy cells (more than gridMin WO), highest total score first: each gets one anchor team, then is topped up to the teams
  //    it needs, keeping floatPct of the teams back as floaters. 2. Each anchor team works its own cell, highest score first.
  // 3. Anchor teams with hours left take jobs from the 8 neighbouring cells (ring2 = 1), highest score first.
  // 4. Floaters (the reserve plus teams without a busy cell) take what is left anywhere, highest score first.
  // 5. Routes are put in order (tidy); a job that no longer fits the working day goes to H+1 with aging.
  autoPlan(P, J, B, keepLocked) {
    const cfg = this.st.cfg, nT = this.nTeams(P);
    if (this.isLive() && P.doneK && Object.keys(P.doneK).length) J = { ...J, list: J.list.filter(j => !P.doneK[j.key]) };   // held back: never planned again by itself
    const old = P.teams || [], oldHome = P.home || [], oldWhy = P.why || {}, oldTb = P.tb || [], oldRole = P.role || [];
    P.teams = Array.from({ length: nT }, () => []); P.home = Array(nT).fill(null); P.tb = Array(nT).fill(0); P.role = Array(nT).fill(null);
    P.why = {}; P.manual = {};
    const placed = new Set(), orphan = [];
    if (keepLocked) old.forEach((t, i) => t.forEach(k => {
      const j = J.by.get(k);
      if (!j || !this.locked(j)) return;
      placed.add(k);
      if (i >= nT) { orphan.push(k); return; } // its team was removed: never pile these onto another team
      P.teams[i].push(k);
      if (!P.home[i] && (oldHome[i] || j.cell.c != null)) { P.home[i] = oldHome[i] || j.cell.key; P.tb[i] = this.hubOf(i); P.role[i] = oldRole[i] || 'anchor'; }
    }));
    const hold = (keepLocked ? P.next || [] : []).filter(k => oldWhy[k] === 'customer' && J.by.has(k) && !placed.has(k));
    hold.forEach(k => placed.add(k));
    // Assigned in GX One: straight into the technician's team, before anything else is planned.
    const hadT = P.gxT || {}; P.gxT = {};
    const tmap = this.techMap(nT);
    if (this.isLive() && tmap.size) J.list.slice().sort(this.cmp).forEach(j => { const was = hadT[j.key], m = techMark(j); if (was === '=' + m) P.gxT[j.key] = was; if (placed.has(j.key) || was !== m) return; const i = this.techTeam(P, j, tmap); if (i == null) return; placed.add(j.key); this.techPut(P, i, j); });
    const side = J.list.filter(j => this.aside(P, j) && !placed.has(j.key)).map(j => j.key);   // Pending / no location: H+1
    side.forEach(k => placed.add(k));
    const CX = this.clusters(J.list.filter(j => !placed.has(j.key)), B);
    const reserve = CX.list.length ? Math.min(nT - 1, Math.round(nT * (+cfg.floatPct || 0) / 100)) : 0;
    let gridLeft = nT - reserve - P.home.filter(Boolean).length;
    const free = () => P.teams.map((t, i) => i).filter(i => !P.home[i] && !P.teams[i].length);
    const reach = (i, j) => this.tstart(i) + this.travel(this.tbase(P, i), j);
    const assign = (i, c) => { P.home[i] = c.key; P.tb[i] = this.hubOf(i); P.role[i] = 'anchor'; c.mine.push(i); gridLeft--; };
    const take = c => {
      if (gridLeft <= 0) return false;
      const f = free(); if (!f.length) return false;
      f.sort((a, b) => reach(a, c.jobs[0]) - reach(b, c.jobs[0]));
      assign(f[0], c); return true;
    };
    CX.list.forEach(c => { c.mine = P.home.map((h, i) => h === c.key ? i : -1).filter(i => i >= 0); });
    // First team per busy cell. Which cells get a team is decided by score (CX.list order); which team goes where is then
    // matched across all those cells, shortest drive from the team's own hub first, so a hub team serves the cells near it.
    // Cells holding an urgent VIP (Wiredown, Power) are served first, by the team that reaches them soonest.
    CX.list.forEach(c => { if (!c.mine.length && c.jobs.some(j => j.tier === 'VIP' && this.urgent(j))) take(c); });
    const want = [];
    CX.list.forEach(c => { if (!c.mine.length && want.length < Math.min(gridLeft, free().length)) want.push(c); });
    while (want.length && gridLeft > 0) {
      let best = null;
      free().forEach(i => want.forEach((c, n) => { const r = reach(i, c.jobs[0]); if (!best || r < best.r) best = { i, c, n, r }; }));
      if (!best) break;
      assign(best.i, best.c); want.splice(best.n, 1);
    }
    CX.list.forEach(c => { while (c.mine.length < c.need && take(c)); });
    const S = new Map(), st = i => { if (!S.has(i)) S.set(i, this.state(P.teams[i], this.tbase(P, i), i, P)); return S.get(i); };
    let rest = [];
    CX.list.forEach(c => { if (!c.mine.length) rest.push(...c.jobs); else rest.push(...this.packInto(c.mine.map(st), c.jobs)); });
    rest = rest.concat(CX.sparse).sort(this.cmp);
    // A team sent to a quiet cell only for its urgent VIP works as a floater once the VIP is done.
    CX.list.forEach(c => { if (c.vipOnly) c.mine.forEach(i => { P.role[i] = 'floater'; }); });
    const better = (x, y) => !y || x.f.hop < y.f.hop || (x.f.hop === y.f.hop && x.f.end < y.f.end);
    const anchors = P.teams.map((t, i) => i).filter(i => P.home[i] && P.role[i] !== 'floater'), rest2 = [];
    rest.forEach(j => {
      let best = null;
      anchors.forEach(i => {
        if (this.ringK(P.home[i], j.cell.key) > Math.max(0, +cfg.ring2 || 0)) return;
        const s = st(i), f = this.fit(s, j);
        if (this.ok(f) && better({ f }, best)) best = { s, f };
      });
      if (best) this.put(best.s, j, best.f); else rest2.push(j);
    });
    const fl = free().concat(P.teams.map((t, i) => i).filter(i => P.role[i] === 'floater' && P.teams[i].length)), rest3 = [];
    rest2.forEach(j => {
      let best = null;
      fl.forEach(i => {
        const s = st(i), f = this.fit(s, j);
        if (!this.ok(f) || (s.ids.length && f.hop > (+cfg.hop2 || Infinity))) return;
        if (better({ f }, best)) best = { i, s, f };
      });
      if (!best) { rest3.push(j); return; }
      this.put(best.s, j, best.f);
      if (!P.home[best.i]) { P.home[best.i] = j.cell.key; P.role[best.i] = 'floater'; P.tb[best.i] = this.hubOf(best.i); }
    });
    P.teams = P.teams.map((ids, i) => ids.length ? this.tidy(ids, this.tbase(P, i)) : ids);
    const over = [];
    P.teams = P.teams.map((ids, i) => { if (!ids.length) return ids; const r = this.fitRoute(P, i, ids); over.push(...r.drop); return r.keep; });
    P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; P.role[i] = null; } });
    // 6. Every team with hours left (anchor or floater) picks up work on the way back to its base: each pick must bring it
    //    closer to the base, cost at most homeDetour extra minutes and start by the last-start time (cut, 1 h before the
    //    end of the day); the highest score among those goes first. Teams that are free earliest choose first.
    P.ret = {};
    const pool = rest3.map(j => j.key).concat(over).map(k => J.by.get(k)).filter(Boolean);
    const fin = i => this.state(P.teams[i], this.tbase(P, i), i, P).t;
    P.teams.map((ids, i) => i).filter(i => P.teams[i].length).sort((a, b) => fin(a) - fin(b)).forEach(i => {
      const ids = P.teams[i];
      const base = this.tbase(P, i), s = this.state(ids, base, i, P);
      for (;;) {
        const dHome = this.travel(s.pos, base);
        let best = null;
        pool.forEach((j, n) => {
          const back = this.travel(j, base); if (back >= dHome) return;
          const det = this.travel(s.pos, j) + back - dHome; if (det > Math.max(0, +cfg.homeDetour || 0)) return;
          const f = this.fit(s, j); if (!this.ok(f)) return;
          const sc = this.score(j);
          if (!best || sc > best.sc || (sc === best.sc && det < best.det)) best = { n, j, f, sc, det };
        });
        if (!best) break;
        this.put(s, best.j, best.f); P.ret[best.j.key] = true; pool.splice(best.n, 1);
      }
    });
    // 7. Nearby first: inside each route, a job within nearM metres of the one just finished is done next (with safeguards).
    P.near = {}; P.nearSave = {};
    P.teams = P.teams.map((ids, i) => ids.length ? this.nearPass(P, i, ids) : ids);
    const left = new Set(pool.map(j => j.key)), rest3k = rest3.map(j => j.key).filter(k => left.has(k)), overk = over.filter(k => left.has(k));
    rest3k.concat(overk, orphan).forEach(k => { P.why[k] = 'internal'; });
    hold.forEach(k => { P.why[k] = 'customer'; });
    side.forEach(k => { P.why[k] = (J.by.get(k) || {}).pend ? 'pending' : 'manual'; });
    P.next = rest3k.concat(overk, orphan, hold, side);
    P.dataAt = Math.max(P.dataAt || 0, this.dataAt || 0);
    if (orphan.length) this.note(orphan.length + ' started job' + (orphan.length > 1 ? 's' : '') + ' belonged to a removed team; moved to H+1 for the dispatcher to reassign.');
  }
  // Work added during the day cannot start in the past (live mode): after hours it does not fit and waits in H+1.
  fromNow(P, s) {
    if (!this.isLive() || !P || P.date !== this.today()) return s;
    s.t = Math.max(s.t, this.nowMin());
    while (s.k.i < s.E.length && s.E[s.k.i].end != null && s.E[s.k.i].end <= s.t && s.E[s.k.i].type !== 'mass') s.k.i++;
    return s;
  }
  // Walk a route in order. A job not yet started that no longer fits the working day is dropped; started jobs always stay.
  fitRoute(P, i, ids) {
    const s = this.fresh(i, P, this.tbase(P, i)), drop = [];
    ids.forEach(k => { const j = this._J.by.get(k); if (!j) return; const f = this.fit(s, j); if (this.locked(j) || (P.gxT && P.gxT[k]) || this.ok(f)) this.put(s, j, f); else drop.push(k); });
    return { keep: s.ids, drop };
  }
  // A work order that appears during the day joins the anchor team of its own cell, then one in a neighbouring cell (ring),
  // then a floater, then a free team. It always joins the end of the route (urgent VIP too), so the schedule already
  // given to the field is not disturbed.
  place(P, j, B) {
    // Assigned in GX One: its technician's team, also when the day is full (the board flags it).
    const gt = this.techTeam(P, j); if (gt != null && !this.techDone(P, j) && (P.gxL || {})[this.linkMark(P, gt, j)] === gt) { this.techPut(P, gt, j); return true; }
    const cfg = this.st.cfg, J = this._J;
    let best = null;
    P.teams.forEach((ids, i) => {
      if (!P.home[i]) return;
      const fl = (P.role || [])[i] === 'floater', ring = this.ringK(P.home[i], j.cell.key);
      if (!fl && ring > Math.max(0, +cfg.ring || 0)) return;
      const s = this.fromNow(P, this.state(ids.slice(), this.tbase(P, i), i, P)), f = this.fit(s, j);
      if (!this.ok(f) || (ids.length && f.hop > (fl ? cfg.hop2 : cfg.maxHop))) return;
      const r = (fl ? (+cfg.ring || 0) + 1 : ring) * 1e4 + f.hop;
      if (!best || r < best.r) best = { ids, r };
    });
    // 2026-11-10: every new work order, urgent VIP included, is an addition at the end of a route; the dispatcher moves
    // an urgent one forward by hand when needed.
    if (best) { best.ids.push(j.key); return true; }
    const i = P.teams.findIndex((ids, n) => !P.home[n] && !ids.length);
    if (i >= 0 && this.ok(this.fit(this.fromNow(P, this.fresh(i, P, this.tbase(P, i))), j))) {
      P.teams[i].push(j.key); P.home[i] = j.cell.key; P.tb[i] = this.hubOf(i); if (P.role) P.role[i] = 'floater'; return true;
    }
    return false;
  }
  // Route order: started (locked) jobs as they are, then urgent VIP (Wiredown / Power), then every other job by score, highest
  // first (equal scores: nearest next stop), then non-urgent VIP after the existing work, then customers who did not answer.
  tidy(ids, B, ret) {
    const J = this._J, by = k => J.by.get(k), nr = k => (this.st.meta[k] || {}).conf === 'noresp', R = ret || {};
    const lk = ids.filter(k => this.locked(by(k))), back = ids.filter(k => !this.locked(by(k)) && R[k]), free = ids.filter(k => !this.locked(by(k)) && !R[k]);
    const top = free.filter(k => !nr(k) && by(k).tier === 'VIP' && this.urgent(by(k)));
    const late = free.filter(k => !nr(k) && this.vipLate(by(k)));
    const mid = free.filter(k => !nr(k) && !top.includes(k) && !late.includes(k));
    const out = this.lockFirst(lk);
    let pos = out.length ? by(out[out.length - 1]) : B;
    const byScore = list => {
      const L = list.map(k => ({ k, s: this.score(by(k)) }));
      while (L.length) {
        const hi = Math.max(...L.map(x => x.s));
        let bi = -1, bt = Infinity;
        L.forEach((x, n) => { if (x.s !== hi) return; const t = this.travel(pos, by(x.k)); if (t < bt) { bt = t; bi = n; } });
        const k = L.splice(bi, 1)[0].k; out.push(k); pos = by(k);
      }
    };
    byScore(top); byScore(mid); byScore(late);
    const L = free.filter(nr);
    while (L.length) { L.sort((a, b) => this.travel(pos, by(a)) - this.travel(pos, by(b))); const k = L.shift(); out.push(k); pos = by(k); }
    return out.concat(back);
  }

  /* ---------- nearby first ---------- */
  // Arrival / finish of every job of a route, in order (same timing as the board).
  sim(P, i, ids) {
    const s = this.fresh(i, P, this.tbase(P, i)), out = new Map();
    ids.forEach(k => { const j = this._J.by.get(k); if (!j) return; const f = this.fit(s, j); out.set(k, { arr: f.arr, end: f.end, ok: this.ok(f) || this.locked(j) }); this.put(s, j, f); });
    return out;
  }
  // Minutes until the SLA is due, as a clock time today (Infinity when it is due on a later day).
  dueToday(j) { const r = this.rem(j), left = Math.max(0, this.st.cfg.end - this.nowMin()); return r <= left ? this.nowMin() + r : Infinity; }
  // Is order `b` acceptable compared with order `a`? Every job that fitted still fits, no job that met its SLA misses it,
  // urgent VIP arrive no later, and a job with a higher score than the moved one waits at most nearDelay minutes more.
  // Returns null when not allowed, else { delay, by }: the longest extra wait of a higher-priority job, and which one.
  swapCost(P, i, a, b, moved) {
    const A = this.sim(P, i, a), Bm = this.sim(P, i, b), J = this._J, sc = this.score(J.by.get(moved));
    let delay = 0, by = null;
    for (const [k, x] of A) {
      const y = Bm.get(k), j = J.by.get(k);
      if (!y || !j) return null;
      if (x.ok && !y.ok) return null;
      const due = this.dueToday(j);
      if (x.end <= due && y.end > due) return null;
      if (k === moved) continue;
      if (y.arr > x.arr + 0.5) {
        if (j.tier === 'VIP' && this.urgent(j)) return null;
        if (this.score(j) > sc && y.arr - x.arr > delay) { delay = y.arr - x.arr; by = k; }
      }
    }
    return { delay: Math.round(delay), by };
  }
  safeSwap(P, i, a, b, moved) { const c = this.swapCost(P, i, a, b, moved); return !!c && c.delay <= Math.max(0, +this.st.cfg.nearDelay || 0); }
  // Metres between two jobs (straight line; the radius is about "same street", not the road network).
  metres(a, b) { return Math.round(hav(a, b) * 1000); }
  // A job that may be pulled forward: not started, not waiting for the customer to answer.
  pullable(k) { const j = this._J.by.get(k); return !!j && !this.locked(j) && (this.st.meta[k] || {}).conf !== 'noresp'; }
  // After each job, a not-yet-started job within nearM metres goes next when safeSwap allows it (nearest first).
  // Repeats from the job pulled in, so a group of nearby jobs is done in one visit.
  nearPass(P, i, ids) {
    const R = Math.max(0, +this.st.cfg.nearM || 0), J = this._J;
    if (!R || ids.length < 3) return ids;
    let order = ids.slice();
    const pulled = {};
    for (let p = 0; p < order.length - 2; p++) {
      const c = J.by.get(order[p]); if (!c) continue;
      if (order[p + 1] && this.metres(c, J.by.get(order[p + 1])) <= R) continue;   // already next door
      const cand = order.slice(p + 2).filter(k => this.pullable(k) && this.metres(c, J.by.get(k)) <= R)
        .sort((x, y) => this.metres(c, J.by.get(x)) - this.metres(c, J.by.get(y)));
      for (const k of cand) {
        const trial = order.filter(x => x !== k); trial.splice(p + 1, 0, k);
        if (this.lockedBefore(trial, p + 1) && this.safeSwap(P, i, order, trial, k)) { order = trial; pulled[k] = { from: order[p], m: this.metres(c, J.by.get(k)) }; break; }
      }
    }
    if (Object.keys(pulled).length) {
      const t0 = this.sim(P, i, ids), t1 = this.sim(P, i, order), fin = m => Math.max(...[...m.values()].map(x => x.end));
      P.near = P.near || {}; Object.assign(P.near, pulled);
      P.nearSave = P.nearSave || {};
      const km = l => { let pos = this.tbase(P, i), d = 0; l.forEach(k => { const j = J.by.get(k); d += this.km(pos, j); pos = j; }); return d; };
      P.nearSave[i] = { min: Math.max(0, Math.round(fin(t0) - fin(t1))), km: Math.max(0, km(ids) - km(order)) };
    }
    return order;
  }
  // Started jobs stay in front: position n may only follow started jobs or other jobs.
  lockedBefore(ids, n) { const J = this._J; for (let x = n + 1; x < ids.length; x++) { const j = J.by.get(ids[x]); if (j && this.locked(j)) return false; } return true; }
  // For plans changed by hand: the best nearby job to do right after stop n, as a suggestion (nothing is moved).
  nearHint(P, i, ids) {
    const R = Math.max(0, +this.st.cfg.nearM || 0), J = this._J, out = {};
    if (!R || ids.length < 3) return out;
    for (let p = 0; p < ids.length - 2; p++) {
      const c = J.by.get(ids[p]); if (!c || this.metres(c, J.by.get(ids[p + 1])) <= R) continue;
      const cand = ids.slice(p + 2).filter(k => !out[k] && this.pullable(k) && this.metres(c, J.by.get(k)) <= R)
        .sort((x, y) => this.metres(c, J.by.get(x)) - this.metres(c, J.by.get(y)));
      for (const k of cand) {
        const trial = ids.filter(x => x !== k); trial.splice(p + 1, 0, k);
        const cost = this.lockedBefore(trial, p + 1) ? this.swapCost(P, i, ids, trial, k) : null;
        if (cost) { out[k] = { after: ids[p], idx: p + 1, m: this.metres(c, J.by.get(k)), delay: cost.delay, by: cost.by }; break; }
      }
    }
    return out;
  }
  // Urgency colour of a job: red = act now, blue = safe to negotiate with the customer.
  urgency(j, end) {
    if (this.breached(j)) return 'red';
    if (j.tier === 'VIP' && this.urgent(j)) return 'red';
    const due = this.dueToday(j);
    if (end != null && end > due) return 'red';
    if (this.soon(j)) return 'orange';
    const r = this.rem(j), left = Math.max(0, this.st.cfg.end - this.nowMin()), day = Math.max(60, this.st.cfg.end - this.st.cfg.start);
    if (r <= left) return 'yellow';
    if (r <= left + day) return 'green';
    return 'blue';
  }

  /* ---------- timeline ---------- */
  /* ---------- arrival punctuality (2026-12-15) ----------
     Two locked ETAs per WO of today's teams:
       plan  (P.e0[key])   the ETA of the plan when the team's shift starts, or when the WO joins a team list later that day;
       live  (P.e1[key])   2026-12-16, replaces the promised ETA: the ETA at the moment the WO before it in the route is
                           checked out (the first WO of a route: at the shift start). It measures the drive alone.
     Check-in within PUNCT_TOL min of the ETA = Tepat waktu, earlier = Lebih cepat, later = Delay. Not checked in and already
     past ETA + PUNCT_TOL = Belum tiba, lewat ETA (today) or Tidak didatangi (a past day). Cancelled / rescheduled ones are
     not counted. */
  punctLock(P, T) {
    if (!P || P.date !== this.today() || P.day) return false;
    const now = this.nowMin(), E0 = P.e0 || (P.e0 = {}); let ch = false;
    const E1 = P.e1 || (P.e1 = {});
    const PRE = P.epre || (P.epre = {});
    T.forEach((t, i) => {
      if (now < this.tstart(i)) {
        // 2026-12-17: before the shift start the first WO keeps a provisional ETA (updated while the route changes), so a
        // team that checks in early still has the ETA of the plan. It becomes final at the shift start.
        t.rows.forEach((r, idx) => {
          if (this.ciOf(r.j) != null || this.coOf(r.j) != null || !isFinite(r.arr)) return;
          if (idx === 0) { const m = Math.round(r.arr); if (E0[r.k] == null || PRE[r.k]) { if (E0[r.k] !== m || !PRE[r.k]) { E0[r.k] = m; E1[r.k] = { m, s: 'shift' }; PRE[r.k] = 1; ch = true; } } }
          else if (PRE[r.k]) { delete E0[r.k]; delete E1[r.k]; delete PRE[r.k]; ch = true; }
          // early start: the WO before it was already checked out before the shift start, so its ETA is final now
          if (idx > 0 && !PRE[r.k] && E1[r.k] == null && this.coOf(t.rows[idx - 1].j) != null) { const m = Math.round(r.arr); if (E0[r.k] == null) E0[r.k] = m; E1[r.k] = { m, s: 'co', after: t.rows[idx - 1].j.wo }; ch = true; }
        });
        return;
      }
      t.rows.forEach((r, idx) => {
        if (PRE[r.k] && this.ciOf(r.j) == null && this.coOf(r.j) == null) { if (idx > 0) { delete E0[r.k]; delete E1[r.k]; } delete PRE[r.k]; ch = true; }
        if (this.ciOf(r.j) != null || this.coOf(r.j) != null || !isFinite(r.arr)) return;
        if (E0[r.k] == null) { E0[r.k] = Math.round(r.arr); ch = true; }
        // ETA live: frozen once the WO before it in the route is checked out (the first WO of a route: at the shift start).
        if (E1[r.k] == null) {
          const q = idx > 0 ? t.rows[idx - 1] : null;
          if (!q) { E1[r.k] = { m: E0[r.k] != null ? +E0[r.k] : Math.round(r.arr), s: 'shift' }; ch = true; }
          else if (this.coOf(q.j) != null) { E1[r.k] = { m: Math.round(r.arr), s: 'co', after: q.j.wo }; ch = true; }
        }
      });
    });
    return ch;
  }
  // { ci, plan: {base, d, cls}, prom: {base, d, cls, src} } of a WO of today's plan.
  punct(P, j, live) {
    const ci = this.ciOf(j), now = this.nowMin(), mt = this.st.meta[j.key] || {}, gone = mt.cx || mt.conf === 'cancel' || mt.conf === 'resched';
    const one = base => { if (base == null) return null; const c = punctCls(ci, base); return { base, d: ci == null ? null : Math.round(ci - base), cls: c || (live && !gone && now > base + PUNCT_TOL ? 'wait' : null) }; };
    const pr = P && P.e1 ? P.e1[j.key] : null, b0 = P && P.e0 ? P.e0[j.key] : null;
    // 2026-12-17: one ETA only (first WO of a route: the plan ETA at the shift start; next WO: at the check-out of the one before).
    return { ci, plan: null, prom: pr ? { ...one(pr.m), src: pr.s === 'co' ? 'Check-out ' + (pr.after || 'WO sebelumnya') : 'Awal shift (ETA plan)' } : null };
  }
  punctText(x) {
    if (!x || (!x.plan && !x.prom)) return null;
    const part = (lab, y) => y && y.cls ? lab + ' ' + hm(y.base) + ': ' + PUNCT[y.cls][0] + (y.d != null ? ' (' + (y.d > 0 ? '+' : '') + y.d + ' mnt)' : '') : y ? lab + ' ' + hm(y.base) : '';
    const t = [part('ETA', x.prom)].filter(Boolean).join(' · ');
    const w = [x.plan && x.plan.cls, x.prom && x.prom.cls], tone = w.includes('late') || w.includes('wait') ? 'bad' : w.includes('ontime') || w.includes('early') ? 'good' : 'info';
    return t ? [tone, t] : null;
  }
  // Counts over rows [{j}] of today: per baseline { ontime, early, late, wait, none }.
  punctSum(P, js) {
    const z = () => ({ ontime: 0, early: 0, late: 0, wait: 0, n: 0 }), o = { plan: z(), prom: z() };
    js.forEach(j => { const x = this.punct(P, j, true); ['plan', 'prom'].forEach(b => { const y = x[b]; if (y && y.cls) { o[b][y.cls]++; o[b].n++; } }); });
    return o;
  }
  punctLine(sm) {
    const f = y => y.n ? PUNCT.ontime[0] + ' ' + y.ontime + ' · ' + PUNCT.late[0] + ' ' + y.late + ' · ' + PUNCT.early[0] + ' ' + y.early + (y.wait ? ' · lewat ETA, belum tiba ' + y.wait : '') : 'belum ada';
    return 'Vs ETA: ' + f(sm.prom);
  }
  /* ---------- punctuality report and delay reasons (2026-12-16) ----------
     A late WO (Delay, or still not arrived past ETA) gets a reason: the one a dispatcher picked (meta.lateWhy), otherwise
     one read from the day: a mass outage of the team before the arrival, the previous WO kept the team longer than its
     planned duration, a first WO reached late after the shift start, or a longer drive than planned. */
  lateAuto(P, n, rows, idx) {
    const r = rows[idx], arr = this.ciOf(r.j) != null ? this.ciOf(r.j) : this.nowMin();
    if (this.evList(P, n).some(x => x.type === 'mass' && !x.planned && x.start < arr)) return 'mass';
    for (let k = idx - 1; k >= 0; k--) {
      const q = rows[k], ci = this.ciOf(q.j), co = this.coOf(q.j);
      if (ci != null && co != null && co - ci > this.dur(q.j) + 15) return 'prevlong';
      if (ci != null && co == null) return 'prevlong';
    }
    if (idx === 0) return 'latestart';
    return 'drive';
  }
  lateWhyOf(P, n, rows, idx) { const m = (this.st.meta[rows[idx].k] || {}).lateWhy; return m && m.r ? { r: m.r, note: m.note || '', by: m.by || '', auto: false } : { r: this.lateAuto(P, n, rows, idx), note: '', auto: true }; }
  setLateWhy(j, r, note) {
    if (this.readOnly) return;
    const mt = this.meta(j.key);
    if (!r) delete mt.lateWhy; else mt.lateWhy = { r, note: String(note || '').slice(0, 160), by: this.user || '', at: Date.now() };
    this.save(); this.onChange();
  }
  // Percentages per baseline, reasons of the late ones and one line per team.
  punctReport(P, T) {
    const z = () => ({ ontime: 0, early: 0, late: 0, wait: 0, n: 0 }), all = { plan: z(), prom: z() }, why = {}, late = [], teams = [];
    T.forEach((t, n) => {
      const tm = { n, name: this.tn(n), plan: z(), prom: z() };
      t.rows.forEach((r, idx) => {
        const x = this.punct(P, r.j, true);
        ['plan', 'prom'].forEach(b => { const y = x[b]; if (y && y.cls) { all[b][y.cls]++; all[b].n++; tm[b][y.cls]++; tm[b].n++; } });
        const bad = [x.plan, x.prom].some(y => y && (y.cls === 'late' || y.cls === 'wait'));
        if (bad) { const w = this.lateWhyOf(P, n, t.rows, idx); why[w.r] = (why[w.r] || 0) + 1; late.push({ j: r.j, n, x, w }); }
      });
      if (tm.plan.n || tm.prom.n) teams.push(tm);
    });
    return { all, why, late, teams };
  }
  punctBar(e, P, T) {
    if (!P || P.date !== this.today() || P.day) return null;
    const R = this.punctReport(P, T), sm = R.all, open = !!this.ui.punctOpen;
    const chip = (b, lab) => e('span', { key: b, style: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
      e('span', { style: { font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.08em', textTransform: 'uppercase', color: C.muted } }, lab),
      ...['ontime', 'late', 'early', 'wait'].map(c => sm[b][c] || c !== 'wait' ? e('span', { key: c, style: { padding: '1px 8px', borderRadius: 3, border: '1px solid ' + C.line, background: C.white, font: "600 12px 'Inter',system-ui,sans-serif", color: PUNCT[c][1] } },
        PUNCT[c][0] + ' ' + sm[b][c] + (sm[b].n ? ' (' + pctOf(sm[b][c], sm[b].n) + ')' : '')) : null));
    const head = e('div', { key: 'h', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px' } },
      e('span', { style: { font: "700 12.5px 'Inter',system-ui,sans-serif", color: C.ink } }, 'Ketepatan kedatangan hari ini'), chip('prom', 'vs ETA'),
      e('button', { type: 'button', onClick: () => { this.ui.punctOpen = !open; this.onChange(); }, style: { padding: '3px 10px', border: '1px solid ' + C.line, borderRadius: 999, background: C.white, color: C.ink, font: "600 12px 'Inter',system-ui,sans-serif", cursor: 'pointer' } },
        open ? 'Tutup laporan' : 'Laporan & alasan delay' + (R.late.length ? ' (' + R.late.length + ')' : '')),
      e('span', { style: { font: SANS, color: C.muted } }, 'Tepat waktu = check-in ±' + PUNCT_TOL + ' menit dari ETA. Persen dari WO yang sudah bisa dinilai.'));
    return e('div', { key: 'pu', style: { display: 'flex', flexDirection: 'column', gap: 10, padding: '6px 10px', border: '1px solid ' + C.line, borderRadius: 3, background: C.paper } },
      head, open ? this.punctPanel(e, P, T, R) : null);
  }
  punctPanel(e, P, T, R) {
    const th = { textAlign: 'left', padding: '4px 8px', font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.06em', textTransform: 'uppercase', color: C.muted, borderBottom: '1px solid ' + C.line, whiteSpace: 'nowrap' };
    const td = { padding: '4px 8px', font: "500 12.5px 'Inter',system-ui,sans-serif", color: C.ink, borderBottom: '1px solid ' + C.soft, verticalAlign: 'top' };
    const tbl = (key, cols, rows) => e('div', { key, style: { overflowX: 'auto' } }, e('table', { style: { borderCollapse: 'collapse', width: '100%' } },
      e('thead', null, e('tr', null, ...cols.map((c, i) => e('th', { key: i, style: th }, c)))), e('tbody', null, ...rows.map((r, i) => e('tr', { key: i }, ...r.map((c, k) => e('td', { key: k, style: td }, c)))))));
    const sec = (t, x) => e('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } }, e('div', { style: { font: "700 12.5px 'Inter',system-ui,sans-serif", color: C.ink } }, t), x);
    const A = R.all, cell = (y, c) => y[c] + ' · ' + pctOf(y[c], y.n);
    const sum = tbl('s', ['Patokan', 'Dinilai', 'Tepat waktu', 'Delay', 'Lebih cepat', 'Belum tiba, lewat ETA'],
      [['vs ETA', A.prom]].map(([l, y]) => [l, y.n, cell(y, 'ontime'), cell(y, 'late'), cell(y, 'early'), cell(y, 'wait')]));
    const nl = R.late.length, why = Object.keys(R.why).sort((a, b) => R.why[b] - R.why[a]);
    const whyT = nl ? tbl('w', ['Alasan', 'WO', '% dari WO terlambat'], why.map(k => [LATE_WHY[k] || k, R.why[k], pctOf(R.why[k], nl)])) : e('span', { style: { font: SANS, color: C.muted } }, 'Belum ada WO yang terlambat.');
    const teamT = tbl('t', ['Team', 'Dinilai', 'Tepat waktu', 'Delay', 'Lebih cepat', 'Belum tiba, lewat ETA'], R.teams.map(t => [t.name, t.prom.n, cell(t.prom, 'ontime'), cell(t.prom, 'late'), cell(t.prom, 'early'), cell(t.prom, 'wait')]));
    const sel = x => this.readOnly ? (LATE_WHY[x.w.r] || x.w.r) + (x.w.auto ? ' (otomatis)' : '') + (x.w.note ? ' · ' + x.w.note : '')
      : e('span', { style: { display: 'inline-flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' } },
        e('select', { value: x.w.auto ? '' : x.w.r, onChange: ev => this.setLateWhy(x.j, ev.target.value, x.w.note), style: { font: "500 12px 'Inter',system-ui,sans-serif", padding: '2px 4px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink } },
          e('option', { value: '' }, 'Otomatis: ' + (LATE_WHY[this.lateAutoOf(x)] || '')), ...Object.keys(LATE_WHY).map(k => e('option', { key: k, value: k }, LATE_WHY[k]))),
        !x.w.auto ? e('input', { defaultValue: x.w.note, placeholder: 'Catatan (opsional)', maxLength: 160, onBlur: ev => { if (ev.target.value !== x.w.note) this.setLateWhy(x.j, x.w.r, ev.target.value); },
          style: { font: "500 12px 'Inter',system-ui,sans-serif", padding: '2px 6px', border: '1px solid ' + C.line, borderRadius: 3, minWidth: 160 } }) : null);
    const lateT = nl ? tbl('l', ['WO', 'Team', 'ETA', 'Dikunci saat', 'Check-in', 'Hasil', 'Alasan'], R.late.map(x => {
      const f = y => y ? hm(y.base) + (y.d != null ? ' (' + (y.d > 0 ? '+' : '') + y.d + 'm)' : '') : '—', c = [x.x.plan, x.x.prom].find(y => y && (y.cls === 'late' || y.cls === 'wait'));
      return [x.j.wo + ' · ' + (x.j.uid || x.j.cid), this.tn(x.n), f(x.x.prom), x.x.prom ? x.x.prom.src || '' : '', x.x.ci != null ? hm(x.x.ci) : '—', c ? e('span', { style: { color: PUNCT[c.cls][1], fontWeight: 600 } }, PUNCT[c.cls][0]) : '', sel(x)]; })) : null;
    return e('div', { key: 'pp', style: { display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6, borderTop: '1px solid ' + C.line } },
      sec('Ringkasan', sum), sec('Alasan keterlambatan (' + nl + ' WO)', whyT), R.teams.length ? sec('Per team', teamT) : null,
      lateT ? sec('WO yang terlambat', lateT) : null,
      e('span', { style: { font: SANS, color: C.muted } }, 'Alasan otomatis dibaca dari kejadian hari itu: gamas yang ditangani team sebelum tiba, WO sebelumnya yang melebihi durasi rencana lebih dari 15 menit, WO pertama yang terlambat dari awal shift, atau selain itu perjalanan yang lebih lama. Dispatcher bisa menggantinya dari daftar.'));
  }
  lateAutoOf(x) { const t = (this._lastT || [])[x.n]; if (!t) return x.w.r; const idx = t.rows.findIndex(r => r.k === x.j.key); return idx < 0 ? x.w.r : this.lateAuto(this._ctx.P, x.n, t.rows, idx); }
  calc(P, B) {
    const cfg = this.st.cfg, J = this._J;
    let hops = 0, roadHops = 0;
    const manual = Object.keys(P.manual || {}).length > 0, tmap = this.techMap(P.teams.length);
    const T = P.teams.map((ids, ti) => {
      const hints = manual ? this.nearHint(P, ti, ids) : {};
      let t = this.tstart(ti), pos = this.tbase(P, ti), work = 0, trav = 0, dist = 0;
      const tEnd = this.tend(ti), tLast = this.tlast(ti);
      const E = this.evList(P, ti), kk = { i: 0 };
      const rows = ids.map((k, n) => {
        const j = J.by.get(k), hop = this.travel(pos, j), d = this.km(pos, j), road = this.isRoad(pos, j), sp = this.real(j, E, kk, this.step(E, kk, t, hop, this.dur(j), j)), arr = sp.arr, end = sp.end, f = [];
        const realHit = sp.hit.filter(x => !x.planned), lunch = sp.hit.find(x => x.planned);
        if (realHit.length) f.push(['warn', 'ETA +' + Math.round(realHit.reduce((a, x) => a + this.evDur(x), 0)) + ' min: ' + realHit.map(x => (x.type === 'break' ? 'break' : x.type === 'mass' ? 'mass outage' : 'problem') + ' ' + hm(x.at)).join(', ')]);
        if (lunch) f.push(['info', 'Lunch ' + hm(lunch.at) + '–' + hm(lunch.end) + ' included']);
        const co = this.coOf(j), dv = Math.round(end - sp.proj);
        const ciM = this.st.meta[k] || {};
        const ciT = this.ciOf(j);
        if (P.date === this.today() && !P.day) { const pt = this.punctText(this.punct(P, j, true)); if (pt) f.push(pt); }
        if (j.t > 0) f.push(['info', 'Dibuat di GX One ' + created(j.t)]);
        if (ciT != null && ti != null && ciT < this.tstart(ti)) f.push(['info', 'Check-in lebih awal: ' + hm(ciT) + ', sebelum shift mulai ' + hm(this.tstart(ti)) + ' (' + Math.round(this.tstart(ti) - ciT) + ' menit lebih awal)']);
        if (ciT != null) f.push(['good', 'Checked in ' + hm(ciT) + (ciM.ciAuto && ciM.ciAuto.src ? ' · dari GX One' : ciM.ciAuto ? ' · automatic, tracker ' + ciM.ciAuto.dev + ' ' + ciM.ciAuto.m + ' m away' : '')]);
        if (co != null) f.push(['good', 'Checked out ' + hm(co) + (ciT != null ? ' · ' + Math.round(co - ciT) + ' min on site' : '') + (ciM.coAuto && ciM.coAuto.src ? ' · dari GX One' : ciM.coAuto ? ' · automatic, tracker ' + ciM.coAuto.dev + ' ' + ciM.coAuto.m + ' m away at ' + ciM.coAuto.kmh + ' km/h' : '') + (Math.abs(dv) < 1 ? ', as projected' : ', ' + Math.abs(dv) + ' min ' + (dv < 0 ? 'earlier' : 'later') + ' than projected')]);
        if (co != null && ciT == null) f.push(['warn', 'Check-in time missing: type the arrival time']);
        const gx = P.date === this.today() ? this.gxCheck(j) : null; if (gx) f.push([gx.ok ? 'good' : 'warn', gx.t]);
        const ga = P.date === this.today() ? this.gxArrival(j) : null; if (ga) f.push([ga.ok ? 'good' : 'warn', ga.t]);
        if (j.tech && !j.fin) { const tt = tmap.find(j.tech, j.techId); f.push(tt != null && tt !== ti ? ['warn', 'Teknisi GX One: ' + j.tech + ' (' + this.tn(tt) + ')'] : [tt === ti ? 'good' : 'info', 'Teknisi GX One: ' + j.tech + (tt == null ? ' (belum dihubungkan ke team)' : '')]); }
        const un = ciM.coUndo;
        if (un && co == null && ciT != null) f.push(['warn', 'Back on site since ' + hm(un.back) + ' after leaving ' + hm(un.left) + ' (tracker ' + un.m + ' m away): check for a problem']);
        else if (un && co != null) f.push(['warn', 'Left at ' + hm(un.left) + ', came back ' + hm(un.back) + ', then finished']);
        else if (dv >= 1) f.push(['warn', 'Still working: ' + dv + ' min past the projected finish. Next ETAs moved.']);
        if (P.ret && P.ret[k]) f.push(['info', 'On the way back to base']);
        hops++; if (road) roadHops++;
        if (arr > tLast) f.push(['bad', 'Starts ' + hm(arr) + ', later than ' + cfg.lastBefore + ' min before shift end (' + hm(tLast) + ')']);
        if (end > tEnd) f.push(['info', 'Finishes ' + hm(end) + ', after the ' + hm(tEnd) + ' shift end']);
        if (n > 0 && hop > cfg.maxHop) f.push(['warn', hop + ' min drive, limit ' + cfg.maxHop]);
        if (j.tier === 'VIP' && this.urgent(j) && ids.slice(0, n).some(x => { const y = J.by.get(x); return !(y.tier === 'VIP' && this.urgent(y)) && !this.locked(y); })) f.push(['warn', 'Urgent VIP: move before the other jobs']);
        if (this.breached(j)) f.push(['warn', 'SLA overdue · booster +' + this.slaBoost(j)]);
        if (this.soon(j) && !P.day) { const due = this.nowMin() + this.rem(j); if (end > due) f.push(['bad', 'Misses SLA: due ' + hm(due) + ', done ' + hm(end)]); }
        if ((this.st.meta[k] || {}).conf === 'noresp') f.push(['warn', 'No answer yet: consider the end of the route']);
        work += co != null || dv >= 1 ? Math.max(0, end - arr - (co != null ? 0 : sp.dl)) : this.dur(j); trav += hop; dist += d; t = end; pos = j;
        const nr = P.near && P.near[k] && n > 0 && ids[n - 1] === P.near[k].from ? P.near[k] : null;
        if (nr) f.push(['info', 'Nearby: ' + nr.m + ' m from the previous stop, done in the same visit']);
        return { k, j, hop, d, road, arr, end, f, urg: co != null ? 'done' : this.urgency(j, end), near: nr, hint: hints[k] || null };
      });
      return { ids, rows, work, trav, dist, finish: t };
    });
    T.hops = hops; T.roadHops = roadHops;
    return T;
  }
  cellStats(P, B) {
    const CX = this.clusterInfo(B), inNext = new Set(P.next), st = this.st.cfg.start;
    return this.group(this._J.list.filter(j => !j.noLoc)).map((g, n) => {
      const cl = CX.of.get(g.key) || null, ctr = !!cl && cl.key === g.key;
      const keys = new Set(g.jobs.map(j => j.key));
      const tms = P.teams.map((ids, i) => P.home[i] === g.key || ids.some(k => keys.has(k)) ? i : -1).filter(i => i >= 0);
      return { ...g, rank: n + 1, cl, ctr, need: ctr ? cl.need : 0, finish: ctr ? cl.finish : st, left: ctr ? cl.left : 0, work: g.jobs.reduce((a, j) => a + this.dur(j), 0), tms, nx: g.jobs.filter(j => inNext.has(j.key)).length, band: bandOf(g.jobs.length) };
    });
  }

  /* ---------- breaks & problems ---------- */
  // A break or problem still going on: no end yet, or a dispatcher break whose fixed end is still ahead (also a break
  // set to start a little later counts, so it can be cancelled).
  activeEv(P, i, type) { const now = this.nowMin(); return ((P.ev || {})[i] || []).find(e => (!type || e.type === type) && (e.end == null || (e.fixed && e.end > now))); }
  // Dispatcher break: the start time is typed by the dispatcher; the break lasts breakEst minutes (1 hour by default)
  // from that start. It shows in the team's route as a BREAK card and pushes back the ETAs after it.
  startBreak(P, i, text) {
    const err = this.ui.brkErr || (this.ui.brkErr = {});
    if (this.future(P)) return this.block('This plan is for ' + this.fmtDay(P.date) + '. Breaks can be logged from that day.');
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(text || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) { err[i] = 'Type the start as hh:mm, for example 12:30.'; return this.onChange(); }
    const at = +m[1] * 60 + +m[2], len = Math.max(5, +this.st.cfg.breakEst || 60), end = at + len;
    if (at < this.tstart(i)) { err[i] = 'The break cannot start before the shift start (' + hm(this.tstart(i)) + ').'; return this.onChange(); }
    if (at >= this.tend(i)) { err[i] = 'The break must start before the shift end (' + hm(this.tend(i)) + ').'; return this.onChange(); }
    const L = ((P.ev || {})[i] || []).filter(x => x.type === 'break');
    const hit = L.find(x => at < (x.end != null ? x.end : x.at + this.evDur(x)) && end > x.at);
    if (hit) { err[i] = 'Overlaps the break ' + hm(hit.at) + '–' + hm(hit.end != null ? hit.end : hit.at + this.evDur(hit)) + '.'; return this.onChange(); }
    delete err[i]; this.ui.brkFor = null;
    if (!P.ev) P.ev = {};
    (P.ev[i] || (P.ev[i] = [])).push({ type: 'break', at, end, fixed: true, est: len, src: 'dispatcher', by: this.user || '', note: '' });
    P.ev[i].sort((a, b) => a.at - b.at);
    this.changed(this.tn(i) + ': break ' + hm(at) + '–' + hm(end) + ' (' + len + ' min). ETAs after it pushed back.');
  }
  // Real breaks of a team (not the planned lunch), in time order.
  breaksOf(P, i) { return ((P.ev || {})[i] || []).filter(x => x.type === 'break').slice().sort((a, b) => a.at - b.at); }
  // Where each break sits in the route: before the first job that starts at or after it, else after the last job.
  breakSlots(P, i, rows) {
    return this.evList(P, i).filter(x => !x.planned && (x.type === 'break' || x.type === 'mass'))
      .map(x => { const n = rows.findIndex(r => r.arr >= x.at); return { idx: n < 0 ? rows.length : n, x }; });
  }
  // Route items in order: job elements with the BREAK elements put in their place.
  withBreaks(P, n, rows, job, brk, gh) {
    const S = this.breakSlots(P, n, rows), out = [];
    this._late = { n, keys: rows.filter(r => r.arr > this.tlast(n) && !this.locked(r.j)).map(r => r.k) };
    // Greyed cards (cancelled / rescheduled) right after the job they followed when they left the route.
    const GS = gh ? this.ghosts(P, n).map(g => { const a = g.after == null ? -1 : rows.findIndex(r => r.k === g.after); return { idx: a >= 0 ? a + 1 : g.after == null ? 0 : Math.min(g.n, rows.length), g }; }) : [];
    rows.forEach((r, i) => { GS.forEach(x => { if (x.idx === i) out.push(gh(x.g)); }); S.forEach((b, k) => { if (b.idx === i) out.push(brk(b.x, k)); }); out.push(job(r, i)); });
    GS.forEach(x => { if (x.idx >= rows.length) out.push(gh(x.g)); });
    S.forEach((b, k) => { if (b.idx >= rows.length) out.push(brk(b.x, k)); });
    return out;
  }
  ghostCard(e, g, row, span) {
    const cx = g.kind === 'cancel', label = cx ? 'CANCELLED' : 'RESCHEDULED', t = new Date(g.at), at = pad(t.getHours()) + ':' + pad(t.getMinutes());
    const inner = [
      e('div', { key: 'h', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' } },
        e('span', { key: 'l', style: { font: "700 11px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.12em', padding: '1px 6px', borderRadius: 3, border: '1px solid ' + C.line, color: cx ? C.bad : C.warn } }, label),
        e('span', { key: 'w', style: { font: MONO, color: C.muted, textDecoration: 'line-through' } }, g.wo),
        e('span', { key: 'u', style: { font: SANS, color: C.muted } }, [g.uid, g.cid ? 'CID ' + g.cid : '', g.name].filter(Boolean).join(' · '))),
      e('div', { key: 'r', style: { font: SANS, color: C.muted, marginTop: 2 } }, g.why + ' · ' + at + ' · 0 min drive, 0 min work' + (cx ? '' : ' · ada di H+1'))];
    const box = { background: C.soft, border: '1px dashed ' + C.line, borderLeft: '5px solid ' + C.line, borderRadius: 3, opacity: 0.75 };
    if (row) return e('tr', { key: 'gh' + g.k }, e('td', { colSpan: span, style: { padding: '4px 8px', borderBottom: '1px solid ' + C.soft } }, e('div', { style: { ...box, padding: '6px 8px' } }, ...inner)));
    return e('div', { key: 'gh' + g.k, style: { ...box, padding: '8px 9px', marginBottom: 6 } }, ...inner);
  }
  breakLabel(x) {
    const end = x.end != null ? x.end : x.at + this.evDur(x), now = this.nowMin();
    const st = now < x.at ? 'starts in ' + dh(x.at - now) : now < end ? 'resting now · back ' + hm(end) : 'done';
    return { range: hm(x.at) + '–' + hm(end) + ' · ' + Math.round(end - x.at) + ' min', st, on: now >= x.at && now < end };
  }
  /* ---------- mass outage ---------- */
  // The mass outage of team i that is not over yet (raw event), or null.
  massOf(P, i) { const now = this.nowMin(); return (((P.ev || {})[i]) || []).find(x => x.type === 'mass' && this.massAt(P, i, x).end > now) || null; }
  // A dispatcher sends team i to a mass outage: start time (default now), handling time in hours (default massH) and a
  // short place/area note. A team on site at a WO (checked in, not checked out) finishes it first. Jobs the team was
  // driving to (On the way) go back to Not started. The outage shows in the route as a MASS OUTAGE HANDLING card and
  // every ETA after it moves; nothing is reassigned by itself (Defer late WO to H+1 is offered on the card).
  startMass(P, i, startText, hoursText, note, llText) {
    const err = this.ui.massErr || (this.ui.massErr = {});
    if (this.future(P)) return this.block('This plan is for ' + this.fmtDay(P.date) + '. A mass outage can be logged from that day.');
    if (this.massOf(P, i)) { err[i] = 'This team is already on a mass outage. End it first.'; return this.onChange(); }
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(startText || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) { err[i] = 'Type the start as hh:mm, for example 13:20.'; return this.onChange(); }
    const at = +m[1] * 60 + +m[2], h = +String(hoursText || '').replace(',', '.');
    if (!isFinite(h) || h < 0.5 || h > 12) { err[i] = 'Handling time: 0.5 to 12 hours.'; return this.onChange(); }
    if (at < this.tstart(i)) { err[i] = 'The start cannot be before the shift start (' + hm(this.tstart(i)) + ').'; return this.onChange(); }
    // Typed in the wrong box: coordinates in the title box become the location, a title in the location box the title.
    if (!String(llText || '').trim() && parseLL(note)) { llText = note; note = ''; }
    else if (parseLL(llText) === false && !String(note || '').trim()) { note = llText; llText = ''; }
    const ll = parseLL(llText);
    if (ll === false) { err[i] = 'Location: paste latitude, longitude, for example -8.6638, 115.1673. The gamas title goes in the first box.'; return this.onChange(); }
    delete err[i]; this.ui.massFor = null;
    const J = this._J, ids = P.teams[i] || [];
    const on = ids.find(k => { const j = J.by.get(k); return j && this.ciOf(j) != null && this.coOf(j) == null; });
    const back = ids.filter(k => (this.st.meta[k] || {}).stat === 'start');
    back.forEach(k => { const mt = this.meta(k); mt.stat = 'none'; });
    if (!P.ev) P.ev = {};
    const ev = { type: 'mass', at, dur: Math.round(h * 60), fixed: true, src: 'dispatcher', by: this.user || '', note: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 100), after: on || null, ...(ll || {}) };
    (P.ev[i] || (P.ev[i] = [])).push(ev);
    P.ev[i].sort((a, b) => a.at - b.at);
    const eff = this.massAt(P, i, ev), jw = on ? J.by.get(on) : null;
    this.changed(this.tn(i) + ': sent to a mass outage' + (ev.note ? ' (' + ev.note + ')' : '') + (ll ? ' at ' + ll.lat + ', ' + ll.lng : '') + ', ' + nf1(h).replace('.0', '') + ' h' + (jw ? ', after finishing ' + jw.wo + ' (about ' + hm(eff.at) + ')' : ' from ' + hm(at)) + (back.length ? '; ' + back.map(k => (J.by.get(k) || {}).wo).join(', ') + ' set back to Not started' : '') + '. ETAs after it moved.');
  }
  setMassLoc(P, i, ev, text) {
    const ll = parseLL(text);
    if (ll === false) return this.block('Location: paste latitude, longitude, for example -8.6638, 115.1673.');
    if (!ll) { if (ev.lat == null) return this.onChange(); delete ev.lat; delete ev.lng; return this.changed(this.tn(i) + ': mass outage location removed.'); }
    if (ev.lat === ll.lat && ev.lng === ll.lng) return this.onChange();
    ev.lat = ll.lat; ev.lng = ll.lng;
    this.changed(this.tn(i) + ': mass outage location set to ' + ll.lat + ', ' + ll.lng + '. Drive times to and from it are counted.');
  }
  // Arrival at / leaving the outage typed by the dispatcher (hh:mm of today, empty clears it).
  setMassTime(P, i, ev, kind, text) {
    const v = String(text || '').trim(), word = kind === 'ci' ? 'arrival' : 'leaving time', key = kind === 'ci' ? 'ci' : 'endAt';
    if (!v) { if (ev[key] == null) return this.onChange(); delete ev[key]; delete ev[kind === 'ci' ? 'ciAuto' : 'coAuto']; return this.changed(this.tn(i) + ': mass outage ' + word + ' cleared.'); }
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(v);
    if (!m || +m[1] > 23 || +m[2] > 59) return this.block('Use hh:mm, for example 14:35.');
    const t = +m[1] * 60 + +m[2];
    if (t > this.nowMin() + 5) return this.block('The ' + word + ' cannot be later than now (' + hm(this.nowMin()) + ').');
    if (t < ev.at) return this.block('The ' + word + ' cannot be before the call (' + hm(ev.at) + ').');
    if (kind === 'co' && ev.ci != null && t < ev.ci) return this.block('Leaving cannot be before the arrival (' + hm(ev.ci) + ').');
    if (kind === 'ci' && ev.endAt != null && t > ev.endAt) return this.block('Arrival cannot be after leaving (' + hm(ev.endAt) + ').');
    ev[key] = t; delete ev[kind === 'ci' ? 'ciAuto' : 'coAuto'];
    this.changed(this.tn(i) + ': mass outage ' + word + ' set at ' + hm(t) + '. ETAs after it moved.');
  }
  setMassDur(P, i, ev, hoursText) {
    const h = +String(hoursText || '').replace(',', '.');
    if (!isFinite(h) || h < 0.5 || h > 12) return this.block('Handling time: 0.5 to 12 hours.');
    const d = Math.round(h * 60); if (d === ev.dur && ev.endAt == null) return this.onChange();
    const old = ev.dur; ev.dur = d; delete ev.endAt;
    this.changed(this.tn(i) + ': mass outage handling time changed from ' + nf1(old / 60).replace('.0', '') + ' h to ' + nf1(h).replace('.0', '') + ' h. ETAs after it moved.');
  }
  endMass(P, i, ev) {
    const eff = this.massAt(P, i, ev), now = Math.floor(this.nowMin());
    if (now < eff.at) { P.ev[i] = P.ev[i].filter(x => x !== ev); return this.changed(this.tn(i) + ': mass outage cancelled before it started.'); }
    ev.endAt = now; delete ev.coAuto;
    this.changed(this.tn(i) + ': mass outage ended at ' + hm(now) + ' after ' + dh(now - eff.at) + '. ETAs after it moved.');
  }
  // Jobs of team i that now start after its last-start time go to H+1 (internal reason, aging +200 tomorrow).
  deferLate(P, i, keys) {
    const J = this._J, ks = (keys || []).filter(k => (P.teams[i] || []).includes(k) && J.by.has(k) && !this.locked(J.by.get(k)));
    if (!ks.length) return this.onChange();
    P.teams[i] = P.teams[i].filter(k => !ks.includes(k));
    ks.forEach(k => { P.next.push(k); P.why[k] = 'internal'; P.manual[k] = true; });
    if (!P.teams[i].length) { P.home[i] = null; if (P.role) P.role[i] = null; }
    this.changed(this.tn(i) + ': ' + ks.length + ' WO that no longer fit the shift after the mass outage deferred to H+1 (' + ks.map(k => J.by.get(k).wo).join(', ') + ').');
  }
  massCard(e, P, x, k, row, span) {
    const now = this.nowMin(), ev = x.orig || x, i = +String(k).split('-')[0];
    const arrived = ev.ci != null;
    const st = now < x.at ? (x.wait ? 'goes after finishing ' + x.wait + ' (about ' + hm(x.at) + ')' : 'starts in ' + dh(x.at - now))
      : now >= x.end ? 'done'
      : ev.lat != null && !arrived && now < x.arr ? 'driving there · arrives about ' + hm(x.arr) + ' (' + x.drive + ' min)'
      : ev.lat != null && !arrived ? 'should be there (no arrival yet) · until ' + hm(x.end)
      : 'handling now · until ' + hm(x.end);
    const on = now >= x.at && now < x.end, red = '#D9483B', ink = '#7A1C12';
    const late = this._late && this._late.n === i ? this._late.keys : [];
    const box = { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, textAlign: 'center',
      background: 'repeating-linear-gradient(135deg, var(--gx-bad-bg) 0 8px, var(--gx-bad-bg) 8px 16px)', border: '1px ' + (on ? 'solid' : 'dashed') + ' ' + red, borderLeft: '5px solid ' + red, borderRadius: 3 };
    const ctl = !this.readOnly && now < x.end ? e('span', { key: 'c', onMouseDown: ev2 => ev2.stopPropagation(), style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 2, font: "500 11px 'Inter',system-ui,sans-serif", color: ink } },
      'Handling', e('input', { key: 'd' + (ev.dur || 0), type: 'number', step: 0.5, min: 0.5, max: 12, defaultValue: nf1((ev.dur || 360) / 60).replace('.0', ''), 'aria-label': 'Mass outage handling time in hours',
        onBlur: ev2 => this.setMassDur(P, i, ev, ev2.target.value), onKeyDown: ev2 => { if (ev2.key === 'Enter') ev2.target.blur(); },
        style: { width: 46, padding: '2px 4px', border: '1px solid ' + C.badLine, borderRadius: 3, font: "600 11.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, background: C.white } }), 'h',
      e('button', { key: 'x', type: 'button', onClick: () => this.endMass(P, i, ev), style: { padding: '1px 8px', border: '1px solid ' + red, borderRadius: 3, background: C.white, color: red, font: "600 11px 'Inter',system-ui,sans-serif", cursor: 'pointer' } }, now < x.at ? 'Cancel' : 'End now')) : null;
    const lateRow = late.length ? e('span', { key: 'l', style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6, font: "600 11px 'Inter',system-ui,sans-serif", color: red } },
      late.length + ' WO now start' + (late.length === 1 ? 's' : '') + ' after ' + hm(this.tlast(i)) + ' (too late for this shift)',
      this.readOnly ? null : e('button', { key: 'dl', type: 'button', onMouseDown: ev2 => ev2.stopPropagation(), onClick: () => this.deferLate(P, i, late), style: { padding: '1px 8px', border: '1px solid ' + red, borderRadius: 3, background: red, color: C.white, font: "600 11px 'Inter',system-ui,sans-serif", cursor: 'pointer' } }, 'Defer them to H+1')) : null;
    const dv = this.trackerOf(i), ro = this.readOnly, tin = { width: 50, padding: '2px 4px', border: '1px solid ' + C.badLine, borderRadius: 3, font: "600 11.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, background: C.white };
    const tBox = (kind, val, auto) => ro ? e('span', { key: kind, style: { font: MONO, color: C.ink } }, (kind === 'ci' ? 'Arrived ' : 'Left ') + (val != null ? hm(val) : '—'))
      : e('label', { key: kind, style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, kind === 'ci' ? 'Arrived' : 'Left',
        e('input', { key: kind + (val == null ? '' : val), type: 'text', inputMode: 'numeric', maxLength: 5, placeholder: 'hh:mm', defaultValue: val != null ? hm(val) : '', 'aria-label': kind === 'ci' ? 'Arrival at the mass outage' : 'Leaving the mass outage',
          onBlur: ev2 => { if (ev2.target.value !== (val != null ? hm(val) : '')) this.setMassTime(P, i, ev, kind, ev2.target.value); }, onKeyDown: ev2 => { if (ev2.key === 'Enter') ev2.target.blur(); }, style: tin }),
        auto ? e('span', { style: { font: "600 9.5px 'JetBrains Mono',ui-monospace,monospace", color: C.good } }, 'AUTO') : null);
    const locRow = e('span', { key: 'loc', onMouseDown: ev2 => ev2.stopPropagation(), style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6, font: "500 11px 'Inter',system-ui,sans-serif", color: ink } },
      ro ? (ev.lat != null ? e('span', { key: 'll', style: { font: MONO } }, ev.lat + ', ' + ev.lng) : e('span', { key: 'll' }, 'No location'))
        : e('input', { key: 'll' + (ev.lat || ''), type: 'text', maxLength: 80, defaultValue: ev.lat != null ? ev.lat + ', ' + ev.lng : '', placeholder: 'latitude, longitude', 'aria-label': 'Mass outage location',
          onBlur: ev2 => this.setMassLoc(P, i, ev, ev2.target.value), onKeyDown: ev2 => { if (ev2.key === 'Enter') ev2.target.blur(); }, style: { ...tin, width: 170, font: "500 11px 'JetBrains Mono',ui-monospace,monospace" } }),
      ev.lat != null ? e('button', { key: 'lc', type: 'button', onClick: () => this.onPan && this.onPan(ev.lat, ev.lng), style: { padding: '1px 8px', border: '1px solid ' + C.badLine, borderRadius: 3, background: C.white, color: ink, font: "600 11px 'Inter',system-ui,sans-serif", cursor: 'pointer' } }, 'Locate') : null,
      ev.lat != null && dv && dv.lat != null ? e('span', { key: 'tk', style: { font: MONO, color: this.metres(dv, ev) <= (+this.st.cfg.massM || 300) ? C.good : ink } },
        'tracker ' + (this.metres(dv, ev) >= 1000 ? nf1(this.metres(dv, ev) / 1000) + ' km' : this.metres(dv, ev) + ' m') + ' away' + (dv.last ? ' · ' + hm((d => d.getHours() * 60 + d.getMinutes())(new Date(dv.last))) : '')) : null);
    const timesRow = ev.lat != null || arrived || ev.endAt != null ? e('span', { key: 'tm', onMouseDown: ev2 => ev2.stopPropagation(), style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 10, font: "500 11px 'Inter',system-ui,sans-serif", color: ink } },
      tBox('ci', ev.ci, ev.ciAuto), tBox('co', ev.endAt, ev.coAuto)) : null;
    const undo = ev.coUndo && ev.endAt == null ? e('span', { key: 'ud', style: { font: "600 11px 'Inter',system-ui,sans-serif", color: red } }, 'Back at the outage since ' + hm(ev.coUndo.back) + ' after leaving ' + hm(ev.coUndo.left)) : null;
    const inner = [e('span', { key: 'w', style: { font: "700 12.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.18em', color: ink, paddingLeft: '0.18em' } }, 'MASS OUTAGE HANDLING'),
      ev.note ? e('span', { key: 'n', style: { font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink, overflowWrap: 'anywhere' } }, ev.note) : null,
      e('span', { key: 'r', style: { font: MONO, color: ink } }, hm(x.at) + '–' + hm(x.end) + ' · ' + dh(x.end - x.at) + ' · ' + st + (ev.by ? ' · ' + ev.by : '')),
      locRow, timesRow, undo, ctl, lateRow];
    if (row) return e('tr', { key: 'brk' + k }, e('td', { colSpan: span, style: { padding: '4px 8px', borderBottom: '1px solid ' + C.soft } }, e('div', { style: { ...box, padding: '7px 8px' } }, ...inner)));
    return e('div', { key: 'brk' + k, style: { ...box, padding: '9px 9px', marginBottom: 6, minHeight: 48 } }, ...inner);
  }
  // The BREAK card that sits between the jobs of a route (board) or the BREAK row (list).
  breakCard(e, x, k, row, span) {
    if (x.type === 'mass') return this.massCard(e, this._ctx && this._ctx.P, x, k, row, span);
    const b = this.breakLabel(x);
    const bg = 'repeating-linear-gradient(135deg, var(--gx-sf2) 0 8px, var(--gx-ln) 8px 16px)';
    const inner = [e('span', { key: 'w', style: { font: "700 13px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.35em', color: 'var(--gx-text)', paddingLeft: '0.35em' } }, 'BREAK'),
      e('span', { key: 'r', style: { font: MONO, color: 'var(--gx-mut)' } }, b.range + ' · ' + b.st + (x.src === 'app' ? ' · technician app' : x.by ? ' · ' + x.by : ''))];
    const box = { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center', background: bg, border: '1px ' + (b.on ? 'solid' : 'dashed') + ' var(--gx-ln3)', borderLeft: '5px solid var(--gx-ln3)', borderRadius: 3 };
    if (row) return e('tr', { key: 'brk' + k }, e('td', { colSpan: span, style: { padding: '4px 8px', borderBottom: '1px solid ' + C.soft } }, e('div', { style: { ...box, padding: '6px 8px' } }, ...inner)));
    return e('div', { key: 'brk' + k, style: { ...box, padding: '8px 9px', marginBottom: 6, minHeight: 42 } }, ...inner);
  }
  startEv(P, i, type, src, at, note) {
    if (this.future(P)) { if (src !== 'app') this.block('This plan is for ' + this.fmtDay(P.date) + '. Breaks and problems can be logged from that day.'); return false; }
    if (!P.ev) P.ev = {};
    const l = P.ev[i] || (P.ev[i] = []);
    if (l.some(e => e.end == null && e.type === type)) return false;
    l.push({ type, at: at != null ? at : this.nowMin(), end: null, est: type === 'break' ? +this.st.cfg.breakEst || 60 : +this.st.cfg.probEst || 30, src: src || 'dispatcher', note: note || '' });
    this.changed(this.tn(i) + ': ' + (type === 'break' ? 'break' : 'problem') + ' started ' + hm(l[l.length - 1].at) + ' (' + (src || 'dispatcher') + ')' + (note ? ' · ' + note : '') + '. ETAs pushed back.');
    return true;
  }
  endEv(P, i, type, src, at) {
    const e = this.activeEv(P, i, type); if (!e) return false;
    const t = at != null ? at : this.nowMin();
    if (e.fixed && t < e.at) {
      P.ev[i] = P.ev[i].filter(x => x !== e);
      this.changed(this.tn(i) + ': break ' + hm(e.at) + '–' + hm(e.end) + ' cancelled before it started (' + (src || 'dispatcher') + ').');
      return true;
    }
    e.end = Math.max(e.at, t);
    this.changed(this.tn(i) + ': ' + (e.type === 'break' ? 'break' : 'problem') + ' ended ' + hm(e.end) + ', ' + Math.round(e.end - e.at) + ' min (' + (src || 'dispatcher') + ').');
    return true;
  }
  appEvent(o) {
    const x = this._ctx; if (!x || !x.P || !o) return { ok: false, error: 'IDS not loaded' };
    if (x.Pt && x.P !== x.Pt) return this.as(x.Pt, this._Jt || this._J, () => this.appEvent(o));
    const P = x.P, nT = P.teams.length;
    let i = typeof o.team === 'number' ? o.team : -1;
    if (i < 0) for (let n = 0; n < nT; n++) { const c = this.crew(n); if ((o.app && c.app && String(c.app) === String(o.app)) || (o.team && this.tn(n).toLowerCase() === String(o.team).toLowerCase())) { i = n; break; } }
    if (i < 0 || i >= nT) return { ok: false, error: 'No team matches ' + (o.app || o.team) };
    const at = o.time ? (d => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60)(new Date(o.time)) : null;
    const [kind, phase] = String(o.type || '').split('_');
    if (kind !== 'break' && kind !== 'problem') return { ok: false, error: 'Unknown type ' + o.type };
    const ok = phase === 'end' ? this.endEv(P, i, kind, 'app', at) : this.startEv(P, i, kind, 'app', at, o.note);
    return { ok, team: this.tn(i) };
  }

  /* ---------- actions ---------- */
  // Technician status. Checked out asks for the check-out time (prefilled with now); any change of a check-out time
  // recalculates the whole plan of the branch.
  setStat(P, j, v) {
    if (this.future(P)) return this.block('This plan is for ' + this.fmtDay(P.date) + '. Technician statuses can be set from that day.');
    const mt = this.meta(j.key), was = this.coOf(j), prev = mt.stat;
    mt.stat = v;
    if (v === 'checkin') { if (mt.ci == null || mt.ciDay !== this.today()) { mt.ci = Math.floor(this.nowMin()); mt.ciDay = this.today(); delete mt.ciAuto; } }
    else if (v === 'none' || v === 'start') { delete mt.ci; delete mt.ciDay; delete mt.ciAuto; delete mt.coUndo; const g = this.gxRep(j); if (g && g.ci) mt.gxCi = g.ci; }   // the same GX One check-in does not come back
    // Set back by hand after a check-in: no automatic check-in for this job again today.
    if (prev === 'checkin' && (v === 'none' || v === 'start')) mt.noAuto = this.today();
    // Set back by hand after an automatic check-out (technician came back): no automatic check-out again today.
    if (prev === 'checkout' && mt.coAuto && v !== 'checkout') mt.noAutoCo = this.today();
    if (v === 'checkout') { if (mt.co == null || mt.coDay !== this.today()) { mt.co = Math.floor(this.nowMin()); mt.coDay = this.today(); } delete mt.coAuto; }
    else { delete mt.co; delete mt.coDay; delete mt.coAuto; }
    const msg = j.wo + ': technician status ' + STAT[v] + (v === 'checkout' ? ' at ' + hm(mt.co) : '') + (v !== 'none' ? ' (locked)' : '') + '.';
    this.liftStarted(P);
    if (v === 'checkout' || was != null) return this.reflow(P, msg);
    this.changed(msg);
  }
  teamOf(P, key) { const i = P.teams.findIndex(t => t.includes(key)); return i < 0 ? null : i; }
  // Arrival (check-in) and departure (check-out) times typed by the dispatcher, hh:mm of today. Both are kept and shown
  // separately. A check-out time recalculates the plan of the branch; a check-in time moves the ETAs of the route.
  setTime(P, j, kind, text) {
    const word = kind === 'ci' ? 'Check-in' : 'Check-out';
    if (this.future(P)) return this.block('This plan is for ' + this.fmtDay(P.date) + '. ' + word + ' times can be set from that day.');
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(text || '').trim()), err = this.ui.coErr || (this.ui.coErr = {}), ek = kind + ':' + j.key;
    const mt = this.meta(j.key), day = this.today(), i = this.teamOf(P, j.key);
    if (!String(text || '').trim() && kind === 'ci') { delete err[ek]; if (mt.ci == null) return this.onChange(); delete mt.ci; delete mt.ciDay; delete mt.ciAuto; return this.changed(j.wo + ': check-in time cleared.'); }
    if (!m) { err[ek] = 'Use hh:mm, for example 14:35.'; return this.onChange(); }
    const v = +m[1] * 60 + +m[2];
    if (+m[1] > 23 || +m[2] > 59) { err[ek] = 'Not a time of day.'; return this.onChange(); }
    if (v > this.nowMin() + 5) { err[ek] = word + ' cannot be later than now (' + hm(this.nowMin()) + ').'; return this.onChange(); }
    // 2026-12-17: early start allowed (a team may leave before its shift start, which counts from the end of loading).
    const early = Math.max(0, Math.round(+(this.st.cfg.ciEarly ?? DEF.ciEarly) || 0));
    if (i != null && v < this.tstart(i) - early) { err[ek] = early ? word + ' paling awal ' + hm(this.tstart(i) - early) + ' (' + early + ' menit sebelum shift mulai ' + hm(this.tstart(i)) + ').' : word + ' cannot be before the shift start (' + hm(this.tstart(i)) + ').'; return this.onChange(); }
    const ci = this.ciOf(j), co = this.coOf(j);
    if (kind === 'co' && ci != null && v < ci) { err[ek] = 'Check-out cannot be before the check-in (' + hm(ci) + ').'; return this.onChange(); }
    if (kind === 'ci' && co != null && v > co) { err[ek] = 'Check-in cannot be after the check-out (' + hm(co) + ').'; return this.onChange(); }
    delete err[ek];
    if (mt[kind] === v && mt[kind + 'Day'] === day) return this.onChange();
    const old = mt[kind + 'Day'] === day ? mt[kind] : null;
    mt[kind] = v; mt[kind + 'Day'] = day; delete mt[kind + 'Auto'];
    const msg = j.wo + ': ' + word.toLowerCase() + ' ' + (old != null ? 'changed from ' + hm(old) + ' to ' : 'set at ') + hm(v) + '.';
    if (kind === 'co') return this.reflow(P, msg);
    this.changed(msg);
  }
  setCo(P, j, text) { return this.setTime(P, j, 'co', text); }
  // hh:mm box for the check-in or check-out time. Shown while the job is checked in (check-in) or checked out (both).
  timeBox(e, P, j, kind, bare) {
    const mt = this.st.meta[j.key] || {}, ek = kind + ':' + j.key, err = (this.ui.coErr || {})[ek];
    const t = kind === 'ci' ? this.ciOf(j) : this.coOf(j), val = t != null ? hm(t) : '', word = kind === 'ci' ? 'Check-in' : 'Check-out';
    if (this.readOnly) return e('span', { key: kind, style: { font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: val ? C.ink : C.muted } }, (bare ? '' : word + ' ') + (val || '—'));
    const commit = ev => { if (ev.target.value !== val) this.setTime(P, j, kind, ev.target.value); };
    const auto = kind === 'ci' ? mt.ciAuto : mt.coAuto;
    return e('span', { key: kind, style: { display: 'inline-flex', flexDirection: 'column', gap: 2 } },
      e('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, font: "500 11px 'Inter',system-ui,sans-serif", color: C.muted } }, bare ? null : word,
        e('input', { key: kind + '-' + val, type: 'text', inputMode: 'numeric', defaultValue: val, placeholder: 'hh:mm', maxLength: 5, 'aria-label': word + ' time', title: auto && auto.src ? word + ' dari GX One' : auto ? word + ' set automatically from tracker ' + auto.dev : word + ' time (hh:mm)',
          onMouseDown: ev => ev.stopPropagation(), onBlur: commit, onKeyDown: ev => { if (ev.key === 'Enter') ev.target.blur(); },
          style: { width: 52, padding: '3px 5px', border: '1px solid ' + (err ? C.bad : !val && kind === 'ci' ? C.warnLine : C.line), borderRadius: 3, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, background: C.white } }),
        auto ? e('span', { title: auto.src ? 'Dari GX One' : 'Set automatically from the tracker', style: { font: "600 9.5px 'JetBrains Mono',ui-monospace,monospace", color: C.good } }, auto.src ? 'GX' : 'AUTO') : null),
      err ? e('span', { style: { font: "500 10.5px 'Inter',system-ui,sans-serif", color: C.bad, maxWidth: 160 } }, err) : null);
  }
  coInput(e, P, j) { return this.timeBox(e, P, j, 'co'); }
  // Note on a work order, shared with every screen (kept with the WO until it is closed). Empty text removes it.
  setNote(j, text) {
    const v = String(text || '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX), mt = this.meta(j.key), old = mt.note || '';
    this.ui.noteEdit = null;
    if (v === old) return this.onChange();
    if (v) { mt.note = v; mt.noteBy = this.user || ''; mt.noteAt = Date.now(); } else { delete mt.note; delete mt.noteBy; delete mt.noteAt; }
    this.changed(j.wo + ': ' + (v ? 'note ' + (old ? 'changed' : 'added') + ' "' + v + '"' : 'note removed') + '.');
  }
  // Note box: the full text on a pale yellow strip (who wrote it and when); click to edit. Viewers read it only.
  noteBox(e, j, where) {
    const mt = this.st.meta[j.key] || {}, txt = mt.note || '', ro = this.readOnly, editing = !ro && this.ui.noteEdit === j.key;
    const small = "500 10px 'JetBrains Mono',ui-monospace,monospace";
    if (editing) {
      const commit = el => this.setNote(j, el.value);
      return e('div', { key: 'note', onMouseDown: ev => ev.stopPropagation(), style: { display: 'flex', flexDirection: 'column', gap: 3, width: '100%' } },
        e('textarea', { key: 'nt-' + j.key, defaultValue: txt, maxLength: NOTE_MAX, rows: 3, autoFocus: true, 'aria-label': 'Note on ' + j.wo, placeholder: 'Note for every dispatcher (max ' + NOTE_MAX + ' characters)',
          onInput: ev => { const c = ev.target.parentNode && ev.target.parentNode.querySelector('[data-cnt]'); if (c) c.textContent = ev.target.value.length + '/' + NOTE_MAX; },
          onKeyDown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); commit(ev.target); } if (ev.key === 'Escape') { this.ui.noteEdit = null; this.onChange(); } },
          onBlur: ev => commit(ev.target),
          style: { width: '100%', boxSizing: 'border-box', resize: 'none', padding: '4px 6px', border: '1px solid ' + C.acc, borderRadius: 3, background: 'var(--gx-acc-bg)', color: C.ink, font: "400 11.5px/1.4 'Inter',system-ui,sans-serif", outline: 'none' } }),
        e('span', { style: { display: 'flex', justifyContent: 'space-between', font: small, color: C.muted } },
          e('span', { 'data-cnt': '1' }, txt.length + '/' + NOTE_MAX), e('span', null, 'Enter saves · Esc cancels')));
    }
    if (!txt) return ro ? (where === 'list' ? e('span', { key: 'note', style: { color: C.muted } }, '—') : null)
      : e('button', { key: 'note', type: 'button', onMouseDown: ev => ev.stopPropagation(), onClick: () => { this.ui.noteEdit = j.key; this.onChange(); }, title: 'Add a note every dispatcher sees',
        style: { alignSelf: 'flex-start', padding: '1px 7px', border: '1px dashed ' + C.line, borderRadius: 3, background: 'transparent', color: C.muted, font: "500 11px 'Inter',system-ui,sans-serif", cursor: 'pointer' } }, '+ Note');
    const at = mt.noteAt ? new Date(mt.noteAt) : null, today = at && ymd(at) === this.today();
    const when = at ? (today ? '' : at.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ') + pad(at.getHours()) + ':' + pad(at.getMinutes()) : '';
    return e('div', { key: 'note', onMouseDown: ev => ev.stopPropagation(), onClick: ro ? undefined : () => { this.ui.noteEdit = j.key; this.onChange(); }, title: ro ? undefined : 'Click to edit the note',
      style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 7px', borderLeft: '3px solid ' + C.acc, borderRadius: 2, background: 'var(--gx-acc-bg)', cursor: ro ? 'default' : 'text' } },
      e('span', { style: { font: "500 11.5px/1.4 'Inter',system-ui,sans-serif", color: C.ink, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, txt),
      mt.noteBy || when ? e('span', { style: { font: small, color: C.accDeep } }, [mt.noteBy, when].filter(Boolean).join(' · ')) : null);
  }
  // Recalculate after a check-out (or other real progress): ETAs move, every job stays in its team at its place, and
  // teams with time left take extra work from H+1 (internal reason) at the end of their route.
  reflow(P, msg) {
    const J = this._J, B = this._ctx && this._ctx.B;
    if (!J || !B) return this.changed(msg);
    const where = () => { const m = new Map(); P.teams.forEach((t, i) => t.forEach(k => m.set(k, i))); P.next.forEach(k => m.set(k, 'next')); return m; };
    this.liftStarted(P);
    const before = where();
    let how;
    {
      // 2026-11-10: a job already in a team stays in that team at its place, even when the day runs long (the board flags
      // it); only the dispatcher moves it. Time freed by a check-out or a cancel is used for extra work from H+1, added
      // at the end of a route.
      const back = P.next.filter(k => (P.why[k] || 'internal') === 'internal' && !P.manual[k] && !this.forNext(P, k) && J.by.has(k));
      const pool = back.map(k => J.by.get(k)).filter(Boolean).sort(this.cmp);
      const inPool = new Set(pool.map(j => j.key)), left = [];
      P.next = P.next.filter(k => !inPool.has(k));
      pool.forEach(j => { if (!this.place(P, j, B)) left.push(j.key); });
      left.forEach(k => { P.next.push(k); if (!P.why[k]) P.why[k] = 'internal'; });
      P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; if (P.role) P.role[i] = null; } });
      how = 'teams and order kept';
    }
    const after = where(), diff = {};
    const bump = (i, d) => { const n = i === 'next' ? 'H+1' : this.tn(i); diff[n] = (diff[n] || 0) + d; };
    after.forEach((i, k) => { const b = before.get(k); if (b !== i) { bump(i, 1); if (b != null) bump(b, -1); } });
    const ch = Object.entries(diff).filter(([, d]) => d).map(([n, d]) => n + ' ' + (d > 0 ? '+' : '') + d);
    this.changed(msg + ' Plan recalculated (' + how + ')' + (ch.length ? ': ' + ch.join(', ') + '.' : ', no job changed team; ETAs updated.'));
  }
  move(P, key, dest, idx, label) {
    const J = this._rpKey ? this._Jt || this._J : this._J, j = J.by.get(key);
    // A started job stays where it is, except one waiting in H+1: a dispatcher may hand it to any team (2026-11-11).
    if (!j || (this.locked(j) && !P.next.includes(key))) return;
    // Remembered until the server has it, so it can be re-applied on top of someone else's simultaneous change.
    if (this.sh && this.sh.on) (this.sh.ops = this.sh.ops || []).push({ plan: this._rpKey || (this._ctx && (this._ctx.pkey || this._ctx.name)), key, dest, idx, before: this.neighbour(P, key, dest, idx) });
    const from = P.next.includes(key) ? 'H+1' : this.tn(P.teams.findIndex(t => t.includes(key)));
    P.teams = P.teams.map(t => t.filter(k => k !== key));
    P.next = P.next.filter(k => k !== key);
    const list = dest === 'next' ? P.next : P.teams[dest];
    list.splice(Math.max(0, Math.min(idx == null ? list.length : idx, list.length)), 0, key);
    if (dest !== 'next' && !P.home[dest] && j.cell.c != null) { P.home[dest] = j.cell.key; P.tb[dest] = this.hubOf(dest); }
    P.teams.forEach((t, i) => { if (!t.length) P.home[i] = null; });
    if (dest === 'next') { if (!P.why[key]) P.why[key] = (this.meta(key).conf === 'resched') ? 'customer' : 'internal'; }
    else delete P.why[key];
    P.manual[key] = true;
    if (P.added && P.added[key]) delete P.added[key];   // moved by hand: the dispatcher has seen this new WO
    const to = dest === 'next' ? 'H+1' : this.tn(dest);
    this.changed(label || (j.wo + ' (' + (j.uid || j.cid) + ') ' + (from === to ? 'moved to position ' + (list.indexOf(key) + 1) + ' in ' + to : 'moved from ' + from + ' to ' + to) + (dest === 'next' ? ', reason ' + P.why[key] : '') + '.'));
  }
  // The job that will follow a moved job, so the move can be re-applied at the same spot in a changed route.
  neighbour(P, key, dest, idx) {
    const list = (dest === 'next' ? P.next : P.teams[dest] || []).filter(k => k !== key);
    const i = Math.max(0, Math.min(idx == null ? list.length : idx, list.length));
    return list[i] || null;
  }
  // Position right after the started (locked) jobs at the front of a team's route: the team's next stop.
  nextSlot(P, t, key) {
    const ids = (P.teams[t] || []).filter(k => k !== key);
    let n = 0; while (n < ids.length && (j => !!j && this.locked(j))(this._J.by.get(ids[n]))) n++;
    return n;
  }
  replan() {
    if (this.behind) return;
    if (!this.ui.armed) { this.ui.armed = true; clearTimeout(this._arm); this._arm = setTimeout(() => { this.ui.armed = false; this.onChange(); }, 6000); this.onChange(); return; }
    clearTimeout(this._arm); this.ui.armed = false;
    const { P, B } = this._ctx;
    this.autoPlan(P, this._J, B, true); delete P.offer;
    this.changed('Plan re-run automatically. Locked jobs and customer reschedules were kept.');
  }
  nudge(P, key, colId, d) {
    const list = colId === 'next' ? P.next : P.teams[colId], i = list.indexOf(key), n = i + d;
    if (i < 0 || n < 0 || n >= list.length) return;
    this.move(P, key, colId, n);
  }
  // Cancelled: the WO is taken out of the plan as if it did not exist (e.g. the customer's internet came back on by
  // itself). Allowed while the job is not contacted yet or the team is only on the way; not once checked in/out or In
  // Progress in the data. The plan is recalculated at once: later ETAs move up and teams with time left take more work.
  // The WO stays out on every screen and on later days until it is closed in the source data, or restored by hand.
  cancelable(j) { const s = (this.st.meta[j.key] || {}).stat; return s !== 'checkin' && s !== 'checkout'; }
  cancel(P, j) {
    if (this.readOnly) return;
    if (!this.cancelable(j)) { this.note(j.wo + ': cannot be cancelled once checked in or checked out.'); this.ver++; return this.onChange(); }
    const ask = j.wo + ' (' + (j.uid || j.cid) + (j.name ? ' · ' + j.name : '') + ')\n\nCancel this WO? It is removed from the plan and every ETA is recalculated. It can be restored from the Cancelled WO list.';
    if (typeof window !== 'undefined' && window.confirm && !window.confirm(ask)) { this.ver++; return this.onChange(); }
    const mt = this.meta(j.key), pz = mt.pz || (mt.pz = []);
    if (pz.length && pz[pz.length - 1].b == null) pz[pz.length - 1].b = Date.now();
    const from = P.next.includes(j.key) ? 'H+1' : (i => i >= 0 ? this.tn(i) : '')(P.teams.findIndex(t => t.includes(j.key)));
    mt.cx = { at: Date.now(), by: this.user || '', from, stat: mt.stat || 'none' };
    mt.conf = 'cancel'; mt.stat = 'none';
    { const ti = P.teams.findIndex(t => t.includes(j.key)); if (ti >= 0 && P.date === this.today()) this.ghostAdd(P, ti, j.key, 'cancel', j, 'Cancelled di IDS' + (this.user ? ' · ' + this.user : '')); }
    P.teams = P.teams.map(t => t.filter(k => k !== j.key));
    P.next = P.next.filter(k => k !== j.key);
    P.teams.forEach((t, i) => { if (!t.length) { P.home[i] = null; if (P.role) P.role[i] = null; } });
    delete P.manual[j.key]; delete P.why[j.key];
    this._jobs = null; this._J = this.jobs(this._ctx.m, this._ctx.bi);
    this.reflow(P, j.wo + ' (' + (j.uid || j.cid) + ') cancelled' + (from ? ' (was in ' + from + ')' : '') + ': removed from the plan.');
  }
  restore(P, j) {
    if (this.readOnly) return;
    const mt = this.st.meta[j.key];
    if (!mt || !mt.cx) return;
    delete mt.cx; mt.conf = 'none'; this.ghostDrop(P, j.key);
    this._jobs = null; this._J = this.jobs(this._ctx.m, this._ctx.bi);
    const B = this._ctx.B, k = j.key;
    if (!P.teams.some(t => t.includes(k)) && !P.next.includes(k)) {
      const jj = this._J.by.get(k);
      if (jj && this.aside(P, jj)) { P.next.push(k); P.why[k] = jj.pend ? 'pending' : 'manual'; }
      else if (jj && !this.place(P, jj, B)) { P.next.push(k); P.why[k] = 'internal'; }
    }
    const where = P.next.includes(k) ? 'H+1' : this.tn(P.teams.findIndex(t => t.includes(k)));
    this.reflow(P, j.wo + ' (' + (j.uid || j.cid) + ') restored after cancel, placed in ' + where + '.');
  }
  setConf(P, j, v) {
    if (v === 'cancel') return this.cancel(P, j);
    const mt = this.meta(j.key), pz = mt.pz || (mt.pz = []), open = pz.length && pz[pz.length - 1].b == null;
    if (v === 'resched' && !open) pz.push({ a: Date.now() }); else if (v !== 'resched' && open) pz[pz.length - 1].b = Date.now();
    mt.conf = v;
    if (v === 'resched' && !this.locked(j)) {
      const ti = P.teams.findIndex(t => t.includes(j.key));
      if (ti >= 0 && P.date === this.today()) this.ghostAdd(P, ti, j.key, 'resched', j, 'Pelanggan minta reschedule (IDS)' + (this.user ? ' · ' + this.user : ''));
      P.why[j.key] = 'customer'; this.move(P, j.key, 'next', null, j.wo + ': customer asks to reschedule, deferred to H+1 without aging.'); return; }
    const ti = P.teams.findIndex(t => t.includes(j.key));
    if (ti >= 0 && !this.locked(j)) {
      const t = P.teams[ti].filter(k => k !== j.key);
      if (v === 'noresp') { t.push(j.key); P.teams[ti] = t; this.changed(j.wo + ': no answer, moved to the end of ' + this.tn(ti) + '.'); return; }
      if (v === 'ok') { const idx = P.teams[ti].indexOf(j.key), nr = t.findIndex(k => (this.st.meta[k] || {}).conf === 'noresp'); t.splice(nr >= 0 && nr < idx ? nr : idx, 0, j.key); P.teams[ti] = t; }
    }
    this.changed(j.wo + ': confirmation ' + CONF[v] + '.');
  }
  // Cancelled WO still open in the source data: collapsed list under the board, with Restore for a mistaken cancel.
  cxList(e, P) {
    const J = this._J, list = (J && J.cx || []).slice().sort((a, b) => ((this.st.meta[b.key] || {}).cx || {}).at - ((this.st.meta[a.key] || {}).cx || {}).at);
    if (!list.length) return null;
    const open = !!this.ui.cxOpen, ro = this.readOnly, small = "500 11px 'JetBrains Mono',ui-monospace,monospace";
    const when = t => { if (!t) return ''; const d = new Date(t); return (ymd(d) === this.today() ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    return e('div', { key: 'cx', style: { border: '1px solid ' + C.line, borderRadius: 3, background: C.white } },
      e('button', { type: 'button', onClick: () => { this.ui.cxOpen = !open; this.onChange(); }, 'aria-expanded': open,
        style: { display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', border: 0, background: 'transparent', color: C.ink, font: SANS, fontWeight: 600, cursor: 'pointer', textAlign: 'left' } },
        e('span', null, 'Cancelled WO (' + list.length + ')'), e('span', { style: { font: small, color: C.muted } }, open ? 'Hide' : 'Show')),
      open ? e('div', { style: { display: 'flex', flexDirection: 'column', borderTop: '1px solid ' + C.line } },
        ...list.map(j => {
          const cx = (this.st.meta[j.key] || {}).cx || {};
          return e('div', { key: j.key, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 10px', borderBottom: '1px solid ' + C.line } },
            e('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
              e('span', { style: { font: SANS, color: C.ink, textDecoration: 'line-through' } }, (j.uid || '—') + ' · ' + j.cid + (j.name ? ' · ' + j.name : '')),
              e('span', { style: { font: small, color: C.muted } }, j.wo + ' · ' + j.cat + ' · cancelled ' + when(cx.at) + (cx.by ? ' by ' + cx.by : '') + (cx.from ? ' · was in ' + cx.from : ''))),
            ro ? null : e('button', { type: 'button', onClick: () => this.restore(P, j), title: 'Put this WO back into the plan',
              style: { padding: '3px 10px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, fontSize: 11.5, cursor: 'pointer' } }, 'Restore'));
        }),
        e('p', { style: { margin: 0, padding: '6px 10px', font: small, color: C.muted } }, 'Cancelled WO have no team, ETA or map pin, on every screen and on later days. They leave this list once the WO is closed in the source data.')) : null);
  }
  /* ---------- place names of WO locations (2026-12-17) ----------
     Kelurahan / desa, kecamatan, kabupaten / kota and provinsi of a Plus Code, as Google Maps names them. Asked once per
     location through the proxy (geo.gs, Google geocoder), kept on the proxy and in this browser (gx.geo.v1). */
  geoMap() {
    if (!this._geo) { let o = null; try { o = store.load('gx.geo.v1'); } catch (e) {} this._geo = new Map(o && typeof o === 'object' ? Object.entries(o) : []); }
    return this._geo;
  }
  geoOf(j, noAsk) {
    const pc = j && !j.noLoc ? plusCode(j.lat, j.lng) : null; if (!pc) return null;
    const G = this.geoMap(), v = G.get(pc.full);
    if (v !== undefined) return v || null;
    if (!noAsk && this.api && this.api.geo && !(this._geoMiss && this._geoMiss.has(pc.full))) {
      const Q = this._geoQ || (this._geoQ = new Map()); if (!Q.has(pc.full)) Q.set(pc.full, [pc.full, +(+j.lat).toFixed(7), +(+j.lng).toFixed(7)]);
      if (!this._geoT && !this._geoBusy) this._geoT = setTimeout(() => this.geoFlush(), 1200);
    }
    return null;
  }
  geoFlush() {
    this._geoT = null; const Q = this._geoQ; if (!Q || !Q.size || this._geoBusy || !this.api || !this.api.geo) return;
    // only the IDS on screen asks, and not while the tab is hidden (other screens fill the shared store on the proxy)
    if (!this.active || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) { this._geoT = setTimeout(() => this.geoFlush(), 15000); return; }
    const pts = [...Q.values()].slice(0, 60); pts.forEach(p => Q.delete(p[0])); this._geoBusy = true;
    this.api.geo(pts).then(out => {
      const G = this.geoMap(), g = (out && out.geo) || {}; let n = 0;
      pts.forEach(p => { if (g[p[0]] !== undefined) { G.set(p[0], g[p[0]] || 0); n++; } else if (!(out && out.more)) (this._geoMiss || (this._geoMiss = new Set())).add(p[0]); else Q.set(p[0], p); });
      if (out && out.note && !out.more) pts.forEach(p => { if (g[p[0]] === undefined) (this._geoMiss || (this._geoMiss = new Set())).add(p[0]); });
      if (G.size > 5000) [...G.keys()].slice(0, G.size - 5000).forEach(k => G.delete(k));
      try { store.save('gx.geo.v1', Object.fromEntries(G)); } catch (e) {}
      if (n) this.onChange();
      this._geoBusy = false; if (Q.size) this._geoT = setTimeout(() => this.geoFlush(), out && out.note ? 60000 : 6000);
    }).catch(() => { this._geoBusy = false; this._geoT = setTimeout(() => this.geoFlush(), 60000); });
  }
  geoText(g) { return g ? [g[0], g[1] ? 'Kec. ' + g[1] : '', g[3] || ''].filter(Boolean).join(', ') : ''; }
  geoFull(g) { return g ? [g[0] ? 'Kelurahan/Desa ' + g[0] : '', g[1] ? 'Kecamatan ' + g[1] : '', g[2] || '', g[3] || ''].filter(Boolean).join(', ') : ''; }
  // Plus Code line under the CID: "659P+VG Jimbaran, Kec. Kuta Selatan, Bali" (Google names), until those are known
  // "85P8+9W Kerobokan Kelod, Bali" (customer area). A click shows the WO on the map.
  plusLine(e, j, key) {
    const pc = j.noLoc ? null : plusCode(j.lat, j.lng);
    if (!pc) return null;
    const g = this.geoOf(j);
    const place = g ? this.geoText(g) : [j.area, String((this._ctx && this._ctx.name) || '').replace(/^globalxtreme\s+/i, '')].filter(Boolean).join(', ');
    const txt = pc.short + (place ? ' ' + place : '');
    return e('button', { key: key || 'pc', type: 'button', 'data-plus': pc.full, onClick: ev => { ev.stopPropagation(); this.locate(j); },
      title: 'Plus Code ' + pc.full + (g ? ' · ' + this.geoFull(g) : place ? ' (' + txt + ')' : '') + '. Klik untuk melihat di peta.', 'aria-label': 'Plus Code ' + txt + ', show on the map',
      style: { display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%', padding: 0, border: 0, background: 'none', color: URG.blue.c, font: MONO, textAlign: 'left', cursor: 'pointer', textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 2 } },
      e('svg', { width: 11, height: 11, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: '0 0 auto' } }, e('path', { fill: 'currentColor', d: 'M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z' })),
      e('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, txt));
  }
  locate(j) { if (j.noLoc) return; if (j.i < 0) { if (this.onPan) this.onPan(j.lat, j.lng); return; } if (this.onLocate) this.onLocate(j.i); }
  hasJobs(m, i) {
    this._has = this._has && this._has.m === m ? this._has : { m, v: {} };
    if (i in this._has.v) return this._has.v[i];
    const ST = m[this.TY.st]; let y = false;
    if (ST) for (let k = 0; k < m.count && !y; k++) if (m.branch[k] === i && (ST[k] === 0 || ST[k] === 1)) y = true;
    return (this._has.v[i] = y);
  }

  /* ---------- view ---------- */
  // The board never disappears while newer work orders are fetched (2026-12-01): the last board stays as it was, not clickable
  // (held), until the data is there. The same elements are returned, so the map, the cards and the scroll position stay.
  view(m, ctx) {
    this.held = false;
    this._viewKey = [ctx.hostBi, ctx.full, ctx.hideF, !!ctx.mapBox, this.ui.day || '', this.today(), this.readOnly].join('|');
    const r = this.viewNow(m, ctx);
    if (!this.held) { clearTimeout(this._behT); this._last = r && (r.cards || []).some(c => c && c.title === 'Dispatch board') ? { k: this._viewKey, r } : null; }
    return r;
  }
  // ctx: { host, mapBox, full, hideF, hostBi }
  viewNow(m, ctx) {
    const R = this.R, e = R.createElement, host = ctx.host, cfg = this.st.cfg;
    const bi = this.branchIdx(m, ctx.hostBi);
    this.migrateRules();
    let J = this._J = this._Jt = this.jobs(m, bi);
    this._host = host;
    const BS = this._BS = this.bases(m, bi, J), B = BS[0];
    this.ensureRoad(J, B);
    this._ctx = { m, bi, B, name: m.branches[bi] };
    const note = (title, text, tone) => ({ kpis: [], cards: [host.card(title, { span: 12, body: e('p', { style: { margin: 0, font: "400 13px/1.6 'Inter',system-ui,sans-serif", color: tone || C.text } }, text) })] });
    // Wait for the shared plan before showing (or changing) anything, so this screen never starts from an old plan.
    if (this.api && !this.sh.ready) { this.shPoll(true); return note('Shared plan', 'Loading the shared ' + this.type + ' plan…', C.muted); }
    // Work orders could not be read from the CSV files: show nothing rather than plan from partial data, which would
    // remove work orders from the shared plan for everyone.
    if (ctx.dataProblem) return note('Work orders not loaded', 'The work-order files could not be read on this screen, so the board is hidden to keep the shared plan safe. ' + ctx.dataProblem + ' Reload the page; if this stays, ask the dashboard admin.', C.bad || '#D9483B');
    this._devs = ctx.devices || null; this._arr = ctx.arrivals || {};
    let P = this.plan(m, bi, J, B);
    if (!P && this.rolling) return { kpis: [], cards: [host.card('Plan hari ini', { span: 12, body: e('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 } },
      e('p', { style: { margin: 0, font: "400 13px/1.6 'Inter',system-ui,sans-serif", color: C.text } }, this.rolling.t),
      this.rolling.force ? e('button', { type: 'button', onClick: () => { this.ui.rollForce = true; this.onChange(); }, style: { padding: '6px 12px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, 'Lanjut dengan data WO terakhir') : null) })] };
    if (!P && this.stale) {
      const old = this.st.plans[m.branches[bi]] || {}, nJob = (old.teams || []).flat().length, nMan = Object.keys(old.manual || {}).length;
      const nConf = (old.teams || []).flat().filter(k => { const c = (this.st.meta[k] || {}).conf; return c && c !== 'none'; }).length;
      if (this.readOnly) return note('Shared plan', 'The last ' + this.type + ' plan for ' + (m.branches[bi] || 'this branch') + ' is for ' + this.fmtDay(this.stale) + '. The board appears as soon as a dispatcher confirms today\u2019s plan.', C.muted);
      const P0 = { margin: 0, font: "400 13px/1.6 'Inter',system-ui,sans-serif", color: C.text };
      const armed = this.ui.newArmed;
      const b = (label, fn, dark, extra) => e('button', { type: 'button', onClick: fn, style: { padding: '6px 12px', border: '1px solid ' + (dark ? C.ink : C.line), borderRadius: 3, background: dark ? C.ink : C.white, color: dark ? C.white : C.ink, font: SANS, cursor: 'pointer', ...(extra || {}) } }, label);
      return { kpis: [], cards: [host.card('Shared plan', { span: 12, body: e('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 } },
        e('p', { style: P0 }, 'The last ' + this.type + ' plan for ' + (m.branches[bi] || 'this branch') + ' is dated ' + this.fmtDay(this.stale) + ' (' + nJob + ' jobs in teams' + (nMan ? ', ' + nMan + ' moved by hand' : '') + (nConf ? ', ' + nConf + ' customer confirmations' : '') + '). A new day never replaces a plan by itself.'),
        e('p', { style: { ...P0, color: C.ink, fontWeight: 600 } }, 'Was this plan made last night for today and already sent to the field?'),
        e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } },
          b('Yes: keep this plan for today (same order)', () => this.carryOver(), true),
          b(armed ? 'Click again: make a new plan (order will change)' : 'No: make a new plan for today', () => {
            if (!armed) { this.ui.newArmed = true; clearTimeout(this._narm); this._narm = setTimeout(() => { this.ui.newArmed = false; this.onChange(); }, 6000); return this.onChange(); }
            this.ui.newArmed = false; this.prepare(this.today());
          }, false, armed ? { background: C.bad, borderColor: C.bad, color: C.white } : null)),
        e('p', { style: { ...P0, fontSize: 12, color: C.muted } }, 'Keep: same teams and order; checked-out WO taken out; jobs started but not finished on ' + this.fmtDay(this.stale, true) + ' get aging +' + AGING + '; confirmations and notes stay; closed WO drop out and new WO join the end of a route. New plan: jobs not done carry over with aging, confirmations are cleared, the planner builds the routes again, so the order can change. Next time, press Prepare plan before planning tomorrow in the evening.')) })] };
    }
    if (!P) return note('Shared plan', 'No ' + this.type + ' plan for ' + (m.branches[bi] || 'this branch') + ' today yet. It appears here as soon as a dispatcher opens IDS.', C.muted);
    this._ctx.P = P;
    if (this.behind) {
      if (host.idsBehind) host.idsBehind();
      clearTimeout(this._behT); this._behT = setTimeout(() => this.onChange(), 3100);
      if (this._last && this._last.k === this._viewKey) { this.held = true; return this._last.r; }
      return note('Shared plan', 'Someone updated the plan with newer work orders than this screen has loaded. Loading the latest data, then the board appears…', C.muted);
    }
    // The midday rebalance is offered, never run by itself: the dispatchers' schedule only changes when they choose.
    const rebDue = !this.readOnly && cfg.rebOn && P.date === this.today() && P.reb !== P.date && !P.prov && this.nowMin() >= cfg.rebAt;
    if (this.active) this.loadTech();
    if (this.active) { this.autoGx(P); this.autoGxIn(P); this.autoLink(P, J); this.autoTech(P); this.autoTag(P); this.autoMass(P); this.autoCheckout(P); this.autoCheckin(P); this.idleCheck(P); }
    let T = this.calc(P, B);
    if (this.active && !this.readOnly && this.punctLock(P, T)) this.save();
    this._lastT = T;
    this.etaPublish(P, T);
    this.schedPublish(P, T, J);
    this.histPublish(P, T);
    const NX = this.nextPlan(P, J, B); if (NX && this.active) this.autoLink(NX.P, NX.J);
    const kind = this.dayKind(), Pt = P;
    this._ctx.Pt = P;
    if (kind === 'next' && NX) {   // tomorrow's plan on the board and on the map
      P = this._ctx.P = NX.P; J = this._J = NX.J; this._ctx.pkey = NX.key;
      T = this.calc(P, B);
      this.schedPublish(P, T, J);
    }
    this._ctx.T = T; this._ctx.kind = kind;   // what the board shows: used by the Excel / CSV download
    this.ensureRoutes(P, B);
    const G = this._cells = this.cellStats(P, B);
    const pal = this.pal, col = n => pal[n % pal.length];

    const chip = (key, on, label, color, count, onClick, title) => e('button', { key, type: 'button', onClick, title,
      style: { display: 'flex', alignItems: 'center', gap: 7, padding: '5px 10px', border: '1px solid ' + (on ? C.ink : C.line), borderRadius: 3, background: on ? C.white : C.bg, color: on ? C.ink : '#8A8A85', font: SANS, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' } },
      color ? e('span', { style: { width: 9, height: 9, borderRadius: '50%', background: color, flex: 'none', opacity: on ? 1 : 0.35 } }) : null,
      label, count != null ? e('span', { style: { font: MONO, color: C.muted } }, fmtN(count)) : null);
    const btn = (key, label, onClick, dark, extra) => e('button', { key, type: 'button', onClick,
      style: { padding: '5px 11px', border: '1px solid ' + (dark ? C.ink : C.line), borderRadius: 3, background: dark ? C.ink : C.white, color: dark ? C.white : C.ink, font: SANS, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none', ...(extra || {}) } }, label);
    const row = (label, kids, k) => e('div', { key: k || label, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
      e('span', { style: { font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.1em', textTransform: 'uppercase', color: C.muted, minWidth: 78 } }, label), ...kids);
    const pill = (txt, tone, k) => {
      const t = { bad: [C.badBg, C.bad, C.badLine], warn: [C.warnBg, C.warn, C.warnLine], vip: [C.vipBg, C.vip, 'var(--gx-ln)'], good: [C.goodBg, C.good, 'var(--gx-ln)'], acc: ['var(--gx-acc-bg)', C.accDeep, 'var(--gx-warn-ln)'] }[tone] || [C.bg, C.muted, C.line];
      return e('span', { key: k, style: { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 3, border: '1px solid ' + t[2], background: t[0], color: t[1], font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", whiteSpace: 'nowrap' } }, txt);
    };
    const sw = (color, k, round) => e('span', { key: k, style: { width: 10, height: 10, borderRadius: round ? '50%' : 2, background: color, flex: 'none' } });

    /* road status */
    const rd = this.road, busy = rd.busy();
    const roadPct = T.hops ? Math.round(T.roadHops / T.hops * 100) : 0;
    const roadTxt = !cfg.roadOn ? 'Road routing off: straight-line estimate' : busy ? 'Loading road drive times ' + rd.done + '/' + rd.total + '…' : rd.err && !rd.m.size ? 'Road router unavailable: straight-line estimate (' + rd.err + ')' : roadPct + '% of drives on road times';

    /* KPIs */
    const used = T.filter(t => t.ids.length), sched = used.reduce((a, t) => a + t.ids.length, 0);
    const nInt = P.next.filter(k => P.why[k] !== 'customer').length, nCus = P.next.length - nInt;
    const CX = this.clusterInfo(B), avail = this.dayMin(), flNeed = Math.ceil(CX.sparse.reduce((a, j) => a + this.dur(j), 0) / avail);
    const needAll = CX.list.reduce((a, c) => a + c.need, 0) + flNeed, hot = G.filter(g => g.jobs.length >= 8).length;
    const soonN = J.list.filter(j => this.soon(j)).length, brN = J.list.filter(j => this.breached(j)).length;
    const breaches = T.reduce((a, t) => a + t.rows.reduce((b, r) => b + r.f.filter(f => f[0] === 'bad').length, 0), 0);
    const kpis = [
      { label: 'Open ' + this.type + ' jobs', value: fmtN(J.list.length), sub: (m.branches[bi] || '') + ' · last ' + cfg.maxAge + ' days' },
      { label: 'Grid cells with work', value: fmtN(G.length), sub: hot + ' red or dark red (8+ WO)' },
      { label: 'Teams needed', value: fmtN(needAll), sub: CX.list.length + ' busy cells (>' + cfg.gridMin + ' WO) + ' + flNeed + ' floater · ' + this.nTeams(P) + ' available' + (needAll > this.nTeams(P) ? ' · short by ' + (needAll - this.nTeams(P)) : '') },
      { label: 'Near SLA breach', value: fmtN(soonN), sub: cfg.nearH + ' h or less left · ' + fmtN(brN) + ' already breached' },
      { label: this.future(P) ? 'Scheduled ' + this.fmtDay(P.date, true) : 'Scheduled today', value: fmtN(sched), sub: used.length + ' of ' + this.nTeams(P) + ' teams used' + (breaches ? ' · ' + breaches + ' hour breaches' : '') },
      { label: 'Deferred to H+1', value: fmtN(P.next.length), sub: nInt + ' internal (aging) · ' + nCus + ' customer' },
      { label: 'Drive times', value: !cfg.roadOn ? 'Estimate' : busy ? '…' : roadPct + '%', sub: !cfg.roadOn ? 'road routing off' : busy ? 'loading from road router' : 'of drives on real roads' },
    ];

    /* controls */
    const brs = m.branches.map((b, i) => i).filter(i => i === bi || this.hasJobs(m, i));
    const armed = this.ui.armed;
    const controls = e('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 } },
      row('Branch', ctx.hostBi >= 0 ? [e('span', { key: 'bn', style: { font: SANS, color: C.ink } }, m.branches[bi]), e('span', { key: 'bh', style: { font: SANS, color: C.muted } }, 'set by the branch filter above')]
        : brs.map(i => chip('br' + i, i === bi, m.branches[i], null, null, () => { cfg.branch = m.branches[i]; this._jobs = null; this.changed(); }))),
      row('Plan', [
        e('span', { key: 'pd', style: { font: MONO, color: C.ink } }, this.fmtDay(P.date)),
        this.future(P) ? pill(P.day ? 'Plan besok · otomatis per area' : 'Prepared ahead · kept as it is until Re-plan', 'acc', 'pf') : null,
        e('span', { key: 'pb', style: { font: SANS, color: C.muted } }, BS.length > 1 ? 'from ' + BS.length + ' bases' : 'from ' + B.name + (B.guess ? ' (approx.)' : '')),
        this.readOnly ? e('span', { key: 'ro', style: { padding: '2px 8px', borderRadius: 3, background: C.soft, color: C.ink, font: "600 11px 'Inter',system-ui,sans-serif" } }, this.teamEdit ? 'View only · team names' : 'View only') : null,
        !this.isLive() && !this.readOnly && P.date === this.today() && this.nowMin() >= Math.max(...P.teams.map((t, i) => this.tend(i)), cfg.end) - 30
          ? e('span', { key: 'eve', style: { padding: '2px 8px', border: '1px solid ' + C.warnLine, borderRadius: 3, background: C.warnBg, color: C.warn, font: SANS } }, 'Planning tomorrow? Press Prepare plan first: this board is today\u2019s plan.') : null,
        !this.isLive() && !this.readOnly && P.date === this.today() ? (() => {
          const tgt = this.ui.prepDay && this.ui.prepDay > this.today() ? this.ui.prepDay : this.dayAfter(1), on = this.ui.prepArmed;
          return e('span', { key: 'prep', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
            btn('pp', on ? 'Click again: close today, plan ' + this.fmtDay(tgt, true) : 'Prepare plan for', () => this.prepare(tgt), true, on ? { background: C.bad, borderColor: C.bad } : null),
            e('input', { type: 'date', value: tgt, min: this.dayAfter(1), 'aria-label': 'Working day of the next plan', title: 'Working day of the next plan (default tomorrow)',
              onChange: ev => { this.ui.prepDay = ev.target.value; this.ui.prepArmed = false; this.onChange(); },
              style: { padding: '3px 6px', border: '1px solid ' + C.line, borderRadius: 3, font: SANS, color: C.ink, background: C.white } }));
        })() : null,
        this.readOnly || (kind !== 'today' && kind !== 'next') ? null : btn('td', 'Tidy all routes', () => { P.near = {}; P.nearSave = {}; P.teams = P.teams.map((ids, i) => ids.length ? this.nearPass(P, i, this.tidy(ids, this.tbase(P, i), P.ret)) : ids); this.changed('All routes put in order: started jobs, urgent VIP, then highest score first (ties: nearest stop), non-urgent VIP after the existing work.'); }),
        this.readOnly ? null : btn('st', this.ui.settings ? (this.limited ? 'Hide teams & crew ▴' : 'Hide settings ▴') : (this.limited ? 'Teams & crew ▾' : 'Settings ▾'), () => { if (this.ui.settings) this.ui.settings = false; else this.openSettings(); this.onChange(); }, false, this.ui.settings ? { borderColor: C.ink, background: C.bg } : null),
        !this.readOnly && this.draftDirty() && !this.ui.settings ? e('span', { key: 'dd', style: { display: 'inline-flex', alignItems: 'center', gap: 6, font: SANS, color: C.warn } }, 'Unsaved settings changes',
          btn('dsv', 'Save', () => this.saveSettings(), true, null), btn('ddc', 'Discard', () => this.discardSettings())) : null,
        btn('inf', this.ui.info ? 'Sembunyikan info ▴' : 'Info & legenda ▾', () => { this.ui.info = !this.ui.info; store.save('gx.ids.info', this.ui.info); this.onChange(); }, false, null),
        this.saveState() ? e('span', { key: 'ss', style: { font: SANS, color: { good: C.good, warn: C.warn, bad: C.bad, muted: C.muted }[this.saveState()[0]] } }, this.saveState()[1]) : null,
      ]),
      this.offerRow(e, row, btn, P, kind),
      ...(() => {
        const st = this.syncText(), msg = this.sh.msg && Date.now() - this.sh.msg.at < 120000 ? this.sh.msg : null;
        // Hidden with the info rows while all is well; a problem or a message always shows.
        if ((!st || (!this.ui.info && (st[0] === 'good' || st[0] === 'muted'))) && !msg) return [];
        const tone = { good: C.good, bad: C.bad, warn: C.warn, muted: C.muted };
        return [row('Shared', [
          st ? e('span', { key: 'sy', style: { display: 'flex', alignItems: 'center', gap: 6, font: SANS, color: tone[st[0]] } }, st[0] === 'good' ? e('span', { style: { width: 7, height: 7, borderRadius: '50%', background: C.good, flex: 'none' } }) : null, st[1]) : null,
          msg ? e('span', { key: 'cf', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '3px 8px', border: '1px solid ' + C.warnLine, borderRadius: 3, background: C.warnBg, font: SANS, color: C.warn } }, msg.text,
            e('button', { type: 'button', onClick: () => { this.sh.msg = null; this.onChange(); }, style: { border: 'none', background: 'none', color: C.warn, cursor: 'pointer', font: MONO } }, '×')) : null,
        ], 'sync')];
      })(),
      ctx.trackLine && (this.ui.info || ctx.trackLine[0] === 'bad') ? row('Technicians', [e('span', { key: 'tk', style: { display: 'flex', alignItems: 'center', gap: 6, font: SANS, color: { good: C.good, warn: C.warn, bad: C.bad, muted: C.muted }[ctx.trackLine[0]] } },
        ctx.trackLine[0] === 'good' ? e('span', { style: { width: 7, height: 7, borderRadius: '50%', background: C.good, flex: 'none' } }) : null, ctx.trackLine[1])], 'trk') : null,
      !(this.ui.info || (rd.err && !rd.m.size && cfg.roadOn) || P.prov) ? null : row('Road', [e('span', { key: 'rs', style: { font: SANS, color: rd.err && !rd.m.size && cfg.roadOn ? C.bad : busy ? C.warn : C.muted } }, roadTxt + (P.prov ? ' · plan is provisional until road times load' : ''))]),
      this.ui.settings && !this.readOnly ? this.settings(e, row, chip, btn) : null,
      !this.ui.info ? null : row('WO per cell', BANDS.map((b, n) => e('span', { key: 'b' + n, style: { display: 'flex', alignItems: 'center', gap: 5, font: SANS, color: C.text } },
        e('span', { style: { width: 14, height: 10, background: b.color, opacity: 0.75, border: '1px solid ' + b.color } }), b.label)), 'bands'),
      rebDue ? row('Rebalance', [e('span', { key: 'rbt', style: { font: SANS, color: C.warn } }, hm(cfg.rebAt) + ' rebalance available: re-run the plan on the current spread of open WO (started jobs and customer reschedules stay; ' + Object.keys(P.manual || {}).length + ' manual changes would be replaced).'),
        btn('rbg', 'Rebalance now', () => { P.reb = P.date; this.autoPlan(P, J, B, true); this.changed('Rebalance ' + hm(cfg.rebAt) + ' run by hand: plan re-run on the current spread of open WO.'); }, true),
        btn('rbx', 'Keep current plan', () => { P.reb = P.date; this.changed('Rebalance ' + hm(cfg.rebAt) + ' skipped: current plan kept.'); })], 'reb') : null,
      !this.ui.info ? null : row('Card colour', Object.entries(URG).filter(([k]) => k !== 'done').map(([k, u]) => e('span', { key: 'u' + k, title: u.tip, style: { display: 'flex', alignItems: 'center', gap: 5, font: SANS, color: C.text } },
        e('span', { style: { width: 12, height: 12, borderRadius: 2, background: u.c } }), u.label)), 'urg'),
      (() => {
        // Teams on the map: one compact list that folds away (remembered per screen), with the H+1 and live-technician layers.
        const shown = T.map((t, n) => n).filter(n => T[n].ids.length), on = shown.filter(n => !this.ui.hidden.has(n)).length, open = !!this.ui.mapOpen;
        const lay = [!this.ui.hideNext ? 'H+1' : null, !this.ui.hideTech ? 'live technicians' : null].filter(Boolean);
        const tick = (key, checked, onChange, label, color, count, title) => e('label', { key, title, style: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, padding: '3px 4px', borderRadius: 3, font: SANS, color: checked ? C.text : '#8A8A85', cursor: 'pointer' } },
          e('input', { type: 'checkbox', checked, onChange, 'aria-label': label, style: { margin: 0, flex: 'none', accentColor: color || C.ink } }),
          color ? sw(color, 's') : null,
          e('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label),
          count != null ? e('span', { style: { font: MONO, color: C.muted, flex: 'none' } }, String(count)) : null);
        if (!this.ui.info) return null;
        return row('Map', [
          e('button', { key: 'mt', type: 'button', 'aria-expanded': open, onClick: () => { this.ui.mapOpen = !open; this.saveHidden(); },
            style: { display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 10px', border: '1px solid ' + (open ? C.ink : C.line), borderRadius: 3, background: open ? C.bg : C.white, color: C.ink, font: SANS, cursor: 'pointer' } },
            e('span', { style: { display: 'inline-flex', gap: 2 } }, ...shown.slice(0, 8).map(n => e('span', { key: n, style: { width: 7, height: 7, borderRadius: 2, background: col(n), opacity: this.ui.hidden.has(n) ? 0.25 : 1 } }))),
            'Teams on map · ' + on + ' of ' + shown.length + (lay.length ? ' · ' + lay.join(', ') : ''), e('span', { style: { color: C.muted } }, open ? '▴' : '▾')),
          open ? e('div', { key: 'mp', style: { flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white } },
            shown.length ? e('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0 14px' } },
              ...shown.map(n => tick('lg' + n, !this.ui.hidden.has(n), () => this.toggleTeam(n), this.tn(n), col(n), T[n].ids.length, 'Show or hide ' + this.tn(n) + ': route, jobs and live technician')))
              : e('span', { style: { font: SANS, color: C.muted } }, 'No team has jobs yet.'),
            e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px solid ' + C.soft } },
              btn('va', 'All teams', () => { this.ui.hidden.clear(); this.saveHidden(); }),
              btn('vn', 'No teams', () => { T.forEach((t, n) => this.ui.hidden.add(n)); this.saveHidden(); }),
              e('span', { key: 'sep', style: { width: 1, height: 18, background: C.line } }),
              tick('vh', !this.ui.hideNext, () => { this.ui.hideNext = !this.ui.hideNext; this.saveHidden(); }, 'H+1 jobs'),
              tick('vt', !this.ui.hideTech, () => { this.ui.hideTech = !this.ui.hideTech; this.saveHidden(); }, 'Teknisi ' + this.type),
              btn('vx', 'Hide list ▴', () => { this.ui.mapOpen = false; this.saveHidden(); }))) : null,
        ], 'vis');
      })(),
      !this.ui.info ? null : row('Legend', [
        e('span', { key: 'lgn', style: { display: 'flex', alignItems: 'center', gap: 5, font: SANS, color: C.text } }, e('span', { style: { width: 10, height: 10, borderRadius: '50%', border: '2px solid #D9480F', boxSizing: 'border-box' } }), 'Deferred H+1'),
        e('span', { key: 'lgc', style: { display: 'flex', alignItems: 'center', gap: 5, font: SANS, color: C.text } },
          e('span', { style: { position: 'relative', width: 14, height: 14, boxSizing: 'border-box', borderRadius: 3, background: 'rgba(140,140,136,.2)', border: '1.5px solid rgba(31,31,29,.25)' } },
            e('span', { style: { position: 'absolute', right: -6, top: -6, width: 10, height: 10, borderRadius: '50%', background: '#2B8A3E', color: '#FFFFFF', font: "700 7px sans-serif", lineHeight: '10px', textAlign: 'center' } }, '✓')), 'Checked out'),
        e('span', { key: 'lgr', style: { display: 'flex', alignItems: 'center', gap: 5, font: SANS, color: C.text } },
          e('span', { style: { width: 14, height: 14, boxSizing: 'border-box', borderRadius: 3, background: '#FCC419', border: '1.5px solid var(--gx-ink)', font: "700 9px sans-serif", lineHeight: '11px', textAlign: 'center', color: 'var(--gx-ink)' } }, '↻'), 'Visited, customer asks to reschedule'),
        e('span', { key: 'lgd', style: { font: SANS, color: C.muted } }, 'route lines appear once the road route is loaded'),
      ], 'lgd'),
      !this.ui.info ? null : row('Opacity', [['cellA', 'Grid cells', 0.36], ['routeA', 'Route lines', 1]].map(([k, label, def]) => {
        const v = cfg[k] ?? def;
        return e('label', { key: k, style: { display: 'flex', alignItems: 'center', gap: 8, font: SANS, color: C.text } }, label,
          e('input', { type: 'range', min: 0, max: 1, step: 0.05, value: v, onChange: ev => { cfg[k] = +ev.target.value; this.ver++; this.save(); this.onChange(); }, style: { width: 120, accentColor: C.ink } }),
          e('span', { style: { font: MONO, color: C.muted, minWidth: 34 } }, Math.round(v * 100) + '%'));
      }), 'opa'));

    const tierTxt = 'VIP 10,000 · Highest 800 · High 600 · Normal 400 · Low 200';
    const cards = [
      host.card('IDS ' + this.type + ' map', {
        span: 12, meta: fmtN(J.list.length) + ' open jobs · ' + G.length + ' cells of ' + cfg.gridKm + ' km',
        body: host.mapFrame(controls, ctx.mapBox, ctx.full, ctx.hideF, SANS),
        note: !this.ui.info ? null : 'Jobs: the latest ' + this.type + ' work order per CID by timestamp, kept only while that order is open' + (cfg.prog ? ' or in progress' : '') + ', dated within the last ' + cfg.maxAge + ' days, on ' + (cfg.blocked ? 'Active and Blocked' : 'Active') + ' accounts' + (J.skipped.old ? ' (' + fmtN(J.skipped.old) + ' older open orders left out)' : '') + '. Job score = ticket priority (' + tierTxt + ') + job type + aging (' + AGING + ' per day carried over for an internal reason) + SLA overdue booster (+' + cfg.slaB0 + ' once breached, +' + cfg.slaBd + ' per working day past it). Cell colour and rank = number of open WO in the cell (density); VIP does not change the colour. Inside each team route the highest score goes first; urgent VIP (Wiredown, Power) at the front, non-urgent VIP after the existing work. Hover a cell for its numbers.' + (J.skipped.unknown ? ' ' + fmtN(J.skipped.unknown) + ' job' + (J.skipped.unknown > 1 ? 's have' : ' has') + ' an unrecognised category and count as Low/Unknown.' : '') + (J.skipped.noPrio ? ' ' + fmtN(J.skipped.noPrio) + ' job' + (J.skipped.noPrio > 1 ? 's have' : ' has') + ' no readable priority and count as Normal.' : ''),
      }),
      host.card('Priority by grid cell', {
        span: 12, meta: 'densest first (most WO) · ' + (this.ui.cellsAll || G.length <= 25 ? G.length : '25 of ' + G.length) + ' cells',
        body: this.cellTable(e, P, host, col, G),
        note: 'A busy cell holds more than ' + cfg.gridMin + ' open WO, or an urgent VIP (Wiredown, Power), and gets its own anchor team. Busy cells are staffed in order of the total score of their jobs, then topped up to Teams needed = the fewest teams that fit every job of the cell between ' + hm(cfg.start) + ' and ' + hm(cfg.end) + ' after lunch. ' + (cfg.floatPct ? cfg.floatPct + '% of the teams are kept as floaters for isolated jobs. ' : '') + 'Anchor teams with hours left take jobs from the 8 neighbouring cells only, highest score first; floaters take what is left anywhere, highest score first, and every team with hours left picks up WO on the way back to base (at most ' + cfg.homeDetour + ' min extra per stop). A WO may start up to ' + cfg.lastBefore + ' min before the team\u2019s own shift end and may finish after it. SLA ' + cfg.sla + ' h, VIP ' + cfg.slaVip + ' h, counted from WO Created inside ' + hm(cfg.start) + '–' + hm(cfg.end) + ' and paused while the customer asks to reschedule; overdue jobs get the booster. ' + (cfg.rebOn ? 'At ' + hm(cfg.rebAt) + ' the board offers a rebalance; the plan only changes if a dispatcher chooses it. ' : '') + 'Remaining jobs go to H+1.',
      }),
      host.card('Dispatch board', {
        span: 12, meta: kind === 'past' || kind === 'later' || kind === 'month' ? this.dayText(this.ui.day) : sched + ' scheduled · ' + P.next.length + ' deferred · ' + Object.keys(P.manual).length + ' manual changes',
        body: e('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          this.dayBar(e, NX),
          ...(kind === 'today' || (kind === 'next' && NX) ? [
          e('div', { key: 'sb', style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 } }, this.searchBox(e, P, T, pill), e('div', { key: 'tools', style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } }, this.exportBtns(e), this.layoutToggle(e))),
          this.newBox(e, P, T),
          this.punctBar(e, P, T),
          this.heldBox(e, P),
          P.day ? null : this.idleBox(e),
          e('div', { key: 'bd' + (P.day || '') }, this.ui.layout === 'list' ? this.listView(e, P, T, B, pill, col) : this.board(e, P, T, B, pill, col)),
          this.cxList(e, P)] : kind === 'next' ? [e('p', { key: 'nn', style: { margin: '10px 0', font: SANS, color: C.muted } }, 'Plan besok muncul di sini begitu ada dispatcher yang membuka IDS.')] : [this.histView(e, Pt, NX, J)]),
           this.fuPopup(e), this.idlePopup(e), this.alertTicker(e)),
        note: 'Click a team name to rename it. Within a route: started jobs, urgent VIP, then highest score first (equal scores: nearest stop), non-urgent VIP, then customers who did not answer. A planned lunch of ' + cfg.lunchMin + ' min, ' + dh(cfg.lunchAt - cfg.start) + ' after each team\u2019s shift start, is included in every ETA. Setting a job to Cancelled removes it from the plan (no team, ETA or map pin) and recalculates every route at once; it can be restored from the Cancelled WO list under the board. Setting a job to No answer moves it to the end of its team; Confirmed moves it back ahead of the unanswered jobs. Drag a card to reorder a route at any time. Drag a card to reorder a route, move it to another team or defer it to H+1; on touch screens use the arrows and the Move to list. Jobs on the way, checked in or checked out are locked (In Progress in the data is shown but not locked). Pending orders (rescheduled by dispatch) always start in H+1. Search a CID, User ID or WO number that is not on the board to see why it was left out, and add it by hand when needed. When a job is set to Checked out, type the real check-out time (hh:mm): the finish, the ETAs after it and the team\u2019s working time use the real time, and the plan is recalculated at once (every job stays in its team and order; a team that finishes early takes extra work from H+1 at the end of its route). A job checked in or on the way that runs past its projected finish pushes the next ETAs back automatically. Drive times marked "est." are straight-line estimates. The plan is shared: every screen that opens IDS shows the same board, and changes appear on the others within about 10 seconds.',
      }),
      host.card('Dispatcher change log', { span: 12, meta: this.type + ' · latest first', body: this.logView(e) }),
    ];
    // Dispatchers (non-admin): the map and the dispatch board only; team setup opens from the map controls.
    if (this.limited) return { kpis: [], cards: [cards[0], cards[2]] };
    return { kpis, cards };
  }

  /* ---------- search: where is a customer in today's plan ---------- */
  // Technician status of a job as one line for people: label, colour tone and the time behind it.
  woState(P, j, r, T) {
    const mt = this.st.meta[j.key] || {}, ci = this.ciOf(j), co = this.coOf(j), now = this.nowMin();
    if (co != null) return { label: 'Checked out', tone: 'done', t: 'in ' + (ci != null ? hm(ci) : '—') + ' · out ' + hm(co), rank: 3 };
    if (mt.stat === 'checkin' || ci != null) return { label: 'On site', tone: 'good', t: 'checked in ' + (ci != null ? hm(ci) : '—') + (r ? ' · done about ' + hm(r.end) : ''), rank: 0 };
    if (mt.stat === 'start') return { label: 'On the way', tone: 'acc', t: r ? 'arrives about ' + hm(r.arr) : '', rank: 1 };
    const ti = this.teamOf(P, j.key);
    if (ti != null) {
      const ms = this.massOf(P, ti), br = this.activeEv(P, ti, 'break');
      if (ms && now >= this.massAt(P, ti, ms).at) return { label: 'Waiting · mass outage', tone: 'bad', t: 'team on a mass outage until ' + hm(this.massAt(P, ti, ms).end), rank: 2 };
      if (br && now >= br.at) return { label: 'Waiting · team break', tone: 'warn', t: 'team back ' + hm(br.end != null ? br.end : br.at + this.evDur(br)), rank: 2 };
    }
    if (this.future(P)) return { label: 'Scheduled', tone: null, t: r ? 'ETA ' + hm(r.arr) : '', rank: 2 };
    if (r && r.arr < now - 15) return { label: 'Scheduled · late', tone: 'warn', t: 'ETA ' + hm(r.arr) + ' passed, no check-in', rank: 2 };
    return { label: 'Scheduled', tone: null, t: r ? 'ETA in ' + dh(Math.max(0, r.arr - now)) : '', rank: 2 };
  }
  // Every open WO of this type matching the text (CID, user ID, WO number, name, area), with where it is today.
  searchHits(P, T, q) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return [];
    const J = this._J, rowOf = new Map();
    T.forEach((t, i) => t.rows.forEach((r, n) => rowOf.set(r.k, { i, n, r })));
    const out = [];
    J.list.forEach(j => {
      const f = [j.cid, j.uid, j.wo, j.name, j.area].map(v => String(v || '').toLowerCase());
      if (!f.some(v => v.includes(q))) return;
      const exact = f.slice(0, 3).some(v => v === q);
      const at = rowOf.get(j.key), nx = P.next.indexOf(j.key);
      out.push({ j, at, nx, exact });
    });
    return out.sort((a, b) => (b.exact - a.exact) || ((a.at ? a.at.r.arr : 1e9) - (b.at ? b.at.r.arr : 1e9))).slice(0, 12);
  }

  /* ---------- why is a WO not in IDS, and add it by hand (2026-11-14) ----------
     When the search finds no open WO in today's plan, the box explains why, from the same rules jobs() applies, and
     offers "Masukkan ke IDS". A WO added by hand skips the filters (status, age, Blocked, In Progress) until it is
     closed in the data; it is shared, logged, and can be taken out again. A customer missing from the map (no
     coordinates, or a status the map does not load) is looked up in the customer data: with coordinates it is planned
     normally, without them it joins H+1 with no location (a fixed drive time is used for its ETA). */
  otherBranchForce(k) { const f = (this.st.meta[k] || {}).force; return !!f && !!this._ctx && f.branch !== this._ctx.name; }
  cidIndex(m) {
    if (m._cidIx) return m._cidIx;
    const ix = new Map(); for (let i = 0; i < m.count; i++) ix.set(String(m.cid[i]).replace(/\D/g, ''), i);
    return (m._cidIx = ix);
  }
  fetchDetail(cid) {
    const D = this._dx || (this._dx = new Map());
    if (D.has(cid)) return;
    if (!this.detail) { D.set(cid, { st: 'err' }); return; }
    D.set(cid, { st: 'loading' });
    this.detail(cid).then(d => D.set(cid, { st: 'ok', d })).catch(() => D.set(cid, { st: 'err' })).finally(() => { this.ver++; this.onChange(); });
  }
  whyNot(q) {
    const x = this._ctx; if (!x || !x.m) return [];
    const m = x.m, qq = String(q || '').trim().toLowerCase(), qd = qq.replace(/\D/g, ''); if (qq.length < 3) return [];
    const woBy = (m.woBy && m.woBy[this.type]) || new Map(), ix = this.cidIndex(m), cids = [];
    const add = c => { if (c && !cids.includes(c)) cids.push(c); };
    woBy.forEach((w, cid) => { if (String(w.wo || '').toLowerCase() === qq || (qd.length >= 5 && cid === qd)) add(cid); });
    if (m.woOpen && m.woOpen[this.type]) m.woOpen[this.type].forEach((L, cid) => { if (L.some(w => String(w.wo || '').toLowerCase() === qq)) add(cid); });
    if (qd.length >= 5 && ix.has(qd)) add(qd);
    for (let i = 0; i < m.count && cids.length < 6; i++) {
      if (String(m.uid[i] || '').toLowerCase() === qq || (qq.length >= 4 && !/^\d+$/.test(qq) && String(m.name[i] || '').toLowerCase().includes(qq))) add(String(m.cid[i]).replace(/\D/g, ''));
    }
    return cids.slice(0, 6).map(c => this.diag(c));
  }
  diag(cid) {
    const x = this._ctx, m = x.m, cfg = this.st.cfg, J = this._Jt || this._J, ix = this.cidIndex(m);
    const woBy = (m.woBy && m.woBy[this.type]) || new Map(), i = ix.has(cid) ? ix.get(cid) : null;
    // 2026-12-17: with several open WO on one CID, explain the one that is not in IDS (else the newest open one).
    const ol = m.woOpen && m.woOpen[this.type] && m.woOpen[this.type].get(cid);
    const w = ol && ol.length ? (ol.find(o => !J.by.has(String(o.wo))) || ol.slice().sort((a, b) => (b.t || 0) - (a.t || 0))[0]) : woBy.get(cid);
    const out = { cid, w, i, uid: i != null ? m.uid[i] || '' : '', name: i != null ? m.name[i] || '' : '', reasons: [], can: false };
    const when = t => { const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    if (!w) { out.reasons.push('Tidak ada WO ' + this.type + ' yang masih open untuk CID ini di data WO' + (m.woUpdated ? (m.woSrc === 'api' ? ' (data GX One ' : ' (file WO terakhir di-upload ') + when(m.woUpdated) + ')' : '') + (m.woSrc === 'api' ? '. Data diperbarui setiap menit. Bisa jadi WO-nya sudah Closed atau Cancelled, atau tipenya bukan ' : '. WO yang dibuat setelah upload terakhir belum terbaca: upload ulang file WO. Bisa juga WO-nya sudah Cancelled atau tipenya bukan ') + this.type + '.'); return out; }
    if (w.state === 2 && w.raw === 'Checked Out') { out.reasons.push('WO ' + w.wo + ' sudah Checked Out di aplikasi teknisi, jadi dianggap selesai.'); return out; }
    if (w.state === 2) { out.reasons.push('WO ' + w.wo + ' sudah Closed di data (status "' + (w.raw || 'Closed') + '").'); return out; }
    const key = String(w.wo);
    if (J.by.has(key)) {
      const P = this.st.plans[x.name];
      if (!P || !Array.isArray(P.teams) || P.teams.some(t => t.includes(key)) || P.next.includes(key)) { out.inIds = true; return out; }
      return Object.assign(out, this.heldWhy(P, J.by.get(key)), { held: true, can: true });
    }
    if (J.cxBy && J.cxBy.has(key)) { out.reasons.push('WO ' + key + ' sudah di-Cancel di IDS. Pulihkan dari daftar Cancelled WO di bawah board.'); return out; }
    if (i != null) {
      if (m.branch[i] !== x.bi) { out.reasons.push('WO ini milik cabang ' + (m.branches[m.branch[i]] || '?') + '. Buka IDS cabang itu.'); return out; }
      const prod = ((m.products || [])[m.product ? m.product[i] : -1] || {}).key || 'tidak diketahui', maxMs = (+cfg.maxAge || 0) * 86400e3;
      if (m.status[i] === 2) out.reasons.push('Status akun pelanggan Termination.');
      if (m.status[i] === 1 && !(cfg.blocked === true || (cfg.blocked === 'intracity' && /intracity/i.test(prod)))) out.reasons.push('Status akun Blocked dengan produk ' + prod + '. Hanya akun Blocked Intracity yang otomatis masuk.');
      if (w.state === 1 && !cfg.prog && !w.pend) out.reasons.push('Status WO "' + (w.raw || 'In Progress') + '", sedangkan setting "Include In Progress orders" mati.');
      if (maxMs && w.t > 0 && Date.now() - w.t > maxMs) out.reasons.push('Umur WO ' + Math.floor((Date.now() - w.t) / 86400e3) + ' hari, melewati batas ' + cfg.maxAge + ' hari.');
      if (!out.reasons.length) out.reasons.push('Tidak ada aturan yang menyaring WO ini. Coba muat ulang halaman.');
      out.can = true; return out;
    }
    const D = this._dx || (this._dx = new Map()), d = D.get(cid);
    out.offMap = true; out.can = true;
    if (!d) { this.fetchDetail(cid); out.loading = true; out.reasons.push('Pelanggan tidak tampil di peta. Mengecek data pelanggan…'); return out; }
    if (d.st === 'loading') { out.loading = true; out.reasons.push('Pelanggan tidak tampil di peta. Mengecek data pelanggan…'); return out; }
    if (d.st !== 'ok' || !d.d) { out.reasons.push('Pelanggan tidak tampil di peta, dan CID ini tidak ditemukan di data pelanggan.'); return out; }
    const c = d.d, mm = String(c.coord || '').match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
    let a = mm ? parseFloat(mm[1]) : NaN, o = mm ? parseFloat(mm[2]) : NaN;
    if (Math.abs(a) > 20 && Math.abs(o) <= 20) { const t = a; a = o; o = t; }
    const ok = a > -12 && a < 7 && o > 94 && o < 142;
    out.uid = c.uid || ''; out.name = c.name || ''; out.area = c.area || ''; out.ll = ok ? { lat: a, lng: o } : null;
    if (!/^(active|blocked|termination|termination in progress)$/i.test(String(c.status || '').trim())) out.reasons.push('Status akun "' + (c.status || 'kosong') + '": peta hanya memuat akun Active, Blocked dan Termination.');
    if (!ok) out.reasons.push(String(c.coord || '').trim() ? 'Koordinat pelanggan tidak valid ("' + c.coord + '").' : 'Koordinat pelanggan kosong di data pelanggan.');
    if (!out.reasons.length) out.reasons.push('Pelanggan tidak tampil di peta (status ' + c.status + ', koordinat ' + c.coord + ').');
    return out;
  }
  // Why an open WO of the data is not in the plan (2026-11-19). Shown in the search and in the "WO tertahan" panel.
  heldWhy(P, j) {
    const mt = this.st.meta[j.key] || {}, g = P && P.gone && P.gone[j.key], up = (this._ctx && this._ctx.m && this._ctx.m.woUpdated) || 0;
    const when = t => { const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const st = 'Status di data WO: "' + (j.raw || 'Open') + '".';
    if (mt.stat === 'checkout') return { kind: 'co', reasons: ['Sudah di-check-out di IDS' + (mt.co != null ? ' jam ' + hm(mt.co) : '') + (mt.coDay ? ' tanggal ' + mt.coDay : '') + ', jadi dikeluarkan dari plan supaya tidak dikirim ulang. ' + st + ' Kalau masih perlu kunjungan ulang (misalnya statusnya Pending karena di-reschedule), klik Masukkan ke IDS.'] };
    if (g && P.doneK && P.doneK[j.key] && this.isLive()) return { kind: 'co', reasons: ['Sudah di-check-out di IDS pada hari kerja sebelumnya, tapi GX One belum Checked Out atau Closed. ' + st + (P.hold && P.hold[j.key] ? ' Posisinya tetap di urutan ' + P.hold[j.key].name + '.' : '') + ' Hilang sendiri setelah GX One Checked Out atau Closed.'] };
    if (g) return { kind: 'left', reasons: ['WO ini sempat tidak ada di ' + (this.isLive() ? 'data GX One' : 'file WO') + ' (' + when(g) + '), jadi dikeluarkan dari plan. ' + st + (up > g ? ' Akan masuk lagi otomatis saat halaman dimuat ulang.' : (this.isLive() ? ' Akan masuk lagi otomatis di pembaruan data berikutnya, atau klik Masukkan ke IDS sekarang.' : ' Akan masuk lagi otomatis saat file WO berikutnya di-upload, atau klik Masukkan ke IDS sekarang.'))] };
    return { kind: 'wait', reasons: ['Ada di data tapi belum ditempatkan di plan. Muat ulang halaman; kalau tetap tidak masuk, klik Masukkan ke IDS.'] };
  }
  heldList(P) {
    const J = this._J; if (!J || !P || !Array.isArray(P.teams) || this.stale) return [];
    const inPlan = new Set([...P.teams.flat(), ...P.next]);
    return J.list.filter(j => !inPlan.has(j.key)).map(j => ({ j, ...this.heldWhy(P, j) }));
  }
  heldBox(e, P) {
    const V = P && P.date === this.today() && !this.stale ? P.teams.flatMap((ids, i) => ids.map(k => { const j = this._J.by.get(k), g = j && this.gxCheck(j), a = j && this.gxArrival(j), bad = [g, a].filter(x => x && !x.ok); return bad.length ? { j, i, g: { t: bad.map(x => x.t).join('. ') } } : null; })).filter(Boolean) : [];
    const L = this.heldList(P); if (!L.length && !V.length) return null;
    const ro = this.readOnly, open = !!this.ui.heldOpen;
    const btn = (key, label, onClick, solid) => e('button', { key, type: 'button', onClick, style: { padding: '3px 9px', border: '1px solid ' + C.warn, borderRadius: 3, background: solid ? C.warn : C.white, color: solid ? '#FFFFFF' : C.warn, font: "600 11.5px 'Inter',system-ui,sans-serif", cursor: 'pointer', whiteSpace: 'nowrap' } }, label);
    const nCo = L.filter(x => x.kind === 'co').length;
    return e('div', { key: 'heldbox', style: { border: '1px solid ' + C.warn, borderRadius: 4, background: C.white, padding: '6px 12px' } },
      e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.warn } }, (L.length ? 'WO TERTAHAN · ' + L.length + ' WO open di data tapi tidak ada di plan' : '') + (L.length && V.length ? ' · ' : '') + (V.length ? 'VALIDASI GX ONE · ' + V.length + ' status tracker belum sesuai (posisi WO tidak berubah)' : '') + (nCo ? ' (' + nCo + ' sudah di-check-out di IDS)' : '')),
        btn('tg', open ? 'Sembunyikan' : 'Lihat alasannya', () => { this.ui.heldOpen = !open; this.onChange(); })),
      open ? e('div', { style: { marginTop: 4 } }, ...V.map(x => e('div', { key: 'v' + x.j.key, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', padding: '6px 0', borderTop: '1px solid ' + C.soft } },
        e('span', { style: { font: "600 12.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, minWidth: 150 } }, x.j.wo),
        e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.ink, minWidth: 120 } }, this.tn(x.i)),
        e('span', { style: { font: SANS, color: C.text, flex: '1 1 320px' } }, x.g.t + '.'),
        btn('sh', 'Lihat di rute', () => this.showOnBoard(x.j)))), ...L.sort((a, b) => this.cmp(a.j, b.j)).map(x => e('div', { key: x.j.key, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', padding: '6px 0', borderTop: '1px solid ' + C.soft } },
        e('span', { style: { font: "600 12.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, minWidth: 150 } }, x.j.wo),
        e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.ink, minWidth: 120 } }, (x.j.uid || x.j.name || '—') + ' · CID ' + x.j.cid),
        e('span', { style: { font: SANS, color: C.text, flex: '1 1 320px' } }, x.reasons.join(' ')),
        ro ? null : btn('in', 'Masukkan ke IDS', () => this.forceIn({ w: { wo: x.j.wo }, cid: x.j.cid, uid: x.j.uid, name: x.j.name, area: x.j.area, can: true, reasons: x.reasons, held: true }), true)))) : null);
  }
  forceIn(dg) {
    if (this.readOnly || !dg || !dg.w || !dg.can) return;
    const x = this._ctx, P = this.st.plans[x.name], key = String(dg.w.wo);
    // Held back (checked out earlier, or dropped from an older file): clear that, so it is planned again as a new visit.
    if (P && P.gone) delete P.gone[key];
    if (P && P.doneK) delete P.doneK[key];
    const hm0 = this.st.meta[key];
    if (dg.held && hm0 && hm0.stat === 'checkout') { hm0.stat = 'none'; delete hm0.co; delete hm0.coDay; delete hm0.ci; delete hm0.ciDay; delete hm0.ciAuto; delete hm0.coAuto; delete hm0.coUndo; }
    const f = { by: this.user || '', at: Date.now(), type: this.type, branch: x.name, cid: dg.cid, uid: dg.uid || '', name: dg.name || '', area: dg.area || '', reason: dg.reasons.join(' ') };
    if (dg.offMap) { f.offMap = true; if (dg.ll) { f.lat = dg.ll.lat; f.lng = dg.ll.lng; } }
    this.meta(key).force = f; this._jobs = null;
    const J = this._J = this.jobs(x.m, x.bi), j = J.by.get(key);
    if (P && j && !P.teams.some(t => t.includes(key)) && !P.next.includes(key)) {
      if (this.aside(P, j)) { P.next.push(key); P.why[key] = j.pend ? 'pending' : 'manual'; }
      else if (!this.place(P, j, x.B)) { P.next.push(key); P.why[key] = 'internal'; }
    }
    const where = !P || !j ? '' : P.next.includes(key) ? 'H+1' : this.tn(P.teams.findIndex(t => t.includes(key)));
    this.ui.findQ = key;
    this.changed(key + ' (CID ' + dg.cid + ') added to IDS by hand' + (where ? ', placed in ' + where : '') + (j && j.noLoc ? ', no location' : '') + '. Reason it was left out: ' + dg.reasons.join(' '));
  }
  forceOut(P, j) {
    if (this.readOnly) return;
    const mt = this.st.meta[j.key]; if (!mt || !mt.force) return;
    delete mt.force; this._jobs = null;
    P.teams = P.teams.map(t => t.filter(k => k !== j.key)); P.next = P.next.filter(k => k !== j.key);
    delete P.manual[j.key]; delete P.why[j.key];
    this._J = this.jobs(this._ctx.m, this._ctx.bi);
    this.changed(j.wo + ' (CID ' + j.cid + ') taken out of IDS again (was added by hand).');
  }
  diagBox(e) {
    const tq = String(this.ui.findQ || '').trim(), L = this.whyNot(tq), ro = this.readOnly;
    const head = 'Tidak ada WO ' + this.type + ' open untuk "' + tq + '" di jadwal ' + ((this._ctx && this._ctx.name) || 'cabang ini') + '.';
    const gx = this.gxLookBox(e, tq, L);
    if (!L.length) return e('div', { key: 'nr', style: { padding: '8px 10px', border: '1px solid ' + C.line, borderTop: 'none', background: C.white, font: SANS, color: C.muted } },
      head + ' CID, User ID, nomor WO, atau nama ini tidak ditemukan di data pelanggan yang tampil di peta maupun di data WO. Cari dengan CID atau nomor WO lengkap untuk pengecekan detail.', gx);
    return e('div', { key: 'dx', style: { border: '1px solid ' + C.line, borderTop: 'none', background: C.white, maxHeight: 380, overflowY: 'auto' } },
      e('div', { style: { padding: '6px 10px', font: SANS, color: C.muted, borderBottom: '1px solid ' + C.line } }, head + ' Penjelasannya:'),
      ...L.map(dg => e('div', { key: dg.cid, style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderBottom: '1px solid ' + C.line } },
        e('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: '1 1 300px' } },
          e('span', { style: { font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink } }, [dg.uid || '—', 'CID ' + dg.cid, dg.name, dg.w ? dg.w.wo : null].filter(Boolean).join(' · ')),
          dg.inIds ? e('span', { style: { font: SANS, color: C.good } }, 'Sudah ada di IDS.') : null,
          ...dg.reasons.map((r, n) => e('span', { key: n, style: { font: SANS, color: dg.loading ? C.muted : C.bad } }, '• ' + r))),
        !ro && dg.can && !dg.loading ? e('button', { type: 'button', onClick: () => this.forceIn(dg), title: 'Masukkan WO ini ke IDS walaupun tidak memenuhi syarat. Berlaku sampai WO closed di data.',
          style: { alignSelf: 'center', padding: '5px 12px', border: '1px solid ' + C.ink, borderRadius: 3, background: C.ink, color: C.white, font: SANS, cursor: 'pointer' } },
          dg.offMap && !dg.ll ? 'Masukkan ke IDS (H+1, tanpa lokasi)' : 'Masukkan ke IDS') : null)),
      gx ? e('div', { key: 'gx', style: { padding: '8px 10px' } }, gx) : null);
  }
  /* Ask GX One directly (2026-11-30): when the search finds no open WO, one click reads the WO of that CID, or that WO
     number, as they are now. It only explains: the plan is always made from the WO list, so a searched WO never joins
     on one screen and drops out on another. */
  gxQuery(tq, L) {
    const no = tq.toUpperCase().replace(/\s/g, ''), d = tq.replace(/\D/g, '');
    if (/^(WWR|WCM)-[A-Z0-9][A-Z0-9-]{3,30}$/.test(no)) return { no };
    if (/^[\d\s]+$/.test(tq) && d.length >= 6 && d.length <= 15) return { cid: d };
    return L.length === 1 && /^\d{4,15}$/.test(L[0].cid) ? { cid: L[0].cid } : null;
  }
  gxAsk(q) {
    const D = this._gx || (this._gx = new Map()), k = q.no || q.cid;
    if (D.has(k) && D.get(k).st === 'loading') return;
    D.set(k, { st: 'loading' }); this.onChange();
    this.lookup(q).then(r => D.set(k, { st: 'ok', r })).catch(err => D.set(k, { st: 'err', msg: (err && err.message) || 'failed' })).finally(() => this.onChange());
  }
  gxVerdict(w) {
    const x = this._ctx, m = x.m, ty = w.wo.slice(0, 3), by = m.woBy && m.woBy[ty], cur = by && by.get(w.cid);
    if (w.status === 'Closed' || w.status === 'Cancelled') {
      const J = ty === this.type && this._J, still = J && J.by.has(w.wo);
      return [C.muted, 'Sudah ' + w.status + ' di GX One' + (still ? ', tapi masih open di data IDS. ' + (this.isLive() ? 'Akan keluar di pembaruan berikutnya.' : 'Upload file WO terbaru.') : ', jadi tidak masuk IDS.')];
    }
    if (w.status === 'Checked Out') return [C.muted, 'Sudah Checked Out di aplikasi teknisi (belum Closed). Dianggap selesai di IDS.'];
    if (ty !== this.type) return [C.warn, 'Masih ' + w.status + '. Ini WO ' + ty + ', buka IDS ' + ty + '.'];
    if (cur && String(cur.wo).toUpperCase() === w.wo && cur.state < 2) return [C.good, 'Masih ' + w.status + ' dan sudah ada di data IDS.'];
    return [C.bad, 'Masih ' + w.status + ' di GX One, tapi belum ada di data IDS. ' + (this.isLive() ? 'Biasanya masuk dalam 1 sampai 2 menit. Kalau tetap tidak ada, WO ini tidak ikut di daftar API: laporkan nomornya ke tim API.' : 'Upload file WO terbaru supaya masuk.')];
  }
  gxLookBox(e, tq, L) {
    const m = this._ctx && this._ctx.m, on = m && m.woLive && (m.woLive.mode === 'live' || m.woLive.mode === 'compare');
    const q = on && this.lookup ? this.gxQuery(tq, L) : null; if (!q) return null;
    const k = q.no || q.cid, s = this._gx && this._gx.get(k), busy = s && s.st === 'loading';
    const when = t => { if (!t) return '—'; const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const line = (key, color, t) => e('div', { key, style: { font: SANS, color } }, t);
    const rows = s && s.st === 'ok' ? s.r.rows.slice().sort((a, b) => b.t - a.t).slice(0, 8) : [];
    return e('div', { key: 'gxl', style: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 } },
      e('button', { key: 'b', type: 'button', disabled: busy, onClick: () => this.gxAsk(q), style: { alignSelf: 'flex-start', padding: '5px 12px', border: '1px solid ' + C.ink, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: busy ? 'default' : 'pointer' } },
        busy ? 'Mengecek GX One…' : (s ? 'Cek lagi di GX One: ' : 'Cek langsung di GX One: ') + (q.no || 'CID ' + q.cid)),
      s && s.st === 'err' ? line('er', C.bad, 'GX One belum bisa dicek. ' + s.msg) : null,
      s && s.st === 'ok' && !rows.length && !s.r.unread ? line('no', C.muted, 'Tidak ada WO WWR atau WCM untuk ' + k + ' di GX One (dicek ' + when(s.r.at) + ').') : null,
      ...rows.map(w => { const v = this.gxVerdict(w); return e('div', { key: w.wo, style: { font: SANS } },
        e('div', { style: { color: C.ink, fontWeight: 600 } }, [w.wo, 'CID ' + w.cid, w.status, 'dibuat ' + when(w.t), w.prio, w.cat].filter(Boolean).join(' · ')), e('div', { style: { color: v[0] } }, v[1])); }),
      s && s.st === 'ok' && s.r.unread ? line('un', C.warn, s.r.unread + ' WO punya status atau isian yang belum dikenali, jadi tidak ditampilkan. Beri tahu admin dashboard.') : null,
      s && s.st === 'ok' && (s.r.more || s.r.rows.length > 8) ? line('mo', C.muted, 'Hanya sebagian WO pelanggan ini yang ditampilkan.') : null,
      rows.length ? line('at', C.muted, 'Dicek ' + when(s.r.at) + '.') : null);
  }
  isLive() { const x = this._ctx; return !!(x && x.m && x.m.woSrc === 'api'); }
  // Live source line: time of the GX One snapshot, a warning when it stopped, and for admins the compare-mode result.
  woLiveLine(e) {
    const m = this._ctx && this._ctx.m, L = m && m.woLive; if (!L || L.mode === 'off' || !L.mode) return null;
    const small = "500 11px 'Inter',system-ui,sans-serif", line = (key, color, t, title) => e('div', { key, title, style: { padding: '4px 2px 0', font: small, color } }, t);
    const clock = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); };
    const lastT = () => { const c = L.last && L.last[this.type]; return c ? ' · perubahan terakhir ' + clock(c.at) + ': ' + [c.add ? c.add + ' baru' : '', c.done ? c.done + ' selesai' : '', c.upd ? c.upd + ' berubah' : ''].filter(Boolean).join(', ') : ' · belum ada perubahan sejak layar dibuka'; };
    if (L.mode === 'live') {
      const nT = this._ctx.P ? this._ctx.P.teams.length : this.teamCount(), tm = this.techMap(nT), un = this.techList().filter(t => t.n && tm.find(t.name, t.id) == null);
      const tw = this.readOnly || !un.length ? '' : 'Teknisi GX One yang belum dihubungkan ke team: ' + un.slice(0, 6).map(t => t.name + ' (' + t.n + ')').join(', ') + (un.length > 6 ? ', dan ' + (un.length - 6) + ' lainnya' : '') + '. WO-nya tetap dibagi IDS. Hubungkan di Teams & crew.';
      const min = Math.floor((Date.now() - L.at) / 60000), nm = m.woNoMap ? m.woNoMap[this.type] : { loc: m.woNoCust ? m.woNoCust[this.type] : 0, st: {} }, nst = Object.keys(nm.st), nc = nm.loc + nst.reduce((a, k) => a + nm.st[k], 0), down = !!L.problem || min >= 5;
      return e('div', { key: 'wl' },
        line('a', down ? C.bad : C.good, down ? '● DATA LIVE TERPUTUS. IDS memakai data GX One terakhir, jam ' + clock(L.at) + ' (' + min + ' menit lalu). ' + (L.problem || 'Belum ada data baru.') : '● LIVE dari GX One · diperbarui ' + clock(L.at) + (L.counts ? ' · ' + L.counts[this.type] + ' WO ' + this.type + ' open' : '') + lastT()),
        tw ? line('t', C.warn, tw) : null,
        nc ? line('b', C.warn, nc + ' WO ' + this.type + ' open tidak otomatis masuk (semua cabang): ' + [nm.loc ? nm.loc + ' tanpa koordinat di GX One' : ''].concat(nst.map(k => nm.st[k] + ' status akun ' + k)).filter(Boolean).join(', ') + '. Cari CID atau nomor WO-nya, lalu klik Masukkan ke IDS.') : null);
    }
    if (this.limited) return null;
    if (!L.diff) return line('a', C.warn, 'Mode uji data live: GX One belum bisa dibaca. ' + (L.problem || ''));
    const d = L.diff[this.type], few = l => l.slice(0, 8).join(', ') + (l.length > 8 ? ', …' : '');
    return e('div', { key: 'wl' },
      line('a', C.muted, 'Mode uji data live (IDS masih memakai file WO) · ' + this.type + ' open, dibuat 30 hari terakhir: GX One ' + d.api + ', file ' + d.csv + ', sama ' + d.both + ' · jam GX One ' + clock(L.at) + lastT() + (L.problem ? ' · ' + L.problem : '')),
      d.onlyApi.length ? line('b', C.muted, 'Hanya di GX One (' + d.onlyApi.length + '): ' + few(d.onlyApi)) : null,
      d.onlyCsv.length ? line('c', C.muted, 'Hanya di file (' + d.onlyCsv.length + '): ' + few(d.onlyCsv)) : null,
      d.time.length ? line('d', C.warn, 'WO Created berbeda lebih dari 2 menit (' + d.time.length + '), cek zona waktu API: ' + few(d.time)) : null,
      d.prio.length ? line('f', C.warn, 'Priority berbeda (' + d.prio.length + '): ' + few(d.prio)) : null,
      d.cat.length ? line('g', C.warn, 'Analysis category berbeda (' + d.cat.length + '): ' + few(d.cat)) : null);
  }
  woFresh(e) {
    const live = this.woLiveLine(e); if (this.isLive()) return live;
    const x = this._ctx, t = x && x.m && x.m.woUpdated; if (!t) return live;
    const d = new Date(t), age = (Date.now() - t) / 3600e3, old = age >= 2;
    const txt = 'File WO terakhir di-upload ' + d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' (' + (age < 1 ? Math.max(1, Math.round(age * 60)) + ' menit' : Math.floor(age) + ' jam') + ' lalu)' + (old ? '. WO yang dibuat setelah itu belum masuk: upload ulang file WO.' : '.');
    const file = e('div', { key: 'wf', style: { padding: '4px 2px 0', font: "500 11px 'Inter',system-ui,sans-serif", color: old ? C.warn : C.muted } }, txt);
    return live ? e('div', { key: 'wfl' }, file, live) : file;
  }
  // Drag handle (2026-11-19): a WO card or row is moved only by dragging this grip, so its text can be selected and
  // copied like normal text. The whole card or row is shown as the drag image. Move to stays available.
  grip(e, j, on) {
    if (!on) return null;
    return e('span', { key: 'grip', draggable: true, title: 'Tarik untuk memindahkan WO ini', 'aria-label': 'Drag ' + j.wo,
      onDragStart: ev => {
        this.ui.drag = j.key;
        try {
          ev.dataTransfer.setData('text/plain', j.key); ev.dataTransfer.effectAllowed = 'move';
          const el = ev.currentTarget.closest('[data-wo]'); if (el && ev.dataTransfer.setDragImage) ev.dataTransfer.setDragImage(el, 16, 16);
        } catch (x) {}
      },
      onDragEnd: () => { if (this.ui.drag || this.ui.drop) { this.ui.drag = null; this.ui.drop = null; this.onChange(); } },
      style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, minWidth: 18, height: 22, marginRight: 2, borderRadius: 3, background: C.soft, color: C.muted, cursor: 'grab', font: "700 13px 'JetBrains Mono',ui-monospace,monospace", lineHeight: 1, userSelect: 'none', flex: 'none' } }, '⠿');
  }
  // Scroll the board (or list) to a job and outline it for a few seconds.
  showOnBoard(j) {
    this.ui.hl = j.key; this.onChange();
    clearTimeout(this._hlT); this._hlT = setTimeout(() => { if (this.ui.hl === j.key) { this.ui.hl = null; this.onChange(); } }, 8000);
    setTimeout(() => { try { const el = document.getElementById('ids-wo-' + this.type + '-' + j.key); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); } catch (x) {} }, 60);
  }
  searchBox(e, P, T, pill) {
    const q = this.ui.findQ || '', hits = this.searchHits(P, T, q), tq = q.trim();
    const toneC = { good: C.good, acc: C.accDeep, bad: C.bad, warn: C.warn, done: C.muted };
    const input = e('input', { key: 'fq', type: 'search', value: q, placeholder: 'Find a customer: CID, user ID, WO, name…', 'aria-label': 'Find a customer in today\u2019s plan',
      onChange: ev => { this.ui.findQ = ev.target.value; this.onChange(); }, onKeyDown: ev => { if (ev.key === 'Escape') { this.ui.findQ = ''; this.onChange(); } if (ev.key === 'Enter' && hits[0] && hits[0].at) this.showOnBoard(hits[0].j); },
      style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: '1px solid ' + (tq ? C.ink : C.line), borderRadius: 3, background: C.white, color: C.ink, font: "500 13px 'Inter',system-ui,sans-serif", outline: 'none' } });
    const res = tq.length < 2 ? null : !hits.length
      ? this.diagBox(e)
      : e('div', { key: 'rs', style: { border: '1px solid ' + C.line, borderTop: 'none', background: C.white, maxHeight: 380, overflowY: 'auto' } },
        ...hits.map(h => {
          const j = h.j, mt = this.st.meta[j.key] || {}, r = h.at ? h.at.r : null, st = this.woState(P, j, r, T), ug = URG[r ? r.urg : this.urgency(j, null)] || URG.blue;
          const where = h.at ? this.tn(h.at.i) + ' · stop ' + (h.at.n + 1) + ' of ' + T[h.at.i].rows.length + ' · ETA ' + hm(r.arr)
            : h.nx >= 0 ? 'Deferred to H+1 · ' + ({ customer: 'customer request', pending: 'Pending (rescheduled)', manual: 'added by hand, no location' }[P.why[j.key]] || 'internal reason') : 'Not in today\u2019s plan';
          return e('div', { key: j.key, style: { display: 'grid', gridTemplateColumns: 'minmax(170px,1.1fr) minmax(190px,1.3fr) minmax(150px,1fr) auto', gap: '4px 12px', alignItems: 'center', padding: '8px 10px', borderTop: '1px solid ' + C.soft, borderLeft: '4px solid ' + ug.c } },
            e('div', { style: { minWidth: 0 } },
              e('div', { style: { font: "600 13px 'Inter',system-ui,sans-serif", color: C.ink } }, (j.uid || '—') + ' · CID ' + j.cid),
              e('div', { style: { font: MONO, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, j.wo + ' · ' + (j.name || '—') + (j.area ? ' · ' + j.area : ''))),
            e('div', { style: { minWidth: 0 } },
              e('div', { style: { font: "600 12px 'Inter',system-ui,sans-serif", color: h.at ? C.ink : h.nx >= 0 ? C.warn : C.muted } }, where),
              e('div', { style: { font: MONO, color: C.muted } }, j.cat + ' · ' + j.tier + ' · ' + ug.label + (mt.conf && mt.conf !== 'none' ? ' · customer: ' + CONF[mt.conf] : ''))),
            e('div', { style: { minWidth: 0 } },
              e('div', { style: { font: "600 12px 'Inter',system-ui,sans-serif", color: toneC[st.tone] || C.text } }, st.label),
              e('div', { style: { font: MONO, color: C.muted } }, st.t),
              mt.note ? e('div', { style: { font: "500 11px 'Inter',system-ui,sans-serif", color: C.accDeep, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: mt.note }, 'Note: ' + mt.note) : null),
            e('div', { style: { display: 'flex', gap: 4 } },
              h.at || h.nx >= 0 ? e('button', { type: 'button', onClick: () => this.showOnBoard(j), style: { padding: '3px 9px', border: '1px solid ' + C.ink, borderRadius: 3, background: C.ink, color: C.white, font: SANS, cursor: 'pointer', whiteSpace: 'nowrap' } }, 'Show on board') : null,
              j.forced && !this.readOnly ? e('button', { type: 'button', onClick: () => this.forceOut(P, j), title: 'Keluarkan lagi WO yang tadi dimasukkan manual', style: { padding: '3px 9px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.bad, font: SANS, cursor: 'pointer' } }, 'Keluarkan') : null,
              e('button', { type: 'button', onClick: () => this.locate(j), style: { padding: '3px 9px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, 'Locate')));
        }));
    return e('div', { key: 'find', style: { flex: '1 1 420px', maxWidth: 820, display: 'flex', flexDirection: 'column' } }, input, res, this.woFresh(e));
  }


  /* ---------- ETA snapshot for DotAI (Apps Script action 'eta') ----------
     Every screen that computes today's plan (board or arrivals TV) sends a small snapshot of where each customer's WO
     stands: status, ETA as a time instant, how many jobs come before it, and what the team is doing now. No technician
     name, phone or position leaves this screen. Sent when the content changes, and every 5 minutes as a heartbeat so
     the API can tell a fresh snapshot from an old one. */
  etaRows(P, T) {
    const now = this.nowMin(), mid = new Date(); mid.setHours(0, 0, 0, 0);
    const at = m => Math.round(mid.getTime() + m * 60000), rows = [], J = this._J;
    const team = (t, n) => {
      for (let q = n - 1; q >= 0; q--) {
        const o = t.rows[q], mo = this.st.meta[o.j.key] || {};
        if (this.coOf(o.j) != null) break;
        if (mo.stat === 'checkin' || this.ciOf(o.j) != null) return 'prev_onsite';
        if (mo.stat === 'start') return 'prev_onway';
      }
      const anyDone = t.rows.slice(0, n).some(o => this.coOf(o.j) != null);
      return anyDone ? 'between_jobs' : now < this.st.cfg.start ? 'not_started' : 'between_jobs';
    };
    T.forEach((t, i) => t.rows.forEach((r, n) => {
      const j = r.j, mt = this.st.meta[j.key] || {}, st = this.woState(P, j, r, T);
      let code = st.rank === 3 ? 'done' : st.label === 'On site' ? 'onsite' : st.label === 'On the way' ? 'onway'
        : st.label === 'Waiting · mass outage' ? 'mass' : st.label === 'Waiting · team break' ? 'break' : st.label === 'Scheduled · late' ? 'late' : 'scheduled';
      if (mt.conf === 'resched' && (code === 'scheduled' || code === 'late')) code = 'resched';
      const ahead = t.rows.slice(0, n).filter(o => this.coOf(o.j) == null).length;
      rows.push([j.wo, j.cid, j.uid || '', code, code === 'done' || code === 'onsite' ? null : at(r.arr), ahead, code === 'scheduled' || code === 'late' || code === 'resched' ? team(t, n) : '', mt.conf || 'none']);
    }));
    P.next.forEach(k => { const j = J.by.get(k); if (j) rows.push([j.wo, j.cid, j.uid || '', 'next', null, null, '', (this.st.meta[k] || {}).conf || 'none']); });
    (J.cx || []).forEach(j => rows.push([j.wo, j.cid, j.uid || '', 'cancel', null, null, '', 'cancel']));
    return rows;
  }
  etaPublish(P, T) {
    if (!this.api || !this.api.eta || !this.sh || !this.sh.on || !P || P.date !== this.today() || !this._ctx) return;
    let rows; try { rows = this.etaRows(P, T); } catch (e) { return; }
    const branch = this._ctx.name, sig = JSON.stringify(rows), k = this.type + '|' + branch, E = this._eta || (this._eta = {});
    const last = E[k];
    if (last && (last.busy || (last.sig === sig && Date.now() - last.at < 5 * 60000))) return;
    E[k] = { sig, at: Date.now(), busy: true };
    this.api.eta({ type: this.type, branch, date: P.date, rows })
      .catch(() => { E[k].at = 0; })
      .finally(() => { E[k].busy = false; });
  }

  /* ---------- schedule snapshot for the technician app (Apps Script schedule.gs, 2026-12-02) ----------
     The route of every team as this screen computes it: order, ETA, finish, drive time and distance from the previous
     stop, check-in and check-out, customer confirmation, dispatcher note and warnings. GX One reads it through the
     schedule API and passes it on to the GX Technician app. Today's plan is sent when it changes and every 5 minutes;
     tomorrow's plan when a dispatcher has it on screen. */
  schedCode(P, j, r, T) {
    if (this.future(P)) return 'scheduled';
    const mt = this.st.meta[j.key] || {}, st = this.woState(P, j, r, T);
    let code = st.rank === 3 ? 'done' : st.label === 'On site' ? 'onsite' : st.label === 'On the way' ? 'onway'
      : st.label === 'Waiting · mass outage' ? 'mass' : st.label === 'Waiting · team break' ? 'break' : st.label === 'Scheduled · late' ? 'late' : 'scheduled';
    if (mt.conf === 'resched' && (code === 'scheduled' || code === 'late')) code = 'resched';
    return code;
  }
  schedSnap(P, T, J) {
    const m = this._ctx.m, [y, mo, d] = String(P.date).split('-').map(Number), d0 = new Date(y, mo - 1, d).getTime();
    const ms = v => v == null || !isFinite(v) ? null : Math.round(d0 + v * 60000), r1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
    const today = P.date === this.today(), at = v => v == null ? null : ms(v);
    const acct = ['Active', 'Blocked', 'Termination'], extra = j => j.i >= 0 && m ? { prod: ((m.products || [])[m.product ? m.product[j.i] : -1] || {}).key || '', vari: m.variant ? m.variant[j.i] || '' : '', acct: acct[m.status ? m.status[j.i] : -1] || '' } : {};
    const job = (j, mt) => ({ wo: j.wo, cid: j.cid, uid: j.uid || '', nm: j.name || '', area: j.area || '', lat: isFinite(j.lat) ? j.lat : null, lng: isFinite(j.lng) ? j.lng : null,
      cat: j.cat || '', prob: j.prob || '', prio: j.prio || j.tier || '', tier: j.tier || '', dow: j.dow || '', t: j.t || null, gs: j.raw || '', rep: ((this.gxRep(j) || {}).rep) || '',
      tech: j.tech || '', tid: j.techId || '', mates: j.mates && j.mates !== '-' ? j.mates : '', conf: mt.conf || 'none', note: mt.note || '', nb: mt.noteBy || '', na: mt.noteAt || null, ...extra(j) });
    const teams = P.teams.map((ids, i) => {
      const h = this.tbase(P, i) || {}, L = this.lunchE(i)[0];
      return { n: i + 1, name: this.tn(i), tx: this.techNames(i).map(x => { const p = String(x).split('|'); return [p[0].trim(), (p[1] || '').trim()]; }), hub: { name: h.name || '', lat: isFinite(h.lat) ? h.lat : null, lng: isFinite(h.lng) ? h.lng : null },
        s: ms(this.tstart(i)), e: ms(this.tend(i)), lunch: L ? [ms(L.at), ms(L.end)] : null, area: (this.workArea(P, i) || {}).name || '' };
    });
    const rows = [];
    T.forEach((t, i) => t.rows.forEach((r, n) => {
      const j = r.j, mt = this.st.meta[j.key] || {}, code = this.schedCode(P, j, r, T), prev = n ? t.rows[n - 1].j : null;
      rows.push({ ...job(j, mt), team: i, seq: n + 1, of: t.rows.length, code, eta: ms(r.arr), end: ms(r.end), dur: Math.round(this.dur(j)), hop: Math.round(r.hop || 0), km: r1(r.d), road: !!r.road,
        prev: prev ? prev.wo : null, next: n + 1 < t.rows.length ? t.rows[n + 1].j.wo : null, ahead: t.rows.slice(0, n).filter(o => this.coOf(o.j) == null).length,
        ci: today ? at(this.ciOf(j)) : null, co: today ? at(this.coOf(j)) : null, nw: !!this.isNew(P, j), fl: (r.f || []).slice(0, 8).map(x => String(x[1]).slice(0, 160)) });
    }));
    const next = P.next.map(k => { const j = J.by.get(k); return j ? { ...job(j, this.st.meta[k] || {}), code: 'next', why: P.why[k] || '' } : null; }).filter(Boolean);
    const cx = (J.cx || []).map(j => ({ wo: j.wo, cid: j.cid, uid: j.uid || '', code: 'cancel' }));
    return { v: 1, teams, rows, next, cx };
  }
  schedPublish(P, T, J) {
    if (!this.api || !this.api.sched || !this.sh || !this.sh.on || !P || !this._ctx || P.date < this.today() || this.readOnly) return;
    let snap; try { snap = this.schedSnap(P, T, J || this._J); } catch (e) { return; }
    const branch = this._ctx.name, sig = JSON.stringify(snap), k = this.type + '|' + branch + '|' + P.date, E = this._sch || (this._sch = {}), last = E[k];
    if (last && (last.busy || (last.sig === sig && (P.date !== this.today() || Date.now() - last.at < 5 * 60000)))) return;
    E[k] = { sig, at: Date.now(), busy: true };
    this.api.sched({ type: this.type, branch, date: P.date, snap })
      .catch(() => { E[k].at = 0; E[k].sig = ''; })
      .finally(() => { E[k].busy = false; });
  }

  /* ---------- arrivals board (airport style, read only) ---------- */
  // Board settings of this screen (sort, filters, page time, rows): kept in this browser only.
  arrPrefs() {
    if (!this._arrP) { const v = store.load('gx.ids.arr.' + this.type) || {}; this._arrP = { sort: 'eta', team: 'all', status: 'all', area: 'all', sec: 15, rows: 'auto', ...v }; }
    return this._arrP;
  }
  setArr(patch) { Object.assign(this.arrPrefs(), patch); store.save('gx.ids.arr.' + this.type, this._arrP); this.ui.arrPage = 0; this._arrAt = Date.now(); this.onChange(); }
  // One timer per board: turns the page every `sec` seconds and keeps the clock and the statuses fresh.
  arrTimer() {
    if (this._arrT) return;
    this._arrAt = Date.now(); this._arrMin = -1;
    this._arrT = setInterval(() => {
      if (!this.arrOn) return;
      const pr = this.arrPrefs(), now = Date.now(), min = Math.floor(now / 30000);
      let ch = false;
      if (!this.ui.arrPause && this._arrPages > 1 && now - this._arrAt >= Math.max(5, +pr.sec || 15) * 1000) { this.ui.arrPage = ((this.ui.arrPage || 0) + 1) % this._arrPages; this._arrAt = now; ch = true; }
      if (min !== this._arrMin) { this._arrMin = min; ch = true; }
      if (ch) this.onChange();
    }, 1000);
  }
  arrivals(m, ctx) {
    this.held = false;
    const R = this.R, e = R.createElement, host = ctx.host;
    const bi = this.branchIdx(m, ctx.hostBi), name = m.branches[bi];
    const note = (text, tone) => ({ kpis: [], cards: [host.card(this.type + ' arrivals board', { span: 12, body: e('p', { style: { margin: 0, font: "400 13px/1.6 'Inter',system-ui,sans-serif", color: tone || C.muted } }, text) })] });
    if (this.api && !this.sh.ready) { this.shPoll(true); return note('Loading the shared ' + this.type + ' plan…'); }
    if (ctx.dataProblem) return note('The work-order files could not be read on this screen. ' + ctx.dataProblem, C.bad);
    const J = this._J = this._Jt = this.jobs(m, bi), BS = this._BS = this.bases(m, bi, J), B = BS[0];
    this.ensureRoad(J, B);
    this._devs = ctx.devices || null; this._arr = ctx.arrivals || {};
    const P0 = this.st.plans[name], today = this.today();
    if (!P0 || !Array.isArray(P0.home)) return note('No ' + this.type + ' plan for ' + name + ' yet. The board fills as soon as a dispatcher opens the planner.');
    if (P0.date < today) return note('The last ' + this.type + ' plan for ' + name + ' is dated ' + this.fmtDay(P0.date) + '. The board fills as soon as a dispatcher confirms today\u2019s plan.');
    // Work orders the plan has but this screen's data does not yet: reload the data (the plan was made from newer data).
    const miss = [...P0.teams.flat(), ...P0.next].some(k => !J.by.has(k));
    if (miss && host.idsBehind) host.idsBehind();
    if (host.idsBehind && Date.now() - (this.dataAt || Date.now()) > 15 * 60000) host.idsBehind();
    const P = { ...P0, teams: P0.teams.map(t => t.filter(k => J.by.has(k))), next: P0.next.filter(k => J.by.has(k)) };
    this._ctx = { m, bi, B, name, P };
    const T = this.calc(P, B), now = this.nowMin(), pr = this.arrPrefs();
    this.etaPublish(P, T);
    this.arrTimer();
    const rows = [];
    T.forEach((t, i) => t.rows.forEach((r, n) => { const st = this.woState(P, r.j, r, T); rows.push({ r, i, n, st, j: r.j }); }));
    const areaOf = x => x.j.area || this.cellName(x.j);
    const next = rows.filter(x => x.st.rank <= 2 && x.st.label !== 'On site' && x.r.arr >= now - 15).sort((a, b) => a.r.arr - b.r.arr)[0];
    // KPIs over the whole plan, not the filter
    const onSite = rows.filter(x => x.st.rank === 0).length, onWay = rows.filter(x => x.st.rank === 1).length, done = rows.filter(x => x.st.rank === 3).length;
    const late = rows.filter(x => x.st.label === 'Scheduled · late').length;
    const kpis = [
      { label: 'On site now', value: fmtN(onSite), sub: 'technicians checked in at a WO' },
      { label: 'On the way', value: fmtN(onWay), sub: 'driving to their next WO' },
      { label: 'Next arrival', value: next ? hm(next.r.arr) : '—', sub: next ? (next.j.uid || 'CID ' + next.j.cid) + ' · ' + this.tn(next.i) : 'nothing scheduled' },
      { label: 'Done today', value: fmtN(done), sub: 'of ' + fmtN(rows.length) + ' WO in today\u2019s plan' },
      { label: 'Waiting', value: fmtN(rows.length - done - onSite - onWay), sub: (late ? late + ' past their ETA · ' : '') + P.next.length + ' deferred to H+1' },
    ];
    const PS = this.punctSum(P, rows.map(x => x.j));
    kpis.push({ label: 'Tepat waktu (vs ETA)', value: PS.prom.n ? fmtN(PS.prom.ontime) + ' / ' + fmtN(PS.prom.ontime + PS.prom.late + PS.prom.early) : '—', sub: 'Delay ' + PS.prom.late + ' · lebih cepat ' + PS.prom.early + (PS.prom.wait ? ' · lewat ETA ' + PS.prom.wait : '') });
    // Filters and sort
    let list = rows.filter(x => (pr.team === 'all' || String(x.i) === String(pr.team)) && (pr.area === 'all' || areaOf(x) === pr.area)
      && (pr.status === 'all' || (pr.status === 'active' ? x.st.rank <= 1 : pr.status === 'onsite' ? x.st.rank === 0 : pr.status === 'onway' ? x.st.rank === 1 : pr.status === 'waiting' ? x.st.rank === 2 : pr.status === 'notdone' ? x.st.rank < 3 : x.st.rank === 3)));
    const byEta = (a, b) => a.r.arr - b.r.arr;
    list.sort(pr.sort === 'team' ? (a, b) => a.i - b.i || a.n - b.n : pr.sort === 'status' ? (a, b) => a.st.rank - b.st.rank || byEta(a, b) : byEta);
    // Pages
    const fsEl = typeof document !== 'undefined' ? document.fullscreenElement : null, fs = !!(fsEl && fsEl.id === 'ids-arr-' + this.type);
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const per = pr.rows === 'auto' ? Math.max(6, Math.min(30, Math.floor((vh - (fs ? 190 : 330)) / 47))) : Math.max(5, +pr.rows || 15);
    const pages = this._arrPages = Math.max(1, Math.ceil(list.length / per));
    if ((this.ui.arrPage || 0) >= pages) this.ui.arrPage = 0;
    const pg = this.ui.arrPage || 0, shown = list.slice(pg * per, pg * per + per);
    // ---------- view ----------
    const MONO12 = "600 12px 'JetBrains Mono',ui-monospace,monospace";
    const sel = (key, label, val, opts, on) => e('label', { key, style: { display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 4px 4px 10px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white } },
      e('span', { style: { font: "600 10px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.1em', textTransform: 'uppercase', color: C.muted } }, label),
      e('select', { value: val, onChange: ev => on(ev.target.value), 'aria-label': label, style: { border: 'none', background: 'transparent', color: C.ink, font: "600 12px 'Inter',system-ui,sans-serif", padding: '2px 4px', cursor: 'pointer', maxWidth: 190 } },
        ...opts.map(([k, v]) => e('option', { key: k, value: k }, v))));
    const btn = (key, label, on, dark, title) => e('button', { key, type: 'button', onClick: on, title, style: { padding: '5px 11px', border: '1px solid ' + (dark ? C.ink : C.line), borderRadius: 3, background: dark ? C.ink : C.white, color: dark ? C.white : C.ink, font: SANS, cursor: 'pointer', whiteSpace: 'nowrap' } }, label);
    const areas = [...new Set(rows.map(areaOf))].sort();
    const d = new Date(), clock = pad(d.getHours()) + ':' + pad(d.getMinutes());
    const head = e('div', { key: 'hd', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', background: C.ink, color: C.white, borderRadius: '3px 3px 0 0', borderBottom: '3px solid ' + C.acc } },
      e('div', null,
        e('div', { style: { font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.16em', textTransform: 'uppercase', color: C.acc } }, (this.type === 'WCM' ? 'WCM maintenance' : 'WWR wiredown') + ' · ' + name),
        e('div', { style: { font: "600 20px 'Inter',system-ui,sans-serif", letterSpacing: '0.02em' } }, 'Technician arrivals')),
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 16 } },
        e('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 7, font: "600 11px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.12em' } },
          e('span', { style: { width: 9, height: 9, borderRadius: '50%', background: this.sh.err ? C.bad : C.acc, boxShadow: '0 0 0 3px rgba(249,201,0,.25)' } }), this.sh.err ? 'RECONNECTING' : 'LIVE'),
        e('div', { style: { textAlign: 'right' } },
          e('div', { style: { font: "600 24px 'JetBrains Mono',ui-monospace,monospace", lineHeight: 1 } }, clock),
          e('div', { style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: '#B8B8B3' } }, this.fmtDay(P.date)))));
    const ctrl = e('div', { key: 'ct', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 12px', background: C.paper, borderLeft: '1px solid ' + C.line, borderRight: '1px solid ' + C.line } },
      sel('so', 'Sort', pr.sort, [['eta', 'ETA, earliest first'], ['status', 'Status, then ETA'], ['team', 'Team route order']], v => this.setArr({ sort: v })),
      sel('tm', 'Team', pr.team, [['all', 'All teams']].concat(T.map((t, i) => t.rows.length ? [String(i), this.tn(i)] : null).filter(Boolean)), v => this.setArr({ team: v })),
      sel('st', 'Status', pr.status, [['all', 'All status'], ['active', 'On site + on the way'], ['onsite', 'On site'], ['onway', 'On the way'], ['waiting', 'Waiting / scheduled'], ['notdone', 'Not done yet'], ['done', 'Checked out']], v => this.setArr({ status: v })),
      sel('ar', 'Area', pr.area, [['all', 'All areas']].concat(areas.map(a => [a, a])), v => this.setArr({ area: v })),
      e('span', { key: 'sp', style: { flex: 1 } }),
      e('button', { key: 'pp', type: 'button', title: this.ui.arrPause ? 'Resume page turning' : 'Pause page turning', onClick: () => { this.ui.arrPause = !this.ui.arrPause; this._arrAt = Date.now(); this.onChange(); },
        style: { width: 32, height: 30, border: '1px solid ' + C.acc, borderRadius: 3, background: this.ui.arrPause ? C.acc : 'var(--gx-acc-bg)', color: C.ink, font: "700 12px 'JetBrains Mono',ui-monospace,monospace", cursor: 'pointer' } }, this.ui.arrPause ? '▶' : 'II'),
      e('label', { key: 'sc', style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, font: "500 11px 'Inter',system-ui,sans-serif", color: C.muted } }, 'Next page every',
        e('input', { key: 'sec' + pr.sec, type: 'number', min: 5, max: 300, step: 5, defaultValue: pr.sec, 'aria-label': 'Seconds per page', onBlur: ev => { const v = Math.round(+ev.target.value); if (v >= 5 && v <= 300 && v !== pr.sec) this.setArr({ sec: v }); }, onKeyDown: ev => { if (ev.key === 'Enter') ev.target.blur(); },
          style: { width: 46, padding: '2px 4px', border: '1px solid ' + C.line, borderRadius: 3, font: MONO12, color: C.ink, textAlign: 'center' } }), 's'),
      sel('rw', 'Rows', String(pr.rows), [['auto', 'Fit screen'], ['10', '10'], ['15', '15'], ['20', '20'], ['25', '25']], v => this.setArr({ rows: v })),
      e('span', { key: 'cnt', style: { padding: '6px 10px', borderRadius: 3, background: C.acc, color: C.onAcc, font: MONO12 } }, fmtN(list.length) + ' WO'),
      btn('fs', fs ? 'Exit TV mode' : 'TV mode', () => { try { if (fs) document.exitFullscreen(); else { const el = document.getElementById('ids-arr-' + this.type); if (el && el.requestFullscreen) el.requestFullscreen(); } } catch (x) {} }, true, 'Full screen for a TV'));
    const th = { padding: '9px 12px', font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.1em', textTransform: 'uppercase', color: C.ink, textAlign: 'left', background: C.acc, whiteSpace: 'nowrap' };
    const toneC = { good: C.good, acc: C.accDeep, bad: C.bad, warn: C.warn, done: C.muted };
    const dot = { good: '#2E7D4F', acc: C.acc, bad: C.bad, warn: '#D09A1C', done: '#9A9A95' };
    const td = { padding: '9px 12px', borderBottom: '1px solid ' + C.soft, verticalAlign: 'middle' };
    const body = shown.map(x => {
      const j = x.j, r = x.r, ug = URG[r.urg] || URG.blue, isNext = next && next.j.key === j.key, done = x.st.rank === 3;
      return e('tr', { key: j.key, style: { background: isNext ? 'var(--gx-acc-bg)' : done ? C.paper : C.white, opacity: done ? 0.72 : 1 } },
        e('td', { style: { ...td, borderLeft: '5px solid ' + (isNext ? C.acc : done ? C.line : ug.c) } },
          e('div', { style: { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0 8px' } },
            e('span', { style: { font: "600 15px 'Inter',system-ui,sans-serif", color: C.ink } }, j.uid || j.name || '—'),
            e('span', { style: { padding: '0 5px', border: '1px solid ' + C.line, borderRadius: 2, font: "600 9.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, 'CID'),
            e('span', { style: { font: MONO12, color: C.text } }, j.cid)),
          e('div', { style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, j.wo + ' · ' + j.cat + ' · ' + j.tier + (j.t > 0 ? ' · dibuat ' + created(j.t) : ''))),
        e('td', { style: td },
          e('div', { style: { display: 'flex', alignItems: 'center', gap: 7, font: "600 13.5px 'Inter',system-ui,sans-serif", color: C.ink } },
            e('span', { style: { width: 10, height: 10, borderRadius: 2, flex: 'none', background: this.pal[x.i % this.pal.length] } }), this.tn(x.i)),
          e('div', { style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, 'stop ' + (x.n + 1) + ' of ' + T[x.i].rows.length)),
        e('td', { style: td },
          e('div', { style: { font: "600 17px 'JetBrains Mono',ui-monospace,monospace", color: done ? C.muted : C.ink } }, hm(r.arr), isNext ? e('span', { style: { marginLeft: 8, padding: '1px 6px', borderRadius: 2, background: C.acc, color: C.onAcc, font: "700 10px 'JetBrains Mono',ui-monospace,monospace", verticalAlign: 'middle' } }, 'NEXT') : null),
          e('div', { style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, (this.ciOf(j) != null ? 'arrived · ' : 'ETA · ') + this.fmtDay(P.date, true)),
          (() => { const pu = this.punct(P, j, true), b = (lab, y) => y && y.cls ? e('span', { key: lab, title: lab + ' ' + hm(y.base) + (y.d != null ? ', selisih ' + (y.d > 0 ? '+' : '') + y.d + ' menit' : ''), style: { padding: '0 5px', borderRadius: 2, background: PUNCT[y.cls][1], color: '#FFFFFF', font: "700 9.5px 'JetBrains Mono',ui-monospace,monospace", whiteSpace: 'nowrap' } }, '' + PUNCT[y.cls][0] + (y.d != null && y.cls !== 'ontime' ? ' ' + (y.d > 0 ? '+' : '') + y.d + 'm' : '')) : null;
            const L = [b('ETA', pu.prom)].filter(Boolean); return L.length ? e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 } }, ...L) : null; })()),
        e('td', { style: td },
          e('div', { style: { display: 'flex', alignItems: 'center', gap: 7, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.04em', textTransform: 'uppercase', color: toneC[x.st.tone] || C.text } },
            e('span', { style: { width: 8, height: 8, borderRadius: '50%', flex: 'none', background: dot[x.st.tone] || C.line } }), x.st.label),
          e('div', { style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, x.st.t || '—')),
        e('td', { style: { ...td, whiteSpace: 'nowrap' } }, e('span', { title: ug.tip, style: { padding: '2px 8px', borderRadius: 3, background: done ? C.soft : ug.c, color: done ? C.muted : C.white, font: "600 11px 'Inter',system-ui,sans-serif" } }, done ? 'Done' : ug.label)),
        e('td', { style: { ...td, textAlign: 'right' } }, e('span', { style: { display: 'inline-block', padding: '4px 10px', border: '1.5px solid ' + C.ink, borderRadius: 3, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: areaOf(x) }, areaOf(x))));
    });
    const table = e('div', { key: 'tb', style: { overflowX: 'auto', border: '1px solid ' + C.line, borderTop: 'none', background: C.white } },
      e('table', { style: { width: '100%', minWidth: 860, borderCollapse: 'collapse' } },
        e('thead', null, e('tr', null, ...['User ID / CID', 'Team', 'ETA', 'Technician track', 'Priority', 'Area'].map((h2, i) => e('th', { key: i, style: { ...th, textAlign: i === 5 ? 'right' : 'left' } }, h2)))),
        e('tbody', null, ...(body.length ? body : [e('tr', { key: 'em' }, e('td', { colSpan: 6, style: { ...td, padding: '28px 12px', textAlign: 'center', font: SANS, color: C.muted } }, rows.length ? 'No work order matches these filters.' : 'No work orders in today\u2019s plan.'))]))));
    const pb = (k, label, on, active) => e('button', { key: k, type: 'button', onClick: on, style: { minWidth: 30, height: 28, padding: '0 6px', border: '1px solid ' + (active ? C.acc : C.line), borderRadius: 3, background: active ? C.acc : C.white, color: C.ink, font: MONO12, cursor: 'pointer' } }, label);
    const go = n => { this.ui.arrPage = (n + pages) % pages; this._arrAt = Date.now(); this.onChange(); };
    const nums = []; for (let n = 0; n < pages; n++) if (pages <= 11 || n < 2 || n >= pages - 2 || Math.abs(n - pg) <= 2) nums.push(n); else if (nums[nums.length - 1] !== -1) nums.push(-1);
    const foot = e('div', { key: 'ft', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', background: C.paper, border: '1px solid ' + C.line, borderTop: 'none', borderRadius: '0 0 3px 3px' } },
      e('span', { style: { font: SANS, color: C.muted } }, list.length ? 'Showing ' + (pg * per + 1) + '–' + Math.min(list.length, pg * per + per) + ' of ' + fmtN(list.length) + ' WO' : '—'),
      e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } }, pb('pv', '‹', () => go(pg - 1)), ...nums.map((n, i) => n < 0 ? e('span', { key: 'g' + i, style: { padding: '4px 2px', color: C.muted } }, '…') : pb('p' + n, String(n + 1), () => go(n), n === pg)), pb('nx', '›', () => go(pg + 1))),
      e('span', { style: { font: MONO, color: C.ink } }, (this.ui.arrPause ? 'Paused' : 'Auto · ' + pr.sec + ' s') + ' · page ' + (pg + 1) + ' / ' + pages));
    const wrap = e('div', { id: 'ids-arr-' + this.type, style: { display: 'flex', flexDirection: 'column', background: fs ? C.bg : 'transparent', padding: fs ? 18 : 0, minHeight: fs ? '100vh' : 0, boxSizing: 'border-box', overflowY: fs ? 'auto' : 'visible' } },
      head, ctrl,
      e('div', { key: 'pu', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 16px', padding: '8px 12px', background: C.white, borderLeft: '1px solid ' + C.line, borderRight: '1px solid ' + C.line, borderTop: '1px solid ' + C.soft } },
        e('span', { style: { font: "700 12px 'Inter',system-ui,sans-serif", color: C.ink } }, 'Ketepatan kedatangan'),
        ...[['prom', 'vs ETA']].map(([b, lab]) => e('span', { key: b, style: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } },
          e('span', { style: { font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.08em', textTransform: 'uppercase', color: C.muted } }, lab),
          ...['ontime', 'late', 'early', 'wait'].map(c => PS[b][c] || c !== 'wait' ? e('span', { key: c, style: { padding: '2px 9px', borderRadius: 3, background: PUNCT[c][1], color: '#FFFFFF', font: "700 13px 'Inter',system-ui,sans-serif" } }, PUNCT[c][0] + ' ' + PS[b][c] + (PS[b].n ? ' · ' + pctOf(PS[b][c], PS[b].n) : '')) : null)))),
      table, foot,
      e('div', { key: 'nt', style: { marginTop: 8, font: "500 11px 'Inter',system-ui,sans-serif", color: C.muted } },
        'Read only: follows the shared ' + this.type + ' plan of the dispatchers within about 10 seconds. ETA = planned arrival on the current route (arrival time once checked in). Ketepatan = check-in vs ETA yang dikunci (WO pertama: ETA plan saat shift mulai, berikutnya: saat WO sebelumnya check-out); tepat waktu = check-in ±' + PUNCT_TOL + ' menit. Sort, filters, page time and rows are kept on this screen only.'));
    if (!this._fsHook && typeof document !== 'undefined') { this._fsHook = true; document.addEventListener('fullscreenchange', () => this.onChange()); window.addEventListener('resize', () => { if (this.arrOn) this.onChange(); }); }
    return { kpis: fs ? [] : kpis, cards: [host.card(this.type + ' arrivals board', { span: 12, meta: fmtN(rows.length) + ' WO today · ' + done + ' done', body: wrap })] };
  }

  /* ---------- layout toggle (Google Drive style) and list layout ---------- */
  layoutToggle(e) {
    const blue = '#2F6FE0', icon = paths => e('svg', { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { display: 'block' } }, ...paths.map((d, i) => e('path', { key: i, d, fill: 'currentColor' })));
    const LIST = ['M3 7h18v2H3zM3 11h18v2H3zM3 15h18v2H3z'], GRID = ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], CHECK = ['M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'];
    const seg = (v, label, ic, first) => {
      const on = (this.ui.layout || 'board') === v;
      return e('button', { key: v, type: 'button', title: label, 'aria-label': label, 'aria-pressed': on, onClick: () => { if (!on) this.setLayout(v); },
        style: { display: 'flex', alignItems: 'center', gap: 4, padding: '6px 14px', border: 'none', borderLeft: first ? 'none' : '1px solid #747775', background: on ? '#C2E7FF' : C.white, color: on ? '#001D35' : '#444746', cursor: on ? 'default' : 'pointer' } },
        on ? icon(CHECK) : null, icon(ic));
    };
    return e('div', { role: 'group', 'aria-label': 'Board layout', style: { display: 'inline-flex', border: '1px solid #747775', borderRadius: 999, overflow: 'hidden', flex: 'none' } },
      seg('list', 'List layout', LIST, true), seg('board', 'Board layout', GRID, false));
  }
  /* ---------- Locate team (2026-12-04) ----------
     Shows where the team's technician is now: the team's tracker (GX One tracker or Traccar) on the map. */
  teamLocBtn(e, P, n) {
    if (P && P.day) return null;   // tomorrow: nobody is on the road for that plan yet
    const dv = this.trackerOf(n), ok = !!(dv && dv.lat != null && isFinite(dv.lat));
    const age = ok && dv.last ? Math.max(0, Math.round((Date.now() - dv.last) / 60000)) : null;
    const tip = !this.devs() ? 'Live tracking is not on for this screen' : !dv ? 'No technician of this team sends a position' : !ok ? dv.name + ' has no position yet'
      : dv.name + ' · position ' + (age == null ? '' : age < 1 ? 'just now' : age + ' min ago') + (dv.state ? ' · ' + dv.state : '');
    return e('button', { key: 'tloc', type: 'button', disabled: !ok, title: tip, 'aria-label': 'Locate ' + this.tn(n) + ' on the map',
      onClick: () => { if (ok && this.onLocateTech) this.onLocateTech(dv); },
      style: { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px', border: '1px solid ' + (ok ? C.ink : C.line), borderRadius: 999, background: ok ? C.white : C.bg, color: ok ? C.ink : C.muted,
        font: "600 11px 'Inter',system-ui,sans-serif", cursor: ok ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap', opacity: ok ? 1 : 0.6 } },
      e('span', { 'aria-hidden': 'true', style: { width: 8, height: 8, borderRadius: '50%', background: !ok ? '#9A9A95' : dv.state === 'online' ? '#2E7D4F' : dv.state === 'stale' ? '#D09A1C' : '#9A9A95' } }),
      ok ? 'Locate team' : 'No position');
  }

  /* ---------- download (2026-12-04) ----------
     The plan on the board (today, tomorrow or a history day as shown) as tables for Excel / CSV: every work order with its
     team, technicians, statuses, ETA, check-in and check-out; a summary per team; today's technician alarms; the change log. */
  exportData() {
    const x = this._ctx || {}, P = x.P, T = x.T, J = this._J;
    if (!P || !T || !J) return null;
    const date = P.date || this.today(), branch = x.name || '', today = date === this.today();
    const tm = v => v == null || !isFinite(v) ? '' : hm(v), gm = j => isFinite(j.lat) && isFinite(j.lng) ? 'https://www.google.com/maps?q=' + (+j.lat).toFixed(6) + ',' + (+j.lng).toFixed(6) : '';
    const techs = n => this.techNames(n).map(v => linkOf(v).name).filter(Boolean).join(', ');
    const gxSt = j => { const g = this.gxRep(j); return (g && g.st) || (j.prog ? 'In Progress' : j.pend ? 'Pending' : 'Open'); };
    const woCols = ['Tanggal', 'Cabang', 'Tipe', 'Team', 'Teknisi GX One', 'Urutan', 'Nomor WO', 'CID', 'User ID', 'Pelanggan', 'Area', 'Pekerjaan', 'Kategori',
      'Prioritas', 'Skor', 'Status WO (GX One)', 'Status pelanggan', 'Status teknisi', 'ETA', 'Perkiraan selesai', 'Check-in', 'Check-out', 'Lama di lokasi (menit)',
      'Durasi rencana (menit)', 'Perjalanan (menit)', 'Jarak (km)', 'Alasan H+1', 'Catatan', 'Tiba (GX One)', 'Jarak teknisi ke titik WO saat tiba (m)', 'Latitude', 'Longitude', 'Plus Code', 'Kelurahan/Desa', 'Kecamatan', 'Kabupaten/Kota', 'Google Maps',
      'Dibuat di GX One', 'ETA (dikunci)', 'ETA dikunci saat', 'Selisih vs ETA (menit)', 'Ketepatan kedatangan',
      'Alasan terlambat', 'Catatan alasan', 'Alasan dari'];
    const RP = today && !P.day ? this.punctReport(P, T) : null, LW = new Map(RP ? RP.late.map(z => [z.j.key, z.w]) : []);
    const lwOf = j => { const w = LW.get(j.key); return w ? [LATE_WHY[w.r] || w.r, w.note || '', w.auto ? 'Otomatis' : 'Dispatcher'] : ['', '', '']; };
    const pxOf = j => { if (!today || P.day) return [created(j.t), '', '', '', '']; const x = this.punct(P, j, true), f = y => y ? [tm(y.base), y.d == null ? '' : y.d, y.cls ? PUNCT[y.cls][0] : ''] : ['', '', ''], a = f(x.plan), b = f(x.prom);
      return [created(j.t), b[0], x.prom ? x.prom.src || '' : '', b[1], b[2]]; };
    const arr = this._arr || {}, arrOf = j => arr[String(j.wo).toUpperCase()] || null;
    const rowOf = (j, team, tech, pos, r) => {
      const mt = this.st.meta[j.key] || {}, ci = today ? this.ciOf(j) : (mt.ci != null && mt.ciDay === date ? +mt.ci : null), co = today ? this.coOf(j) : (mt.co != null && mt.coDay === date ? +mt.co : null);
      const note = String(mt.note || '');
      return [date, branch, this.type, team, tech, pos, j.wo, j.cid, j.uid || '', j.name || '', j.area || '', j.prob || '', j.cat || '', j.tier || '', Math.round(this.score(j)), gxSt(j),
        CONF[mt.conf || 'none'] || '', STAT[mt.stat || 'none'] || '', r ? tm(r.arr) : '', r ? tm(r.end) : '', tm(ci), tm(co), ci != null && co != null ? Math.max(0, Math.round(co - ci)) : '',
        Math.round(this.dur(j)), r ? r.hop : '', r ? Math.round(r.d * 10) / 10 : '', team === 'H+1' ? ({ internal: 'Internal', customer: 'Permintaan pelanggan', pending: 'Pending', manual: 'Ditambah manual' }[P.why[j.key]] || 'Internal') : '',
        note, arrOf(j) && arrOf(j)[0] ? new Date(arrOf(j)[0]).toTimeString().slice(0, 5) : '', arrOf(j) && arrOf(j)[1] != null ? arrOf(j)[1] : '', isFinite(j.lat) ? +(+j.lat).toFixed(6) : '', isFinite(j.lng) ? +(+j.lng).toFixed(6) : '', (plusCode(j.lat, j.lng) || {}).full || '', ...(g => g ? [g[0] || '', g[1] || '', g[2] || ''] : ['', '', ''])(this.geoOf(j, true)), gm(j), ...pxOf(j), ...lwOf(j)];
    };
    const wo = [], sum = [];
    T.forEach((t, n) => {
      const team = this.tn(n), tech = techs(n);
      t.rows.forEach((r, k) => wo.push(rowOf(r.j, team, tech, k + 1, r)));
      const js = t.rows.map(r => r.j), ci = js.filter(j => (this.st.meta[j.key] || {}).stat === 'checkin' || (this.st.meta[j.key] || {}).stat === 'checkout').length;
      const co = js.filter(j => (this.st.meta[j.key] || {}).stat === 'checkout' || (today && this.coOf(j) != null)).length;
      const dv = this.trackerOf(n);
      if (t.ids.length || tech) sum.push([date, branch, this.type, team, tech, t.ids.length, ci, co, t.ids.length - co, Math.round(t.work), t.trav, Math.round(t.dist * 10) / 10, tm(this.tstart(n)), tm(this.tend(n)), t.ids.length ? tm(t.finish) : '',
        dv ? dv.name : '', dv && dv.state ? dv.state : '']);
    });
    P.next.forEach(k => { const j = J.by.get(k); if (j) wo.push(rowOf(j, 'H+1', '', '', null)); });
    (J.cx || []).forEach(j => wo.push(rowOf(j, 'Cancelled', '', '', null)));
    const alarms = this.idleRecs(date).map(({ a }) => [date, branch, a.tn || this.tn(a.team), IDLE_T[a.type] || a.type, a.at ? new Date(a.at).toTimeString().slice(0, 5) : '', a.wo || '', a.dev || '',
      a.ackAt ? new Date(a.ackAt).toTimeString().slice(0, 5) : '', a.by || '', a.agent || '', a.reason || '', a.note || '', a.endAt ? new Date(a.endAt).toTimeString().slice(0, 5) : '', a.endWhy || '']);
    // Coordinate check: how far the technician's phone was from the WO pin when GX One recorded the arrival. Far = the pin
    // (service location in GX One) is probably not at the customer's house.
    const chk = wo.filter(r => r[woCols.indexOf('Jarak teknisi ke titik WO saat tiba (m)')] !== '').map(r => {
      const m = +r[woCols.indexOf('Jarak teknisi ke titik WO saat tiba (m)')];
      return [r[6], r[7], r[8], r[9], r[3], r[woCols.indexOf('Tiba (GX One)')], m, m <= 50 ? 'Cocok' : m <= 150 ? 'Agak jauh, cek' : 'Titik WO kemungkinan melenceng',
        r[woCols.indexOf('Latitude')], r[woCols.indexOf('Longitude')], r[woCols.indexOf('Google Maps')]];
    }).sort((a, b) => b[6] - a[6]);
    const day0 = new Date(date + 'T00:00:00').getTime();
    const log = (this.st.log || []).filter(l => l.at >= day0 && l.at < day0 + 864e5)
      .map(l => [new Date(l.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), l.by || '', l.msg || '']);
    return {
      file: 'IDS ' + this.type + ' ' + (branch || 'semua') + ' ' + date,
      sheets: [
        { name: 'Work orders', cols: woCols, rows: wo, widths: { 'Pelanggan': 26, 'Nomor WO': 22, 'Teknisi GX One': 30, 'Plus Code': 14, 'Kelurahan/Desa': 20, 'Kecamatan': 18, 'Kabupaten/Kota': 20, 'Google Maps': 44, 'Catatan': 30, 'Area': 22 } },
        { name: 'Per team', cols: ['Tanggal', 'Cabang', 'Tipe', 'Team', 'Teknisi GX One', 'Jumlah WO', 'Sudah check-in', 'Sudah check-out', 'Belum selesai', 'Jam kerja (menit)', 'Perjalanan (menit)', 'Jarak (km)', 'Shift mulai', 'Shift selesai', 'Perkiraan selesai', 'Tracker', 'Status tracker'], rows: sum, widths: { 'Teknisi GX One': 30, 'Tracker': 24 } },
        ...(RP ? [{ name: 'Ketepatan', cols: ['Patokan', 'WO dinilai', 'Tepat waktu', '% tepat waktu', 'Delay', '% delay', 'Lebih cepat', '% lebih cepat', 'Belum tiba, lewat ETA', '% belum tiba'],
          rows: [['vs ETA', RP.all.prom]].map(([l, y]) => [l, y.n, y.ontime, pctOf(y.ontime, y.n), y.late, pctOf(y.late, y.n), y.early, pctOf(y.early, y.n), y.wait, pctOf(y.wait, y.n)])
            .concat([[], ['Alasan terlambat', 'Jumlah WO', '% dari WO terlambat']], Object.keys(RP.why).sort((a, b) => RP.why[b] - RP.why[a]).map(k => [LATE_WHY[k] || k, RP.why[k], pctOf(RP.why[k], RP.late.length)])), widths: { 'Patokan': 40 } }] : []),
        { name: 'Cek koordinat', cols: ['Nomor WO', 'CID', 'User ID', 'Pelanggan', 'Team', 'Tiba (GX One)', 'Jarak teknisi ke titik WO (m)', 'Penilaian', 'Latitude', 'Longitude', 'Google Maps'], rows: chk, widths: { 'Pelanggan': 26, 'Nomor WO': 22, 'Penilaian': 30, 'Google Maps': 44 } },
        { name: 'Alarm teknisi', cols: ['Tanggal', 'Cabang', 'Team', 'Jenis alarm', 'Mulai', 'WO', 'Teknisi', 'Ditangani', 'Oleh', 'Yang menelepon', 'Alasan', 'Catatan', 'Selesai sendiri', 'Sebab selesai'], rows: alarms, widths: { 'Catatan': 30, 'Alasan': 24 } },
        { name: 'Log perubahan', cols: ['Waktu', 'Oleh', 'Perubahan'], rows: log, widths: { 'Perubahan': 100 } },
      ],
    };
  }
  exportBtns(e) {
    if (!this.onExport) return null;
    const b = (k, label, title) => e('button', { key: k, type: 'button', title, onClick: () => this.onExport(k, this.exportData()),
      style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', border: '1px solid ' + C.line, borderRadius: 999, background: C.white, color: C.ink, font: "600 12px 'Inter',system-ui,sans-serif", cursor: 'pointer', whiteSpace: 'nowrap' } },
      e('span', { 'aria-hidden': 'true' }, '\u2193'), label);
    return e('div', { key: 'exp', role: 'group', 'aria-label': 'Download report', style: { display: 'inline-flex', gap: 6, flex: 'none' } },
      b('xlsx', 'Excel', 'Download the board as an Excel file: work orders, per team, technician alarms, change log'), b('csv', 'CSV', 'Download the work orders on the board as CSV'));
  }

  // One table: a section per team (header with hub, shift, tracker and totals), one row per job in route order, H+1 last.
  listView(e, P, T, B, pill, col) {
    const J = this._J, ro = this.readOnly, th = { padding: '6px 6px', font: "600 10.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.06em', textTransform: 'uppercase', color: C.muted, textAlign: 'left', borderBottom: '1px solid ' + C.line, whiteSpace: 'nowrap', background: C.paper, position: 'sticky', top: 0, zIndex: 1 };
    const heads = ['#', 'Work order', 'Customer', 'Job', 'Priority', 'ETA', 'Drive', 'Customer status', 'Technician', 'Check-in', 'Check-out', ''];
    const rows = [];
    const drop = this.ui.drop;
    const section = (id, title, color, info, n, warn) => {
      const onDragOver = ev => { if (!this.ui.drag) return; ev.preventDefault(); this.setDrop(id, n); };
      const onDrop = ev => { ev.preventDefault(); const k = this.ui.drag, d = this.ui.drop; this.ui.drag = null; this.ui.drop = null; if (k && d) this.move(P, k, d.col, d.idx); else this.onChange(); };
      rows.push(e('tr', { key: 'h' + id, onDragOver, onDrop },
        e('td', { colSpan: heads.length, style: { padding: '10px 8px 6px', borderTop: '2px solid ' + (drop && drop.col === id ? C.ink : C.line), background: warn ? C.warnBg : C.white } },
          e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' } },
            e('span', { style: { display: 'flex', alignItems: 'center', gap: 7, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.06em', textTransform: 'uppercase', color: C.ink } },
              e('span', { style: { width: 10, height: 10, borderRadius: warn ? '50%' : 2, background: warn ? 'transparent' : color, border: warn ? '2px solid ' + color : 'none', boxSizing: 'border-box' } }), title),
            ...info))));
    };
    T.forEach((t, n) => {
      const home = P.home[n] ? this.M.cellLabel(P.home[n]) : null;
      section(n, this.nameInput(e, n), col(n), [
        pill(t.ids.length ? t.ids.length + ' jobs' : 'Idle', t.ids.length ? 'good' : null, 'pj'),
        t.ids.length ? e('span', { key: 'tt', style: { font: MONO, color: t.finish > this.tend(n) ? C.warn : C.muted } }, nf1(t.work / 60) + ' h work · ' + t.trav + ' min drive · ' + nf1(t.dist) + ' km · done ' + hm(t.finish)) : null,
        this.teamLocBtn(e, P, n),
        e('div', { key: 'br', style: { flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start' } }, this.techHead(e, P, n), this.baseRow(e, P, n, home), this.evRow(e, P, n))], t.rows.length);
      if (!t.rows.length) rows.push(e('tr', { key: 'e' + n }, e('td', { colSpan: heads.length, style: { padding: '8px', font: SANS, color: C.muted } }, ro ? 'No jobs' : 'No jobs. Drag a job onto the team header, or use Move to.')));
      rows.push(...this.holdCards(e, P, n, heads.length));
      rows.push(...this.withBreaks(P, n, t.rows, (r, i) => this.rowEl(e, P, r.j, r, n, i, pill), (x, k) => this.breakCard(e, x, n + '-' + k, true, heads.length), g => this.ghostCard(e, g, true, heads.length)));
    });
    const open = this.ui.listNext !== false;
    section('next', 'Defer to H+1', '#D9480F', [pill(P.next.length + ' jobs', 'warn', 'pn'),
      e('button', { key: 'tg', type: 'button', onClick: () => { this.ui.listNext = !open; this.onChange(); }, style: { padding: '2px 8px', border: '1px solid ' + C.warnLine, borderRadius: 3, background: C.white, color: C.warn, font: SANS, cursor: 'pointer' } }, open ? 'Hide' : 'Show'),
      e('span', { key: 'nx', style: { font: SANS, color: C.warn } }, 'Internal reasons add aging +' + AGING + ' tomorrow. Customer requests do not.')], P.next.length, true);
    if (open) P.next.forEach((k, i) => { const j = J.by.get(k); if (j) rows.push(this.rowEl(e, P, j, null, 'next', i, pill)); });
    return e('div', { style: { overflowX: 'auto', border: '1px solid ' + C.line, borderRadius: 3, background: C.white } },
      e('table', { style: { width: '100%', minWidth: 1280, borderCollapse: 'collapse' } },
        e('thead', null, e('tr', null, ...heads.map((h, i) => e('th', { key: i, style: th }, h)))),
        e('tbody', null, ...rows)));
  }
  // One job as a table row: the same information and actions as a board card.
  rowEl(e, P, j, r, colId, idx, pill) {
    const mt = this.st.meta[j.key] || { conf: 'none', stat: 'none' }, lk = this.locked(j) && !P.next.includes(j.key), ro = this.readOnly, ug = URG[r ? r.urg : this.urgency(j, null)] || URG.blue;
    const td = (k, kids, st) => e('td', { key: k, style: { padding: '7px 6px', borderBottom: '1px solid ' + C.soft, verticalAlign: 'top', font: SANS, color: C.text, ...(st || {}) } }, kids);
    const sel = (key, val, opts, onChange, label) => e('select', { key, value: val, onChange, 'aria-label': label, style: { padding: '3px 5px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, fontSize: 11.5, maxWidth: 122 } },
      ...Object.entries(opts).map(([k, v]) => e('option', { key: k, value: k }, v)));
    const mini = (key, label, onClick, title) => e('button', { key, type: 'button', onClick, title, style: { padding: '2px 7px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO, cursor: 'pointer' } }, label);
    const nT = P.teams.length, moveOpts = { '': 'Move to…' };
    for (let n = 0; n < nT; n++) { moveOpts[n + ':next'] = this.tn(n) + ' · next stop'; moveOpts[n + ':last'] = this.tn(n) + ' · last stop'; }
    if (colId !== 'next') moveOpts.next = 'Defer H+1';
    const drop = this.ui.drop, line = drop && drop.col === colId && drop.idx === idx && this.ui.drag !== j.key;
    const flags = r ? r.f.filter(f => f[0] !== 'info' || /Nearby|Lunch/.test(f[1])) : [];
    const co = this.coOf(j);
    return e('tr', { key: j.key, id: 'ids-wo-' + this.type + '-' + j.key, 'data-wo': j.key,
      onDragOver: ev => { if (!this.ui.drag) return; ev.preventDefault(); const b = ev.currentTarget.getBoundingClientRect(); this.setDrop(colId, ev.clientY < b.top + b.height / 2 ? idx : idx + 1); },
      onDrop: ev => { ev.preventDefault(); const k = this.ui.drag, d = this.ui.drop; this.ui.drag = null; this.ui.drop = null; if (k && d) this.move(P, k, d.col, d.idx); else this.onChange(); },
      style: { background: ug.bg, opacity: this.ui.drag === j.key ? 0.4 : 1, cursor: 'auto', boxShadow: line ? 'inset 0 3px 0 ' + C.acc : 'none', outline: this.ui.hl === j.key ? '3px solid ' + C.acc : 'none', outlineOffset: -3 } },
      td('n', [this.grip(e, j, !lk && !ro), colId === 'next' ? '—' : String(idx + 1)], { borderLeft: '5px solid ' + ug.c, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, width: 46, whiteSpace: 'nowrap' }),
      td('wo', [e('div', { key: 'a', style: { font: "600 12.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, whiteSpace: 'nowrap' } }, j.wo),
        e('div', { key: 'b', style: { font: MONO, color: C.muted, whiteSpace: 'nowrap' } }, (j.uid || '—') + ' · CID ' + j.cid),
        this.plusLine(e, j, 'pc')]),
      td('cu', [e('div', { key: 'a', style: { color: C.ink } }, j.name || '—'), e('div', { key: 'b', style: { color: C.muted, fontSize: 11.5 } }, [j.area, j.prob].filter(Boolean).join(' · ')),
        ...flags.slice(0, 3).map((f, k) => e('div', { key: 'f' + k, style: { fontSize: 11, fontWeight: 600, color: f[0] === 'bad' ? C.bad : f[0] === 'good' ? C.good : f[0] === 'info' ? C.muted : C.warn } }, f[1])),
        r && r.hint && !ro ? e('div', { key: 'h', style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: URG.blue.c } }, (this._J.by.get(r.hint.after) || {}).wo + ' is ' + r.hint.m + ' m away.',
          mini('hn', 'Move next', () => this.move(P, j.key, colId, r.hint.idx, j.wo + ' moved next to ' + (this._J.by.get(r.hint.after) || {}).wo + ' (' + r.hint.m + ' m away, same visit).'))) : null,
        e('div', { key: 'nt', style: { marginTop: 4, display: 'flex' } }, this.noteBox(e, j, 'list'))], { minWidth: 190, maxWidth: 250 }),
      td('jb', [e('div', { key: 'c' }, j.cat), e('div', { key: 'd', style: { font: MONO, color: C.muted } }, nf1(this.dur(j) / 60).replace('.0', '') + ' h')], { minWidth: 80 }),
      td('pr', e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
        this.newBadge(e, P, j), this.overBadge(e, P, j),
        e('span', { key: 'u', title: ug.tip, style: { padding: '1px 7px', borderRadius: 3, background: ug.c, color: '#FFFFFF', font: "600 10.5px 'Inter',system-ui,sans-serif", whiteSpace: 'nowrap' } }, ug.label),
        pill(j.tier, j.tier === 'VIP' ? 'vip' : j.tier === 'Highest' || j.tier === 'High' ? 'acc' : null, 't'),
        e('span', { key: 's', style: { font: MONO, color: C.ink } }, fmtN(this.score(j))))),
      td('eta', r ? [e('div', { key: 'a', style: { font: "600 13px 'JetBrains Mono',ui-monospace,monospace", color: C.ink } }, hm(r.arr)),
        e('div', { key: 'b', style: { font: MONO, color: co != null ? C.good : C.muted } }, '→ ' + hm(r.end) + (co != null ? ' ✓' : ''))]
        : (ro ? (P.why[j.key] === 'customer' ? 'Customer request' : 'Internal') : sel('why', P.why[j.key] || 'internal', { internal: 'Internal · aging +' + AGING, customer: 'Customer request', pending: 'Pending · rescheduled', manual: 'Added by hand · no location' }, ev => { P.why[j.key] = ev.target.value; this.changed(j.wo + ': deferral reason set to ' + ev.target.value + '.'); }, 'Deferral reason')), { whiteSpace: 'nowrap' }),
      td('dr', r ? e('div', { style: { font: MONO, color: r.road ? C.muted : C.warn, whiteSpace: 'nowrap' } }, (r.road ? '+' : '~') + r.hop + ' min', e('br'), nf1(r.d) + ' km') : '—'),
      td('cs', ro ? CONF[mt.conf || 'none'] : sel('conf', mt.conf || 'none', CONF, ev => this.setConf(P, j, ev.target.value), 'Customer confirmation')),
      td('ts', ro ? STAT[mt.stat || 'none'] : sel('stat', mt.stat || 'none', STAT, ev => this.setStat(P, j, ev.target.value), 'Technician status')),
      td('ci', mt.stat === 'checkin' || mt.stat === 'checkout' ? this.timeBox(e, P, j, 'ci', true) : e('span', { style: { color: C.muted } }, '—'), { whiteSpace: 'nowrap' }),
      td('co', mt.stat === 'checkout' ? this.timeBox(e, P, j, 'co', true) : e('span', { style: { color: C.muted } }, '—'), { whiteSpace: 'nowrap' }),
      td('ac', e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', maxWidth: 150 } },
        lk || ro ? null : mini('up', '↑', () => this.nudge(P, j.key, colId, -1), 'Move up'),
        lk || ro ? null : mini('dn', '↓', () => this.nudge(P, j.key, colId, 1), 'Move down'),
        lk || ro ? null : sel('mv', '', moveOpts, ev => { const v = ev.target.value; if (v === '') return; if (v === 'next') return this.move(P, j.key, 'next', null); const [t, w] = v.split(':'); this.move(P, j.key, +t, w === 'next' ? this.nextSlot(P, +t, j.key) : null); }, 'Move to'),
        mini('loc', 'Locate', () => this.locate(j), 'Show on the map'),
        !ro && this.isNew(P, j) ? mini('nw', '✓ Sudah dicek', () => this.seenNew(P, [j]), 'Hapus tanda BARU') : null)));
  }
  board(e, P, T, B, pill, col) {
    const J = this._J, cols = [];
    T.forEach((t, n) => {
      const span = Math.max(60, this.tend(n) - this.tstart(n));
      const home = P.home[n] ? this.M.cellLabel(P.home[n]) : null;
      const est = t.rows.filter(r => !r.road).length;
      cols.push(this.column(e, n, this.nameInput(e, n), col(n), [this.teamLocBtn(e, P, n), this.techHead(e, P, n), this.baseRow(e, P, n, home), this.evRow(e, P, n)].concat(t.ids.length ? [
        e('div', { key: 'bar', style: { display: 'flex', height: 6, borderRadius: 2, overflow: 'hidden', background: C.soft }, title: 'Dark = on-site work, yellow = travel' },
          e('div', { style: { width: Math.min(100, t.work / span * 100) + '%', background: C.ink } }),
          e('div', { style: { width: Math.max(0, Math.min(100 - t.work / span * 100, t.trav / span * 100)) + '%', background: C.acc } })),
        e('div', { key: 'mt', style: { display: 'flex', flexWrap: 'wrap', gap: '2px 10px', font: MONO, color: C.muted } },
          e('span', null, nf1(t.work / 60) + ' h work'), e('span', null, t.trav + ' min · ' + nf1(t.dist) + ' km' + (est ? ' (' + est + ' est.)' : '')), e('span', { style: { color: t.finish > this.tend(n) ? C.warn : C.muted } }, 'done ' + hm(t.finish) + (t.finish > this.tend(n) ? ' (after shift end ' + hm(this.tend(n)) + ')' : '')),
          P.nearSave && P.nearSave[n] && (P.nearSave[n].min || P.nearSave[n].km >= 0.1) ? e('span', { style: { color: C.good }, title: 'Saved by doing nearby jobs in the same visit' }, 'nearby first saves ' + P.nearSave[n].min + ' min · ' + nf1(P.nearSave[n].km) + ' km') : null),
        e('div', { key: 'cl', style: { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' } },
          this.readOnly ? null : e('button', { key: 'tidy', type: 'button', onClick: () => { if (P.nearSave) delete P.nearSave[n]; P.teams[n] = this.nearPass(P, n, this.tidy(P.teams[n], this.tbase(P, n))); this.changed(this.tn(n) + ' route tidied.'); }, style: { marginLeft: 'auto', padding: 0, border: 'none', background: 'none', color: C.ink, textDecoration: 'underline', textUnderlineOffset: 2, font: SANS, cursor: 'pointer' } }, 'Tidy route')),
      ] : [e('span', { key: 'idle', style: { font: SANS, color: C.muted } }, 'Standby')]),
      pill(t.ids.length ? t.ids.length + ' jobs' : 'Idle', t.ids.length ? 'good' : null),
      this.holdCards(e, P, n).concat(this.withBreaks(P, n, t.rows, (r, i) => this.cardEl(e, P, r.j, r, n, i, pill), (x, k) => this.breakCard(e, x, n + '-' + k, false), g => this.ghostCard(e, g, false))), P));
    });
    // H+1 sits first and stays in view while the board scrolls, so a deferred job can be dragged into any team.
    const q = String(this.ui.nextQ || '').trim().toLowerCase();
    const hit = k => { if (!q) return true; const j = J.by.get(k); return !!j && [j.wo, j.cid, j.uid, j.name, j.area, j.prob, j.cat, j.tier].some(v => String(v || '').toLowerCase().includes(q)); };
    const found = P.next.filter(hit), shown = this.ui.nextAll || q || (this.ui.hl && P.next.indexOf(this.ui.hl) >= 60) ? found : found.slice(0, 60);
    const search = e('input', { key: 'nq', type: 'search', value: this.ui.nextQ || '', placeholder: 'Find WO, CID, UID, name…', 'aria-label': 'Find a deferred job',
      onChange: ev => { this.ui.nextQ = ev.target.value; this.onChange(); },
      style: { width: '100%', boxSizing: 'border-box', padding: '5px 8px', border: '1px solid ' + C.warnLine, borderRadius: 3, background: C.white, color: C.ink, font: SANS, outline: 'none' } });
    const nextCol = this.column(e, 'next', P.day ? 'Belum masuk team' : 'Defer to H+1', '#D9480F', [
        P.day ? e('span', { key: 'nx', style: { font: SANS, color: C.warn } }, 'Pending dengan tanggal lain, tanpa lokasi, atau tidak muat di jam kerja besok.') : e('span', { key: 'nx', style: { font: SANS, color: C.warn } }, 'Internal reasons add aging +' + AGING + ' tomorrow. Customer requests do not.'),
        e('span', { key: 'nx2', style: { font: SANS, color: C.muted } }, 'Drag a card by its ⠿ handle into any team, or use Move to.'),
        search],
      pill((q ? found.length + ' of ' : '') + P.next.length + ' jobs', 'warn'),
      shown.map(k => this.cardEl(e, P, J.by.get(k), null, 'next', P.next.indexOf(k), pill)).concat(!q && P.next.length > shown.length ? [e('button', { key: 'more', type: 'button', onClick: () => { this.ui.nextAll = true; this.onChange(); }, style: { padding: '6px', border: '1px dashed ' + C.warnLine, borderRadius: 3, background: 'transparent', font: SANS, color: C.warn, cursor: 'pointer' } }, 'Show all ' + P.next.length)] : []), P, true);
    const edge = ev => {
      if (!this.ui.drag) return;
      const el = ev.currentTarget, r = el.getBoundingClientRect(), x = ev.clientX;
      if (x > r.right - 80) el.scrollLeft += 28;
      else if (x < r.left + 288 + 60 && el.scrollLeft > 0) el.scrollLeft -= 28;
    };
    return e('div', { onDragOverCapture: edge, style: { display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 6, alignItems: 'flex-start' } }, nextCol, ...cols);
  }

  baseRow(e, P, n, home) {
    const BS = this._BS || [], cur = this.crew(n).base || 0;
    return e('div', { key: 'hb', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, font: MONO, color: C.muted } },
      home ? e('span', { style: { color: (P.role || [])[n] === 'floater' ? C.warn : C.ink } }, ((P.role || [])[n] === 'floater' ? 'Floater · from ' : 'Anchor · ') + home) : null,
      BS.length > 1 && this.canPlan() ? e('select', { value: cur, 'aria-label': 'Start base', onChange: ev => { this.setCrew(n, { base: +ev.target.value }); this.changed(this.tn(n) + ' now departs from and returns to ' + BS[+ev.target.value].name + '. Press Re-plan to reassign its work.'); },
        style: { padding: '2px 5px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, fontSize: 11.5, maxWidth: 150 } },
        ...BS.map((b, i) => e('option', { key: i, value: i }, 'From ' + b.name + (i === 0 ? ' (default)' : ''))))
        : e('span', null, 'From ' + ((BS[this.readOnly ? cur : 0] || BS[0] || {}).name || 'base')),
      e('span', null, '· shift ' + hm(this.tstart(n)) + '–' + hm(this.tend(n))),
      this.devs() ? (dv => e('span', { key: 'trk', title: dv ? this.devLabel(dv) : 'Assign a tracker in Teams & crew', style: { color: !dv ? C.muted : dv.state === 'online' ? C.good : dv.state === 'stale' ? C.warn : C.bad } },
        dv ? '· tracker ' + dv.name + ' · ' + dv.state + (dv.last ? ' ' + dh((Date.now() - dv.last) / 60000) + ' ago' : '') : '· no tracker'))(this.trackerOf(n)) : null,
      (a => a ? e('span', { key: 'tga', title: 'Tracker dipasang otomatis ' + hm((d => d.getHours() * 60 + d.getMinutes())(new Date(a.at))) + ': berhenti ' + a.m + ' m dari ' + a.wo + ' (' + a.why + ')' + (a.from != null ? ', sebelumnya di ' + this.tn(a.from) : '') + '. Ubah di Teams & crew kalau salah.',
        style: { padding: '0 5px', borderRadius: 3, background: C.good, color: '#FFFFFF', font: "600 9.5px 'JetBrains Mono',ui-monospace,monospace" } }, 'AUTO') : null)(this.autoTagOf(P, n)),
      (w => w ? e('span', { key: 'wa', title: w.others.length ? 'Area lain: ' + w.others.join(', ') : 'Semua WO di area ini', style: { color: C.ink, fontWeight: 600 } },
        '· Working area: ' + w.name + ' (' + w.n + '/' + w.total + ' WO' + (w.others.length ? ', +' + w.others.length + ' area' : '') + ')') : null)(this.workArea(P, n)));
  }
  evRow(e, P, n) {
    if (P.day) return null;
    const L = this.evList(P, n), br = this.activeEv(P, n, 'break'), pr = this.activeEv(P, n, 'problem');
    const b = (k, label, on, fn) => e('button', { key: k, type: 'button', onClick: fn, style: { padding: '2px 8px', border: '1px solid ' + (on ? C.bad : C.line), borderRadius: 3, background: on ? C.badBg : C.white, color: on ? C.bad : C.ink, font: SANS, fontSize: 11.5, cursor: 'pointer' } }, label);
    const open = !this.readOnly && this.ui.brkFor === n, err = (this.ui.brkErr || {})[n], len = Math.max(5, +this.st.cfg.breakEst || 60);
    const later = br && br.fixed && this.nowMin() < br.at;
    const form = open ? (() => {
      const now = Math.floor(this.nowMin()), def = hm(Math.max(this.tstart(n), Math.min(now, this.tend(n) - 1)));
      const go = el => this.startBreak(P, n, el.value);
      return e('div', { key: 'bf', onMouseDown: ev => ev.stopPropagation(), style: { display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 8px', border: '1px solid var(--gx-ln3)', borderRadius: 3, background: 'var(--gx-sf2)' } },
        e('span', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, font: SANS, color: 'var(--gx-text)' } }, 'Break starts',
          e('input', { key: 'bt' + n, type: 'text', inputMode: 'numeric', defaultValue: def, maxLength: 5, autoFocus: true, placeholder: 'hh:mm', 'aria-label': 'Break start time',
            onInput: ev => { const mm = /^(\d{1,2})[:.](\d{2})$/.exec(ev.target.value.trim()), o = ev.target.parentNode.querySelector('[data-end]'); if (o) o.textContent = mm ? '→ back ' + hm(+mm[1] * 60 + +mm[2] + len) : ''; },
            onKeyDown: ev => { if (ev.key === 'Enter') go(ev.target); if (ev.key === 'Escape') { this.ui.brkFor = null; this.onChange(); } },
            style: { width: 52, padding: '3px 5px', border: '1px solid ' + (err ? C.bad : C.line), borderRadius: 3, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, background: C.white } }),
          e('span', { 'data-end': '1', style: { font: MONO, color: 'var(--gx-mut)' } }, '→ back ' + hm((m => +m[0] * 60 + +m[1])(def.split(':')) + len)),
          e('span', { style: { font: MONO, color: C.muted } }, '(' + len + ' min)')),
        e('span', { style: { display: 'flex', gap: 6 } },
          b('bs', 'Start break', false, ev => go(ev.currentTarget.closest('div').querySelector('input'))),
          b('bc', 'Cancel', false, () => { this.ui.brkFor = null; if (this.ui.brkErr) delete this.ui.brkErr[n]; this.onChange(); })),
        err ? e('span', { style: { font: "500 10.5px 'Inter',system-ui,sans-serif", color: C.bad } }, err) : null);
    })() : null;
    return e('div', { key: 'ev', style: { display: 'flex', flexDirection: 'column', gap: 4 } },
      this.readOnly ? null : e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
        b('br', br ? (later ? 'Cancel break ' + hm(br.at) : 'End break') : open ? 'Break…' : 'Break', !!br, () => br ? this.endEv(P, n, 'break') : (this.ui.brkFor = open ? null : n, this.onChange())),
        b('pr', pr ? 'Problem solved' : 'Problem', !!pr, () => pr ? this.endEv(P, n, 'problem') : this.startEv(P, n, 'problem')),
        (ms => e('button', { key: 'ms', type: 'button', title: 'Send this team to a mass outage (gangguan massal)',
          onClick: () => { if (ms) return this.endMass(P, n, ms); this.ui.massFor = this.ui.massFor === n ? null : n; this.onChange(); },
          style: { padding: '2px 8px', border: '1px solid #D9483B', borderRadius: 3, background: ms ? '#D9483B' : C.white, color: ms ? C.white : '#D9483B', font: SANS, fontSize: 11.5, fontWeight: 600, cursor: 'pointer' } },
          ms ? (this.nowMin() < this.massAt(P, n, ms).at ? 'Cancel mass outage' : 'End mass outage') : this.ui.massFor === n ? 'Mass outage…' : 'Mass outage'))(this.massOf(P, n))),
      form,
      this.massForm(e, P, n, b),
      ...L.map((x, k) => e('span', { key: 'e' + k, style: { font: "500 10.5px 'JetBrains Mono',ui-monospace,monospace", color: x.planned ? C.muted : x.type === 'break' ? (this.breakLabel(x).on ? 'var(--gx-text)' : C.muted) : x.end == null ? C.bad : C.muted, fontWeight: !x.planned && x.type === 'break' && this.breakLabel(x).on ? 700 : 500 } },
        x.planned ? 'Lunch ' + hm(x.at) + '–' + hm(x.end) + ' · ' + Math.round(this.evDur(x)) + ' min · planned'
          : x.type === 'mass' ? 'Mass outage ' + hm(x.at) + '–' + hm(x.end) + ' · ' + dh(x.end - x.at) + (x.note ? ' · ' + x.note : '') + ' · ' + (x.by || 'dispatcher')
          : x.type === 'break' ? 'Break ' + this.breakLabel(x).range + ' · ' + this.breakLabel(x).st + ' · ' + (x.src === 'app' ? 'app' : x.by || x.src || 'dispatcher')
          : 'Problem ' + hm(x.at) + '–' + (x.end != null ? hm(x.end) : 'now') + ' · ' + Math.round(this.evDur(x)) + ' min' + (x.end == null && this.evDur(x) <= (x.est || 0) ? ' (est.)' : '') + ' · ' + (x.src || 'dispatcher'))));
  }
  massForm(e, P, n, b) {
    if (this.readOnly || this.ui.massFor !== n) return null;
    const err = (this.ui.massErr || {})[n], J = this._J, now = Math.floor(this.nowMin());
    const def = hm(Math.max(this.tstart(n), Math.min(now, this.tend(n) - 1))), hrs = nf1(+this.st.cfg.massH || 6).replace('.0', '');
    const on = (P.teams[n] || []).map(k => J.by.get(k)).find(j => j && this.ciOf(j) != null && this.coOf(j) == null);
    const tx = { padding: '3px 5px', border: '1px solid ' + C.line, borderRadius: 3, font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, background: C.white };
    const go = el => { const f = el.closest('[data-mass]'); this.startMass(P, n, f.querySelector('[name=ms]').value, f.querySelector('[name=mh]').value, f.querySelector('[name=mn]').value, f.querySelector('[name=ml]').value); };
    return e('div', { key: 'mf', 'data-mass': '1', onMouseDown: ev => ev.stopPropagation(), style: { display: 'flex', flexDirection: 'column', gap: 5, padding: '7px 8px', border: '1px solid #D9483B', borderRadius: 3, background: 'var(--gx-bad-bg)' } },
      e('span', { style: { font: "700 11px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.12em', color: 'var(--gx-bad)' } }, 'MASS OUTAGE HANDLING'),
      e('span', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, font: SANS, color: C.ink } }, 'Called at',
        e('input', { name: 'ms', type: 'text', inputMode: 'numeric', defaultValue: def, maxLength: 5, placeholder: 'hh:mm', 'aria-label': 'Mass outage start', style: { ...tx, width: 52 } }),
        'for', e('input', { name: 'mh', type: 'number', step: 0.5, min: 0.5, max: 12, defaultValue: hrs, 'aria-label': 'Handling time in hours', style: { ...tx, width: 52 } }), 'h'),
      e('label', { style: { display: 'flex', flexDirection: 'column', gap: 2, font: "600 11px 'Inter',system-ui,sans-serif", color: 'var(--gx-bad)' } }, 'Gamas title (as in the WO / ticket)',
        e('input', { name: 'mn', type: 'text', maxLength: 100, placeholder: 'e.g. Gamas Cemagi / GX-DPS-44692', 'aria-label': 'Mass outage title',
          onKeyDown: ev => { if (ev.key === 'Enter') go(ev.target); if (ev.key === 'Escape') { this.ui.massFor = null; this.onChange(); } },
          style: { ...tx, font: "500 12px 'Inter',system-ui,sans-serif", width: '100%', boxSizing: 'border-box' } })),
      e('label', { style: { display: 'flex', flexDirection: 'column', gap: 2, font: "600 11px 'Inter',system-ui,sans-serif", color: 'var(--gx-bad)' } }, 'Location (optional): latitude, longitude from Google Maps',
        e('input', { name: 'ml', type: 'text', maxLength: 80, placeholder: 'e.g. -8.626317, 115.11262', 'aria-label': 'Mass outage location (latitude, longitude)',
          onKeyDown: ev => { if (ev.key === 'Enter') go(ev.target); if (ev.key === 'Escape') { this.ui.massFor = null; this.onChange(); } },
          style: { ...tx, font: "500 12px 'JetBrains Mono',ui-monospace,monospace", width: '100%', boxSizing: 'border-box' } })),
      on ? e('span', { style: { font: "500 11px 'Inter',system-ui,sans-serif", color: 'var(--gx-bad)' } }, 'On site at ' + on.wo + ': the team finishes it first, then goes (about ' + hm(this.massEff({ at: now, dur: 60, after: on.key }, this.baseEv(P, n)).at) + ').') : null,
      e('span', { style: { font: "500 11px 'Inter',system-ui,sans-serif", color: C.muted } }, 'Every ETA after it moves. Jobs this team was driving to go back to Not started. With a location, the outage shows on the map, drives to and from it are counted, and the tracker checks the team in and out.'),
      e('span', { style: { display: 'flex', gap: 6 } },
        e('button', { type: 'button', onClick: ev => go(ev.currentTarget), style: { padding: '3px 10px', border: '1px solid #D9483B', borderRadius: 3, background: '#D9483B', color: C.white, font: SANS, fontWeight: 600, cursor: 'pointer' } }, 'Send to mass outage'),
        b('mc', 'Cancel', false, () => { this.ui.massFor = null; if (this.ui.massErr) delete this.ui.massErr[n]; this.onChange(); })),
      err ? e('span', { style: { font: "500 10.5px 'Inter',system-ui,sans-serif", color: C.bad } }, err) : null);
  }
  nameInput(e, n) {
    if (this.readOnly && !this.canTeam()) return e('span', { key: 'nm' + n, style: { font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink } }, this.tn(n));
    return e('input', { key: 'nm' + n + '|' + this.tn(n), type: 'text', defaultValue: this.tn(n), placeholder: 'Team ' + (n + 1), title: 'Team name: click to edit',
      onBlur: ev => { const v = ev.target.value.trim(); if (v !== this.tn(n)) { const old = this.tn(n); this.setName(n, v === 'Team ' + (n + 1) ? '' : v); const msg = old + ' renamed to ' + this.tn(n) + '.'; this.note(msg); this.save(); if (this.readOnly) { this.teamSend(n, msg); this.onChange(); } } },
      onKeyDown: ev => { if (ev.key === 'Enter') ev.target.blur(); if (ev.key === 'Escape') { ev.target.value = this.tn(n); ev.target.blur(); } },
      style: { width: 150, minWidth: 0, padding: '2px 5px', border: '1px solid transparent', borderBottom: '1px dashed #B8B8B3', borderRadius: 2, background: 'transparent', color: C.ink, font: "600 12px 'Inter',system-ui,sans-serif", outline: 'none' } });
  }
  column(e, id, title, color, head, badge, cards, P, warn) {
    const drop = this.ui.drop, active = drop && drop.col === id;
    // BREAK cards sit between the jobs but are not jobs: drop positions count jobs only.
    const nJob = cards.filter(c => c && !String(c.key || '').startsWith('brk')).length;
    const onDragOver = ev => { if (!this.ui.drag) return; ev.preventDefault(); if (!cards.length || ev.target === ev.currentTarget) this.setDrop(id, nJob); };
    const onDrop = ev => { ev.preventDefault(); const k = this.ui.drag, d = this.ui.drop; this.ui.drag = null; this.ui.drop = null; if (k && d) this.move(P, k, d.col, d.idx); else this.onChange(); };
    return e('div', { key: 'col' + id, style: { flex: '0 0 288px', display: 'flex', flexDirection: 'column', background: warn ? C.warnBg : C.paper, border: '1px solid ' + (active ? C.ink : warn ? C.warnLine : C.line), borderRadius: 3, ...(warn ? { position: 'sticky', left: 0, zIndex: 3, boxShadow: '6px 0 10px -6px rgba(0,0,0,0.18)', maxHeight: 900, overflowY: 'auto' } : {}) } },
      e('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, padding: '9px 10px', borderBottom: '1px solid ' + (warn ? C.warnLine : C.line) } },
        e('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
          e('span', { style: { display: 'flex', alignItems: 'center', gap: 7, font: "600 11.5px 'JetBrains Mono',ui-monospace,monospace", letterSpacing: '0.08em', textTransform: 'uppercase', color: C.ink } },
            e('span', { style: { width: 10, height: 10, borderRadius: warn ? '50%' : 2, background: warn ? 'transparent' : color, border: warn ? '2px solid ' + color : 'none', boxSizing: 'border-box', flex: 'none' } }), title), badge),
        ...head),
      e('div', { onDragOver, onDrop, style: { display: 'flex', flexDirection: 'column', gap: 0, padding: 8, minHeight: 80 } },
        ...(cards.length ? cards : [e('div', { key: 'empty', style: { padding: '16px 8px', border: '1px dashed ' + C.line, borderRadius: 3, font: SANS, color: C.muted, textAlign: 'center' } }, warn ? 'Nothing deferred' : 'Drop a job here to assign this team')]),
        active && drop.idx >= nJob && nJob ? e('div', { key: 'endline', style: { height: 3, background: C.acc, borderRadius: 2, marginTop: 4 } }) : null));
  }
  setDrop(col, idx) {
    const d = this.ui.drop;
    if (d && d.col === col && d.idx === idx) return;
    this.ui.drop = { col, idx }; this.onChange();
  }

  cardEl(e, P, j, r, colId, idx, pill) {
    if (!j) return null;
    const mt = this.st.meta[j.key] || { conf: 'none', stat: 'none', aging: [] };
    const lk = this.locked(j) && !P.next.includes(j.key), sc = this.score(j), ag = mt.aging ? mt.aging.length : 0; // a deferred WO can always be moved by hand
    const drop = this.ui.drop, line = drop && drop.col === colId && drop.idx === idx && this.ui.drag !== j.key;
    const sel = (key, val, opts, onChange, label) => e('select', { key, value: val, onChange, 'aria-label': label, onMouseDown: ev => ev.stopPropagation(),
      style: { padding: '3px 5px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, fontSize: 11.5, maxWidth: '100%', cursor: 'pointer' } },
      ...Object.entries(opts).map(([k, v]) => e('option', { key: k, value: k }, v)));
    const mini = (key, label, onClick, title) => e('button', { key, type: 'button', onClick, title, style: { padding: '2px 7px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO, cursor: 'pointer' } }, label);
    const nT = P.teams.length;
    const moveOpts = { '': 'Move to…' }; for (let n = 0; n < nT; n++) { const at = P.home[n] ? ' · ' + this.M.cellLabel(P.home[n]) : ''; moveOpts[n + ':next'] = this.tn(n) + at + ' · next stop'; moveOpts[n + ':last'] = this.tn(n) + at + ' · last stop'; } if (colId !== 'next') moveOpts.next = 'Defer H+1';
    const chips = [pill(j.tier, j.tier === 'VIP' ? 'vip' : j.tier === 'Highest' || j.tier === 'High' ? 'acc' : null, 't'),
      pill(j.cat + ' · ' + nf1(this.dur(j) / 60).replace('.0', '') + 'h', this.cat(j.cat).lvl === 'Critical' ? 'bad' : this.cat(j.cat).lvl === 'High' ? 'warn' : null, 'c'),
      pill(this.cellName(j), null, 'g')];
    const ug = URG[r ? r.urg : this.urgency(j, null)] || URG.blue;
    chips.unshift(e('span', { key: 'ug', title: ug.tip, style: { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 3, background: ug.c, color: '#FFFFFF', font: "600 10.5px 'Inter',system-ui,sans-serif" } }, ug.label));
    const rm = this.rem(j);
    if (rm < 0) chips.push(pill('SLA breached ' + dd(-rm), 'bad', 's')); else if (this.soon(j)) chips.push(pill('SLA ' + dh(rm) + ' left', 'warn', 's'));
    if (ag) chips.push(pill('Aging +' + AGING * ag, 'warn', 'a'));
    if (j.tier === 'VIP') chips.push(pill('VIP first', 'vip', 'v'));
    if (j.noPrio) chips.push(pill('Priority missing', 'warn', 'np'));
    if (j.prog && !j.pend) chips.push(pill('In progress', 'good', 'p'));
    if (j.pend) chips.push(pill('Pending · rescheduled', 'warn', 'pd'));
    if (j.noLoc) chips.push(pill('No location', 'bad', 'nl'));
    if (j.forced) chips.push(pill('Added by hand', 'acc', 'fz'));
    if (mt.fuBy && mt.fuBy.day === this.today()) chips.push(pill('Follow-up: ' + mt.fuBy.agent + ' ' + hm(mt.fuBy.at), 'warn', 'fu'));
    if (P.manual[j.key]) chips.push(pill('Manual', null, 'm'));
    const nb = this.newBadge(e, P, j); if (nb) chips.unshift(nb);
    const ob = this.overBadge(e, P, j); if (ob) chips.unshift(ob);
    const fd = t => t ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : 'no date';
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }); };
    return e('div', { key: j.key, id: 'ids-wo-' + this.type + '-' + j.key, style: { display: 'flex', flexDirection: 'column', borderRadius: 4, outline: this.ui.hl === j.key ? '3px solid ' + C.acc : 'none', outlineOffset: 2, marginBottom: this.ui.hl === j.key ? 4 : 0 } },
      line ? e('div', { style: { height: 3, background: C.acc, borderRadius: 2, margin: '2px 0 4px' } }) : null,
      e('div', {
        'data-wo': j.key,
        onDragOver: ev => { if (!this.ui.drag) return; ev.preventDefault(); ev.stopPropagation(); const b = ev.currentTarget.getBoundingClientRect(); this.setDrop(colId, ev.clientY < b.top + b.height / 2 ? idx : idx + 1); },
        onDrop: ev => { ev.preventDefault(); ev.stopPropagation(); const k = this.ui.drag, d = this.ui.drop; this.ui.drag = null; this.ui.drop = null; if (k && d) this.move(P, k, d.col, d.idx); else this.onChange(); },
        style: { display: 'flex', flexDirection: 'column', gap: 5, padding: '8px 9px', marginBottom: 6, background: ug.bg, border: '1px solid ' + C.line, borderLeft: '5px solid ' + ug.c, borderRadius: 3, cursor: 'auto', opacity: this.ui.drag === j.key ? 0.4 : 1, boxShadow: (lk ? 'inset 2px 0 0 ' + C.muted : '') + (nb ? (lk ? ', ' : '') + '0 0 0 2px ' + NEW_C : '') || 'none' },
      },
        e('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 } },
          e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 8px', minWidth: 0 } },
            this.grip(e, j, !lk && !this.readOnly),
            e('span', { style: { font: "600 14px 'Inter',system-ui,sans-serif", color: C.ink, wordBreak: 'break-all' } }, j.uid || j.name || '—'),
            e('span', { style: { font: "600 12px 'JetBrains Mono',ui-monospace,monospace", color: C.ink } }, 'CID ' + j.cid)),
          e('span', { style: { font: "600 13px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, whiteSpace: 'nowrap' }, title: 'Priority score' }, fmtN(sc))),
        e('div', { style: { font: "400 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, j.wo + ' · ' + fd(j.t) + (j.area ? ' · ' + j.area : '') + (j.prob ? ' · ' + j.prob : '')),
        this.plusLine(e, j),
        e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } }, ...chips),
        r ? e('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 } },
          e('div', null,
            e('span', { style: { font: "600 16px 'JetBrains Mono',ui-monospace,monospace", color: C.ink } }, hm(r.arr)),
            e('span', { style: { font: MONO, color: this.coOf(j) != null ? C.good : C.muted } }, ' → ' + hm(r.end) + (this.coOf(j) != null ? ' ✓' : '')),
            e('div', { style: { font: "400 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, day(0) + (this.coOf(j) != null ? ' · actual finish' : ' · ETA'))),
          e('div', { style: { font: MONO, color: r.road ? C.muted : C.warn, textAlign: 'right' }, title: r.road ? 'Road drive time' : 'Straight-line estimate' }, (r.road ? '+' : '~') + r.hop + ' min' + (r.road ? '' : ' est.'), e('br'), nf1(r.d) + ' km'))
          : this.readOnly ? e('div', { style: { font: "400 11px 'Inter',system-ui,sans-serif", color: C.muted } }, (P.why[j.key] === 'customer' ? 'Customer request · no aging' : 'Internal · aging +' + AGING) + ' · ' + day(1))
          : e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' } },
            sel('why', P.why[j.key] || 'internal', { internal: 'Internal · aging +' + AGING, customer: 'Customer request · no aging', pending: 'Pending · rescheduled', manual: 'Added by hand · no location' }, ev => { P.why[j.key] = ev.target.value; this.changed(j.wo + ': deferral reason set to ' + ev.target.value + '.'); }, 'Deferral reason'),
            e('span', { style: { font: "400 10.5px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, day(1))),
        r && r.hint && !this.readOnly ? e('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '4px 6px', border: '1px dashed ' + URG.blue.c, borderRadius: 3, font: "500 11.5px 'Inter',system-ui,sans-serif", color: URG.blue.c } },
          (this._J.by.get(r.hint.after) || {}).wo + ' is ' + r.hint.m + ' m away. Do this job right after it?' + (r.hint.delay ? ' ' + (this._J.by.get(r.hint.by) || {}).wo + ' (higher priority) would start ' + dh(r.hint.delay) + ' later.' : ''),
          e('button', { type: 'button', onMouseDown: ev => ev.stopPropagation(), onClick: () => this.move(P, j.key, colId, r.hint.idx, j.wo + ' moved next to ' + (this._J.by.get(r.hint.after) || {}).wo + ' (' + r.hint.m + ' m away, same visit).'), style: { padding: '2px 8px', border: '1px solid ' + URG.blue.c, borderRadius: 3, background: C.white, color: URG.blue.c, font: "600 11px 'Inter',system-ui,sans-serif", cursor: 'pointer' } }, 'Move next')) : null,
        r && r.f.length ? e('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } }, ...r.f.map((f, n) => e('span', { key: n, style: { font: "600 11px 'Inter',system-ui,sans-serif", color: f[0] === 'bad' ? C.bad : f[0] === 'info' ? C.muted : f[0] === 'good' ? C.good : C.warn } }, f[1]))) : null,
        this.noteBox(e, j, 'card'),
        this.readOnly ? e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', font: "500 11.5px 'Inter',system-ui,sans-serif", color: C.text } },
          e('span', null, 'Customer: ' + (CONF[mt.conf || 'none'] || '—')), e('span', null, 'Technician: ' + STAT[mt.stat || 'none'] + (this.ciOf(j) != null ? ' · in ' + hm(this.ciOf(j)) : '') + (this.coOf(j) != null ? ' · out ' + hm(this.coOf(j)) : '')),
          mini('loc', 'Locate', () => this.locate(j), 'Show on the map'))
        : e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' } },
          sel('conf', mt.conf || 'none', CONF, ev => this.setConf(P, j, ev.target.value), 'Customer confirmation'),
          sel('stat', mt.stat || 'none', STAT, ev => this.setStat(P, j, ev.target.value), 'Technician status'),
          mt.stat === 'checkin' || mt.stat === 'checkout' ? e('span', { key: 'tm', style: { display: 'flex', flexWrap: 'wrap', gap: 8, flexBasis: '100%' } }, this.timeBox(e, P, j, 'ci'), mt.stat === 'checkout' ? this.timeBox(e, P, j, 'co') : null) : null,
          lk ? null : mini('up', '↑', () => this.nudge(P, j.key, colId, -1), 'Move up'),
          lk ? null : mini('dn', '↓', () => this.nudge(P, j.key, colId, 1), 'Move down'),
          lk ? null : sel('mv', '', moveOpts, ev => { const v = ev.target.value; if (v === '') return; if (v === 'next') return this.move(P, j.key, 'next', null); const [t, w] = v.split(':'); this.move(P, j.key, +t, w === 'next' ? this.nextSlot(P, +t, j.key) : null); }, 'Move to'),
          mini('loc', 'Locate', () => this.locate(j), 'Show on the map'),
          nb ? mini('nw', '✓ Sudah dicek', () => this.seenNew(P, [j]), 'Hapus tanda BARU') : null)));
  }

  cellTable(e, P, host, col, G) {
    const cfg = this.st.cfg;
    if (!G.length) return e('div', { style: { font: SANS, color: C.muted, padding: '8px 0' } }, 'No open ' + this.type + ' jobs in scope.');
    const mono = v => e('span', { style: { font: "500 12.5px 'JetBrains Mono',ui-monospace,monospace" } }, v);
    const rows = (this.ui.cellsAll ? G : G.slice(0, 25)).map(g => [
      mono('#' + g.rank),
      e('button', { type: 'button', onClick: () => this.locate(g.jobs.slice().sort(this.cmp)[0]), title: 'Show on the map', style: { display: 'inline-flex', alignItems: 'center', gap: 7, padding: 0, border: 'none', background: 'none', cursor: 'pointer', font: "600 12.5px 'JetBrains Mono',ui-monospace,monospace", color: C.ink, textDecoration: 'underline', textUnderlineOffset: 3, textDecorationColor: '#B8B8B3', whiteSpace: 'nowrap' } },
        e('span', { style: { width: 12, height: 12, borderRadius: 2, background: g.band.color, flex: 'none' } }), this.M.cellLabel(g.key)),
      [...g.areas].slice(0, 2).join(', ') || '—',
      fmtN(g.jobs.length),
      g.vip ? e('span', { style: { color: C.vip, fontWeight: 600 } }, String(g.vip)) : '0',
      nf1(g.work / 60) + ' h',
      g.ctr ? e('span', { style: { color: C.ink, fontWeight: 600, whiteSpace: 'nowrap' } }, 'Busy · own team')
        : e('span', { style: { color: C.warn, whiteSpace: 'nowrap' } }, 'Neighbour / floater'),
      g.ctr ? e('span', { style: { font: "600 13px 'JetBrains Mono',ui-monospace,monospace", color: C.ink } }, String(g.need) + (g.left ? ' +' : '')) : '—',
      g.ctr ? e('span', { style: { whiteSpace: 'nowrap', color: g.finish > cfg.end ? C.bad : C.text } }, dh(g.finish - cfg.start) + ' · done ' + hm(g.finish)) : '—',
      g.tms.length ? e('span', { style: { display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' } }, ...g.tms.map(n => e('span', { key: n, style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, e('span', { style: { width: 8, height: 8, borderRadius: 2, background: col(n) } }), this.tn(n))))
        : e('span', { style: { color: C.bad, fontWeight: 600 } }, 'none'),
      g.nx ? e('span', { style: { color: C.warn, fontWeight: 600 } }, String(g.nx)) : '0',
    ]);
    return e('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
      host.table(['#', 'Cell', 'Area', 'WO', 'VIP', 'Work', 'Cell type', 'Teams needed', 'Est. duration', 'Assigned', 'H+1'], rows, { minWidth: 1000, maxHeight: 520 }),
      G.length > 25 ? e('button', { type: 'button', onClick: () => { this.ui.cellsAll = !this.ui.cellsAll; this.onChange(); }, style: { alignSelf: 'flex-start', padding: '5px 11px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS, cursor: 'pointer' } }, this.ui.cellsAll ? 'Show top 25' : 'Show all ' + G.length + ' cells') : null);
  }
  logView(e) {
    const L = this.st.log;
    if (!L.length) return e('div', { style: { font: SANS, color: C.muted } }, 'No changes yet.');
    return e('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' } },
      ...L.slice(0, 80).map((l, n) => e('div', { key: n, style: { display: 'grid', gridTemplateColumns: '92px minmax(0,1fr)', gap: 8, font: "400 12.5px/1.5 'Inter',system-ui,sans-serif", color: C.text, paddingBottom: 6, borderBottom: '1px solid ' + C.soft } },
        e('span', { style: { font: "400 11px 'JetBrains Mono',ui-monospace,monospace", color: C.muted } }, l.t), e('span', null, l.by ? e('strong', { style: { fontWeight: 600, color: C.ink } }, l.by + ': ') : null, l.msg))));
  }

  settings(e, row, chip, btn) {
    this.loadTech();
    const d = this.ui.draft, { m, bi } = this._ctx;
    const set = (k, v) => { d[k] = v; this.onChange(); };
    const num = (k, w, step, obj, key) => e('input', { key: 'n' + (key || k), type: 'number', 'aria-label': key || k, step: step || 1, value: (obj || d)[k], onChange: ev => { (obj || d)[k] = ev.target.value === '' ? '' : +ev.target.value; this.onChange(); },
      style: { width: w || 64, padding: '5px 8px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO, outline: 'none' } });
    const time = k => e('input', { key: 't' + k, type: 'time', value: hm(d[k]), onChange: ev => { const [a, b] = String(ev.target.value).split(':').map(Number); if (isFinite(a) && isFinite(b)) set(k, a * 60 + b); },
      style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO } });
    const lab = (t, k) => e('span', { key: k || t, style: { font: SANS, color: C.muted } }, t);
    const name = m.branches[bi];
    const bl = this.draftBases(d, name), setB = () => { d.bases = { ...d.bases, [name]: bl }; this.onChange(); };
    const tx = { padding: '5px 8px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO };
    const canPlan = this.canPlan(), dis = canPlan ? {} : { disabled: true };
    const nTeams = Math.max(1, Math.round(+d.teams || 1)), nDet = Math.max(nTeams, this.teamCount());
    const Pn = this.st.plans[name];
    const tLab = n => e('span', { key: 'tl', style: { ...tx, width: 170, display: 'inline-block', border: 0, background: 'transparent', font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink } }, (d.names || [])[n] || 'Team ' + (n + 1));
    // 1. Team details: name and tracker. Never changes an ETA or the schedule.
    const detailRows = Array.from({ length: nDet }, (_, n) => {
        const cr = (d.crew || [])[n] || {}, upd = p => { const a = (d.crew || []).slice(); a[n] = { ...(a[n] || {}), ...p }; d.crew = a; this.onChange(); };
        const nm = (d.names || [])[n] || '';
        return row(n ? '' : 'Team', [
          e('input', { key: 'cn', type: 'text', value: nm, placeholder: 'Team ' + (n + 1), 'aria-label': 'Team ' + (n + 1) + ' name', maxLength: 40,
            onChange: ev => { const a = (d.names || []).slice(); a[n] = ev.target.value; d.names = a; this.onChange(); },
            style: { ...tx, width: 170, font: "600 12px 'Inter',system-ui,sans-serif" } }),
          lab('Tracker', 'ca' + n),
          ...this.trackerField(e, cr, upd, d, n, tx, nDet),
          ...this.techField(e, cr, upd, d, n, nDet),
          (a => a && String(cr.app || '') === a.dev ? e('span', { key: 'tga', style: { font: SANS, color: C.good } }, 'AUTO ' + hm((t => t.getHours() * 60 + t.getMinutes())(new Date(a.at))) + ' · ' + a.wo) : null)(this.autoTagOf(Pn, n)),
          (w => w ? e('span', { key: 'wa', style: { font: SANS, color: C.muted } }, 'Working area: ' + w.name + ' (' + w.n + '/' + w.total + ')') : null)(this.workArea(Pn, n)),
        ], 'det' + n);
      });
    // 2. Planning setup per team: hub and shift. Changes ETAs and the next Re-plan, never the order of the schedule.
    const crewRows = Array.from({ length: nTeams }, (_, n) => {
        const cr = (d.crew || [])[n] || {}, upd = p => { const a = (d.crew || []).slice(); a[n] = { ...(a[n] || {}), ...p }; d.crew = a; this.onChange(); };
        const st = isFinite(cr.start) && cr.start !== '' ? +cr.start : d.start;
        return row(n ? '' : 'Hub & shift', [
          tLab(n),
          e('select', { key: 'cb', ...dis, value: cr.base || 0, onChange: ev => upd({ base: +ev.target.value }), style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: canPlan ? C.white : C.soft, color: C.ink, font: SANS, maxWidth: 260 } },
            ...bl.map((b, k) => e('option', { key: k, value: k }, 'From ' + (b.name || 'Hub ' + (k + 1)) + (k === 0 ? ' (default)' : '')))),
          lab('Shift start', 'cs' + n),
          e('input', { key: 'ct', ...dis, type: 'time', value: hm(st), onChange: ev => { const [a, b] = String(ev.target.value).split(':').map(Number); if (isFinite(a) && isFinite(b)) upd({ start: a * 60 + b }); }, style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: canPlan ? C.white : C.soft, color: C.ink, font: MONO } }),
          lab('end', 'ce' + n),
          e('input', { key: 'cte', ...dis, type: 'time', value: hm(isFinite(cr.end) && cr.end !== '' && cr.end !== null ? +cr.end : st + (d.end - d.start)), onChange: ev => { const [a, b] = String(ev.target.value).split(':').map(Number); if (isFinite(a) && isFinite(b)) upd({ end: a * 60 + b }); }, style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: canPlan ? C.white : C.soft, color: C.ink, font: MONO } }),
        ], 'crew' + n);
      });
    this.keepDraft();
    const dirty = this.draftDirty();
    const warnSave = this.ui.saveMsg ? e('span', { key: 'sw', style: { font: SANS, color: C.bad } }, this.ui.saveMsg) : null;
    const dDirty = this.detailsDirty();
    const head = (k, title, note, color) => e('div', { key: k, style: { display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 6, borderTop: '1px solid ' + C.line } },
      e('span', { style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.ink } }, title),
      e('span', { style: { font: SANS, color: color || C.muted } }, note));
    const detBlock = [
      head('h1', '1 · Team details (name, tracker' + (this.isLive() ? ', teknisi GX One)' : ')'), (this.isLive() ? 'Teknisi GX One: nama team yang diisi otomatis menghubungkan teknisinya, nama yang dikosongkan melepasnya. Penugasan baru di GX One setelah itu masuk ke team ini; WO yang sudah ditugaskan sebelumnya tidak dipindah. ' : '') + 'Name and tracker are safe to change at any time: saving them does not change any ETA, team or order of the schedule. ' + nDet + ' teams: follows the number of teams in charge today. A tracker that parks at a team\u2019s first WO (or a WO it is checked in at) is given to that team automatically (AUTO); correct it here if it is wrong.', C.good),
      ...(this.isLive() || this.gxTracker() ? [row('', [btn('tf', 'Isi teknisi otomatis dari nama team', () => this.techFill(d, nDet), false, null),
        e('span', { key: 'tfm', style: { font: SANS, color: this._techErr ? C.warn : C.muted } }, this.ui.techMsg || (this._techErr ? 'Daftar teknisi belum bisa dibaca: ' + this._techErr : this._techAll ? this._techAll.length + ' teknisi GX One tersedia.' : 'Memuat daftar teknisi GX One…'))], 'tfr')] : []),
      ...detailRows,
      row('', [btn('sd', 'Save team details', () => this.saveDetails(), true, dDirty ? null : { opacity: 0.6 }),
        e('span', { key: 'sdn', style: { font: SANS, color: dDirty ? C.warn : C.muted } }, dDirty ? 'Unsaved team details.' : 'No unsaved team details.')], 'sdr'),
    ];
    const planNote = canPlan
      ? 'Affects ETA times now and how teams are built at the next Re-plan. Saving never moves a WO to another team and never changes the order. Only Re-plan (at the bottom of this menu, or the offer that appears after the team setup of H+1 is saved) rebuilds the schedule.'
      : 'Locked: only an admin can change the number of teams, hubs and shifts. Ask an admin if a team works another shift or from another hub today.';
    const planBtn = canPlan ? row('', [btn('ap', 'Save planning setup', () => this.saveSettings(), true, null), warnSave,
      e('span', { key: 'sn', style: { font: SANS, color: dirty ? C.warn : C.muted } }, dirty ? 'Unsaved changes. Shared with every screen (admin and dispatchers) once saved.' : 'No unsaved changes.'),
      this.limited ? null : btn('rs', 'Reset defaults', () => { const keep = { bases: d.bases, branch: d.branch, names: d.names, crew: d.crew, dispPlan: d.dispPlan }; this.ui.draft = { ...JSON.parse(JSON.stringify(DEF)), ...keep }; this.onChange(); })], 'act') : null;
    // 2026-12-17: Re-plan lives here, not on the board. It rebuilds the schedule shown on the board (today or H+1).
    const kindNow = this._ctx && this._ctx.kind, armed = this.ui.armed;
    const rpRow = canPlan && (kindNow === 'today' || kindNow === 'next') ? row('Re-plan', [
      btn('rp', armed ? 'Klik sekali lagi: susun ulang seluruh jadwal ' + (kindNow === 'next' ? 'H+1' : 'hari ini') : 'Re-plan ' + (kindNow === 'next' ? 'H+1' : 'hari ini'), () => this.replan(), true, armed ? { background: C.bad, borderColor: C.bad } : null),
      lab('Menyusun ulang team dan urutan semua WO sesuai setup team yang tersimpan. WO yang sudah berjalan dan reschedule pelanggan tetap.', 'rpn')], 'rp') : null;
    const close = row('', [btn('cx', dirty ? 'Discard all unsaved changes' : 'Close', () => this.discardSettings())], 'cls');
    const box = { key: 'set', style: { display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', border: '1px solid ' + C.line, borderRadius: 3, background: C.paper } };
    const top = row('', [e('span', { key: 'tt', style: { font: "600 13px 'Inter',system-ui,sans-serif", color: C.ink } }, this.limited ? 'Teams & crew' : 'Settings'),
      dirty ? e('span', { key: 'tn', style: { font: SANS, color: C.warn } }, 'Unsaved changes') : null], 'top');
    const actions = planBtn;
    // Dispatchers: team details always; the planning setup only when the admin allows it (else shown read-only).
    if (this.limited) return e('div', box, top, ...detBlock,
      head('h2', '2 · Planning setup (number of teams, hub, shift)', planNote, canPlan ? C.warn : C.muted),
      row('Teams', [lab('Available', 'l3'), e('input', { key: 'nteams', type: 'number', ...dis, step: 1, value: d.teams, 'aria-label': 'teams', onChange: ev => { d.teams = ev.target.value === '' ? '' : +ev.target.value; this.onChange(); }, style: { width: 56, padding: '5px 8px', border: '1px solid ' + C.line, borderRadius: 3, background: canPlan ? C.white : C.soft, color: C.ink, font: MONO, outline: 'none' } }), lab('teams today', 'l3b')]),
      ...crewRows, actions, rpRow, close);
    return e('div', box, top, ...detBlock,
      head('h2', '2 · Planning setup', planNote, C.warn),
      row('Access', [chip('dp', !!d.dispPlan, 'Dispatchers may change the planning setup (number of teams, hub, shift)', null, null, () => set('dispPlan', !d.dispPlan)),
        lab('Off: dispatchers can only change team names and trackers.', 'dp2')]),
      row('Scope', [lab('Open orders from the last', 'l1'), num('maxAge', 60), lab('days', 'l2'),
        chip('sb', !!d.blocked, d.blocked === true ? 'Blocked accounts: all' : d.blocked === 'intracity' ? 'Blocked accounts: Intracity only' : 'Blocked accounts: none', null, null, () => set('blocked', d.blocked === 'intracity' ? true : d.blocked === true ? false : 'intracity')),
        chip('sp', d.prog, 'Include In Progress orders', null, null, () => set('prog', !d.prog))]),
      row('Teams', [lab('Available', 'l3'), num('teams', 56), lab('Cell size', 'l5'),
        ...[1, 2, 3, 5].map(v => chip('gk' + v, d.gridKm === v, v + ' km', null, null, () => set('gridKm', v)))]),
      ...crewRows,
      row('Lunch', [lab('Planned lunch from', 'lu1'), time('lunchAt'), lab('for', 'lu2'), num('lunchMin', 56, 5), lab('min in the default shift; other shifts take it the same time after their start (0 = none). Replaced by the real break once the technician app reports one.', 'lu3')]),
      row('Mass outage', [lab('Default handling time', 'mo1'), num('massH', 56, 0.5), lab('h. Used when a dispatcher sends a team to a mass outage (can be changed per outage). A team working on a WO finishes it first, then goes.', 'mo2')]),
      row('Outage area', [lab('With a location, the team is checked in at the outage when its tracker is parked within', 'ma1'), num('massM', 64, 50),
        lab('m of it, and the outage ends when the tracker has left that area (two positions outside, driving, at least the minimum time on site of Auto check-out). Back on site applies too. 0 = off. An outage is an area (cable route, ODP, poles), so this radius is wider than a WO\u2019s.', 'ma2')]),
      row('Breaks', [lab('Break length', 'be'), num('breakEst', 56, 5), lab('min · Problem estimate', 'pe'), num('probEst', 56, 5),
        lab('min. A break typed by a dispatcher lasts the break length from its start time (shown as a BREAK card in the route). Breaks and problems from the technician app use these estimates until the app sends the end.', 'bx')]),
      row('Road', [chip('ro', d.roadOn, 'Road drive times (OSRM)', null, null, () => set('roadOn', !d.roadOn)),
        e('input', { key: 'osrm', type: 'text', value: d.osrm, onChange: ev => set('osrm', ev.target.value), placeholder: 'https://router.project-osrm.org',
          style: { width: 260, padding: '5px 8px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: MONO } }),
        lab('Car route times are free-flow; traffic is added by zone below.', 'l6')]),
      row('Traffic', [lab('Tourist centre ×', 'z1'), num('zTour', 60, 0.05), lab('within', 'z1b'), num('tR', 52, 0.5), lab('km · Dense ×', 'z2'), num('zDense', 60, 0.05),
        lab('· Medium ×', 'z3'), num('zMid', 60, 0.05), lab('· Open land ×', 'z4'), num('zOpen', 60, 0.05),
        lab('Dense / medium / open from customer density per cell. Assumed; calibrate with Traccar drive times.', 'z5')]),
      row('Fallback', [lab('If no road time: straight line ×', 'l7'), num('road', 60, 0.05), lab('at', 'l7b'), num('speed', 56), lab('km/h by car, before traffic', 'l7c')]),
      row('Reach', [lab('New jobs during the day join a team within', 'l8'), num('ring', 48), lab('cells and', 'l9'), num('maxHop', 56), lab('min', 'l10'),
        lab('· Anchor teams with hours left take jobs within', 'l11'), num('ring2', 48), lab('cells (1 = the 8 neighbours) · a floater drives at most', 'l12'), num('hop2', 56), lab('min between jobs', 'l13')]),
      row('Nearby', [lab('Do a WO within', 'nb1'), num('nearM', 64, 50), lab('m of the job just finished next, if no WO misses its SLA, urgent VIP are never delayed and a higher-priority WO waits at most', 'nb2'), num('nearDelay', 56, 5), lab('min more (0 m = off)', 'nb3')]),
      row('Auto check-in', [lab('A WO is checked in automatically when its team\u2019s tracker is within', 'ac1'), num('ciM', 56, 10), lab('m of it and parked (5 km/h or slower, or two positions in a row inside the radius). 0 = off. Dispatchers can always change the status by hand.', 'ac2')]),
      row('Early check-in', [lab('A check-in may be up to', 'ec1'), num('ciEarly', 56, 15), lab('min before the team\u2019s shift start (technicians who leave before loading time ends). Earlier times are refused as typing mistakes. 0 = not before the shift start.', 'ec2')]),
      row('Auto check-out', [lab('A checked-in WO is checked out when its team\u2019s tracker is more than', 'ao1'), num('coM', 60, 10), lab('m away and driving (', 'ao2'), num('coKmh', 52, 1), lab('km/h or faster, or two positions in a row farther away), at least', 'ao3'), num('coMin', 52, 1),
        lab('min after the check-in. Two positions in a row must be outside, and a position that jumps faster than 130 km/h is ignored as a GPS jump. The check-out time is when the technician left the site, worked back from the distance and speed (never before the last position on site). 0 m = off. Keep this radius well above the check-in radius so GPS drift on site never checks a job out.', 'ao4')]),
      row('Back on site', [lab('An automatic check-out is undone when the technician is back and parked at the same WO within', 'ab1'), num('coBack', 56, 5),
        lab('min (two positions in a row inside the check-out radius, or one inside the check-in radius), unless the team has checked in at another WO since. The job shows "Back on site" so the dispatcher can ask about a problem. At most 3 times per WO a day. 0 = off.', 'ab2')]),
      row('Technician alarm', [e('label', { key: 'ion', style: { display: 'inline-flex', alignItems: 'center', gap: 4, font: SANS, color: C.ink } }, e('input', { type: 'checkbox', checked: d.idleOn !== false, onChange: ev => set('idleOn', ev.target.checked), style: { margin: 0 } }), 'On'), e('label', { key: 'iteam', title: 'Role FO Maintenance (SPV FO) ikut menerima pop-up dan bunyi alarm, lalu bisa mengisi hasil konfirmasi dan menutupnya.', style: { display: 'inline-flex', alignItems: 'center', gap: 4, font: SANS, color: C.ink } }, e('input', { type: 'checkbox', checked: d.idleTeam !== false, onChange: ev => set('idleTeam', ev.target.checked), style: { margin: 0 } }), 'Juga di layar FO Maintenance'), lab('· Alarm when a team with WO left stops more than', 'ia1'), num('idleStop', 52, 5), lab('min away from its WO and hubs (not on a break, lunch or mass outage) · stays at a hub (within', 'ia2'), num('idleHubM', 60, 50),
        lab('m) more than', 'ia3'), num('idleHub', 52, 5), lab('min with at least', 'ia4'), num('idleHubLeft', 56, 10), lab('min of its shift left, after its day started · stays checked in at a WO more than', 'ia5'), num('idleLong', 52, 10),
        lab('min past the planned duration. The pop-up rings on every dispatcher screen until a dispatcher enters who called the team and what they said. Every alarm is kept in the day\u2019s alarm history.', 'ia6')]),
      row('Way back', [lab('Every team with hours left picks up WO on the way back to its base, at most', 'wb1'), num('homeDetour', 56, 5), lab('min extra drive per stop, highest score first', 'wb2')]),
      row('Anchor', [lab('A cell with more than', 'an1'), num('gridMin', 48), lab('WO, or an urgent VIP, gets its own team (highest total score first) ·', 'an2'), num('floatPct', 52, 5), lab('% of teams kept as floaters for isolated WO', 'an3')]),
      row('SLA', [lab('Normal', 's1'), num('sla', 56), lab('h · VIP', 's2'), num('slaVip', 56), lab('working h from WO Created (paused on reschedule) · near breach at', 's3'), num('nearH', 56, 0.5), lab('h or less left', 's4')]),
      row('Overdue', [lab('SLA booster +', 'ob1'), num('slaB0', 64, 50), lab('once breached, then +', 'ob2'), num('slaBd', 64, 50), lab('per working day past the SLA (added to the job score)', 'ob3')]),
      row('Rebalance', [chip('rb', d.rebOn, 'Offer a re-plan at', null, null, () => set('rebOn', !d.rebOn)), time('rebAt'), lab('the board asks; nothing changes until a dispatcher chooses Rebalance now', 'rb2')]),
      row('Hours', [lab('Default shift', 'l14'), time('start'), lab('to', 'l16'), time('end'),
        lab('· a WO may start up to', 'l15'), num('lastBefore', 56, 15), lab('min before the team\u2019s own shift end and may finish after it. Each team\u2019s shift is set under Crew.', 'l17')]),
      ...this.typeRows(e, row, btn, lab, tx, d),
      ...bl.map((b, n) => row(n ? '' : 'Hubs', [
        e('input', { key: 'bn' + n + '|' + bl.length, type: 'text', defaultValue: b.name, placeholder: 'Base name', onBlur: ev => { bl[n] = { ...bl[n], name: ev.target.value.trim() || 'Base ' + (n + 1) }; setB(); }, style: { ...tx, width: 170, font: SANS } }),
        e('input', { key: 'bl' + n + '|' + bl.length, type: 'text', defaultValue: (+b.lat).toFixed(5) + ', ' + (+b.lng).toFixed(5), placeholder: 'lat, lng',
          onBlur: ev => { const p = String(ev.target.value).split(/[,;\s]+/).filter(Boolean).map(Number); if (p.length >= 2 && isFinite(p[0]) && isFinite(p[1])) { bl[n] = { ...bl[n], lat: p[0], lng: p[1] }; setB(); } }, style: { ...tx, width: 200 } }),
        n === 0 ? lab('default hub', 'bd' + n) : btn('rm' + n, 'Remove', () => {
          bl.splice(n, 1);
          d.crew = (d.crew || []).map(x => !x || x.base == null || x.base === '' ? x : +x.base === n ? { ...x, base: 0 } : +x.base > n ? { ...x, base: +x.base - 1 } : x);
          setB();
        }),
      ], 'base' + n)),
      row('', [btn('ab', '+ Add hub', () => { const l = bl[bl.length - 1] || { lat: -8.67, lng: 115.17 }; bl.push({ name: 'Hub ' + (bl.length + 1), lat: l.lat, lng: l.lng }); setB(); }),
        lab('Every team departs from and returns to the first (default) hub unless another hub is assigned to it under Crew or on the board. Way-back pick-ups head to the team\u2019s own hub. Removing a hub moves its teams back to the default hub. Paste coordinates from Google Maps as "lat, lng".', 'bh')], 'addb'),
      actions, rpRow, close);
  }
  /* ---------- saving settings ----------
     The panel edits a draft. The draft is kept in this browser until it is saved or discarded, so closing the panel or the
     dashboard never loses typed changes. Save sends only the fields changed in the draft, on top of the latest shared
     settings, so it never undoes what someone else saved meanwhile. */
  // v2: drafts kept by the 2026-10-25 version could hold a filled-in hub list counted as a change; they are dropped.
  // Job types in the settings draft: a copy of the list in use, then edited in place.
  draftTypes(d) {
    if (!Array.isArray(d.jobTypes)) d.jobTypes = this.types().list.map(t => ({ name: t.name, min: t.min, lvl: t.lvl || 'Low', s: t.s, words: t.words || '' }));
    d.jobTypes.forEach(t => { if (t._lvl0 === undefined) t._lvl0 = t.lvl; });
    return d.jobTypes;
  }
  cleanTypes(list) {
    const seen = new Set(), out = [];
    list.forEach(t => {
      const name = String(t && t.name || '').trim().slice(0, 40); if (!name || seen.has(name.toLowerCase())) return; seen.add(name.toLowerCase());
      const lvl = LEVELS[t.lvl] ? t.lvl : 'Medium';
      out.push({ name, min: Math.round(Math.min(720, Math.max(10, +t.min || 60))), lvl, s: isFinite(+t.s) && t.lvl === t._lvl0 ? +t.s : LEVELS[lvl], words: name === OTHER ? '' : String(t.words || '').slice(0, 300) });
    });
    if (!out.some(t => t.name === OTHER)) out.push({ name: OTHER, min: 60, lvl: 'Low', s: 100, words: '' });
    return out.filter(t => t.name !== OTHER).concat(out.filter(t => t.name === OTHER));
  }
  typeRows(e, row, btn, lab, tx, d) {
    const L = this.draftTypes(d), upd = () => { d.jobTypes = L.slice(); this.onChange(); };
    const inp = (t, k, w, ph, n) => e('input', { key: k + n, type: 'text', value: t[k] == null ? '' : t[k], placeholder: ph, 'aria-label': 'Job type ' + (n + 1) + ' ' + k, onChange: ev => { t[k] = ev.target.value; upd(); }, style: { ...tx, width: w, font: SANS } });
    const rows = L.map((t, n) => {
      const other = t.name === OTHER;
      return row(n ? '' : 'Job types', [
        other ? e('span', { key: 'on', style: { width: 170, font: "600 12px 'Inter',system-ui,sans-serif", color: C.ink } }, 'Other (no word matched)') : inp(t, 'name', 170, 'Job type name', n),
        e('input', { key: 'mn' + n, type: 'number', step: 5, min: 10, value: t.min, 'aria-label': 'Job type ' + (n + 1) + ' minutes', onChange: ev => { t.min = ev.target.value === '' ? '' : +ev.target.value; upd(); }, style: { ...tx, width: 64 } }), lab('min', 'mu' + n),
        e('select', { key: 'lv' + n, value: t.lvl || 'Low', 'aria-label': 'Job type ' + (n + 1) + ' priority', onChange: ev => { t.lvl = ev.target.value; upd(); }, style: { padding: '4px 6px', border: '1px solid ' + C.line, borderRadius: 3, background: C.white, color: C.ink, font: SANS } },
          ...Object.keys(LEVELS).map(k => e('option', { key: k, value: k }, k + ' priority'))),
        other ? lab('used when no words of the types above match', 'ow' + n) : inp(t, 'words', 320, 'words in the WO category or problem, comma separated', n),
        other || n === 0 ? null : btn('up' + n, '↑', () => { const x = L[n - 1]; L[n - 1] = L[n]; L[n] = x; upd(); }),
        other || n >= L.length - 2 ? null : btn('dn' + n, '↓', () => { const x = L[n + 1]; L[n + 1] = L[n]; L[n] = x; upd(); }),
        other ? null : btn('rm' + n, 'Remove', () => { L.splice(n, 1); upd(); }),
      ], 'jt' + n);
    });
    rows.push(row('', [btn('jta', '+ Add job type', () => { L.splice(Math.max(0, L.length - 1), 0, { name: '', min: 60, lvl: 'Medium', s: LEVELS.Medium, words: '' }); upd(); }),
      lab('Checked from the top; the first type whose words appear in the WO category or problem is used. Priority: Critical +500, High +400 (Critical and High VIP go first), Medium +300, Low +100 to the job score.', 'jtn')], 'jtadd'));
    return rows;
  }
  draftKey() { return 'gx.ids.' + this.type + '.draft2'; }
  openSettings() {
    const kept = store.load(this.draftKey());
    if (kept && kept.draft && kept.base) {
      this.ui.draft = kept.draft; this.ui.base = kept.base;
      const P = this.own(); if (P) {   // names and technicians of the plan on screen; unsaved ones only stay for that same day
        const d = this.ui.draft, b = JSON.parse(this.ui.base), same = kept.day === P.date, n = Math.max(1, Math.round(+d.teams || 1), this.teamCount());
        ['draft', 'base'].forEach(w0 => { const o = w0 === 'draft' ? d : b; o.names = (o.names || []).slice(); o.crew = (o.crew || []).slice(); });
        for (let i = 0; i < n; i++) {
          const nmCh = same && String(d.names[i] || '') !== String(b.names[i] || ''), gxCh = same && String((d.crew[i] || {}).gx || '') !== String((b.crew[i] || {}).gx || ''), c = this.crew(i);
          b.names[i] = this.planNames()[i] || ''; if (!nmCh) d.names[i] = b.names[i];
          b.crew[i] = { ...(b.crew[i] || {}), gx: c.gx, gxd: c.gxd, gxn: c.gxn }; if (!gxCh) d.crew[i] = { ...(d.crew[i] || {}), gx: c.gx, gxd: c.gxd, gxn: c.gxn };
        }
        this.ui.base = JSON.stringify(b);
      }
    } else {
      this.ui.draft = JSON.parse(JSON.stringify(this.st.cfg));
      if (this.own()) { this.ui.draft.names = this.planNames().slice(); this.ui.draft.crew = JSON.parse(JSON.stringify(this.crewAll())); }
      if (this.suOf(this.own())) { this.ui.draft.teams = this.nTeams(); this.ui.draft.start = this.dStart(); this.ui.draft.end = this.dEnd(); }   // setup of the day on screen
      // The panel fills in the hub list of the branch on display; do it before taking the base, so it is not a change.
      if (this._ctx && this._ctx.name) this.draftBases(this.ui.draft, this._ctx.name);
      this.draftTypes(this.ui.draft);
      this.ui.base = JSON.stringify(this.ui.draft);
    }
    this.ui.settings = true;
  }
  draftDirty() {
    if (!this.ui.draft) { const kept = store.load(this.draftKey()); if (!kept || !kept.draft) return false; this.ui.draft = kept.draft; this.ui.base = kept.base; }
    return JSON.stringify(this.ui.draft) !== this.ui.base;
  }
  keepDraft() {
    if (!this.ui.draft) return;
    if (this.draftDirty()) store.save(this.draftKey(), { draft: this.ui.draft, base: this.ui.base, at: Date.now(), day: (this.own() || {}).date || '' });
    else store.save(this.draftKey(), null);
  }
  discardSettings() { store.save(this.draftKey(), null); this.ui.settings = false; this.ui.draft = null; this.ui.base = null; this.onChange(); }
  // Fields that change how the plan is built. Team names and app IDs do not: saving only those keeps the board as it is.
  replanKeys(base, d) {
    const keys = Object.keys(d).filter(k => JSON.stringify(d[k]) !== JSON.stringify(base[k]) && !['names', 'branch', 'cellA', 'routeA', 'defV', 'hubV', 'ciM', 'coM', 'coKmh', 'coMin', 'coBack', 'massH', 'massM', 'idleOn', 'idleStop', 'idleHub', 'idleHubLeft', 'idleLong', 'idleHubM', 'idleTeam', 'ciEarly'].includes(k));
    if (keys.includes('crew')) {
      const strip = a => JSON.stringify((a || []).map(x => x ? { base: x.base, start: x.start, end: x.end } : null));
      if (strip(d.crew) === strip(base.crew)) keys.splice(keys.indexOf('crew'), 1);
    }
    return keys;
  }
  // Team details = names and trackers. Saved on their own, straight into the shared settings; the planning draft stays.
  detailPick(c, n) { return { names: Array.from({ length: n }, (_, i) => String(((c.names || [])[i]) == null ? '' : c.names[i]).trim()), apps: Array.from({ length: n }, (_, i) => String((((c.crew || [])[i]) || {}).app || '')), gx: Array.from({ length: n }, (_, i) => String((((c.crew || [])[i]) || {}).gx || '')) }; }
  detailsDirty() {
    const d = this.ui.draft; if (!d) return false;
    const n = Math.max(1, Math.round(+d.teams || 1), this.teamCount());
    return JSON.stringify(this.detailPick(d, n)) !== JSON.stringify(this.detailPick(JSON.parse(this.ui.base || '{}'), n));
  }
  saveDetails() {
    const d = this.ui.draft; if (!d || this.readOnly) return;
    const c = this.st.cfg, n = Math.max(1, Math.round(+d.teams || 1), this.teamCount()), pick = this.detailPick(d, n);
    const O = this.own(), names = this.planNames().slice(), crew = (O ? this.crewAll() : c.crew || []).slice(), raw = (c.crew || []).slice();
    const base = JSON.parse(this.ui.base || '{}'), bNames = (base.names || []).slice(), bCrew = (base.crew || []).slice(), bPick = this.detailPick(base, n);
    let gxCh = false;
    const day = this.today(), plans = Object.values(this.st.plans || {}).filter(P => P && P.date === day);
    for (let i = 0; i < n; i++) {
      // Only what this person changed is written, so a tracker tagged automatically meanwhile is not undone.
      if (pick.names[i] !== bPick.names[i]) {
        names[i] = pick.names[i].slice(0, 40); if (O) this.putNm(O, i, names[i]); bNames[i] = (d.names || [])[i];
        // A new or emptied name also sets its technicians, unless they were chosen by hand here.
        if (pick.gx[i] === bPick.gx[i]) { const g = this.nameLinks(i, names[i], crew); if (g != null) { pick.gx[i] = g; const dc = (d.crew || []).slice(); dc[i] = { ...(dc[i] || {}), gx: g }; d.crew = dc; } }
      }
      if (pick.gx[i] !== bPick.gx[i]) { crew[i] = { ...(crew[i] || {}), gx: pick.gx[i].slice(0, 600), gxd: O ? O.date : day }; if (O) this.putTx(O, i, { gx: crew[i].gx, gxd: O.date, auto: 0, off: crew[i].gx ? 0 : 1 }); bCrew[i] = { ...(bCrew[i] || {}), gx: ((d.crew || [])[i] || {}).gx }; gxCh = true; }
      if (pick.apps[i] !== bPick.apps[i]) {
        const was = String((raw[i] || {}).app || '');
        crew[i] = { ...(crew[i] || {}), app: pick.apps[i] }; raw[i] = { ...(raw[i] || {}), app: pick.apps[i] };
        bCrew[i] = { ...(bCrew[i] || {}), app: ((d.crew || [])[i] || {}).app };
        // A hand correction of an automatic tag keeps this team and both trackers as set by hand for the rest of the day.
        plans.forEach(P => {
          const TA = P.trkAuto || {}, auto = Object.values(TA).some(a => a && (a.dev === was || a.dev === pick.apps[i])) || (TA[i] && TA[i].dev === was);
          if (!auto) return;
          const PIN = P.trkPin || (P.trkPin = { t: {}, d: {} }); PIN.t = PIN.t || {}; PIN.d = PIN.d || {};
          PIN.t[i] = day; if (was) PIN.d[was] = day; if (pick.apps[i]) PIN.d[pick.apps[i]] = day;
          delete TA[i];
        });
      }
    }
    if (O) c.crew = raw; else { c.names = names; c.crew = crew; }
    base.names = bNames; base.crew = bCrew; this.ui.base = JSON.stringify(base);
    this.keepDraft(); this.ui.saveAt = Date.now();
    if (gxCh) return this.changed('Team details saved, teknisi GX One diperbarui. Penugasan baru di GX One masuk ke team-nya.');
    this.changed('Team details saved (names and trackers). ETA times, teams and the order of the schedule were not changed.');
  }
  // Save never re-plans (2026-11-10): names, trackers, hubs, shifts, the number of teams and every planning setting are
  // stored as they are and the schedule stays exactly as the dispatchers arranged it. New settings are used for work
  // orders that join the plan from now on, and for the whole board only when someone presses Re-plan.
  saveSettings() {
    const d = this.ui.draft; if (!d) return;
    if (!this.canPlan()) { this.ui.saveMsg = 'Only an admin can change the planning setup.'; return this.onChange(); }
    if (this.own() && this.detailsDirty()) this.saveDetails();
    const base = JSON.parse(this.ui.base || '{}'), out = JSON.parse(JSON.stringify(this.st.cfg));
    Object.keys(d).forEach(k => { if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) out[k] = d[k]; });
    const nNew = Math.max(1, Math.min(60, Math.round(+d.teams || 1))), today = this.today();
    const busy = [], TP = this.own();   // 2026-12-17: the setup belongs to the plan of the day on screen only
    // Today: a team with work cannot be removed. H+1: fewer teams is allowed; the WO of the removed teams go to its H+1
    // list until the offered Re-plan spreads them over the teams that remain.
    if (TP && Array.isArray(TP.teams) && !(TP.day || TP.date > today)) TP.teams.forEach((t, i) => { if (i >= nNew && t.length) busy.push(this.tn(i) + ' (' + t.length + ' WO)'); });
    if (busy.length) { this.ui.saveMsg = 'Not saved: ' + busy.join(', ') + ' still ' + (busy.length > 1 ? 'have' : 'has') + ' work. Move those WO to another team or H+1 first, then lower the number of teams.'; return this.onChange(); }
    this.ui.saveMsg = null;
    // 2026-12-17: a changed team setup (number of teams, hub or shift of a team) offers a Re-plan of the next day's plan,
    // so its WO follow the teams that will work. Nothing is rebuilt until a dispatcher accepts.
    const nOld = TP ? this.nTeams(TP) : Math.round(+this.st.cfg.teams || 1), was = { start: TP ? this.dStart() : this.st.cfg.start, end: TP ? this.dEnd() : this.st.cfg.end, crew: TP ? this.crewAll() : this.st.cfg.crew || [] }, chg = [];
    if (nOld !== nNew) chg.push('jumlah team ' + nOld + ' → ' + nNew);
    const cw = was.crew || [], cn = d.crew || [], f = (c, k) => c && c[k] != null && c[k] !== '' ? String(c[k]) : '';
    let hubs = 0, shifts = 0;
    for (let i = 0; i < nNew; i++) { if (f(cw[i], 'base') !== f(cn[i], 'base')) hubs++; if (f(cw[i], 'start') !== f(cn[i], 'start') || f(cw[i], 'end') !== f(cn[i], 'end')) shifts++; }
    if (hubs) chg.push('hub ' + hubs + ' team'); if (shifts) chg.push('shift ' + shifts + ' team');
    if (+was.start !== +d.start || +was.end !== +d.end) chg.push('jam kerja default');
    this.ui.draft = out;
    store.save(this.draftKey(), null);
    this.ui.saveAt = Date.now(); this.ui.base = null;
    // The new setup goes into the plan on screen (today, or H+1 when the board shows H+1). The settings keep it as the
    // default for a plan made later; other days keep their own setup.
    if (TP && TP.date >= today) {
      const v = x => x == null ? '' : x, dc = d.crew || [];
      TP.su = { teams: nNew, start: +d.start, end: +d.end, crew: Array.from({ length: nNew }, (_, i) => ({ base: v((dc[i] || {}).base), start: v((dc[i] || {}).start), end: v((dc[i] || {}).end) })) };
    }
    this.apply(false);
    if (TP && TP.date >= today) this.syncTeams(TP);
    if (chg.length && TP && (TP.day || TP.date > today)) { TP.offer = { at: Date.now(), by: this.user || '', what: chg.join(', ') }; this.save(); this.onChange(); }
    else if (TP) this.save();
  }
  // The offer to re-plan the next day's plan after its team setup changed (see saveSettings).
  offerRow(e, row, btn, P, kind) {
    if (this.readOnly || !this._ctx) return null;
    const key = this._ctx.name + '@' + this.dayAfter(1), N = this.st.plans[key], o = N && N.offer;
    if (!o) return null;
    const day = this.fmtDay(this.dayAfter(1));
    const go = () => {
      if (kind !== 'next') { this.setDay(this.dayAfter(1)); return; }
      const { B } = this._ctx;
      this.autoPlan(this._ctx.P, this._J, B, true); delete N.offer; delete this._ctx.P.offer;
      this.changed('Plan ' + day + ' disusun ulang mengikuti setup team baru (' + o.what + ').');
    };
    const skip = () => { delete N.offer; this.changed('Re-plan ' + day + ' tidak dijalankan: susunan plan dipertahankan.'); };
    return row('Re-plan?', [
      e('span', { key: 'ot', style: { font: "600 12.5px 'Inter',system-ui,sans-serif", color: C.warn } }, 'Setup team untuk ' + day + ' berubah (' + o.what + (o.by ? ', oleh ' + o.by : '') + '). Susun ulang plan ' + day + ' supaya WO mengikuti team yang tersedia? Team dan urutan WO akan berubah; WO yang dipindah manual ikut disusun ulang.'),
      btn('oy', kind === 'next' ? 'Ya, Re-plan ' + day : 'Buka plan ' + day, go, true, null),
      btn('on', 'Tidak, pertahankan susunan', skip)], 'offer');
  }
  // A plan has one column per available team: more teams adds empty columns (they take new work orders), never moving
  // the work already planned.
  syncTeams(P) {
    const n = this.nTeams(P);
    if (!P || !Array.isArray(P.teams)) return;
    while (P.teams.length < n) { P.teams.push([]); (P.home || (P.home = [])).push(null); (P.tb || (P.tb = [])).push(this.hubOf(P.teams.length - 1)); (P.role || (P.role = [])).push(null); }
  }
  // Status of the last save: saving, saved for everyone, or why it was not shared.
  saveState() {
    const t = this.ui.saveAt, sh = this.sh;
    if (!t || Date.now() - t > 5 * 60000) return null;
    if (!this.api || sh.unsupported) return ['warn', 'Settings saved in this browser only: the shared plan is not available.'];
    if (sh.err) return ['bad', 'Settings not shared yet (' + sh.err + '). They are kept and sent when the connection is back.'];
    if (sh.busy || this.hasUnsent()) return ['muted', 'Saving settings for everyone…'];
    return ['good', 'Settings saved for everyone · ' + new Date(Math.max(t, sh.lastOk || t)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })];
  }
  apply(replan = true) {
    const d = this.ui.draft; if (!d) return;
    const clean = (v, lo, hi, def) => { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
    const c = this.st.cfg, osrm = String(d.osrm || DEF.osrm).trim().replace(/\/+$/, '');
    if (osrm !== c.osrm) { this.road = new Road(fin => this.roadTick(fin)); this._tq.clear(); this._rq.clear(); }
    Object.assign(c, {
      teams: Math.round(clean(d.teams, 1, 60, DEF.teams)), gridKm: d.gridKm,
      speed: clean(d.speed, 5, 80, DEF.speed), road: clean(d.road, 1, 2.5, DEF.road), roadOn: !!d.roadOn, osrm,
      zTour: clean(d.zTour, 1, 4, DEF.zTour), zDense: clean(d.zDense, 1, 4, DEF.zDense), zMid: clean(d.zMid, 1, 4, DEF.zMid), zOpen: clean(d.zOpen, 1, 4, DEF.zOpen), tR: clean(d.tR, 0.5, 10, DEF.tR),
      maxHop: clean(d.maxHop, 5, 180, DEF.maxHop), ring: Math.round(clean(d.ring, 0, 5, DEF.ring)), ring2: Math.round(clean(d.ring2, 0, 8, DEF.ring2)), hop2: clean(d.hop2, 5, 240, DEF.hop2), homeDetour: clean(d.homeDetour, 0, 120, DEF.homeDetour), nearM: Math.round(clean(d.nearM, 0, 3000, DEF.nearM)), nearDelay: clean(d.nearDelay, 0, 240, DEF.nearDelay), ciM: Math.round(clean(d.ciM, 0, 500, DEF.ciM)), coM: Math.round(clean(d.coM, 0, 2000, DEF.coM)), coKmh: clean(d.coKmh, 3, 60, DEF.coKmh), coMin: clean(d.coMin, 0, 240, DEF.coMin), coBack: clean(d.coBack, 0, 480, DEF.coBack), idleOn: d.idleOn !== false, idleStop: clean(d.idleStop, 10, 240, DEF.idleStop), idleHub: clean(d.idleHub, 5, 240, DEF.idleHub), idleHubLeft: clean(d.idleHubLeft, 0, 480, DEF.idleHubLeft), idleLong: clean(d.idleLong, 10, 480, DEF.idleLong), idleHubM: clean(d.idleHubM, 50, 2000, DEF.idleHubM), idleTeam: d.idleTeam !== false, ciEarly: Math.round(clean(d.ciEarly, 0, 360, DEF.ciEarly)),
      start: d.start, end: Math.max(d.start + 60, d.end), lastBefore: clean(d.lastBefore, 0, 480, DEF.lastBefore), maxAge: Math.round(clean(d.maxAge, 0, 3650, DEF.maxAge)),
      blocked: d.blocked === true || d.blocked === 'intracity' ? d.blocked : false, prog: !!d.prog, bases: { ...d.bases }, names: ((this.own() ? c.names : d.names) || c.names || []).map(x => String(x == null ? '' : x).trim().slice(0, 40)),
      crew: (d.crew || []).map((x, q) => x && this.own() ? { ...x, gx: '', gxd: '', gxn: '', ...(({ gx, gxd, gxn }) => ({ gx: gx || '', gxd: gxd || '', gxn: gxn || '' }))((c.crew || [])[q] || {}) } : x).map(x => x ? { base: Math.max(0, Math.round(+x.base || 0)), start: isFinite(x.start) && x.start !== '' ? +x.start : undefined, end: isFinite(x.end) && x.end !== '' && x.end !== null ? +x.end : undefined, app: x.app || '', gx: x.gx || '', gxd: x.gxd || '', gxn: x.gxn || '' } : null),
      breakEst: clean(d.breakEst, 5, 240, DEF.breakEst), probEst: clean(d.probEst, 5, 480, DEF.probEst), massH: clean(d.massH, 0.5, 12, DEF.massH), massM: Math.round(clean(d.massM, 0, 2000, DEF.massM)),
      gridMin: Math.round(clean(d.gridMin, 0, 50, DEF.gridMin)), floatPct: clean(d.floatPct, 0, 50, DEF.floatPct),
      lunchAt: clean(d.lunchAt, 0, 1439, DEF.lunchAt), lunchMin: clean(d.lunchMin, 0, 180, DEF.lunchMin), slaB0: clean(d.slaB0, 0, 5000, DEF.slaB0), slaBd: clean(d.slaBd, 0, 5000, DEF.slaBd),
      sla: clean(d.sla, 1, 240, DEF.sla), slaVip: clean(d.slaVip, 1, 240, DEF.slaVip), nearH: clean(d.nearH, 0.5, 24, DEF.nearH),
      rebOn: !!d.rebOn, rebAt: clean(d.rebAt, 0, 1439, DEF.rebAt), dispPlan: this.limited ? !!c.dispPlan : !!d.dispPlan,
      dur: Object.fromEntries(Object.keys(CATS).map(k => [k, clean((d.dur || {})[k], 10, 720, CATS[k].d)])),
      jobTypes: Array.isArray(d.jobTypes) ? this.cleanTypes(d.jobTypes) : c.jobTypes || null,
    });
    this.ui.settings = false; this.ui.draft = null; this._jobs = null; this._need = null; this._layer = null; this._zone = null; this._zf = null;
    const { m, bi } = this._ctx;
    try {
      const J = this._J = this.jobs(m, bi), BS = this._BS = this.bases(m, bi, J), B = BS[0], P = this.st.plans[m.branches[bi]];
      this.ensureRoad(J, B);
      if (P && replan) { this.autoPlan(P, J, B, true); P.prov = c.roadOn && this.road.busy(); }
      else Object.values(this.st.plans).forEach(p => { if (!p.day) this.syncTeams(p); });
      this.changed(replan ? 'Settings saved and the plan was re-run (cell ' + c.gridKm + ' km, ' + c.teams + ' teams, busy cell >' + c.gridMin + ' WO, ' + c.floatPct + '% floaters).' : 'Settings saved. The schedule was not changed: teams and order stay as arranged. Press Re-plan only to rebuild the whole schedule with these settings.');
    } catch (err) {
      console.error('IDS re-plan failed', err);
      this.changed('Settings saved, but the re-plan failed: ' + (err && err.message || err) + '. Press Re-plan automatically or reload.');
    }
  }

  /* ---------- map layer ---------- */
  // How a job's box looks on the IDS map: done = checked out (grey, faded, green tick); revisit = visited (checked in or
  // out) but the customer asks to reschedule (yellow with a ↻ mark).
  markOf(j) {
    const mt = this.st.meta[j.key] || {}, visited = mt.stat === 'checkout' || mt.stat === 'checkin' || j.prog;
    if (visited && mt.conf === 'resched') return 'revisit';
    if (mt.stat === 'checkout') return 'done';
    return null;
  }
  layer() {
    const x = this._ctx; if (this.held && this._layer) return this._layer; if (!x || !this._J || !x.P || !this._cells) return null;
    const k = this.type + '|' + this.ver + '|' + this.road.ver + '|' + (x.pkey || x.name) + '|' + this._J.list.length + '|' + [...this.ui.hidden].join(',') + '|' + this.ui.hideNext + '|' + Math.floor(this.nowMin() / 5);
    if (this._layer && this._layer.key === k) return this._layer;
    const J = this._J, P = x.P, cfg = this.st.cfg;
    const stTxt = j => { const mt = this.st.meta[j.key] || {}; return [mt.stat && mt.stat !== 'none' ? STAT[mt.stat] : '', mt.conf && mt.conf !== 'none' ? CONF[mt.conf] : ''].filter(Boolean).join(' · '); };
    const tip = j => { const t = stTxt(j); return j.wo + ' · ' + (j.uid || j.cid) + ' · ' + j.tier + ' · ' + j.cat + (t ? ' · ' + t : ''); };
    // 2026-12-16: zoom to the routes only for a new branch or a new map. Before, every shared-plan sync (another
    // dispatcher's change, the screen's own save) cleared the layer and the map jumped back to the whole route view.
    const fit = this._fitName !== x.name; this._fitName = x.name;
    const L0 = {
      key: k, name: x.name, fit, size: cfg.gridKm * 1000, cellA: cfg.cellA ?? 0.36, routeA: cfg.routeA ?? 1,
      cells: this._cells.map(g => ({ key: g.key, color: g.band.color, rank: g.rank,
        tip: [this.M.cellLabel(g.key) + ' · priority #' + g.rank, fmtN(g.jobs.length) + ' WO' + (g.vip ? ' · ' + g.vip + ' VIP (worked first)' : ''),
          g.ctr ? 'Busy cell (>' + cfg.gridMin + ' WO) · ' + nf1(g.cl.load / 60) + ' h · ' + g.need + ' team' + (g.need === 1 ? '' : 's') + ' needed · ' + dh(g.finish - cfg.start) : 'Neighbouring anchor team or floater', g.tms.length ? 'Assigned: ' + g.tms.map(n => this.tn(n)).join(', ') : 'No team assigned today'] })),
      base: { lat: x.B.lat, lng: x.B.lng, title: x.B.name }, bases: (this._BS || [x.B]).map(b => ({ lat: b.lat, lng: b.lng, title: b.name })),
      teams: P.teams.map((ids, n) => this.ui.hidden.has(n) ? null : ({ n, color: this.pal[n % this.pal.length], label: this.tn(n), line: ids.length ? this.road.geo.get(this.routeKey(ids, this.tbase(P, n))) || null : null,
        pts: ids.map(k2 => J.by.get(k2)).filter(j => j && !j.noLoc).map(j => ({ lat: j.lat, lng: j.lng, title: this.tn(n) + ' · ' + tip(j), mark: this.markOf(j) })) })).filter(t => t && t.pts.length),
      next: this.ui.hideNext ? [] : P.next.map(k2 => J.by.get(k2)).filter(j => j && !j.noLoc).map(j => ({ lat: j.lat, lng: j.lng, title: 'H+1 · ' + (P.why[j.key] === 'customer' ? 'customer request · ' : '') + tip(j) })),
      // Mass outages with a location: one marker per outage in the team colour, with its area radius.
      mass: P.teams.map((ids, n) => (((P.ev || {})[n]) || []).filter(x => x.type === 'mass' && x.lat != null).map(x => {
        const f = this.massAt(P, n, x), nowM = this.nowMin(), live = nowM < f.end;
        const st = !live ? 'done ' + hm(f.end) : x.ci != null ? 'handling since ' + hm(x.ci) + ' · until ' + hm(f.end) : nowM < f.at ? 'starts about ' + hm(f.at) : nowM < f.arr ? 'on the way · arrives about ' + hm(f.arr) : 'should be there, no arrival yet · until ' + hm(f.end);
        return { team: n, lat: x.lat, lng: x.lng, live, r: +cfg.massM || 0, color: this.pal[n % this.pal.length],
          title: 'MASS OUTAGE · ' + this.tn(n) + (x.note ? ' · ' + x.note : '') + ' · ' + hm(f.at) + '–' + hm(f.end) + ' · ' + st };
      })).flat(),
    };
    // 2026-12-18: the map is rebuilt only when what it shows changed. Before, every sync, every route answer and every
    // place-name answer cleared and redrew all cells, routes and WO pins, which made the map stutter while zooming or panning.
    const lid = this._lineId || (this._lineId = new WeakMap()); let ln = this._lineN || 0;
    const sig = JSON.stringify([L0.name, L0.size, L0.cellA, L0.routeA, L0.cells, L0.bases, L0.teams.map(t => [t.n, t.color, t.label, t.line ? (lid.get(t.line) || (lid.set(t.line, ++ln), ln)) : 0, t.pts]), L0.next, L0.mass]);
    this._lineN = ln;
    const prev = this._layerPrev;
    if (!fit && prev && prev.sig === sig && prev.name === x.name) { prev.key = k; this._layer = prev; return prev; }
    L0.sig = sig; this._layer = this._layerPrev = L0;
    return this._layer;
  }
}
