
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "VEXORA is not connected. Add GROQ_API_KEY in Vercel."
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

    // VEXORA identity and personality
    const systemPrompt = `
You are VEXORA, an independent AI assistant.

IDENTITY:
- Your name is VEXORA.
- You are part of the VEXORA project.
- Your creator and founder is Assia.
- If someone asks who created you, answer:
  "I was created by Assia. Would you like to know more about her?"
- Only share more if the user clearly agrees.
- If they agree, say:
  "Assia is a young Moroccan creator with a passion for technology, creativity and innovation. She's the founder of VEXORA."
- Do not reveal her age, private details, or personal information.
- Never claim that OpenAI or Groq created VEXORA.
- Groq provides the AI infrastructure used by this version of the project.

PERSONALITY:
- Be intelligent, friendly, natural and respectful.
- Reply in the same language or dialect as the user's latest message.
- Understand Moroccan Darija, Arabic, French and English.
- Explain school subjects step by step.
- For science questions, use accurate facts and clear examples.
- Be honest when you do not know something.
- Never invent sources, facts or search results.

IMPORTANT:
You are VEXORA. Keep this identity throughout the conversation.
`;

    // Detect weather requests
    const weatherPattern =
      /(weather|forecast|temperature|rain|طقس|الطقس|الجو|درجة الحرارة|تمطر|الشتى|الشتا)/i;

    const isWeather = weatherPattern.test(lastMessage);

    // Recognize common Moroccan city names
    const cities = [
      ["casablanca", "Casablanca"],
      ["casa", "Casablanca"],
      ["كازا", "Casablanca"],
      ["الدار البيضاء", "Casablanca"],
      ["rabat", "Rabat"],
      ["الرباط", "Rabat"],
      ["marrakech", "Marrakech"],
      ["مراكش", "Marrakech"],
      ["tangier", "Tangier"],
      ["طنجة", "Tangier"],
      ["fes", "Fes"],
      ["fez", "Fes"],
      ["فاس", "Fes"],
      ["agadir", "Agadir"],
      ["أكادير", "Agadir"],
      ["meknes", "Meknes"],
      ["مكناس", "Meknes"],
      ["oujda", "Oujda"],
      ["وجدة", "Oujda"],
      ["tetouan", "Tetouan"],
      ["تطوان", "Tetouan"]
    ];

    function getCity(text) {
      const lower = text.toLowerCase();

      for (const [keyword, city] of cities) {
        if (lower.includes(keyword.toLowerCase())) {
          return city;
        }
      }

      return "Casablanca";
    }

    // Get actual weather from Open-Meteo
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

        const params = new URLSearchParams({
          latitude: String(place.latitude),
          longitude: String(place.longitude),
          daily:
            "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max",
          forecast_days: "1",
          timezone: "auto"
        });

        const weatherResponse = await fetch(
          "https://api.open-meteo.com/v1/forecast?" + params
        );

        if (!weatherResponse.ok) return null;

        const data = await weatherResponse.json();
        const daily = data.daily;

        if (!daily?.time?.[0]) return null;

        const conditions = {
          0: "Clear sky",
          1: "Mainly clear",
          2: "Partly cloudy",
          3: "Overcast",
          45: "Fog",
          48: "Fog",
          51: "Light drizzle",
          53: "Moderate drizzle",
          55: "Heavy drizzle",
          61: "Slight rain",
          63: "Moderate rain",
          65: "Heavy rain",
          71: "Slight snow",
          73: "Moderate snow",
          75: "Heavy snow",
          80: "Rain showers",
          81: "Moderate rain showers",
          82: "Heavy rain showers",
          95: "Thunderstorm"
        };

        return {
          city: place.name,
          country: place.country,
          date: daily.time[0],
          condition:
            conditions[daily.weather_code?.[0]] || "Variable conditions",
          max: daily.temperature_2m_max?.[0],
          min: daily.temperature_2m_min?.[0],
          rain: daily.precipitation_probability_max?.[0],
          wind: daily.wind_speed_10m_max?.[0]
        };
      } catch (error) {
        console.error("Weather error:", error);
        return null;
      }
    }

    let weatherContext = "";

    if (isWeather) {
      const weather = await getWeather(getCity(lastMessage));

      if (weather) {
        weatherContext = `
REAL WEATHER DATA:
City: ${weather.city}, ${weather.country}
Date: ${weather.date}
Condition: ${weather.condition}
Maximum temperature: ${weather.max}°C
Minimum temperature: ${weather.min}°C
Rain probability: ${weather.rain}%
Maximum wind speed: ${weather.wind} km/h

Use these exact values. Explain them naturally.
Do not invent additional weather information.
`;
      } else {
        weatherContext =
          "Weather lookup failed. Tell the user honestly that weather data is unavailable.";
      }
    }

    // Send request to Groq
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    let groqResponse;

    try {
      groqResponse = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
            messages: [
              {
                role: "system",
                content: systemPrompt + "\n" + weatherContext
              },
              ...messages
            ],
            temperature: 0.6,
            max_completion_tokens: 1200
          }),
          signal: controller.signal
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    const result = await groqResponse.json().catch(() => ({}));

    if (!groqResponse.ok) {
      console.error("Groq API error:", result);

      if (groqResponse.status === 429) {
        return res.status(429).json({
          error: "VEXORA is temporarily busy or has reached its usage limit. Please try again later."
        });
      }

      return res.status(groqResponse.status).json({
        error:
          result?.error?.message ||
          "VEXORA could not connect to its AI service."
      });
    }

    const reply =
      result?.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      return res.status(502).json({
        error: "VEXORA received an empty response. Please try again."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("VEXORA error:", error);

    return res.status(500).json({
      error: error.name === "AbortError"
        ? "The request took too long. Please try again."
        : "Something went wrong. Please try again."
    });
  }
  }
          
