const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// 1. Gemini मॉडल्स (मुख्य मॉडल पहले, बाकी बैकअप के लिए)
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-1.5-flash"
];

// 2. GroqCloud मॉडल्स (उपलब्ध/सक्रिय मॉडल के हिसाब से अपने आप चुनने के लिए)
const GROQ_MODELS = [
  "llama-3.1-8b-instant",
  "llama-3.3-70b-versatile",
  "gemma2-9b-it",
  "mixtral-8x7b-32768"
];

// सर्वर हेल्थ चेक रूट
app.get("/", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    app: "KALP AI Server",
    services: ["gemini", "groq", "kling"],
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

function isModelUnavailableError(message = "") {
  const msg = String(message).toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("no longer available") ||
    msg.includes("not found") ||
    msg.includes("do not have access") ||
    msg.includes("decommissioned") ||
    msg.includes("model_not_found")
  );
}

// Gemini कॉल फ़ंक्शन
async function callGeminiSingleModel(apiKey, modelName, prompt) {
  const cleanModel = String(modelName).replace(/^models\//, "");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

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

  if (!text) {
    throw new Error("Gemini से कोई टेक्स्ट जवाब नहीं मिला।");
  }

  return text;
}

async function callGemini(apiKey, prompt) {
  let lastError = null;

  for (const modelName of GEMINI_MODELS) {
    try {
      return await callGeminiSingleModel(apiKey, modelName, prompt);
    } catch (err) {
      lastError = err;
      if (!isModelUnavailableError(err.message)) {
        throw err;
      }
    }
  }

  throw lastError || new Error("कोई Gemini मॉडल उपलब्ध नहीं है।");
}

// GroqCloud कॉल फ़ंक्शन
async function callGroqSingleModel(apiKey, modelName, prompt) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: modelName,
      messages: [{ role: "user", content: prompt }]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Groq API एरर (${response.status})`);
  }

  const text = String(data.choices?.[0]?.message?.content || "").trim();
  if (!text) {
    throw new Error("Groq से कोई टेक्स्ट जवाब नहीं मिला।");
  }

  return text;
}

async function callGroq(apiKey, prompt) {
  let lastError = null;

  for (const modelName of GROQ_MODELS) {
    try {
      return await callGroqSingleModel(apiKey, modelName, prompt);
    } catch (err) {
      lastError = err;
      if (!isModelUnavailableError(err.message)) {
        throw err;
      }
    }
  }

  throw lastError || new Error("कोई Groq मॉडल उपलब्ध नहीं है।");
}

// Kling AI प्रॉम्प्ट तैयार करने का फ़ंक्शन
function buildKlingPrompt(prompt) {
  return [
    "Kling AI वीडियो प्रॉम्प्ट तैयार है:",
    `मुख्य दृश्य: ${prompt}`,
    "शैली: सिनेमैटिक, हाई-डिटेल, स्मूद कैमरा मूवमेंट, नाटकीय लाइटिंग और स्पष्ट फोकस।"
  ].join("\n");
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

    if (normalizedService === "kling") {
      return res.json({
        ok: true,
        service: "kling",
        reply: buildKlingPrompt(prompt)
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

    const reply = await callGroq(apiKey, prompt);
    return res.json({ ok: true, service: "groq", reply });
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
