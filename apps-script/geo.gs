/* VERSI: LIVE30 (2026-12-17) */
/* CX Intelligence — kelurahan / kecamatan of work-order locations (Plus Code + place name, as Google Maps writes it).
 *
 * Add this file to the proxy project (Apps Script editor → + → Script, name it "geo"), together with roles.gs LIVE30.
 * Run gxGeoTest once from the editor and allow the access Google asks for (Maps), then Deploy → Manage deployments →
 * edit the existing deployment → Version: New version → Deploy.
 *
 * POST { action: 'geo', key, pts: [[plusCode, lat, lng], ...] } → { geo: { <plusCode>: [kelurahan, kecamatan, kabupaten,
 * provinsi] or 0 when Google has no name }, left: <lookups left today> }.
 *
 * Every location is asked to Google once (Maps.newGeocoder, Apps Script quota: 1,000 lookups a day on a gmail.com account,
 * 10,000 on Google Workspace) and kept in Script Properties GX_GEO_* (about 25 bytes a location, at most GX_GEO_MAX
 * locations; the oldest go first). The dashboard keeps its own copy in the browser too, so a location is asked once.
 */

const GX_GEO_MAX = 4000;        // locations kept (about 100 KB of Script Properties)
const GX_GEO_DAY = 900;         // Google lookups a day at most (leave room under the 1,000 quota of a gmail.com account)
const GX_GEO_REQ = 20;          // new lookups per request at most
const GX_GEO_CHUNK = 8500;
const GX_GEO_OLC = '23456789CFGHJMPQRVWX';

function gxGeoCode_(lat, lng) {
  lat = Math.min(Math.max(+lat, -90), 90); lng = ((+lng + 180) % 360 + 360) % 360 - 180;
  let a = Math.floor((lat + 90) * 8000 + 1e-9), b = Math.floor((lng + 180) * 8000 + 1e-9), s = '';
  a = Math.min(a, 180 * 8000 - 1);
  for (let i = 4; i >= 0; i--) { const p = Math.pow(20, i); s += GX_GEO_OLC[Math.floor(a / p) % 20] + GX_GEO_OLC[Math.floor(b / p) % 20]; }
  return s.slice(0, 8) + '+' + s.slice(8);
}

// Store: { n: [names], m: { <plusCode>: "i.j.k.l" (indexes in n) or "" (no name) } }
function gxGeoLoad_() {
  const C = CacheService.getScriptCache(), cn = C.get('GX_GEO_N');
  if (cn) {
    const ks = []; for (let i = 0; i < +cn; i++) ks.push('GX_GEO_' + i);
    const got = C.getAll(ks); let s = '', ok = true;
    ks.forEach(k => { if (got[k] == null) ok = false; else s += got[k]; });
    if (ok) { try { return JSON.parse(s); } catch (e) {} }
  }
  const P = gxProps_(), n = +(P.getProperty('GX_GEO_N') || 0); let s = '';
  for (let i = 0; i < n; i++) s += P.getProperty('GX_GEO_' + i) || '';
  let st = { n: [], m: {} };
  if (s) { try { st = JSON.parse(s); } catch (e) {} }
  gxGeoCache_(JSON.stringify(st));
  return st;
}
function gxGeoCache_(s) {
  try {
    const C = CacheService.getScriptCache(), n = Math.ceil(s.length / GX_GEO_CHUNK), m = { GX_GEO_N: String(n) };
    for (let i = 0; i < n; i++) m['GX_GEO_' + i] = s.slice(i * GX_GEO_CHUNK, (i + 1) * GX_GEO_CHUNK);
    C.putAll(m, 21600);
  } catch (e) {}
}
function gxGeoSave_(st) {
  const keys = Object.keys(st.m);
  if (keys.length > GX_GEO_MAX) keys.slice(0, keys.length - GX_GEO_MAX).forEach(k => delete st.m[k]);
  const used = new Set(); Object.keys(st.m).forEach(k => String(st.m[k] || '').split('.').forEach(x => { if (x !== '') used.add(+x); }));
  if (used.size < st.n.length) {                     // drop names no location uses any more
    const keep = st.n.map((x, i) => i).filter(i => used.has(i)), at = {}; keep.forEach((i, j) => { at[i] = j; });
    Object.keys(st.m).forEach(k => { st.m[k] = String(st.m[k] || '') === '' ? '' : String(st.m[k]).split('.').map(x => x === '' ? '' : at[+x]).join('.'); });
    st.n = keep.map(i => st.n[i]);
  }
  const s = JSON.stringify(st), P = gxProps_();
  const n = Math.ceil(s.length / GX_GEO_CHUNK), old = +(P.getProperty('GX_GEO_N') || 0), m = {};
  for (let i = 0; i < n; i++) m['GX_GEO_' + i] = s.slice(i * GX_GEO_CHUNK, (i + 1) * GX_GEO_CHUNK);
  m.GX_GEO_N = String(n);
  P.setProperties(m);
  for (let i = n; i < old; i++) P.deleteProperty('GX_GEO_' + i);
  gxGeoCache_(s);
}
function gxGeoOut_(st, code) {
  const v = st.m[code]; if (v === undefined) return undefined; if (v === '') return 0;
  return String(v).split('.').map(x => x === '' ? '' : st.n[+x] || '');
}
function gxGeoDay_() {
  const today = Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
  let d = null; try { d = JSON.parse(gxProps_().getProperty('GX_GEO_DAY') || 'null'); } catch (e) {}
  return d && d.d === today ? d : { d: today, n: 0 };
}

// One Google reverse geocode: [kelurahan/desa, kecamatan, kabupaten/kota, provinsi], or null when Google has no name.
function gxGeoAsk_(lat, lng) {
  const r = Maps.newGeocoder().setLanguage('id').setRegion('id').reverseGeocode(lat, lng);
  if (!r || r.status === 'ZERO_RESULTS') return null;
  if (r.status !== 'OK') throw new Error('Geocoder ' + r.status);
  const want = { administrative_area_level_4: 0, administrative_area_level_3: 1, administrative_area_level_2: 2, administrative_area_level_1: 3 }, out = ['', '', '', ''];
  let sub = '';
  (r.results || []).forEach(res => (res.address_components || []).forEach(c => {
    (c.types || []).forEach(t => { if (want[t] !== undefined && !out[want[t]]) out[want[t]] = c.long_name; if (!sub && (t === 'sublocality_level_1' || t === 'village')) sub = c.long_name; });
  }));
  if (!out[0]) out[0] = sub;
  out[0] = out[0].replace(/^(kelurahan|kel\.|desa|ds\.)\s+/i, '').trim();
  out[1] = out[1].replace(/^(kecamatan|kec\.)\s+/i, '').trim();
  return out.some(Boolean) ? out : null;
}

function gxGeoPost_(user, req) {
  const pts = Array.isArray(req.pts) ? req.pts.slice(0, 80) : [];
  let st = gxGeoLoad_();
  const out = {}, ask = [];
  pts.forEach(p => {
    if (!Array.isArray(p)) return;
    const lat = +p[1], lng = +p[2]; if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return;
    const code = gxGeoCode_(lat, lng); if (String(p[0]) !== code) return;      // the code must match its point
    const v = gxGeoOut_(st, code);
    if (v !== undefined) out[code] = v; else if (!ask.some(x => x.code === code)) ask.push({ code, lat, lng });
  });
  let day = gxGeoDay_();
  if (!ask.length) return gxJson_({ geo: out, left: Math.max(0, GX_GEO_DAY - day.n) });
  const got = {}; let stop = null;
  for (let i = 0; i < ask.length && i < GX_GEO_REQ; i++) {
    if (day.n >= GX_GEO_DAY) { stop = 'Kuota pencarian nama kelurahan hari ini sudah habis. Lanjut besok.'; break; }
    try { got[ask[i].code] = gxGeoAsk_(ask[i].lat, ask[i].lng); day.n++; }
    catch (e) { const m = String((e && e.message) || e); if (/too many times|OVER_QUERY_LIMIT|quota/i.test(m)) { day.n = GX_GEO_DAY; stop = 'Kuota Google Maps hari ini sudah habis. Lanjut besok.'; } else stop = m; break; }
  }
  gxProps_().setProperty('GX_GEO_DAY', JSON.stringify(day));
  if (Object.keys(got).length) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(10000)) {
      try {
        CacheService.getScriptCache().remove('GX_GEO_N');
        st = gxGeoLoad_();
        Object.keys(got).forEach(code => {
          const v = got[code];
          if (!v) { st.m[code] = ''; return; }
          st.m[code] = v.map(x => { if (!x) return ''; let i = st.n.indexOf(x); if (i < 0) { st.n.push(x); i = st.n.length - 1; } return String(i); }).join('.');
        });
        gxGeoSave_(st);
      } finally { lock.releaseLock(); }
    }
    Object.keys(got).forEach(code => { out[code] = got[code] || 0; });
  }
  return gxJson_({ geo: out, left: Math.max(0, GX_GEO_DAY - day.n), more: ask.length > Object.keys(got).length, note: stop });
}

// Run once from the editor: asks Google for one point in Jimbaran and asks you to allow the Maps access.
function gxGeoTest() {
  const lat = -8.7905, lng = 115.1599;
  Logger.log(gxGeoCode_(lat, lng) + ' → ' + JSON.stringify(gxGeoAsk_(lat, lng)));
  const st = gxGeoLoad_(); Logger.log('Tersimpan: ' + Object.keys(st.m).length + ' lokasi, ' + st.n.length + ' nama. Pencarian hari ini: ' + gxGeoDay_().n + ' dari ' + GX_GEO_DAY + '.');
}
