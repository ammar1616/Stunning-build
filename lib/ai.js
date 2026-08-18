import { PROVIDERS, resolveProviderChain } from "./providers.js";

export const INTEGRATIONS = [
  {
    id: "stripe",
    label: "Stripe",
    tagline: "Payments, subscriptions & billing",
    description: "Stripe for payments, subscriptions, invoices and billing flows",
  },
  {
    id: "shopify",
    label: "Shopify",
    tagline: "E-commerce storefront & admin",
    description: "Shopify for the storefront, products, carts and order management",
  },
  {
    id: "gmail",
    label: "Gmail",
    tagline: "Email send & inbox access",
    description: "Gmail for sending emails and reading the user's inbox via OAuth",
  },
  {
    id: "slack",
    label: "Slack",
    tagline: "Team messaging & notifications",
    description: "Slack for team notifications, alerts and chat workflows",
  },
  {
    id: "googlesheets",
    label: "Google Sheets",
    tagline: "Spreadsheets as a data layer",
    description: "Google Sheets as a lightweight data layer or reporting destination",
  },
];

export function buildSystemPrompt(selectedIntegrations) {
  const base = [
    "You are Stunning Build, an expert AI product engineer.",
    "Users describe an app they want to build; you turn that into a clear, practical build plan.",
    "Answer in well-structured Markdown. Be specific and actionable, not generic.",
    "If the prompt is vague, state the one or two most important assumptions you made and proceed anyway.",
  ].join(" ");

  if (!selectedIntegrations.length) {
    return `${base} No integrations were selected — suggest a sensible default integration in your plan.`;
  }

  const lines = selectedIntegrations
    .map((i) => `- ${i.label}: ${i.description}`)
    .join("\n");

  return [
    base,
    "",
    "The user selected these integrations to use in the app. Your plan MUST explicitly incorporate every one of them:",
    lines,
    "",
    "For each integration, include the concrete pieces the user needs: which service (API/SDK/App), typical setup steps, and how the integration fits the app's core flow.",
  ].join("\n");
}

const ATTEMPTS_PER_PROVIDER = 2;
const BACKOFF_MS = [0, 2000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function generate(messages) {
  const chain = resolveProviderChain();
  const errors = [];

  for (const name of chain) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_PROVIDER; attempt++) {
      try {
        const run = await PROVIDERS[name](messages);
        return run;
      } catch (err) {
        errors.push(`${name} (attempt ${attempt}): ${err.message}`);
        if (attempt < ATTEMPTS_PER_PROVIDER) await sleep(BACKOFF_MS[attempt - 1] ?? 2000);
      }
    }
  }

  throw new Error(
    `All AI providers failed. Tried ${chain.join(", ")}.\n${errors.join("\n")}`
  );
}

export function providerStatus() {
  return { chain: resolveProviderChain() };
}