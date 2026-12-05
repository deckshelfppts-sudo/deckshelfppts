// Sends each new order to your business WhatsApp automatically (using the free CallMeBot service).
// Needs two settings in Vercel: CALLMEBOT_PHONE and CALLMEBOT_APIKEY.

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const phone = process.env.CALLMEBOT_PHONE;   // example: +919790092968
  const apikey = process.env.CALLMEBOT_APIKEY; // the key CallMeBot sends you on WhatsApp
  if (!phone || !apikey) return res.status(500).json({ error: "WhatsApp alerts are not set up yet." });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const text = String(body.text || "").slice(0, 1500);
    // Only forward real order messages
    if (!text.startsWith("New order ") || !text.includes("UPI reference (UTR):")) {
      return res.status(400).json({ error: "Not an order message." });
    }

    const url =
      "https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(phone) +
      "&text=" + encodeURIComponent(text) +
      "&apikey=" + encodeURIComponent(apikey);

    const r = await fetch(url);
    if (!r.ok) return res.status(502).json({ error: "WhatsApp service did not accept the message." });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: "Could not send the WhatsApp message." });
  }
};
