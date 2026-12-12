import express from "express";
import cors from "cors";
import helment from "helmet";
import apiRouterArtificialInteligence from "./src/router/ai.route.js";
import authRouter from "./src/router/auth.route.js";
import limitRequest from "./src/middleware/rateLimiting.middleware.js";
import "dotenv/config";
// import "./src/jobs/newsJob.js"
const app = express();
const port = 3000;
app.use(express.json());
app.use(
  cors({
    origin: "https://news-contents.vercel.app",
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(helment());
app.get("/", (req, res) => {
  res.send(`Hello wordl`);
});

app.use("/api", authRouter, limitRequest);

app.use("/api", apiRouterArtificialInteligence);

app.listen(port, () => {
  console.log(`Back end berjalan pada port : ${port}`);
});

export default app;
