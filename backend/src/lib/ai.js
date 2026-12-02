// AI provider chain: Gemini (newest Flash) -> Gemini Flash-Lite -> Groq.
// Keys stay on the server. Model IDs can be changed in .env without a code change.

const GEMINI_KEY = () => process.env.GEMINI_API_KEY;
const GROQ_KEY = () => process.env.GROQ_API_KEY;
const GEMINI_MODELS = () => [process.env.GEMINI_MODEL || "gemini-3.8-flash", process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite"].filter(Boolean);
const GROQ_MODEL = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 12000;

export const aiConfigured = () => process.env.AI_ENABLED !== "off" && !!(GEMINI_KEY() || GROQ_KEY());

async function post(url, headers, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(json?.error?.message || text).slice(0, 200)}`);
    return json;
  } finally { clearTimeout(t); }
}

// Abuse and violence are the subject here, so the default content filters would block legitimate support.
const SAFETY = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"]
  .map((category) => ({ category, threshold: "BLOCK_ONLY_HIGH" }));

async function callGemini(model, system, messages, { json, maxTokens, temperature }) {
  const data = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { "x-goog-api-key": GEMINI_KEY() },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { temperature, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: "application/json" } : {}) },
      safetySettings: SAFETY,
    },
  );
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
  if (!text) throw new Error(`Gemini returned no text (${data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || "empty"})`);
  return text;
}

async function callGroq(system, messages, { json, maxTokens, temperature }) {
  const data = await post(
    "https://api.groq.com/openai/v1/chat/completions",
    { Authorization: `Bearer ${GROQ_KEY()}` },
    {
      model: GROQ_MODEL(), temperature, max_tokens: maxTokens,
      messages: [{ role: "system", content: system }, ...messages],
      ...(json ? { response_format: { type: "json_object" } } : {}),
    },
  );
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Groq returned no text");
  return text;
}

/** Returns { text, provider }. Throws only if every provider failed. */
export async function generate(system, messages, { json = false, maxTokens = 1024, temperature = 0.4 } = {}) {
  if (process.env.AI_ENABLED === "off") throw new Error("AI disabled");
  const attempts = [];
  if (GEMINI_KEY()) for (const m of GEMINI_MODELS()) attempts.push({ name: `gemini:${m}`, run: () => callGemini(m, system, messages, { json, maxTokens, temperature }) });
  if (GROQ_KEY()) attempts.push({ name: `groq:${GROQ_MODEL()}`, run: () => callGroq(system, messages, { json, maxTokens, temperature }) });
  if (!attempts.length) throw new Error("No AI provider configured");
  const errors = [];
  for (const a of attempts) {
    try { return { text: await a.run(), provider: a.name }; }
    catch (e) { errors.push(`${a.name}: ${e.message}`); console.error(`[ai] ${a.name} failed: ${e.message}`); }
  }
  throw new Error(`All AI providers failed — ${errors.join(" | ")}`);
}

export async function generateJson(system, messages, opts = {}) {
  const { text, provider } = await generate(system, messages, { ...opts, json: true });
  const clean = text.replace(/^```json\s*|^```\s*|```$/gim, "").trim();
  try { return { data: JSON.parse(clean), provider }; }
  catch { throw new Error("AI returned invalid JSON"); }
}
