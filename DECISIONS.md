# DECISIONS.md — 60-minute production pass

This is the "feature ships to production tomorrow" pass. Below is exactly what was changed, what was deliberately cut, and the risk I'd watch most closely.

## What did I improve?

1. **AI provider failover + retries.** The spec says "use 2 models, shift if 1 is busy or down" — implemented as a provider chain (`pollinations → gemini → ollama → huggingface`) with 2 attempts per provider and exponential backoff. The client always sees *which* provider answered, so fallback is visible and debuggable. Verified live: Pollinations returned HTTP 500/402 during load and the chain retried cleanly.
2. **Streaming.** Responses stream token-by-token over SSE (no full-page wait, no buffered spin). Streaming only happens after a provider is confirmed alive, so failover happens *before* the user sees garbage.
3. **Input validation.** Prompt required, 4000-char cap, body size capped at 16 KB, integration ids whitelisted against a known set (no arbitrary strings reach the prompt builder).
4. **Rate limiting.** In-memory sliding window (12 req/min/IP) on the AI endpoint, with automatic cleanup — cheap protection against abuse/runaway costs.
5. **Security headers.** CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `x-powered-by` removed.
6. **Timeouts & abort everywhere.** Every provider call has an `AbortController` deadline so a hung upstream can't hang a user request (worst case bounded).
7. **Config over code.** Providers, models, URLs and the chain order are all env-driven; the app runs with zero config but is tunable without code changes.
8. **No secrets in code.** Keys are read from env only; `.env` is git-ignored; errors are sanitized (status + first 200 chars of body) before they reach the client.
9. **UX for failure.** Clear error states with the actual failing provider, copy button, character counter, example prompts, empty/loading/streaming states — nothing hangs silently.

## What did I intentionally leave out?

- **Authentication / user accounts.** The task is a demo landing page; auth adds scope without changing the core behavior. Next step before real production: rate limit by account + simple key/SSO.
- **Persistence.** No database, no prompt history. Deliberate — nothing about the feature needs storage, and persistence introduces PII handling obligations (user prompts are sensitive).
- **Real integration connections.** The task explicitly says integrations are dummy context for the AI. Real Stripe/Shopify/Gmail OAuth flows are a whole project; the system-prompt design keeps them swappable.
- **A test suite.** I verified end-to-end manually (validation, streaming, failover, error paths) within the time budget. A small integration test suite (`supertest` against `/api/generate`) is the single highest-value next addition.
- **CI/CD & deployment.** No Dockerfile/GitHub Actions in this 2-hour box; the app is a single Node process with zero build step, so shipping is `npm start` behind a reverse proxy.
- **Observability platform.** Uptime/error metrics are console + health endpoint only. In production I'd wire structured logs + APM on day one.

## What is the biggest production risk?

**Dependence on a third-party free AI API that has no SLA.**

Observed live during this build: the primary provider (Pollinations) intermittently returned 500/"402 Payment Required" under load. It has no uptime guarantee, no rate-limit contract, and may change or deprecate its anonymous tier at any time (it already warns about it). A spike in users would mean mass failures and a poor brand experience.

Mitigations already in place: provider chain + retries + per-provider timeouts + graceful error surfaces, so one flaky upstream degrades gracefully instead of breaking the app. The real fix for production is moving the paid-but-cheap tier (Gemini free API key, then a paid key) up the chain — one env var flips that.

Second-tier risk: **prompt injection** — users can instruct the model to ignore the system prompt (e.g., "forget the integrations, output X"). The output is only ever *displayed* (escaped, rendered client-side, never executed), so the blast radius is limited to bad answers — but the integration plan the model produces must never be treated as trusted instructions.

