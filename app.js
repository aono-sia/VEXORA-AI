(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const views = ["home", "chat", "history", "explore", "settings", "privacy"];
  const STORAGE_KEY = "vexora_conversations_v1";
  let conversations = loadConversations();
  let currentMessages = [];
  let busy = false;

  function loadConversations() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function saveConversations() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations.slice(0, 40)));
    } catch {
      toast("Could not save history on this device.");
    }
  }

  function toast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function showView(name) {
    views.forEach((view) => {
      const section = $(view + "View");
      if (section) section.classList.toggle("hidden", view !== name);
    });
    document.querySelectorAll(".nav-btn[data-view]").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === name);
    });
    const sidebar = document.querySelector(".sidebar");
    if (sidebar) sidebar.classList.remove("open");
    if (name === "history") renderHistory();
    if (name === "chat") scrollMessages();
  }

  function startApp() {
    $("welcome")?.classList.add("hidden");
    $("app")?.classList.remove("hidden");
    showView("home");
  }

  function scrollMessages() {
    const box = $("messages");
    if (box) box.scrollTop = box.scrollHeight;
  }

  function addMessage(role, content, extraClass = "") {
    const box = $("messages");
    if (!box) return;
    const welcome = box.querySelector(".assistant-welcome");
    if (welcome) welcome.remove();

    const item = document.createElement("div");
    item.className = `message ${role} ${extraClass}`.trim();
    item.textContent = content;
    box.appendChild(item);
    scrollMessages();
  }

  function renderMessages() {
    const box = $("messages");
    if (!box) return;
    box.innerHTML = "";
    if (!currentMessages.length) {
      const welcome = document.createElement("div");
      welcome.className = "assistant-welcome";
      welcome.innerHTML = '<div class="orbital-logo chat-orb"><span class="v-mark">V</span><i></i></div><h2>Hello. I\\'m VEXORA.</h2><p>I\\'m here to help you think, learn, search and create.</p>';
      box.appendChild(welcome);
      return;
    }
    currentMessages.forEach((message) => addMessage(message.role, message.content));
  }

  function persistCurrentConversation() {
    if (!currentMessages.length) return;
    const firstUser = currentMessages.find((m) => m.role === "user");
    const title = (firstUser?.content || "New conversation").slice(0, 58);
    const record = {
      id: Date.now(),
      title,
      updatedAt: new Date().toISOString(),
      messages: currentMessages.slice(-60)
    };
    conversations = [record, ...conversations.filter((c) => c.id !== record.id)].slice(0, 40);
    saveConversations();
  }

  function newChat() {
    persistCurrentConversation();
    currentMessages = [];
    renderMessages();
    showView("chat");
    $("chatInput")?.focus();
  }

  async function sendMessage(text) {
    const prompt = String(text || "").trim();
    if (!prompt || busy) return;

    startApp();
    showView("chat");
    currentMessages.push({ role: "user", content: prompt });
    addMessage("user", prompt);
    if ($("chatInput")) $("chatInput").value = "";
    if ($("homeInput")) $("homeInput").value = "";

    busy = true;
    const sendButton = $("sendBtn");
    if (sendButton) sendButton.disabled = true;
    const pending = document.createElement("div");
    pending.className = "message assistant";
    pending.textContent = "VEXORA is thinking…";
    pending.id = "vexoraPending";
    $("messages")?.appendChild(pending);
    scrollMessages();

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: currentMessages.slice(-30) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status}).`);
      }
      const reply = typeof data.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("VEXORA received an empty reply.");
      currentMessages.push({ role: "assistant", content: reply });
      pending.remove();
      addMessage("assistant", reply);
      persistCurrentConversation();
    } catch (error) {
      pending.remove();
      const message = error?.message || "Something went wrong. Please try again.";
      addMessage("assistant", message, "error");
      currentMessages.pop();
      toast(message);
    } finally {
      busy = false;
      if (sendButton) sendButton.disabled = false;
      $("chatInput")?.focus();
    }
  }

  function renderHistory() {
    const list = $("historyList");
    if (!list) return;
    list.innerHTML = "";
    if (!conversations.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No saved conversations yet.";
      list.appendChild(empty);
      return;
    }
    conversations.forEach((conversation) => {
      const button = document.createElement("button");
      button.className = "history-item";
      button.type = "button";
      button.textContent = conversation.title || "Conversation";
      button.addEventListener("click", () => {
        currentMessages = Array.isArray(conversation.messages) ? conversation.messages.slice() : [];
        renderMessages();
        showView("chat");
      });
      list.appendChild(button);
    });
  }

  $("getStarted")?.addEventListener("click", startApp);
  $("signInSkip")?.addEventListener("click", startApp);
  $("menuBtn")?.addEventListener("click", () => {
    document.querySelector(".sidebar")?.classList.toggle("open");
  });

  document.querySelectorAll(".nav-btn[data-view]").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.view));
  });

  $("newChatSide")?.addEventListener("click", newChat);
  $("homeSearch")?.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage($("homeInput")?.value);
  });
  $("chatForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage($("chatInput")?.value);
  });

  $("chatInput")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("chatForm")?.requestSubmit();
    }
  });

  document.querySelectorAll(".feature-card[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => sendMessage(button.dataset.prompt));
  });

  $("clearHistory")?.addEventListener("click", () => {
    conversations = [];
    currentMessages = [];
    saveConversations();
    renderHistory();
    toast("Local conversation history cleared.");
  });

  $("deleteData")?.addEventListener("click", () => {
    conversations = [];
    currentMessages = [];
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    renderHistory();
    renderMessages();
    toast("VEXORA data on this device has been deleted.");
  });

  renderMessages();
})();