const express  = require("express");
const router   = express.Router();
const { getVideoInfo } = require("../utils/ytdlp");
const { validateRequestUrl } = require("../utils/url");

router.post("/", async (req, res) => {
  // Layer 1: validate the URL and block by domain before yt-dlp runs.
  // Layer 2 runs inside getVideoInfo, on the site yt-dlp actually resolved.
  const checked = validateRequestUrl((req.body || {}).url);
  if (checked.error) return res.status(checked.status).json({ error: checked.error });

  try {
    res.json(await getVideoInfo(checked.url));
  } catch (err) {
    console.error("Info error:", err.message);
    res.status(err.blocked ? 403 : 422).json({
      error: err.message || "Could not fetch video info. Make sure the URL is valid and accessible.",
    });
  }
});

module.exports = router;
