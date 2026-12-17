// VERSI: LIVE29 (2026-12-04)
// GlobalXtreme BI — Google Sheets data layer.
// Pushes aggregation into Google's Visualization Query API so the dashboard
// stays fast as the source sheet grows to a full year of rows.

let SHEET_ID = '16_wxt9NtC61vaww_7HIW15PNrY6E-iPQDfBbllM-jg4';

export const TABS = {
  tickets: '262501258',
  csat: '634063468',
  frt: '2105608606',
  rt: '750980381',
  dotai: '1364058646',
  human: '1567034438',
  customers: '1605668070',
};

export function setSheetUrl(url) {
  if (!url) return SHEET_ID;
  const m = String(url).match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (m) SHEET_ID = m[1];
  return SHEET_ID;
}
export function sheetId() { return SHEET_ID; }

const cache = new Map();
export function clearCache() { surveyCsatP = null; cache.clear(); setP = {}; fullP = {}; setsP = null; csvFailed = {}; csvInfo.sets = {}; csvSummary(); }

/* ---------- CSV files in Google Drive ----------
   Tickets, Customers and Work Orders are read from the CSV files in one Drive folder
   (subfolders "Tickets", "Customers", "Work Orders", or root files named by type; see
   gxcsv.js). Ticket and customer CSVs keep the column order of their sheet tab (A, B,
   C …) with one header row; files are stacked in name order. Work orders use the WO
   export layout (B WO Number, C Branch, F WO Status, H WO Created, L CID, T Priority,
   Y Date of Work). Files are cached in the browser and only downloaded again when they
   change. A dataset with no CSV files falls back to its sheet tab. */
const CSV_FOLDER = '1XPOvL9Tcqsq7JKKd76m_tKz7pNBPyv3g';
const DRIVE_API_KEY = '';
// Google sign-in (OAuth client ID). When set, users sign in with their Google account and
// the folder only needs to be shared with their emails (no public link). The API key is
// then not used for the CSV files.
const GOOGLE_CLIENT_ID = '591013784266-8p4uqdchkb4gk7gjcmfh4181g186d5fi.apps.googleusercontent.com';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const TOKEN_STORE = 'gx-google-token';
let gTok = null, gTokP = null, gClient = null;
try { const t = JSON.parse(sessionStorage.getItem(TOKEN_STORE) || 'null'); if (t && t.exp > Date.now() + 60000) gTok = t; } catch (e) {}
function loadGis() {
  if (window.google && google.accounts && google.accounts.oauth2 && google.accounts.id) return Promise.resolve();
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = res; sc.onerror = () => rej(new Error('Could not load Google sign-in')); document.head.appendChild(sc); });
}
// The sign-in popup must open from a click, so show a button first.
function googleToken(renew) {
  if (!renew && gTok && gTok.exp > Date.now() + 60000) return Promise.resolve(gTok.t);
  if (gTokP) return gTokP;
  gTokP = (async () => {
    await loadGis();
    return await new Promise((resolve, reject) => {
      const done = (t, err) => { wrap.remove(); gTokP = null; err ? reject(err) : resolve(t); };
      gClient = google.accounts.oauth2.initTokenClient({ client_id: GOOGLE_CLIENT_ID, scope: DRIVE_SCOPE, prompt: '',
        callback: r => { if (r.error || !r.access_token) { msg.textContent = 'Sign-in failed (' + (r.error || 'no token') + '). Try again.'; return; }
          gTok = { t: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 };
          try { sessionStorage.setItem(TOKEN_STORE, JSON.stringify(gTok)); } catch (e) {}
          done(gTok.t); },
        error_callback: e => { msg.textContent = e && e.type === 'popup_closed' ? 'Sign-in window closed. Try again.' : 'Sign-in could not open (' + ((e && e.type) || 'error') + ').'; } });
      const wrap = document.createElement('div');
      wrap.setAttribute('style', 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.55);padding:16px;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif');
      wrap.innerHTML = `
        <div style="background:#fff;color:#0f172a;border-radius:16px;padding:28px 24px;width:100%;max-width:380px;box-shadow:0 20px 50px rgba(0,0,0,.25)">
          <div style="font-size:18px;font-weight:600;margin-bottom:6px">CX Intelligence</div>
          <div style="font-size:14px;color:#475569;margin-bottom:18px">${renew ? 'Your Google session has expired. Sign in again to keep loading data.' : 'Sign in with your office Google account to load the ticket, customer and work order files.'}</div>
          <button type="button" data-go style="width:100%;font-size:15px;font-weight:600;padding:11px;border:0;border-radius:10px;background:#0f172a;color:#fff;cursor:pointer">Sign in with Google</button>
          <button type="button" data-skip style="margin-top:8px;width:100%;font-size:13px;padding:8px;border:0;background:none;color:#475569;cursor:pointer">Skip \u2014 use Google Sheet data</button>
          <div data-msg style="margin-top:10px;font-size:13px;color:#b91c1c;min-height:1em"></div>
        </div>`;
      const msg = wrap.querySelector('[data-msg]');
      wrap.querySelector('[data-go]').addEventListener('click', () => { msg.textContent = ''; gClient.requestAccessToken(); });
      wrap.querySelector('[data-skip]').addEventListener('click', () => done(null, new Error('Google sign-in skipped')));
      document.body.appendChild(wrap);
    });
  })();
  return gTokP;
}
export function googleSignOut() {
  if (gTok && window.google && google.accounts) try { google.accounts.oauth2.revoke(gTok.t, () => {}); } catch (e) {}
  gTok = null; try { sessionStorage.removeItem(TOKEN_STORE); } catch (e) {}
}
try { if (/[?&]logout\b/.test(location.search)) googleSignOut(); } catch (e) {}
let DRIVE_AUTH = GOOGLE_CLIENT_ID ? { token: googleToken } : { key: DRIVE_API_KEY };
/* Users without access to the Drive folder (dispatchers) read the same CSV files through the Apps Script proxy,
   so every screen plans from the same work orders. Drive API URLs are mapped to proxy actions; the answers have
   the same shape as the Drive API's. */
export function useProxyDrive() {
  if (!useProxy()) { setDrive(false); return; }
  const call = async (q, tries = 3) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${PROXY_URL}?${q}&key=${encodeURIComponent(readKey())}`);
        if (r.ok || i >= tries - 1) return r;
      } catch (e) { if (i >= tries - 1) throw e; }
      await new Promise(res => setTimeout(res, 800 * (i + 1)));
    }
  };
  const proxy = async url => {
    const ls = /[?&]q=([^&]*)/.exec(url), media = /\/files\/([^/?]+)\?alt=media/.exec(url);
    if (media) {
      const r = await call('action=csvget&id=' + encodeURIComponent(media[1]));
      const text = await r.text();
      // The proxy answers errors as JSON; file contents as plain text.
      if (/^\s*\{"error"/.test(text)) { let m = 'not allowed'; try { m = JSON.parse(text).error.message || m; } catch (e) {} return { ok: false, status: 403, text: async () => text, json: async () => ({ error: { message: m } }), statusText: m }; }
      return { ok: r.ok, status: r.status, text: async () => text };
    }
    if (ls) {
      const folder = (/'([^']+)' in parents/.exec(decodeURIComponent(ls[1])) || [])[1] || '';
      const r = await call('action=csvls&folder=' + encodeURIComponent(folder));
      const j = await r.json().catch(() => ({ error: { message: 'proxy HTTP ' + r.status } }));
      if (j.error && typeof j.error === 'string') j.error = { message: j.error === 'UNAUTHORIZED' ? 'This access key cannot read the data files.' : j.error };
      // An Apps Script proxy without the CSV actions answers something else: say so instead of showing no data.
      if (!j.error && !Array.isArray(j.files)) j.error = { message: 'The Apps Script proxy has no CSV access for users yet. Paste the new roles.gs and deploy a new version (ROLE_SETUP.md).' };
      return { ok: !j.error, status: j.error ? 400 : 200, json: async () => j };
    }
    throw new Error('Unsupported Drive request');
  };
  DRIVE_AUTH = { proxy };
  setDrive(true);
}
const SET_OF = { [TABS.tickets]: 'tickets', [TABS.customers]: 'customers', [TABS.csat]: 'csat', wo: 'wo' };
const SET_LABEL = { tickets: 'tickets', customers: 'customers', wo: 'work orders', wgm: 'WGM work orders', csat: 'CSAT' };
let CSV = null, setsP = null, setP = {}, csvFailed = {};
// Drive CSV can be switched off per user (dispatchers read the sheet through the key-checked proxy instead,
// so they need no access to the Drive folder and no Google sign-in).
let driveOn = true;
// Why the work-order CSV could not be read (null when it loaded or Drive is not used).
export function woProblem() { return CSV_FOLDER && driveOn && csvFailed.wo ? String(csvFailed.wo) : null; }
export function setDrive(on) { driveOn = !!on; csvInfo.on = !!CSV_FOLDER && driveOn; }
export const csvInfo = { on: !!CSV_FOLDER, folder: CSV_FOLDER, files: 0, rows: 0, phase: '', error: null, sets: {}, text: '' };
function csvSummary() {
  const S = Object.entries(csvInfo.sets).filter(([, v]) => v.total);
  const parts = S.map(([k, v]) => SET_LABEL[k] + ' ' + (v.done ? v.files + ' files (' + v.rows.toLocaleString('en-US') + ' rows)' : v.files + '/' + v.total + ' files, ' + v.rows.toLocaleString('en-US') + ' rows so far'));
  csvInfo.text = parts.length ? 'Drive CSV: ' + parts.join(' \u00b7 ') : '';
  const tf = S.reduce((a, [, v]) => a + v.files, 0), tt = S.reduce((a, [, v]) => a + v.total, 0);
  csvInfo.pct = tt ? tf / tt : 1; csvInfo.loading = S.some(([, v]) => !v.done);
  const t = csvInfo.sets.tickets; if (t && t.done) { csvInfo.files = t.files; csvInfo.rows = t.rows; csvInfo.phase = 'ready'; }
}
// Batch events: { name, done, total, rows, complete } after every file, or { name, error }.
const csvListeners = new Set();
export function onCsvProgress(fn) { csvListeners.add(fn); return () => csvListeners.delete(fn); }
const csvEmit = x => csvListeners.forEach(f => { try { f(x); } catch (e) {} });
const GID_OF = { tickets: TABS.tickets, customers: TABS.customers, csat: TABS.csat };
// Partial-table answers go stale after every batch; full-table answers (key ends in |F) stay.
function dropPartial(name) {
  const pre = SHEET_ID + '|' + GID_OF[name] + '|';
  [...cache.keys()].forEach(k => { if (k.startsWith(pre) && !k.endsWith('|F')) cache.delete(k); });
}
function driveSets() {
  if (!setsP) setsP = (async () => { CSV = CSV || await import('./gxcsv.js?v=2026-12-02b'); const s = await CSV.listSets(CSV_FOLDER, DRIVE_AUTH); CSV.pruneCache([].concat(s.tickets, s.customers, s.wo, s.wgm || [], s.csat, s.churn || [])); return s; })()
    .catch(e => { setsP = null; csvInfo.error = e.message; throw e; });
  return setsP;
}
// Table for one dataset, or null when the folder has no files for it. Files load one at a time:
// the default promise resolves after the first file (the table keeps growing in place);
// full = true waits for every file.
let fullP = {};
function csvSet(name, full) {
  if (!setP[name]) {
    let first, fail;
    const fp = new Promise((a, b) => { first = a; fail = b; });
    fp.catch(() => {});
    const all = (async () => {
      const sets = await driveSets(), files = sets[name];
      if (!files.length) { first(null); return null; }
      (csvInfo.updated || (csvInfo.updated = {}))[name] = Math.max(0, ...files.map(f => f.updated || 0));  // newest upload of this dataset
      csvInfo.sets[name] = { files: 0, total: files.length, rows: 0, done: false };
      csvSummary();
      csvEmit({ name, done: 0, total: files.length, rows: 0, complete: false });
      return CSV.loadSet(files, DRIVE_AUTH, null, T => {
        csvInfo.sets[name] = { files: T.done, total: T.total, rows: T.rows.length, done: T.complete };
        csvInfo.phase = 'loaded ' + T.done + '/' + T.total + ' ' + SET_LABEL[name];
        dropPartial(name); csvSummary();
        first(T);
        csvEmit({ name, done: T.done, total: T.total, rows: T.rows.length, complete: T.complete });
      });
    })();
    all.catch(e => { fail(e); if (setP[name] === fp) { delete setP[name]; delete fullP[name]; } csvInfo.error = e.message; csvEmit({ name, error: e.message }); });
    setP[name] = fp; fullP[name] = all;
  }
  return full ? fullP[name] : setP[name];
}
// Work-order CSV table, or null (no files / unreachable) so callers use ticket column AC.
// Churn Model outputs: the file list of the Drive set and a reader for one file (CSV text or JSON).
export async function churnFiles() {
  if (!CSV_FOLDER || !driveOn) return { files: [], error: 'No Drive CSV folder configured.' };
  try { const s = await driveSets(); return { files: s.churn || [] }; }
  catch (e) { return { files: [], error: e.message }; }
}
export async function driveFileText(f) { CSV = CSV || await import('./gxcsv.js?v=2026-12-02b'); return CSV.fileText(f, DRIVE_AUTH); }
export async function parseCsvText(text) { CSV = CSV || await import('./gxcsv.js?v=2026-12-02b'); return CSV.parseCSV(text); }
export async function woTable() {
  if (!CSV_FOLDER || !driveOn || csvFailed.wo) return null;
  try { return await csvSet('wo', true); } catch (e) { csvFailed.wo = e.message || 'failed'; console.warn('Work order CSV unavailable:', e.message); return null; }
}
// WGM (mass outage) work orders: their own folder, same export layout as the WWR / WCM files. Reports only;
// the IDS keeps reading the WWR / WCM files (2026-11-18).
export async function wgmQuery(tq) {
  if (!CSV_FOLDER || !driveOn || csvFailed.wgm) return null;
  let t; try { t = await csvSet('wgm', true); } catch (e) { csvFailed.wgm = e.message || 'failed'; return null; }
  if (!t) return null;
  const key = 'wgm|' + tq; if (cache.has(key)) return cache.get(key);
  stats.queries++;
  const out = CSV.runQuery(t, tq); cache.set(key, out); return out;
}
export async function woQuery(tq) {
  const t = await woTable(); if (!t) return null;
  const key = 'wo|' + tq; if (cache.has(key)) return cache.get(key);
  stats.queries++;
  const out = CSV.runQuery(t, tq); cache.set(key, out); return out;
}
export const stats = { queries: 0, bytes: 0, lastSync: null };

/* ---------- secure access via Apps Script proxy ----------
   The sheet itself stays "Restricted". Queries go through a Google Apps Script
   web app that runs as the sheet owner and only answers requests carrying a
   valid access key. The key is checked on Google's side and is never stored
   in this public code — each viewer types it once and it is kept in their own
   browser. Open the dashboard with ?logout to forget the key on this browser.
   Leave PROXY_URL empty to fall back to reading a public sheet directly. */
const PROXY_URL = 'https://script.google.com/macros/s/AKfycbweJLkjh789z2UXN9kI1qOlhfL1Lyr2UZgcNoqi2toYCqHNcqCaUeSfK13IsDukv8df/exec';
const KEY_STORE = 'gx-access-key';
const useProxy = () => /^https:\/\/script\.google\.com\//.test(PROXY_URL);

function readKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return memKey; } }
function saveKey(k) { memKey = k; try { localStorage.setItem(KEY_STORE, k); } catch (e) {} }
export function forgetKey() { memKey = ''; try { localStorage.removeItem(KEY_STORE); } catch (e) {} }
let memKey = '';
let keyPrompt = null;
try { if (/[?&]logout\b/.test(location.search)) forgetKey(); } catch (e) {}

/* Login page (LIVE28). Everyone signs in with Google; the proxy checks that the email is registered in Role management
   and answers that user's access key, which is then used for every request as before. Typing an access key is kept as
   a backup. */
const escLogin = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function loginPost(idToken) {
  let res;
  try { res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'login', idToken }) }); }
  catch (e) { throw new Error('The dashboard server did not answer. Check the connection and try again.'); }
  let out = null; try { out = JSON.parse(await res.text()); } catch (e) {}
  if (out && out.gxLogin && out.gxLogin.key) return out.gxLogin;
  const m = out && typeof out.error === 'string' ? out.error : '';
  if (!m || m === 'Bad request' || m === 'UNAUTHORIZED' || /unknown action/i.test(m)) throw new Error('Email sign-in is not switched on yet: paste roles.gs LIVE28 into the Apps Script proxy and deploy a new version. Until then, use the access key below.');
  throw new Error(m);
}
function askKey(message, bad) {
  if (keyPrompt) return keyPrompt;
  keyPrompt = new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.setAttribute('data-gx-login', '');
    wrap.setAttribute('style', 'position:fixed;inset:0;z-index:99999;overflow:auto;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:radial-gradient(1200px 600px at 15% -10%,#fff6cc 0,transparent 60%),linear-gradient(160deg,#f8fafc 0,#eef2f7 100%);font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a');
    wrap.innerHTML = `
      <div style="width:100%;max-width:400px">
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:32px 28px 26px;box-shadow:0 24px 60px rgba(15,23,42,.10)">
          <img src="gx-wordmark.png" alt="globalxtreme" style="height:22px;display:block;margin-bottom:22px" onerror="this.remove()">
          <div style="font-size:22px;font-weight:700;letter-spacing:-.01em;margin-bottom:6px">CX Intelligence</div>
          <div style="font-size:14px;line-height:1.55;color:#475569;margin-bottom:22px">Sign in with your registered email address. Your menus and role come with your account.</div>
          <div data-g style="display:flex;justify-content:center;min-height:44px"></div>
          <div data-busy style="display:none;margin-top:12px;font-size:13px;color:#475569;text-align:center">Checking your account…</div>
          <div data-msg role="alert" style="margin-top:12px;font-size:13px;line-height:1.5;color:#b91c1c;min-height:1em;text-align:center">${bad ? escLogin(message) : ''}</div>
          <div style="margin-top:18px;padding-top:14px;border-top:1px solid #eef2f7;text-align:center">
            <button type="button" data-alt style="border:0;background:none;color:#64748b;font-size:12.5px;cursor:pointer;text-decoration:underline">Use an access key instead</button>
            <form data-kf style="display:none;margin-top:12px">
              <input type="password" autocomplete="current-password" placeholder="Access key"
                style="width:100%;box-sizing:border-box;font-size:14px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;outline:none">
              <button type="submit" style="margin-top:10px;width:100%;font-size:14px;font-weight:600;padding:10px;border:0;border-radius:10px;background:#0f172a;color:#fff;cursor:pointer">Open dashboard</button>
            </form>
          </div>
        </div>
        <div style="margin-top:14px;font-size:12px;color:#94a3b8;text-align:center">No access yet? Ask the dashboard admin to add your email in Role management.</div>
      </div>`;
    const $ = q => wrap.querySelector(q), msg = $('[data-msg]'), busy = $('[data-busy]'), form = $('[data-kf]'), input = form.querySelector('input');
    const done = k => { saveKey(k); wrap.remove(); keyPrompt = null; resolve(k); };
    $('[data-alt]').addEventListener('click', () => { form.style.display = form.style.display === 'none' ? 'block' : 'none'; if (form.style.display === 'block') input.focus(); });
    form.addEventListener('submit', ev => { ev.preventDefault(); const k = input.value.trim(); if (k) done(k); });
    document.body.appendChild(wrap);
    loadGis().then(() => {
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, auto_select: false, cancel_on_tap_outside: true, ux_mode: 'popup',
        callback: async r => {
          msg.textContent = ''; busy.style.display = 'block';
          try { const u = await loginPost(r && r.credential); done(u.key); }
          catch (e) { busy.style.display = 'none'; msg.textContent = e.message; try { google.accounts.id.disableAutoSelect(); } catch (x) {} }
        } });
      google.accounts.id.renderButton($('[data-g]'), { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', logo_alignment: 'left', width: 300 });
    }).catch(() => { msg.textContent = 'Google sign-in could not load. Check the connection, or use an access key.'; form.style.display = 'block'; });
  });
  return keyPrompt;
}

async function fetchProxy(gid, tq, retry = true, tries = 0) {
  let k = readKey();
  if (!k) k = await askKey('');
  const url = `${PROXY_URL}?gid=${encodeURIComponent(gid)}&tq=${encodeURIComponent(tq)}&key=${encodeURIComponent(k)}`;
  let res;
  // Apps Script drops some large requests ("Load failed" / HTTP 5xx): retry up to 3 times with a growing pause.
  try { res = await fetch(url); } catch (e) { if (tries < 3) { await new Promise(r => setTimeout(r, 1500 * (tries + 1))); return fetchProxy(gid, tq, retry, tries + 1); } throw e; }
  if (res.status >= 500 && tries < 3) { await new Promise(r => setTimeout(r, 1500 * (tries + 1))); return fetchProxy(gid, tq, retry, tries + 1); }
  if (!res.ok) throw new Error('Data request failed (HTTP ' + res.status + ')');
  const text = await res.text();
  if (text.indexOf('"UNAUTHORIZED"') !== -1) {
    forgetKey();
    if (!retry) throw new Error('Access key rejected');
    await askKey('Your sign-in has ended. Sign in again.', true);
    return fetchProxy(gid, tq, false);
  }
  return text;
}

// full = true answers from the complete dataset (waits for every CSV file); otherwise from what has loaded so far.
export async function gviz(gid, tq, full) {
  const key = SHEET_ID + '|' + gid + '|' + tq + (full ? '|F' : '');
  if (cache.has(key)) return cache.get(key);
  const setName = SET_OF[String(gid)];
  if (CSV_FOLDER && driveOn && setName && setName !== 'wo' && !csvFailed[setName]) {
    let t = null;
    try { t = await csvSet(setName, full); }
    catch (e) { csvFailed[setName] = e.message || 'failed'; console.warn(setName + ' CSV unavailable, reading the sheet instead:', e.message); }
    if (t) {
      stats.queries++;
      const out = CSV.runQuery(t, tq);
      cache.set(key, out);
      return out;
    }
  }
  let text;
  if (useProxy()) {
    text = await fetchProxy(gid, tq);
  } else {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${gid}&tq=${encodeURIComponent(tq)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Sheet request failed (HTTP ' + res.status + ')');
    text = await res.text();
  }
  stats.queries++; stats.bytes += text.length;
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  let json;
  try { json = JSON.parse(text.slice(s, e + 1)); }
  catch (err) { throw new Error('Could not read the data response — check the Apps Script deployment.'); }
  if (json.status === 'error') {
    throw new Error((json.errors || []).map(x => x.detailed_message || x.message).join('; ') || 'Query error');
  }
  const out = {
    cols: json.table.cols.map(c => c.label || c.id),
    rows: json.table.rows.map(r => r.c.map(c => (c && c.v !== undefined ? c.v : null))),
  };
  cache.set(key, out);
  return out;
}

/* ---------- live work orders from GX One (apps-script/wo.gs) ----------
   The proxy reads the GX One API with a token kept in its Script properties and answers one snapshot for every screen.
   off: work orders come from the CSV files as before. compare: the CSV files still drive the plan and the difference is
   shown to admins. live: the snapshot drives the plan. In live mode a failed read keeps the last good snapshot; a screen
   that has none does not fall back to the (older) CSV files, so it can never bring closed work orders back. */
const WO_MODE_STORE = 'gx-wo-mode';
let woL = { mode: null, at: 0, hash: '', rows: null, counts: null, problem: null, okAt: 0 }, woLP = null;
const woModeSaved = () => { try { return localStorage.getItem(WO_MODE_STORE) || ''; } catch (e) { return ''; } };
let idsScreen = false;
export function setIdsScreen(on) { idsScreen = !!on; }   // an IDS page is open: never reach for the CSV files from it
export function woLiveInfo() { return woL; }
// fast: a screen that opens or presses Re-sync takes the snapshot the proxy has at once (wo.gs LIVE32) instead of waiting
// while the proxy reads GX One; woL.stale then tells the screen to poll again in the background.
export function woLiveGet(fast) {
  if (!woLP) woLP = (async () => {
    const k = readKey();
    if (!useProxy() || !k) { woL = { ...woL, mode: 'off' }; return woL; }
    try {
      const res = await fetch(`${PROXY_URL}?action=wo&key=${encodeURIComponent(k)}${woL.rows ? '&since=' + encodeURIComponent(woL.hash) : ''}${fast ? '&fast=1' : ''}`);
      const text = await res.text();
      let j; try { j = JSON.parse(text); } catch (e) { throw new Error('The proxy did not answer the live work orders (HTTP ' + res.status + ').'); }
      const w = j && j.wo;
      if (j && j.error === 'UNAUTHORIZED') throw new Error('Access key rejected');
      // A proxy without wo.gs answers something else: the CSV files are used as before. A screen that was live never
      // switches back because of such an answer, only when the proxy says off.
      if (!w && (woL.mode === 'live' || (!woL.mode && woModeSaved() === 'live'))) throw new Error('The proxy did not answer the live work orders.');
      const mode = w ? w.mode || 'off' : 'off';
      try { localStorage.setItem(WO_MODE_STORE, mode); } catch (e) {}
      if (mode === 'off') woL = { mode, at: 0, hash: '', rows: null, counts: null, problem: null, okAt: Date.now() };
      else {
        const rows = w.rows || (w.same && w.hash === woL.hash ? woL.rows : null);
        let last = woL.last || {};
        if (rows && woL.rows && w.hash !== woL.hash) { const c = woChanges(woL.rows, rows); last = { ...last }; ['WWR', 'WCM'].forEach(t => { if (c[t].add || c[t].done || c[t].upd) last[t] = { ...c[t], at: w.at }; }); }
        woL = rows ? { mode, last, at: w.at, since: w.since || 0, hash: w.hash, rows, counts: w.counts || null, problem: w.problem || null, okAt: Date.now(), stale: !!w.stale, readMs: w.readMs || null } : { ...woL, mode, stale: !!w.stale, problem: w.problem || 'No live work orders yet.' };
      }
    } catch (e) { woL = { ...woL, mode: woL.mode || woModeSaved() || 'off', problem: (e && e.message) || 'failed' }; }
    return woL;
  })().finally(() => { woLP = null; });
  return woLP;
}
// One customer ({ cid }) or one work order ({ no }) asked directly from GX One, for the IDS search.
export async function woLookup(q) {
  const k = readKey(); if (!useProxy() || !k) throw new Error('Not connected to the proxy.');
  const res = await fetch(`${PROXY_URL}?action=wo&key=${encodeURIComponent(k)}&${q.cid ? 'cid=' + encodeURIComponent(q.cid) : 'no=' + encodeURIComponent(q.no)}`);
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  const r = j && j.wo && j.wo.lookup;
  if (!r) throw new Error(j && j.wo && j.wo.mode === 'off' ? 'The GX One connection is off.' : 'The proxy cannot search GX One yet (update wo.gs and deploy a new version).');
  if (r.problem) throw new Error(r.problem);
  return { at: r.at, more: !!r.more, unread: r.unread || 0, rows: r.rows.map(([wo, cid, st, cr, pr, ca, so]) => ({ wo, cid, status: st, t: woTime(cr), prio: pr || '', cat: ca || so || '' })) };
}
// '2026-11-30T10:30:00+08:00' (an instant), '2026-11-30 10:30:00' or '30/11/2026 10:30' (clock time, as in the CSV files).
export function woTime(s) {
  s = String(s == null ? '' : s).trim();
  if (!s) return 0;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (iso) {
    const [, y, mo, d, h, mi, sec, z] = iso;
    if (!z) return new Date(+y, +mo - 1, +d, +(h || 0), +(mi || 0), +(sec || 0)).getTime();
    const off = /^z$/i.test(z) ? 0 : (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2));
    return Date.UTC(+y, +mo - 1, +d, +h, +mi, +(sec || 0)) - off * 60000;
  }
  const p = parseDMY(s); return p ? p.getTime() : 0;
}
// Checked Out: the technician has finished, GX One has not closed it yet. Finished for the IDS (2026-11-30).
const woState = st => st === 'Closed' || st === 'Checked Out' ? 2 : st === 'Open' ? 0 : 1;
// Date of work ('02/12/2026' or '2026-12-02') as yyyy-mm-dd, '' when there is none.
const dayOf = s => { const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; const i = String(s || '').match(/^\d{4}-\d{2}-\d{2}/); return i ? i[0] : ''; };
// Latest work order per CID from a snapshot, in the shape of loadWiredown. Cancelled ones are left out, as with the CSV.
// 2026-12-08: Rescheduled (any spelling) counts as Pending: never visited, back in H+1. Cancelled work orders are kept apart
// in cxl (by WO number) so a WO cancelled during the day stays visible, greyed, in the team list where it was.
export const woResched = st => /pending|re-?schedul/i.test(String(st || ''));
export const woCancelled = st => /^cancell?ed$/i.test(String(st || '').trim());
export function woLiveMaps(rows) {
  const out = { WWR: new Map(), WCM: new Map(), all: new Map(), fin: new Map(), cxl: new Map(), open: { WWR: new Map(), WCM: new Map() } };
  (rows || []).forEach(([wo, cid, st, cr, pr, ca, so, dw, brn, fin, , , , , , , , , , tech, techId, , mates]) => {
    const ty = wo.slice(0, 3), by = out[ty]; if (!by) return;
    out.all.set(wo, st);
    const x = { state: woState(st), wo, raw: st, t: woTime(cr), n: 1, prio: pr || '', cat: ca || '', prob: so || '', pend: woResched(st), br: brn || '', live: true, cid, fin: +fin || 0, tech: tech || '', techId: techId || '', mates: mates || '', dow: dayOf(dw) };
    if (woCancelled(st)) { out.cxl.set(wo, { ...x, state: 2, pend: false, fin: 0 }); return; }
    if (x.state === 2 && x.fin) out.fin.set(wo, x);
    // 2026-12-17: every open WO of a customer, not only the newest (two WO on one CID: the older one was lost).
    if (x.state < 2) { const o = out.open[ty], L = o.get(cid); if (L) L.push(x); else o.set(cid, [x]); }
    const e = by.get(cid);
    if (!e) { by.set(cid, x); return; }
    const n = e.n + 1;
    if (x.t > e.t || (x.t === e.t && x.state < e.state)) by.set(cid, { ...x, n }); else e.n = n;
  });
  return out;
}
// The CSV work orders with the live list on top. Live wins for every CID it lists; a CSV work order that is still open
// in the (older) file but no longer open in GX One counts as closed. A newer closed order of the CSV stays the latest.
export function woOverlay(base, rows, since = 0) {
  const L = woLiveMaps(rows), out = { ...base, src: 'api', WWR: new Map(), WCM: new Map(), fin: L.fin, cxl: L.cxl, st: L.all, open: L.open };
  ['WWR', 'WCM'].forEach(ty => {
    base[ty].forEach((w, cid) => {
      if (w.state > 1) { out[ty].set(cid, w); return; }
      const st = L.all.get(String(w.wo || '').toUpperCase());
      // Older than the live list reaches: GX One was not asked about it, so the CSV state stays.
      out[ty].set(cid, (st && st !== 'Closed' && !woCancelled(st) && st !== 'Checked Out') || (!st && w.t < since) ? w : { ...w, state: 2, pend: false, raw: st || 'Not open in GX One' });
    });
    L[ty].forEach((x, cid) => {
      const b = out[ty].get(cid);
      const sameWo = b && String(b.wo || '').toUpperCase() === x.wo;
      if (b && !sameWo && b.state === 2 && b.t > x.t && base[ty].get(cid).state === 2) return;
      out[ty].set(cid, { ...x, n: Math.max(x.n, b ? b.n : 0) });
    });
  });
  return out;
}
// What changed between two snapshots, per type: the visible proof that the live data moves.
export function woChanges(old, rows) {
  const was = new Map((old || []).map(r => [r[0], r])), out = { WWR: { add: 0, done: 0, upd: 0 }, WCM: { add: 0, done: 0, upd: 0 } };
  const fin = st => st === 'Closed' || woCancelled(st) || st === 'Checked Out';
  (rows || []).forEach(r => {
    const o = out[r[0].slice(0, 3)], w = was.get(r[0]); was.delete(r[0]); if (!o) return;
    if (!w) { if (!fin(r[2])) o.add++; } else if (fin(r[2]) && !fin(w[2])) o.done++; else if (r[2] !== w[2] || (r[10] || '') !== (w[10] || '') || r[4] !== w[4] || r[5] !== w[5] || (r[19] || '') !== (w[19] || '') || (r[20] || '') !== (w[20] || '')) o.upd++;
  });
  was.forEach(w => { const o = out[w[0].slice(0, 3)]; if (o && !fin(w[2])) o.done++; });
  return out;
}
// How the live list differs from the CSV files (compare mode; work orders created in the last 30 days).
export function woCompare(base, rows, since = 0) {
  const L = woLiveMaps(rows), r = {};
  ['WWR', 'WCM'].forEach(ty => {
    const api = new Map(), csv = new Map();
    L[ty].forEach(x => { if (x.state < 2 && x.t >= since) api.set(x.wo, x); });
    base[ty].forEach(w => { if (w.state < 2 && w.t >= since && L.all.get(String(w.wo || '').toUpperCase()) !== 'Checked Out') csv.set(String(w.wo || '').toUpperCase(), w); });
    const both = [...api.keys()].filter(k => csv.has(k));
    r[ty] = { api: api.size, csv: csv.size, both: both.length,
      onlyApi: [...api.keys()].filter(k => !csv.has(k)), onlyCsv: [...csv.keys()].filter(k => !api.has(k)),
      time: both.filter(k => { const d = Math.abs(api.get(k).t - csv.get(k).t); return d > 120000; }),
      prio: both.filter(k => String(api.get(k).prio).toLowerCase() !== String(csv.get(k).prio || '').toLowerCase().replace(/^-$/, '')),
      cat: both.filter(k => String(api.get(k).cat).toLowerCase() !== String(csv.get(k).cat || '').toLowerCase().replace(/^-$/, '')) };
  });
  return r;
}
// The map data with the newest snapshot: same customers (and the same typed arrays the map drew), new work orders.
function woApply(m, base, live) {
  const on = live.mode === 'live' && live.rows, all = on ? woOverlay(base, live.rows, live.since || 0) : base;
  const key = live.mode + '|' + live.hash + '|' + (live.rows ? 1 : 0);
  ['WWR', 'WCM'].forEach(ty => {
    const st = ty === 'WWR' ? m.wd : m.cm, info = ty === 'WWR' ? m.wdInfo : m.cmInfo;
    let hit = 0;
    for (let i = 0; i < m.count; i++) { const w = all[ty].get(String(m.cid[i]).replace(/\D/g, '')); st[i] = w ? w.state : -1; info[i] = w; if (w) hit++; }
    if (ty === 'WWR') { m.wdTotal = all.WWR.size; m.wdMatched = hit; } else { m.cmTotal = all.WCM.size; m.cmMatched = hit; }
  });
  m.woBy = { WWR: all.WWR, WCM: all.WCM };
  m.woKey = key;
  if (on) {
    m.woFin = all.fin; m.woCx = all.cxl || new Map(); m.woSt = all.st || null; m.woOpen = all.open || null;
    m.woSrc = 'api'; m.woUpdated = live.at; m.loadedAt = live.at; m.woProblem = null;
    const has = new Set(Array.from({ length: m.count }, (x, i) => String(m.cid[i]).replace(/\D/g, '')));
    m.woNoCust = { WWR: 0, WCM: 0 };
    ['WWR', 'WCM'].forEach(ty => all[ty].forEach((w, cid) => { if (w.live && w.state < 2 && !has.has(cid)) m.woNoCust[ty]++; }));
  } else if (live.mode === 'live') m.woProblem = 'Live work orders from GX One could not be read: ' + String(live.problem || 'no data').replace(/\.+$/, '') + '.';
  // Status of each work order in GX One, to check what the tracker says (live and compare).
  m.woRep = live.rows ? new Map(live.rows.map(r => [r[0], { st: r[2], rep: r[10] || '', ci: +r[21] || 0 }])) : null;
  m.woLive = { mode: live.mode, last: live.last || {}, at: live.at, problem: live.problem, counts: live.counts, diff: live.mode === 'compare' && live.rows ? woCompare(base, live.rows, Date.now() - 30 * 864e5) : null };
  return m;
}
/* ---------- IDS without any CSV (live mode, 2026-11-30) ----------
   In live mode the IDS pages and the arrivals TV are built only from the GX One work orders: coordinates, customer name,
   user ID, area, product and account status come with each work order. Nothing is read from Google Drive or the sheet.
   One point per CID. Points are only ever added while the page is open, so a point keeps its index and the drawn map
   follows the same arrays. */
const acctIdx = s => /^blocked/i.test(s) ? 1 : /terminat/i.test(s) ? 2 : !s || /^active$/i.test(s) ? 0 : -1;
export function idsFromRows(live, prev) {
  const S = (prev && prev._S) || { n: 0, ix: new Map(), pm: new Map(), bm: new Map(), products: [], branches: [],
    lat: [], lng: [], status: [], product: [], branch: [], cid: [], uid: [], name: [], area: [], variant: [], start: [], blockAt: [], endAt: [], mrc: [], wd: [], wdInfo: [], cm: [], cmInfo: [] };
  const rows = live.rows || [], none = { WWR: new Map(), WCM: new Map(), events: [] };
  const all = live.rows ? woOverlay(none, rows, live.since || 0) : { ...none, fin: new Map(), cxl: new Map() };
  const at = (list, map, key, mk) => { if (!map.has(key)) { map.set(key, list.length); list.push(mk(key, list.length)); } return map.get(key); };
  // Newest work order of a customer last, so its location and account status are the ones used.
  const noMap = { WWR: { loc: 0, st: {} }, WCM: { loc: 0, st: {} } }, best = new Map();
  rows.slice().sort((a, b) => woTime(a[3]) - woTime(b[3])).forEach(r => best.set(r[1], r));
  best.forEach((r, cid) => {
    const si = acctIdx(String(r[18] || '').trim()), ok = r[11] != null && r[12] != null && si >= 0;
    if (!ok && !S.ix.has(cid)) return;
    let i = S.ix.get(cid);
    if (i == null) {
      i = S.n; S.ix.set(cid, i);
      S.cid[i] = cid; S.start[i] = NaN; S.blockAt[i] = NaN; S.endAt[i] = NaN; S.mrc[i] = 0; S.wd[i] = -1; S.cm[i] = -1;
    }
    if (ok) { S.lat[i] = r[11]; S.lng[i] = r[12]; S.status[i] = si; }
    S.uid[i] = r[13] || S.uid[i] || ''; S.name[i] = r[14] || S.name[i] || ''; S.area[i] = r[15] || S.area[i] || ''; S.variant[i] = r[17] || '';
    S.product[i] = at(S.products, S.pm, r[16] || 'Unknown', (key, n) => ({ key, color: PRODUCT_COLORS[key] || PRODUCT_EXTRA[n % PRODUCT_EXTRA.length] }));
    S.branch[i] = at(S.branches, S.bm, String(r[8] || 'Unknown').replace(/^GlobalXtreme\s*/i, '').trim() || 'Unknown', k => k);
    if (i === S.n) S.n++;
  });
  let wdMatched = 0, cmMatched = 0;
  for (let i = 0; i < S.n; i++) {
    const w = all.WWR.get(S.cid[i]), c = all.WCM.get(S.cid[i]);
    S.wd[i] = w ? w.state : -1; S.wdInfo[i] = w; S.cm[i] = c ? c.state : -1; S.cmInfo[i] = c;
    if (w) wdMatched++; if (c) cmMatched++;
  }
  ['WWR', 'WCM'].forEach(ty => all[ty].forEach((w, cid) => {
    if (w.state > 1 || S.ix.has(cid)) return;
    const r = best.get(cid), st = String((r && r[18]) || '').trim();
    if (r && acctIdx(st) < 0) noMap[ty].st[st] = (noMap[ty].st[st] || 0) + 1; else noMap[ty].loc++;
  }));
  const m = {
    idsOnly: true, _S: S, lat: S.lat, lng: S.lng, status: S.status, product: S.product, branch: S.branch, cid: S.cid, uid: S.uid, name: S.name, area: S.area, variant: S.variant,
    start: S.start, blockAt: S.blockAt, endAt: S.endAt, mrc: S.mrc, wd: S.wd, wdInfo: S.wdInfo, cm: S.cm, cmInfo: S.cmInfo, products: S.products, branches: S.branches,
    statuses: MAP_STATUS, wdStatuses: WD_STATUS, wdTotal: all.WWR.size, wdMatched, cmTotal: all.WCM.size, cmMatched, noCoord: [], wo: { n: 0, pt: new Int32Array(0), type: new Uint8Array(0), t: new Float64Array(0) },
    woBy: { WWR: all.WWR, WCM: all.WCM }, woFin: all.fin, woCx: all.cxl || new Map(), woSt: all.st || null, woOpen: all.open || null, woNoMap: noMap, woKey: live.mode + '|' + live.hash + '|' + (live.rows ? 1 : 0),
    woRep: live.rows ? new Map(rows.map(r => [r[0], { st: r[2], rep: r[10] || '', ci: +r[21] || 0 }])) : null,
    woSrc: live.rows ? 'api' : 'none', woUpdated: live.at || 0, loadedAt: live.at || Date.now(),
    woProblem: live.rows ? null : 'Live work orders from GX One could not be read: ' + String(live.problem || 'no data').replace(/\.+$/, '') + '.',
    woLive: { mode: live.mode, last: live.last || {}, at: live.at, problem: live.problem, counts: live.counts, diff: null },
  };
  // A drawn map keeps the first object: it must see points added later.
  Object.defineProperty(m, 'count', { get: () => S.n, enumerable: false });
  return m;
}
export function woLiveOn() { return (woL.mode || woModeSaved()) === 'live'; }
// Data of the IDS pages: GX One only in live mode, the customer and work-order files otherwise.
export async function loadIds() { const live = await woLiveGet(true); return live.mode === 'live' ? idsFromRows(live) : loadMap(); }
// The period and branch lists for a screen that opens on an IDS page in live mode, where no ticket file is read.
export async function idsIndex() {
  const live = await woLiveGet(true), d = new Date(), sort = d.getFullYear() * 12 + d.getMonth() + 1, n = new Map();
  if (live.mode !== 'live') return null;
  (live.rows || []).forEach(r => { if (r[8]) n.set(r[8], (n.get(r[8]) || 0) + 1); });
  stats.lastSync = new Date();
  return { lite: true, unreadable: 0, future: 0, nowKey: sort, totalAllTime: 0,
    periods: [{ key: String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(), label: MONTHS[d.getMonth()] + ' ' + d.getFullYear(), short: MON3[d.getMonth()] + ' ' + d.getFullYear(), total: 0, sort }],
    branches: [...n.entries()].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, label: key.replace(/^GlobalXtreme\s*/, ''), value })) };
}
// New map data when the live snapshot changed, the same object when nothing changed, null when a full load is needed.
export async function woRefresh(m) {
  if (m && m.idsOnly) {
    const live = await woLiveGet();
    if (live.mode !== 'live') return null;
    if (live.mode + '|' + live.hash + '|' + (live.rows ? 1 : 0) !== m.woKey) return idsFromRows(live, m);
    m.woLive.last = live.last || {}; m.woLive.at = live.at; m.woLive.problem = live.problem; m.woLive.counts = live.counts;
    if (live.rows) { m.woUpdated = live.at; m.loadedAt = live.at; }
    return m;
  }
  if (!m || !m.woBase) return null;
  const was = m.woLive && m.woLive.mode, live = await woLiveGet();
  // Switched to or from live: the source of the plan changes, so load everything again.
  if ((was === 'live') !== (live.mode === 'live')) return null;
  const key = live.mode + '|' + live.hash + '|' + (live.rows ? 1 : 0);
  if (key === m.woKey) {
    if (m.woLive) { m.woLive.last = live.last || {}; m.woLive.at = live.at; m.woLive.problem = live.problem; }
    if (m.woSrc === 'api') { m.woUpdated = live.at; m.loadedAt = live.at; }
    return m;
  }
  return woApply({ ...m }, m.woBase, live);
}

const esc = v => String(v).replace(/'/g, "\\'");
const num = v => (typeof v === 'number' ? v : Number(v) || 0);

/* ---------- shared helpers ---------- */

export function parseDMY(s) {
  if (!s) return null;
  if (s instanceof Date) return isNaN(s) ? null : s;
  s = String(s).trim();
  const g = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})(?:,(\d{1,2}),(\d{1,2}),(\d{1,2}))?\)$/);
  if (g) return new Date(+g[1], +g[2], +g[3], +(g[4] || 0), +(g[5] || 0), +(g[6] || 0));
  // Text dates are always dd/mm/yyyy (1–2 digit day/month, / - or . separator, optional time).
  const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[\sT,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  const dt = new Date(+m[3], mo - 1, d, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return dt.getDate() === d ? dt : null;
}

// Accepts every shape a sheet cell arrives in: a real Date, a gviz date cell
// serialised as "Date(2019,0,5)", or a plain dd/mm/yyyy string.
export function parseAnyDate(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  const s = String(v).trim();
  const g = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})(?:,(\d{1,2}),(\d{1,2}),(\d{1,2}))?\)$/);
  if (g) return new Date(+g[1], +g[2], +g[3], +(g[4] || 0), +(g[5] || 0), +(g[6] || 0));
  return parseDMY(s);
}
export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const MON3 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function fmtInt(n) { return (Math.round(n) || 0).toLocaleString('en-US'); }
export function fmtRp(n) { return 'Rp ' + (Math.round(n) || 0).toLocaleString('id-ID'); }
export function fmtPct(n, d = 1) { return (n * 100).toFixed(d) + '%'; }
export function fmtDur(sec) {
  if (sec == null || !isFinite(sec)) return '—';
  const s = Math.round(sec);
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return m + 'm ' + String(r).padStart(2, '0') + 's';
  const h = Math.floor(m / 60), rm = m % 60;
  if (h < 48) return h + 'h ' + String(rm).padStart(2, '0') + 'm';
  return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
}
function median(arr) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const i = Math.floor(a.length / 2);
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
}
function pct(part, total) { return total ? part / total : 0; }

/* ---------- ticket filters ---------- */

// The sheet's Date column may arrive as text ("09/01/2026") or as a real date
// cell; the month filter must match whichever the sheet currently uses.
let ticketDateTyped = false;
// Timestamp columns that the sheet now stores as real dates reject a text
// comparison with '-', so "has a value" is tested per column type.
const typedCols = new Set();
const filled = col => typedCols.has(col) ? `${col} is not null` : `${col} is not null and ${col} <> '-'`;
async function detectTypedCols() {
  typedCols.clear();
  await Promise.all(['T', 'X', 'Z'].map(async col => {
    try { await gviz(TABS.tickets, `select count(B) where ${col} <> '-'`); }
    catch (e) { typedCols.add(col); }
  }));
}
export function ticketWhere(period, branch, extra) {
  const c = [];
  if (period && period !== 'all') {
    const [mm, yyyy] = period.split('/');
    c.push(ticketDateTyped ? `year(D) = ${+yyyy} and month(D) = ${+mm - 1}` : `D matches '^[0-9]{1,2}[/.-]0?${+mm}[/.-]${yyyy}( .*)?$'`);
  }
  if (branch && branch !== 'all') c.push(`C = '${esc(branch)}'`);
  if (extra) c.push(extra);
  return c.length ? ' where ' + c.join(' and ') : '';
}
const W = (period, branch, extra) => ticketWhere(period, branch, extra);
// Work-order CSV filters: period by Date of Work (Y), or WO Created (H) when not yet worked.
const WO_LIVE = "F <> 'Cancelled' and F <> 'Canceled'";
function woWhere(period, branch, extra) {
  const c = [];
  if (period && period !== 'all') {
    const [mm, yyyy] = period.split('/'), re = `'^[0-9]{1,2}[/.-]0?${+mm}[/.-]${yyyy}( .*)?$'`;
    c.push(`(Y matches ${re} or ((Y is null or Y = '-') and H matches ${re}))`);
  }
  if (branch && branch !== 'all') c.push(`C = '${esc(branch)}'`);
  if (extra) c.push(extra);
  return c.length ? ' where ' + c.join(' and ') : '';
}
async function woCount(where) { const r = await woQuery('select count(B)' + where); return r ? num(r.rows[0] && r.rows[0][0]) : null; }

async function count(where) {
  const r = await gviz(TABS.tickets, 'select count(B)' + where);
  return num(r.rows[0] && r.rows[0][0]);
}
async function grouped(col, where, limit) {
  const tq = `select ${col}, count(B)${where} group by ${col} order by count(B) desc` + (limit ? ` limit ${limit}` : '');
  const r = await gviz(TABS.tickets, tq);
  return r.rows.filter(x => x[0] !== null).map(x => ({ key: String(x[0]), value: num(x[1]) }));
}

/* ---------- bootstrap: available periods ---------- */

export async function loadIndex() {
  const [days, , branches, csatMonths] = await Promise.all([
    gviz(TABS.tickets, 'select D, count(B) group by D'),
    detectTypedCols(),
    gviz(TABS.tickets, 'select C, count(B) group by C order by count(B) desc'),
    // Every dataset contributes its months, so a newly uploaded month shows up in the picker
    // as soon as any one source has it (CSAT survey date, customer start/termination, WO created).
    Promise.all([
      gviz(TABS.csat, 'select year(S), month(S), count(G) group by year(S), month(S)'),
      gviz(TABS.customers, 'select year(J), month(J), count(E) group by year(J), month(J)'),
      gviz(TABS.customers, "select year(L), month(L), count(E) where G = 'Termination' group by year(L), month(L)"),
    ].map(p => Promise.resolve(p).catch(() => null))).then(rs => ({ rows: rs.flatMap(r => (r && r.rows) || []) })),
  ]);
  const byPeriod = new Map();
  ticketDateTyped = days.rows.some(([d]) => d instanceof Date || /^Date\(/.test(String(d || '')));
  const unreadable = days.rows.filter(([d]) => !parseDMY(d)).reduce((s, r) => s + num(r[1]), 0);
  const now = new Date();
  const nowKey = now.getFullYear() * 12 + now.getMonth() + 1;
  let future = 0;
  days.rows.forEach(([d, n]) => {
    const dt = parseDMY(d);
    if (!dt) return;
    const key = String(dt.getMonth() + 1).padStart(2, '0') + '/' + dt.getFullYear();
    if (dt.getFullYear() * 12 + dt.getMonth() + 1 > nowKey) future += num(n);
    byPeriod.set(key, (byPeriod.get(key) || 0) + num(n));
  });
  // Months that exist in other datasets but not (yet) in tickets still get a period.
  csatMonths.rows.forEach(([y, m]) => {
    if (y == null || m == null) return;
    const key = String(num(m) + 1).padStart(2, '0') + '/' + num(y);
    if (num(y) * 12 + num(m) + 1 <= nowKey && !byPeriod.has(key)) byPeriod.set(key, 0);
  });
  const periods = [...byPeriod.entries()]
    .map(([key, total]) => {
      const [mm, yyyy] = key.split('/');
      return { key, label: MONTHS[+mm - 1] + ' ' + yyyy, short: MON3[+mm - 1] + ' ' + yyyy, total, sort: +yyyy * 12 + +mm };
    })
    .sort((a, b) => b.sort - a.sort);
  stats.lastSync = new Date();
  return {
    periods, unreadable, future, nowKey,
    branches: branches.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), label: String(r[0]).replace(/^GlobalXtreme\s*/, ''), value: num(r[1]) })),
    totalAllTime: days.rows.reduce((s, r) => s + num(r[1]), 0),
  };
}

/* ---------- 1. tickets ---------- */

export async function loadTickets(period, branch) {
  const w = W(period, branch);
  const [total, daily, mass, type, priority, prioType, category, problem, channel, branchSplit, product] = await Promise.all([
    count(w),
    gviz(TABS.tickets, `select D, count(B)${w} group by D`),
    gviz(TABS.tickets, `select D, count(B)${W(period, branch, "Q = 'Mass-Problem'")} group by D`),
    grouped('O', w),
    grouped('G', w),
    gviz(TABS.tickets, `select G, O, count(B)${w} group by G, O`),
    grouped('P', w),
    grouped('Q', w, 15),
    grouped('R', w),
    grouped('C', w),
    grouped('H', w, 8),
  ]);
  const massBy = new Map(mass.rows.map(r => [r[0], num(r[1])]));
  const dmy = dt => String(dt.getDate()).padStart(2, '0') + '/' + String(dt.getMonth() + 1).padStart(2, '0') + '/' + dt.getFullYear();
  const series = daily.rows
    .map(([d, n]) => { const date = parseDMY(d); return { date, raw: date ? dmy(date) : String(d), value: num(n), mass: massBy.get(d) || 0 }; })
    .filter(x => x.date)
    .sort((a, b) => a.date - b.date);
  const vals = series.map(s => s.value);
  const peak = series.reduce((a, b) => (b.value > (a ? a.value : -1) ? b : a), null);
  const low = series.reduce((a, b) => (b.value < (a ? a.value : 1e9) ? b : a), null);
  const critical = priority.filter(p => /vip|highest/i.test(p.key)).reduce((s, p) => s + p.value, 0);
  const prioComplaint = {};
  prioType.rows.forEach(([g, o, n]) => {
    if (!g) return;
    prioComplaint[g] = prioComplaint[g] || { Complaint: 0, Info: 0 };
    prioComplaint[g][o === 'Complaint' ? 'Complaint' : 'Info'] += num(n);
  });
  const massTop = series.filter(s => s.mass > 0).sort((a, b) => b.mass - a.mass).slice(0, 8);
  const massBaseline = median(series.map(s => s.mass));
  return {
    total, series, peak, low,
    avgDaily: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0,
    type, priority, prioComplaint, category, problem, channel, branchSplit, product,
    critical, criticalShare: pct(critical, total),
    massTotal: series.reduce((s, x) => s + x.mass, 0), massTop, massBaseline,
  };
}

export async function loadComplaintTop(period, branch) {
  const w = W(period, branch, "O = 'Complaint'");
  const [total, category, problem] = await Promise.all([count(w), grouped('P', w, 5), grouped('Q', w, 5)]);
  return { total, category, problem };
}

/* ---------- 2. escalation ---------- */

const WO_TYPES = [
  { code: 'WCA', name: 'Activation', desc: 'New customer installation — acquisition signal' },
  { code: 'WCM', name: 'Maintenance', desc: 'Repair of the customer local network' },
  { code: 'WWR', name: 'Wiredown', desc: 'Connection cut — fiber break' },
  { code: 'WGM', name: 'Mass Outage', desc: 'Mass-outage work order code' },
];

export async function loadEscalation(period, branch) {
  const w = W(period, branch);
  const hasWO = "AC is not null and AC <> '-'";
  const sentCtso = filled('T');
  const namedCtso = "N is not null and N <> '-'";
  const [total, sent, named, wo, ...rest] = await Promise.all([
    count(w),
    count(W(period, branch, sentCtso)),
    count(W(period, branch, namedCtso)),
    count(W(period, branch, hasWO)),
    ...WO_TYPES.flatMap(t => [
      count(W(period, branch, `AC starts with '${t.code}'`)),
      count(W(period, branch, `AC starts with '${t.code}' and ${sentCtso}`)),
    ]),
  ]);
  // Reports (2026-11-18): WCA, WCM and WWR from ticket column AC; WGM from the WGM files when present. The IDS
  // work-order files (WWR / WCM folders) are daily dispatch files and are not used for reporting.
  let woN = wo, woSrc = 'tickets';
  const gi = WO_TYPES.findIndex(t => t.code === 'WGM');
  const wq = w => wgmQuery('select count(B)' + woWhere(period, branch, "B starts with 'WGM' and " + WO_LIVE + (w ? ' and ' + w : '')));
  const [gv, gvia] = await Promise.all([wq(''), wq("J is not null and J <> '-'")]);
  if (gv) {
    const v = num(gv.rows[0] && gv.rows[0][0]), via = num(gvia && gvia.rows[0] && gvia.rows[0][0]);
    woSrc = 'wgm'; woN += v - rest[gi * 2]; rest[gi * 2] = v; rest[gi * 2 + 1] = via;
  }
  const woTypes = WO_TYPES.map((t, i) => {
    const value = rest[i * 2], viaCtso = rest[i * 2 + 1];
    return { ...t, value, viaCtso, direct: value - viaCtso, share: pct(value, woN), src: woSrc === 'wgm' && t.code === 'WGM' ? 'wgm' : 'tickets' };
  });
  const [ctsoAgents, woByCategory] = await Promise.all([
    gviz(TABS.tickets, `select N, count(B)${W(period, branch, namedCtso)} group by N order by count(B) desc limit 15`),
    gviz(TABS.tickets, `select P, count(B)${W(period, branch, hasWO)} group by P order by count(B) desc limit 10`),
  ]);
  return {
    total, sent, named, unassigned: sent - named, wo: woN, woSrc,
    sentShare: pct(sent, total), namedShare: pct(named, total), woShare: pct(woN, total),
    woTypes,
    ctsoAgents: ctsoAgents.rows.map(r => ({ key: String(r[0]), value: num(r[1]) })),
    woByCategory: woByCategory.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
  };
}

/* ---------- 3. resolution & FCR ---------- */

const BUCKETS = [
  { label: '≤ 15 min', max: 15 },
  { label: '15–60 min', max: 60 },
  { label: '1–4 h', max: 240 },
  { label: '4–24 h', max: 1440 },
  { label: '> 24 h', max: Infinity },
];

export async function loadResolution(period, branch) {
  const w = W(period, branch);
  const [cso, ctso, reports, total] = await Promise.all([
    gviz(TABS.tickets, `select S, Z${W(period, branch, filled('Z'))} limit 120000`),
    gviz(TABS.tickets, `select T, X${W(period, branch, filled('T') + ' and ' + filled('X'))} limit 120000`),
    gviz(TABS.tickets, `select AE, count(B)${w} group by AE order by AE`),
    count(w),
  ]);
  const durations = rows => {
    const out = [];
    rows.forEach(([a, b]) => {
      const s = parseDMY(a), e = parseDMY(b);
      if (s && e) { const d = (e - s) / 60000; if (d >= 0 && d < 60 * 24 * 90) out.push(d); }
    });
    return out;
  };
  const csoD = durations(cso.rows), ctsoD = durations(ctso.rows);
  const bucket = arr => {
    const counts = BUCKETS.map(() => 0);
    arr.forEach(d => { for (let i = 0; i < BUCKETS.length; i++) if (d <= BUCKETS[i].max) { counts[i]++; break; } });
    let run = 0;
    return BUCKETS.map((b, i) => {
      run += counts[i];
      return { label: b.label, value: counts[i], share: pct(counts[i], arr.length), cumulative: pct(run, arr.length) };
    });
  };
  const rep = reports.rows.filter(r => r[0] !== null).map(r => ({ key: num(r[0]), value: num(r[1]) }));
  const repTotal = rep.reduce((s, r) => s + r.value, 0);
  const fcr = rep.find(r => r.key === 1);
  const heavy = rep.filter(r => r.key >= 5).reduce((s, r) => s + r.value, 0);
  return {
    total,
    csoCount: csoD.length,
    csoMedian: median(csoD), csoMean: csoD.length ? csoD.reduce((a, b) => a + b, 0) / csoD.length : null,
    csoMax: csoD.length ? Math.max(...csoD) : null,
    csoBuckets: bucket(csoD),
    ctsoCount: ctsoD.length,
    ctsoMedian: median(ctsoD), ctsoMean: ctsoD.length ? ctsoD.reduce((a, b) => a + b, 0) / ctsoD.length : null,
    ctsoBuckets: bucket(ctsoD),
    reports: rep, repTotal,
    fcr: fcr ? fcr.value : 0, fcrRate: pct(fcr ? fcr.value : 0, repTotal),
    heavy, heavyRate: pct(heavy, repTotal),
  };
}

/* ---------- 4. CSO workload ---------- */

// Agent of a ticket: CSO (M). The November 2026 export leaves CSO empty ("-") and has the agent in column L
// ("Created By MyGX App"), which is used then.
export async function loadAgents(period, branch) {
  const name = v => { const s = String(v == null ? '' : v).trim(); return s && s !== '-' ? s : ''; };
  const r = await gviz(TABS.tickets, `select M, L, O, count(B)${W(period, branch)} group by M, L, O`);
  const by = new Map(); let total = 0, fromCb = 0;
  r.rows.forEach(x => {
    const m = name(x[0]), c = name(x[1]), o = x[2], n = num(x[3]), key = m || c;
    if (!key) return;
    if (!m) fromCb += n;
    const e = by.get(key) || { key, value: 0, complaint: 0, info: 0 };
    e.value += n; if (o === 'Complaint') e.complaint += n; else e.info += n;
    by.set(key, e); total += n;
  });
  const list = [...by.values()].map(e => ({ ...e, complaintShare: pct(e.complaint, e.value) })).sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  const vals = list.map(l => l.value);
  return {
    list, total, headcount: list.length, fromCreatedBy: fromCb,
    avg: vals.length ? total / vals.length : 0,
    max: vals.length ? Math.max(...vals) : 0,
    min: vals.length ? Math.min(...vals) : 0,
  };
}

/* ---------- 5. repeat field work ----------
   Repeat contact is measured from executed field work, not reported tickets:
   how many WWR / WGM / WCM work orders a single CID required. Cancelled work
   orders (Status = "Canceled") never reached the customer, so they are dropped.
   WCA (new activation) is excluded — it is acquisition, not a repeat fault. */

export const REPEAT_WO = ['WWR', 'WCM', 'WGM'];
const WO_NAME = { WWR: 'Wiredown', WCM: 'Maintenance', WGM: 'Mass outage' };

export async function loadRepeat(period, branch) {
  const hasWo = "F is not null and AC is not null and AC <> '-'";
  const [live, killed] = await Promise.all([
    gviz(TABS.tickets, `select F, AC, AD${W(period, branch, hasWo + " and AD <> 'Canceled'")} limit 120000`),
    gviz(TABS.tickets, `select AC${W(period, branch, hasWo + " and AD = 'Canceled'")} limit 120000`),
  ]);
  const code = v => String(v || '').trim().slice(0, 3).toUpperCase();
  const byCid = new Map();
  let woTotal = 0;
  // WWR / WCM from ticket column AC; WGM from the WGM files when present (only WGM with a CID attach to a customer).
  const [gl, gk] = await Promise.all([
    wgmQuery(`select L, B${woWhere(period, branch, "B starts with 'WGM' and " + WO_LIVE)}`),
    wgmQuery(`select B${woWhere(period, branch, "B starts with 'WGM' and (F = 'Cancelled' or F = 'Canceled')")}`),
  ]);
  const fromWo = false, fromWgm = !!gl;
  let liveRows = live.rows, killedRows = killed.rows;
  if (fromWgm) {
    const cidOf = v => String(v || '').replace(/\D/g, '');
    liveRows = live.rows.filter(r => code(r[1]) !== 'WGM').concat(gl.rows.map(([l, b]) => [cidOf(l), b]).filter(r => r[0]));
    killedRows = killed.rows.filter(r => code(r[0]) !== 'WGM').concat(gk ? gk.rows : []);
  }
  liveRows.forEach(([f, ac]) => {
    const c = code(ac);
    if (!REPEAT_WO.includes(c)) return;
    woTotal++;
    const cid = String(f);
    const e = byCid.get(cid) || { cid, value: 0, WWR: 0, WCM: 0, WGM: 0 };
    e.value++; e[c]++;
    byCid.set(cid, e);
  });
  const cancelled = killedRows.filter(r => REPEAT_WO.includes(code(r[0]))).length;
  const list = [...byCid.values()]
    .map(e => ({ ...e, mix: REPEAT_WO.filter(c => e[c]).map(c => c + '×' + e[c]).join('  ') }))
    .sort((a, b) => b.value - a.value);
  const uniq = list.length;
  const multi = list.filter(x => x.value > 1).length;
  const three = list.filter(x => x.value >= 3).length;
  const five = list.filter(x => x.value >= 5).length;
  const bands = [
    { label: '1 work order', test: v => v === 1 },
    { label: '2 work orders', test: v => v === 2 },
    { label: '3–4 work orders', test: v => v >= 3 && v <= 4 },
    { label: '5+ work orders', test: v => v >= 5 },
  ].map(b => ({ label: b.label, value: list.filter(x => b.test(x.value)).length }));
  const repeatList = list.filter(x => x.value > 1);
  const repeatWo = repeatList.reduce((s, x) => s + x.value, 0);
  const byType = REPEAT_WO.map(c => ({
    code: c, name: WO_NAME[c],
    value: list.reduce((s, x) => s + x[c], 0),
    repeat: repeatList.reduce((s, x) => s + x[c], 0),
  })).filter(t => t.value);
  const mixedFault = repeatList.filter(x => REPEAT_WO.filter(c => x[c]).length > 1).length;
  return {
    uniq, multi, multiShare: pct(multi, uniq), three, threeShare: pct(three, uniq),
    five, fiveShare: pct(five, uniq),
    woTotal, cancelled, repeatWo, repeatWoShare: pct(repeatWo, woTotal),
    byType, mixedFault, fromWo, fromWgm,
    top: list.slice(0, 12), bands,
  };
}

/* ---------- 6. chat omnichannel ---------- */

const SYSTEM_RE = /dispatcher|lobby|ctso-|helpdesk|administrator|dotai|bot|queue/i;

export async function loadChat(frtSla = 5, rtSla = 2) {
  const [frt, rt, dot, human] = await Promise.all([
    gviz(TABS.frt, 'select A, B, C'),
    gviz(TABS.rt, 'select A, B, C'),
    gviz(TABS.dotai, 'select A, B'),
    gviz(TABS.human, 'select A, B'),
  ]);
  const frtMap = new Map(frt.rows.filter(r => r[0]).map(r => [String(r[0]).trim(), num(r[1])]));
  const rtMap = new Map(rt.rows.filter(r => r[0]).map(r => [String(r[0]).trim(), num(r[1])]));
  const volMap = new Map(human.rows.filter(r => r[0]).map(r => [String(r[0]).trim(), num(r[1])]));
  const names = new Set([...frtMap.keys(), ...rtMap.keys(), ...volMap.keys()]);
  const all = [...names].map(name => {
    const volume = volMap.get(name) || 0;
    const f = frtMap.has(name) ? frtMap.get(name) : null;
    const r = rtMap.has(name) ? rtMap.get(name) : null;
    return {
      name, volume, frt: f, rt: r,
      system: SYSTEM_RE.test(name),
      excessFrt: f != null ? Math.max(0, (f - frtSla * 60) / 60) * volume : 0,
      excessRt: r != null ? Math.max(0, (r - rtSla * 60) / 60) * volume : 0,
    };
  });
  const humans = all.filter(a => !a.system).sort((a, b) => b.volume - a.volume);
  const system = all.filter(a => a.system).sort((a, b) => b.volume - a.volume);
  const measured = humans.filter(h => h.frt != null && h.volume > 0);
  const volSum = measured.reduce((s, h) => s + h.volume, 0);
  const weighted = volSum ? measured.reduce((s, h) => s + h.frt * h.volume, 0) / volSum : null;
  const simple = measured.length ? measured.reduce((s, h) => s + h.frt, 0) / measured.length : null;
  const medVol = median(measured.map(h => h.volume)) || 0;
  const medFrt = median(measured.map(h => h.frt)) || 0;
  // Average (ongoing) response time — used for the volume-versus-speed scatter.
  const measuredRt = humans.filter(h => h.rt != null && h.volume > 0);
  const medVolRt = median(measuredRt.map(h => h.volume)) || 0;
  const medRt = median(measuredRt.map(h => h.rt)) || 0;
  const rtVolSum = measuredRt.reduce((s, h) => s + h.volume, 0);
  const weightedRt = rtVolSum ? measuredRt.reduce((s, h) => s + h.rt * h.volume, 0) / rtVolSum : null;
  const simpleRt = measuredRt.length ? measuredRt.reduce((s, h) => s + h.rt, 0) / measuredRt.length : null;
  const quad = q => measuredRt.filter(h =>
    (q.hiVol ? h.volume >= medVolRt : h.volume < medVolRt) && (q.slow ? h.rt >= medRt : h.rt < medRt));
  const bands = [
    { label: '< 5 min', test: s => s < 300 },
    { label: '5–10 min', test: s => s >= 300 && s < 600 },
    { label: '10–15 min', test: s => s >= 600 && s < 900 },
    { label: '15–30 min', test: s => s >= 900 && s < 1800 },
    { label: '> 30 min', test: s => s >= 1800 },
  ].map(b => {
    const v = measured.filter(h => b.test(h.frt)).length;
    return { label: b.label, value: v, share: pct(v, measured.length) };
  });
  const totalConv = num(dot.rows[0] && dot.rows[0][0]);
  const byAi = num(dot.rows[0] && dot.rows[0][1]);
  return {
    totalConv, byAi, aiShare: pct(byAi, totalConv), byHuman: totalConv - byAi,
    humans, system, measured, medVol, medFrt,
    measuredRt, medVolRt, medRt, weightedRt, simpleRt,
    weighted, simple,
    unmeasured: humans.filter(h => h.frt == null).map(h => h.name),
    bands,
    quadrants: [
      { id: 'hv-slow', label: 'High volume · Slow average RT', note: 'Highest coaching priority', members: quad({ hiVol: true, slow: true }) },
      { id: 'hv-fast', label: 'High volume · Fast average RT', note: 'Role models', members: quad({ hiVol: true, slow: false }) },
      { id: 'lv-fast', label: 'Low volume · Fast average RT', note: 'Capacity headroom', members: quad({ hiVol: false, slow: false }) },
      { id: 'lv-slow', label: 'Low volume · Slow average RT', note: 'Individual follow-up', members: quad({ hiVol: false, slow: true }) },
    ],
    excessHuman: humans.reduce((s, h) => s + h.excessFrt, 0),
    excessSystem: system.reduce((s, h) => s + h.excessRt, 0),
    topExcess: humans.filter(h => h.excessFrt > 0).sort((a, b) => b.excessFrt - a.excessFrt).slice(0, 12),
    fastest: measured.slice().sort((a, b) => a.frt - b.frt).slice(0, 5),
    slowest: measured.slice().sort((a, b) => b.frt - a.frt).slice(0, 5),
    humanVolume: humans.reduce((s, h) => s + h.volume, 0),
  };
}

/* ---------- 7. CSAT ---------- */

/* Recurring themes in low-rated CSAT comments (3★ or below), counted from the comments of the selected period.
   Keyword rules in Indonesian and English; one comment can count in more than one theme. 2026-12-09: replaces the
   fixed text that was written once and never followed the period. */
const CSAT_THEMES = [
  { key: 'resp', title: 'Slow response and chatbot loops', re: /respon|response|balas|reply|chat ?bot|\bbot\b|robot|template|otomatis|nunggu|menunggu|tunggu|waiting|\bwait|antri|antre|dioper|di oper|lempar|ulang[- ]ulang|berulang|\bcs\b|admin|operator|call ?cent|hotline|telp|telepon/i },
  { key: 'tech', title: 'Field technician delays and visits', re: /teknisi|tekhnisi|technician|engineer|kunjungan|visit|datang|dateng|jadwal|schedule|janji|\bjam\b|sore|besok|tomorrow/i },
  { key: 'bill', title: 'Billing, fees and sales promises', re: /tagih|\bbill|bayar|payment|biaya|charge|\bfee|harga|price|mahal|expensive|promo|invoice|denda|sales|marketing|kontrak|contract|berlangganan|langganan|subscription/i },
  { key: 'conn', title: 'Connection quality and outages', re: /lemot|lelet|speed|kecepatan|mbps|putus|disconnect|\bdown\b|mati|gangguan|ganguan|trouble|offline|\blos\b|ping|latency|lag|sinyal|signal|wifi|wi-fi|koneksi|connection|jaringan|network|internet|lambat|slow|redaman|kabel|cable|router|modem|ont\b/i },
  { key: 'comp', title: 'Compensation for downtime', re: /kompensasi|compensat|ganti rugi|potongan|diskon|discount|credit|kredit|restitusi|refund|dikembalikan|pengembalian/i },
  { key: 'staff', title: 'Staff attitude and resolution', re: /ramah|sopan|rude|kasar|jutek|attitude|sikap|tidak membantu|gak membantu|ga membantu|unhelpful|tidak jelas|ga jelas|gak jelas|solusi|solution|resolve|selesai|tuntas|beres/i },
];
export function csatThemes(list) {
  const L = (list || []).filter(c => c && c.text && c.text.trim());
  const out = CSAT_THEMES.map(t => ({ key: t.key, title: t.title, n: 0, ex: [] }));
  let other = 0;
  L.forEach(c => {
    let hit = false;
    CSAT_THEMES.forEach((t, i) => { if (t.re.test(c.text)) { hit = true; const o = out[i]; o.n++; if (o.ex.length < 2 && c.text.trim().length >= 12) o.ex.push(c.text.trim()); } });
    if (!hit) other++;
  });
  return { total: L.length, other, themes: out.filter(t => t.n).sort((a, b) => b.n - a.n).map(t => ({ ...t, share: pct(t.n, L.length) })) };
}

export async function loadCsat(period) {
  // 2026-12-09: comments, device and browser follow the selected month. Before, comments were the latest 400 on record
  // (then filtered, so older months showed few or none) and device / browser always counted every response.
  const [pm, py] = period === 'all' ? [] : String(period).split('/'), pw = period === 'all' ? '' : `year(S) = ${+py} and month(S) = ${+pm - 1}`;
  const [daily, device, browser, comments, surv] = await Promise.all([
    gviz(TABS.csat, 'select year(S), month(S), day(S), C, count(G) group by year(S), month(S), day(S), C'),
    gviz(TABS.csat, `select J, count(G)${pw ? ' where ' + pw : ''} group by J order by count(G) desc`),
    gviz(TABS.csat, `select K, count(G)${pw ? ' where ' + pw : ''} group by K order by count(G) desc limit 8`),
    gviz(TABS.csat, `select S, C, D, E, F where D is not null${pw ? ' and ' + pw : ''} order by S desc limit ${pw ? 3000 : 400}`),
    surveyCsat(),
  ]);
  // Survey Studio responses linked to CSAT count like sheet rows: [year, month (0-based), day, rating, 1].
  const survIn = surv.filter(x => period === 'all' || (String(x.date.getMonth() + 1).padStart(2, '0') + '/' + x.date.getFullYear()) === period);
  const dailyRows = daily.rows.concat(survIn.map(x => [x.date.getFullYear(), x.date.getMonth(), x.date.getDate(), x.rating, 1]));  // cached query objects stay untouched
  const inPeriod = (y, m) => period === 'all' || (String(m + 1).padStart(2, '0') + '/' + y) === period;
  const dist = new Map(), byDay = new Map();
  let total = 0, score = 0;
  dailyRows.forEach(([y, m, d, rating, n]) => {
    if (y == null || rating == null) return;
    if (!inPeriod(num(y), num(m))) return;
    const c = num(n), r = num(rating);
    dist.set(r, (dist.get(r) || 0) + c);
    const key = new Date(num(y), num(m), num(d)).getTime();
    const cur = byDay.get(key) || { date: new Date(key), value: 0, score: 0 };
    cur.value += c; cur.score += c * r;
    byDay.set(key, cur);
    total += c; score += c * r;
  });
  const series = [...byDay.values()].sort((a, b) => a.date - b.date)
    .map(d => ({ ...d, avg: d.value ? d.score / d.value : 0 }));
  const ratings = [5, 4, 3, 2, 1].map(r => ({
    rating: r, value: dist.get(r) || 0, share: pct(dist.get(r) || 0, total),
    label: ({ 5: 'Excellent', 4: 'Good', 3: 'Fair', 2: 'Poor', 1: 'Very poor' })[r],
  }));
  const top2 = (dist.get(5) || 0) + (dist.get(4) || 0);
  const bottom2 = (dist.get(1) || 0) + (dist.get(2) || 0);
  const cmt = comments.rows.map(([s, c, d, e, f]) => {
    const dt = s && typeof s === 'string' && s.startsWith('Date(')
      ? new Date(...s.slice(5, -1).split(',').map(Number)) : (s instanceof Date ? s : null);
    return { date: dt, rating: num(c), text: String(d || ''), who: e ? String(e) : '', extra: f ? String(f) : '' };
  }).filter(c => c.text && (period === 'all' || !c.date ||
    (String(c.date.getMonth() + 1).padStart(2, '0') + '/' + c.date.getFullYear()) === period))
    .concat(survIn.filter(x => x.text.trim()).map(x => ({ date: x.date, rating: x.rating, text: x.text, who: x.who, extra: x.extra })))
    .sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));
  return {
    total, avg: total ? score / total : 0,
    ratings, top2, top2Share: pct(top2, total), bottom2, bottom2Share: pct(bottom2, total),
    series,
    device: device.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
    browser: browser.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
    comments: cmt,
    commentShare: pct(cmt.length, total),
    survey: { n: survIn.length, forms: surveyCsatInfo.forms, error: surveyCsatInfo.error },
    detractors: cmt.filter(c => c.rating <= 3),
    themes: csatThemes(cmt.filter(c => c.rating <= 3)),
    promoters: cmt.filter(c => c.rating >= 4),
  };
}

/* ---------- 8. growth & churn ---------- */

/* Customer segment. Accounts whose Price Plan (N) contains "Intracity" are not
   retail customers: they are reported on their own page and left out of retail. */
const SEG_WHERE = {
  retail: "(N is null or not lower(N) contains 'intracity')",
  intracity: "lower(N) contains 'intracity'",
};
const segW = (seg, extra) => {
  const parts = [SEG_WHERE[seg], extra].filter(Boolean);
  return parts.length ? ' where ' + parts.join(' and ') : '';
};
const inSeg = (seg, plan) => !SEG_WHERE[seg] ? true : (seg === 'intracity') === /intracity/i.test(String(plan || ''));

export async function loadGrowth(seg = 'retail') {
  const [status, starts, terms, product, area, price] = await Promise.all([
    gviz(TABS.customers, 'select C, G, count(E)' + segW(seg) + ' group by C, G'),
    gviz(TABS.customers, 'select J, C, count(E)' + segW(seg) + ' group by J, C'),
    gviz(TABS.customers, "select year(L), month(L), C, count(E)" + segW(seg, "G = 'Termination'") + " group by year(L), month(L), C"),
    gviz(TABS.customers, "select M, count(E)" + segW(seg, "G = 'Active'") + " group by M order by count(E) desc limit 10"),
    gviz(TABS.customers, "select H, count(E)" + segW(seg, "G = 'Active'") + " group by H order by count(E) desc limit 12"),
    gviz(TABS.customers, "select N, count(E)" + segW(seg, "G = 'Active'") + " group by N order by count(E) desc limit 10"),
  ]);
  const branches = new Map();
  const statuses = new Map();
  let totalRecords = 0;
  status.rows.forEach(([b, s, n]) => {
    if (!b) return;
    const c = num(n), bk = String(b), sk = String(s || 'Unknown');
    totalRecords += c;
    statuses.set(sk, (statuses.get(sk) || 0) + c);
    const e = branches.get(bk) || { key: bk, label: bk.replace(/^GlobalXtreme\s*/, ''), total: 0, byStatus: {} };
    e.total += c; e.byStatus[sk] = (e.byStatus[sk] || 0) + c;
    branches.set(bk, e);
  });

  // month index of latest activity → 12-month window
  const monthKey = (y, m) => y * 12 + m;
  const today = new Date();
  const nowMk = monthKey(today.getFullYear(), today.getMonth());
  let maxStart = -Infinity;
  const startRows = [];
  starts.rows.forEach(([d, b, n]) => {
    const dt = parseDMY(d);
    if (!dt || !b) return;
    const mk = monthKey(dt.getFullYear(), dt.getMonth());
    if (mk <= nowMk) maxStart = Math.max(maxStart, mk);
    startRows.push({ mk, branch: String(b), n: num(n), y: dt.getFullYear(), m: dt.getMonth() });
  });
  const latest = Math.min(isFinite(maxStart) ? maxStart : nowMk, nowMk);
  const termRows = terms.rows.filter(r => r[0] != null && r[2]).map(([y, m, b, n]) => ({
    mk: monthKey(num(y), num(m)), branch: String(b), n: num(n), y: num(y), m: num(m),
  }));
  const windowStart = latest - 11;

  const monthly = new Map();
  const bump = (mk, y, m, key, n) => {
    const e = monthly.get(mk) || { mk, y, m, label: MON3[m] + " '" + String(y).slice(2), added: 0, lost: 0, byBranch: {} };
    e[key] += n;
    e.byBranch[key] = e.byBranch[key] || {};
    monthly.set(mk, e);
  };
  startRows.forEach(r => { if (r.mk >= latest - 17 && r.mk <= latest) bump(r.mk, r.y, r.m, 'added', r.n); });
  termRows.forEach(r => { if (r.mk >= latest - 17 && r.mk <= latest) bump(r.mk, r.y, r.m, 'lost', r.n); });
  // Every month (not only the 18-month window), so the period picker can show new/terminated for any month.
  const byMonth = {};
  const put = (r, k) => { const key = String(r.m + 1).padStart(2, '0') + '/' + r.y; const e = byMonth[key] || (byMonth[key] = { added: 0, lost: 0, byBranch: {} });
    e[k] += r.n; const b = e.byBranch[r.branch] || (e.byBranch[r.branch] = { added: 0, lost: 0 }); b[k] += r.n; };
  startRows.forEach(r => put(r, 'added')); termRows.forEach(r => put(r, 'lost'));
  const monthlySeries = [...monthly.values()].sort((a, b) => a.mk - b.mk).map(x => ({ ...x, net: x.added - x.lost }));

  const perBranch = [...branches.values()].map(b => {
    const added = startRows.filter(r => r.branch === b.key && r.mk >= windowStart && r.mk <= latest).reduce((s, r) => s + r.n, 0);
    const lost = termRows.filter(r => r.branch === b.key && r.mk >= windowStart && r.mk <= latest).reduce((s, r) => s + r.n, 0);
    const active = b.byStatus['Active'] || 0;
    const base = Math.max(1, active - added + lost);
    return {
      ...b, added, lost, net: added - lost, active,
      terminated: b.byStatus['Termination'] || 0,
      growthRate: added / base, churnRate: lost / base, base,
      activeShare: pct(active, b.total),
    };
  }).sort((a, b) => b.total - a.total);

  return {
    totalRecords, branches: perBranch, byMonth,
    statuses: [...statuses.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value),
    active: statuses.get('Active') || 0,
    terminated: statuses.get('Termination') || 0,
    changeOwnership: statuses.get('Change Ownership') || 0,
    added12: perBranch.reduce((s, b) => s + b.added, 0),
    lost12: perBranch.reduce((s, b) => s + b.lost, 0),
    monthlySeries,
    windowLabel: monthlySeries.length ? monthlySeries[Math.max(0, monthlySeries.length - 12)].label + ' – ' + monthlySeries[monthlySeries.length - 1].label : '',
    product: product.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
    variant: price.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
    area: area.rows.filter(r => r[0]).map(r => ({ key: String(r[0]), value: num(r[1]) })),
  };
}

// Loaded separately so a slow sheet can't hold up the growth page.
// Grouped server-side on the distinct (grace, expiry, fee, discount) combos,
// so only a few hundred rows travel instead of every blocked account.
export async function loadBlocked(seg = 'retail') {
  const r = await gviz(TABS.customers, "select K, L, O, P, count(E), A, C" + segW(seg, "G = 'Blocked'") + " group by K, L, O, P, A, C");
  const out = summariseBlocked(r.rows);
  // customers blocked for more than 3 months, grouped by holder name
  const today = new Date();
  const byName = new Map();
  let accounts = 0;
  r.rows.forEach(([grace, exp, fee, disc, cnt, name, branch]) => {
    const dt = parseAnyDate(grace) || parseAnyDate(exp);
    if (!dt || (today - dt) / 86400000 <= 90) return;
    const n = num(cnt) || 1;
    const label = String(name || '').replace(/\s+/g, ' ').trim() || '(no name)';
    const k = label.toLowerCase();
    const e = byName.get(k) || { name: label, accounts: 0, mrc: 0, since: dt, branches: new Set() };
    e.accounts += n; e.mrc += Math.max(0, rp(fee) - rp(disc)) * n;
    if (dt < e.since) e.since = dt;
    if (branch) e.branches.add(String(branch).replace(/^GlobalXtreme\s*/, ''));
    byName.set(k, e);
    accounts += n;
  });
  const list = [...byName.values()]
    .map(e => ({ ...e, branches: [...e.branches].join(', '), months: Math.floor((today - e.since) / (86400000 * 30.44)) }))
    .sort((a, b) => b.accounts - a.accounts || b.mrc - a.mrc);
  const multi = list.filter(x => x.accounts > 1);
  out.over3Customers = {
    accounts, names: list.length, list,
    multiNames: multi.length, multiAccounts: multi.reduce((s, x) => s + x.accounts, 0),
    multiMrc: multi.reduce((s, x) => s + x.mrc, 0),
  };
  return out;
}

/* Blocked accounts — the churn pipeline.
   Blocked date = end of grace period (K); falls back to expiration (L) when no
   grace was granted. MRC = Monthly Fee (O) − Discount (P), before PPN. */
const rp = v => typeof v === 'number' ? v : (+String(v || '').replace(/[^\d-]/g, '') || 0);
function summariseBlocked(rows) {
  const today = new Date();
  const DAY = 86400000;
  const buckets = [
    { key: 'Up to 1 month', test: d => d <= 30 },
    { key: '1–2 months', test: d => d > 30 && d <= 60 },
    { key: '2–3 months', test: d => d > 60 && d <= 90 },
    { key: 'More than 3 months', test: d => d > 90 },
  ].map(b => ({ ...b, value: 0, mrc: 0 }));
  const undated = { value: 0, mrc: 0 };
  const monthly = new Map();
  let total = 0, mrcTotal = 0;
  rows.forEach(([grace, exp, fee, disc, cnt]) => {
    const n = num(cnt) || 1;
    const mrc = Math.max(0, rp(fee) - rp(disc)) * n;
    total += n; mrcTotal += mrc;
    const dt = parseAnyDate(grace) || parseAnyDate(exp);
    if (!dt) { undated.value += n; undated.mrc += mrc; return; }
    const days = Math.max(0, (today - dt) / DAY);
    const b = buckets.find(x => x.test(days));
    b.value += n; b.mrc += mrc;
    const mk = dt.getFullYear() * 12 + dt.getMonth();
    const e = monthly.get(mk) || { mk, label: MON3[dt.getMonth()] + " '" + String(dt.getFullYear()).slice(2), accounts: 0, mrc: 0 };
    e.accounts += n; e.mrc += mrc;
    monthly.set(mk, e);
  });
  const nowMk = today.getFullYear() * 12 + today.getMonth();
  const all = [...monthly.values()].filter(x => x.mk <= nowMk).sort((a, b) => a.mk - b.mk);
  const series = [];
  for (let mk = nowMk - 11; mk <= nowMk; mk++) {
    const y = Math.floor(mk / 12), m = mk % 12;
    const e = monthly.get(mk) || { mk, label: MON3[m] + " '" + String(y).slice(2), accounts: 0, mrc: 0 };
    series.push({ ...e, mrcM: Math.round(e.mrc / 1e5) / 10 });
  }
  const earlier = all.filter(x => x.mk < nowMk - 11).reduce((s, x) => ({ accounts: s.accounts + x.accounts, mrc: s.mrc + x.mrc }), { accounts: 0, mrc: 0 });
  return {
    total, mrcTotal, undated, earlier, series,
    byMonth: Object.fromEntries([...monthly.values()].map(x => [x.mk, x.accounts])),
    buckets: buckets.map(({ key, value, mrc }) => ({ key, value, mrc })),
    over3: buckets[3].value, over3Mrc: buckets[3].mrc,
    recent: buckets[0].value, recentMrc: buckets[0].mrc,
  };
}

/* ---------- 9. churn quality analysis (opt-in, row level) ----------
   A termination row is only genuine churn if the customer actually left the
   network. Two cases are not churn:
     • account swap  — a live account at the SAME coordinate under the same
       name or phone: the line never stopped, only the account record changed.
     • relocation    — the same name or phone starts a new account at a
       DIFFERENT coordinate within ±RELOCATION_WINDOW days of the termination:
       the customer moved house and took the service with them.
   Formal Change Ownership records are a separate status and were never in the
   churn figure; they are reported here so the exclusion is visible. */

export const RELOCATION_WINDOW = 14;
const DAY = 86400000;

export async function runSwapAnalysis(onProgress, seg = 'retail') {
  const CHUNK = 20000;
  const rows = [];
  let scanned = 0;
  for (let offset = 0; ; offset += CHUNK) {
    const r = await gviz(TABS.customers, `select I, G, A, W, C, J, L, N, K, M, F, E limit ${CHUNK} offset ${offset}`, true);
    rows.push(...r.rows.filter(x => inSeg(seg, x[7])));
    scanned += r.rows.length;
    if (onProgress) onProgress(scanned);
    if (r.rows.length < CHUNK) break;
    if (offset > 400000) break;
  }
  const norm = v => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const phoneKey = v => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; };
  const coordKey = v => (!v || /0\.000000,\s*0\.000000/.test(v)) ? '' : String(v).trim();
  const isLive = s => /^(Active|Pending|Graced|Blocked)$/i.test(String(s || ''));

  // live accounts indexed by coordinate, and by customer identity for relocation tracing
  const liveAtCoord = new Map();
  const liveByIdentity = new Map();
  rows.forEach(([coord, status, name, phone, branch, start], idx) => {
    if (!isLive(status)) return;
    const ck = coordKey(coord);
    const rec = { idx, name: norm(name), phone: phoneKey(phone), branch: String(branch || ''), coord: ck, start: parseAnyDate(start) };
    if (ck) {
      if (!liveAtCoord.has(ck)) liveAtCoord.set(ck, []);
      liveAtCoord.get(ck).push(rec);
    }
    [rec.name && 'n:' + rec.name, rec.phone && 'p:' + rec.phone].filter(Boolean).forEach(k => {
      if (!liveByIdentity.has(k)) liveByIdentity.set(k, []);
      liveByIdentity.get(k).push(rec);
    });
  });

  let swaps = 0, relocations = 0, sameCoordDiffId = 0, invalid = 0, terminations = 0,
      changeOwnership = 0, undatedTerm = 0;
  const byBranch = new Map();
  const relocByBranch = new Map();
  const samples = [];
  const relocSamples = [];
  const realByMonth = {};
  const cls = [], nextIdx = [];
  const replacementIdx = new Set();

  rows.forEach(([coord, status, name, phone, branch, , term], idx) => {
    if (/^change\s*(of\s*)?ownership$/i.test(String(status || ''))) { changeOwnership++; return; }
    if (!/^termination$/i.test(String(status || ''))) return;
    terminations++;
    const bk = String(branch || 'Unknown');
    const nm = norm(name), ph = phoneKey(phone);
    const ck = coordKey(coord);

    // 1. account swap at the same address
    if (ck) {
      const hits = liveAtCoord.get(ck);
      const match = hits && hits.find(h => (nm && h.name === nm) || (ph && h.phone === ph));
      if (match) {
        swaps++; cls[idx] = 'swap'; nextIdx[idx] = match.idx; replacementIdx.add(match.idx);
        byBranch.set(bk, (byBranch.get(bk) || 0) + 1);
        if (samples.length < 8) samples.push({ name: String(name || ''), branch: bk.replace(/^GlobalXtreme\s*/, ''), coord: ck });
        return;
      }
    } else invalid++;

    // 2. relocation — same identity live again at a different address, dates close together
    const termDate = parseAnyDate(term);
    const pool = [];
    if (nm) pool.push(...(liveByIdentity.get('n:' + nm) || []));
    if (ph) pool.push(...(liveByIdentity.get('p:' + ph) || []));
    const moved = pool.find(h => {
      if (ck && h.coord === ck) return false;
      if (!h.coord) return false;
      if (!termDate || !h.start) return false;
      return Math.abs(h.start - termDate) <= RELOCATION_WINDOW * DAY;
    });
    if (moved) {
      relocations++; cls[idx] = 'reloc'; nextIdx[idx] = moved.idx; replacementIdx.add(moved.idx);
      relocByBranch.set(bk, (relocByBranch.get(bk) || 0) + 1);
      if (relocSamples.length < 8) relocSamples.push({
        name: String(name || ''), branch: bk.replace(/^GlobalXtreme\s*/, ''),
        from: ck || '—', to: moved.coord,
        gap: termDate && moved.start ? Math.round((moved.start - termDate) / DAY) : null,
      });
      return;
    }
    cls[idx] = 'other';
    if (!termDate) undatedTerm++;
    if (ck && liveAtCoord.get(ck)) sameCoordDiffId++;
  });

  /* 12-month cohort. Opening base is counted directly: every account started
     before the window and not terminated before it. Terminations inside the
     window are bridged to true churn: − swaps − relocations − backlog (grace
     ended before the window, so the customer was already lost earlier). New
     accounts are split into replacements (the live side of a swap or
     relocation) and reactivations (same name/phone had an account terminated
     more than RELOCATION_WINDOW days before this start). */
  const mkOf = dt => dt ? dt.getFullYear() * 12 + dt.getMonth() : null;
  const nowMk = mkOf(new Date());
  let latest = -Infinity;
  rows.forEach(r => { const m = mkOf(parseAnyDate(r[5])); if (m != null && m <= nowMk && m > latest) latest = m; });
  if (!isFinite(latest)) latest = nowMk;
  const ws = latest - 11;
  const isTerm = st => /^termination$/i.test(String(st || ''));
  const isEnded = st => isTerm(st) || /^change\s*(of\s*)?ownership$/i.test(String(st || ''));
  const termsById = new Map();
  rows.forEach(r => {
    if (!isTerm(r[1])) return;
    const dt = parseAnyDate(r[6]); if (!dt) return;
    [norm(r[2]) && 'n:' + norm(r[2]), phoneKey(r[3]) && 'p:' + phoneKey(r[3])].filter(Boolean).forEach(k => {
      if (!termsById.has(k)) termsById.set(k, []);
      termsById.get(k).push(dt);
    });
  });
  const blank = () => ({ opening: 0, added: 0, replacement: 0, reactivated: 0, terminated: 0, swaps: 0, relocations: 0, backlog: 0, churn: 0 });
  const tot = blank(), perB = new Map();
  const add = (bk, k) => {
    tot[k]++;
    const lb = bk.replace(/^GlobalXtreme\s*/, '');
    if (!perB.has(lb)) perB.set(lb, blank());
    perB.get(lb)[k]++;
  };
  rows.forEach((r, idx) => {
    const [, status, name, phone, branch, start, term, , grace] = r;
    const bk = String(branch || 'Unknown');
    const sd = parseAnyDate(start), smk = mkOf(sd);
    const td = parseAnyDate(term), tmk = mkOf(td);
    if (smk != null && smk < ws && !(isEnded(status) && (tmk == null || tmk < ws))) add(bk, 'opening');
    if (smk != null && smk >= ws && smk <= latest) {
      add(bk, 'added');
      if (replacementIdx.has(idx)) add(bk, 'replacement');
      else {
        const prev = [norm(name) && 'n:' + norm(name), phoneKey(phone) && 'p:' + phoneKey(phone)].filter(Boolean)
          .flatMap(k => termsById.get(k) || []);
        if (prev.some(p => p < sd - RELOCATION_WINDOW * DAY)) add(bk, 'reactivated');
      }
    }
    if (!isTerm(status) || tmk == null) return;
    const inWin = tmk >= ws && tmk <= latest;
    const gd = parseAnyDate(grace);
    const backlog = cls[idx] === 'other' && inWin && gd && mkOf(gd) < ws;
    if (cls[idx] === 'other' && !backlog) realByMonth[tmk] = (realByMonth[tmk] || 0) + 1;
    if (!inWin) return;
    add(bk, 'terminated');
    if (cls[idx] === 'swap') add(bk, 'swaps');
    else if (cls[idx] === 'reloc') add(bk, 'relocations');
    else if (backlog) add(bk, 'backlog');
    else add(bk, 'churn');
  });
  const cohort = {
    windowStart: ws, latest,
    startLabel: MON3[ws % 12] + ' ' + Math.floor(ws / 12),
    windowLabel: MON3[ws % 12] + " '" + String(Math.floor(ws / 12)).slice(2) + ' – ' + MON3[latest % 12] + " '" + String(Math.floor(latest / 12)).slice(2),
    total: tot,
    branches: [...perB.entries()].map(([label, v]) => ({ label, ...v })),
  };

  const realChurn = terminations - swaps - relocations;
  let early = null;
  try { early = earlyStops(rows, cls, nextIdx, new Date()); } catch (e) { early = { error: e.message }; }
  return {
    cohort, early,
    scanned: rows.length, terminations, swaps, relocations, changeOwnership, undatedTerm,
    realChurn, realByMonth,
    relocationShare: pct(relocations, terminations),
    realChurnShare: pct(realChurn, terminations),
    relocByBranch: [...relocByBranch.entries()].map(([key, value]) => ({ key: key.replace(/^GlobalXtreme\s*/, ''), value })).sort((a, b) => b.value - a.value),
    relocSamples, window: RELOCATION_WINDOW,
    swapShare: pct(swaps, terminations), sameCoordDiffId, invalid,
    byBranch: [...byBranch.entries()].map(([key, value]) => ({ key: key.replace(/^GlobalXtreme\s*/, ''), value })).sort((a, b) => b.value - a.value),
    samples,
  };
}

/* ---------- early stop: started less than 3, 6 and 12 months ago, now terminated or blocked (2026-12-01) ----------
   rows: [coordinate, status, name, phone, branch, start J, expiration L, plan N, grace K, product M, CID F, user ID E].
   cls / nextIdx: account swaps found by runSwapAnalysis (row → class, row → the live account that continues it).
   No end date is needed: an account that started less than 3 months ago and is terminated or blocked now stopped within
   3 months. Expiration says nothing about that (it lies after the end of the contract) and is not used for the length.
   Marked and left out, whatever their dates:
   • ownership  — status Change Ownership, and the account that goes on under the same CID.
   • relocation — terminated or blocked while the same customer (name, phone or CID) has an account at another place that
                  started later and is still there. When the old account has an Expiration, the new one must have started
                  by then plus RELOCATION_WINDOW days; that keeps customers who came back years later out.
   • swap       — the same customer still has an account at the same place.
   The account that continues a relocation or swap takes over the older start, so it is not a new customer.
   `ok` is false when any total does not add up. */
export const EARLY_H = [3, 6, 12];
export function addMonths(d, n) {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), last));
}
export function earlyStops(rows, cls, nextIdx, now) {
  const H = EARLY_H, W = RELOCATION_WINDOW, day0 = v => { const d = parseAnyDate(v); return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null; };
  const st = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), norm = v => st(v).toLowerCase(), phone = v => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; };
  const isTerm = s => /^termination$/i.test(s), isOwn = s => /^change\s*(of\s*)?ownership$/i.test(s), never = s => /pending|cancel/i.test(s), isBlk = s => /^blocked$/i.test(s);
  const place = v => (!v || /0\.000000,\s*0\.000000/.test(v)) ? '' : st(v), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const A = rows.map((r, i) => ({ i, status: st(r[1]), start: day0(r[5]), exp: day0(r[6]), grace: day0(r[8]), name: st(r[2]), cid: /\d/.test(st(r[10])) && !/^0+$/.test(st(r[10])) ? st(r[10]) : '', uid: st(r[11]), at: place(r[0]),
    ids: [norm(r[2]) && 'n:' + norm(r[2]), phone(r[3]) && 'p:' + phone(r[3]), /\d/.test(st(r[10])) && !/^0+$/.test(st(r[10])) && 'c:' + norm(r[10])].filter(Boolean),
    branch: st(r[4]).replace(/^GlobalXtreme\s*/i, '') || 'Unknown', pkg: pkgGroup(r[9], r[7]) }));
  // Data date: the newest start that is not in the future. Later days are not in the data yet.
  let asOf = null; A.forEach(a => { if (a.start && a.start <= today && !never(a.status) && (!asOf || a.start > asOf)) asOf = a.start; });
  if (!asOf) return { ok: true, empty: true };
  // The same account listed twice: same CID, status and start. Same CID and start, but running and terminated: reported.
  const dupe = new Set(), seen = new Set(), mixed = new Map(), ownCid = new Set();
  A.forEach(a => {
    if (isOwn(a.status) && a.cid) ownCid.add(norm(a.cid));
    if (!a.cid) return;
    const d = a.start ? a.start.getTime() : '', k = [norm(a.cid), norm(a.status), d].join('|'), q = norm(a.cid) + '|' + d;
    if (seen.has(k)) dupe.add(a.i); else seen.add(k);
    if (!isOwn(a.status) && !never(a.status)) { const v = mixed.get(q); mixed.set(q, v === undefined || v === isTerm(a.status) ? isTerm(a.status) : 'mixed'); }
  });
  const mark = [], next = new Map(), by = new Map();
  A.forEach(a => { if (dupe.has(a.i)) return; if (isOwn(a.status) || (ownCid.has(norm(a.cid)) && a.cid)) { mark[a.i] = 'ownership'; return; } if (a.start && a.start <= asOf && !/cancel/i.test(a.status)) a.ids.forEach(k => { if (!by.has(k)) by.set(k, []); by.get(k).push(a); }); });
  A.forEach(a => {
    if (dupe.has(a.i) || mark[a.i] || !(isTerm(a.status) || isBlk(a.status))) return;
    if (isTerm(a.status) && cls[a.i] === 'swap' && nextIdx[a.i] != null) { mark[a.i] = 'swap'; next.set(a.i, nextIdx[a.i]); return; }
    if (!a.start || a.start > asOf) return;
    const till = [a.exp, a.grace].filter(Boolean).reduce((x, y) => !x || y > x ? y : x, null), max = till && till >= a.start ? till.getTime() + W * DAY : Infinity;
    const c = [...new Set(a.ids.flatMap(k => by.get(k) || []))].filter(b => b.i !== a.i && b.start > a.start && b.start.getTime() <= max && !isTerm(b.status) && !(isBlk(a.status) && isBlk(b.status)))
      .sort((x, y) => x.start - y.start || x.i - y.i);
    const moved = c.find(b => b.at && a.at && b.at !== a.at), same = c.find(b => b.at && b.at === a.at), hit = moved || same;
    if (hit) { mark[a.i] = hit === moved ? 'relocation' : 'swap'; next.set(a.i, hit.i); }
  });
  // The start a continuing account takes over (an account that ended long before it started passes nothing on).
  const from = new Map(), since = new Map();
  next.forEach((to, i) => { if (!from.has(to)) from.set(to, []); from.get(to).push(i); });
  const startOf = (i, path) => {
    if (since.has(i)) return since.get(i);
    const a = A[i]; let s = a.start; if (path.has(i)) return s; path.add(i);
    (from.get(i) || []).forEach(p => { const b = A[p], till = [b.exp, b.grace].filter(Boolean).reduce((x, y) => !x || y > x ? y : x, null); if (!s || !b.start || (till && till >= b.start && s.getTime() > till.getTime() + W * DAY)) return; const t = startOf(p, path); if (t && t < s) s = t; });
    path.delete(i); since.set(i, s); return s;
  };
  // Window of a start: 0 = less than 3 months ago, 1 = 3 to 6, 2 = 6 to 12, 3 = 12 months or longer ago.
  const win = s => { for (let k = 0; k < H.length; k++) if (addMonths(s, H[k]) > asOf) return k; return H.length; };
  const mk = d => d.getFullYear() * 12 + d.getMonth(), lab = m => MON3[m % 12] + " '" + String(Math.floor(m / 12)).slice(2);
  const cell = () => ({ n: 0, term: 0, blk: 0 }), four = () => [cell(), cell(), cell(), cell()], put = (c, a) => { c.n++; if (isTerm(a.status)) c.term++; else if (isBlk(a.status)) c.blk++; };
  const all = four(), B = new Map(), K = new Map(), M = new Map(), at = (X, k, f) => { if (!X.has(k)) X.set(k, f()); return X.get(k); };
  const marks = { ownership: [0, 0, 0, 0], relocation: [0, 0, 0, 0], swap: [0, 0, 0, 0] }, ignored = [], stopped = [];
  const rec = { records: rows.length, duplicate: 0, ownership: 0, relocation: 0, swap: 0, notStarted: 0, noStart: 0, future: 0, counted: 0 };
  let kept = 0, noStartStop = 0;
  A.forEach(a => {
    if (dupe.has(a.i)) { rec.duplicate++; return; }
    if (mark[a.i]) {
      rec[mark[a.i]]++;
      if (a.start && a.start <= asOf) { const w = win(a.start); marks[mark[a.i]][w]++; const t = next.has(a.i) ? A[next.get(a.i)] : null; if (w < 3) ignored.push({ cid: a.cid, uid: a.uid, name: a.name, branch: a.branch, status: a.status, start: a.start, w, why: mark[a.i], to: t ? t.cid : '', toStart: t ? t.start : null, toStatus: t ? t.status : '' }); }
      return;
    }
    if (never(a.status)) { rec.notStarted++; return; }
    if (!a.start) { rec.noStart++; if (isTerm(a.status) || isBlk(a.status)) noStartStop++; return; }
    if (a.start > asOf) { rec.future++; return; }
    rec.counted++;
    const s = startOf(a.i, new Set()), w = win(s); if (s < a.start) kept++;
    put(all[w], a); put(at(B, a.branch, four)[w], a); put(at(K, a.pkg, four)[w], a);
    if (w < 3) { put(at(M, mk(s), cell), a); if (isTerm(a.status) || isBlk(a.status)) stopped.push({ cid: a.cid, uid: a.uid, name: a.name, branch: a.branch, pkg: a.pkg, status: a.status, start: s, w }); }
  });
  const upTo = (z, k) => z.slice(0, k + 1).reduce((x, c) => ({ n: x.n + c.n, term: x.term + c.term, blk: x.blk + c.blk }), cell()), fin = c => ({ ...c, stop: c.term + c.blk, rate: c.n ? (c.term + c.blk) / c.n : null });
  const wins = z => H.map((x, k) => fin(upTo(z, k))), from12 = mk(addMonths(asOf, -12)), months = [];
  for (let m = from12; m <= mk(asOf); m++) if (M.has(m) || m > from12) months.push({ mk: m, label: lab(m), ...fin(M.get(m) || cell()) });
  const rowsOf = X => [...X.entries()].map(([label, z]) => ({ label, win: wins(z) })).filter(x => x.win[2].n).sort((x, y) => y.win[2].stop - x.win[2].stop || y.win[2].n - x.win[2].n);
  const cum = wins(all), branches = rowsOf(B), packages = rowsOf(K), order = (x, y) => y.start - x.start || String(x.cid).localeCompare(String(y.cid)), sum = (L, f) => L.reduce((x, y) => x + f(y), 0);
  const ok = rec.records === rec.duplicate + rec.ownership + rec.relocation + rec.swap + rec.notStarted + rec.noStart + rec.future + rec.counted && sum(all, c => c.n) === rec.counted
    && [0, 1, 2].every(k => ['n', 'term', 'blk'].every(f => sum(branches, x => x.win[k][f]) === cum[k][f] && sum(packages, x => x.win[k][f]) === cum[k][f]))
    && ['n', 'term', 'blk'].every(f => sum(months, x => x[f]) === cum[2][f]) && stopped.length === cum[2].stop && ignored.length === sum(Object.values(marks), z => z[0] + z[1] + z[2]);
  return { ok, asOf, h: H, win: cum, from: H.map(h => { const d = addMonths(asOf, -h); while (!(addMonths(d, h) > asOf)) d.setDate(d.getDate() + 1); return d; }), part: all.slice(0, 3).map(fin), months, branches, packages,
    marks: Object.fromEntries(Object.entries(marks).map(([k, z]) => [k, H.map((x, q) => z.slice(0, q + 1).reduce((a, b) => a + b, 0))])), rec, kept, noStartStop,
    conflicts: [...mixed.values()].filter(v => v === 'mixed').length, stopped: stopped.sort(order), ignored: ignored.sort(order) };
}

/* ---------- period comparison ----------
   Week = last 7 complete days vs the 7 before. Month and year compare the same
   calendar days (month-to-date, year-to-date) so a partial month is never set
   against a full one. Today is excluded because it is still being logged. */
export async function loadTrends(branch) {
  const [daily, mass, wo, csat, surv] = await Promise.all([
    gviz(TABS.tickets, `select D, O, count(B)${W('all', branch)} group by D, O`),
    gviz(TABS.tickets, `select D, count(B)${W('all', branch, "Q = 'Mass-Problem'")} group by D`),
    gviz(TABS.tickets, `select D, count(B)${W('all', branch, "AC is not null and AC <> '-'")} group by D`),
    gviz(TABS.csat, 'select year(S), month(S), day(S), C, count(G) group by year(S), month(S), day(S), C'),
    surveyCsat(),
  ]);
  const csatRows = csat.rows.concat(surv.map(x => [x.date.getFullYear(), x.date.getMonth(), x.date.getDate(), x.rating, 1]));
  const F = ['tickets', 'complaints', 'mass', 'wo', 'csatN', 'csatTop2', 'csatScore'];
  const day = new Map();
  const at = k => { let e = day.get(k); if (!e) { e = {}; F.forEach(f => { e[f] = 0; }); day.set(k, e); } return e; };
  const dk = v => { const d = parseDMY(v); return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() : null; };
  daily.rows.forEach(([d, o, n]) => { const k = dk(d); if (k == null) return; const e = at(k); e.tickets += num(n); if (o === 'Complaint') e.complaints += num(n); });
  mass.rows.forEach(([d, n]) => { const k = dk(d); if (k != null) at(k).mass += num(n); });
  wo.rows.forEach(([d, n]) => { const k = dk(d); if (k != null) at(k).wo += num(n); });
  csatRows.forEach(([y, m, d, r, n]) => {
    if (y == null || r == null) return;
    const e = at(new Date(num(y), num(m), num(d)).getTime()), c = num(n);
    e.csatN += c; e.csatScore += c * num(r); if (num(r) >= 4) e.csatTop2 += c;
  });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tDays = [...day.entries()].filter(([k, e]) => e.tickets && k < today.getTime()).map(([k]) => k);
  if (!tDays.length) return { empty: true };
  const first = Math.min(...tDays);
  const ref = new Date(Math.max(...tDays));
  const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
  const clamp = (yy, mm, dd) => new Date(yy, mm, Math.min(dd, new Date(yy, mm + 1, 0).getDate()));
  const win = (from, to) => {
    const s = { from, to, covered: from.getTime() >= first };
    F.forEach(f => { s[f] = 0; });
    day.forEach((e, k) => { if (k >= from.getTime() && k <= to.getTime()) F.forEach(f => { s[f] += e[f]; }); });
    return s;
  };
  return {
    ref, first: new Date(first),
    week: win(new Date(y, m, d - 6), ref), prevWeek: win(new Date(y, m, d - 13), new Date(y, m, d - 7)),
    mtd: win(new Date(y, m, 1), ref), prevMtd: win(new Date(y, m - 1, 1), clamp(y, m - 1, d)), lyMtd: win(new Date(y - 1, m, 1), clamp(y - 1, m, d)),
    ytd: win(new Date(y, 0, 1), ref), lyYtd: win(new Date(y - 1, 0, 1), clamp(y - 1, m, d)),
  };
}

/* ---------- customer map ----------
   Coordinates (I) are "lat, lng" text. Only Active, Blocked and Terminated
   accounts are plotted; other statuses are transitional. Rows are pulled in
   parallel 20k chunks to keep each gviz response small. */
export const MAP_STATUS = [
  { key: 'Active', color: '#2E7D4F' },
  { key: 'Blocked', color: '#D09A1C' },
  { key: 'Terminated', color: '#B23A2E' },
];
const PRODUCT_COLORS = { 'Lite': '#2F5D8A', 'Lite+': '#7A5AA6', 'Signature': '#C2410C', 'Dedicated Internet Access': '#1F1F1D', 'Intracity': '#138A8A' };
const PRODUCT_EXTRA = ['#8A6D3B', '#5F7F2E', '#A03E6E', '#6B6B66'];

export async function loadMap() {
  const where = " where G = 'Active' or G = 'Blocked' or G = 'Termination' or G = 'Termination in Progress'";
  const STEP = 20000;
  const get = k => gviz(TABS.customers, `select F, G, I, M, C, E, A, H, N, J, K, L, O, P${where} limit ${STEP} offset ${k * STEP}`, true).then(r => r.rows);
  const wdP = loadWiredown(), liveP = woLiveGet();
  const chunks = [];
  for (let k = 0; k < 6; k += 2) chunks.push(...await Promise.all([k, k + 1].map(get)));
  for (let k = chunks.length; chunks[k - 1].length === STEP; k++) chunks.push(await get(k));
  const rows = chunks.flat();
  const stIdx = g => g === 'Active' ? 0 : g === 'Blocked' ? 1 : 2;
  const prodMap = new Map(), brMap = new Map();
  const idx = (map, v) => { if (!map.has(v)) map.set(v, map.size); return map.get(v); };
  const n = rows.length;
  const lat = new Float64Array(n), lng = new Float64Array(n), st = new Uint8Array(n), pr = new Uint16Array(n), br = new Uint16Array(n), cid = new Array(n), uid = new Array(n), name = new Array(n), area = new Array(n), variant = new Array(n);
  const start = new Float64Array(n), blockAt = new Float64Array(n), endAt = new Float64Array(n), mrc = new Float64Array(n);
  const ms = v => { const d = parseAnyDate(v) || parseDMY(v); return d ? d.getTime() : NaN; };
  const noCoord = [];
  let j = 0;
  rows.forEach(([f, g, coord, m, c, u, nm, ar, va, sj, gk, el, fo, dp]) => {
    const p = idx(prodMap, String(m || 'Unknown').trim() || 'Unknown');
    const b = idx(brMap, String(c || 'Unknown').replace(/^GlobalXtreme\s*/i, '').trim() || 'Unknown');
    const sIx = stIdx(String(g));
    const mm = String(coord || '').match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
    let a = mm ? parseFloat(mm[1]) : NaN, o = mm ? parseFloat(mm[2]) : NaN;
    if (Math.abs(a) > 20 && Math.abs(o) <= 20) { const t = a; a = o; o = t; }
    if (!(a > -12 && a < 7 && o > 94 && o < 142)) { noCoord.push([sIx, p, b]); return; }
    lat[j] = a; lng[j] = o; st[j] = sIx; pr[j] = p; br[j] = b; cid[j] = f; uid[j] = u; name[j] = nm; area[j] = ar; variant[j] = va;
    start[j] = ms(sj); endAt[j] = ms(el); const bk = ms(gk); blockAt[j] = isNaN(bk) ? endAt[j] : bk; mrc[j] = Math.max(0, rp(fo) - rp(dp)); j++;
  });
  // Latest non-cancelled WWR work order per CID → 0 open, 1 in progress, 2 closed.
  // Same for WCM (maintenance) → cm / cmInfo.
  const woAll = await wdP.catch(e => ({ WWR: new Map(), WCM: new Map(), failed: (e && e.message) || 'failed' }));
  const wdBy = woAll.WWR, cmBy = woAll.WCM;
  const wd = new Int8Array(j).fill(-1), wdInfo = new Array(j), cm = new Int8Array(j).fill(-1), cmInfo = new Array(j);
  let wdMatched = 0, cmMatched = 0;
  for (let i = 0; i < j; i++) {
    const k = String(cid[i]).replace(/\D/g, '');
    const w = wdBy.get(k); if (w) { wd[i] = w.state; wdInfo[i] = w; wdMatched++; }
    const c = cmBy.get(k); if (c) { cm[i] = c.state; cmInfo[i] = c; cmMatched++; }
  }
  // Every WWR / WCM work order with its date, tied to a plotted point (for period counts by area).
  const ptOf = new Map(); for (let i = 0; i < j; i++) ptOf.set(String(cid[i]).replace(/\D/g, ''), i);
  const evs = (woAll.events || []).filter(e => ptOf.has(e[0]));
  const wo = { n: evs.length, pt: Int32Array.from(evs, e => ptOf.get(e[0])), type: Uint8Array.from(evs, e => e[1]), t: Float64Array.from(evs, e => e[2]) };
  const products = [...prodMap.keys()].map((key, i) => ({ key, color: PRODUCT_COLORS[key] || PRODUCT_EXTRA[i % PRODUCT_EXTRA.length] }));
  const live = await liveP;
  return woApply({
    woBase: { WWR: wdBy, WCM: cmBy },
    loadedAt: Date.now(), woSrc: woAll.src === 'wo' ? 'csv' : 'sheet', woProblem: woProblem() || (woAll.failed ? 'Work orders could not be read: ' + woAll.failed : null),
    start: start.subarray(0, j), blockAt: blockAt.subarray(0, j), endAt: endAt.subarray(0, j), mrc: mrc.subarray(0, j), wo,
    count: j, lat: lat.subarray(0, j), lng: lng.subarray(0, j), status: st.subarray(0, j), product: pr.subarray(0, j), branch: br.subarray(0, j), cid: cid.slice(0, j), uid: uid.slice(0, j), name: name.slice(0, j), area: area.slice(0, j), variant: variant.slice(0, j),
    wd, wdInfo, wdStatuses: WD_STATUS, wdTotal: wdBy.size, wdMatched, cm, cmInfo, cmTotal: cmBy.size, cmMatched,
    woBy: { WWR: wdBy, WCM: cmBy }, woUpdated: woAll.src === 'wo' && csvInfo.updated ? csvInfo.updated.wo || 0 : 0,
    noCoord, products, branches: [...brMap.keys()], statuses: MAP_STATUS,
  }, { WWR: wdBy, WCM: cmBy }, live);
}

export async function loadCustomerDetail(cid) {
  // Live: the customer of a work order, as GX One has it. The CSV is not read.
  if (woLiveOn()) {
    const k = String(cid).replace(/\D/g, ''), L = (woL.rows || []).filter(r => r[1] === k).sort((a, b) => woTime(b[3]) - woTime(a[3]))[0];
    if (L) return { name: L[14], area: L[15], variant: L[17], start: '', expiry: '', status: L[18] || 'Active', branch: L[8], coord: L[11] != null ? L[11] + ', ' + L[12] : '', uid: L[13], product: L[16] };
    if (idsScreen) return null;
  }
  const r = await gviz(TABS.customers, `select A, H, N, J, L, G, C, I, E, M where F = ${Number(cid)} limit 1`);
  const x = r.rows[0];
  return x ? { name: x[0], area: x[1], variant: x[2], start: x[3], expiry: x[4], status: x[5], branch: x[6], coord: x[7] || '', uid: x[8] || '', product: x[9] || '' } : null;
}

/* Look up one account by CID or UID, for accounts the map could not plot. */
export async function findCustomer(q) {
  const s = String(q).trim().replace(/'/g, '');
  const w = /^\d+$/.test(s) ? `F = ${s}` : `lower(E) = '${s.toLowerCase()}'`;
  const r = await gviz(TABS.customers, `select A, F, E, G, I where ${w} limit 1`);
  const x = r.rows[0];
  return x ? { name: x[0], cid: x[1], uid: x[2], status: x[3], coord: x[4] } : null;
}

export const WD_STATUS = [
  { key: 'Open', color: '#D9480F' },
  { key: 'In progress', color: '#1C64B4' },
  { key: 'Closed', color: '#6B6B66' },
];
async function loadWiredown() {
  if (await woTable()) return loadWiredownCsv();
  const r = await gviz(TABS.tickets, "select F, AC, AD, D, G, P, Q, C where (AC starts with 'WWR' or AC starts with 'WCM') and AD <> 'Canceled' and F is not null limit 240000");
  const state = s => { const v = String(s || '').toLowerCase(); return /closed/.test(v) ? 2 : /progress/.test(v) ? 1 : 0; };
  const out = { WWR: new Map(), WCM: new Map(), events: [] };
  r.rows.forEach(([f, wo, st, dt, pr, ca, pb, brn]) => {
    const k = String(f).replace(/\D/g, ''); if (!k) return;
    const ty = String(wo || '').slice(0, 3).toUpperCase(), by = out[ty]; if (!by) return;
    const t = (parseDMY(dt) || new Date(0)).getTime(), s = state(st), pend = /pending|re-?schedul/i.test(String(st || ''));
    out.events.push([k, ty === 'WWR' ? 0 : 1, t]);
    const e = by.get(k);
    // prio / cat / prob: ticket priority (G), category (P) and problem (Q) of that work order, for the dispatch planner.
    // pend: status Pending = rescheduled by dispatch; br: branch of the work order (C), for orders whose customer is not on the map.
    if (!e) { by.set(k, { state: s, wo, raw: st, t, n: 1, prio: pr || '', cat: ca || '', prob: pb || '', pend, br: brn || '' }); return; }
    e.n++;
    if (t > e.t || (t === e.t && s < e.state)) Object.assign(e, { state: s, wo, raw: st, t, prio: pr || '', cat: ca || '', prob: pb || '', pend, br: brn || '' });
  });
  return out;
}

// Same shape as loadWiredown, from the work-order CSV files. t = WO Created (H) for
// aging; events use Date of Work (Y), falling back to WO Created.
async function loadWiredownCsv() {
  const r = await woQuery("select L, B, F, H, T, R, S, Y, C where (B starts with 'WWR' or B starts with 'WCM') and " + WO_LIVE + " and L is not null");
  const state = s => { const v = String(s || '').toLowerCase(); return /closed/.test(v) ? 2 : /progress|started|checked|pending|schedul/.test(v) ? 1 : 0; };
  const out = { WWR: new Map(), WCM: new Map(), events: [], src: 'wo' };
  r.rows.forEach(([l, wo, st, cr, pr, an, so, dw, brn]) => {
    const k = String(l).replace(/\D/g, ''); if (!k) return;
    const ty = String(wo || '').slice(0, 3).toUpperCase(), by = out[ty]; if (!by) return;
    const t = (parseDMY(cr) || new Date(0)).getTime(), s = state(st), pend = /pending|re-?schedul/i.test(String(st || ''));
    const ev = parseDMY(dw); out.events.push([k, ty === 'WWR' ? 0 : 1, ev ? ev.getTime() : t]);
    const e = by.get(k);
    if (!e) { by.set(k, { state: s, wo, raw: st, t, n: 1, prio: pr || '', cat: an || '', prob: so || '', pend, br: brn || '' }); return; }
    e.n++;
    if (t > e.t || (t === e.t && s < e.state)) Object.assign(e, { state: s, wo, raw: st, t, prio: pr || '', cat: an || '', prob: so || '', pend, br: brn || '' });
  });
  return out;
}

/* Work orders for one day with a technician column, for travel-time analysis. */
export async function loadFieldWOs(day, techCol) {
  const col = String(techCol).trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!col) return [];
  const p = n => String(n).padStart(2, '0');
  const dmy = p(day.getDate()) + '/' + p(day.getMonth() + 1) + '/' + day.getFullYear();
  const ymd = (x) => x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate());
  const sel = `select D, F, AC, AD, ${col} where AC is not null and AC <> '-' and AD <> 'Canceled' and ${col} is not null and `;
  let r;
  try { r = await gviz(TABS.tickets, sel + `D contains '${dmy}'`); }
  catch (e) { r = await gviz(TABS.tickets, sel + `D >= date '${ymd(day)}' and D < date '${ymd(new Date(day.getTime() + 86400e3))}'`); }
  return r.rows.map(([dt, cid, wo, st, tech]) => {
    const t = parseDMY(dt);
    return { wo, type: String(wo).slice(0, 3), cid, status: st, tech, dispatch: t ? t.getTime() : day.getTime() };
  });
}


/* ---------- executive summary ---------- */

const blankCol = col => typedCols.has(col) ? `${col} is null` : `(${col} is null or ${col} = '-')`;

// Ticket routing: resolved by CSO (no CTSO, no WO), work order straight from CSO, escalated to CTSO (± WO).
export async function loadFlow(period, branch) {
  const ctso = filled('T'), noCtso = blankCol('T'), wo = "AC is not null and AC <> '-'", noWo = "(AC is null or AC = '-')";
  const [total, sent, cso, direct, viaCtso] = await Promise.all([
    count(W(period, branch)),
    count(W(period, branch, ctso)),
    count(W(period, branch, noCtso + ' and ' + noWo)),
    count(W(period, branch, noCtso + ' and ' + wo)),
    count(W(period, branch, ctso + ' and ' + wo)),
  ]);
  return { total, sent, cso, direct, viaCtso, ctsoClosed: sent - viaCtso, woFromTickets: direct + viaCtso };
}

export async function loadInquiryTop(period, branch) {
  const w = W(period, branch, "O <> 'Complaint'");
  const [total, category, problem] = await Promise.all([count(w), grouped('P', w, 5), grouped('Q', w, 5)]);
  return { total, category, problem };
}

// Blocked-account payments handled by CS: reactivation / post-payment confirmation tickets.
export async function loadCollected(period, branch) {
  const w = W(period, branch, "(lower(Q) contains 'reactivat' or lower(Q) contains 'post payment' or lower(Q) contains 'payment confirm')");
  const [total, byProblem, cids] = await Promise.all([count(w), grouped('Q', w, 6), gviz(TABS.tickets, 'select F, count(B)' + w + ' group by F')]);
  return { total, byProblem, accounts: cids.rows.filter(r => r[0] != null).length };
}

// CIDs with more than one field work order (WCA excluded) in the 30 days up to the latest work order.
export async function loadRepeat30(branch) {
  const code = v => String(v || '').trim().slice(0, 3).toUpperCase();
  const cidOf = v => String(v || '').replace(/\D/g, '');
  // Reports (2026-11-18): WWR / WCM from ticket column AC (the ticket date, category and problem); WGM from the WGM
  // files when present, only those with a CID. The IDS work-order files are not used here.
  const fromWo = false, items = new Map();
  const bw = branch && branch !== 'all' ? ` and C = '${esc(branch)}'` : '';
  const g = await wgmQuery(`select L, B, H, Y, R, S where B starts with 'WGM' and ${WO_LIVE} and L is not null and L <> '-'${bw}`);
  (g ? g.rows : []).forEach(([l, b, h, y, cat, prob]) => {
    const wo = String(b || '').trim(); if (!wo || !cidOf(l)) return;
    items.set(wo, { cid: cidOf(l), wo, code: 'WGM', date: parseAnyDate(y) || parseAnyDate(h), cat: String(cat || '').trim(), prob: String(prob || '').trim() });
  });
  const t = await gviz(TABS.tickets, `select F, AC, D, P, Q${W('all', branch, "F is not null and AC is not null and AC <> '-' and AD <> 'Canceled'")} limit 240000`);
  t.rows.forEach(([f, ac, d, p, q]) => {
    const wo = String(ac || '').trim(), c = code(wo);
    if (!/^W[A-Z]{2}-/i.test(wo) || c === 'WCA' || items.has(wo) || (g && c === 'WGM')) return;
    items.set(wo, { cid: cidOf(f), wo, code: c, date: parseAnyDate(d), cat: String(p || '').trim(), prob: String(q || '').trim() });
  });
  const now = Date.now();
  const all = [...items.values()].filter(x => x.cid && x.date && x.date.getTime() <= now);
  const end = all.reduce((m, x) => Math.max(m, x.date.getTime()), 0);
  const start = end - 30 * DAY;
  const byCid = new Map();
  all.filter(x => x.date.getTime() > start).forEach(x => { if (!byCid.has(x.cid)) byCid.set(x.cid, []); byCid.get(x.cid).push(x); });
  const list = [...byCid.entries()].filter(([, v]) => v.length > 1).map(([cid, v]) => {
    v.sort((a, b) => a.date - b.date);
    const mix = {}; v.forEach(x => { mix[x.code] = (mix[x.code] || 0) + 1; });
    const cats = [...new Set(v.map(x => [x.cat, x.prob].filter(Boolean).filter((s, i, a) => a.indexOf(s) === i).join(' · ')).filter(Boolean))];
    return { cid, n: v.length, wos: v, mix: Object.entries(mix).map(([k, n]) => k + '×' + n).join('  '), cats, last: v[v.length - 1].date };
  }).sort((a, b) => b.n - a.n || b.last - a.last);
  return { list, cids: byCid.size, start: end ? new Date(start + DAY) : null, end: end ? new Date(end) : null, fromWo, fromWgm: !!g,
    woInWindow: all.filter(x => x.date.getTime() > start).length };
}

export const PKG_GROUPS = ['Lite', 'Signature', 'Dedicated'];
export const BILLING = ['Monthly', 'Quarterly', 'Semester', 'Annual'];
export const PRIORITIES = ['Low', 'Normal', 'High', 'Highest', 'VIP'];
export function pkgGroup(product, plan) {
  const s = String(product || '') + ' ' + String(plan || '');
  if (/dedicated|\bdia\b/i.test(s)) return 'Dedicated';
  if (/signature/i.test(s)) return 'Signature';
  if (/lite/i.test(s)) return 'Lite';
  return 'Other';
}
export function billingOf(plan) {
  const v = String(plan || '').toLowerCase();
  if (/annual|yearly|tahun|12 ?(bulan|month)/.test(v)) return 'Annual';
  if (/semest|6 ?(bulan|month)/.test(v)) return 'Semester';
  if (/quart|qurt|quat|qtr|3 ?(bulan|month)/.test(v)) return 'Quarterly';
  return 'Monthly';
}
export function speedOf(plan) {
  const m = String(plan || '').match(/(\d+(?:[.,]\d+)?)\s*(gbps|gb|g|mbps|mb|m)?(?![a-z])/i);
  if (!m) return null;
  const v = parseFloat(m[1].replace(',', '.'));
  return /^g/i.test(m[2] || '') ? v * 1000 : v;
}
export const fmtSpeed = v => v == null ? '—' : v >= 1000 ? (v / 1000) + ' Gbps' : v + ' Mbps';
function wMedian(pairs) {
  const a = pairs.filter(p => p[1] > 0).sort((x, y) => x[0] - y[0]);
  const tot = a.reduce((s, p) => s + p[1], 0); let run = 0;
  for (const [v, n] of a) { run += n; if (run >= tot / 2) return v; }
  return null;
}

// Retail book (Intracity excluded): packages, billing, priority, ARPU by month, lifetime and per-branch stock.
export async function loadRetailBook() {
  const ret = SEG_WHERE.retail;
  const [act, life] = await Promise.all([
    gviz(TABS.customers, `select B, M, N, O, P, count(E) where G = 'Active' and ${ret} group by B, M, N, O, P`),
    gviz(TABS.customers, `select C, M, N, G, J, year(L), month(L), O, P, count(E) where ${ret} group by C, M, N, G, J, year(L), month(L), O, P`),
  ]);
  const pk = {}, pr = {};
  const pkg = k => pk[k] || (pk[k] = { key: k, n: 0, sum: 0, fees: [], speeds: {}, billing: Object.fromEntries(BILLING.map(b => [b, 0])) });
  let activeN = 0;
  act.rows.forEach(([prio, m, plan, fee, disc, cnt]) => {
    const n = num(cnt); if (!n) return;
    const net = Math.max(0, rp(fee) - rp(disc)), gk = pkgGroup(m, plan), e = pkg(gk);
    activeN += n; e.n += n; e.sum += net * n; e.fees.push([net, n]);
    const sp = speedOf(plan); if (sp != null) e.speeds[sp] = (e.speeds[sp] || 0) + n;
    e.billing[billingOf(plan)] += n;
    const pkk = String(prio || 'Unknown').trim() || 'Unknown';
    const p = pr[pkk] || (pr[pkk] = { key: pkk, n: 0, groups: {}, plans: {} });
    p.n += n; p.groups[gk] = (p.groups[gk] || 0) + n;
    const pl = String(plan || m || '—').trim(); p.plans[pl] = (p.plans[pl] || 0) + n;
  });
  const packages = Object.values(pk).sort((a, b) => (PKG_GROUPS.indexOf(a.key) + 1 || 9) - (PKG_GROUPS.indexOf(b.key) + 1 || 9)).map(e => {
    const sp = Object.entries(e.speeds).map(([k, v]) => ({ speed: +k, n: v })).sort((a, b) => b.n - a.n);
    return { key: e.key, n: e.n, share: pct(e.n, activeN), avg: e.n ? e.sum / e.n : 0, median: wMedian(e.fees), mrc: e.sum,
      speeds: sp.slice(0, 3).map(s => ({ ...s, label: fmtSpeed(s.speed), share: pct(s.n, e.n) })),
      billing: BILLING.map(b => ({ key: b, value: e.billing[b], share: pct(e.billing[b], e.n) })) };
  });
  const order = k => { const i = PRIORITIES.findIndex(p => p.toLowerCase() === k.toLowerCase()); return i < 0 ? 99 : i; };
  const priority = Object.values(pr).sort((a, b) => order(a.key) - order(b.key) || b.n - a.n).map(p => ({
    key: p.key, n: p.n, groups: p.groups,
    plans: Object.entries(p.plans).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => ({ key: k, value: v, share: pct(v, p.n) })),
  }));

  const today = new Date(), nowMk = today.getFullYear() * 12 + today.getMonth();
  const ws = nowMk - 11;
  const skip = st => /pending|cancel|change\s*(of\s*)?ownership/i.test(String(st || ''));
  const isTerm = st => /^termination$/i.test(String(st || '').trim());
  const arpu = new Map();
  for (let mk = nowMk - 12; mk <= nowMk; mk++) arpu.set(mk, { mk, n: 0, sum: 0 });
  const br = new Map(), tot = { active: 0, blocked: 0, mrcHold: 0, lifeN: 0, lifeSum: 0, tenN: 0, tenSum: 0 };
  const bOf = k => { const l = String(k || 'Unknown').replace(/^GlobalXtreme\s*/, ''); if (!br.has(l)) br.set(l, { label: l, active: 0, blocked: 0, mrcHold: 0, lifeN: 0, lifeSum: 0, tenN: 0, tenSum: 0 }); return br.get(l); };
  life.rows.forEach(([b, m, plan, st, j, ly, lm, fee, disc, cnt]) => {
    const n = num(cnt); if (!n || skip(st)) return;
    const jd = parseAnyDate(j), smk = jd ? jd.getFullYear() * 12 + jd.getMonth() : null, tmk = ly == null ? null : num(ly) * 12 + num(lm);
    const net = Math.max(0, rp(fee) - rp(disc)), B = bOf(b), s = String(st || '').trim();
    const both = (k, v) => { B[k] += v; tot[k] += v; };
    if (/^active$/i.test(s)) { both('active', n); if (smk != null && smk <= nowMk) { both('tenN', n); both('tenSum', (nowMk - smk) * n); } }
    if (/^blocked$/i.test(s)) { both('blocked', n); both('mrcHold', net * n); }
    if (isTerm(s) && smk != null && tmk != null && tmk >= ws && tmk <= nowMk && tmk >= smk) { both('lifeN', n); both('lifeSum', (tmk - smk) * n); }
    if (pkgGroup(m, plan) === 'Dedicated' || smk == null) return;
    if (isTerm(s) && tmk == null) return;
    arpu.forEach(e => { if (smk <= e.mk && !(isTerm(s) && tmk <= e.mk)) { e.n += n; e.sum += net * n; } });
  });
  const arpuSeries = [...arpu.values()].map(e => ({ mk: e.mk, label: MON3[e.mk % 12] + " '" + String(Math.floor(e.mk / 12)).slice(2), accounts: e.n, arpu: e.n ? e.sum / e.n : 0, partial: e.mk === nowMk }));
  const fin = x => ({ ...x, lifetime: x.lifeN ? x.lifeSum / x.lifeN : null, tenure: x.tenN ? x.tenSum / x.tenN : null });
  const nonDed = packages.filter(p => p.key !== 'Dedicated');
  const nd = nonDed.reduce((s, p) => ({ n: s.n + p.n, mrc: s.mrc + p.mrc }), { n: 0, mrc: 0 });
  return { activeN, packages, priority, arpuSeries, arpuNow: nd.n ? nd.mrc / nd.n : 0, arpuNowN: nd.n,
    total: fin(tot), branches: [...br.values()].map(fin).sort((a, b) => b.active - a.active) };
}


/* AI notes through the Apps Script proxy (POST action "ai"); the Anthropic key stays in Script Properties. */
export async function aiComplete(body) {
  if (!useProxy()) throw new Error('AI notes need the Apps Script proxy.');
  let k = readKey();
  if (!k) k = await askKey('');
  let res;
  try { res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'ai', key: k, body }) }); }
  catch (e) { throw new Error('The Apps Script proxy did not answer the AI request. Add doPost from AI_SETUP.md, then Deploy → Manage deployments → edit → New version (keep "Who has access: Anyone").'); }
  if (!res.ok) throw new Error('AI request failed (HTTP ' + res.status + ')');
  const text = await res.text();
  let out; try { out = JSON.parse(text); } catch (e) { throw new Error('The proxy has no AI endpoint yet. Add doPost from AI_SETUP.md to the Apps Script and redeploy.'); }
  if (out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'Access key rejected' : out.error);
  return out.text || '';
}

/* ---------- users and roles (Apps Script proxy) ----------
   whoami: the proxy answers which user the access key belongs to: { gxUser: { name, role, menus } }.
   An older proxy without role support answers something else; the key then counts as the owner (admin),
   which is what every key was before roles existed. See ROLE_SETUP.md. */
export const ROLE_ADMIN = 'admin';
export async function whoami() {
  if (!useProxy()) return { name: 'Owner', role: ROLE_ADMIN, menus: '*', legacy: true };
  for (let attempt = 0; attempt < 2; attempt++) {
    let k = readKey();
    if (!k) k = await askKey('');
    let text = '';
    try {
      const res = await fetch(`${PROXY_URL}?action=whoami&key=${encodeURIComponent(k)}`);
      text = await res.text();
    } catch (e) { throw new Error('The Apps Script proxy did not answer. Check the connection and press Re-sync data.'); }
    if (text.indexOf('"UNAUTHORIZED"') !== -1) { forgetKey(); await askKey(attempt ? 'This account is not active. Ask the dashboard admin.' : 'Your sign-in is no longer valid (the account was changed or removed). Sign in again.', true); continue; }
    let out = null; try { out = JSON.parse(text); } catch (e) {}
    const u = out && out.gxUser;
    if (!u) return { name: 'Owner', role: ROLE_ADMIN, menus: '*', legacy: true };
    return { name: String(u.name || 'User'), role: u.role === ROLE_ADMIN ? ROLE_ADMIN : u.role === 'viewer' || u.role === 'team' ? u.role : 'dispatcher', menus: u.role === ROLE_ADMIN ? '*' : (Array.isArray(u.menus) ? u.menus.map(String) : []) };
  }
  throw new Error('Access key rejected');
}
export function logout() { forgetKey(); googleSignOut(); try { window.google && google.accounts && google.accounts.id && google.accounts.id.disableAutoSelect(); } catch (e) {} }
// Admin only: op = 'list' | 'save' | 'delete' | 'rekey'. The proxy checks that the caller's key belongs to an admin.
export async function users(op, data) {
  if (!useProxy()) throw new Error('Role management needs the Apps Script proxy.');
  const k = readKey();
  let res;
  try { res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'users', op, key: k, data: data || null }) }); }
  catch (e) { throw new Error('The Apps Script proxy did not answer (no reply, or Google answered an error page). Paste apps-script/roles.gs LIVE29 into the proxy and deploy a new version: it then shows the real reason here.'); }
  const text = await res.text();
  let out; try { out = JSON.parse(text); } catch (e) { throw new Error('The proxy has no role management yet. Add the role functions from ROLE_SETUP.md and deploy a new version.'); }
  if (out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'Only an admin can manage users.' : out.error);
  return out;
}

/* ---------- shared IDS plan (Apps Script proxy) ----------
   idsGet: { ids: { rev, same } } or { ids: <whole plan> }; an older proxy answers without "ids" → null (plan stays local).
   idsPost: sends changed parts with the revision they were made on; answers the merged plan and any conflicts. */
export async function idsGet(type, since) {
  if (!useProxy()) return null;
  const k = readKey(); if (!k) return null;
  const res = await fetch(`${PROXY_URL}?action=ids&type=${encodeURIComponent(type)}&key=${encodeURIComponent(k)}${since != null ? '&since=' + since : ''}`);
  const text = await res.text();
  let out = null; try { out = JSON.parse(text); } catch (e) { return null; }
  if (out && out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'Access key rejected' : out.error);
  return out && out.ids ? out.ids : null;
}
export async function idsPost(body) {
  const k = readKey();
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'ids', key: k, src: woL.mode || 'off', ...body }) });
  const text = await res.text();
  let out; try { out = JSON.parse(text); } catch (e) { throw new Error('The proxy did not answer the shared plan request.'); }
  if (out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'Access key rejected' : out.error);
  return out;
}

// FO Maintenance (role team): the name and GX One technicians of one team of one plan (roles.gs, action idsteam).
// body: { type, plan, date, n, name?, tx?, msg }. Answers the whole shared plan.
export async function idsTeamPost(body) {
  const k = readKey();
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'idsteam', key: k, ...body }) });
  let out; try { out = JSON.parse(await res.text()); } catch (e) { throw new Error('The proxy did not answer. Paste roles.gs LIVE27 and deploy a new version.'); }
  if (out.error) { const err = new Error(out.error === 'UNAUTHORIZED' ? 'Access key rejected' : out.error === 'Unknown action' || /^Bad request/.test(out.error) ? 'The proxy cannot save team names yet. Paste roles.gs LIVE27 and deploy a new version.' : out.error); err.ids = out.ids || null; throw err; }
  return out;
}

// FO Maintenance (role team) closes a technician alarm (roles.gs LIVE30, action idsidle). body: { type, k, agent, reason, note, msg }.
export async function idsIdlePost(body) {
  const k = readKey();
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'idsidle', key: k, ...body }) });
  let out; try { out = JSON.parse(await res.text()); } catch (e) { throw new Error('The proxy did not answer. Paste roles.gs LIVE30 and deploy a new version.'); }
  if (out.error) { const err = new Error(out.error === 'UNAUTHORIZED' ? 'Access key rejected' : out.error === 'Unknown action' || out.error === 'View only: this account cannot change the plan.' ? 'Proxy belum bisa menyimpan alarm dari FO Maintenance. Paste roles.gs LIVE30 lalu deploy versi baru.' : out.error); err.ids = out.ids || null; throw err; }
  return out;
}

// Kelurahan / kecamatan of Plus Codes (geo.gs LIVE30). pts: [[plusCode, lat, lng]]. Answers { geo: { code: [kel, kec, kab, prov] | 0 }, more, note }.
export async function geoPost(pts) {
  const k = readKey(); if (!useProxy() || !k || !pts || !pts.length) return { geo: {} };
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'geo', key: k, pts }) });
  let out = null; try { out = JSON.parse(await res.text()); } catch (e) {}
  if (!out || out.error) throw new Error((out && out.error) || 'The proxy did not answer the place-name request.');
  return out;
}

// Daily history of the plans (apps-script/history.gs). get: { snap, at, by } of one day or { days } of a month.
export async function idsHistGet(type, branch, q) {
  const k = readKey(); if (!useProxy() || !k) return { days: [], snap: null };
  const res = await fetch(`${PROXY_URL}?action=idshist&type=${encodeURIComponent(type)}&branch=${encodeURIComponent(branch)}&${q.month ? 'month=' + encodeURIComponent(q.month) : 'date=' + encodeURIComponent(q.date)}&key=${encodeURIComponent(k)}`);
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  if (!j || !j.hist) throw new Error(j && j.error ? String(j.error) : 'the proxy has no history yet (add history.gs and deploy a new version)');
  return j.hist;
}
export async function idsHistPost(body) {
  const k = readKey(); if (!useProxy() || !k) return null;
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'idshist', key: k, src: woL.mode || 'off', ...body }) });
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  if (!j || j.error) throw new Error((j && j.error) || 'history not saved');
  return j.hist;
}
// ETA snapshot of today's plan for the DotAI ETA API (roles.gs, action 'eta'). An older proxy answers an error: ignored.
export async function etaPost(body) {
  const k = readKey(); if (!k || !useProxy()) return null;
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'eta', key: k, src: woL.mode || 'off', ...body }) });
  let out = null; try { out = JSON.parse(await res.text()); } catch (e) { out = null; }
  if (!out || out.error) throw new Error((out && out.error) || 'The proxy did not answer the ETA snapshot.');
  return out;
}
// Schedule snapshot for the technician app (apps-script/schedule.gs).
export async function schedPost(body) {
  const k = readKey(); if (!k || !useProxy()) return null;
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'sched', key: k, src: woL.mode || 'off', ...body }) });
  let out = null; try { out = JSON.parse(await res.text()); } catch (e) { out = null; }
  if (!out || out.error) throw new Error((out && out.error) || 'The proxy did not answer the schedule snapshot.');
  return out;
}

/* ---------- shared live-tracking settings (Apps Script proxy) ----------
   trackGet: the Traccar settings an admin saved for everyone, null when none (or an older proxy). trackPut: admins only. */
export async function trackGet() {
  if (!useProxy()) return null;
  const k = readKey(); if (!k) return null;
  const res = await fetch(`${PROXY_URL}?action=track&key=${encodeURIComponent(k)}`);
  let out = null; try { out = JSON.parse(await res.text()); } catch (e) { out = null; }
  if (!out || !('track' in out) && !out.error) throw new Error('the Apps Script proxy cannot share tracking yet (paste the latest roles.gs and deploy a New version)');
  if (out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'this access key may not read the tracking settings' : out.error);
  return out.track || null;
}
// Positions from the GX One tracker (apps-script/track.gs): { on, at, rows, problem }.
export async function gxTrackGet() {
  const k = readKey(); if (!useProxy() || !k) throw new Error('not connected to the proxy');
  const res = await fetch(`${PROXY_URL}?action=gxtrack&key=${encodeURIComponent(k)}`);
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  if (!j || !j.gxtrack) throw new Error(j && j.error ? (j.error === 'UNAUTHORIZED' ? 'this access key may not read the tracker' : j.error) : 'the proxy did not answer');
  return j.gxtrack;
}
// Movement history of the GX One tracker (track.gs LIVE29): { day, techs: [{ emp, name, pts: [[time, lat, lng, speed]] }] }.
export async function gxTrail(day, emp) {
  const k = readKey(); if (!useProxy() || !k) throw new Error('not connected to the proxy');
  const res = await fetch(`${PROXY_URL}?action=gxtrack&trail=${encodeURIComponent(day)}${emp ? '&emp=' + encodeURIComponent(emp) : ''}&key=${encodeURIComponent(k)}`);
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  const g = j && j.gxtrack;
  if (!g) throw new Error(j && j.error ? (j.error === 'UNAUTHORIZED' ? 'this account may not read the tracker' : j.error) : 'the proxy did not answer');
  if (g.on === false) throw new Error('the GX One tracker is switched off on the proxy');
  if (!g.trail) throw new Error(g.problem || 'Movement history needs track.gs LIVE29 on the proxy (paste it and deploy a new version).');
  return g.trail;
}
// Technicians to choose from in Teams & crew: [{ id, name, office }], without positions.
export async function gxTechNames() {
  const k = readKey(); if (!useProxy() || !k) return [];
  const res = await fetch(`${PROXY_URL}?action=gxtrack&names=1&key=${encodeURIComponent(k)}`);
  let j = null; try { j = JSON.parse(await res.text()); } catch (e) {}
  const g = j && j.gxtrack;
  if (!g || !Array.isArray(g.names)) throw new Error('the proxy has no technician list yet (update track.gs and roles.gs)');
  if (g.problem && !g.names.length) throw new Error(g.problem);
  return g.names.map(([id, name, office]) => ({ id, name, office: office || '' }));
}
export async function trackPut(cfg) {
  const k = readKey();
  const res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'track', key: k, cfg }) });
  let out; try { out = JSON.parse(await res.text()); } catch (e) { throw new Error('The proxy did not answer. Update the Apps Script (roles.gs) and deploy a new version.'); }
  if (out.error) throw new Error(out.error === 'UNAUTHORIZED' ? 'Only an admin can change the tracking settings.' : out.error);
  return out.track;
}


/* ---------- Surveys (apps-script/survey.gs) ----------
   surveyCall(op, payload): the survey builder (gxsurvey.js) talks to the proxy with the viewer's access key.
   surveyCsat(): responses of surveys whose "CSAT report" link is on, merged into the CSAT figures below.
   Rows: { date, rating 1–5, text, who, extra: survey title }. An older proxy without survey.gs gives []. */
export const surveyProxyUrl = () => PROXY_URL;
export async function surveyCall(op, payload) {
  if (!useProxy()) throw new Error('Surveys need the Apps Script proxy.');
  let res;
  try { res = await fetch(PROXY_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'survey', op, key: readKey(), ...(payload || {}) }) }); }
  catch (e) { throw new Error('The Apps Script proxy did not answer. Check the connection.'); }
  let out; try { out = JSON.parse(await res.text()); } catch (e) { throw new Error('The proxy has no survey module yet. Add apps-script/survey.gs and deploy a new version (SURVEY_SETUP.md).'); }
  if (out.error && !('ok' in out)) throw new Error(out.error === 'UNAUTHORIZED' ? 'This access key may not use Surveys.' : String(out.error));
  if (!out.ok) throw new Error(out.error === 'UNAUTHORIZED' ? 'This access key may not use Surveys.' : String(out.error || 'Survey request failed'));
  return out.data;
}
let surveyCsatP = null;
export const surveyCsatInfo = { n: 0, forms: 0, error: null };
export function surveyCsat() {
  if (!surveyCsatP) surveyCsatP = (useProxy() ? surveyCall('csatFeed') : Promise.resolve({ rows: [], forms: 0 }))
    .then(d => {
      const rows = (d && d.rows || []).map(([iso, r, text, who, title]) => ({ date: new Date(iso), rating: num(r), text: String(text || ''), who: String(who || ''), extra: 'Survei: ' + title }))
        .filter(x => !isNaN(x.date) && x.rating >= 1 && x.rating <= 5);
      surveyCsatInfo.n = rows.length; surveyCsatInfo.forms = (d && d.forms) || 0; surveyCsatInfo.error = null;
      return rows;
    })
    .catch(e => { surveyCsatInfo.error = e.message; console.warn('Survey CSAT feed unavailable:', e.message); return []; });
  return surveyCsatP;
}
