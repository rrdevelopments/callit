## CA: Not released yet

# callit

Post and update your **pump.fun callouts** without leaving **Axiom**. A free, open-source Chrome extension.

https://github.com/user-attachments/assets/27c96fda-89df-4ea4-9b2c-12b7f7de9ec2

## Install

Works in Chrome, Brave, Edge and other Chromium browsers. It takes about a minute.

1. **Download.** At the top of this page, press **Code**, then **Download ZIP**. Unzip it somewhere you will keep it: if you delete the folder, the extension goes with it.
2. **Open the extensions page.** Type `chrome://extensions` in the address bar and press Enter.
3. **Turn on Developer mode**, top right.
4. **Press Load unpacked**, top left, and pick the folder called **`extension`** inside the one you unzipped:

   <img src="docs/pick-folder.png" width="720" alt="Choosing the folder called extension, inside callit-main">

5. **Log in to [pump.fun](https://pump.fun)** in the same browser.
6. **Reload Axiom** and open any Solana coin. The card is in the trade panel, under "Make a callout".

## Use it

1. Hold at least about $1 of the coin.
2. Click **Callout on pump.fun**.
3. Type your callout and press **Post callout**. Add images with the picture button, by pasting them, or by dropping them on the popup.

In the way? Drag the popup by its top bar. Double-click the bar to put it back.

<img src="docs/card.png" width="640" alt="The card on Axiom and the popup with your callout">

Once it is up, click the card again to see your likes, replies, reposts and views, and to **post updates**. pump.fun makes you wait 2 minutes between them: the popup counts it down for you.

## Is it safe?

Yes. It can't see your keys or make trades, and it only posts when you press the button. It uses the pump.fun login already in your browser and talks to nothing but pump.fun. The code is four small files in [`extension`](extension): see for yourself.
