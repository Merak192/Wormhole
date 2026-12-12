/**
 * Runs in front of every Pages Function. If an endpoint throws (for example a KV
 * quota error or a misconfigured variable), the browser used to get Cloudflare's
 * HTML "Error 1101" page. Now /api/* answers with a JSON error that the app can
 * read, and the exception is written to the Cloudflare logs (Workers Logs / real-time
 * logs). `detail` carries the exception's name and message so you can see the real
 * cause in DevTools -> Network -> Response. It is short and contains no secrets;
 * delete the `detail` line if you prefer not to expose it.
 */
export async function onRequest({ request, next }) {
  try {
    return await next();
  } catch (err) {
    console.error('Unhandled exception:', request.method, new URL(request.url).pathname, err && err.stack || err);
    if (!new URL(request.url).pathname.startsWith('/api/')) throw err;
    const detail = `${(err && err.name) || 'Error'}: ${(err && err.message) || String(err)}`.slice(0, 200);
    return new Response(JSON.stringify({
      ok: false,
      error: { code: 'server_error', message: 'The server hit an error. Please try again in a moment.', detail },
    }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
}
