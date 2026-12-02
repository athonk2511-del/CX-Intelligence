/* VERSI: LIVE26 (2026-12-02) */
/* IDS API gateway: a Cloudflare Worker in front of the CX Intelligence Apps Script proxy.
 *
 * Apps Script cannot read request headers. This Worker gives GX One a normal REST API:
 *
 *   GET /api/v1/work-orders                 Authorization: <IDS token>   (?date=&typeCodes=&employeeId=&page=&limit=...)
 *   GET /api/v1/work-orders/cid/:cid
 *   GET /api/v1/work-orders/:woNumber
 *   GET /api/v1/health                      no token, answers { status: { code: 200 } } when the Worker runs
 *
 * It reads the token from the Authorization header ("<token>" or "Bearer <token>") and posts it to the proxy in the request
 * body, so the token is never in a URL. The proxy checks it. The HTTP status follows status.code of the answer.
 *
 * Setup: Cloudflare dashboard → Workers & Pages → Create → Worker → name "gx-ids-api" → Deploy → Edit code → paste this
 * file → Deploy. Nothing else to set. See SCHEDULE_API.md.
 */
const PROXY = 'https://script.google.com/macros/s/AKfycbweJLkjh789z2UXN9kI1qOlhfL1Lyr2UZgcNoqi2toYCqHNcqCaUeSfK13IsDukv8df/exec';
const PREFIX = '/api/v1/';

function reply(code, message, extra) {
  const body = Object.assign({ status: { code: code, message: message }, result: null }, extra || {});
  return new Response(JSON.stringify(body), {
    status: code,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function handle(request, fetcher) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { Allow: 'GET, OPTIONS' } });
  if (path === '/api/v1/health') return reply(200, 'OK');
  if (path !== '/api/v1/work-orders' && path.indexOf('/api/v1/work-orders/') !== 0)
    return reply(404, 'Not found. Use GET /api/v1/work-orders, /api/v1/work-orders/cid/:cid or /api/v1/work-orders/:woNumber');
  if (request.method !== 'GET') return reply(405, 'Method not allowed. Use GET.');

  const token = (request.headers.get('Authorization') || '').replace(/^\s*bearer\s+/i, '').trim();
  if (!token) return reply(401, 'Missing Authorization header');
  if (url.searchParams.has('key') || url.searchParams.has('token'))
    return reply(400, 'Do not put the token in the URL. Send it only in the Authorization header.');

  const query = {};
  url.searchParams.forEach(function (v, k) { query[k] = v; });
  let res;
  try {
    res = await fetcher(PROXY, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'schedule', token: token, path: path.slice(PREFIX.length), query: query }),
      redirect: 'follow',
    });
  } catch (err) {
    return reply(502, 'The IDS proxy could not be reached. Try again in a minute.');
  }
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (err) {}
  if (!body || !body.status || typeof body.status.code !== 'number')
    return reply(502, 'The IDS proxy gave an unexpected answer (HTTP ' + res.status + '). Check that schedule.gs LIVE26 is deployed.');
  const code = body.status.code >= 100 && body.status.code < 600 ? body.status.code : 502;
  return new Response(JSON.stringify(body), {
    status: code,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export default {
  fetch(request) { return handle(request, fetch); },
};
