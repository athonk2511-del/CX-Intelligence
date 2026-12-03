// Email sign-in (roles.gs LIVE28: action "login", users with an email) with stubbed Apps Script services. From the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/login.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const gasStub = new Function(readFile('tests/gas_stub.js') + '\nreturn gasStub;')();
const NOW = Date.UTC(2026, 11, 3, 1, 0);
const G = gasStub(NOW);
const CID = '591013784266-8p4uqdchkb4gk7gjcmfh4181g186d5fi.apps.googleusercontent.com';
G.props.set('GX_USERS', JSON.stringify({
  a1: { name: 'Admin Satu', email: 'Admin@Example.com', role: 'admin', key: 'ka', menus: [] },
  t1: { name: 'FO Andi', email: 'fo@example.com', role: 'team', key: 'kt', menus: ['dispatchWcm', 'nope'] },
  v1: { name: 'Off', email: 'off@example.com', role: 'viewer', key: 'kv', menus: ['tickets'], disabled: true },
  o1: { name: 'Old', role: 'viewer', key: 'ko', menus: ['tickets'] } }));
// Google tokeninfo: the token text decides the answer.
const calls = [];
const tokens = {
  admin: { aud: CID, iss: 'https://accounts.google.com', email: 'admin@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
  fo: { aud: CID, iss: 'accounts.google.com', email: 'FO@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
  off: { aud: CID, iss: 'accounts.google.com', email: 'off@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
  stranger: { aud: CID, iss: 'accounts.google.com', email: 'who@gmail.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
  otherApp: { aud: 'someone-else.apps.googleusercontent.com', iss: 'accounts.google.com', email: 'admin@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
  unverified: { aud: CID, iss: 'accounts.google.com', email: 'admin@example.com', email_verified: 'false', exp: String(NOW / 1000 + 600) },
  expired: { aud: CID, iss: 'accounts.google.com', email: 'admin@example.com', email_verified: 'true', exp: String(NOW / 1000 - 5) },
  badIss: { aud: CID, iss: 'evil.example.com', email: 'admin@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) },
};
const UrlFetchApp = { fetch: (url, o) => { calls.push([url, o.method, Object.keys(o.payload)]); const t = tokens[o.payload.id_token];
  return { getResponseCode: () => t ? 200 : 400, getContentText: () => JSON.stringify(t || { error: 'invalid_token' }) }; } };
const R = new Function('CacheService', 'PropertiesService', 'DriveApp', 'LockService', 'Utilities', 'Logger', 'ContentService', 'SpreadsheetApp', 'UrlFetchApp', 'NOWMS',
  'const Date0 = Date; Date = class extends Date0 { constructor(...a) { if (a.length) super(...a); else super(NOWMS); } static now() { return NOWMS; } };\n' +
  readFile('apps-script/roles.gs') + '\ngxJson_ = o => o; gxIsOwnerKey_ = k => k === "owner"; return { doPost };')(G.CacheService, G.PropertiesService, G.DriveApp, G.LockService, G.Utilities, G.Logger, {}, {}, UrlFetchApp, NOW);
const post = b => R.doPost({ postData: { contents: JSON.stringify(b) } });
const login = t => post({ action: 'login', idToken: t });

eq('admin signs in (email case ignored)', login('admin').gxLogin, { key: 'ka', name: 'Admin Satu', email: 'admin@example.com', role: 'admin', menus: '*' });
eq('FO Maintenance signs in with its menus', login('fo').gxLogin, { key: 'kt', name: 'FO Andi', email: 'fo@example.com', role: 'team', menus: ['dispatchWcm'] });
eq('token goes to Google in a POST body', calls[0], ['https://oauth2.googleapis.com/tokeninfo', 'post', ['id_token']]);
eq('disabled account refused', [login('off').gxLogin, /disabled/.test(login('off').error)], [undefined, true]);
eq('unknown email refused', [login('stranger').gxLogin, /who@gmail\.com is not registered/.test(login('stranger').error)], [undefined, true]);
['otherApp', 'unverified', 'expired', 'badIss', 'garbage', ''].forEach(t => eq('refused: ' + (t || 'empty'), [login(t).gxLogin, typeof login(t).error], [undefined, 'string']));
eq('very long token refused without calling Google', (calls.length = 0, login('x'.repeat(5000)).gxLogin, calls.length), 0);

// Role management: email is stored clean, required for new users, unique, and listed.
const users = (op, data, key) => post({ action: 'users', op, key: key || 'ka', data });
eq('non-admin cannot manage users', users('list', null, 'kt').error, 'UNAUTHORIZED');
eq('new user needs an email', users('save', { name: 'No Mail', role: 'viewer', menus: ['tickets'] }).error, 'Email is required: the user signs in with it.');
eq('bad email refused', users('save', { name: 'Bad', email: 'not-an-email', role: 'viewer', menus: ['tickets'] }).error, 'That email address is not valid.');
eq('email already used', users('save', { name: 'Twin', email: ' FO@example.com ', role: 'viewer', menus: ['tickets'] }).error, 'fo@example.com is already used by FO Andi.');
let r = users('save', { name: 'Baru', email: ' Baru@Example.com ', role: 'viewer', menus: ['tickets'] });
const nu = r.users.find(u => u.name === 'Baru');
eq('created with a clean email', [r.error || null, nu.email, nu.role, typeof r.newKey], [null, 'baru@example.com', 'viewer', 'string']);
tokens.baru = { aud: CID, iss: 'accounts.google.com', email: 'baru@example.com', email_verified: 'true', exp: String(NOW / 1000 + 600) };
eq('the new user can sign in at once', login('baru').gxLogin.key, r.newKey);
eq('an old user without email can still be edited (disable)', users('save', { id: 'o1', name: 'Old', role: 'viewer', menus: ['tickets'], disabled: true }).error || null, null);
eq('and gets an email later', [users('save', { id: 'o1', name: 'Old', email: 'old@example.com', role: 'viewer', menus: ['tickets'] }).users.find(u => u.id === 'o1').email], ['old@example.com']);
eq('own email may be saved again', users('save', { id: 't1', name: 'FO Andi', email: 'fo@example.com', role: 'team', menus: ['dispatchWcm'] }).error || null, null);
// New backup key signs the user out: the key answered by login changes, the old one stops working.
const rk = users('rekey', { id: 't1' });
eq('after New backup key: login answers the new key, old key refused', [login('fo').gxLogin.key === rk.newKey, post({ action: 'idsteam', key: 'kt' }).error], [true, 'UNAUTHORIZED']);
eq('removed user can no longer sign in', (users('delete', { id: 't1' }), /not registered/.test(login('fo').error)), true);
eq('owner key still works as backup sign-in', users('list', null, 'owner').users.length, 4);

print((n - bad) + ' of ' + n + ' checks passed');
if (bad) throw new Error(bad + ' failed');
