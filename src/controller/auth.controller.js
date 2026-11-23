import { users } from "../db/schema.js";
import bcrypt from "bcrypt"
import db from "../db/database.js";
import jwt from "jsonwebtoken"
import { eq } from "drizzle-orm";
import "dotenv/config"
export const loginauthController = async (req, res) => {
    try {
        const { email, password } = req.body

        const [user] = await db.select({
            id: users.id,
            email: users.email,
            password: users.password
        }).from(users).where(eq(users.email, email)).limit(1)

        const hashPassowrd = await bcrypt.compare(password, user.password)
        if (!hashPassowrd) {
            return res.status(401).json({ status: false, message: "Invalid email or password" });
        }
        const token = jwt.sign(
            { id: user?.id, email: user.email },
            process.env.JWT_SECRET,
            { expiresIn: "1d" }
        )

        return res.status(200).json({
            status: true,
            message: "success login",
            data: {
                name : email,
                token : token
            }
        })
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: error.message
        })
    }
}

export const AuthControllerRegister = async (req, res) => {
    const saltRounds = 8;
    try {
        const { fullname, email, password } = req.body;
        const hashPassword = await bcrypt.hash(password, saltRounds)
        const createbody = await db.insert(users).values({ fullname, email, password: hashPassword }).returning({ id: users.id, fullname: users.fullname, email: users.email })

        if (!createbody) {
            return res.status(402).json({
                status: false,
                message: "Not create account data"
            })
        }
        return res.status(201).json({
            status: true,
            message: "sucess create accounts",
            // data: createbody
        })
    } catch (error) {
        console.log(error)
        return res.status(500).json({
            status: false,
            message: "invalid error"
        })
    }
}