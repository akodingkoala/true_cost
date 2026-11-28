// Popup shown when you click the extension icon. Looks up the current tab's
// product and compares today's price with what we've recorded before.

const content = document.getElementById("content");

// How long we watch a price before judging whether a "was" price is honest.
const MIN_DAYS_TO_JUDGE = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

render().catch((err) => {
  // Never leave the popup stuck on "Loading…" — show what went wrong instead.
  content.innerHTML = `<p>Something went wrong.</p><p class="muted">${escapeHtml(err.message || err)}</p>`;
});

async function render() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.url || !tab.url.startsWith("http")) {
    content.innerHTML = `<p>Open a product page on a store's website to see its price history.</p>`;
    return;
  }

  // The background worker remembers which product this tab is showing.
  const tabKey = `tab:${tab.id}`;
  const { [tabKey]: key } = await chrome.storage.session.get(tabKey);
  const { [key]: history } = key ? await chrome.storage.local.get(key) : {};

  if (!history || history.points.length === 0) {
    content.innerHTML = `<p>No price found on this page yet.</p>
      <p class="muted">If this is a product page, try refreshing it. True Cost reads the price when the page loads.</p>`;
    return;
  }

  const points = history.points;
  const current = points[points.length - 1];
  const prices = points.map((p) => p.price);
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  const fmt = makeFormatter(history.currency);
  const claimed = current.claimedOriginalPrice;
  const sinceDate = formatDate(history.firstSeen.at);
  const daysTracked = Math.floor((Date.now() - history.firstSeen.at) / DAY_MS);
  const enoughHistory = daysTracked >= MIN_DAYS_TO_JUDGE;

  // Be fair to the store: only call a discount fake once we've watched the price
  // long enough. Until then, just say what the store claims and that we can't confirm it yet.
  let verdict = "";
  if (claimed && !enoughHistory) {
    verdict = `<div class="verdict info">The store says this was ${fmt(claimed)}.
      We've only tracked it since ${sinceDate}, so we can't confirm that yet.
      Check back. We'll know more after ${MIN_DAYS_TO_JUDGE} days.</div>`;
  } else if (claimed && claimed > highest) {
    verdict = `<div class="verdict warn">In ${daysTracked} days of tracking, we've never seen it at
      ${fmt(claimed)}. The highest price we saw was ${fmt(highest)}.</div>`;
  } else if (claimed) {
    const when = formatDate(points.find((p) => p.price >= claimed)?.at);
    verdict = `<div class="verdict good">Looks like a real discount: we saw it at ${fmt(claimed)} or more on ${when}.</div>`;
  } else if (enoughHistory && current.price <= lowest) {
    verdict = `<div class="verdict good">Lowest price in ${daysTracked} days of tracking.</div>`;
  }

  content.innerHTML = `
    <p><strong>${escapeHtml(history.name)}</strong></p>
    <div class="row"><span>Current</span><span>${fmt(current.price)}</span></div>
    <div class="row"><span>First seen</span><span>${fmt(history.firstSeen.price)}</span></div>
    <div class="row"><span>Lowest seen</span><span>${fmt(lowest)}</span></div>
    <div class="row"><span>Highest seen</span><span>${fmt(highest)}</span></div>
    <div class="row"><span>Store's "was" price</span><span>${fmt(current.claimedOriginalPrice)}</span></div>
    ${verdict}
    <p class="muted">Tracking since ${sinceDate} · ${points.length} ${points.length === 1 ? "price check" : "price checks"}</p>
  `;
}

// 40.6 -> "$40.60" (or "€40.60", "£40.60" depending on the store's currency).
function makeFormatter(currency) {
  let nf;
  try {
    nf = new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" });
  } catch {
    nf = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
  }
  return (n) => (n == null ? "—" : nf.format(n));
}

function formatDate(ms) {
  return ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "an earlier visit";
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
