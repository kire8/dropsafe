# DropSafe

Share files with a link. Files are encrypted in your browser before upload, so the server only stores encrypted data.

## Features

- **Encryption:** AES-GCM with a 256 bit key that stays in the link after the `#`, so it is never sent to the server
- **Chunked transfer:** files are split into chunks and uploaded and downloaded in parallel
- **Expiry:** links last 1 hour, 1 day or 7 days, then the file is deleted from disk
- **Progress:** progress bar for upload and download
- **Size limit:** up to 5 GB per file

## Run it

```bash
npm install
npm start
npm test
```

Open http://localhost:8080, upload a file and open the link to download it.

## Notes

- Needs Node.js 22.13 or newer and a recent browser
- Encryption only works on `localhost` or HTTPS, so use HTTPS when hosting it
- File names and sizes are not encrypted
- Downloads are put together in browser memory, so very large files can fail on some devices
- There is no total storage limit or rate limit, add them before making it public
