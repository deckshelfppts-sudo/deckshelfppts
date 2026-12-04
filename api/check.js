module.exports = (req, res) => {
  const names = Object.keys(process.env).filter(k => k.toUpperCase().includes("RAZOR"));
  res.status(200).json({
    foundNames: names,
    idOk: !!process.env.RAZORPAY_KEY_ID,
    secretOk: !!process.env.RAZORPAY_KEY_SECRET,
    environment: process.env.VERCEL_ENV
  });
};