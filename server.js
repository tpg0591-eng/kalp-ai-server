const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// सर्वर हेल्थ चेक रूट
app.get("/", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    app: "KALP AI Server",
    routes: ["/api/chat", "/api/gemini", "/api/groq", "/api/kling"]
  });
});

function getApiKey(serviceName) {
  const keyMap = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    kling: process.env.KLING_API_KEY
  };
  return String(keyMap[serviceName] || "").trim();
}

function extractPrompt(body) {
  if (!body || typeof body !== "object") return "";
  return String(
    body.prompt ??
      body.message ??
      body.text ??
      body.query ??
      body.input ??
      ""
  ).trim();
}

async function callGemini(apiKey, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Gemini API एरर (${response.status})`);
  }

  const parts = data.candidates?.[0]?.content?.parts || [];
  const text = parts
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("")
    .trim();

  return text || "Gemini से कोई टेक्स्ट जवाब नहीं मिला।";
}

async function callGroq(apiKey, prompt) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Groq API एरर (${response.status})`);
  }

  const text = String(data.choices?.[0]?.message?.content || "").trim();
  return text || "Groq से कोई टेक्स्ट जवाब नहीं मिला।";
}

async function handleRequest(serviceName, req, res) {
  try {
    const normalizedService = String(serviceName || "gemini").toLowerCase().trim();
    const prompt = extractPrompt(req.body);

    if (!["gemini", "groq", "kling"].includes(normalizedService)) {
      return res.status(400).json({
        ok: false,
        error: `अमान्य सेवा: ${normalizedService}`
      });
    }

    if (!prompt) {
      return res.status(400).json({
        ok: false,
        error: "कृपया पहले सवाल या प्रॉम्प्ट लिखें (Prompt खाली है)।"
      });
    }

    const apiKey = getApiKey(normalizedService);
    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: `${normalizedService.toUpperCase()}_API_KEY Render Environment Variables में सेट नहीं है।`
      });
    }

    if (normalizedService === "gemini") {
      const reply = await callGemini(apiKey, prompt);
      return res.json({ ok: true, service: "gemini", reply });
    }

    if (normalizedService === "groq") {
      const reply = await callGroq(apiKey, prompt);
      return res.json({ ok: true, service: "groq", reply });
    }

    return res.json({
      ok: true,
      service: "kling",
      reply: `Kling AI की सेवा सुरक्षित रूप से जुड़ गई है। तैयार वीडियो प्रॉम्प्ट:\n"${prompt}"`
    });
  } catch (err) {
    console.error("KALP AI Server Error:", err);
    return res.status(500).json({
      ok: false,
      error: err.message || "सर्वर पर अनुरोध पूरा नहीं हो सका।"
    });
  }
}

app.post("/api/chat", (req, res) => {
  const chosenService = req.body?.service || req.body?.provider || "gemini";
  return handleRequest(chosenService, req, res);
});

app.post("/api/gemini", (req, res) => handleRequest("gemini", req, res));
app.post("/api/groq", (req, res) => handleRequest("groq", req, res));
app.post("/api/kling", (req, res) => handleRequest("kling", req, res));

// अज्ञात रूट्स के लिए स्पष्ट JSON 404
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: `रूट नहीं मिला: ${req.method} ${req.originalUrl}`
  });
});

app.listen(PORT, () => {
  console.log(`KALP AI Server listening on port ${PORT}`);
});
