import { test } from "node:test";
import assert from "node:assert/strict";
import { encrypt, decrypt } from "../public/crypto.js";

const newKey = () =>
    crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const text = new TextEncoder().encode("secret");

test("decrypts what it encrypted", async () => {
    const key = await newKey();
    const result = await decrypt(key, await encrypt(key, text, 0, 1), 0, 1);
    assert.deepEqual(new Uint8Array(result), text);
});

test("rejects a moved, missing or changed chunk", async () => {
    const key = await newKey();
    const chunk = await encrypt(key, text, 0, 3);
    await assert.rejects(decrypt(key, chunk, 1, 3));
    await assert.rejects(decrypt(key, chunk, 0, 2));
    chunk[chunk.length - 1] ^= 1;
    await assert.rejects(decrypt(key, chunk, 0, 3));
});
