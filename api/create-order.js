// Creates a Razorpay order with the correct amount (calculated here, not trusted from the browser).
const PRICES = { p1: 19, p2: 15, p3: 14, p4: 12, p5: 9, p6: 16, p7: 11, p8: 22 }; // must match the website

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return res.status(500).json({ error: "Payment is not set up yet (missing Razorpay keys on the server)." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const customer = body.customer || {};
    if (!items.length || items.length > 30) return res.status(400).json({ error: "Your cart is empty." });

    let rupees = 0;
    const names = [];
    for (const it of items) {
      const qty = Math.min(Math.max(parseInt(it.qty) || 1, 1), 20);
      let price;
      if (it.custom) {
        const slides = parseInt(it.slides);
        if (!(slides >= 5 && slides <= 20)) return res.status(400).json({ error: "Invalid slide count." });
        price = slides * 20 * (it.rush ? 1.5 : 1);
      } else {
        price = PRICES[it.id];
        if (!price) return res.status(400).json({ error: "Unknown item in cart." });
      }
      rupees += price * qty;
      names.push(String(it.name || it.id).slice(0, 40) + " x" + qty);
    }

    const amount = Math.round(rupees * 100); // paise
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
          items: names.join(", ").slice(0, 250),
        },
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      return res.status(502).json({ error: (data.error && data.error.description) || "Razorpay could not create the order." });
    }
    return res.status(200).json({ orderId: data.id, amount: data.amount, currency: data.currency, keyId });
  } catch (e) {
    return res.status(500).json({ error: "Something went wrong starting the payment." });
  }
};
