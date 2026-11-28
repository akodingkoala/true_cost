// Runs on every page. If the page looks like a product, send its price to the
// background worker, which saves it to the price history.
//
// Store-specific readers are tried first (more accurate, and they can find the
// "was" price). If none match, fall back to the general reader.

let lastUrl = null;

async function checkPage() {
  // Stop quietly if the extension was reloaded while this page was open.
  if (!chrome.runtime?.id) {
    clearInterval(timer);
    return;
  }

  // Only re-check when the address changes (e.g. the shopper picks a new color).
  if (location.href === lastUrl) return;
  lastUrl = location.href;

  const info =
    (await readShopifyProduct()) || // src/stores/shopify.js
    extractProductInfo(); //           src/lib/extract-price.js
  if (!info) return;

  chrome.runtime.sendMessage({
    type: "PRICE_SEEN",
    payload: {
      ...info,
      productKey: info.productKey || defaultProductKey(),
      seenAt: Date.now(),
    },
  });
}

// For stores without their own reader: the link without ?tracking=stuff or #hash.
function defaultProductKey() {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  return url.toString();
}

// Many stores change the color/size without reloading the page, so check again
// every couple of seconds to see whether the address changed.
const timer = setInterval(checkPage, 2000);
checkPage();
