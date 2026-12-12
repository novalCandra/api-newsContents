import express from "express"
import verifyTokenMiddlewate from "../middleware/verify.middleware.js"
import { AiController, getAllNewsController } from "../controller/ai.controller.js"
const apiRouterArtificialInteligence = express.Router()

apiRouterArtificialInteligence.get("/news", verifyTokenMiddlewate, getAllNewsController)
apiRouterArtificialInteligence.post("/generate", verifyTokenMiddlewate, AiController)


export default apiRouterArtificialInteligence