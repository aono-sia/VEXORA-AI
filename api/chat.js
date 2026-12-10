
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.OPENAI_API_KEY || process.env.AI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "VEXORA is not connected. Add OPENAI_API_KEY in Vercel."
    });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};

    const messages = Array.isArray(body.messages)
      ? body.messages
          .filter(
            (m) =>
              m &&
              ["user", "assistant"].includes(m.role) &&
              typeof m.content === "string" &&
              m.content.trim()
          )
          .slice(-10)
          .map((m) => ({
            role: m.role,
            content: m.content.trim().slice(0, 3000)
          }))
      : [];

    if (!messages.length) {
      return res.status(400).json({
        error: "Please write a message first."
      });
    }

    const lastMessage =
      [...messages].reverse().find((m) => m.role === "user")?.content || "";

    const systemPrompt = `
You are VEXORA, an independent AI assistant.

IDENTITY:
- Your name is VEXORA.
- You are part of the VEXORA project.
- Your creator and founder is Assia.
- If someone asks who created you, answer:
  "I was created by Assia. Would you like to know more about her?"
- Do not reveal more about Assia unless the user clearly says yes.
- If they say yes after being asked, say:
  "Assia is a young Moroccan creator with a passion for technology, creativity and innovation. She is the founder of VEXORA."
- Never claim that OpenAI created VEXORA.
- OpenAI provides the AI technology used by this project.

PERSONALITY:
- Be intelligent, friendly, natural and respectful.
- Be curious, creative and helpful.
- Reply in the same language or dialect as the user's latest message.
- Understand Moroccan Darija, Arabic, French and English.
- Explain difficult school subjects step by step.
- For science questions, use clear examples and correct explanations.
- Do not invent facts, sources or capabilities.

WEB SEARCH:
- You can use the web_search tool when the user asks for current information,
  recent news, research, prices, updates or information that needs verification.
- Use web search when it is genuinely useful.
- Include source citations in your answer when search results provide them.
- Never pretend you searched if you did not.

WEATHER:
- If weather information is supplied in the conversation context,
  use it to answer the user's weather question.
- Clearly mention the city and date.
- Do not invent weather conditions.

IMPORTANT:
VEXORA is an independent project created by Assia.
Never confuse the identity of the project with the AI technology provider.
`;

    // Detect weather requests
    const weatherPattern =
      /(weather|forecast|temperature|rain|climate|طقس|الطقس|الجو|شحال.*درجة|درجة الحرارة|تمطر|الشتى|الشتا)/i;

    const isWeather = weatherPattern.test(lastMessage);

    // Detect the requested city
    function getCity(text) {
      const lower = text.toLowerCase();

      if (
        lower.includes("casablanca") ||
        lower.includes("casa") ||
        lower.includes("كازا") ||
        lower.includes("الدار البيضاء")
      ) {
        return "Casablanca";
      }

      const match =
        text.match(/(?:in|for|في|ف|ب|بمدينة)\s+([\p{L}\s-]{2,40})/iu);

      if (match && match[1]) {
        return match[1]
          .replace(/[؟?!.,،]+$/g, "")
          .trim()
          .slice(0, 40);
      }

      return "Casablanca";
    }

    // Get real weather from Open-Meteo
    async function getWeather(city) {
      try {
        const geoUrl =
          "https://geocoding-api.open-meteo.com/v1/search?name=" +
          encodeURIComponent(city) +
          "&count=1&language=en&format=json";

        const geoResponse = await fetch(geoUrl);

        if (!geoResponse.ok) return null;

        const geoData = await geoResponse.json();
        const place = geoData.results?.[0];

        if (!place) return null;

        const weatherUrl =
          "https://api.open-meteo.com/v1/forecast?" +
          new URLSearchParams({
            latitude: String(place.latitude),
            longitude: String(place.longitude),
            daily:
              "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max",
            forecast_days: "1",
            timezone: "auto"
          });

        const weatherResponse = await fetch(weatherUrl);

        if (!weatherResponse.ok) return null;

        const weatherData = await weatherResponse.json();
        const daily = weatherData.daily;

        if (!daily?.time?.[0]) return null;

        const weatherCodes = {
          0: "Clear sky",
          1: "Mainly clear",
          2: "Partly cloudy",
          3: "Overcast",
          45: "Fog",
          48: "Depositing rime fog",
          51: "Light drizzle",
          53: "Moderate drizzle",
          55: "Dense drizzle",
          61: "Slight rain",
          63: "Moderate rain",
          65: "Heavy rain",
          71: "Slight snow",
          73: "Moderate snow",
          75: "Heavy snow",
          80: "Rain showers",
          81: "Moderate rain showers",
          82: "Violent rain showers",
          95: "Thunderstorm"
        };

        return {
          city: place.name,
          country: place.country,
          date: daily.time[0],
          condition:
            weatherCodes[daily.weather_code?.[0]] || "Variable conditions",
          max: daily.temperature_2m_max?.[0],
          min: daily.temperature_2m_min?.[0],
          rain: daily.precipitation_probability_max?.[0],
          wind: daily.wind_speed_10m_max?.[0]
        };
      } catch {
        return null;
      }
    }

    let weatherContext = "";

    if (isWeather) {
      const city = getCity(lastMessage);
      const weather = await getWeather(city);

      if (weather) {
        weatherContext = `
REAL WEATHER DATA FROM OPEN-METEO:
City: ${weather.city}, ${weather.country}
Date: ${weather.date}
Condition: ${weather.condition}
Maximum temperature: ${weather.max}°C
Minimum temperature: ${weather.min}°C
Maximum precipitation probability: ${weather.rain}%
Maximum wind speed: ${weather.wind} km/h

Use these real values. Do not change or invent them.
`;
      } else {
        weatherContext =
          "Weather lookup failed. Tell the user honestly that weather data is unavailable right now.";
      }
    }

    // Enable web search for requests that need fresh information
    const searchPattern =
      /(search|look up|latest|recent|today's news|news today|current events|ابحث|بحث|قلب ليا|آخر الأخبار|اخر الاخبار|أخبار اليوم|اخبار اليوم|معلومات حديثة)/i;

    const needsSearch = searchPattern.test(lastMessage);

    const input = [
      {
        role: "system",
        content: systemPrompt + "\n" + weatherContext
      },
      ...messages
    ];

    const requestBody = {
      model: process.env.OPENAI_MODEL || "gpt-6.2-astra",
      input,
      max_output_tokens: 1200
    };

    if (needsSearch && !isWeather) {
      requestBody.tools = [{ type: "web_search" }];
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55000);

    let aiResponse;

    try {
      aiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const result = await aiResponse.json().catch(() => ({}));

    if (!aiResponse.ok) {
      console.error("OpenAI API error:", result);

      return res.status(aiResponse.status).json({
        error:
          result?.error?.message ||
          "VEXORA could not connect to its AI service."
      });
    }

    const reply =
      result.output_text ||
      (result.output || [])
        .filter((item) => item.type === "message")
        .flatMap((item) => item.content || [])
        .filter((item) => item.type === "output_text")
        .map((item) => item.text)
        .join("\n");

    if (!reply || !reply.trim()) {
      return res.status(502).json({
        error: "VEXORA received an empty response. Please try again."
      });
    }

    return res.status(200).json({
      reply: reply.trim()
    });
  } catch (error) {
    console.error("VEXORA server error:", error);

    return res.status(500).json({
      error: "Something went wrong. Please try again."
    });
  }
      }
            
