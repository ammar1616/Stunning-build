# Stunning Build

Landing page where users describe an app they want to build, pick integrations (Stripe, Shopify, Gmail, Slack, Google Sheets), and get an AI-generated build plan — streamed to the screen in real time.

The integrations are **context only**: they are injected into the AI's system prompt and never connect to real services.

## Run it

```bash
npm install
npm start        # -> http://localhost:3000
npm run dev      # auto-restart on change (node --watch)
```

Requires **Node.js >= 20** (uses built-in `fetch`). No database, no build step.

## How it works

1. Frontend (plain HTML/CSS/JS, zero dependencies) sends `POST /api/generate` with `{ prompt, integrations }`.
2. Server validates the input, then builds the system prompt with the selected integrations injected as context.
3. The provider chain tries the AI models in order — if one is busy or down, it shifts to the next (2 attempts per provider, backoff between attempts).
4. The answer streams back over SSE (`data:` events) and renders as Markdown on the page, including which provider answered.

## Free AI providers (failover chain)

| Priority | Provider | Config | Notes |
|---|---|---|---|
| 1 | Pollinations | none | Keyless, free, works out of the box |
| 2 | Gemini | `GEMINI_API_KEY` | Free tier — create a key at aistudio.google.com |
| 3 | Ollama | none (needs local install) | Runs a free model locally on port 11434 |
| 4 | Hugging Face | `HF_TOKEN` | Free Inference API key |

The chain order is configurable: `PROVIDER_CHAIN=pollinations,gemini` (comma-separated, subset of `pollinations,gemini,ollama,huggingface`).

### All environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `PROVIDER_CHAIN` | `pollinations,gemini,ollama,huggingface` | Failover order |
| `GEMINI_API_KEY` | — | Enables the Gemini fallback |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Gemini model id |
| `HF_TOKEN` | — | Enables the Hugging Face fallback |
| `HF_MODEL` | `HuggingFaceH4/zephyr-7b-beta` | HF model id |
| `OLLAMA_MODEL` | `llama3.2` | Ollama model id |
| `POLLINATIONS_MODEL` | `openai` | Pollinations model id |

Example with Gemini as primary:

```bash
set GEMINI_API_KEY=your-key && node server.js
```

## Project structure

```
server.js            Express app: validation, SSE streaming route, security headers, rate limiting
lib/ai.js            System-prompt injection, integration catalog, provider chain + retry/backoff
lib/providers.js     One adapter per AI provider (pollinations, gemini, ollama, huggingface)
lib/rateLimit.js     Simple sliding-window rate limiter for /api/generate
public/              Landing page (index.html, style.css, app.js) — vanilla JS, zero deps
DECISIONS.md         Production-readiness pass: what was improved, cut, and the top risk
TECH.md              AI SDK 5 (Vercel) — recent tech assessment
```

## API

- `GET /api/health` — health + configured provider chain
- `POST /api/generate` — body `{ "prompt": "...", "integrations": ["stripe", "gmail"] }`; responds with an SSE stream of `{ type: "provider" | "note" | "chunk" | "done" | "error" }` events. 429 when rate-limited.
