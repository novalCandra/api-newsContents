import { rateLimit } from "express-rate-limit"

const limitRequest = rateLimit({
    windowMs: 15 * 60 * 100,
    limit: 3,
    standardHeaders: true,
    legacyHeaders: false,
    ipv6Subnet: 56
})

export default limitRequest