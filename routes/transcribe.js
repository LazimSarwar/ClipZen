/**
 * routes/transcribe.js
 *
 * POST /api/transcribe
 *   - Body can be JSON { url } for URL mode
 *   - Body can be multipart/form-data with a "file" field for local file mode
 *
 * Streams results back as SSE (text/event-stream).
 */

const express  = require("express");
const router   = express.Router();
const multer   = require("multer");
const path     = require("path");
const fs       = require("fs");
const os       = require("os");
const { randomUUID } = require("crypto");
const { transcribeVideo, transcribeFile } = require("../utils/transcriber");
const { validateRequestUrl } = require("../utils/url");

// Store uploads in OS temp dir with original extension preserved
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename:    (_req,  file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".mp4";
    cb(null, `viddl_upload_${randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB max
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(mp3|mp4|m4a|wav|ogg|flac|webm|mkv|mov|avi|aac|opus)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      const err = new Error(`Unsupported file type: ${path.extname(file.originalname) || "(none)"}`);
      err.status = 400;
      cb(err);
    }
  },
});

// SSE helper
function sseSetup(res) {
  res.setHeader("Content-Type",  "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection",    "keep-alive");
  res.flushHeaders();
  return (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ── URL mode: POST /api/transcribe  (JSON body) ──────────────────────────────
router.post("/", express.json({ limit: "16kb" }), async (req, res) => {
  const checked = validateRequestUrl((req.body || {}).url);
  if (checked.error) return res.status(checked.status).json({ error: checked.error });
  const { url } = checked;

  const send = sseSetup(res);
  try {
    send("status", { message: "Extracting audio from URL..." });
    await transcribeVideo(url, send);
    send("done", { message: "Transcription complete." });
  } catch (err) {
    console.error("Transcribe (URL) error:", err.message);
    send("error", { message: err.message || "Transcription failed." });
  } finally {
    res.end();
  }
});

// ── File mode: POST /api/transcribe/file  (multipart form) ───────────────────
router.post("/file", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded." });
  }

  const filePath = req.file.path;
  const send = sseSetup(res);

  try {
    send("status", { message: `File received: ${req.file.originalname} (${(req.file.size / 1048576).toFixed(1)} MB)` });
    await transcribeFile(filePath, send);
    send("done", { message: "Transcription complete." });
  } catch (err) {
    console.error("Transcribe (file) error:", err.message);
    send("error", { message: err.message || "Transcription failed." });
  } finally {
    // Clean up uploaded temp file
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (_) {}
    res.end();
  }
});

module.exports = router;