
(() => {
  "use strict";

  function initVexora() {
    const $ = (id) => document.getElementById(id);
    const views = ["home", "chat", "history", "explore", "settings", "privacy"];
    const STORAGE_KEY = "vexora_conversations_v1";

    let conversations = [];
    let currentMessages = [];
    let busy = false;

    function loadConversations() {
      try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    }

    conversations = loadConversations();

    function saveConversations() {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(conversations.slice(0, 40))
        );
      } catch {
        toast("Could not save history on this device.");
      }
    }

    function toast(message) {
      const el = $("toast");
      if (!el) {
        console.log(message);
        return;
      }
      el.textContent = message;
      el.classList.add("show");
      clearTimeout(toast.timer);
      toast.timer = setTimeout(() => el.classList.remove("show"), 3000);
    }

    function showView(name) {
      views.forEach((view) => {
        const section = $(view + "View");
        if (section) {
          section.classList.toggle("hidden", view !== name);
        }
      });

      document.querySelectorAll(".nav-btn[data-view]").forEach((button) => {
        button.classList.toggle("active", button.dataset.view === name);
      });

      document.querySelector(".sidebar")?.classList.remove("open");

      if (name === "history") renderHistory();
      if (name === "chat") scrollMessages();
    }

    function startApp() {
      const welcome = $("welcome");
      const app = $("app");

      if (welcome) welcome.classList.add("hidden");
      if (app) app.classList.remove("hidden");

      showView("home");
    }

    function scrollMessages() {
      const box = $("messages");
      if (box) box.scrollTop = box.scrollHeight;
    }

    function renderMessages() {
      const box = $("messages");
      if (!box) return;

      box.innerHTML = "";

      if (!currentMessages.length) {
        const welcome = document.createElement("div");
        welcome.className = "assistant-welcome";
        welcome.innerHTML = `
          <div class="orbital-logo chat-orb">
            <span class="v-mark">V</span><i></i>
          </div>
          <h2>Hello. I'm VEXORA.</h2>
          <p>I'm here to help you think, learn, search and create.</p>
        `;
        box.appendChild(welcome);
        return;
      }

      currentMessages.forEach((message) => {
        addMessage(message.role, message.content);
      });
    }

    function addMessage(role, content, extraClass = "") {
      const box = $("messages");
      if (!box) return;

      box.querySelector(".assistant-welcome")?.remove();

      const item = document.createElement("div");
      item.className = `message ${role} ${extraClass}`.trim();
      item.textContent = content;
      box.appendChild(item);

      scrollMessages();
    }

    function persistCurrentConversation() {
      if (!currentMessages.length) return;

      const firstUser = currentMessages.find(
        (message) => message.role === "user"
      );

      const record = {
        id: Date.now(),
        title: (firstUser?.content || "New conversation").slice(0, 58),
        updatedAt: new Date().toISOString(),
        messages: currentMessages.slice(-60)
      };

      conversations = [record, ...conversations].slice(0, 40);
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
      pending.textContent = "VEXORA is thinking...";
      pending.id = "vexoraPending";

      $("messages")?.appendChild(pending);
      scrollMessages();

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            messages: currentMessages.slice(-30)
          })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            data.error || `Request failed (${response.status}).`
          );
        }

        const reply =
          typeof data.reply === "string" ? data.reply.trim() : "";

        if (!reply) {
          throw new Error("VEXORA received an empty reply.");
        }

        currentMessages.push({
          role: "assistant",
          content: reply
        });

        pending.remove();
        addMessage("assistant", reply);
        persistCurrentConversation();

      } catch (error) {
        pending.remove();

        const message =
          error?.message || "Something went wrong. Please try again.";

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
          currentMessages = Array.isArray(conversation.messages)
            ? conversation.messages.slice()
            : [];

          renderMessages();
          showView("chat");
        });

        list.appendChild(button);
      });
    }

    // Welcome buttons
    $("getStarted")?.addEventListener("click", startApp);
    $("signInSkip")?.addEventListener("click", startApp);

    // Mobile menu
    $("menuBtn")?.addEventListener("click", () => {
      document.querySelector(".sidebar")?.classList.toggle("open");
    });

    // Navigation
    document.querySelectorAll(".nav-btn[data-view]").forEach((button) => {
      button.addEventListener("click", () => {
        showView(button.dataset.view);
      });
    });

    // New chat
    $("newChatSide")?.addEventListener("click", newChat);

    // Home search
    $("homeSearch")?.addEventListener("submit", (event) => {
      event.preventDefault();
      sendMessage($("homeInput")?.value);
    });

    // Chat form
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

    // Feature cards
    document.querySelectorAll(".feature-card[data-prompt]").forEach((button) => {
      button.addEventListener("click", () => {
        sendMessage(button.dataset.prompt);
      });
    });

    // Clear history
    $("clearHistory")?.addEventListener("click", () => {
      conversations = [];
      currentMessages = [];
      saveConversations();
      renderHistory();
      renderMessages();
      toast("Local conversation history cleared.");
    });

    // Delete all local data
    $("deleteData")?.addEventListener("click", () => {
      conversations = [];
      currentMessages = [];

      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}

      renderHistory();
      renderMessages();
      toast("VEXORA data on this device has been deleted.");
    });

    renderMessages();
    console.log("VEXORA initialized successfully.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initVexora, { once: true });
  } else {
    initVexora();
  }
})();
      
