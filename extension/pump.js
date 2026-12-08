// What pump.fun's answers mean for the card and the popup. No browser APIs in here, so it can be unit tested.

export const API = 'https://frontend-api-v3.pump.fun';
export const MAX_THESIS = 2000; // pump.fun's own limit, for callouts and updates

// A Solana address. EVM addresses start with "0", which base58 does not have, so they never match.
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isMint = (s) => typeof s === 'string' && MINT.test(s);

// A callout id goes into URLs, so nothing else is let through.
const asId = (s) => (typeof s === 'string' && /^[\w-]{1,64}$/.test(s) ? s : null);

// A callout is public forever. Refuse anything that looks like a private key pasted by accident.
const SECRETS = [
  /[1-9A-HJ-NP-Za-km-z]{80,}/, // Solana secret key, base58
  /\b(?:0x)?[0-9a-f]{64}\b/i, // EVM secret key, hex
  /\[\s*(?:\d{1,3}\s*,\s*){31,}\d{1,3}\s*\]/, // Solana secret key, byte array
];
export const looksLikeSecret = (text) => SECRETS.some((re) => re.test(text));

export function checkThesis(text) {
  if (typeof text !== 'string') return 'INVALID_CONTENT';
  if (text.length > MAX_THESIS) return 'TOO_LONG';
  if (looksLikeSecret(text)) return 'SECRET';
  return null;
}

// An update, unlike a callout, needs words.
export const checkUpdate = (text) => checkThesis(text) ?? (text.trim() ? null : 'EMPTY');

// The JSON body pump.fun's own site sends for a Solana coin without attachments.
export function createBody(mint, thesis) {
  const text = thesis.trim();
  return { coinMint: mint, ...(text ? { thesis: text } : {}), version: 2 };
}

// Pictures. pump.fun takes these, up to 15 MB each. A GIF can only go alone, inside the post itself.
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const MAX_IMAGE = 15 * 1024 * 1024;
export const imageIds = (ids) => (Array.isArray(ids) ? ids.filter(asId).slice(0, 5) : []);

// Only pictures from pump.fun's own servers are shown.
const asImage = (u) => (typeof u === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*pump\.(?:fun|mypinata\.cloud)\//.test(u) ? u : null);
function readImages(c) {
  const list = (Array.isArray(c?.images) ? c.images : []).map((i) => ({ url: asImage(i?.url), ratio: num(i?.width / i?.height) })).filter((i) => i.url);
  if (list.length) return list.slice(0, 5);
  const one = asImage(c?.mediaUrl);
  return one && !/\.(mp4|mov|webm|m4a|mp3)(\?|$)/i.test(one) ? [{ url: one, ratio: null }] : []; // it can be a video or a voice note too
}

// Verdicts that mean "no". Anything pump.fun adds later is let through: its server still has the last word on the post.
const DENIED = new Set([
  'INSUFFICIENT_BALANCE',
  'WALLET_NOT_LINKED',
  'COOLDOWN',
  'RESTRICTED',
  'MAYHEM_NOT_COMPLETED',
  'ATTEMPT_LIMIT',
]);

const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
const str = (s) => (typeof s === 'string' ? s : '');

// Times come as epoch milliseconds or ISO text. 0 and nonsense mean unknown.
function time(t) {
  const ms = typeof t === 'string' ? Date.parse(t) : t;
  return num(ms) && ms > 0 ? ms : null;
}

// The user's callout, cut down to what the popup shows
export function readCallout(c) {
  if (!c || !asId(c.calloutId)) return null;
  return {
    thesis: str(c.thesis),
    createdAt: time(c.createdAt),
    likes: num(c.likes) ?? 0,
    replies: num(c.replyCount) ?? 0,
    reposts: (num(c.repostCount) ?? 0) + (num(c.quoteCount) ?? 0),
    views: num(c.viewCount),
    images: readImages(c),
    updateCount: num(c.updateCount) ?? 0,
    updates: readUpdates(c.updates),
  };
}

// The author's updates, newest first: in the callout itself, or from GET /callout/{calloutId}/replies
export const readUpdates = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((u) => u && !u.tombstone)
    .map((u) => ({ content: str(u.content), createdAt: time(u.createdAt), likes: num(u.likeCount) ?? 0, images: readImages(u) }))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

// GET /callout/eligibility/{mint} -> the state the card and the popup show
export function readEligibility(status, body) {
  if (status === 401) return { state: 'login' };
  if (status !== 200 || typeof body?.eligible !== 'boolean') return { state: 'error', status };

  const { create, reply, postableAccounts } = body.preflight ?? {};
  const me = postableAccounts?.[0] ?? {};
  const info = {
    username: typeof me.username === 'string' ? me.username : null,
    avatar: asImage(me.profileImageUrl),
    maxImages: num(body.preflight?.maxImages) ?? 1, // pump.fun leaves it out where it takes a single picture
    cooldown: Math.max(0, num(reply?.cooldownRemainingSeconds) ?? 0), // seconds
  };
  const done = (existing) => ({
    state: 'done',
    calloutId: asId(existing?.calloutId) ?? asId(me.existingCalloutId),
    callout: readCallout(existing),
    // Why an update cannot go out. A cooldown is not in here: it has its own clock.
    blocked: DENIED.has(reply?.authorVerdict) && reply.authorVerdict !== 'COOLDOWN' ? reply.authorVerdict : null,
    ...info,
  });

  if (!body.eligible) {
    if (body.reason?.type === 'EXISTING_CALLOUT') return done(body.reason.existingCallout);
    return { state: 'denied', code: body.reason?.type ?? 'UNKNOWN', ...info };
  }
  if (create?.verdict === 'EXISTING_CALLOUT') return done(null);
  if (DENIED.has(create?.verdict)) return { state: 'denied', code: create.verdict, ...info };
  return { state: 'ready', ...info };
}

// A POST that did not plainly work -> why
function readFailure(status, body) {
  if (status === 401) return { ok: false, code: 'LOGIN' };
  // The code is in `error` on pump.fun's typed errors; plain ones put an HTTP name there ("Forbidden").
  const code = [body?.error, body?.code].find((c) => typeof c === 'string' && /^[A-Z][A-Z0-9_]+$/.test(c));
  if (code) return { ok: false, code };
  // A 5xx may have been stored before it failed, and a 2xx without an id is no proof: never call it safe to press again.
  if (status >= 500 || status < 300) return { ok: false, code: 'UNSURE' };
  if (status === 422) return { ok: false, code: 'INVALID_CONTENT' };
  if (status === 429) return { ok: false, code: 'COOLDOWN' };
  return { ok: false, code: 'HTTP_' + status };
}

// Fewer pictures stored than were sent: the post is up, but the author should know.
const lost = (body, sent) => (sent && !(body?.imageCount >= sent) ? { lost: true } : {});

// POST /callout/create
export function readCreate(status, body, sent = 0) {
  const calloutId = asId(body?.callout?.calloutId);
  return status >= 200 && status < 300 && calloutId ? { ok: true, calloutId, ...lost(body.callout, sent) } : readFailure(status, body);
}

// POST /callout/image: one picture up, its id back. Nothing is public yet, so a failure is always safe to try again.
export function readUpload(status, body) {
  if (status >= 200 && status < 300) {
    const mediaId = body?.status === 'clean' && asId(body.mediaId);
    return mediaId ? { ok: true, mediaId } : { ok: false, code: body?.status === 'flagged' ? 'MEDIA_REJECTED' : 'UPLOAD' };
  }
  const res = readFailure(status, body);
  return res.code === 'UNSURE' ? { ok: false, code: 'UPLOAD' } : status === 429 ? { ok: false, code: 'MEDIA_RATE_LIMITED' } : res;
}

// POST /callout/{calloutId}/replies: the author's own reply is what pump.fun shows as an update
export function readUpdate(status, body, sent = 0) {
  return status >= 200 && status < 300 && body?.replyId ? { ok: true, ...lost(body, sent) } : readFailure(status, body);
}
