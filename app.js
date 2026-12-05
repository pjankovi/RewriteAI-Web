"use strict";

const BACKEND_URL =
  "https://rewriteai-backend.ptrjankovic.workers.dev/";

const source = document.getElementById("source");
const status = document.getElementById("status");
const rewrite = document.getElementById("rewrite");
const answer = document.getElementById("answer");

let accessToken = "";
let currentDraft = "";
let hasDraft = false;
let revisionCount = 0;
let busy = false;

// Create the revision button.
const revise = document.createElement("button");
revise.id = "revise";
revise.type = "button";
revise.textContent = "Revise";
revise.className = rewrite.className;
revise.style.display = "none";

answer.insertAdjacentElement("afterend", revise);

// Keep manual edits synchronized.
source.addEventListener("input", () => {
  if (hasDraft) {
    currentDraft = source.value;
  }
});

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
  if (busy) return;

  // Always read the latest visible text.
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

  if (action === "revise" && !hasDraft) {
    status.textContent =
      "Generate a draft before revising.";
    return;
  }

  let instructions = "";

  if (action === "answer" || action === "revise") {
    const entered = window.prompt(
      action === "answer"
        ? "What would you like to say?"
        : "How would you like to revise this draft?"
    );

    if (entered === null) return;

    instructions = entered.trim();

    if (!instructions) {
      status.textContent =
        "Please provide instructions.";
      return;
    }

    if (instructions.length > 5000) {
      status.textContent =
        "Instructions are too long.";
      return;
    }
  }

  const token = getAccessToken();

  if (!token) return;

  if (action === "revise") {
    currentDraft = originalText;
  }

  busy = true;

  rewrite.disabled = true;
  answer.disabled = true;
  revise.disabled = true;
  source.readOnly = true;

  const activeButton =
    action === "rewrite" ? rewrite :
    action === "answer" ? answer : revise;

  activeButton.textContent =
    action === "rewrite" ? "Rewriting..." :
    action === "answer" ? "Answering..." :
    "Revising...";

  status.textContent =
    action === "rewrite" ? "Rewriting your text..." :
    action === "answer" ? "Generating your reply..." :
    "Revising your current draft...";

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    135000
  );

  try {
    const payload = {
      action,
      text: action === "revise"
        ? currentDraft
        : originalText
    };

    if (action === "answer" || action === "revise") {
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

    // ESSENTIAL:
    // Every successful result becomes the current draft.
    currentDraft = data.text;
    source.value = currentDraft;
    hasDraft = true;

    revise.style.display = "";

    if (action === "revise") {
      revisionCount++;

      status.textContent =
        `Revision ${revisionCount} complete.`;
    } else {
      revisionCount = 0;

      status.textContent =
        action === "rewrite"
          ? "Rewrite complete."
          : "Answer complete.";
    }

  } catch (error) {
    status.textContent =
      error.name === "AbortError"
        ? "Request timed out. Please try again."
        : error.message || "Unable to complete request.";

  } finally {
    clearTimeout(timeout);

    busy = false;

    rewrite.disabled = false;
    answer.disabled = false;
    revise.disabled = false;
    source.readOnly = false;

    rewrite.textContent = "Rewrite";
    answer.textContent = "Answer";
    revise.textContent = "Revise";
  }
}

rewrite.addEventListener("click", () => {
  processText("rewrite");
});

answer.addEventListener("click", () => {
  processText("answer");
});

revise.addEventListener("click", () => {
  processText("revise");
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
