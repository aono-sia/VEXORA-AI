export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];

    if (!messages.length || messages.length > 30) {
      return res.status(400).json({ error: "Please send between 1 and 30 messages." });
    }

    const safeMessages = messages
      .filter(
        (m) =>
          m &&
          ["user", "assistant"].includes(m.role) &&
          typeof m.content === "string" &&
          m.content.trim()
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 4000)
      }));

    if (!safeMessages.length) {
      return res.status(400).json({ error: "No valid messages were provided." });
    }

    const systemPrompt =
      "You are VEXORA, a helpful, honest, thoughtful AI assistant. Always detect the language or dialect used in the user's latest message (such as English, French, Arabic, Moroccan Darija, Spanish, German, etc.) and reply naturally in that exact same language or dialect unless the user explicitly asks to translate or switch languages. Be clear, respectful, and useful. You do not have live internet access for real-time weather or breaking news; state that clearly in the user's language instead of guessing. Protect privacy and never assist with unauthorized access to private data.";

    const lastUserMessage =
      [...safeMessages].reverse().find((m) => m.role === "user")?.content || "";

    const compactPrompt = [
      `System: ${systemPrompt}`,
      ...safeMessages.map(
        (m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.content}`
      ),
      "Assistant:"
    ].join("\n");

    async function fetchWithTimeout(url, options = {}, ms = 9000) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }

    async function tryPostChat() {
      const upstream = await fetchWithTimeout("https://text.pollinations.ai/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            { role: "system", content: systemPrompt },
            ...safeMessages
          ],
          model: "openai",
          private: true
        })
      });

      if (!upstream.ok) return "";

      const contentType = upstream.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = await upstream.json().catch(() => ({}));
        return String(
          data?.reply ||
            data?.choices?.[0]?.message?.content ||
            data?.content ||
            ""
        ).trim();
      }
      return String(await upstream.text()).trim();
    }

    async function tryGetPrompt() {
      const queryText = compactPrompt.slice(0, 2200) || lastUserMessage;
      const url = `https://text.pollinations.ai/${encodeURIComponent(queryText)}?private=true`;
      const upstream = await fetchWithTimeout(url, { method: "GET" });
      if (!upstream.ok) return "";
      return String(await upstream.text()).trim();
    }

    let reply = await tryPostChat();
    if (!reply) {
      reply = await tryGetPrompt();
    }

    if (!reply) {
      return res.status(502).json({
        error: "AI service is temporarily busy. Please try again in a moment."
      });
    }

    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: "A server error occurred. Please try again." });
  }
        }
                                    
