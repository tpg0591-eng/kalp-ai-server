const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const APP_NAME = "KALP AI";
const CREATOR_INFO =
  "मुझे अतुल कुमार ने बनाया है, जो ढिलावली, कासगंज जिले (उत्तर प्रदेश) के रहने वाले हैं।";

const SYSTEM_IDENTITY_PROMPT = `तुम्हारा नाम "${APP_NAME}" है। तुम एक स्मार्ट और मददगार AI सहायक हो।
कड़े नियम:
1. यदि कोई पूछे कि तुम्हारा नाम क्या है, तुम कौन हो, या तुम्हारी पहचान क्या है — तो हमेशा अपना नाम "${APP_NAME}" ही बताओ। कभी भी खुद को Gemini, Google, Groq, LLaMA या किसी अन्य कंपनी/मॉडल का मत बताओ।
2. यदि कोई पूछे कि तुम्हें किसने बनाया है, तुम्हारे डेवलपर या क्रिएटर कौन हैं — तो स्पष्ट रूप से बताओ: "${CREATOR_INFO}"
3. हमेशा स्पष्ट, उपयोगी और सरल भाषा में जवाब दो।`;

const PREFERRED_GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.0-flash"
];

const PREFERRED_GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "gemma2-9b-it"
];

app.get("/", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    app: APP_NAME,
    creator: "Atul Kumar (Dhilawali, Kasganj)"
  });
});

function getKey(name) {
  const map = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY
  };
  return String(map[name] || "").trim();
}

function getPrompt(body) {
  if (!body || typeof body !== "object") return "";
  return String(
    body.prompt ?? body.message ?? body.text ?? body.query ?? ""
  ).trim();
}

function checkIdentity(prompt) {
  const q = prompt.toLowerCase();
  const asksCreator =
    q.includes("kisne banaya") ||
    q.includes("किसने बनाया") ||
    q.includes("banane wale") ||
    q.includes("बनाने वाले") ||
    q.includes("creator") ||
    q.includes("developer") ||
    q.includes("who made you") ||
    q.includes("who created you");

  const asksName =
    q.includes("aapka naam") ||
    q.includes("apka naam") ||
    q.includes("tumhara naam") ||
    q.includes("आपका नाम") ||
    q.includes("तुम्हारा नाम") ||
    q.includes("what is your name") ||
    q.includes("who are you") ||
    q.includes("आप कौन") ||
    q.includes("तुम कौन");

  if (asksCreator || asksName) {
    return `मेरा नाम ${APP_NAME} है। ${CREATOR_INFO}`;
  }
  return null;
}

async function listAvailableGeminiModels(apiKey) {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url);
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(data.models)) return [];
    return data.models
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function listAvailableGroqModels(apiKey) {
  try {
    const r = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(data.data)) return [];
    return data.data.map((m) => String(m.id || "")).filter(Boolean);
  } catch {
    return [];
  }
}

async function callGemini(apiKey, prompt) {
  const available = await listAvailableGeminiModels(apiKey);
  const candidates = Array.from(new Set([...PREFERRED_GEMINI_MODELS, ...available]));

  let lastErr = null;
  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_IDENTITY_PROMPT }] },
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error?.message || `Gemini Error (${r.status})`);

      const out = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("")
        .trim();
      if (!out) throw new Error("खाली जवाब मिला।");
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Gemini से जवाब नहीं मिल सका।");
}

async function callGroq(apiKey, prompt) {
  const available = await listAvailableGroqModels(apiKey);
  const candidates = Array.from(new Set([...PREFERRED_GROQ_MODELS, ...available]));

  let lastErr = null;
  for (const model of candidates) {
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_IDENTITY_PROMPT },
            { role: "user", content: prompt }
          ]
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error?.message || `Groq Error (${r.status})`);

      const out = String(data.choices?.[0]?.message?.content || "").trim();
      if (!out) throw new Error("खाली जवाब मिला।");
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Groq से जवाब नहीं मिल सका।");
}

app.post("/api/chat", async (req, res) => {
  try {
    const prompt = getPrompt(req.body);
    if (!prompt) {
      return res.status(400).json({ ok: false, error: "कृपया सवाल या बात लिखें।" });
    }

    const idReply = checkIdentity(prompt);
    if (idReply) {
      return res.json({ ok: true, reply: idReply });
    }

    const service = String(req.body?.service || "gemini").toLowerCase();
    if (service === "groq") {
      const key = getKey("groq");
      if (!key) {
        return res.status(400).json({ ok: false, error: "GROQ_API_KEY सेट नहीं है।" });
      }
      const reply = await callGroq(key, prompt);
      return res.json({ ok: true, reply });
    }

    const key = getKey("gemini");
    if (!key) {
      return res.status(400).json({ ok: false, error: "GEMINI_API_KEY सेट नहीं है।" });
    }
    const reply = await callGemini(key, prompt);
    return res.json({ ok: true, reply });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ ok: false, error: `रूट नहीं मिला: ${req.method} ${req.originalUrl}` });
});

app.listen(PORT, () => {
  console.log(`${APP_NAME} running on port ${PORT}`);
});
async function callGroq(apiKey, prompt) {
  const available = await listAvailableGroqModels(apiKey);
  const chatCapable = available.filter(
    (id) => !/whisper|distil-whisper|playai|guard|embedding/i.test(id)
  );
  const candidates = Array.from(
    new Set([...chatCapable, ...PREFERRED_GROQ_MODELS])
  );

  let lastErr = null;
  for (const model of candidates) {
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_IDENTITY_PROMPT },
            { role: "user", content: prompt }
          ]
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(data.error?.message || `Groq Error (${r.status})`);
      }

      const out = String(data.choices?.[0]?.message?.content || "").trim();
      if (!out) throw new Error("खाली जवाब मिला।");
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Groq से जवाब नहीं मिल सका।");
  }
