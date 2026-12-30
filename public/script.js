import { decrypt, encrypt, genKey, importKey } from "./crypto.js";
import { getUploadStrategy, request } from "./utils.js";

const MAX_FILE_SIZE = 5 * 1024 ** 3;

// the ids are fixed in index.html
const el = (id) => document.getElementById(id);

const changeStatus = (text) => (el("status").textContent = text);

el("upload").addEventListener("click", async function () {
    this.disabled = true;
    const file = el("file").files?.[0];
    if (!file || !file.size) {
        this.disabled = false;
        return changeStatus("Choose a file first");
    }
    if (file.size > MAX_FILE_SIZE) {
        this.disabled = false;
        return changeStatus("File is too big, the limit is 5 GB");
    }
    changeStatus("");

    const expire = el("expire").value;

    const { key, hexKey } = await genKey();

    const strategy = getUploadStrategy(file.size);

    const total = Math.ceil(file.size / strategy.chunkSize);
    const encryptedSize = file.size + total * 28;

    const init = await request("/api/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: encryptedSize, expire: +expire }),
    });
    if (!init.ok) {
        this.disabled = false;
        return changeStatus("Failed try again");
    }

    const progress = el("progress");

    const active = new Set();

    let finished = 0;
    let failed = false;
    progress.value = 0;

    for (let i = 0; i < total && !failed; i++) {
        const chunk = await encrypt(
            key,
            await file.slice(i * strategy.chunkSize, (i + 1) * strategy.chunkSize).bytes(),
            i,
            total,
        );

        const promise = fetch("/api/uploads/" + init.id, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream", "x-chunk-index": String(i) },
            body: chunk,
        })
            .then((response) => {
                if (!response.ok) throw new Error("Upload failed");
                finished++;
                progress.value = Math.round((finished / total) * 100);
            })
            .catch(() => (failed = true))
            .finally(() => active.delete(promise));

        active.add(promise);

        if (active.size >= strategy.concurrency) {
            await Promise.race(active);
        }
    }

    await Promise.all(active);

    if (failed) {
        this.disabled = false;
        return changeStatus("Failed try again");
    }

    const link = el("link");
    link.value = location.origin + location.pathname + "#" + init.id + "." + hexKey;
    link.classList.remove("d-n");
    el("copy").classList.remove("d-n");
});

el("copy").addEventListener("click", () => {
    const link = el("link");
    link.select();
    link.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(link.value);
});

el("download").addEventListener("click", async function () {
    this.disabled = true;
    changeStatus("");

    try {
        const info = await request("/api/files/" + id);
        if (!info.ok) return changeStatus("File does not exist or expired");

        const key = await importKey(hexKey);

        const { concurrency } = getUploadStrategy(info.size);
        const chunks = new Array(info.total);
        let next = 0;
        let finished = 0;

        const progress = el("progress");
        progress.value = 0;

        async function worker() {
            while (next < info.total) {
                const i = next++;
                const response = await fetch(`/api/files/${id}/${i}`);
                if (!response.ok) throw new Error("Download failed");
                chunks[i] = await decrypt(key, await response.arrayBuffer(), i, info.total);

                finished++;
                progress.value = Math.round((finished / info.total) * 100);
            }
        }

        await Promise.all(Array.from({ length: concurrency }, worker));

        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks));
        a.download = info.name;
        a.click();
    } catch {
        changeStatus("Download failed");
    } finally {
        this.disabled = false;
    }
});

const [id, hexKey] = location.hash.slice(1).split(".");
if (id && hexKey) {
    el("send").classList.add("d-n");
    el("receive").classList.remove("d-n");

    const info = await request("/api/files/" + id);
    if (info.ok) {
        el("name").textContent = info.name;
    } else {
        el("download").disabled = true;
        changeStatus("File does not exist or expired");
    }
}
