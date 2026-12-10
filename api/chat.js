
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      error: "Method not allowed."
    });
  }

  const apiKey =
    process.env.OPENAI_API_KEY || process.env.AI_API_KEY;

  if (!apiKey) {
    return res.status(503).json({
      error: "VEXORA AI is not connected. Add OPENAI_API_KEY in Vercel Environment Variables."
    });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};

    if (!Array.isArray(body.messages)) {
      return res.status(400).json({
        error: "Messages must be an array."
      });
    }

    const messages = body.messages
      .filter(
        (message) =>
          message &&
          ["user", "assistant"].includes(message.role) &&
          typeof message.content === "string" &&
          message.content.trim()
      )
      .slice(-12)
      .map((message) => ({
        role: message.role,
        content: message.content.trim().slice(0, 3000)
      }));

    if (
      !messages.length ||
      !messages.some((message) => message.role === "user")
    ) {
      return res.status(400).json({
        error: "Please write a message first."
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      25000
    );

    let apiResponse;

    try {
      apiResponse = await fetch(
        "https://api.openai.com/v1/responses",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model:
              process.env.VEXORA_MODEL || "gpt-6-luna",

            instructions: [
              "You are VEXORA, a smart, friendly and helpful AI assistant.",
              "Always reply in the same language and dialect as the user's latest message.",
              "For Moroccan Darija, use natural Moroccan Darija.",
              "Give clear, accurate and useful answers.",
              "Explain difficult subjects step by step when needed.",
              "Be creative, thoughtful and respectful.",
              "Never invent facts or pretend to have tools you do not have.",
              "If you are unsure, say so honestly.",
              "Do not claim to remember other conversations unless their content is provided."
            ].join(" "),

            input: messages,
            max_output_tokens: 900,
            store: false
          }),
          signal: controller.signal
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    const data = await apiResponse.json().catch(() => ({}));

    if (!apiResponse.ok) {
      console.error("OpenAI error:", {
        status: apiResponse.status,
        message: data?.error?.message
      });

      if (apiResponse.status === 401) {
        return res.status(502).json({
          error: "Invalid OpenAI API key. Check your Vercel settings."
        });
      }

      if (apiResponse.status === 429) {
        return res.status(503).json({
          error: "API usage limit reached or service temporarily unavailable."
        });
      }

      return res.status(502).json({
        error: "OpenAI could not complete your request. Please try again."
      });
    }

    const reply = Array.isArray(data.output)
      ? data.output
          .filter((item) => item.type === "message")
          .flatMap((item) =>
            Array.isArray(item.content) ? item.content : []
          )
          .filter((part) => part.type === "output_text")
          .map((part) => part.text || "")
          .join("\n")
          .trim()
      : "";

    if (!reply) {
      return res.status(502).json({
        error: "VEXORA received an empty response."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("VEXORA server error:", error?.message);

    if (error?.name === "AbortError") {
      return res.status(504).json({
        error: "The AI took too long to respond. Please try again."
      });
    }

    return res.status(500).json({
      error: "Server error. Please try again."
    });
  }
      }
        
