/**
 * POST /api/account/profile
 * Body: any subset of { displayName, bio, hue }
 *   displayName  string, 1-30 characters. Shown to friends instead of the username. ''/null clears it.
 *   bio          string, up to 120 characters. A one-line "about me" shown to accepted friends. ''/null clears it.
 *   hue          integer 0-359, the avatar color. null resets it to the default (derived from the ID).
 * 200 -> { ok: true, user }   (the owner's own shape)
 *
 * Stored on the user record as `profile: { displayName?, bio?, hue? }`. The username and the ID are
 * untouched by this endpoint. Text is cleaned by cleanLine() (no control characters, no invisible
 * bidi overrides, whitespace collapsed) and is always HTML-escaped by the browser before display.
 */
import {
  DISPLAY_NAME_MAX, BIO_MAX,
  json, fail, guard, readJson, getSessionRecord, selfUser, cleanLine, isLimited, hit,
} from '../../_lib/auth.js';

const LIMIT = 60;            // profile saves per account...
const WINDOW = 60 * 60;      // ...per hour

export async function onRequestPost({ request, env }) {
  const rejected = guard(request, env);
  if (rejected) return rejected;

  const user = await getSessionRecord(env, request);
  if (!user) return fail(401, 'unauthenticated', 'Not signed in.');

  const body = await readJson(request);
  if (!body) return fail(400, 'bad_request', 'Send a JSON body.');

  const profile = { ...(user.profile && typeof user.profile === 'object' ? user.profile : {}) };
  let touched = false;

  if ('displayName' in body) {
    touched = true;
    if (body.displayName === null) delete profile.displayName;
    else {
      const v = cleanLine(body.displayName, DISPLAY_NAME_MAX);
      if (v === null) return fail(400, 'invalid_display_name', `Use up to ${DISPLAY_NAME_MAX} characters for your display name, without special control characters.`, 'displayName');
      if (v === '') delete profile.displayName; else profile.displayName = v;
    }
  }
  if ('bio' in body) {
    touched = true;
    if (body.bio === null) delete profile.bio;
    else {
      const v = cleanLine(body.bio, BIO_MAX);
      if (v === null) return fail(400, 'invalid_bio', `Keep your about-me line to ${BIO_MAX} characters, without special control characters.`, 'bio');
      if (v === '') delete profile.bio; else profile.bio = v;
    }
  }
  if ('hue' in body) {
    touched = true;
    if (body.hue === null) delete profile.hue;
    else if (Number.isInteger(body.hue) && body.hue >= 0 && body.hue <= 359) profile.hue = body.hue;
    else return fail(400, 'invalid_hue', 'Pick one of the avatar colors.', 'hue');
  }
  if (!touched) return fail(400, 'nothing_to_update', 'Nothing to update.');

  const bucket = `prof:${user.id}`;
  if (await isLimited(env, bucket, LIMIT)) return fail(429, 'rate_limited', 'Too many changes. Try again later.');

  // Re-read right before writing, so a rename made a moment ago on another device is not overwritten.
  const fresh = (await env.WORM_HOLE.get(`user:id:${user.id}`, 'json')) || user;
  const updated = { ...fresh, profile };
  await env.WORM_HOLE.put(`user:id:${user.id}`, JSON.stringify(updated));
  await hit(env, bucket, WINDOW);
  return json({ ok: true, user: selfUser(updated) });
}
