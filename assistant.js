
/* VOID AI — Cloudflare Workers AI chat client */
(() => {
  "use strict";
  const shell = document.getElementById("vp-ai-shell");
  if (!shell) return;
  const endpoint = (shell.dataset.endpoint || "").replace(/\/+$/, "");
  const toggle = document.getElementById("vp-ai-toggle");
  const panel = document.getElementById("vp-ai-panel");
  const closeButton = document.getElementById("vp-ai-close");
  const form = document.getElementById("vp-ai-form");
  const input = document.getElementById("vp-ai-input");
  const sendButton = document.getElementById("vp-ai-send");
  const messagesNode = document.getElementById("vp-ai-messages");
  const statusNode = document.getElementById("vp-ai-status-text");
  const offlineNote = document.getElementById("vp-ai-offline-note");
  const quickPrompts = document.querySelectorAll("[data-vp-ai-prompt]");
  const history = [];
  let isOnline = false;
  let isSending = false;
  let typingNode = null;
  let healthRequest = null;

  function setStatus(mode, message) {
    shell.classList.toggle("is-online", mode === "online");
    shell.classList.toggle("is-offline", mode === "offline");
    statusNode.textContent = message;
    isOnline = mode === "online";
    input.disabled = !isOnline || isSending;
    sendButton.disabled = !isOnline || isSending;
    offlineNote.hidden = mode !== "offline";
  }

  function addMessage(role, text, isError = false) {
    const message = document.createElement("div");
    message.className = "vp-ai-message" + (role === "user" ? " is-user" : "") + (isError ? " is-error" : "");
    message.setAttribute("data-role", role);
    message.textContent = text;
    messagesNode.append(message);
    messagesNode.scrollTop = messagesNode.scrollHeight;
    return message;
  }

  function setSending(sending) {
    isSending = sending;
    input.disabled = !isOnline || sending;
    sendButton.disabled = !isOnline || sending;
    sendButton.setAttribute("aria-label", sending ? "Waiting for Void AI" : "Send message");
    if (sending) {
      typingNode = document.createElement("div");
      typingNode.className = "vp-ai-message";
      typingNode.setAttribute("role", "status");
      typingNode.setAttribute("aria-label", "Void AI is responding");
      typingNode.innerHTML = '<span class="vp-ai-typing" aria-hidden="true"><i></i><i></i><i></i></span>';
      messagesNode.append(typingNode);
      messagesNode.scrollTop = messagesNode.scrollHeight;
    } else if (typingNode) {
      typingNode.remove();
      typingNode = null;
    }
  }

  function openPanel() {
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => panel.classList.add("is-open"));
    if (!isOnline && !healthRequest) checkHealth();
    window.setTimeout(() => input.focus(), 180);
  }

  function closePanel(restoreFocus = false) {
    panel.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 230;
    window.setTimeout(() => { panel.hidden = true; }, delay);
    if (restoreFocus) toggle.focus();
  }

  async function checkHealth() {
    if (!endpoint) {
      setStatus("offline", "AI endpoint needs configuration");
      return;
    }
    const controller = new AbortController();
    healthRequest = controller;
    const timer = window.setTimeout(() => controller.abort(), 7000);
    setStatus("checking", "Connecting to Cloudflare AI…");
    try {
      const response = await fetch(endpoint + "/health", {
        method: "GET", cache: "no-store", headers: { "Accept": "application/json" }, signal: controller.signal
      });
      const payload = await response.json();
      if (!response.ok || payload.ok !== true) throw new Error("health_failed");
      setStatus("online", "Gemma 4 AI · Cloudflare Workers AI");
    } catch (error) {
      setStatus("offline", "Cloudflare AI is not connected");
    } finally {
      window.clearTimeout(timer);
      healthRequest = null;
    }
  }

  async function sendMessage(value) {
    const text = String(value || "").trim();
    if (!text || !isOnline || isSending) return;
    addMessage("user", text);
    history.push({ role: "user", content: text });
    while (history.length > 8) history.shift();
    input.value = "";
    setSending(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch(endpoint + "/chat", {
        method: "POST", mode: "cors", cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ messages: history }), signal: controller.signal
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = response.status === 429
          ? "That’s a lot of questions in a short time. Please try again in about a minute."
          : (payload.error || "The AI service could not complete that request.");
        addMessage("assistant", message, true);
        return;
      }
      const answer = typeof payload.answer === "string" ? payload.answer.trim() : "";
      if (!answer) throw new Error("empty_answer");
      addMessage("assistant", answer);
      history.push({ role: "assistant", content: answer });
      while (history.length > 8) history.shift();
    } catch (error) {
      const message = error.name === "AbortError"
        ? "The request timed out. Please try again."
        : "Void AI could not reach the Cloudflare service. Check the deployment and try again.";
      addMessage("assistant", message, true);
    } finally {
      window.clearTimeout(timer);
      setSending(false);
      input.focus();
    }
  }

  toggle.addEventListener("click", () => panel.hidden ? openPanel() : closePanel(true));
  closeButton.addEventListener("click", () => closePanel(true));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(input.value);
  });
  quickPrompts.forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.getAttribute("data-vp-ai-prompt") || "";
      if (isOnline) form.requestSubmit();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) closePanel(true);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !shell.contains(event.target)) closePanel();
  });

  addMessage("assistant", "Hey, player one! ✨ I’m Void AI, your tiny portfolio sidekick. Pick a quest or ask me about the builds, experiments and tech behind this universe.");
  setStatus("checking", "Checking Cloudflare AI…");
  checkHealth();
})();
