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

    const safeMessages = messages
      .filter(
        (m) =>
          m &&
          ["user", "assistant"].includes(m.role) &&
          typeof m.content === "string" &&
          m.content.trim()
      )
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 2000)
      }));

    if (!safeMessages.length) {
      return res.status(400).json({ error: "Please write a message first." });
    }

    const lastUserMessage =
      [...safeMessages].reverse().find((m) => m.role === "user")?.content || "";

    async function fetchWithTimeout(url, options = {}, ms = 7000) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }

    function needsWebSearch(text) {
      const q = text.toLowerCase();
      return (
        /(search|google|lookup|find|news|weather|price|today|latest|2025|2026|ابحث|بحث|قوقل|جوجل|اخبار|أخبار|طقس|ثمن|سعر|اليوم|الجديد|معلومة)/.test(
          q
        ) || q.split(/\s+/).length <= 5
      );
    }

    async function searchWebSnippet(query) {
      try {
        const cleanQ = query.replace(/[?!؟.]+$/g, "").trim().slice(0, 140);
        if (!cleanQ) return "";
        const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
          cleanQ
        )}&format=json&no_html=1&skip_disambig=1`;
        const r = await fetchWithTimeout(url, { method: "GET" }, 4500);
        if (!r.ok) return "";
        const data = await r.json().catch(() => ({}));

        const parts = [];
        if (data.AbstractText) parts.push(data.AbstractText);
        if (data.Answer) parts.push(String(data.Answer));
        if (Array.isArray(data.RelatedTopics)) {
          for (const item of data.RelatedTopics.slice(0, 3)) {
            if (item && typeof item.Text === "string" && item.Text.trim()) {
              parts.push(item.Text.trim());
            }
          }
        }
        return parts.join(" | ").slice(0, 1200);
      } catch {
        return "";
      }
    }

    const webContext = needsWebSearch(lastUserMessage)
      ? await searchWebSnippet(lastUserMessage)
      : "";

    const systemPrompt = [
      "You are VEXORA, a fast, smart, helpful AI assistant.",
      "Always reply in the exact same language or dialect used in the user's latest message (Arabic, Moroccan Darija, French, English, Spanish, etc.).",
      "Give clear, direct, well-structured answers quickly without unnecessary fluff.",
      webContext
        ? `Web search context (use only if relevant and accurate): ${webContext}`
        : "If real-time live data is unavailable, say so clearly in the user's language instead of guessing."
    ].join(" ");

    let reply = "";

    // 1. إذا كان متوفر GROQ_API_KEY في Vercel (أسرع وأكثر استقراراً في الطبقة المجانية)
    const groqKey = process.env.GROQ_API_KEY;
    if (groqKey) {
      try {
        const groqRes = await fetchWithTimeout(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${groqKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
              messages: [{ role: "system", content: systemPrompt }, ...safeMessages],
              temperature: 0.5,
              max_tokens: 900
            })
          },
          8000
        );

        if (groqRes.ok) {
          const gData = await groqRes.json().catch(() => ({}));
          reply = String(gData?.choices?.[0]?.message?.content || "").trim();
        }
      } catch {
        reply = "";
      }
    }

    // 2. بديل مجاني مباشر (Pollinations) بلا مفتاح إذا لم يكن Groq متاحاً أو فشل
    if (!reply) {
      const promptText = [
        `System: ${systemPrompt}`,
        ...safeMessages.map(
          (m) => `${m.role === "assistant" ? "VEXORA" : "User"}: ${m.content}`
        ),
        "VEXORA:"
      ].join("\n");

      try {
        const pRes = await fetchWithTimeout(
          `https://text.pollinations.ai/${encodeURIComponent(
            promptText.slice(0, 2200)
          )}?private=true`,
          { method: "GET" },
          8000
        );
        if (pRes.ok) {
          reply = String(await pRes.text()).trim();
        }
      } catch {
        reply = "";
      }
    }

    if (!reply) {
      return res.status(502).json({
        error: "AI service is busy right now. Please try again in a moment."
      });
    }

    return res.status(200).json({ reply });
  } catch {
    return res.status(500).json({ error: "Server error. Please try again." });
  }
}
  
