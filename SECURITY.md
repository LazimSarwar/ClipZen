# Security policy

ClipZen is meant to run on your own computer, listening on `127.0.0.1`.

## Reporting a vulnerability

Please report security problems privately through GitHub:
**Security → Report a vulnerability** on this repository.
Do not open a public issue for them.

Include the steps to reproduce, what you expected, and what happened.
You should get a reply within a week.

## In scope

- Getting yt-dlp, ffmpeg or Whisper to run options or commands not intended by ClipZen
- Reading or writing files outside ClipZen's temporary folders
- Requests from other websites or networks reaching a default (localhost) install
- Ways around the content filter (please report these privately too)

## Out of scope

- Problems in yt-dlp, FFmpeg or Whisper themselves: report those to their projects
- Installs deliberately exposed to the internet (`HOST=0.0.0.0` without protection)
