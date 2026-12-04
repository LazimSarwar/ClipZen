/**
 * routes/download.js — ClipZen
 * Handles both video (mp4) and audio-only (mp3) downloads.
 */

const express = require("express");
const router  = express.Router();
const { downloadVideo, downloadAudio } = require("../utils/ytdlp");
const { validateRequestUrl } = require("../utils/url");

// yt-dlp format selectors: ids, + / [ ] filters and comparisons. Never an option.
const FORMAT_RE = /^[A-Za-z0-9_+\-\/\[\]<>=!?*.,:^$ ]{1,200}$/;

router.use(express.urlencoded({ extended: false, limit: "16kb" }));

router.post("/", async (req, res) => {
  const checked = validateRequestUrl(req.body.url);
  if (checked.error) return res.status(checked.status).json({ error: checked.error });
  const { url } = checked;

  const format    = String(req.body.format || "best").trim();
  const filename  = String(req.body.filename || "clipzen1").replace(/[^a-z0-9_\-]/gi, "_").substring(0, 100);
  const audioOnly = req.body.audioOnly === "1";

  if (!FORMAT_RE.test(format) || format.startsWith("-")) {
    return res.status(400).json({ error: "Invalid format." });
  }

  if (audioOnly) {
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.mp3"`);
  } else {
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.mp4"`);
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Transfer-Encoding", "chunked");

  try {
    if (audioOnly) {
      await downloadAudio(url, res);
    } else {
      await downloadVideo(url, format, res);
    }
    res.end();
  } catch (err) {
    console.error("Download error:", err.message);
    if (!res.headersSent) {
      res.removeHeader("Content-Disposition");
      res.removeHeader("Transfer-Encoding");
      res.status(422).json({ error: err.message || "Download failed." });
    } else res.end();
  }
});

module.exports = router;
