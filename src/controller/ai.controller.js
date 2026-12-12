// import crypto from "node:crypto"
import { ExtractArticle } from "../service/ai.extract.js";
import getNewsContet from "../service/ai.news.js";
import { ResponseAiService } from "../service/ai.service.js";
// import { buildVideoKling } from "../service/videoGenerate.ai.js";

const ALLOWED_TONES = new Set(["casual", "formal", "neutral"]);
export const jobs = new Map();
export const AiController = async (req, res) => {
    try {
        const { url, tone = "casual" } = req.body ?? {};
        if (typeof url !== "string" || url.length > 2048) return res.status(400).json({
            status: false,
            message: "Invalid Input"
        })

        if (!ALLOWED_TONES.has(tone)) return res.status(400).json({
            status: false,
            message: "Invalid Input"
        })

        const article = await ExtractArticle(url)
        const createArticle = await ResponseAiService(article.textContent.slice(0, 2000), tone);

        // const videoGenaretion = createArticle.videoGeneration;
        // console.log(createArticle)
        // const jobId = crypto.randomUUID();
        // jobs.set(jobId, { status: "processing" })

        // buildVideoKling(videoGenaretion, `./temp_video/${jobId}`, { maxScenes: 1 })
        //     .then(() => jobs.set(jobId, { status: "done", videoUrl: `/videos/${jobId}/finaly_video.mp4` }))
        //     .catch((err) => {
        //         console.log(err)
        //         jobs.set(jobId, { status: "failed", message: err.message })
        //     })

        return res.status(201).json({
            status: true,
            message: "success extract article",
            data: createArticle
        })
    } catch (error) {
        console.log(error)
        return res.status(500).json({
            status: false,
            message: error.message
        })
    }
}

export const getAllNewsController = async (req, res) => {

    function parseAiArticle(rawText) {
        if (Array.isArray(rawText)) return rawText;

        const cleaned = String(rawText)
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/^```\s*$/i, "")
            .trim();

        const parsed = JSON.parse(cleaned);
        return Array.isArray(parsed) ? parsed : (parsed.article || [])
    }

    const data = await getNewsContet();

    const articles = parseAiArticle(data).map((item, idx) => ({
        id: item.id || `news-${idx + 1}`,
        category: item.category ?? null,
        region: item.region ?? null,
        title: item.title ?? "",
        summary: item.summary ?? "",
        image_url: item.image_url ?? null,
        source_name: item.source_name ?? null,
        source_url: item.source_url ?? null,
        confidence: item.confidence ?? null,
        published_at: item.published_at ?? null,
    }));


    try {

        return res.status(200).json({
            status: true,
            message: "success get data",
            data: articles
        })
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: error.message
        })
    }
}