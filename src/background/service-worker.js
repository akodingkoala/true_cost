// Background service worker: owns the price-history database.
//
// Storage shape:
//   chrome.storage.local   "history:<productKey>" -> {
//                             name, currency, store,
//                             firstSeen: { price, at },
//                             points: [{ price, claimedOriginalPrice, at }, ...]
//                           }
//   chrome.storage.session "tab:<tabId>" -> "history:<productKey>"
//                           (which product each open tab is showing, so the popup can find it)
//
// productKey comes from the content script, e.g.
//   "shopify:edikted.com:123:456"          (store reader: store + product + color/size)
//   "https://www.target.com/p/..."         (general reader: link without ?query)

const MIN_GAP_MS = 6 * 60 * 60 * 1000; // record at most one point every 6h per product, unless price changed

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "PRICE_SEEN" && msg.payload?.productKey && sender.tab) {
    const { productKey, ...info } = msg.payload;
    const key = `history:${productKey}`;
    Promise.all([
      recordPrice(key, { ...info, store: new URL(sender.tab.url).hostname }),
      chrome.storage.session.set({ [`tab:${sender.tab.id}`]: key }),
    ])
      .then(() => sendResponse({ ok: true }))
      .catch((err) => {
        console.error("True Cost:", err);
        sendResponse({ ok: false });
      });
    return true; // keep the channel open for the async response
  }
});

// Forget a tab's product when the tab is closed.
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(`tab:${tabId}`);
});

async function recordPrice(key, { name, price, currency, claimedOriginalPrice, store, seenAt }) {
  const { [key]: existing } = await chrome.storage.local.get(key);

  const entry = existing || {
    name,
    currency,
    store,
    firstSeen: { price, at: seenAt },
    points: [],
  };

  const last = entry.points[entry.points.length - 1];
  const priceChanged = !last || last.price !== price;
  const longEnough = !last || seenAt - last.at > MIN_GAP_MS;

  if (priceChanged || longEnough) {
    entry.points.push({ price, claimedOriginalPrice, at: seenAt });
    entry.name = name;
    await chrome.storage.local.set({ [key]: entry });
  }
}
