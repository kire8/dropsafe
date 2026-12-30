import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = 8123;
const BASE = `http://localhost:${PORT}`;
let dir;
let server;

// the server runs in an empty folder, so tests never touch your real data
before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dropsafe-"));
    server = spawn(process.execPath, [path.resolve("server.js")], {
        cwd: dir,
        env: { ...process.env, PORT: String(PORT) },
        stdio: ["ignore", "pipe", "inherit"],
    });
    await new Promise((resolve) => server.stdout.once("data", resolve));
});

after(async () => {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
    await rm(dir, { recursive: true, force: true });
});

async function init(body) {
    const response = await fetch(`${BASE}/api/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    return { status: response.status, data: (await response.json()) };
}

const upload = (id, index, text) =>
    fetch(`${BASE}/api/uploads/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "x-chunk-index": String(index) },
        body: text,
    });

test("rejects bad input", async () => {
    assert.equal((await init({ name: "a", size: -1, expire: 1 })).status, 400);
    assert.equal((await init({ name: "a", size: 5, expire: 2 })).status, 400);
    assert.equal((await init({ name: "a", size: 6 * 1024 ** 3, expire: 1 })).status, 413);
});

test("uploads chunks in any order and downloads them", async () => {
    const { data } = await init({ name: "a.txt", size: 10, expire: 1 });
    await upload(data.id, 1, "world");
    assert.equal((await fetch(`${BASE}/api/files/${data.id}`)).status, 404);
    await upload(data.id, 0, "hello");

    const info = await (await fetch(`${BASE}/api/files/${data.id}`)).json();
    assert.deepEqual(info, { ok: true, name: "a.txt", size: 10, total: 2 });
    assert.equal(await (await fetch(`${BASE}/api/files/${data.id}/0`)).text(), "hello");
});

test("rejects more data than declared", async () => {
    const { data } = await init({ name: "a", size: 3, expire: 1 });
    assert.equal((await upload(data.id, 0, "too long")).status, 413);
});

test("rejects uploads to an unknown or finished file", async () => {
    assert.equal((await upload("nope", 0, "x")).status, 410);
    const { data } = await init({ name: "a", size: 1, expire: 1 });
    await upload(data.id, 0, "x");
    assert.equal((await upload(data.id, 0, "y")).status, 400);
});

test("rejects empty chunks and huge indexes", async () => {
    const { data } = await init({ name: "a", size: 5, expire: 1 });
    assert.equal((await upload(data.id, 0, "")).status, 400);
    assert.equal((await upload(data.id, 640, "x")).status, 400);
});
