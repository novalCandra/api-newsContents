import "dotenv/config"
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js"

const connectionDatabase = process.env.DATABASE_URL

const client = postgres(connectionDatabase);
const db = drizzle(client)

export default db