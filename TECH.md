# TECH.md — AI SDK 5 (Vercel)

Chosen technology: **AI SDK 5** — the 2025 major release of Vercel's open-source TypeScript toolkit for building AI applications (shipped July 31, 2025; 2M+ weekly downloads as of release). It is directly relevant to this project, which is a Node.js app that calls an AI model with streaming and provider fallback — exactly what AI SDK 5 standardizes.

## What is it?

AI SDK 5 is a unified, model-agnostic toolkit for AI features in TypeScript/JavaScript apps. Its headline changes over the previous major version:

- **One API for every model.** `generateText` / `streamText` / `generateObject` work the same across 100+ models (OpenAI, Anthropic, Google Gemini, Groq, Mistral, DeepSeek, etc.) through a versioned provider specification.
- **SSE as the standard streaming protocol.** Server and client communicate over plain Server-Sent Events with typed "data parts" — no custom wire formats.
- **Built-in fallbacks.** `streamText(..., { fallbacks: [...] })` automatically tries a secondary model when the primary is down — the exact "if 1 is busy, shift to 2" requirement of this task, first-class in the library.
- **Fully typed tools.** Tool calls stream their inputs, support lifecycle hooks, and provider-executed tools can append results to message history automatically.
- **Framework coverage.** Chat UI hooks for React, Vue, Svelte and Angular (the same API shape in each).
- **Speech + audio.** Generation and transcription behind the same provider abstraction.
- **Ecosystem.** AI Gateway (one key, no per-provider markup), plus long-running "Workflows" for agentic apps (2026 additions).

## How could Stunning use it?

This task would map onto AI SDK 5 almost 1:1:

1. **Replace my hand-rolled provider chain** (lib/providers.js) with `streamText({ model, system, prompt, fallbacks: [...] })` — my per-provider SSE parsing, retry and failover logic shrinks to a single call.
2. **Keep the same streaming UX** — AI SDK's SSE data parts replace my hand-written `data:` framing on the server, and the client parser simplifies to an SDK consumer.
3. **Model the integrations as typed tools.** Instead of only injecting "Stripe" as text context, each integration could be a schema-typed tool (`createStripeCheckoutSession`, `sendGmailDraft`) — the AI plans around them and the UI could even let a user "execute" a step.
4. **Future-proof provider switching** — adding Gemini/Groq/premium models is a one-line change instead of writing a new adapter.

## What are its limitations?

- **TypeScript-first.** The docs and API surface assume TS; this submission is deliberately dependency-free vanilla JS, so adopting it means adding a type-check step.
- **Providers still need keys.** The free anonymous endpoints (Pollinations-style, zero-config) are not first-class — you'd write a custom provider implementation for them. So for a *keyless* demo it adds complexity rather than removing it.
- **UI hooks are framework-centric.** The big UX wins (`useChat`) target React/Vue/Svelte/Angular; a vanilla-HTML page like mine only benefits on the server side.
- **Vercel gravity.** Global provider and docs default toward Vercel AI Gateway; teams fully self-hosting get a slightly secondary experience.
- **Dependency surface.** `ai` + per-provider packages are actively maintained, but it's another layer whose versioning you inherit (V2→V3→V4 spec migrations are already happening).

## Would I use it today? Why or why not?

**Yes — but only once this app stops being a keyless demo.**

The reason to adopt it today: it deletes real, bug-prone code from this repo (stream parsing, failover bookkeeping) and adds typed tools, which is the natural next feature (executable integration steps). The reason to wait: the task's constraints were zero-config, keyless, free-only AI and a 2-hour budget — a ~60-line custom adapter with `fetch` was the smallest thing that could work, with no dependencies to explain and no TS build step. The moment we add a second paid/free-tier model provider or tool calling, AI SDK 5 is the right upgrade path, and the migration is small because the architecture (system prompt + messages + streamed SSE to the client) is already SDK-shaped.
