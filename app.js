"use strict";

const BACKEND_URL =
  "https://rewriteai-backend.ptrjankovic.workers.dev/";

const source = document.getElementById("source");
const status = document.getElementById("status");
const rewrite = document.getElementById("rewrite");
const answer = document.getElementById("answer");

let accessToken = "";

// Request the private application access token.
function getAccessToken() {
  if (accessToken) {
    return accessToken;
  }

  const entered = window.prompt(
    "Enter your 64-character RewriteAI access token:"
  );

  if (entered === null) {
    return null;
  }

  const token = entered.trim();

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    status.textContent =
      "Invalid access token. Use your 64-character application token, not your OpenAI API key.";
    return null;
  }

  accessToken = token;
  return accessToken;
}

// Rewrite the supplied text.
rewrite.addEventListener("click", async () => {
  const originalText = source.value;

  if (!originalText.trim()) {
    status.textContent =
      "Please enter or paste some text first.";
    source.focus();
    return;
  }

  if (originalText.length > 20000) {
    status.textContent = "Text is too long.";
    return;
  }

  const token = getAccessToken();

  if (!token) return;

  rewrite.disabled = true;
  answer.disabled = true;
  source.readOnly = true;

  rewrite.textContent = "Rewriting...";
  status.textContent = "Rewriting your text...";

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    135000
  );

  try {
    const response = await fetch(BACKEND_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "rewrite",
        text: originalText
      }),
      cache: "no-store",
      signal: controller.signal
    });

    const data = await response.json();

    if (response.status === 401) {
      accessToken = "";
      throw new Error(
        "Access token rejected. Tap Rewrite to try again."
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "Rewrite failed."
      );
    }

    if (
      typeof data.text !== "string" ||
      !data.text.trim()
    ) {
      throw new Error("No rewritten text received.");
    }

    // Final client-side dash validation.
    if (/[\u2013\u2014]/u.test(data.text)) {
      throw new Error(
        "The result failed punctuation validation."
      );
    }

    // Preserve paragraphs and meaningful line breaks.
    source.value = data.text;

    status.textContent = "Rewrite complete.";

  } catch (error) {
    status.textContent =
      error.name === "AbortError"
        ? "Request timed out. Please try again."
        : error.message || "Unable to rewrite text.";

  } finally {
    clearTimeout(timeout);

    rewrite.disabled = false;
    answer.disabled = false;
    source.readOnly = false;
    rewrite.textContent = "Rewrite";
  }
});

// Answer will be implemented in Step 5.
answer.addEventListener("click", () => {
  status.textContent =
    "Answer functionality is coming in Step 5.";
});

// Preserve existing offline support.
const worker = document.getElementById("worker");

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      worker.textContent = "Offline support ready.";
    })
    .catch(() => {
      worker.textContent = "Offline setup failed.";
    });
} else {
  worker.textContent =
    "Service workers unavailable.";
}
