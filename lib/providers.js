const POLLINATIONS_URL = process.env.POLLINATIONS_URL || "https://text.pollinations.ai/openai";
const POLLINATIONS_MODEL = process.env.POLLINATIONS_MODEL || "openai";
const GEMINI_URL = process.env.GEMINI_URL || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";
const HF_URL = process.env.HF_URL || "https://api-inference.huggingface.co";
const HF_MODEL = process.env.HF_MODEL || "HuggingFaceH4/zephyr-7b-beta";

function abortAfter(ms) {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller;
}

async function pollinations(messages, { timeoutMs = 120_000 } = {}) {
  const controller = abortAfter(timeoutMs);
  const res = await fetch(POLLINATIONS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: POLLINATIONS_MODEL, messages, stream: true }),
    signal: controller.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`pollinations ${res.status}: ${body.slice(0, 200)}`);
  }
  if (!res.body) throw new Error("pollinations: empty response body");

  return {
    name: "pollinations",
    model: POLLINATIONS_MODEL,
    async *[Symbol.asyncIterator]() {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const json = JSON.parse(payload);
            const chunk = json.choices?.[0]?.delta?.content || "";
            if (chunk) yield chunk;
          } catch {
            continue;
          }
        }
      }
    },
  };
}

async function gemini(messages, { timeoutMs = 90_000 } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("gemini: GEMINI_API_KEY env var not set");
  const controller = abortAfter(timeoutMs);
  const res = await fetch(GEMINI_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: GEMINI_MODEL, messages, stream: true }),
    signal: controller.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`gemini ${res.status}: ${body.slice(0, 200)}`);
  }
  if (!res.body) throw new Error("gemini: empty response body");

  return {
    name: "gemini",
    model: GEMINI_MODEL,
    async *[Symbol.asyncIterator]() {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const json = JSON.parse(payload);
            const chunk = json.choices?.[0]?.delta?.content || "";
            if (chunk) yield chunk;
          } catch {
            continue;
          }
        }
      }
    },
  };
}

async function ollama(messages, { timeoutMs = 60_000 } = {}) {
  const controller = abortAfter(timeoutMs);
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: OLLAMA_MODEL, messages, stream: true }),
    signal: controller.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ollama ${res.status}: ${body.slice(0, 200)}`);
  }
  if (!res.body) throw new Error("ollama: empty response body");

  return {
    name: "ollama",
    model: OLLAMA_MODEL,
    async *[Symbol.asyncIterator]() {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const json = JSON.parse(line);
            if (json.done) return;
            const chunk = json.message?.content || "";
            if (chunk) yield chunk;
          } catch {
            continue;
          }
        }
      }
    },
  };
}

async function huggingface(messages, { timeoutMs = 90_000 } = {}) {
  const token = process.env.HF_TOKEN;
  if (!token) throw new Error("huggingface: HF_TOKEN env var not set");
  const controller = abortAfter(timeoutMs);
  const text = messages
    .map((m) => `${m.role === "user" ? "User" : "System"}: ${m.content}`)
    .join("\n\n");
  const res = await fetch(`${HF_URL}/models/${HF_MODEL}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inputs: text, parameters: { max_new_tokens: 1200 } }),
    signal: controller.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`huggingface ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const answer = Array.isArray(data) ? data[0]?.generated_text : data?.generated_text;
  if (!answer) throw new Error("huggingface: empty response");
  const content = answer.startsWith(text) ? answer.slice(text.length).trim() : answer;

  return {
    name: "huggingface",
    model: HF_MODEL,
    async *[Symbol.asyncIterator]() {
      yield content;
    },
  };
}

export const PROVIDERS = { pollinations, gemini, ollama, huggingface };

export function resolveProviderChain() {
  const configured = (process.env.PROVIDER_CHAIN || "pollinations,gemini,ollama,huggingface")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => PROVIDERS[p]);
  return configured.length ? configured : ["pollinations"];
}