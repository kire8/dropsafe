export async function genKey() {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
        "encrypt",
        "decrypt",
    ]);

    const rawKey = await crypto.subtle.exportKey("raw", key);

    const hexKey = new Uint8Array(rawKey).toHex();
    return { key, hexKey };
}

export async function importKey(hexKey) {
    const bytes = Uint8Array.fromHex(hexKey);
    return await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM", length: 256 }, true, [
        "encrypt",
        "decrypt",
    ]);
}

// ties a chunk to its place, so reordered or missing chunks fail to decrypt
const position = (index, total) => new TextEncoder().encode(`${index}/${total}`);

export async function encrypt(key, bytes, index, total) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const params = { name: "AES-GCM", iv, additionalData: position(index, total) };
    const encrypted = new Uint8Array(await crypto.subtle.encrypt(params, key, bytes));

    const result = new Uint8Array(iv.length + encrypted.length);
    result.set(iv, 0);
    result.set(encrypted, iv.length);
    return result;
}

export async function decrypt(
    key,
    bytes,
    index,
    total,
) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const extractedIv = data.slice(0, 12);
    const extractedCiphertext = data.slice(12);
    return await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: extractedIv, additionalData: position(index, total) },
        key,
        extractedCiphertext,
    );
}
