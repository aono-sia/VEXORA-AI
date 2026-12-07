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
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 12000)
      }));

    if (!safeMessages.length) {
      return res.status(400).json({ error: "No valid messages were provided." });
    }

    const upstream = await fetch("https://text.pollinations.ai/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: [
          {
            role: "system",
            content:
              "You are VEXORA, a helpful, honest, thoughtful AI assistant. Be clear, respectful, and useful. Do not claim capabilities you do not have. Protect privacy. Do not help users access private browsing histories or personal data without authorization."
          },
          ...safeMessages
        ],
        model: "openai",
        private: true
      })
    });

    if (!upstream.ok) {
      return res.status(502).json({
        error: "The AI provider could not complete the request."
      });
    }

    const contentType = upstream.headers.get("content-type") || "";
    let reply = "";

    if (contentType.includes("application/json")) {
      const data = await upstream.json().catch(() => ({}));
      reply =
        data?.reply ||
        data?.choices?.[0]?.message?.content ||
        data?.content ||
        "";
    } else {
      reply = await upstream.text();
    }

    reply = String(reply || "").trim();

    if (!reply) {
      return res.status(502).json({ error: "The AI provider returned an empty response." });
    }

    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: "A server error occurred. Please try again." });
  }
  }
        
