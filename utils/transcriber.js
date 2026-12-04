/**
 * utils/transcriber.js
 *
 * Supports two modes:
 *   1. URL mode   — extract audio from a video URL via yt-dlp, then transcribe
 *   2. File mode  — transcribe a local audio/video file directly (uploaded file)
 *
 * Sends SSE events via the `send` callback:
 *   status, progress, transcript, srt, error, done
 */

const { spawn } = require("child_process");
const path      = require("path");
const fs        = require("fs");
const os        = require("os");
const { randomUUID } = require("crypto");
const { extractAudio } = require("./ytdlp");

const WHISPER_CMD   = process.env.WHISPER_PATH  || "whisper";
const WHISPER_MODEL = process.env.WHISPER_MODEL || "base";

// Audio/video extensions we can feed directly to Whisper (via ffmpeg inside whisper)
const SUPPORTED_EXTS = new Set([
  ".mp3", ".mp4", ".m4a", ".wav", ".ogg", ".flac",
  ".webm", ".mkv", ".mov", ".avi", ".aac", ".opus",
]);

// ─── transcribeVideo (URL mode) ───────────────────────────────────────────────
async function transcribeVideo(url, send) {
  const tmpDir    = os.tmpdir();
  const jobId     = randomUUID();
  const audioPath = path.join(tmpDir, `viddl_${jobId}.mp3`);
  const outputDir = path.join(tmpDir, `viddl_out_${jobId}`);
  fs.mkdirSync(outputDir, { recursive: true });

  try {
    send("status", { message: "Downloading audio track from URL..." });
    await extractAudio(url, audioPath);

    if (!fs.existsSync(audioPath)) {
      throw new Error("Audio extraction produced no file.");
    }

    await runWhisperAndSend(audioPath, outputDir, send);
  } finally {
    try {
      if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
      fs.rmSync(outputDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

// ─── transcribeFile (local file mode) ────────────────────────────────────────
async function transcribeFile(filePath, send) {
  const ext = path.extname(filePath).toLowerCase();

  if (!SUPPORTED_EXTS.has(ext)) {
    throw new Error(
      `Unsupported file type: ${ext}. Supported: ${[...SUPPORTED_EXTS].join(", ")}`
    );
  }

  const jobId     = randomUUID();
  const outputDir = path.join(os.tmpdir(), `viddl_out_${jobId}`);
  fs.mkdirSync(outputDir, { recursive: true });

  try {
    send("status", { message: `Processing uploaded file (${path.basename(filePath)})...` });
    await runWhisperAndSend(filePath, outputDir, send);
  } finally {
    try {
      fs.rmSync(outputDir, { recursive: true, force: true });
    } catch (_) {}
    // Note: we do NOT delete filePath here — the route handles that
  }
}

// ─── runWhisperAndSend ────────────────────────────────────────────────────────
async function runWhisperAndSend(audioPath, outputDir, send) {
  send("status", { message: `Transcribing has started... This may take a moment.` });

  await runWhisper(audioPath, outputDir, send);

  // Read plain text output
  const baseName  = path.basename(audioPath, path.extname(audioPath));
  const txtFile   = path.join(outputDir, baseName + ".txt");

  if (!fs.existsSync(txtFile)) {
    const files = fs.readdirSync(outputDir).filter((f) => f.endsWith(".txt"));
    if (files.length === 0) throw new Error("Whisper produced no transcript file.");
    const transcript = fs.readFileSync(path.join(outputDir, files[0]), "utf8");
    send("transcript", { text: transcript });
  } else {
    const transcript = fs.readFileSync(txtFile, "utf8");
    send("transcript", { text: transcript });
  }

  // Read SRT output if available
  const srtFiles = fs.readdirSync(outputDir).filter((f) => f.endsWith(".srt"));
  if (srtFiles.length > 0) {
    const srt = fs.readFileSync(path.join(outputDir, srtFiles[0]), "utf8");
    send("srt", { text: srt });
  }
}

// ─── runWhisper ───────────────────────────────────────────────────────────────
function runWhisper(audioPath, outputDir, send) {
  return new Promise((resolve, reject) => {
    const args = [
      audioPath,
      "--model",         WHISPER_MODEL,
      "--output_dir",    outputDir,
      "--output_format", "all",
      "--verbose",       "False",
      "--task",          "transcribe",  // never translate — always transcribe in original language
      // No --language flag → Whisper auto-detects from the audio (works for all 99 supported languages)
    ];

    const proc = spawn(WHISPER_CMD, args);
    let stderr = "";

    proc.stderr.on("data", (d) => {
      const chunk = d.toString();
      stderr += chunk;
      chunk.split("\n").filter(Boolean).forEach((line) => {
        if (line.includes("%") || line.includes("-->"))
          send("progress", { message: line.trim() });
      });
    });

    proc.stdout.on("data", (d) => {
      d.toString().split("\n").filter(Boolean)
        .forEach((line) => send("progress", { message: line.trim() }));
    });

    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else if (stderr.includes("command not found") || stderr.includes("No such file")) {
        reject(new Error("Whisper is not installed. Run: pip install openai-whisper"));
      } else {
        reject(new Error(stderr || `Whisper exited with code ${code}`));
      }
    });

    proc.on("error", () =>
      reject(new Error("Whisper not found. Install with: pip install openai-whisper"))
    );
  });
}

module.exports = { transcribeVideo, transcribeFile };