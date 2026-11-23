import "dotenv/config"
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js"

const connectionDatabase = process.env.DATABASE_URL

if (!connectionDatabase) {
    throw new Error("DATABASE_URL is not configured")
}
const client = postgres(connectionDatabase, {
    prepare: false,
    max: 1
});
const db = drizzle(client)

export default db