# ClipZen — self-hosted image with Node.js, ffmpeg, yt-dlp and (optionally) Whisper.
#
# Build:            docker build -t clipzen .
# Without Whisper:  docker build -t clipzen --build-arg WITH_WHISPER=0 .
# Run (this computer only):
#   docker run --rm -p 127.0.0.1:3000:3000 clipzen

FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      python3 \
      python3-venv \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Python tools live in a virtual environment (Debian blocks system-wide pip).
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# yt-dlp[default] includes the challenge solver YouTube needs; Node is the runtime.
# CPU-only PyTorch keeps the image far smaller than the default CUDA build.
ARG WITH_WHISPER=1
RUN pip install --no-cache-dir -U "yt-dlp[default]" \
    && if [ "$WITH_WHISPER" = "1" ]; then \
         pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
         && pip install --no-cache-dir openai-whisper; \
       fi

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

ENV HOST=0.0.0.0 \
    PORT=3000 \
    ALLOWED_HOSTS=localhost,127.0.0.1 \
    WHISPER_MODEL=base \
    YTDLP_PATH=yt-dlp \
    FFMPEG_PATH=ffmpeg

# Run as the unprivileged "node" user that the base image provides.
USER node
EXPOSE 3000
CMD ["node", "server.js"]
