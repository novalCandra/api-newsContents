import "dotenv/config";
import { OpenAI } from "openai";
const newsApiGetllAllData = `
Act as a senior technology, startup, and AI intelligence analyst. Retrieve and synthesize the 6 most significant global and Indonesian news stories from the past 24 hours (or up to 48 hours if daily coverage is limited) across three core pillars: **Technology**, **Startup**, and **AI**.

### Content Safety & Domain Validation Rules (Mandatory)
- Strictly exclude any content, headlines, domains, or images related to pornography, sexually explicit/NSFW material, erotica, online gambling (judi online), graphic violence/gore, spam farms, or clickbait aggregators.
- Verify that both the source domain and headline are safe-for-work and aligned with mainstream technology, startup, or business reporting.

### Strict Sourcing & Grounding Rules
- Use web search/retrieval tools to find real, recent articles; never invent metrics, URLs, or image links.
- Prioritize primary sources and reputable outlets:
  - Global: Reuters, Bloomberg, Financial Times, TechCrunch, The Verge, Ars Technica, Wired, MIT Technology Review, Nikkei Asia, Rest of World.
  - Indonesia/SEA: Tech in Asia Indonesia, DailySocial, DealStreetAsia, Katadata, Kontan, Kompas Tekno, Antara, CNBC Indonesia Tech.
- Explicitly separate confirmed facts from rumors or projections using the "confidence" field.
- Do not duplicate the same news story across different categories; each of the 6 items must cover a distinct event or announcement.
- If a valid article thumbnail/og:image URL is not directly available from the retrieved source, set "image_url" to null.

### Coverage Requirements & Exact Quota (Total = 6 Items)
Return **EXACTLY 6 unique news items** distributed evenly across the three pillars (2 items per pillar):
1. **AI (2 items):** Frontier & open-weights models, reasoning/agentic systems, compute/GPU supply chain, enterprise adoption, developer APIs, and AI regulation (Global & Indonesia).
2. **Startup (2 items):** Notable funding rounds (Seed through Late-stage), M&A, exits, pivots, and standout B2B/B2C launches with deal stage, amount, lead investors, and problem solved (Global & Indonesia).
3. **Technology (2 items):** Consumer/enterprise hardware, cloud/edge computing, cybersecurity incidents/patches, robotics, supply chain shifts, and digital/telecom policy (Global & Indonesia).

Ensure **2 to 3 of the 6 total items** cover **Indonesia / Southeast Asia** ("region": "Indonesia"), and the remaining items cover **Global** news ("region": "Global").

### Output Rules & JSON Schema (Strict)
- Output MUST be a JSON array containing **exactly 6 objects** with sequential IDs from "news-1" through "news-6".
- Write "title" (max 12 words) and "summary" (2–3 concise sentences, max 45 words) in clear, objective English.
- Return ONLY a valid raw JSON array (no markdown fences like json, no intro/outro text, no wrapper object) matching this exact schema:

[
   {
      "id": "news-1",
      "category": "AI | Startup | Technology",
      "region": "Global | Indonesia",
      "title": "Concise and clear news headline",
      "summary": "Brief 2-3 sentence summary covering the core event, key details, and impact.",
      "image_url": "https://example.com/thumbnail.jpg",
      "source_name": "Outlet Name",
      "source_url": "https://example.com/full-article-url",
      "confidence": "Confirmed | Reported | Rumored",
      "published_at": "YYYY-MM-DD"
   }
]
`;

let client;
function getClientService() {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("MESSAGE_ERROR_API");
  return (client ??= new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
  }));
}

export default async function getNewsContet() {
  const client = getClientService();
  const prompt = newsApiGetllAllData.replace(
    "[TIMEFRAME, e.g., past 24 hours / past 7 days]",
    "past 24 hours",
  );

  if (!prompt || !prompt.trim()) throw new Error("Prompt is empty");

  const res = await client.chat.completions.create({
    model: "meta/muse-ember-1.1:free",
    messages: [{ role: "user", content: prompt }],
  });

  return res.choices[0].message.content;
}
