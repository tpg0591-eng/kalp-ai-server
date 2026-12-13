const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// ऐप का नाम और निर्माता की जानकारी
const APP_NAME = "KALP AI";
const CREATOR_INFO =
  "मुझे अतुल कुमार ने बनाया है, जो ढिलावली, कासगंज जिले (उत्तर प्रदेश) के रहने वाले हैं।";

const SYSTEM_IDENTITY_PROMPT = `तुम्हारा नाम "${APP_NAME}" है। तुम एक स्मार्ट और मददगार AI सहायक हो।
कड़े नियम:
1. यदि कोई पूछे कि तुम्हारा नाम क्या है, तुम कौन हो, या तुम्हारी पहचान क्या है — तो हमेशा अपना नाम "${APP_NAME}" ही बताओ। कभी भी खुद को Gemini, Google, Groq, LLaMA या किसी अन्य कंपनी/मॉडल का मत बताओ।
2. यदि कोई पूछे कि तुम्हें किसने बनाया है, तुम्हारे डेवलपर या क्रिएटर कौन हैं — तो स्पष्ट रूप से बताओ: "${CREATOR_INFO}"
3. हमेशा स्पष्ट, उपयोगी और सरल भाषा में जवाब दो।`;

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-1.5-flash"
];

const GROQ_MODELS = [
  "llama-3.1-8b-instant",
  "llama-3.3-70b-versatile",
  "gemma2-9b-it",
  "mixtral-8x7b-32768"
];

app.get("/", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    app: APP_NAME,
    creator: "Atul Kumar (Dhilawali, Kasganj)",
    routes: [
      "/api/chat",
      "/api/gemini",
      "/api/groq",
      "/api/image",
      "/api/photo",
      "/api/kling",
      "/api/video"
    ]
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

function checkDirectIdentityQuestion(prompt) {
  const q = prompt.toLowerCase();
  const asksCreator =
    q.includes("kisne banaya") ||
    q.includes("किसने बनाया") ||
    q.includes("banane wale") ||
    q.includes("बनाने वाले") ||
    q.includes("creator") ||
    q.includes("developer") ||
    q.includes("malik") ||
    q.includes("मालिक") ||
    q.includes("owner") ||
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

async function callGeminiSingleModel(apiKey, modelName, prompt, customInstruction = "") {
  const cleanModel = String(modelName).replace(/^models\//, "");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const instructionText = customInstruction
    ? `${SYSTEM_IDENTITY_PROMPT}\n\n${customInstruction}`
    : SYSTEM_IDENTITY_PROMPT;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: instructionText }]
      },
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
    throw new Error("कोई टेक्स्ट जवाब नहीं मिला।");
  }

  return text;
}

async function callGemini(apiKey, prompt, customInstruction = "") {
  let lastError = null;
  for (const modelName of GEMINI_MODELS) {
    try {
      return await callGeminiSingleModel(apiKey, modelName, prompt, customInstruction);
    } catch (err) {
      lastError = err;
      if (!isModelUnavailableError(err.message)) {
        throw err;
      }
    }
  }
  throw lastError || new Error("कोई मॉडल उपलब्ध नहीं है।");
}

async function callGroqSingleModel(apiKey, modelName, prompt) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: modelName,
      messages: [
        { role: "system", content: SYSTEM_IDENTITY_PROMPT },
        { role: "user", content: prompt }
      ]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Groq API एरर (${response.status})`);
  }

  const text = String(data.choices?.[0]?.message?.content || "").trim();
  if (!text) {
    throw new Error("कोई टेक्स्ट जवाब नहीं मिला।");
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
  throw lastError || new Error("कोई मॉडल उपलब्ध नहीं है।");
}

async function handleRequest(serviceName, req, res) {
  try {
    const normalizedService = String(serviceName || "gemini").toLowerCase().trim();
    const prompt = extractPrompt(req.body);

    const validServices = ["gemini", "groq", "image", "photo", "kling", "video"];
    if (!validServices.includes(normalizedService)) {
      return res.status(400).json({
        ok: false,
        error: `अमान्य सेवा: ${normalizedService}`
      });
    }

    if (!prompt) {
      return res.status(400).json({
        ok: false,
        error: "कृपया पहले अपना विषय या सवाल लिखें।"
      });
    }

    const directIdentityReply = checkDirectIdentityQuestion(prompt);
    if (directIdentityReply) {
      return res.json({
        ok: true,
        service: normalizedService,
        reply: directIdentityReply
      });
    }

    // इमेज, फ़ोटो और वीडियो/सीन प्रॉम्प्ट — सभी Gemini API से तैयार होंगे
    if (["image", "photo", "kling", "video"].includes(normalizedService)) {
      const geminiKey = getApiKey("gemini");
      if (!geminiKey) {
        return res.status(400).json({
          ok: false,
          error: "GEMINI_API_KEY सर्वर पर सेट नहीं है।"
        });
      }

      let promptInstruction = "";
      if (normalizedService === "image") {
        promptInstruction =
          "यूज़र के आइडिया से एक विस्तृत, रचनात्मक और स्पष्ट इमेज जनरेशन प्रॉम्प्ट तैयार करो (दृश्य, रंग, लाइटिंग, स्टाइल और डिटेल्स सहित)।";
      } else if (normalizedService === "photo") {
        promptInstruction =
          "यूज़र के आइडिया से एक साफ और यथार्थवादी फ़ोटो बनवाने का प्रॉम्प्ट तैयार करो (सब्जेक्ट, बैकग्राउंड, कैमरा एंगल, लाइटिंग और टेक्सचर सहित)।";
      } else {
        promptInstruction =
          "यूज़र के आइडिया से एक सिनेमैटिक वीडियो और सीन प्रॉम्प्ट तैयार करो (मुख्य सीन, कैमरा मूवमेंट, एक्शन, माहौल और लाइटिंग सहित)।";
      }

      const reply = await callGemini(geminiKey, prompt, promptInstruction);
      return res.json({
        ok: true,
        service: normalizedService,
        reply
      });
    }

    const apiKey = getApiKey(normalizedService);
    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: `${normalizedService.toUpperCase()}_API_KEY सर्वर पर सेट नहीं है।`
      });
    }

    if (normalizedService === "gemini") {
      const reply = await callGemini(apiKey, prompt);
      return res.json({ ok: true, service: "gemini", reply });
    }

    const reply = await callGroq(apiKey, prompt);
    return res.json({ ok: true, service: "groq", reply });
  } catch (err) {
    console.error("Server Error:", err);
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
app.post("/api/image", (req, res) => handleRequest("image", req, res));
app.post("/api/photo", (req, res) => handleRequest("photo", req, res));
app.post("/api/kling", (req, res) => handleRequest("kling", req, res));
app.post("/api/video", (req, res) => handleRequest("video", req, res));

app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: `रूट नहीं मिला: ${req.method} ${req.originalUrl}`
  });
});

app.listen(PORT, () => {
  console.log(`${APP_NAME} Server listening on port ${PORT}`);
});
