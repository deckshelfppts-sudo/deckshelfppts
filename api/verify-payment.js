// Confirms that a payment is real by checking Razorpay's signature with your secret key.
const crypto = require("crypto");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return res.status(500).json({ verified: false, error: "Missing secret key on the server." });

  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const orderId = String(b.razorpay_order_id || "");
    const paymentId = String(b.razorpay_payment_id || "");
    const signature = String(b.razorpay_signature || "");
    const expected = crypto.createHmac("sha256", secret).update(orderId + "|" + paymentId).digest("hex");

    const a = Buffer.from(expected);
    const c = Buffer.from(signature);
    const ok = a.length === c.length && crypto.timingSafeEqual(a, c);
    return res.status(ok ? 200 : 400).json({ verified: ok });
  } catch (e) {
    return res.status(400).json({ verified: false });
  }
};
