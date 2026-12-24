const authMethods = new Map([
  ['/api/auth/config', 'GET'], ['/api/auth/google/start', 'GET'],
  ['/api/auth/google/callback', 'GET'], ['/api/auth/me', 'GET'], ['/api/auth/logout', 'POST'],
]);
const json = (body, status = 200, headers = {}) => Response.json(body, {status, headers: {'Cache-Control': 'no-store', ...headers}});

async function sessionHash(request) {
  const cookie = (request.headers.get('Cookie') ?? '').split(';').map(part => part.trim()).find(part => /^shipsite_session=[\w-]{43}$/.test(part));
  if (!cookie) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cookie.slice('shipsite_session='.length)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// The unified bridge owns Google OAuth when bound; the site's D1 owns the session.
export async function handleSiteSession(request, env) {
  const {origin, pathname} = new URL(request.url);
  const method = authMethods.get(pathname);
  if (!method) return null;
  if (request.method !== method) return json({error: 'method_not_allowed'}, 405, {Allow: method});
  if (pathname === '/api/auth/config') return json({configured: false, enabled: false, methods: ['google']});
  if (pathname === '/api/auth/google/start' || pathname === '/api/auth/google/callback') return json({error: 'sign_in_not_configured'}, 503);
  if (method === 'POST' && ((request.headers.has('Origin') && request.headers.get('Origin') !== origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site')) return json({error: 'forbidden'}, 403);

  try {
    const hash = await sessionHash(request);
    if (method === 'GET') {
      const user = hash ? await env.DB.prepare(`SELECT user_sub AS id, user_email AS email FROM shipsite_sessions WHERE token_hash = ? AND expires_at > ? LIMIT 1`).bind(hash, new Date().toISOString()).first() : null;
      return json({user: user?.email ? user : null});
    }
    if (hash) await env.DB.prepare(`DELETE FROM shipsite_sessions WHERE token_hash = ?`).bind(hash).run();
    const headers = new Headers({'Cache-Control': 'no-store'});
    const attributes = `Path=/; SameSite=Lax; Max-Age=0${origin.startsWith('https:') ? '; Secure' : ''}`;
    headers.append('Set-Cookie', `shipsite_session=; ${attributes}; HttpOnly`);
    headers.append('Set-Cookie', `shipsite_session_hint=; ${attributes}`);
    return Response.json({ok: true}, {headers});
  } catch {
    return json({error: 'session_unavailable'}, 503);
  }
}
