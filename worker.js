function json(obj, status) {
 return new Response(JSON.stringify(obj), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
 });
}

const CODE_RE = /^[a-z0-9]{4,32}$/;

/* One versioned blob per key. prefix keeps each kind of data in its own KV key:
   'team:'   -> roster / lines / games (unchanged since v11)
   'drills:' -> the drill library (v18+, beta). Kept apart so a lineup conflict
                can never overwrite drills, and vice versa. */
async function handleSync(request, env, prefix, code) {
 if (!CODE_RE.test(code)) return json({ error: 'invalid code' }, 400);
 const key = prefix + code;

 if (request.method === 'GET') {
  const stored = await env.hockey_lineup_sync.get(key, { type: 'json' });
  if (!stored) return json({ exists: false }, 404);
  return json({ exists: true, version: stored.version, data: stored.data, updatedAt: stored.updatedAt });
 }

 if (request.method === 'PUT') {
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
  if (typeof body.data === 'undefined') return json({ error: 'missing data' }, 400);
  if (JSON.stringify(body.data).length > 2000000) return json({ error: 'too large' }, 413);

  const existing = await env.hockey_lineup_sync.get(key, { type: 'json' });
  const currentVersion = existing ? existing.version : 0;
  const baseVersion = Number(body.baseVersion) || 0;

  if (existing && baseVersion !== currentVersion) {
   return json({ conflict: true, version: existing.version, data: existing.data, updatedAt: existing.updatedAt }, 409);
  }

  const record = { version: currentVersion + 1, data: body.data, updatedAt: Date.now() };
  await env.hockey_lineup_sync.put(key, JSON.stringify(record));
  return json({ ok: true, version: record.version, updatedAt: record.updatedAt });
 }

 return json({ error: 'method not allowed' }, 405);
}

export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  let m = url.pathname.match(/^\/api\/sync\/([^/]+)$/);
  if (m) return handleSync(request, env, 'team:', decodeURIComponent(m[1]).toLowerCase());
  m = url.pathname.match(/^\/api\/drills\/([^/]+)$/);
  if (m) return handleSync(request, env, 'drills:', decodeURIComponent(m[1]).toLowerCase());
  return env.ASSETS.fetch(request);
 }
};
