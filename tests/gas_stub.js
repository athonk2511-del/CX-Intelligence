// Minimal Apps Script services for tests (jsc and the browser). Times are formatted for UTC+8 (WITA) and UTC+7 (WIB).
function gasStub(now) {
  const cache = new Map(), props = new Map(), files = new Map(); let fid = 0;
  const off = tz => /Jakarta/.test(tz) ? 7 : 8, p2 = n => String(n).padStart(2, '0');
  const S = {
    cache, props, files, writes: 0,
    CacheService: { getScriptCache: () => ({ get: k => cache.has(k) ? cache.get(k) : null, put: (k, v) => { cache.set(k, String(v)); }, remove: k => cache.delete(k),
      putAll: m => Object.keys(m).forEach(k => cache.set(k, String(m[k]))), getAll: ks => { const o = {}; ks.forEach(k => { if (cache.has(k)) o[k] = cache.get(k); }); return o; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.has(k) ? props.get(k) : null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: k => props.delete(k), setProperties: m => Object.keys(m).forEach(k => props.set(k, String(m[k]))), getKeys: () => [...props.keys()] }) },
    DriveApp: {
      createFile: (name, content) => { const id = 'f' + (++fid); files.set(id, String(content)); return S.DriveApp.getFileById(id); },
      getFileById: id => { if (!files.has(id)) throw new Error('no file'); return { getId: () => id, getBlob: () => ({ getDataAsString: () => files.get(id) }), setContent: c => { S.writes++; files.set(id, String(c)); } }; },
      createFolder: name => S.DriveApp.getFolderById('d' + (++fid)),
      getFolderById: id => ({ getId: () => id, getUrl: () => 'https://drive.google.com/drive/folders/' + id, createFile: (name, content) => S.DriveApp.createFile(name, content) }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => 'aaaaaaaa-bbbb-cccc-dddd-' + String(++fid).padStart(12, '0'),
      formatDate: (d, tz, f) => { const t = new Date(d.getTime() + off(tz) * 3600e3); const v = { yyyy: t.getUTCFullYear(), MM: p2(t.getUTCMonth() + 1), dd: p2(t.getUTCDate()), HH: p2(t.getUTCHours()), mm: p2(t.getUTCMinutes()), ss: p2(t.getUTCSeconds()), XXX: '+0' + off(tz) + ':00' };
        return f.replace(/'T'/g, 'T').replace(/yyyy|MM|dd|HH|mm|ss|XXX/g, k => v[k]); },
    },
    Logger: { log: s => { S.log = (S.log || '') + s + '\n'; } },
  };
  return S;
}
if (typeof module !== 'undefined') module.exports = gasStub;
