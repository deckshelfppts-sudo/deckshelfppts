// Sends each new order to your phone automatically.
// Telegram (free, reliable): set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel.
// (Optional) WhatsApp via CallMeBot: set CALLMEBOT_PHONE and CALLMEBOT_APIKEY.
// You can use one or both. TELEGRAM_CHAT_ID may hold several ids separated by commas.

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const text = String(body.text || "").slice(0, 3500);
    // Only forward real order messages
    if (!text.startsWith("New PAID order ") || !text.includes("Razorpay payment ID:")) {
      return res.status(400).json({ error: "Not an order message." });
    }

    const jobs = [];

    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const tgChats = (process.env.TELEGRAM_CHAT_ID || "").split(",").map(s => s.trim()).filter(Boolean);
    if (tgToken && tgChats.length) {
      for (const chat of tgChats) {
        jobs.push(
          fetch("https://api.telegram.org/bot" + tgToken + "/sendMessage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chat, text }),
          })
        );
      }
    }

    const cmPhone = process.env.CALLMEBOT_PHONE;
    const cmKey = process.env.CALLMEBOT_APIKEY;
    if (cmPhone && cmKey) {
      jobs.push(
        fetch(
          "https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(cmPhone) +
          "&text=" + encodeURIComponent(text) + "&apikey=" + encodeURIComponent(cmKey)
        )
      );
    }

    if (!jobs.length) return res.status(500).json({ error: "Order alerts are not set up yet." });

    const results = await Promise.allSettled(jobs);
    const sent = results.some(r => r.status === "fulfilled" && r.value && r.value.ok);
    return res.status(sent ? 200 : 502).json({ ok: sent });
  } catch (e) {
    return res.status(500).json({ error: "Could not send the alert." });
  }
};
