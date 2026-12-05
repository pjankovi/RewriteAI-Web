"use strict";

const BACKEND_URL =
  "https://rewriteai-backend.ptrjankovic.workers.dev/";

const source = document.getElementById("source");
const status = document.getElementById("status");
const rewrite = document.getElementById("rewrite");
const answer = document.getElementById("answer");

let accessToken = "";

function getAccessToken() {
  if (accessToken) return accessToken;

  const entered = window.prompt(
    "Enter your 64-character RewriteAI access token:"
  );

  if (entered === null) return null;

  const token = entered.trim();

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    status.textContent =
      "Invalid access token. Use your application token, not your OpenAI API key.";
    return null;
  }

  accessToken = token;
  return accessToken;
}

async function processText(action) {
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

  let instructions = "";

  if (action === "answer") {
    const entered = window.prompt(
      "What would you like to say?"
    );

    if (entered === null) return;

    instructions = entered.trim();

    if (!instructions) {
      status.textContent =
        "Please provide reply instructions.";
      return;
    }

    if (instructions.length > 5000) {
      status.textContent =
        "Reply instructions are too long.";
      return;
    }
  }

  const token = getAccessToken();

  if (!token) return;

  rewrite.disabled = true;
  answer.disabled = true;
  source.readOnly = true;

  const activeButton =
    action === "rewrite" ? rewrite : answer;

  activeButton.textContent =
    action === "rewrite"
      ? "Rewriting..."
      : "Answering...";

  status.textContent =
    action === "rewrite"
      ? "Rewriting your text..."
      : "Generating your reply...";

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    135000
  );

  try {
    const payload = {
      action,
      text: originalText
    };

    if (action === "answer") {
      payload.instructions = instructions;
    }

    const response = await fetch(BACKEND_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: controller.signal
    });

    const data = await response.json();

    if (response.status === 401) {
      accessToken = "";
      throw new Error(
        "Access token rejected. Please try again."
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "Request failed."
      );
    }

    if (
      typeof data.text !== "string" ||
      !data.text.trim()
    ) {
      throw new Error("No generated text received.");
    }

    if (/[\u2013\u2014]/u.test(data.text)) {
      throw new Error(
        "The result failed punctuation validation."
      );
    }

    source.value = data.text;

    status.textContent =
      action === "rewrite"
        ? "Rewrite complete."
        : "Answer complete.";

  } catch (error) {
    status.textContent =
      error.name === "AbortError"
        ? "Request timed out. Please try again."
        : error.message || "Unable to complete request.";

  } finally {
    clearTimeout(timeout);

    rewrite.disabled = false;
    answer.disabled = false;
    source.readOnly = false;

    rewrite.textContent = "Rewrite";
    answer.textContent = "Answer";
  }
}

rewrite.addEventListener("click", () => {
  processText("rewrite");
});

answer.addEventListener("click", () => {
  processText("answer");
});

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
