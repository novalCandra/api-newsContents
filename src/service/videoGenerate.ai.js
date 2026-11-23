import "dotenv/config"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpeg from "fluent-ffmpeg";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { Client } from "magic-hour"
ffmpeg.setFfmpegPath(ffmpegStatic);
ffmpeg.setFfprobePath(ffprobeStatic.path);

const client = new Client({ token: process.env.MAGIC_HOUR_API_KEY })

/* ---------- Style presets (SHORT versions, made for the video generator) ----------
   The long "cartoon_style" instruction block belongs in the prompt of the LLM that
   writes the blueprint. Do NOT send it to Magic Hour: it is far too long. */
const PRESETS = {
    kawaii_duolingo:
        "2D flat vector, Duolingo-inspired kawaii, big round heads, small bodies, dot eyes, tiny smiles, rosy pink cheeks, thick clean dark outlines, bright saturated colors, bouncy squash and stretch motion",
    chibi_ninja:
        "2D flat vector chibi ninja, blocky-round heads, headbands and sashes, thick outlines, warm cream background with orange, navy and red accents, snappy hops and small dramatic poses",
    flat_corporate:
        "clean flat vector explainer style, simple rounded characters, dot eyes, thin uniform outlines, muted professional palette, smooth slides and subtle easing",
    retro_comic:
        "retro comic book, halftone dots, bold ink outlines, limited 4 to 5 color palette, slightly off-register print texture, stepped 12 fps feel, punchy pops",
    paper_cut:
        "layered cut-paper characters and scenery, soft drop shadows between layers, visible paper texture, pastel palette, parallax layers and gentle swings",
    storybook_watercolor:
        "soft hand-painted watercolor washes, gentle pencil outlines, warm muted palette, calm illustrated-book feel, slow floating motion and soft fades",
    pixel_art:
        "16-bit pixel art, limited palette, chunky pixel characters with simple dot faces, blocky backgrounds, sprite bobbing, pixel-snapped movement",
};
const DEFAULT_PRESET = "kawaii_duolingo";

// Safe upper limit for the prompt sent to Magic Hour (adjust if the docs say otherwise)
const MAX_PROMPT_CHARS = 1000;

function buildClipPrompt(scene, videoGeneration, cartoonStyle) {
    const preset = PRESETS[cartoonStyle] ?? PRESETS[DEFAULT_PRESET];
    const overall = (videoGeneration.overallStylePrompt ?? "").slice(0, 200);
    const styleText = [overall, preset].filter(Boolean).join(", ");

    // style is always kept in full; the scene description is trimmed if needed
    const sceneBudget = Math.max(100, MAX_PROMPT_CHARS - styleText.length - 2);
    const sceneText = String(scene.visualPrompt ?? "").trim().slice(0, sceneBudget);

    if (!sceneText) throw new Error("scene.visualPrompt is empty");
    return `${sceneText}, ${styleText}`;
}

/* ---------- Video clip ---------- */
async function generateClip(promptText, outPath) {
    console.log(`  prompt length: ${promptText.length} chars`);

    let res;
    try {
        res = await client.v1.textToVideo.generate(
            {
                name: path.basename(outPath),
                endSeconds: 5,
                model: "ltx-2.5",
                resolution: "480p",
                aspectRatio: "16:9", // horizontal 16:9, matches the 1280x720 ffmpeg output below
                style: { prompt: promptText },
            },
            { downloadOutputs: true, downloadDirectory: path.dirname(outPath) }
        );
    } catch (err) {
        // Show the real reason behind the 400 (the response body)
        try {
            const body = await err.response?.text();
            console.error(`Magic Hour error ${err.response?.status}:`, body);
        } catch { /* body already consumed */ }
        throw err;
    }

    const downloaded = res.downloadedPaths?.[0];
    if (downloaded) {
        if (downloaded !== outPath) fs.renameSync(downloaded, outPath);
        return outPath;
    }
    // fallback: download manually from the URL
    const url = res.downloads?.[0]?.url;
    if (!url) throw new Error("Magic Hour returned no video");
    const r = await fetch(url);
    fs.writeFileSync(outPath, Buffer.from(await r.arrayBuffer()));
    return outPath;
}

/* ---------- Voiceover (cuter, faster, higher pitch) ---------- */
async function generateVoiceover(text, outPath) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-"));
    try {
        const tts = new MsEdgeTTS();
        await tts.setMetadata(
            "id-ID-GadisNeural",
            OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
        );
        await tts.toFile(tmpDir, text, { rate: "+8%", pitch: "+15Hz" });
        const generated = path.join(tmpDir, "audio.mp3");
        if (!fs.existsSync(generated)) throw new Error("msedge-tts did not produce audio.mp3");
        fs.copyFileSync(generated, outPath);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

/* ---------- ffmpeg helpers ---------- */
const W = 1280, H = 720, FPS = 30; // 16:9 (change to 1920x1080 if you want Full HD)

const probe = (file) =>
    new Promise((resolve, reject) =>
        ffmpeg.ffprobe(file, (err, data) => (err ? reject(err) : resolve(data)))
    );

// Fails loudly if a file has no audio track, so you see the problem immediately
async function assertHasAudio(file) {
    const data = await probe(file);
    if (!data.streams.some((s) => s.codec_type === "audio")) {
        throw new Error(`No audio track in ${file}`);
    }
}

// video (looped) + narration -> one 16:9 clip, exactly as long as the narration
async function createSceneClip(videoPath, audioPath, outPath) {
    const narration = (await probe(audioPath)).format.duration;
    const duration = narration + 0.3; // small pause at the end of each scene

    await new Promise((resolve, reject) => {
        ffmpeg()
            .input(videoPath).inputOptions(["-stream_loop", "-1"])
            .input(audioPath)
            .videoFilters(
                `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},format=yuv420p`
            )
            .audioFilters("apad") // pad silence so audio and video have equal length
            .outputOptions([
                "-map 0:v:0", "-map 1:a:0",
                "-c:v libx264", "-preset veryfast",
                "-c:a aac", "-b:a 192k", "-ar 44100", "-ac 2",
                `-t ${duration.toFixed(2)}`,
            ])
            .save(outPath)
            .on("end", resolve)
            .on("error", reject);
    });

    await assertHasAudio(outPath);
    return outPath;
}

// Join clips without re-encoding (all clips use identical settings, so this is safe)
async function concatClips(clips, finalPath, outputFolder) {
    const listFile = path.join(outputFolder, "clips.txt");
    const lines = clips.map((c) => {
        const abs = path.resolve(c).replace(/\\/g, "/").replace(/'/g, "'\\''");
        return `file '${abs}'`;
    });
    fs.writeFileSync(listFile, lines.join("\n"));

    await new Promise((resolve, reject) => {
        ffmpeg()
            .input(listFile).inputOptions(["-f", "concat", "-safe", "0"])
            .outputOptions(["-c copy", "-movflags +faststart"])
            .save(finalPath)
            .on("end", resolve)
            .on("error", reject);
    });

    await assertHasAudio(finalPath);
}

/* ---------- Main ---------- */
export async function buildVideoKling(
    videoGeneration,
    outputFolder = "./temp_video",
    { maxScenes = Infinity, cartoonStyle } = {}
) {
    fs.mkdirSync(outputFolder, { recursive: true });
    const styleKey = cartoonStyle ?? videoGeneration.cartoonStyle ?? DEFAULT_PRESET;
    const scenes = videoGeneration.scenes.slice(0, maxScenes);
    const clips = [];

    for (const [i, scene] of scenes.entries()) {
        const n = i + 1;
        const raw = path.join(outputFolder, `raw_${n}.mp4`);
        const audio = path.join(outputFolder, `scene_${n}.mp3`);
        const clip = path.join(outputFolder, `clip_${n}.mp4`);

        console.log(`Scene ${n}/${scenes.length}: generating video...`);
        await generateClip(buildClipPrompt(scene, videoGeneration, styleKey), raw);

        console.log(`Scene ${n}/${scenes.length}: generating voiceover...`);
        await generateVoiceover(scene.narrationSegment, audio);

        console.log(`Scene ${n}/${scenes.length}: mixing...`);
        await createSceneClip(raw, audio, clip);
        clips.push(clip);
    }

    const finalPath = path.join(outputFolder, "final_video.mp4");
    await concatClips(clips, finalPath, outputFolder);
    return finalPath;
}