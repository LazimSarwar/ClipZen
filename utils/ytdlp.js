/**
 * utils/ytdlp.js — wrapper around the yt-dlp and ffmpeg command-line tools
 *
 * Every function expects a URL that has already passed normalizeUrl()
 * (utils/url.js). The URL is still passed after "--" so yt-dlp can never read
 * it as an option, and the content filter (utils/blocklist.js) is applied
 * inside yt-dlp to the video it actually resolves.
 */

const { spawn, execFile } = require("child_process");
const { promisify }       = require("util");
const https               = require("https");
const fs                  = require("fs");
const path                = require("path");
const os                  = require("os");
const { randomUUID }      = require("crypto");
const { BLOCKED_MESSAGE, isBlockedInfo, ytdlpFilterArgs, isFilterRejection } = require("./blocklist");

const execFileAsync = promisify(execFile);
const YT_DLP = process.env.YTDLP_PATH || "yt-dlp";

// ─── Find ffmpeg ──────────────────────────────────────────────────────────────
function resolveFfmpeg() {
  const candidates = [
    process.env.FFMPEG_PATH,
    "ffmpeg",
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Program Files (x86)\\ffmpeg\\bin\\ffmpeg.exe",
    path.join(os.homedir(), "ffmpeg", "bin", "ffmpeg.exe"),
    path.join(os.homedir(), "Downloads", "ffmpeg", "bin", "ffmpeg.exe"),
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
  ].filter(Boolean);

  for (const c of candidates) {
    try {
      if (path.isAbsolute(c)) {
        if (fs.existsSync(c)) { console.log(`✅ ffmpeg found: ${c}`); return c; }
      } else {
        require("child_process").execFileSync(c, ["-version"], { stdio: "pipe", timeout: 5000 });
        console.log(`✅ ffmpeg on PATH: ${c}`); return c;
      }
    } catch (_) {}
  }
  console.error("❌ ffmpeg NOT FOUND — merging will fail!");
  return null;
}

const FFMPEG     = resolveFfmpeg();
const FFMPEG_DIR = FFMPEG && path.isAbsolute(FFMPEG) ? path.dirname(FFMPEG) : null;

// ─── JavaScript runtime for YouTube ───────────────────────────────────────────
// yt-dlp needs a JS runtime to solve YouTube's challenges and only enables Deno
// by default, so point it at the Node binary running this server.
// --js-runtimes was added in yt-dlp 2025.11.12; older builds exit on the flag.
function resolveJsRuntimeArgs() {
  try {
    const version = require("child_process")
      .execFileSync(YT_DLP, ["--version"], { stdio: "pipe", timeout: 20000 })
      .toString().trim();
    const [y, m, d] = version.split(".").map(Number);
    if (y * 10000 + m * 100 + d >= 20251112) {
      return ["--js-runtimes", `node:${process.execPath}`];
    }
    console.warn(`⚠️  yt-dlp ${version} is too old for YouTube — update with: yt-dlp -U`);
  } catch (e) {
    console.warn(`⚠️  Could not read yt-dlp version: ${e.message}`);
  }
  return [];
}

const JS_RUNTIME_ARGS = resolveJsRuntimeArgs();

// ─── Platform helpers ─────────────────────────────────────────────────────────

/**
 * Follows naver.me / link.naver.com redirect chains and returns the real URL.
 */
function resolveRedirect(url) {
  return new Promise((resolve) => {
    if (!/naver\.me|link\.naver\.com/i.test(url)) return resolve(url);
    console.log(`[clipzen] Resolving Naver redirect: ${url}`);
    const req = https.get(url, { maxRedirects: 0 }, (res) => {
      const location = res.headers.location;
      console.log(`[clipzen] Naver redirect → ${location || "(none)"}`);
      resolve(location || url);
    });
    req.on("error", () => resolve(url));
    req.setTimeout(8000, () => { req.destroy(); resolve(url); });
  });
}

/**
 * Impersonation args for platforms that use Cloudflare or similar bot-detection.
 *
 * Rumble: needs both "rumble" and "generic" extractor args because Rumble Shorts
 * pages are initially parsed by the generic extractor before handing off.
 *
 * Requires a recent yt-dlp build with curl_cffi: run `yt-dlp -U` to update.
 */
function impersonateArgs(url) {
  if (/rumble\.com/i.test(url)) {
    return [
      "--extractor-args", "generic:impersonate",
      "--extractor-args", "rumble:impersonate",
    ];
  }
  if (/dailymotion\.com|dai\.ly/i.test(url)) {
    // Dailymotion's dedicated extractor doesn't support the per-extractor
    // impersonate key. Use the top-level --impersonate flag so curl_cffi
    // handles ALL requests including the GraphQL metadata call.
    return ["--impersonate", "chrome"];
  }
  return [];
}

/**
 * Cookie args for platforms that require a login (Reddit).
 *
 * Cookies are a login: they are only used if you set them up yourself.
 *   COOKIES_FILE=path/to/cookies.txt   (default: utils/cookies.txt if present)
 *   COOKIES_FROM_BROWSER=firefox       (or chrome, edge, brave, chromium)
 * Never commit a cookies file. .gitignore excludes it.
 */
function cookieArgs(url) {
  if (!/(^|\.)reddit\.com$/i.test(safeHostname(url))) return [];

  const cookieFile = process.env.COOKIES_FILE || path.join(__dirname, "cookies.txt");
  if (fs.existsSync(cookieFile)) {
    console.log(`[clipzen] Reddit: using cookies file`);
    return ["--cookies", cookieFile];
  }

  const browser = (process.env.COOKIES_FROM_BROWSER || "").trim().toLowerCase();
  if (browser) {
    console.log(`[clipzen] Reddit: using --cookies-from-browser ${browser}`);
    return ["--cookies-from-browser", browser];
  }

  console.warn(`[clipzen] Reddit: no cookies configured — some posts may fail. ` +
    `See "Cookies" in the README.`);
  return [];
}

function safeHostname(url) {
  try { return new URL(url).hostname; } catch (_) { return ""; }
}


/**
 * Timeout / retry args, tuned per platform.
 *
 * Dailymotion: their GraphQL metadata API frequently times out at the default
 * 20 s. We raise the socket timeout AND pass --extractor-args to set the
 * Dailymotion-specific API request timeout to 60 s.
 */
function retryArgs(url) {
  if (/dailymotion\.com|dai\.ly/i.test(url)) {
    return [
      "--socket-timeout",    "60",
      "--retries",           "5",
      "--fragment-retries",  "5",
      "--extractor-args",    "dailymotion:api_timeout=60",
    ];
  }
  return ["--socket-timeout", "30", "--retries", "3"];
}

// ─── getVideoInfo ─────────────────────────────────────────────────────────────
async function getVideoInfo(url) {
  url = await resolveRedirect(url);

  try {
    const args = [
      "--dump-json",
      "--no-playlist",
      "--no-warnings",
      "--add-header", "User-Agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
      "--add-header", "Accept-Language:en-US,en;q=0.9",
      ...JS_RUNTIME_ARGS,
      ...impersonateArgs(url),
      ...cookieArgs(url),
      ...retryArgs(url),
    ];
    if (FFMPEG_DIR) args.push("--ffmpeg-location", FFMPEG_DIR);
    args.push("--", url);

    console.log(`[yt-dlp info] ${YT_DLP} ${args.join(" ")}`);

    // Raised from 45 s → 90 s to accommodate impersonate handshakes and
    // slow Dailymotion API responses
    const { stdout } = await execFileAsync(YT_DLP, args, {
      timeout: 90000, maxBuffer: 10 * 1024 * 1024,
    });

    // yt-dlp may output multiple JSON objects (e.g. Rumble Shorts feed).
    // Pick the first object that looks like a real video (has formats/duration),
    // falling back to the first parseable object if none qualify.
    let data = null;
    for (const line of stdout.split("\n")) {
      const t = line.trim();
      if (!t) continue;
      try {
        const obj = JSON.parse(t);
        if (!data) data = obj;                          // first parseable = fallback
        if (obj && (obj.formats?.length || obj.duration)) { data = obj; break; }
      } catch (_) {}
    }
    if (!data) throw new Error("yt-dlp returned no parseable JSON.");

    if (isBlockedInfo(data)) {
      const blocked = new Error(BLOCKED_MESSAGE);
      blocked.blocked = true;
      throw blocked;
    }

    const formats = (data.formats || [])
      // Formats with both video and audio. Some sites omit codec details, so a
      // known height also counts as video; audio-only file types never do.
      .filter((f) =>
        (f.vcodec ? f.vcodec !== "none" : !!f.height) &&
        f.acodec !== "none" &&
        !/^(m4a|mp3|aac|opus|ogg|oga|wav|flac|weba)$/i.test(f.ext || "")
      )
      .map((f) => ({
        format_id:  f.format_id,
        ext:        f.ext,
        resolution: f.resolution || (f.height ? `${f.height}p` : "unknown"),
        filesize:   f.filesize || f.filesize_approx || null,
        fps:        f.fps  || null,
        vcodec:     f.vcodec,
        acodec:     f.acodec,
      }))
      .filter((f, i, arr) =>
        arr.findIndex((x) => x.resolution === f.resolution) === i
      );

    formats.unshift({
      format_id: "best", ext: "mp4",
      resolution: "Best Quality", filesize: null, fps: null,
    });

    // canonical_url: the stable URL to pass to the download endpoint.
    // Log raw yt-dlp fields so we can debug feed-based platforms.
    console.log(`[clipzen] data.id=${data.id} data.webpage_url=${data.webpage_url} data.original_url=${data.original_url}`);

    // For Rumble Shorts the feed URL is non-deterministic — each hit may return
    // a different video. data.webpage_url is also the feed URL (not a permalink).
    // We keep the original Shorts URL as canonical_url but add --playlist-items 1
    // during download (see downloadVideo) so yt-dlp takes only the first item,
    // which matches what it fetched during info. This is more reliable than the
    // embed URL which triggers a yt-dlp internal error.
    const canonical_url = data.webpage_url || data.original_url || url;
    console.log(`[clipzen] canonical_url: ${canonical_url}`);

    return {
      title:         data.title     || "Untitled",
      uploader:      data.uploader  || data.channel || "Unknown",
      duration:      data.duration  || 0,
      thumbnail:     data.thumbnail || null,
      platform:      data.extractor_key || data.extractor || "Unknown",
      view_count:    data.view_count    || null,
      canonical_url,
      formats,
    };
  } catch (err) {
    if (err.blocked) throw err;
    const msg    = err.stderr || err.message || "";
    const msgLow = msg.toLowerCase();

    // Log the raw error so we can see exactly what yt-dlp said
    console.error(`[yt-dlp info error] ${msg.slice(0, 800)}`);

    // Spotify — DRM, caught before generic "Unsupported URL"
    if (url.includes("spotify.com") || msgLow.includes("spotify")) {
      throw new Error(
        "Spotify is DRM-protected and cannot be downloaded. " +
        "Use the official Spotify app to listen offline."
      );
    }

    // Reddit — cookie failure gives a more helpful message
    if (/reddit\.com/i.test(url) && (msgLow.includes("login") || msgLow.includes("sign in"))) {
      throw new Error(
        "Reddit requires authentication. Export your browser cookies to " +
        "utils/cookies.txt (use the 'Get cookies.txt LOCALLY' extension), " +
        "or make sure Chrome/Edge/Brave is installed and logged into Reddit."
      );
    }

    if (msg.includes("Unsupported URL"))
      throw new Error("This URL is not supported. Please check it and try again.");
    if (msg.includes("Private video") || msg.includes("members-only"))
      throw new Error("This video is private or members-only.");
    if (msg.includes("not found") || msg.includes("404"))
      throw new Error("Video not found. It may have been deleted.");
    if (msgLow.includes("login") || msgLow.includes("sign in") || msgLow.includes("age"))
      throw new Error("This video requires login or age verification.");
    if (msgLow.includes("geo") || msgLow.includes("blocked") || msgLow.includes("not available in your country"))
      throw new Error("This video is not available in your region.");
    if (msgLow.includes("timed out") || msgLow.includes("timeout"))
      throw new Error("Request timed out. The server is slow — please try again.");
    throw new Error("Could not fetch video info. The URL may be invalid or the content unavailable.");
  }
}

// ─── downloadVideo ────────────────────────────────────────────────────────────
function downloadVideo(url, format, responseStream) {
  return new Promise(async (resolve, reject) => {
    url = await resolveRedirect(url);

    if (!FFMPEG) {
      return reject(new Error(
        "ffmpeg not found. Set FFMPEG_PATH=C:\\path\\to\\ffmpeg.exe in your environment."
      ));
    }

    const jobDir  = path.join(os.tmpdir(), `viddl_${randomUUID()}`);
    const rawPath = path.join(jobDir, "raw.%(ext)s");
    const outPath = path.join(os.tmpdir(), `viddl_out_${randomUUID()}.mp4`);
    fs.mkdirSync(jobDir, { recursive: true });

    console.log(`\n[clipzen] ── New download ──────────────────`);
    console.log(`[clipzen] URL:    ${url}`);
    console.log(`[clipzen] ffmpeg: ${FFMPEG}`);

    try {
      const formatArg = (!format || format === "best" || format === "bestvideo+bestaudio/best")
        ? "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo[ext=mp4]+bestaudio/bestvideo+bestaudio/best[ext=mp4]/best"
        : format;

      // For Rumble Shorts the URL is a feed — --playlist-items 1 pins yt-dlp to
      // the first (and only) video it resolves, matching what getVideoInfo fetched.
      const isRumbleShorts = /rumble\.com/i.test(url) && /shorts/i.test(url);

      const ytArgs = [
        ...(isRumbleShorts ? ["--playlist-items", "1"] : ["--no-playlist"]),
        "--no-warnings",
        "--no-part",
        "--no-continue",      // never resume partial files — prevents HTTP 416
        "--merge-output-format", "mp4",
        "--add-header", "User-Agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "--add-header", "Accept-Language:en-US,en;q=0.9",
        ...JS_RUNTIME_ARGS,
        ...ytdlpFilterArgs(),
        ...impersonateArgs(url),
        ...cookieArgs(url),
        ...retryArgs(url),
        "-f",  formatArg,
        "-o",  rawPath,
      ];

      if (FFMPEG_DIR) ytArgs.push("--ffmpeg-location", FFMPEG_DIR);
      ytArgs.push("--", url);

      console.log(`[yt-dlp] ${YT_DLP} ${ytArgs.join(" ")}`);

      await new Promise((res, rej) => {
        const proc = spawn(YT_DLP, ytArgs);
        let stderr = "", stdout = "";

        proc.stdout.on("data", (d) => { stdout += d.toString(); });
        proc.stderr.on("data", (d) => {
          stderr += d.toString();
          process.stderr.write("[yt-dlp] " + d.toString());
        });

        proc.on("error", () =>
          rej(new Error("yt-dlp not found. Install: pip install yt-dlp"))
        );

        responseStream.on("close", () => proc.kill("SIGTERM"));

        proc.on("close", (code) => {
          console.log(`[yt-dlp] exit: ${code}`);
          if (isFilterRejection(stdout)) rej(new Error(BLOCKED_MESSAGE));
          else if (code === 0) res();
          else rej(new Error(`yt-dlp failed (${code}):\n${stderr.slice(-600)}`));
        });
      });

      const files = fs.readdirSync(jobDir);
      console.log(`[clipzen] jobDir contents: ${JSON.stringify(files)}`);

      if (!files.length) throw new Error("yt-dlp produced no output file.");

      const rawFile = path.join(jobDir, files[0]);
      const rawSize = fs.statSync(rawFile).size;
      console.log(`[clipzen] Raw file: ${rawFile} — ${(rawSize / 1048576).toFixed(2)} MB`);

      if (rawSize < 50 * 1024) {
        throw new Error(
          `Downloaded file is only ${rawSize} bytes — something went wrong.\n` +
          `Try running manually: yt-dlp -f "${formatArg}" "${url}"`
        );
      }

      // ── Step 2: ffmpeg re-encode → H.264/AAC ──────────────────────────────
      console.log(`[ffmpeg] Re-encoding: ${rawFile} → ${outPath}`);

      await new Promise((res, rej) => {
        const ffArgs = [
          "-y",
          "-i",  rawFile,
          "-c:v", "libx264",
          "-preset", "fast",
          "-crf", "23",
          "-c:a", "aac",
          "-b:a", "192k",
          "-movflags", "+faststart",
          "-pix_fmt", "yuv420p",
          outPath,
        ];

        console.log(`[ffmpeg] ${FFMPEG} ${ffArgs.join(" ")}`);

        const proc = spawn(FFMPEG, ffArgs);
        let stderr = "";

        proc.stderr.on("data", (d) => {
          stderr += d.toString();
          const s = d.toString();
          if (s.includes("frame=") || s.includes("time="))
            process.stdout.write("\r[ffmpeg] " + s.trim().slice(0, 120));
        });

        proc.on("error", (e) =>
          rej(new Error(`ffmpeg failed to start: ${e.message}`))
        );

        responseStream.on("close", () => proc.kill("SIGTERM"));

        proc.on("close", (code) => {
          process.stdout.write("\n");
          console.log(`[ffmpeg] exit: ${code}`);
          if (code === 0) res();
          else rej(new Error(`ffmpeg failed (${code}):\n${stderr.slice(-500)}`));
        });
      });

      cleanDir(jobDir);

      const finalSize = fs.statSync(outPath).size;
      console.log(`[clipzen] ✅ Final: ${(finalSize / 1048576).toFixed(2)} MB — streaming to browser`);

      const stream = fs.createReadStream(outPath);
      stream.on("error", (e) => { cleanup(outPath); reject(e); });
      stream.on("end",   ()  => { cleanup(outPath); resolve(); });
      responseStream.on("close", () => { stream.destroy(); cleanup(outPath); });
      stream.pipe(responseStream, { end: false });

    } catch (err) {
      cleanDir(jobDir);
      cleanup(outPath);
      reject(err);
    }
  });
}

// ─── extractAudio ─────────────────────────────────────────────────────────────
function extractAudio(url, outputPath) {
  return new Promise(async (resolve, reject) => {
    url = await resolveRedirect(url);

    const args = [
      "--no-playlist", "--no-warnings",
      "-f", "bestaudio/best",
      "--extract-audio", "--audio-format", "mp3", "--audio-quality", "0",
      ...JS_RUNTIME_ARGS,
      ...ytdlpFilterArgs(),
      ...impersonateArgs(url),
      ...cookieArgs(url),
      ...retryArgs(url),
      "-o", outputPath,
    ];
    if (FFMPEG_DIR) args.push("--ffmpeg-location", FFMPEG_DIR);
    args.push("--", url);

    const proc = spawn(YT_DLP, args);
    let stderr = "", stdout = "";
    proc.stdout.on("data", (d) => (stdout += d.toString()));
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("close", (code) => {
      if (isFilterRejection(stdout)) reject(new Error(BLOCKED_MESSAGE));
      else if (code === 0) resolve();
      else reject(new Error(stderr || `Audio extraction failed (code ${code})`));
    });
    proc.on("error", () => reject(new Error("yt-dlp not found.")));
  });
}

// ─── helpers ──────────────────────────────────────────────────────────────────
function cleanup(...paths) {
  paths.forEach((p) => {
    try { if (p && fs.existsSync(p)) fs.unlinkSync(p); } catch (_) {}
  });
}
function cleanDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
}

// ─── downloadAudio ────────────────────────────────────────────────────────────
function downloadAudio(url, responseStream) {
  return new Promise(async (resolve, reject) => {
    url = await resolveRedirect(url);

    if (!FFMPEG) return reject(new Error("ffmpeg not found."));

    const jobDir  = path.join(os.tmpdir(), `cz_${randomUUID()}`);
    const outPath = path.join(os.tmpdir(), `cz_audio_${randomUUID()}.mp3`);
    fs.mkdirSync(jobDir, { recursive: true });

    const rawTemplate = path.join(jobDir, "audio.%(ext)s");
    console.log(`[clipzen] Audio download → ${url}`);

    try {
      const ytArgs = [
        "--no-playlist", "--no-warnings", "--no-part",
        "-f", "bestaudio/best",
        ...JS_RUNTIME_ARGS,
        ...ytdlpFilterArgs(),
        ...impersonateArgs(url),
        ...cookieArgs(url),
        ...retryArgs(url),
        "-o", rawTemplate,
      ];
      if (FFMPEG_DIR) ytArgs.push("--ffmpeg-location", FFMPEG_DIR);
      ytArgs.push("--", url);

      await new Promise((res, rej) => {
        const proc = spawn(YT_DLP, ytArgs);
        let stderr = "", stdout = "";
        proc.stdout.on("data", (d) => { stdout += d.toString(); });
        proc.stderr.on("data", (d) => { stderr += d.toString(); });
        proc.on("error", () => rej(new Error("yt-dlp not found.")));
        responseStream.on("close", () => proc.kill("SIGTERM"));
        proc.on("close", (code) => {
          if (isFilterRejection(stdout)) rej(new Error(BLOCKED_MESSAGE));
          else if (code === 0) res();
          else rej(new Error(stderr.slice(-400) || `yt-dlp failed (${code})`));
        });
      });

      const files = fs.readdirSync(jobDir);
      if (!files.length) throw new Error("No audio file downloaded.");
      const rawFile = path.join(jobDir, files[0]);

      await new Promise((res, rej) => {
        const ffArgs = [
          "-y", "-i", rawFile,
          "-vn",
          "-c:a", "libmp3lame",
          "-q:a", "2",
          outPath,
        ];
        const proc = spawn(FFMPEG, ffArgs);
        let stderr = "";
        proc.stderr.on("data", (d) => { stderr += d.toString(); });
        proc.on("error", (e) => rej(new Error(`ffmpeg error: ${e.message}`)));
        responseStream.on("close", () => proc.kill("SIGTERM"));
        proc.on("close", (code) => {
          if (code === 0) res();
          else rej(new Error(stderr.slice(-300) || `ffmpeg failed (${code})`));
        });
      });

      cleanDir(jobDir);

      const stream = fs.createReadStream(outPath);
      stream.on("error", (e) => { cleanup(outPath); reject(e); });
      stream.on("end",   ()  => { cleanup(outPath); resolve(); });
      responseStream.on("close", () => { stream.destroy(); cleanup(outPath); });
      stream.pipe(responseStream, { end: false });

    } catch (err) {
      cleanDir(jobDir); cleanup(outPath);
      reject(err);
    }
  });
}

module.exports = { getVideoInfo, downloadVideo, downloadAudio, extractAudio };