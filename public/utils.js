export function getUploadStrategy(fileSize) {
    const KB = 1024;
    const MB = 1024 * KB;

    const rawChunk = Math.round(fileSize / 32);
    const chunkSize = Math.min(8 * MB, Math.max(256 * KB, rawChunk));

    let concurrency = 4;
    if (fileSize < 1 * MB) concurrency = 1;
    else if (fileSize < 10 * MB) concurrency = 2;
    else if (fileSize < 100 * MB) concurrency = 4;
    else concurrency = 6;

    return { chunkSize, concurrency };
}

export async function request(url, options) {
    const response = await fetch(url, options);
    return await response.json();
}
