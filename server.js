import express from "express";
import http from "http";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

import db from "./db.js";

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const CLEANUP_RATE = 60_000;

// 5 GiB in 8 MiB chunks; the client never needs more
const MAX_CHUNKS = 640;
const MAX_SIZE = 5 * 1024 ** 3 + MAX_CHUNKS * 28;

const __dirname = path.resolve();

const dataDir = path.join("data");
await fs.mkdir(dataDir, { recursive: true });

app.use(express.json());

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.post("/api/init", async (req, res) => {
    const { name, size, expire } = req.body || {};
    if (typeof name !== "string" || !Number.isInteger(size) || size <= 0) {
        return res.status(400).json({ ok: false });
    }
    if (size > MAX_SIZE) return res.status(413).json({ ok: false, error: "File is too big" });
    if (![1, 24, 168].includes(expire)) return res.status(400).json({ ok: false });

    const id = randomUUID();
    await fs.mkdir(path.join(dataDir, id));
    const expireAt = Date.now() + expire * 3_600_000;
    db.prepare("INSERT INTO files (id, name, size, expire) VALUES (?, ?, ?, ?)").run(
        id,
        name,
        size,
        expireAt,
    );
    res.json({ ok: true, id });
});

app.put(
    "/api/uploads/:id",
    express.raw({ type: "application/octet-stream", limit: "9mb" }),
    async (req, res) => {
        const id = String(req.params.id);
        const index = Number(req.headers["x-chunk-index"]);
        const buffer = req.body;

        const record = db.prepare("SELECT size, expire, done FROM files WHERE id = ?").get(id);

        if (!record || Date.now() > record.expire) {
            return res.status(410).json({ ok: false, error: "File does not exist" });
        }

        if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= MAX_CHUNKS ||
            record.done ||
            !Buffer.isBuffer(buffer) ||
            buffer.length === 0
        ) {
            return res.status(400).json({ ok: false });
        }

        const uploadDir = path.resolve(dataDir, id);
        const targetPath = path.resolve(uploadDir, `chunk_${index}`);

        if (!targetPath.startsWith(uploadDir + path.sep)) {
            return res.status(400).json({ ok: false, error: "Invalid chunk path" });
        }

        const tempPath = `${targetPath}.${randomUUID()}.tmp`;

        await fs.mkdir(uploadDir, { recursive: true });
        await fs.writeFile(tempPath, buffer);
        await fs.rename(tempPath, targetPath);

        db.prepare("INSERT OR REPLACE INTO chunks (id, idx, size) VALUES (?, ?, ?)").run(
            id,
            index,
            buffer.length,
        );
        const { size: currentSize } = getTotals(id);

        if (currentSize > record.size) {
            db.prepare("DELETE FROM chunks WHERE id = ? AND idx = ?").run(id, index);
            await fs.rm(targetPath, { force: true });
            return res.status(413).json({ ok: false, error: "File is too big" });
        }

        if (currentSize === record.size) {
            db.prepare("UPDATE files SET done = 1 WHERE id = ?").run(id);
        }

        return res.json({ ok: true, done: currentSize === record.size });
    },
);

app.get("/api/files/:id", (req, res) => {
    const id = String(req.params.id);
    const record = db.prepare("SELECT name, expire, done FROM files WHERE id = ?").get(id);
    if (!record || Date.now() > record.expire || !record.done)
        return res.status(404).json({ ok: false });

    const { size, total } = getTotals(id);
    res.json({ ok: true, name: record.name, size, total });
});

app.get("/api/files/:id/:index", (req, res) => {
    const id = String(req.params.id);
    const index = String(req.params.index);
    const record = db.prepare("SELECT expire, done FROM files WHERE id = ?").get(id);
    if (!record || Date.now() > record.expire || !record.done || !/^\d+$/.test(index)) {
        return res.status(404).json({ ok: false });
    }
    res.sendFile(path.resolve(dataDir, id, `chunk_${index}`));
});

function getTotals(id) {
    return db
        .prepare("SELECT COALESCE(SUM(size), 0) AS size, COUNT(*) AS total FROM chunks WHERE id = ?")
        .get(id);
}

async function deleteExpired() {
    const expired = db.prepare("SELECT id FROM files WHERE expire < ?").all(Date.now());

    for (const { id } of expired) {
        try {
            await fs.rm(path.join(dataDir, id), { recursive: true, force: true });
            db.prepare("DELETE FROM chunks WHERE id = ?").run(id);
            db.prepare("DELETE FROM files WHERE id = ?").run(id);
        } catch (error) {
            // the row stays, so it is tried again next time
            console.error(`Could not delete ${id}:`, error);
        }
    }
}

deleteExpired();
setInterval(deleteExpired, CLEANUP_RATE);

const server = http.createServer(app);

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
