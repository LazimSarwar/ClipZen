# ClipZen

[![Tests](https://github.com/LazimSarwar/ClipZen/actions/workflows/test.yml/badge.svg)](https://github.com/LazimSarwar/ClipZen/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A self-hosted web app that saves video or audio from sites supported by
[yt-dlp](https://github.com/yt-dlp/yt-dlp) and turns speech into text with
[Whisper](https://github.com/openai/whisper). Everything runs on your own computer.

- **Download** video (MP4) or audio (MP3) from a link
- **Transcribe** a link or a local audio/video file, in the 99 languages Whisper supports
- **Export** transcripts as plain text or SRT subtitles
- **Content filter** that blocks adult sites by default
- **No accounts, no ads, no tracking.** ClipZen has no server of its own; files stay on your machine.

> ClipZen is a local interface for yt-dlp, ffmpeg and Whisper. It does not bypass DRM,
> and it is not meant to be run as a public website. See [Responsible use](#responsible-use).

![ClipZen: download panel with video details and quality options, and a finished transcript](docs/images/clipzen-app.png)

<details>
<summary>Landing page</summary>

![ClipZen landing page](docs/images/clipzen-landing.png)

</details>

<sub>Screenshots show <a href="https://peach.blender.org/">Big Buck Bunny</a> © Blender Foundation
(<a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>) and a transcript of a
clip recorded for this demo.</sub>

## Requirements

| Tool | Version | Notes |
|---|---|---|
| [Node.js](https://nodejs.org/) | 20 or newer | Also used by yt-dlp to solve YouTube's JavaScript challenges |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp#installation) | 2025.11.12 or newer | Keep it updated: `yt-dlp -U` |
| [FFmpeg](https://ffmpeg.org/download.html) | any recent build | Must be on your `PATH`, or set `FFMPEG_PATH` |
| [Whisper](https://github.com/openai/whisper#setup) | optional | Only needed for transcription: `pip install -U openai-whisper` |

ClipZen calls these programs; it does not bundle them. Each keeps its own license.

## Quick start

```bash
git clone https://github.com/LazimSarwar/ClipZen.git
cd ClipZen
npm install
cp .env.example .env    # optional: change settings
npm start
```

Open <http://localhost:3000>.

### With Docker

```bash
docker build -t clipzen .
docker run --rm -p 127.0.0.1:3000:3000 -v clipzen-models:/home/node/.cache/whisper clipzen
```

The `clipzen-models` volume keeps the Whisper model (about 140 MB for `base`) between runs,
so it downloads only once.

The full image is about 4 GB, mostly PyTorch for Whisper. Add
`--build-arg WITH_WHISPER=0` to build a much smaller image without transcription.
Rebuild the image now and then: YouTube changes often and needs a recent yt-dlp.

## Configuration

Settings are read from environment variables or a `.env` file (see `.env.example`).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | Address to listen on. The default only accepts connections from this computer |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` when `HOST` is local | Host names the app may be opened under (protects against DNS rebinding) |
| `YTDLP_PATH` | `yt-dlp` | Path to yt-dlp |
| `FFMPEG_PATH` | found automatically | Path to ffmpeg |
| `WHISPER_PATH` | `whisper` | Path to the Whisper command |
| `WHISPER_MODEL` | `base` | Whisper model: `tiny`, `base`, `small`, `medium`, `large` |
| `COOKIES_FILE` | `utils/cookies.txt` if present | Cookies for sites that need a login (Reddit) |
| `COOKIES_FROM_BROWSER` | not set | Read Reddit cookies from a browser instead, e.g. `firefox` |

### Cookies

Some Reddit posts only download when you are logged in. **A cookies file is a login:
anyone who has it can use your account.** Only use cookies from your own account,
preferably a spare one, keep the file private, and never commit it (`.gitignore` excludes
`cookies*.txt`). Cookies are used for Reddit links only.

## Content filter

Adult sites are blocked by default. The filter checks:

1. the link you paste (domain, subdomains and keywords), before yt-dlp runs, and
2. the video yt-dlp actually resolves, inside yt-dlp, so short links and redirects are caught.
   Videos marked 18+ (`age_limit`) are refused too, including age-restricted YouTube videos.

No filter is complete. If something is wrongly blocked or allowed, please open an issue.
The filter is part of the official version of ClipZen; modified copies are not supported.

## Security

ClipZen has no login. Run it for yourself:

- It listens on `127.0.0.1` by default. Do not expose it to the internet or a shared network.
- Only public `http(s)` links are accepted; local network addresses are refused.
- Requests from other websites in your browser are rejected.

Found a security problem? See [SECURITY.md](SECURITY.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `HTTP Error 403: Forbidden` | Update yt-dlp: `yt-dlp -U` (or `pip install -U "yt-dlp[default]"`) |
| `No supported JavaScript runtime` | Use yt-dlp 2025.11.12 or newer; ClipZen passes Node to it automatically |
| `ffmpeg not found` | Install FFmpeg or set `FFMPEG_PATH` |
| `Whisper not found` | `pip install -U openai-whisper`, or set `WHISPER_PATH` |
| `Host not allowed` | Add the host name you use to `ALLOWED_HOSTS` |

## Responsible use

Only download content that you own, that is openly licensed, or that you otherwise have the
right to download. Many sites' terms of service restrict downloading, and copyright law
applies to what you do with the files. You are responsible for how you use ClipZen.

ClipZen does not decrypt or bypass DRM, and DRM services such as Spotify are not supported.

## Development

```bash
npm run dev   # restart on changes
npm test      # filter and URL validation tests
```

Contributions are welcome. Please keep tests and examples free of copyrighted media:
use your own recordings or openly licensed content.

## License

[MIT](LICENSE). yt-dlp, FFmpeg and Whisper are separate projects under their own licenses.
