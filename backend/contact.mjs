export function apiJson(data, status = 200, extra = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return (!origin || origin === new URL(request.url).origin) &&
    !["cross-site", "same-site"].includes(request.headers.get("Sec-Fetch-Site"));
}

export async function boundedJson(request, limit) {
  if (Number(request.headers.get("Content-Length")) > limit) throw 413;
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "") || !request.body) throw 400;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw 413;
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error === 413 ? 413 : 400;
  } finally {
    reader.releaseLock();
  }
}

export async function handleContact(request, env) {
  if (!/^\/api\/_site\/contact\/?$/.test(new URL(request.url).pathname)) return null;
  if (request.method !== "POST") return apiJson({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (!sameOrigin(request)) return apiJson({ error: "origin_not_allowed" }, 403);
  let body;
  try { body = await boundedJson(request, 24 * 1024); }
  catch (status) { return apiJson({ error: status === 413 ? "request_too_large" : "invalid_request" }, status); }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message || message.length > 4000) {
    return apiJson({ error: "invalid_contact_fields" }, 400);
  }
  if (!env.DB) return apiJson({ error: "contact_unavailable" }, 503);
  const now = Date.now();
  const window = 3600000;
  const expiry = (Math.floor(now / window) + 1) * window;
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${expiry}:${ip}`));
  const subject = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  try {
    const [, row] = await env.DB.batch([
      env.DB.prepare("DELETE FROM rate_limits WHERE scope = 'contact' AND expires_at <= ?").bind(now),
      env.DB.prepare(`INSERT INTO rate_limits (scope, subject, expires_at, count) VALUES ('contact', ?, ?, 1)
        ON CONFLICT (scope, subject, expires_at) DO UPDATE SET count = count + 1 WHERE count < 5 RETURNING count`).bind(subject, expiry),
    ]);
    if (!row.results?.length) return apiJson({ error: "rate_limited" }, 429, { "Retry-After": String(Math.ceil((expiry - now) / 1000)) });
    const payload = JSON.stringify({ name, email, message });
    await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, name, email, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(`msg_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`, "/contact/", payload, name, email, message, new Date(now).toISOString()).run();
    return apiJson({ ok: true });
  } catch {
    return apiJson({ error: "contact_unavailable" }, 503);
  }
}
