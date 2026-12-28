const paymentRoutes = new Map([
  ['/api/pay/checkout', 'GET'], ['/api/pay/return', 'GET'],
  ['/api/pay/webhook', 'POST'], ['/api/pay/portal', 'GET'],
  ['/api/pay/status', 'GET'], ['/api/pay/plan', 'GET'],
]);
const fields = new Set(['site_version_id', 'retry', 'format', 'duration', 'capability', 'operation', 'tool', 'reason', 'where', 'moment', 'offer', 'offer_id', 'plan', 'plan_id', 'variant', 'experiment', 'entrance', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content']);
const events = new Set(['page_view', 'file_selected', 'file_ready', 'stylesheet_error', 'stylesheet_recovered', 'task_start', 'task_complete', 'task_error', 'price_view', 'paywall_shown', 'cta_click', 'download', 'export', 'export_complete']);
const json = (body, status = 200, headers = {}) => Response.json(body, {status, headers: {'Cache-Control': 'no-store', ...headers}});

export async function handleReleaseApi(request, env) {
  const {origin, pathname} = new URL(request.url);
  if (paymentRoutes.has(pathname)) {
    const method = paymentRoutes.get(pathname);
    if (request.method !== method) return json({error: 'method_not_allowed'}, 405, {Allow: method});
    if (pathname === '/api/pay/status') return json({keysBound: false, ready: false, mode: env.SHIPSITE_ENVIRONMENT === 'production' ? 'live' : 'test', project: env.SHIPSITE_PROJECT_ID, products: []});
    // This release explicitly excludes public sales and has no connected catalog.
    return json({error: 'payments_not_connected'}, 503);
  }
  if (pathname !== '/api/_site/events') return null;
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405, {Allow: 'POST'});
  if ((request.headers.has('Origin') && request.headers.get('Origin') !== origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({error: 'forbidden'}, 403);
  if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1') return new Response(null, {status: 204});
  const reader = request.body?.getReader();
  if (!reader) return json({error: 'invalid_event'}, 400);
  const decoder = new TextDecoder();
  let input = '';
  let bytes = 0;
  let data;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) { await reader.cancel(); return json({error: 'invalid_event'}, 400); }
      input += decoder.decode(value, {stream: true});
    }
    data = JSON.parse(input + decoder.decode());
  } catch { return json({error: 'invalid_event'}, 400); }
  if (!data || !events.has(data.name) || typeof data.path !== 'string' || !/^\/(?:[a-z0-9-]+\/?)*$/.test(data.path) || data.path.length > 128) return json({error: 'invalid_event'}, 400);
  const props = {};
  for (const [key, value] of Object.entries(data.props ?? {})) {
    if (!fields.has(key)) continue;
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && /^[\w.-]{1,96}$/.test(value))) props[key] = value;
  }
  if ([1, true, '1'].includes(data.props?.probe) || request.headers.get('x-shipsite-probe') === '1' || request.headers.has('x-shipsite-qa-visit')) props.probe = 1;
  try {
    const now = Date.now();
    const expires = (Math.floor(now / 60000) + 1) * 60000;
    const subject = request.headers.get('CF-Connecting-IP') ?? 'local';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${expires}:${subject.slice(0, 128)}`));
    const bucket = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const [, count] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM rate_limits WHERE scope = 'events' AND expires_at < ?`).bind(now),
      env.DB.prepare(`INSERT INTO rate_limits (scope, subject, expires_at, count) VALUES ('events', ?, ?, 1) ON CONFLICT (scope, subject, expires_at) DO UPDATE SET count = count + 1 RETURNING count`).bind(bucket, expires),
    ]);
    if (count.results[0].count > 60) return json({error: 'rate_limited'}, 429);
    const id = `evt_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
    const sid = typeof data.sid === 'string' && /^[0-9a-f]{16}$/.test(data.sid) ? data.sid : '';
    await env.DB.prepare(`INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, data.name, data.path, JSON.stringify(props), new Date(now).toISOString(), sid).run();
    return new Response(null, {status: 204});
  } catch {
    return json({error: 'events_unavailable'}, 503);
  }
}
