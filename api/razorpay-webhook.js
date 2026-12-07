// Razorpay calls this after every payment; it adds one row to your Google Sheet.
const crypto = require("crypto");

async function raw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const body = await raw(req);
  const sig = req.headers["x-razorpay-signature"] || "";
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET || "").update(body).digest("hex");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return res.status(400).send("bad signature");
  }
  const evt = JSON.parse(body);
  if (evt.event !== "payment.captured") return res.status(200).send("ignored");

  const p = evt.payload.payment.entity;
  const n = p.notes || {};
  const row = {
    secret: process.env.SHEET_SECRET,
    name: n.name || n.customer_name || "",
    orderId: p.order_id || "",
    paymentMode: p.method || "",      // upi, card, netbanking, wallet...
    paymentId: p.id,
    email: p.email || n.email || "",
  };
  try {
    const r = await fetch(process.env.SHEET_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(row),
    });
    if (!r.ok) throw new Error("sheet error");
  } catch (e) {
    return res.status(500).send("sheet error"); // Razorpay will retry automatically
  }
  res.status(200).send("ok");
}
handler.config = { api: { bodyParser: false } };
module.exports = handler;
