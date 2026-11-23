import jwt from "jsonwebtoken"
import "dotenv/config"
const verifyTokenMiddlewate = async (req, res, next) => {
    try {
        const authHeader = req.headers?.authorization;

        if (!authHeader) {
            return res.status(401).json({
                status: false,
                message: "You must log in"
            })
        }

        if (!authHeader.startsWith(`Bearer `)) {
            return res.status(401).json({
                status: false,
                message: "You must log in"
            })
        }

        const token = authHeader.split(" ")[1];

        const decoded = jwt.verify(token, process.env?.JWT_SECRET);
        req.users = decoded
        next()
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: error.message
        })
    }
}


export default verifyTokenMiddlewate