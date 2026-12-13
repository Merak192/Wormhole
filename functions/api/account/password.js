/**
 * POST /api/account/password
 * Body: { current, password, confirm }     (current = the password now; password/confirm = the new one)
 * 200 -> { ok: true, user }  and a fresh session cookie for THIS device
 * 400 missing_password / weak_password / long_password / password_mismatch / same_password
 * 401 invalid_password (the current one is wrong) | unauthenticated
 * 429 rate_limited
 *
 * Changing the password signs every OTHER device out: the record gets `pwChangedAt`, and
 * getSessionRecord() (_lib/auth.js) rejects any session created before it. This device gets a
 * brand-new session in the response, so you stay signed in here. Other regions may take up to a
 * minute to notice, because KV is eventually consistent.
 */
import {
  PASSWORD_MIN, PASSWORD_MAX,
  json, fail, guard, readJson, getSessionRecord, verifyPassword, hashPassword, iterationsFor,
  createSession, destroySession, selfUser, isLimited, hit, clearHits,
} from '../../_lib/auth.js';

const MAX_FAILS = 5;
const LOCK_WINDOW = 15 * 60; // seconds

export async function onRequestPost({ request, env }) {
  const rejected = guard(request, env);
  if (rejected) return rejected;

  const user = await getSessionRecord(env, request);
  if (!user) return fail(401, 'unauthenticated', 'Not signed in.');

  const body = await readJson(request);
  if (!body) return fail(400, 'bad_request', 'Send a JSON body.');

  const current = typeof body.current === 'string' ? body.current : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirm = typeof body.confirm === 'string' ? body.confirm : '';

  if (!current) return fail(400, 'missing_password', 'Enter your password to confirm.', 'current');
  if (password.length < PASSWORD_MIN) return fail(400, 'weak_password', `Password must be at least ${PASSWORD_MIN} characters.`, 'password');
  if (password.length > PASSWORD_MAX) return fail(400, 'long_password', `Password must be ${PASSWORD_MAX} characters or fewer.`, 'password');
  if (password !== confirm) return fail(400, 'password_mismatch', 'Passwords do not match.', 'confirm');
  if (password === current) return fail(400, 'same_password', 'Choose a password different from your current one.', 'password');

  // Wrong "current password" guesses are throttled per account, so a stolen session can't be used to guess it.
  const bucket = `pw:${user.id}`;
  if (await isLimited(env, bucket, MAX_FAILS)) return fail(429, 'rate_limited', 'Too many attempts. Try again in 15 minutes.');
  if (current.length > PASSWORD_MAX || !(await verifyPassword(current, user.pw))) {
    await hit(env, bucket, LOCK_WINDOW);
    return fail(401, 'invalid_password', 'Incorrect password.', 'current');
  }
  await clearHits(env, bucket);

  const now = Date.now();
  const fresh = (await env.WORM_HOLE.get(`user:id:${user.id}`, 'json')) || user;   // keep a rename/profile edit made a moment ago
  const updated = { ...fresh, pw: await hashPassword(password, iterationsFor(env)), pwChangedAt: now };
  await env.WORM_HOLE.put(`user:id:${user.id}`, JSON.stringify(updated));

  // This device continues with a new session (created at or after pwChangedAt); the old one is deleted.
  const cookie = await createSession(env, request, user.id);
  await destroySession(env, request);
  return json({ ok: true, user: selfUser(updated) }, 200, { 'set-cookie': cookie });
}
