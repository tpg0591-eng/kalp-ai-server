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

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash"
];

const GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "gemma2-9b-it"
];

const KLING_BASE_URL = String(
  process.env.KLING_API_URL || "https://api.klingai.com"
).replace(/\/+$/, "");

app.get("/", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    app: APP_NAME,
    creator: "Atul Kumar (Dhilawali, Kasganj)",
    keysConfigured: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
      kling: Boolean(process.env.KLING_API_KEY)
    }
  });
});

function getKey(name) {
  const map = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    kling: process.env.KLING_API_KEY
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

async function callGemini(apiKey, prompt, extraInstruction = "") {
  const instruction = extraInstruction
    ? `${SYSTEM_IDENTITY_PROMPT}\n\n${extraInstruction}`
    : SYSTEM_IDENTITY_PROMPT;

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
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
  let lastErr = null;
  for (const model of GROQ_MODELS) {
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

async function callKlingMedia(apiKey, prompt, mode = "video") {
  const endpoint =
    mode === "photo"
      ? `${KLING_BASE_URL}/v1/images/generations`
      : `${KLING_BASE_URL}/v1/videos/text2video`;

  const payload =
    mode === "photo"
      ? {
          model_name: "kling-v1",
          prompt: `3D anime style, high detail, ${prompt}`,
          n: 1,
          aspect_ratio: "16:9"
        }
      : {
          model_name: "kling-v1",
          prompt: `3D anime character motion scene, smooth camera, high quality, ${prompt}`,
          duration: "5",
          aspect_ratio: "16:9"
        };

  const r = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(data.message || data.error?.message || `Kling API Error (${r.status})`);
  }

  const taskId = data.data?.task_id || data.task_id || "";
  const mediaUrl =
    data.data?.task_result?.videos?.[0]?.url ||
    data.data?.task_result?.images?.[0]?.url ||
    data.data?.url ||
    "";

  return {
    taskId,
    mediaUrl,
    raw: data
  };
}

app.post("/api/chat", async (req, res) => {
  try {
    const prompt = getPrompt(req.body);
    if (!prompt) return res.status(400).json({ ok: false, error: "कृपया सवाल या बात लिखें।" });

    const idReply = checkIdentity(prompt);
    if (idReply) return res.json({ ok: true, reply: idReply });

    const service = String(req.body?.service || "gemini").toLowerCase();
    if (service === "groq") {
      const key = getKey("groq");
      if (!key) return res.status(400).json({ ok: false, error: "GROQ_API_KEY सेट नहीं है।" });
      const reply = await callGroq(key, prompt);
      return res.json({ ok: true, reply });
    }

    const key = getKey("gemini");
    if (!key) return res.status(400).json({ ok: false, error: "GEMINI_API_KEY सेट नहीं है।" });
    const reply = await callGemini(key, prompt);
    return res.json({ ok: true, reply });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/kling", async (req, res) => {
  try {
    const prompt = getPrompt(req.body);
    const mode = req.body?.mode === "photo" ? "photo" : "video";
    if (!prompt) {
      return res.status(400).json({ ok: false, error: "कृपया 3D सीन या फ़ोटो का विवरण लिखें।" });
    }

    const klingKey = getKey("kling");
    if (!klingKey) {
      return res.status(400).json({ ok: false, error: "KLING_API_KEY सर्वर पर सेट नहीं है।" });
    }

    const result = await callKlingMedia(klingKey, prompt, mode);
    return res.json({
      ok: true,
      mode,
      taskId: result.taskId,
      mediaUrl: result.mediaUrl,
      reply: result.mediaUrl
        ? `तैयार मीडिया लिंक: ${result.mediaUrl}`
        : `Kling टास्क शुरू हो गया है${result.taskId ? ` (Task ID: ${result.taskId})` : ""}।`
    });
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
