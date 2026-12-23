import 'server-only';
import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { env } from '../env';
import { hmac, randomToken, safeEqual } from '../crypto';
import { log } from '../log';
import { safeNext } from '@/lib/domain/url';

/**
 * "Continue with Google" for customers: the OAuth authorization code flow with PKCE, asking only for who the person is and
 * their name (no email, no lasting access to the account).
 *
 *  1. startGoogle sends the browser to Google, remembering a random state, nonce and PKCE verifier in a short-lived cookie.
 *  2. finishGoogle checks the state, swaps the code for an ID token straight from Google and reads who it is.
 *  3. A Google account that already belongs to a card is signed in (auth/customer.ts). Any other becomes a *pending* sign-up:
 *     a signed cookie holding Google's id and name until the person has confirmed a phone number, because a card needs one.
 *
 * Off (null client) when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set.
 */

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const FLOW_SEC = 10 * 60;
const PENDING_SEC = 30 * 60;

const production = () => process.env.NODE_ENV === 'production';
const cookie = (name: string) => `${production() ? '__Host-' : ''}${name}`;
const FLOW = () => cookie('cj_o');
/** Read by src/middleware.ts too: it lets a pending sign-up open /setup before there is a session. */
const PENDING = () => cookie('cj_g');
const options = (maxAge: number) => ({ httpOnly: true, secure: production(), sameSite: 'lax' as const, path: '/', maxAge });

export type GoogleProfile = { sub: string; name: string | null };

export const googleConfigured = () => Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);

/** Swaps an authorization code for Google's ID token. An interface so tests can stand in for Google. */
export type GoogleExchange = (input: { code: string; verifier: string; redirectUri: string }) => Promise<string>;

const exchangeWithGoogle: GoogleExchange = async ({ code, verifier, redirectUri }) => {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri, client_id: env().GOOGLE_CLIENT_ID!, client_secret: env().GOOGLE_CLIENT_SECRET! }),
    signal: AbortSignal.timeout(10_000),
  });
  // Google's error body can echo the request, so only the status is reported.
  if (!res.ok) throw new Error(`Google refused the sign-in code (${res.status})`);
  return z.object({ id_token: z.string() }).parse(await res.json()).id_token;
};

let exchange: GoogleExchange = exchangeWithGoogle;
export function setGoogleExchangeForTests(fake: GoogleExchange | null) {
  exchange = fake ?? exchangeWithGoogle;
}

const claimsSchema = z.object({ iss: z.string(), aud: z.string(), sub: z.string().min(1).max(255), exp: z.number(), nonce: z.string(), name: z.string().optional() });

/**
 * Reads the ID token. It came directly from Google over TLS, so its signature needs no second check (OpenID Connect Core
 * 3.1.3.7), but it must be for this app, for this very sign-in, and still current.
 */
function readIdToken(token: string, nonce: string, now: Date): GoogleProfile {
  const claims = claimsSchema.parse(JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')));
  if (!ISSUERS.includes(claims.iss)) throw new Error('ID token: wrong issuer');
  if (claims.aud !== env().GOOGLE_CLIENT_ID) throw new Error('ID token: wrong audience');
  if (claims.exp * 1000 <= now.getTime()) throw new Error('ID token: expired');
  if (!safeEqual(claims.nonce, nonce)) throw new Error('ID token: wrong nonce');
  const name = claims.name?.replace(/\s+/g, ' ').trim().slice(0, 80);
  return { sub: claims.sub, name: name && name.length >= 2 ? name : null };
}

const callbackUrl = (origin: string) => `${origin}/api/auth/google/callback`;
const flowSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string(), next: z.string() });

/** Where to send the browser to sign in with Google. */
export async function startGoogle(input: { origin: string; next?: string }): Promise<string> {
  const flow = { state: randomToken(), nonce: randomToken(), verifier: randomToken(48), next: safeNext(input.next, '/cards') };
  (await cookies()).set(FLOW(), Buffer.from(JSON.stringify(flow)).toString('base64url'), options(FLOW_SEC));
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: env().GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(input.origin),
    response_type: 'code',
    scope: 'openid profile',
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Always let the person choose the account: phones are shared.
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

/** What came back from Google, or null when it cannot be trusted (an old tab, a forged link, Google refusing the code). */
export async function finishGoogle(input: { origin: string; code: string; state: string; now?: Date }): Promise<{ profile: GoogleProfile; next: string } | null> {
  const jar = await cookies();
  const raw = jar.get(FLOW())?.value;
  jar.set(FLOW(), '', options(0));
  try {
    if (!raw) throw new Error('no sign-in was started in this browser');
    const flow = flowSchema.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
    if (!safeEqual(flow.state, input.state)) throw new Error('the state does not match');
    const token = await exchange({ code: input.code, verifier: flow.verifier, redirectUri: callbackUrl(input.origin) });
    return { profile: readIdToken(token, flow.nonce, input.now ?? new Date()), next: safeNext(flow.next, '/cards') };
  } catch (e) {
    log.warn('google.sign_in_failed', { err: e instanceof z.ZodError ? 'unexpected answer' : e instanceof Error ? e.message : String(e) });
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// The pending sign-up: signed in to Google, no phone number yet
// ---------------------------------------------------------------------------------------------

const pendingSchema = z.object({ sub: z.string(), name: z.string().nullable(), exp: z.number() });

export async function rememberPendingGoogle(profile: GoogleProfile, now = new Date()) {
  const body = Buffer.from(JSON.stringify({ ...profile, exp: now.getTime() + PENDING_SEC * 1000 })).toString('base64url');
  (await cookies()).set(PENDING(), `${body}.${hmac('google-pending', body)}`, options(PENDING_SEC));
}

export async function readPendingGoogle(now = new Date()): Promise<GoogleProfile | null> {
  const [body, signature] = ((await cookies()).get(PENDING())?.value ?? '').split('.');
  if (!body || !signature || !safeEqual(signature, hmac('google-pending', body))) return null;
  const parsed = pendingSchema.safeParse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
  return parsed.success && parsed.data.exp > now.getTime() ? { sub: parsed.data.sub, name: parsed.data.name } : null;
}

export async function forgetPendingGoogle() {
  (await cookies()).set(PENDING(), '', options(0));
}
