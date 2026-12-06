// Creates a Razorpay order. The price is worked out HERE on the server,
// so a customer can't change the amount from their browser.

const PRICES = { p1: 19, p2: 15, p3: 14, p4: 12, p5: 9, p6: 16, p7: 11, p8: 22 };

function baseTotal(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new Error("Your cart is empty.");
  let total = 0;
  for (const it of items) {
    const qty = Math.min(20, Math.max(1, parseInt(it.qty, 10) || 1));
    let price;
    if (it.custom) {
      const slides = Math.min(100, Math.max(3, parseInt(it.slides, 10) || 3));
      price = slides * 15;
      if (it.rush) price *= 1.1;
      total += price; // custom decks are always quantity 1
    } else {
      price = PRICES[it.id];
      if (price === undefined) throw new Error("Unknown item in cart.");
      total += price * qty;
    }
  }
  return total;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const keyId = process.env.RAZORPAY_KEY_ID, keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return res.status(500).json({ error: "Payments are not set up yet." });

  try {
    const { items, promo, orderId, customer } = req.body || {};
    let total = baseTotal(items);

    // Promo codes: reuse your existing /api/create-order (preview mode) so the
    // discount rules live in one place.
    if (promo) {
      const r = await fetch("https://" + req.headers.host + "/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, promo, preview: true }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Promo code is not valid.");
      total = d.total;
    }

    const amount = Math.round(total * 100); // Razorpay uses paise
    if (!(amount >= 100)) throw new Error("Order total is too low.");

    const rp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64"),
      },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt: String(orderId || "").slice(0, 40),
        notes: { name: (customer && customer.name) || "", email: (customer && customer.email) || "", promo: promo || "" },
      }),
    });
    const order = await rp.json();
    if (!rp.ok) throw new Error((order.error && order.error.description) || "Razorpay could not create the order.");

    res.status(200).json({ id: order.id, amount: order.amount, currency: order.currency, keyId });
  } catch (e) {
    res.status(400).json({ error: e.message || "Something went wrong." });
  }
};
