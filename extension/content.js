// Two pieces on Axiom's coin page. The card sits under Axiom's own "Make a callout" card, or floats bottom right when that is not
// there. Pressing it opens the popup next to it: the callout, its numbers, its updates and the box to write in.
(() => {
  const MINT_IN_PATH = /^\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})(?:\/|$)/;
  const AXIOM_CARD = 'button[aria-label="Make a callout"], button[aria-label="Hide callouts"]';
  const MAX = 2000;
  const UPDATE_COOLDOWN_MS = 120_000; // pump.fun's own, between two updates
  const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_IMAGE = 15 * 1024 * 1024;
  const IMAGE_LIFE_MS = 25 * 60_000; // an uploaded picture that waits longer than this is sent again

  const DENIED = {
    INSUFFICIENT_BALANCE: 'Hold $1+ in your pump.fun wallet to unlock',
    WALLET_NOT_LINKED: 'This wallet is not linked to your pump.fun account',
    COOLDOWN: 'pump.fun cooldown, try again in a bit',
    RESTRICTED: 'pump.fun has restricted your callouts',
    MAYHEM_NOT_COMPLETED: 'Locked until this coin leaves mayhem mode',
    ATTEMPT_LIMIT: 'No callouts left on this coin',
  };
  const FAILED = {
    ...DENIED,
    LOGIN: 'Your pump.fun login expired. Log in and try again.',
    SECRET: 'That looks like a private key or a transaction id. Remove it.',
    TOO_LONG: 'Too long: 2000 characters at most.',
    EMPTY: 'Write something first.',
    INVALID_CONTENT: 'pump.fun refused this text.',
    SPAM_RESTRICTED: 'pump.fun is limiting your posts right now.',
    DUPLICATE_CALLOUT: 'You already called this coin out.',
    NO_ELIGIBLE_WALLET: 'Your pump.fun account has no wallet that can post.',
    USER_BANNED: 'This pump.fun account is banned.',
    PRICE_UNAVAILABLE: 'pump.fun has no price for this coin yet. Try again soon.',
    CALLOUT_MODERATED: 'pump.fun took this callout down.',
    NO_CALLOUT: 'pump.fun cannot find your callout yet. Try again in a moment.',
    HTTP_404: 'pump.fun cannot find your callout yet. Try again in a moment.',
    HTTP_409: 'pump.fun is still setting up this callout. Try again in a moment.',
    UPLOAD: 'The image did not upload. Add it again.',
    HTTP_413: 'That image is too big: 15 MB at most.',
    UNSUPPORTED_IMAGE: 'pump.fun cannot use that image. Try a JPG, PNG, WebP or GIF.',
    MEDIA_REJECTED: 'pump.fun refused that image.',
    MEDIA_NOT_CLEAN: 'pump.fun refused that image.',
    INVALID_MEDIA_IDS: 'pump.fun refused the images. Remove them and add them again.',
    MEDIA_EXPIRED: 'The images expired. Remove them and add them again.',
    MEDIA_RATE_LIMITED: 'Too many images in a short time. Try again in a minute.',
    IMAGES_DISABLED: 'pump.fun is not taking images right now.',
    BUSY: 'Already posting…',
    UNSURE: 'No clear answer from pump.fun. Check your callout there before trying again.',
    RELOAD: 'The extension was updated. Reload this page.',
  };

  const host = document.createElement('pf-callout');
  const pop = document.createElement('pf-callout-popup');
  const box = document.createElement('textarea'); // slotted, so the page sees a real textarea and not our host element

  // ---- Keyboard guard -------------------------------------------------------------------------------------------------------
  // Axiom has trading hotkeys. Nothing typed in here may reach them. This runs at document_start, so these capture listeners on
  // window come before any of the page's. The second layer is the slotted textarea: any handler that did see the event would see
  // a focused text field. The third is below: nothing takes the focus away from the textarea, or hides it, while it has it.
  const ours = (e) => e.target === host || e.target === pop || e.target === box;
  for (const type of ['keydown', 'keypress', 'keyup', 'paste', 'copy', 'cut', 'beforeinput', 'input']) {
    window.addEventListener(
      type,
      (e) => {
        if (!ours(e)) return;
        e.stopImmediatePropagation();
        if (type === 'input') tick();
        if (type === 'paste' && e.isTrusted && e.clipboardData.files.length && !e.clipboardData.getData('text/plain')) {
          e.preventDefault();
          addImages(e.clipboardData.files);
        }
        if (type === 'keydown' && e.isTrusted && e.key === 'Escape') close();
      },
      true,
    );
  }

  // ---- Markup: pump.fun's colours and shapes ----------------------------------------------------------------------------------
  // !important on :host, or the page's own reset ("* { padding: 0 }") wins.
  const BASE = `
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; text-align: left; }
    button:focus-visible { outline: 2px solid #66ff99; outline-offset: 1px; }`;
  const PIC_TALL = 220; // px, the tallest a picture alone in a post gets
  const FONT = '"Geist Variable", Geist, Inter, system-ui, sans-serif';
  const PILL = (size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(45 12 12)">
    <path d="M7 12V7a5 5 0 0 1 10 0v5z" fill="#fcfcfc"/><path d="M7 12h10v5a5 5 0 0 1-10 0z" fill="#66ff99"/></g></svg>`;

  const cardRoot = host.attachShadow({ mode: 'closed' });
  cardRoot.innerHTML = `
    <style>${BASE}
      :host { all: initial !important; display: block !important; box-sizing: border-box !important; width: 100% !important;
        padding: 0 8px 8px !important; background: #1a1c23 !important; font-family: ${FONT} !important; color: #ebebeb !important; }
      :host([floating]) { position: fixed !important; right: 12px !important; bottom: 40px !important; width: 320px !important; padding: 8px !important;
        z-index: 900 !important; border-radius: 14px !important; box-shadow: 0 0 0 1px #2b2e38, 0 8px 30px rgba(0, 0, 0, .45) !important; }
      :host([hidden]) { display: none !important; }
      .card { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; padding: 9px 11px; border-radius: 12px;
        border: 1px solid rgba(102, 255, 153, .14); background: rgba(102, 255, 153, .05); transition: background .125s, border-color .125s; }
      .card:hover, .card[aria-expanded="true"] { background: rgba(102, 255, 153, .09); border-color: rgba(102, 255, 153, .3); }
      .card.off > * { opacity: .6; }
      .pill { flex: none; position: relative; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 9px;
        border: 1px solid rgba(102, 255, 153, .22); background: rgba(102, 255, 153, .1); }
      .dot { position: absolute; right: -3px; top: -3px; width: 9px; height: 9px; border-radius: 50%; background: #757c8a; box-shadow: 0 0 0 2px #1a1c23; }
      .dot.ready, .dot.done { background: #66ff99; } .dot.wait { background: #ffc24d; }
      .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .title { font-size: 13px; line-height: 16px; font-weight: 500; }
      .sub { font-size: 11px; line-height: 14px; color: #9196a1; font-variant-numeric: tabular-nums; }
    </style>
    <button class="card" type="button" aria-expanded="false">
      <span class="pill">${PILL(18)}<i class="dot"></i></span>
      <span class="text"><span class="title"></span><span class="sub"></span></span>
    </button>`;

  const popRoot = pop.attachShadow({ mode: 'closed' });
  popRoot.innerHTML = `
    <style>${BASE}
      :host { all: initial !important; display: none !important; }
      :host([open]) { display: block !important; position: fixed !important; left: var(--x, 12px) !important; top: var(--y, 12px) !important;
        z-index: 900 !important; width: 340px !important; max-width: calc(100vw - 16px) !important; font: 13px/18px ${FONT} !important; color: #ebebeb !important; }
      .box { display: flex; flex-direction: column; max-height: min(680px, calc(100vh - 16px)); border-radius: 14px; background: #0e0f11;
        border: 1px solid #24272d; box-shadow: 0 12px 40px rgba(0, 0, 0, .6); overflow: hidden; }
      .head { flex: none; display: flex; align-items: center; gap: 8px; padding: 11px 12px; border-bottom: 1px solid #1c1e22; cursor: grab; touch-action: none; user-select: none; }
      .head:active { cursor: grabbing; }
      .head b { font-size: 14px; font-weight: 600; }
      .coin { flex: 1; min-width: 0; font-size: 12px; color: #757c8a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .close { width: 24px; height: 24px; border-radius: 6px; text-align: center; font-size: 16px; line-height: 22px; color: #9196a1; }
      .close:hover { background: #1e2024; color: #ebebeb; }
      .body { min-height: 0; padding: 12px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #2b2e34 transparent; }
      .msg { color: #c7cad1; }
      .go { display: block; width: 100%; margin-top: 10px; padding: 9px; border-radius: 8px; background: #66ff99; color: #052e16; font-weight: 600; text-align: center; }
      .go.dim { background: #1e2024; color: #ebebeb; }
      .post { display: flex; gap: 10px; }
      .post + .post { margin-top: 12px; }
      .rail { flex: none; display: flex; flex-direction: column; align-items: center; gap: 4px; }
      .rail i { flex: 1; width: 2px; border-radius: 1px; background: #24272d; }
      .post:last-child .rail i { display: none; }
      .face { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: rgba(102, 255, 153, .12); color: #66ff99; font-size: 13px; font-weight: 600; overflow: hidden; }
      .face img { width: 100%; height: 100%; object-fit: cover; }
      .pics { display: grid; gap: 2px; margin-top: 8px; border-radius: 12px; overflow: hidden; background: #24272d; }
      .pics img { display: block; width: 100%; height: 100%; min-height: 0; object-fit: cover; cursor: pointer; background: #15161a; }
      .pics.n1 { width: fit-content; max-width: 100%; }
      .pics.n1 img { width: auto; max-width: 100%; height: auto; max-height: ${PIC_TALL}px; }
      .pics.n2, .pics.n3, .pics.n4, .pics.n5 { aspect-ratio: 16 / 9; grid-template-columns: repeat(6, 1fr); grid-auto-rows: minmax(0, 1fr); }
      .pics img { grid-column: span 3; }
      .pics.n1 img { grid-column: auto; }
      .pics.n3 img:first-child { grid-row: span 2; }
      .pics.n5 img:nth-child(n + 3) { grid-column: span 2; }
      .main { flex: 1; min-width: 0; }
      .by { font-weight: 600; } .by span { font-weight: 400; color: #757c8a; }
      .words { margin-top: 1px; white-space: pre-wrap; overflow-wrap: anywhere; }
      .words.none { color: #757c8a; }
      .words a { color: #66ff99; text-decoration: none; } .words a:hover { text-decoration: underline; }
      .counts { display: flex; gap: 22px; margin-top: 7px; font-size: 12px; color: #757c8a; }
      .counts span { display: flex; align-items: center; gap: 5px; }
      .compose { flex: none; padding: 12px; }
      .body:not([hidden]) + .compose { border-top: 1px solid #1c1e22; }
      .field { padding: 9px 10px; border: 1px solid #24272d; border-radius: 10px; background: #15161a; }
      .field:focus-within { border-color: rgba(102, 255, 153, .5); }
      ::slotted(textarea) { all: initial !important; display: block !important; box-sizing: border-box !important; width: 100% !important;
        height: 66px !important; resize: none !important; font: 13px/18px ${FONT} !important; color: #ebebeb !important; caret-color: #66ff99 !important;
        white-space: pre-wrap !important; overflow-wrap: anywhere !important; cursor: text !important; }
      .thumbs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .thumbs:empty { display: none; }
      .thumb { position: relative; width: 56px; height: 56px; border-radius: 10px; overflow: hidden; background: #24272d; }
      .thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .thumb.up img { opacity: .35; }
      .thumb.up::after { content: ""; position: absolute; inset: 19px; border-radius: 50%; border: 2px solid #66ff99; border-right-color: transparent; animation: spin .8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      .thumb button { position: absolute; z-index: 1; right: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: rgba(0, 0, 0, .75); color: #fff; font-size: 13px; line-height: 17px; text-align: center; }
      .box.over .field { border-color: #66ff99; background: rgba(102, 255, 153, .08); }
      .add { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; color: #9196a1; }
      .add:hover { background: #1e2024; color: #66ff99; }
      .add[aria-disabled="true"] { opacity: .35; cursor: default; }
      .row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
      .hint { flex: 1; min-width: 0; font-size: 12px; line-height: 15px; color: #757c8a; font-variant-numeric: tabular-nums; }
      .hint.wait { color: #ffc24d; }
      .count { font-size: 11px; color: #757c8a; font-variant-numeric: tabular-nums; }
      .send { padding: 7px 14px; border-radius: 8px; background: #66ff99; color: #052e16; font-weight: 600; white-space: nowrap; }
      .send:hover { background: #8bffb2; }
      .send[aria-disabled="true"], .send[aria-disabled="true"]:hover { background: #1e2024; color: #757c8a; cursor: default; }
      .note { margin-top: 8px; font-size: 12px; line-height: 16px; color: #ff6680; }
      .note:empty { display: none; }
      .view { flex: none; padding: 9px 12px; border-top: 1px solid #1c1e22; font-size: 12px; color: #9196a1; text-align: center; }
      .view:hover { color: #66ff99; }
    </style>
    <div class="box" role="dialog" aria-label="pump.fun callout">
      <div class="head">${PILL(18)}<b>Callout</b><span class="coin"></span><button class="close" type="button" aria-label="Close callout">×</button></div>
      <div class="body"></div>
      <div class="compose">
        <div class="field"><slot></slot><div class="thumbs"></div></div>
        <input class="file" type="file" accept="${IMAGE_TYPES.join()}" multiple hidden>
        <div class="row"><button class="add" type="button" aria-label="Add image" title="Add image (or paste it, or drop it here)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l5-5 4 4 3-3 5 5"/></svg></button><span class="hint"></span><span class="count"></span><button class="send" type="button"></button></div>
        <div class="note" role="alert"></div>
      </div>
      <button class="view" type="button">View on pump.fun ↗</button>
    </div>`;

  const inCard = (s) => cardRoot.querySelector(s);
  const inPop = (s) => popRoot.querySelector(s);
  const el = {
    card: inCard('.card'), dot: inCard('.dot'), title: inCard('.title'), sub: inCard('.sub'),
    head: inPop('.head'), coin: inPop('.coin'), close: inPop('.close'), body: inPop('.body'), compose: inPop('.compose'), hint: inPop('.hint'),
    count: inPop('.count'), send: inPop('.send'), box: inPop('.box'), add: inPop('.add'), file: inPop('.file'), thumbs: inPop('.thumbs'), note: inPop('.note'), view: inPop('.view'),
  };

  box.maxLength = MAX;
  box.setAttribute('aria-label', 'pump.fun callout text');
  box.spellcheck = true;
  pop.append(box);

  // Everything from pump.fun goes in as text, never as HTML.
  function h(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids);
    return e;
  }
  const ICONS = {
    replies: 'M4 5h16v11H11l-4 4v-4H4z',
    reposts: 'M7 7h11v6M18 17H6v-6M15 4l3 3-3 3M9 20l-3-3 3-3',
    likes: 'M12 20S4 15 4 9.5A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.5C20 15 12 20 12 20z',
    views: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  };
  // Links can be clicked, and are cut short the way pump.fun does it.
  function linked(text) {
    return text.split(/(https?:[/]{2}[^\s<>"]*[^\s<>".,;:!?)\]])/).map((s, i) => {
      if (i % 2 === 0) return s;
      const name = s.replace(/^https?:[/]{2}(www[.])?/, '');
      const a = h('a', '', name.length > 30 ? name.slice(0, 27) + '…' : name);
      a.href = a.title = s;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    });
  }
  const SVG = 'http://www.w3.org/2000/svg';
  function count(kind, n) {
    const svg = document.createElementNS(SVG, 'svg');
    const path = document.createElementNS(SVG, 'path');
    const look = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round' };
    for (const [k, v] of Object.entries(look)) svg.setAttribute(k, v);
    path.setAttribute('d', ICONS[kind]);
    svg.append(path);
    const e = h('span', '', svg, n.toLocaleString('en-US'));
    e.title = kind;
    return e;
  }

  // Pictures already on screen are used again, so a redraw does not make them blink.
  let pictures = new Map();
  function picture(url, key, reuse) {
    const old = pictures.get(key + url);
    const img = old ?? document.createElement('img');
    reuse.set(key + url, img);
    if (!old) {
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => img.remove());
      img.src = url;
    }
    return img;
  }

  // ---- State ----------------------------------------------------------------------------------------------------------------
  let mint = null; // the coin in the address bar
  let info = { state: 'loading' };
  let busy = false;
  let checkNo = 0; // drops answers for a coin the user already left
  let lastCheck = 0;
  let lockedSince = 0;
  let cooldownEnd = 0;
  let shots = []; // the pictures in the box: { file, url, listed, up, mediaId, at }
  let posted = { mint: null, at: 0 }; // pump.fun can take a moment to see a new callout

  const currentMint = () => MINT_IN_PATH.exec(location.pathname)?.[1] ?? null;
  const short = (m) => m.slice(0, 4) + '…' + m.slice(-4);
  const ticker = () => /^(\S{1,20}) [↑↓]/.exec(document.title)?.[1] ?? null;
  const age = (t) => {
    const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
    return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : Math.floor(s / 86400) + 'd';
  };
  const clock = (ms) => {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const waitMs = () => Math.max(0, cooldownEnd - Date.now());
  const isOpen = () => pop.hasAttribute('open');
  // What the box would post right now
  const mode = () => (info.state === 'ready' ? 'create' : info.state === 'done' && info.calloutId ? 'update' : null);

  async function ask(msg) {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch {
      return null; // the extension was reloaded under this page
    }
  }

  async function check() {
    if (!mint) return;
    const no = ++checkNo;
    lastCheck = Date.now();
    const answer = (await ask({ type: 'status', mint })) ?? { state: 'reload' };
    if (no !== checkNo || busy) return;
    const justPosted = posted.mint === mint && Date.now() - posted.at < 60_000;
    if (justPosted && answer.state !== 'done') return; // never offer a second callout because pump.fun is slow to see the first
    if (answer.state === 'error' && info.state === 'done') return; // a failed refresh keeps what is on screen
    const before = info.callout?.updates.length ?? 0;
    if (answer.callout && !answer.callout.updates) answer.callout.updates = (info.calloutId === answer.calloutId && info.callout?.updates) || [];
    info = answer;
    if (info.state === 'denied') lockedSince ||= Date.now();
    else lockedSince = 0;
    if (info.cooldown) cooldownEnd = Math.max(cooldownEnd, Date.now() + info.cooldown * 1000);
    const last = info.callout?.updates[0]?.createdAt;
    if (last) cooldownEnd = Math.max(cooldownEnd, Math.min(last, Date.now()) + UPDATE_COOLDOWN_MS);
    render();
    if (isOpen() && (info.callout?.updates.length ?? 0) > before) toLatest();
  }
  const toLatest = () => (el.body.scrollTop = el.body.scrollHeight);

  function close() {
    const focused = document.activeElement === box;
    pop.removeAttribute('open');
    if (focused) box.blur();
    render();
  }
  function open() {
    pop.setAttribute('open', '');
    el.note.textContent = '';
    render();
    if (info.callout?.updates.length) toLatest();
    if (!el.compose.hidden) box.focus({ preventScroll: true });
    if (Date.now() - lastCheck > 5000) check();
  }

  // ---- Pictures in the box --------------------------------------------------------------------------------------------------
  // Where pump.fun takes several, each one goes up as soon as it is added, and the post carries their ids. A GIF, or a coin that
  // takes a single picture: it goes up inside the post.
  const limit = () => info.maxImages ?? 1;

  const base64 = (file) =>
    new Promise((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1));
      r.onerror = () => fail(r.error);
      r.readAsDataURL(file);
    });
  const packed = async (file) => ({ type: file.type, data: await base64(file) });

  function addImages(files) {
    if (busy || !mode()) return;
    el.note.textContent = '';
    for (const file of files) {
      const listed = limit() > 1 && file.type !== 'image/gif';
      const room = listed && shots.every((s) => s.listed) ? limit() : 1;
      if (!IMAGE_TYPES.includes(file.type)) el.note.textContent = FAILED.UNSUPPORTED_IMAGE;
      else if (file.size > MAX_IMAGE) el.note.textContent = FAILED.HTTP_413;
      else if (shots.length >= room) el.note.textContent = limit() > 1 ? `Up to ${limit()} images, or one GIF.` : 'One image here.';
      else {
        const shot = { file, url: URL.createObjectURL(file), listed, up: false, mediaId: null, at: 0 };
        shots.push(shot);
        if (listed) upload(shot);
      }
    }
    drawShots();
  }

  async function upload(shot) {
    shot.up = true;
    const res = (await packed(shot.file).then((image) => ask({ type: 'image', mint, image }), () => ({ ok: false, code: 'UPLOAD' }))) ?? { ok: false, code: 'RELOAD' };
    if (!shots.includes(shot)) return;
    shot.up = false;
    if (res.ok) [shot.mediaId, shot.at] = [res.mediaId, Date.now()];
    else {
      shots = shots.filter((s) => s !== shot);
      el.note.textContent = FAILED[res.code] ?? FAILED.UPLOAD;
    }
    drawShots();
  }

  function drawShots() {
    el.thumbs.replaceChildren(
      ...shots.map((shot) => {
        const img = h('img');
        const x = h('button', '', '×');
        img.src = shot.url;
        x.type = 'button';
        x.setAttribute('aria-label', 'Remove image');
        x.addEventListener('click', (e) => {
          if (!e.isTrusted || busy) return;
          shots = shots.filter((s) => s !== shot);
          box.focus({ preventScroll: true }); // this button is going away: keys stay in here
          drawShots();
        });
        return h('div', shot.up ? 'thumb up' : 'thumb', img, x);
      }),
    );
    tick();
    position();
  }

  // ---- Drawing --------------------------------------------------------------------------------------------------------------
  function render() {
    const locked = DENIED[info.code] ?? 'pump.fun does not allow it right now';
    const sub = {
      loading: 'Checking…',
      login: 'Log in to pump.fun to unlock',
      ready: 'Your pump.fun followers will see it',
      denied: locked,
      reload: 'Extension updated, reload the page',
      error: 'Could not reach pump.fun',
    };
    el.title.textContent = info.state === 'done' ? 'Called out on pump.fun' : 'Callout on pump.fun';
    el.sub.textContent = sub[info.state] ?? '';
    el.card.classList.toggle('off', !['ready', 'done', 'login'].includes(info.state));
    el.card.setAttribute('aria-expanded', String(isOpen()));

    el.coin.textContent = mint ? `${ticker() ? '$' + ticker() + ' ' : ''}${short(mint)}` : '';
    const reuse = new Map();
    el.body.replaceChildren(...body(locked, reuse));
    pictures = reuse;
    el.body.hidden = !el.body.childNodes.length;
    // Never hide the box under someone who is typing: the next key would go to Axiom's hotkeys.
    el.compose.hidden = !mode() && document.activeElement !== box;
    el.view.hidden = info.state !== 'done';
    box.placeholder = mode() === 'update' ? 'Post an update…' : 'Why are you in this coin? (optional)';
    tick();
    position();
  }

  // The middle of the popup
  function body(locked, reuse) {
    const msg = (text) => h('div', 'msg', text);
    const go = (label, act, dim) => {
      const b = h('button', dim ? 'go dim' : 'go', label);
      b.type = 'button';
      b.addEventListener('click', (e) => e.isTrusted && act());
      return b;
    };

    if (info.state === 'loading') return [msg('Checking with pump.fun…')];
    if (info.state === 'login') return [msg('Log in to pump.fun in this browser, then come back to this tab.'), go('Log in to pump.fun', () => view('https://pump.fun/'))];
    if (info.state === 'reload') return [msg('The extension was updated.'), go('Reload the page', () => location.reload())];
    if (info.state === 'error') return [msg('Could not reach pump.fun.'), go('Try again', check, true)];
    if (info.state === 'denied') return [msg(locked + '.'), go('Check again', check, true)];
    if (info.state === 'ready') return []; // just the box to write in

    const mine = info.callout;
    if (!mine) return [msg('Your callout is live on pump.fun.')];
    const name = info.username || 'You';
    let nth = 0;
    const post = (when, words, images, ...rest) => {
      nth++;
      const face = h('div', 'face', info.avatar ? picture(info.avatar, nth, reuse) : name[0].toUpperCase());
      const main = h('div', 'main', h('div', 'by', name, h('span', '', when ? ` · ${age(when)}` : '')));
      if (words || !images.length) main.append(h('div', words ? 'words' : 'words none', ...(words ? linked(words) : ['No text'])));
      if (images.length) {
        const pics = images.map(({ url, ratio }, i) => {
          const img = picture(url, nth + '-' + i, reuse);
          if (images.length === 1 && ratio) img.style.cssText = `aspect-ratio: ${ratio}; width: ${Math.round(PIC_TALL * ratio)}px`; // keeps its place while it loads
          img.onclick = (e) => e.isTrusted && view(url);
          return img;
        });
        main.append(h('div', 'pics n' + images.length, ...pics));
      }
      main.append(...rest);
      return h('div', 'post', h('div', 'rail', face, h('i')), main);
    };
    const counts = h('div', 'counts', count('replies', mine.replies), count('reposts', mine.reposts), count('likes', mine.likes));
    if (mine.views != null) counts.append(count('views', mine.views));
    return [
      post(mine.createdAt, mine.thesis, mine.images, counts),
      ...[...mine.updates].reverse().map((u) => post(u.createdAt, u.content, u.images, h('div', 'counts', count('replies', u.replies), count('likes', u.likes)))),
    ];
  }

  // The parts that move every second, or on every key
  function tick() {
    const wait = waitMs();
    const what = mode();
    const blocked = info.state === 'done' && info.blocked ? DENIED[info.blocked] : null;
    const cooling = what === 'update' && wait > 0;

    if (info.state === 'done') el.sub.textContent = blocked ?? (cooling ? `Next update in ${clock(wait)}` : 'Post an update');
    if (info.state === 'denied' && info.code === 'COOLDOWN' && wait) el.sub.textContent = `pump.fun cooldown, ${clock(wait)} left`;
    el.dot.className = 'dot ' + (cooling || info.code === 'COOLDOWN' ? 'wait' : blocked ? '' : info.state);

    const uploading = shots.some((s) => s.up);
    for (const s of shots) if (s.mediaId && !s.up && !busy && Date.now() - s.at > IMAGE_LIFE_MS) upload(s);

    el.hint.textContent = !what ? 'Locked right now' : (blocked ?? (cooling ? `Next update in ${clock(wait)}` : uploading ? 'Uploading…' : what === 'create' && info.username ? `Posting as ${info.username}` : ''));
    el.add.setAttribute('aria-disabled', String(busy || !what || shots.length >= (shots.some((s) => !s.listed) ? 1 : limit())));
    el.hint.classList.toggle('wait', cooling && !blocked);
    el.count.textContent = box.value.length > MAX - 300 ? `${box.value.length}/${MAX}` : '';
    el.send.textContent = busy ? 'Posting…' : what === 'update' ? 'Post update' : 'Post callout';
    // Not the real `disabled`: pressing a disabled button moves the focus to the page, and the next key with it.
    el.send.setAttribute('aria-disabled', String(busy || !what || uploading || (what === 'update' && (cooling || !!blocked || !box.value.trim()))));
    box.readOnly = busy; // not `disabled`, for the same reason
  }

  // The popup stays where the user dragged it. Until then it goes left of the card, over the chart's edge, or above it where
  // there is no room.
  const SPOT = 'pf-callouts-spot';
  let spot = null; // { x, y }, its top left corner
  try {
    const s = JSON.parse(localStorage.getItem(SPOT));
    if (Number.isFinite(s?.x) && Number.isFinite(s?.y)) spot = { x: s.x, y: s.y };
  } catch {}

  function position() {
    if (!isOpen()) return;
    const wide = pop.offsetWidth;
    const tall = pop.offsetHeight;
    const fit = (v, size, max) => Math.max(8, Math.min(v, max - size - 8));
    let at = spot;
    if (!at) {
      const card = host.getBoundingClientRect();
      const beside = card.left - wide - 10 >= 8;
      at = beside ? { x: card.left - wide - 10, y: card.top } : { x: card.left, y: card.top - tall - 8 };
    }
    pop.style.setProperty('--x', fit(at.x, wide, innerWidth) + 'px');
    pop.style.setProperty('--y', fit(at.y, tall, innerHeight) + 'px');
  }

  // Drag it by its top bar. Double-click the bar to put it back.
  let drag = null;
  const keepSpot = () => {
    try {
      if (spot) localStorage.setItem(SPOT, JSON.stringify(spot));
      else localStorage.removeItem(SPOT);
    } catch {}
  };
  el.head.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted || e.button !== 0 || e.target === el.close) return;
    const at = pop.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: at.left, top: at.top, moved: false };
    el.head.setPointerCapture(e.pointerId); // or the chart, an iframe, takes the mouse
  });
  el.head.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved ||= Math.hypot(dx, dy) > 3;
    if (!drag.moved) return;
    spot = { x: drag.left + dx, y: drag.top + dy };
    position();
  });
  el.head.addEventListener('lostpointercapture', () => {
    if (drag?.moved) {
      if (isOpen()) {
        const at = pop.getBoundingClientRect();
        spot = { x: at.left, y: at.top }; // inside the window
      }
      keepSpot();
    }
    drag = null;
  });
  el.head.addEventListener('dblclick', (e) => {
    if (!e.isTrusted || e.target === el.close) return;
    spot = null;
    keepSpot();
    position();
  });

  // ---- Clicks: only real ones. A script on the page cannot press these buttons. -----------------------------------------------
  const view = (url) => window.open(url, '_blank', 'noopener');

  // A press on a button must not take the focus from the textarea.
  for (const r of [cardRoot, popRoot]) r.addEventListener('mousedown', (e) => e.target !== box && e.preventDefault());

  el.card.addEventListener('click', (e) => e.isTrusted && (isOpen() ? close() : open()));
  el.close.addEventListener('click', (e) => e.isTrusted && close());
  el.view.addEventListener('click', (e) => e.isTrusted && view(`https://pump.fun/${info.calloutId ? `callouts/${mint}/${info.calloutId}` : `coin/${mint}`}`));

  el.add.addEventListener('click', (e) => {
    if (!e.isTrusted || el.add.getAttribute('aria-disabled') === 'true') return;
    box.focus({ preventScroll: true });
    el.file.click();
  });
  el.file.addEventListener('change', () => {
    addImages([...el.file.files]);
    el.file.value = '';
  });
  // Dropping a picture on the popup. The page must not see it: the browser, or Axiom, would open it.
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    popRoot.addEventListener(type, (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      el.box.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && e.isTrusted) addImages(e.dataTransfer.files);
    });
  }

  el.send.addEventListener('click', async (e) => {
    const what = mode();
    tick();
    if (!e.isTrusted || busy || !what || el.send.getAttribute('aria-disabled') === 'true') return;
    const target = mint;
    if (!target || target !== currentMint()) return sync(); // the page moved to another coin: never post on the wrong one
    const text = box.value;
    box.focus({ preventScroll: true }); // keys stay in here while it posts
    busy = true;
    checkNo++; // a status asked for before the post must not undo what comes after it
    el.note.textContent = '';
    tick();
    const sent = shots;
    const inside = sent.find((s) => !s.listed);
    const post = async () => ask({ type: what, mint: target, text, mediaIds: sent.map((s) => s.mediaId).filter(Boolean), image: inside ? await packed(inside.file) : null });
    const res = (await post().catch(() => ({ ok: false, code: 'UPLOAD' }))) ?? { ok: false, code: 'RELOAD' };
    busy = false;
    if (target !== mint) return check(); // left the coin while it was posting: look at the one on screen
    if (res.ok) {
      box.value = '';
      shots = [];
      if (res.lost) el.note.textContent = 'Posted, but pump.fun left out an image.';
      const images = sent.map((s) => ({ url: s.url, ratio: null }));
      const now = Date.now();
      if (what === 'create') {
        posted = { mint: target, at: now };
        const callout = { thesis: text.trim(), createdAt: now, likes: 0, replies: 0, reposts: 0, views: null, images, updates: [] };
        info = { ...info, state: 'done', calloutId: res.calloutId, callout, blocked: null };
      } else {
        cooldownEnd = now + UPDATE_COOLDOWN_MS;
        info.callout?.updates.unshift({ content: text.trim(), createdAt: now, likes: 0, replies: 0, images });
      }
    } else {
      if (res.code === 'COOLDOWN' && what === 'update' && !waitMs()) cooldownEnd = Date.now() + UPDATE_COOLDOWN_MS;
      el.note.textContent = FAILED[res.code] ?? `pump.fun said no (${res.code}).`;
    }
    drawShots();
    render();
    if (res.ok) toLatest();
    setTimeout(() => target === mint && !busy && check(), 4000); // the real numbers, or what really happened
  });

  // ---- Keep the card on the page and on the right coin ----------------------------------------------------------------------
  function place() {
    const axiom = [...document.querySelectorAll(AXIOM_CARD)].find((b) => b.offsetParent && b.parentElement);
    if (axiom) {
      const wrap = axiom.parentElement;
      if (wrap.nextSibling !== host) wrap.after(host);
      host.removeAttribute('floating');
    } else if (document.body && (!host.isConnected || !host.hasAttribute('floating'))) {
      document.body.append(host);
      host.setAttribute('floating', '');
    }
    if (document.body && pop.parentElement !== document.body) document.body.append(pop);
  }

  // Seconds until pump.fun is asked again
  function every() {
    if (info.state === 'denied') return Date.now() - lockedSince > 180_000 ? 30 : 10; // so buying unlocks it by itself
    if (info.state === 'done') return isOpen() ? 15 : 60; // likes, replies, updates
    return Infinity;
  }

  function sync() {
    const now = currentMint();
    if (now !== mint) {
      mint = now;
      checkNo++;
      info = { state: 'loading' };
      lockedSince = 0;
      cooldownEnd = 0;
      box.value = '';
      shots = [];
      drawShots();
      el.note.textContent = '';
      close();
      check();
    }
    host.hidden = !mint;
    if (!mint) return;
    place();
    tick();
    position();
    if (!document.hidden && !busy && Date.now() - lastCheck > every() * 1000) check();
  }

  // Coming back from pump.fun after logging in or posting there.
  window.addEventListener('focus', () => {
    if (mint && !busy && !['ready', 'loading'].includes(info.state) && Date.now() - lastCheck > 2000) check();
  });

  render();
  sync();
  setInterval(sync, 400);
})();
