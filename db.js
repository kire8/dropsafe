import { DatabaseSync } from "node:sqlite";

// creates app.db in the current folder if it doesn't exist
const db = new DatabaseSync("app.db");

db.exec(`
    CREATE TABLE IF NOT EXISTS files (
        id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        size INTEGER NOT NULL,
        expire INTEGER NOT NULL,
        done INTEGER NOT NULL DEFAULT 0
    )
`);

db.exec(`
    CREATE TABLE IF NOT EXISTS chunks (
        id TEXT NOT NULL,
        idx INTEGER NOT NULL,
        size INTEGER NOT NULL,
        PRIMARY KEY (id, idx)
    )
`);

export default db;
