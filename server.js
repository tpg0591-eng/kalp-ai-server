const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ status: "ok", app: "KALP AI Server" });
});

app.post("/api/chat", async (req, res) => {
  const { service = "gemini", prompt = "" } = req.body || {};

  if (!prompt.trim()) {
    return res.status(400).json({ error: "Prompt खाली है" });
  }

  const keys = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    kling: process.env.KLING_API_KEY
  };

  if (!keys[service]) {
    return res.status(400).json({
      error: `${service.toUpperCase()} की Render Environment Variables में सेट नहीं है`
    });
  }

  return res.json({
    ok: true,
    service,
    message: "सर्वर जुड़ा है और आपकी API की सुरक्षित रूप से पढ़ी जा रही है।"
  });
});

app.listen(PORT, () => {
  console.log(`KALP AI Server running on port ${PORT}`);
});
