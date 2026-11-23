import express from "express";
import { AuthControllerRegister, loginauthController } from "../controller/auth.controller.js";
const authRouter = express.Router()

authRouter.post("/login", loginauthController)
authRouter.post("/register", AuthControllerRegister)
export default authRouter