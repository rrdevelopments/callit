# PF Callouts for Axiom

Post and update your **pump.fun callouts** without leaving **Axiom**. A free, open-source Chrome extension.

<img src="docs/card.png" width="640" alt="The card on Axiom and the popup with your callout">

Axiom's own callout posts with your Axiom account and needs a $100 position. This one posts on pump.fun, with your pump.fun account, from about $1.

## Install

Works in Chrome, Brave, Edge and other Chromium browsers. It takes about a minute.

1. **Download.** At the top of this page, press **Code**, then **Download ZIP**. Unzip it somewhere you will keep it: if you delete the folder, the extension goes with it.
2. **Open the extensions page.** Type `chrome://extensions` in the address bar and press Enter.
3. **Turn on Developer mode**, top right.
4. **Press Load unpacked**, top left, and pick the folder called **`extension`** inside the one you unzipped.
5. **Log in to [pump.fun](https://pump.fun)** in the same browser.
6. **Reload Axiom** and open any Solana coin. The card is in the trade panel, under "Make a callout".

<img src="docs/extensions-page.png" width="720" alt="The extensions page with Developer mode on and PF Callouts loaded">

## Use it

1. Hold at least about $1 of the coin.
2. Click **Callout on pump.fun**. A popup opens.
3. Say why, or leave it empty, and press **Post callout**. Add images with the picture button, by pasting them, or by dropping them on the popup.

In the way? Drag the popup by its top bar. Double-click the bar to put it back.

Once it is up, click the card again to see:

- likes, replies, reposts and views
- all your updates, also those posted on pump.fun, and a box to **post another**. pump.fun makes you wait 2 minutes between updates: the popup counts it down for you.

## It stays locked. Why?

| The card says | What to do |
|---|---|
| Log in to pump.fun | Click it, press **Log in to pump.fun**, come back. |
| Hold $1+ in your pump.fun wallet | Most often, you bought with a different wallet. pump.fun only counts the wallet of the account you are logged in with. Just bought? Give it about 10 seconds. |
| pump.fun cooldown / No callouts left | pump.fun's own limits. Nothing to fix here. |
| Could not reach pump.fun | Click it and press **Try again**. If it keeps happening, pump.fun may have changed something: open an issue. |

No card at all? Reload the Axiom page. It only shows on Solana coins.

## Is it safe?

The whole extension is four small files in [`extension`](extension), so you can read it.

- **No keys, no trades.** It cannot see your wallets, sign anything or buy anything.
- **Your login stays in your browser.** It uses the pump.fun session you already have, and never reads, stores or sends it anywhere.
- **Only you can post.** One press, one post. Scripts on the page cannot press it, and nothing is ever posted for you.
- **Typing is safe.** What you type never reaches Axiom's trading hotkeys.
- **It refuses private keys.** If you paste one by accident, it is not posted.
- **It talks to pump.fun and nothing else.** Images go to pump.fun as soon as you add them, and show to others once you post. No server, no analytics, no remote code.

It asks Chrome for two things: to show a card on `axiom.trade`, and to talk to `frontend-api-v3.pump.fun`.

## Fine print

Not affiliated with pump.fun or Axiom. Callouts are public and posted under your name. pump.fun's [callout terms](https://pump.fun/docs/callout-reward-terms) apply to them: no bots, and nothing misleading. Nothing here is financial advice.

MIT licence.
