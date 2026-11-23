import express from "express"
import AiController from "../controller/ai.controller.js"
import verifyTokenMiddlewate from "../middleware/verify.middleware.js"
const apiRouterArtificialInteligence = express.Router()

apiRouterArtificialInteligence.post("/generate", verifyTokenMiddlewate, AiController)


export default apiRouterArtificialInteligence