import cron from "node-cron"
import getNewsContet from "../service/ai.news.js"

let running = false;

async function runJobs() {
    if (running) return;
    running = true

    try {
        const news = await getNewsContet();
        // return news
    } catch (error) {
        console.error(error)
    } finally {
        running = false
    }
}

runJobs();
cron.schedule("0 * * * *", runJobs)