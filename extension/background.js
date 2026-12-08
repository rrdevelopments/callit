// Talks to pump.fun with the login the browser already has. It never reads or stores a cookie: the browser attaches it.
import {
  API, IMAGE_TYPES, MAX_IMAGE, isMint, imageIds, checkThesis, checkUpdate, createBody,
  readEligibility, readCallout, readUpdates, readCreate, readUpdate, readUpload,
} from './pump.js';

// pump.fun's API answers 403 "Not allowed by CORS" to any origin but its own. This rule sets the Origin on this extension's own
// requests only (its id as the initiator, no tab): pages, axiom.trade included, get nothing from it.
const RULE = {
  id: 1,
  action: {
    type: 'modifyHeaders',
    requestHeaders: [{ header: 'origin', operation: 'set', value: 'https://pump.fun' }],
  },
  condition: {
    urlFilter: '|' + API + '/callout/',
    initiatorDomains: [chrome.runtime.id],
    tabIds: [chrome.tabs.TAB_ID_NONE],
    resourceTypes: ['xmlhttprequest'],
  },
};
const ruleReady = chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE.id], addRules: [RULE] });

// Without `data`, a GET. With it, a POST: as JSON, or as a form when there is a picture inside.
async function call(path, data) {
  await ruleReady;
  const file = data?.image instanceof File;
  let body;
  if (file) {
    body = new FormData(); // the browser sets its content-type
    for (const [k, v] of Object.entries(data)) body.append(k, v instanceof File ? v : String(v));
  } else if (data) body = JSON.stringify(data);
  const res = await fetch(API + path, {
    method: data ? 'POST' : 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(file ? 90_000 : 20_000),
    headers: { accept: 'application/json', ...(data && !file ? { 'content-type': 'application/json' } : {}) },
    body,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function eligibility(mint) {
  try {
    const { status, body } = await call('/callout/eligibility/' + mint);
    return readEligibility(status, body);
  } catch {
    return { state: 'error' };
  }
}

// Eligibility, plus the callout itself (numbers and updates) when there is one.
async function status(mint) {
  const info = await eligibility(mint);
  if (info.state !== 'done' || !info.calloutId) return info;
  const path = '/callout/' + info.calloutId;
  // The updates are the author's own replies. The callout itself says it has none (updateCount 0, updates []) even when it does.
  const [fresh, updates] = await Promise.all([
    call(path).then((r) => readCallout(r.body?.callout), () => null),
    call(path + '/replies?limit=200&filter=AUTHOR_ONLY').then((r) => (r.status === 200 && Array.isArray(r.body?.replies) ? readUpdates(r.body.replies) : null), () => null),
  ]);
  const callout = fresh ?? info.callout;
  return { ...info, callout: callout && { ...callout, updates } }; // null: could not be read
}

// The picture as the page sent it: { type, data } in base64
function asFile(image) {
  if (!IMAGE_TYPES.includes(image?.type) || typeof image.data !== 'string' || image.data.length > MAX_IMAGE * 1.4) return null;
  const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
  return new File([bytes], 'image.' + image.type.slice(6), { type: image.type });
}

async function upload(image) {
  try {
    const file = asFile(image);
    if (!file) return { ok: false, code: 'UNSUPPORTED_IMAGE' };
    const { status, body } = await call('/callout/image', { image: file });
    return readUpload(status, body);
  } catch {
    return { ok: false, code: 'UPLOAD' };
  }
}

// The pictures of a post: ids of ones already uploaded, or a single one sent inside it.
function pictures(msg) {
  const mediaIds = imageIds(msg.mediaIds);
  if (mediaIds.length) return { mediaIds };
  if (!msg.image) return {};
  const image = asFile(msg.image);
  if (!image) throw new Error('bad picture');
  return { image };
}

// One post at a time per coin, sent once. No clear answer means it may be live, so it is never retried here.
const posting = new Set();
async function once(mint, send) {
  if (posting.has(mint)) return { ok: false, code: 'BUSY' };
  posting.add(mint);
  try {
    return await send();
  } catch {
    return { ok: false, code: 'UNSURE' };
  } finally {
    posting.delete(mint);
  }
}

// What is wrong with a post before it is sent, or its pictures ready to go
function prepare(msg, check) {
  const code = check(msg.text);
  if (code) return { code };
  try {
    return { pics: pictures(msg) };
  } catch {
    return { code: 'UNSUPPORTED_IMAGE' };
  }
}

async function create(msg) {
  const { code, pics } = prepare(msg, checkThesis);
  if (code) return { ok: false, code };
  return once(msg.mint, async () => {
    const { status, body } = await call('/callout/create', { ...createBody(msg.mint, msg.text), ...pics });
    return readCreate(status, body, pics.mediaIds?.length);
  });
}

async function update(msg) {
  const { mint, text } = msg;
  const { code, pics } = prepare(msg, checkUpdate);
  if (code) return { ok: false, code };
  return once(mint, async () => {
    // Asked again here, so an update can only land on the user's own callout on this coin.
    const info = await eligibility(mint);
    if (info.state === 'login') return { ok: false, code: 'LOGIN' };
    if (info.state !== 'done' || !info.calloutId) return { ok: false, code: 'NO_CALLOUT' };
    const { status, body } = await call(`/callout/${info.calloutId}/replies`, { content: text.trim(), ...pics });
    return readUpdate(status, body, pics.mediaIds?.length);
  });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // Only our own content script, in the top frame of an Axiom tab.
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return;
  if (sender.origin !== 'https://axiom.trade' || !isMint(msg?.mint)) return;
  if (msg.type === 'status') status(msg.mint).then(reply);
  else if (msg.type === 'image') upload(msg.image).then(reply);
  else if (msg.type === 'create') create(msg).then(reply);
  else if (msg.type === 'update') update(msg).then(reply);
  else return;
  return true; // the reply comes later
});
