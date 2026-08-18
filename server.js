import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { buildSystemPrompt, generate, INTEGRATIONS, providerStatus } from "./lib/ai.js";
import { rateLimit } from "./lib/rateLimit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'"
  );
  next();
});
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/generate", rateLimit({ max: 12 }));

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), providers: providerStatus() });
});

app.post("/api/generate", async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const rawIntegrations = Array.isArray(req.body?.integrations) ? req.body.integrations : [];

  if (!prompt) {
    res.status(400).json({ error: "Prompt is required." });
    return;
  }
  if (prompt.length > 4000) {
    res.status(400).json({ error: "Prompt must be 4000 characters or fewer." });
    return;
  }

  const knownIds = new Set(INTEGRATIONS.map((i) => i.id));
  const selected = INTEGRATIONS.filter((i) =>
    rawIntegrations.includes(i.id) && knownIds.has(i.id)
  );
  if (!selected.length) {
    res.status(400).json({ error: "Select at least one integration." });
    return;
  }

  const messages = [
    { role: "system", content: buildSystemPrompt(selected) },
    { role: "user", content: prompt },
  ];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const run = await generate(messages);
    send({ type: "provider", provider: run.name, model: run.model });

    let consumed = false;
    let warned = false;
    for await (const chunk of run) {
      consumed = true;
      send({ type: "chunk", text: chunk });
      if (!warned && consumed) {
        warned = true;
        const note = run.name === "pollinations"
          ? { type: "note", text: `Streaming via ${run.name} (${run.model}).` }
          : { type: "note", text: `Primary provider unavailable — answered via ${run.name} (${run.model}).` };
        send(note);
      }
    }
    if (!consumed) throw new Error("Provider returned no content.");
    send({ type: "done" });
  } catch (err) {
    send({ type: "error", message: err.message });
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`Stunning Build running at http://localhost:${PORT}`);
});