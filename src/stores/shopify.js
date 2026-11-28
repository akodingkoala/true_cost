// Reads prices from stores built on Shopify (e.g. Edikted, Princess Polly, Skims,
// and thousands of smaller shops).
//
// Every Shopify product page at  /products/<name>  also has a hidden data version at
// /products/<name>.js  that lists each color/size ("variant") with:
//   price             -> what it costs now (in cents)
//   compare_at_price  -> the store's crossed-out "was" price (in cents), if any
// That "was" price is exactly what True Cost needs to catch fake discounts.

/* exported readShopifyProduct */
async function readShopifyProduct() {
  // Matches /products/<name> and also /en-us/products/<name>, /collections/x/products/<name>, etc.
  const match = location.pathname.match(/^(.*\/products\/[^/]+?)\/?$/);
  if (!match) return null;

  let product;
  try {
    const res = await fetch(`${location.origin}${match[1]}.js`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    product = await res.json();
  } catch {
    return null; // not a Shopify store, or the request failed
  }
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) {
    return null;
  }

  // Which color/size is the shopper looking at? Shopify puts it in ?variant=123 when they pick one.
  const selectedId = Number(new URLSearchParams(location.search).get("variant"));
  const variant =
    product.variants.find((v) => v.id === selectedId) ||
    product.variants.find((v) => v.available) ||
    product.variants[0];

  const price = centsToDollars(variant.price);
  if (price == null) return null;

  const wasPrice = centsToDollars(variant.compare_at_price);
  const showVariantName = variant.title && variant.title !== "Default Title";

  return {
    // One history per store + product + color/size, so different colors don't get mixed together.
    productKey: `shopify:${location.hostname}:${product.id}:${variant.id}`,
    name: showVariantName ? `${product.title} (${variant.title})` : product.title,
    price,
    currency: readCurrency(),
    claimedOriginalPrice: wasPrice != null && wasPrice > price ? wasPrice : null,
    source: "shopify",
  };
}

function centsToDollars(cents) {
  const n = Number(cents);
  return Number.isFinite(n) && n > 0 ? n / 100 : null;
}

// The .js data doesn't include the currency, so look for it on the page.
function readCurrency() {
  const meta =
    document.querySelector('meta[property="og:price:currency"]') ||
    document.querySelector('meta[property="product:price:currency"]');
  return meta?.content || null;
}
