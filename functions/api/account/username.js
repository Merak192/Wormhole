/**
 * POST /api/account/username
 * Body: { username, password }          (the current password confirms it is really the owner)
 * 200 -> { ok: true, user }             (the owner's own shape, see selfUser in _lib/auth.js)
 * 400 invalid_username / same_username / missing_password
 * 401 invalid_password | unauthenticated
 * 409 username_taken
 * 429 cooldown (one rename per 24 h; the body carries `retryAt`, ms epoch) | rate_limited
 *
 * The 8-digit ID NEVER changes, and everything else in KV (friendships, pair keys, history,
 * files, presence, sessions) refers to people by ID, so a rename touches exactly two things:
 *   user:id:<id>        the record's `username` / `usernameLower` / `usernameChangedAt`
 *   user:name:<lower>   the name index (new name claimed, old name released)
 * Friends see the new name the next time their client refreshes the friends list.
 *
 * KV has no atomic compare-and-set, so the order is: claim the new name -> verify we still
 * hold it -> write the record -> release the old name. A failure in the middle never leaves
 * the account without a working login name (the old name keeps pointing at the account
 * until the very last step).
 */
import {
  USERNAME_RE, PASSWORD_MAX, USERNAME_COOLDOWN_MS,
  json, fail, guard, readJson, getSessionRecord, verifyPassword, selfUser,
  isLimited, hit, clearHits,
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

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!USERNAME_RE.test(username)) {
    return fail(400, 'invalid_username',
      'Use 3–20 characters: start with a letter, then letters, numbers or underscores.', 'username');
  }
  if (username === user.username) return fail(400, 'same_username', 'That is already your username.', 'username');
  if (!password) return fail(400, 'missing_password', 'Enter your password to confirm.', 'password');

  const oldLower = user.usernameLower || String(user.username).toLowerCase();
  const newLower = username.toLowerCase();
  const caseOnly = newLower === oldLower;          // "alice" -> "Alice": same name, new capitals. Free, touches no index.

  const now = Date.now();
  if (!caseOnly && user.usernameChangedAt && now < user.usernameChangedAt + USERNAME_COOLDOWN_MS) {
    const retryAt = user.usernameChangedAt + USERNAME_COOLDOWN_MS;
    return json({ ok: false, error: { code: 'cooldown', message: 'You changed your username recently. Try again later.', retryAt } }, 429);
  }

  // Wrong passwords are throttled per account, so a hijacked session can't be used to guess it.
  const bucket = `uname:${user.id}`;
  if (await isLimited(env, bucket, MAX_FAILS)) {
    return fail(429, 'rate_limited', 'Too many attempts. Try again in 15 minutes.');
  }
  if (password.length > PASSWORD_MAX || !(await verifyPassword(password, user.pw))) {
    await hit(env, bucket, LOCK_WINDOW);
    return fail(401, 'invalid_password', 'Incorrect password.', 'password');
  }
  await clearHits(env, bucket);

  const kv = env.WORM_HOLE;
  if (!caseOnly) {
    const holder = await kv.get(`user:name:${newLower}`);
    if (holder && holder !== user.id) return fail(409, 'username_taken', 'That username is already taken.', 'username');
    await kv.put(`user:name:${newLower}`, user.id);
    // Lost a race for the same name? Back out WITHOUT deleting: the entry now belongs to the other account.
    if ((await kv.get(`user:name:${newLower}`)) !== user.id) {
      return fail(409, 'username_taken', 'That username is already taken.', 'username');
    }
  }

  // Re-read so a profile edit made a moment ago on another device is not overwritten.
  const fresh = (await kv.get(`user:id:${user.id}`, 'json')) || user;
  const updated = { ...fresh, username, usernameLower: newLower, ...(caseOnly ? {} : { usernameChangedAt: now }) };
  try {
    await kv.put(`user:id:${user.id}`, JSON.stringify(updated));
  } catch (err) {
    if (!caseOnly && (await kv.get(`user:name:${newLower}`)) === user.id) await kv.delete(`user:name:${newLower}`).catch(() => {});
    throw err;                                       // the middleware turns this into a JSON 503
  }

  // Last step: release the old name (only if it still points at this account).
  if (!caseOnly && (await kv.get(`user:name:${oldLower}`)) === user.id) await kv.delete(`user:name:${oldLower}`);

  return json({ ok: true, user: selfUser(updated) });
}
