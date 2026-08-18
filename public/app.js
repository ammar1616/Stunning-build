const promptEl = document.getElementById("prompt");
const countEl = document.getElementById("count");
const gridEl = document.getElementById("integration-grid");
const submitBtn = document.getElementById("submit");
const errorEl = document.getElementById("error");
const resultEmpty = document.getElementById("result-empty");
const resultBody = document.getElementById("result-body");
const markdownEl = document.getElementById("markdown");
const cursorEl = document.getElementById("cursor");
const providerPill = document.getElementById("provider-pill");
const resultNote = document.getElementById("result-note");
const copyBtn = document.getElementById("copy");

const selected = new Set();
let rawMarkdown = "";
let generating = false;

promptEl.addEventListener("input", () => {
  countEl.textContent = promptEl.value.length;
});

gridEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".integration");
  if (!btn) return;
  if (selected.has(btn.dataset.id)) selected.delete(btn.dataset.id);
  else selected.add(btn.dataset.id);
  btn.setAttribute("aria-pressed", String(selected.has(btn.dataset.id)));
  btn.classList.toggle("selected", selected.has(btn.dataset.id));
});

document.querySelectorAll(".chip-suggest").forEach((chip) => {
  chip.addEventListener("click", () => {
    promptEl.value = chip.dataset.example;
    countEl.textContent = promptEl.value.length;
    promptEl.focus();
  });
});

submitBtn.addEventListener("click", generate);
promptEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) generate();
});

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(rawMarkdown);
    const original = copyBtn.textContent;
    copyBtn.textContent = "Copied ✓";
    setTimeout(() => (copyBtn.textContent = original), 1500);
  } catch {
    copyBtn.textContent = "Copy failed";
  }
});

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function showResult(provider, model, note) {
  resultEmpty.hidden = true;
  resultBody.hidden = false;
  providerPill.textContent = `${provider} · ${model}`;
  resultNote.textContent = note || "";
  markdownEl.innerHTML = "";
  rawMarkdown = "";
  cursorEl.style.display = "inline-block";
}

async function generate() {
  if (generating) return;
  errorEl.hidden = true;

  const prompt = promptEl.value.trim();
  if (!prompt) {
    showError("Describe what you want to build first.");
    promptEl.focus();
    return;
  }

  generating = true;
  submitBtn.disabled = true;
  submitBtn.classList.add("loading");
  showResult("…", "connecting", "");

  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, integrations: [...selected] }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${res.status}).`);
    }
    if (!res.body) throw new Error("Empty response from server.");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let failed = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";

      for (const event of events) {
        const line = event.trim();
        if (!line.startsWith("data:")) continue;
        let data;
        try {
          data = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }

        if (data.type === "provider") {
          providerPill.textContent = `${data.provider} · ${data.model}`;
        } else if (data.type === "note") {
          resultNote.textContent = data.text;
        } else if (data.type === "chunk") {
          rawMarkdown += data.text;
          markdownEl.textContent = rawMarkdown;
          markdownEl.scrollTop = markdownEl.scrollHeight;
        } else if (data.type === "done") {
          renderMarkdown();
          cursorEl.style.display = "none";
        } else if (data.type === "error") {
          failed = data.message;
        }
      }
    }

    if (failed) throw new Error(failed);
  } catch (err) {
    markdownEl.textContent = "";
    cursorEl.style.display = "none";
    resultEmpty.hidden = false;
    resultBody.hidden = true;
    showError(err.message);
  } finally {
    generating = false;
    submitBtn.disabled = false;
    submitBtn.classList.remove("loading");
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderMarkdown() {
  const lines = rawMarkdown.replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let inCode = false;
  let inList = false;
  let listType = "";
  let inQuote = false;

  const closeList = () => {
    if (inList) {
      html += `</${listType}>\n`;
      inList = false;
    }
  };
  const closeQuote = () => {
    if (inQuote) {
      html += "</blockquote>\n";
      inQuote = false;
    }
  };

  for (const line of lines) {
    const codeMatch = line.match(/^```(\w*)/);
    if (codeMatch) {
      closeList();
      closeQuote();
      if (inCode) {
        html += "</code></pre>\n";
        inCode = false;
      } else {
        inCode = true;
        html += `<pre><code class="lang-${escapeHtml(codeMatch[1])}">`;
      }
      continue;
    }
    if (inCode) {
      html += escapeHtml(line) + "\n";
      continue;
    }
    if (!line.trim()) {
      closeList();
      closeQuote();
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      closeList();
      closeQuote();
      const level = h[1].length;
      html += `<h${level}>${inline(h[2])}</h${level}>\n`;
      continue;
    }
    if (line.startsWith("> ")) {
      closeList();
      if (!inQuote) {
        html += "<blockquote>\n";
        inQuote = true;
      }
      html += `<p>${inline(line.slice(2))}</p>\n`;
      continue;
    }
    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
      closeQuote();
      const type = /^\s*\d+\.\s+/.test(line) ? "ol" : "ul";
      if (!inList || listType !== type) {
        closeList();
        inList = true;
        listType = type;
        html += `<${type}>\n`;
      }
      html += `<li>${inline(line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""))}</li>\n`;
      continue;
    }
    if (/^\s*(?:[-*_]{3,}|___)$/.test(line.trim())) {
      closeList();
      closeQuote();
      html += "<hr />\n";
      continue;
    }
    closeList();
    closeQuote();
    html += `<p>${inline(line)}</p>\n`;
  }
  closeList();
  closeQuote();
  if (inCode) html += "</code></pre>\n";

  markdownEl.innerHTML = html;
}

function inline(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s;
}