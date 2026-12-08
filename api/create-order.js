// Works out the price (including any promo code) on the server, then creates the Razorpay order.
const PRICES = { p1: 19, p2: 15, p3: 14, p4: 12, p5: 9, p6: 16, p7: 11, p8: 22 }; // must match the website

const rawPromos = require("./_promos");
const FALLBACK_PROMOS = {};
for (const k of Object.keys(rawPromos)) FALLBACK_PROMOS[k.trim().toUpperCase()] = rawPromos[k];

// Prices and promo codes are saved by the admin app in Firebase. If Firebase cannot be reached,
// the built-in lists in this file are used instead, so checkout never stops working.
let cache = null, cacheAt = 0;
async function loadShop() {
  if (cache && Date.now() - cacheAt < 15000) return cache;
  let out = { prices: PRICES, promos: FALLBACK_PROMOS };
  try {
    const project = process.env.FIREBASE_PROJECT_ID || "deckshelfppts-eda67";
    const r = await fetch("https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents/config/shop");
    if (r.ok) {
      const cfg = JSON.parse((await r.json()).fields.json.stringValue);
      if (Array.isArray(cfg.products) && cfg.products.length) {
        const prices = {};
        for (const p of cfg.products) if (p && p.id && p.active !== false && +p.price > 0) prices[p.id] = +p.price;
        out.prices = prices;
      }
      if (cfg.promos && typeof cfg.promos === "object") {
        const promos = {};
        for (const k of Object.keys(cfg.promos)) {
          const v = cfg.promos[k];
          if (v && v.active !== false) promos[k.trim().toUpperCase()] = v;
        }
        out.promos = promos;
      }
    }
  } catch (e) { /* use the built-in lists */ }
  cache = out; cacheAt = Date.now();
  return out;
}

const fail = (status, error) => Object.assign(new Error(error), { status });

function priceCart(items, PRICES) {
  if (!items.length || items.length > 30) throw fail(400, "Your cart is empty.");
  let rupees = 0;
  const names = [];
  for (const it of items) {
    const qty = Math.min(Math.max(parseInt(it.qty) || 1, 1), 20);
    let price;
    if (it.custom) {
      const slides = parseInt(it.slides);
      if (!(slides >= 3 && slides <= 100)) throw fail(400, "Invalid slide count.");
      price = slides * 15 * (it.rush ? 1.1 : 1); // must match the website
    } else {
      price = PRICES[it.id];
      if (!price) throw fail(400, "Unknown item in cart.");
    }
    rupees += price * qty;
    names.push(String(it.name || it.id).slice(0, 40) + " x" + qty);
  }
  return { rupees, names };
}

function applyPromo(code, subtotal, PROMOS) {
  const key = String(code || "").trim().toUpperCase();
  if (!key) return { code: "", discount: 0, total: subtotal };
  const p = PROMOS[key];
  if (!p) throw fail(400, "That promo code is not valid.");
  if (p.expires && Date.now() > new Date(p.expires + "T23:59:59+05:30").getTime()) {
    throw fail(400, "This promo code has expired.");
  }
  if (p.minOrder && subtotal < p.minOrder) {
    throw fail(400, "This code needs an order of at least \u20B9" + p.minOrder + ".");
  }
  let discount = p.percent ? (subtotal * Math.min(Math.max(p.percent, 0), 100)) / 100 : p.flat || 0;
  discount = Math.round(Math.min(discount, subtotal - 1) * 100) / 100; // customer always pays at least Rs 1
  if (discount <= 0) throw fail(400, "This promo code cannot be used on this order.");
  return { code: key, discount, total: Math.round((subtotal - discount) * 100) / 100 };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const customer = body.customer || {};
    const shop = await loadShop();
    const { rupees, names } = priceCart(items, shop.prices);
    const promo = applyPromo(body.promo, rupees, shop.promos);

    // Only checking a promo code: no order is created
    if (body.preview) {
      return res.status(200).json({ code: promo.code, subtotal: rupees, discount: promo.discount, total: promo.total });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return res.status(500).json({ error: "Payment is not set up yet (missing Razorpay keys on the server)." });
    }

    const amount = Math.round(promo.total * 100); // paise
    const orderId = String(body.orderId || "DS-" + Date.now()).slice(0, 40);

    const r = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64"),
      },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt: orderId,
        notes: {
          order: orderId,
          name: String(customer.name || "").slice(0, 100),
          email: String(customer.email || "").slice(0, 100),
          phone: String(customer.phone || "").slice(0, 30),
          promo: promo.code ? promo.code + " (-Rs " + promo.discount + ")" : "none",
          items: names.join(", ").slice(0, 250),
        },
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      return res.status(502).json({ error: (data.error && data.error.description) || "Razorpay could not create the order." });
    }
    return res.status(200).json({
      orderId: data.id, amount: data.amount, currency: data.currency, keyId,
      promo: promo.code, discount: promo.discount,
    });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong starting the payment." });
  }
};
