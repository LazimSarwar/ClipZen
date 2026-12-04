/**
 * ClipZen — app.js
 * Full frontend: Download (URL/file, video/audio) + Transcribe (URL/file)
 * File naming: clipzen1.mp4, clipzen2.mp3, etc.
 */

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  videoInfo:       null,
  selectedFormat:  null,
  outputType:      "video",   // "video" | "audio"
  transcriptPlain: "",
  transcriptSrt:   "",
  transcriptView:  "plain",
  dlFile:          null,
  trFile:          null,
  downloadCount:   parseInt(localStorage.getItem("cz_dlcount") || "0"),
};

// ── DOM helpers ───────────────────────────────────────────────────────────────
const $  = (id) => document.getElementById(id);
const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);

// ── Custom cursor ─────────────────────────────────────────────────────────────
(function initCursor() {
  const dot  = document.createElement("div");
  const ring = document.createElement("div");
  dot.className  = "cursor-dot";
  ring.className = "cursor-ring";
  document.body.append(dot, ring);

  let mx = 0, my = 0, rx = 0, ry = 0;
  document.addEventListener("mousemove", (e) => { mx = e.clientX; my = e.clientY; });
  document.addEventListener("mouseleave", () => { dot.style.opacity = "0"; ring.style.opacity = "0"; });
  document.addEventListener("mouseenter", () => { dot.style.opacity = "1"; ring.style.opacity = "1"; });

  (function tick() {
    dot.style.transform  = `translate(${mx}px, ${my}px)`;
    rx += (mx - rx) * 0.11;
    ry += (my - ry) * 0.11;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    requestAnimationFrame(tick);
  })();

  document.querySelectorAll("button, a, input, .fmt-card, .drop-zone, .type-btn").forEach(el => {
    el.addEventListener("mouseenter", () => ring.classList.add("hovered"));
    el.addEventListener("mouseleave", () => ring.classList.remove("hovered"));
  });
})();

// ── Particle canvas ───────────────────────────────────────────────────────────
(function initParticles() {
  const canvas = $("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let W, H, particles = [];

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resize);
  resize();

  for (let i = 0; i < 55; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.2 + 0.3,
      vx: (Math.random() - 0.5) * 0.18,
      vy: (Math.random() - 0.5) * 0.18,
      a: Math.random() * 0.35 + 0.05,
    });
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    particles.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
      if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${p.a})`;
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  draw();
})();

// ── Helpers ───────────────────────────────────────────────────────────────────
function show(id)  { const el = $(id); if (el) el.classList.remove("hidden"); }
function hide(id)  { const el = $(id); if (el) el.classList.add("hidden"); }
function setText(id, t) { const el = $(id); if (el) el.textContent = t; }

function fmtDur(s) {
  if (!s) return "—";
  const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = Math.floor(s%60);
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}
function fmtViews(n) {
  if (!n) return "—";
  if (n >= 1e6) return `${(n/1e6).toFixed(1)}M views`;
  if (n >= 1e3) return `${(n/1e3).toFixed(1)}K views`;
  return `${n} views`;
}
function fmtSize(b) {
  if (!b) return "";
  if (b >= 1073741824) return `${(b/1073741824).toFixed(1)} GB`;
  if (b >= 1048576)    return `${(b/1048576).toFixed(1)} MB`;
  return `${(b/1024).toFixed(0)} KB`;
}
function pad(n) { return String(n).padStart(2,"0"); }

function nextFileName(ext) {
  state.downloadCount++;
  localStorage.setItem("cz_dlcount", state.downloadCount);
  return `clipzen${state.downloadCount}.${ext}`;
}

function downloadBlob(content, filename, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function showToast(msg) {
  let t = document.querySelector(".cz-toast");
  if (!t) {
    t = document.createElement("div");
    t.className = "cz-toast";
    document.body.appendChild(t);
    Object.assign(t.style, {
      position:"fixed", bottom:"32px", left:"50%",
      transform:"translateX(-50%) translateY(20px)",
      background:"#1a1a1a", border:"1px solid #2e2e2e",
      color:"#ccc", padding:"10px 22px", borderRadius:"100px",
      fontFamily:"var(--mono)", fontSize:"0.75rem",
      boxShadow:"0 8px 32px rgba(0,0,0,0.5)",
      zIndex:"9998", opacity:"0",
      transition:"all 0.3s ease", pointerEvents:"none",
    });
  }
  t.textContent = msg;
  t.style.opacity = "1";
  t.style.transform = "translateX(-50%) translateY(0)";
  clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.style.opacity = "0";
    t.style.transform = "translateX(-50%) translateY(20px)";
  }, 2400);
}

// ── DOWNLOAD PANEL ────────────────────────────────────────────────────────────

// Source toggle (URL / File)
on("dlUrlBtn", "click", () => switchDlSource("url"));
on("dlFileBtn", "click", () => switchDlSource("file"));

function switchDlSource(src) {
  ["dlUrlBtn","dlFileBtn"].forEach(id => $(id)?.classList.toggle("active", $(id)?.dataset.source === src));
  if (src === "url") { show("dlUrlSection"); hide("dlFileSection"); }
  else               { hide("dlUrlSection"); show("dlFileSection"); }
}

// URL input clear button
const videoUrlInput = $("videoUrl");
if (videoUrlInput) {
  videoUrlInput.addEventListener("input", () => {
    const cl = $("clearBtn")?.classList;
    if (videoUrlInput.value) cl?.add("visible"); else cl?.remove("visible");
  });
  videoUrlInput.addEventListener("keydown", (e) => { if (e.key === "Enter") fetchVideoInfo(); });
  videoUrlInput.addEventListener("paste", () => setTimeout(fetchVideoInfo, 120));
}
on("clearBtn",  "click", () => {
  if (videoUrlInput) { videoUrlInput.value = ""; $("clearBtn")?.classList.remove("visible"); }
  resetDownloadPanel();
});
on("fetchBtn",  "click", fetchVideoInfo);
on("dlRetryBtn","click", fetchVideoInfo);

// File drop (DL)
setupDropZone("dlDropZone","dlFileInput","dlBrowseBtn","dlDropInner","dlFileChosen","dlFileName","dlFileSize","dlFileRemove",
  (file) => { state.dlFile = file; $("processFileBtn") && ($("processFileBtn").disabled = false); },
  (     ) => { state.dlFile = null; $("processFileBtn") && ($("processFileBtn").disabled = true); }
);
on("processFileBtn","click", processLocalFile);

// Type toggle (video/audio)
on("typeVideoBtn","click", () => switchOutputType("video"));
on("typeAudioBtn","click", () => switchOutputType("audio"));

function switchOutputType(type) {
  state.outputType = type;
  ["typeVideoBtn","typeAudioBtn"].forEach(id =>
    $(id)?.classList.toggle("active", $(id)?.dataset.type === type)
  );
  if (state.videoInfo) renderFormats(state.videoInfo.formats);
}

// Download button
on("downloadBtn","click", startDownload);

function resetDownloadPanel() {
  state.videoInfo = null; state.selectedFormat = null;
  hide("videoResult"); hide("dlLoading"); hide("dlError");
  hide("dlProgress");
}

async function fetchVideoInfo() {
  const url = videoUrlInput?.value.trim();
  if (!url) { videoUrlInput?.classList.add("shake"); setTimeout(()=>videoUrlInput?.classList.remove("shake"),500); return; }

  resetDownloadPanel();
  show("dlLoading");
  setText("dlLoadingText", "Fetching your video...");
  const btn = $("fetchBtn");
  if (btn) { btn.disabled = true; btn.querySelector(".btn-label").textContent = "Fetching..."; }

  try {
    const res  = await fetch("/api/info", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({url}) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not fetch video info.");
    state.videoInfo = data;
    hide("dlLoading");
    renderVideoResult(data);
  } catch (err) {
    hide("dlLoading");
    show("dlError");
    setText("dlErrorText", err.message || "Failed to fetch video. Check the URL.");
  } finally {
    if (btn) { btn.disabled = false; btn.querySelector(".btn-label").textContent = "Fetch Video"; }
  }
}

function renderVideoResult(info) {
  const thumb = $("videoThumb");
  if (thumb) {
    thumb.src = info.thumbnail || "";
    thumb.style.display = info.thumbnail ? "block" : "none";
    $("thumbWrap")?.style && ($("thumbWrap").style.display = info.thumbnail ? "block" : "none");
  }
  setText("videoPlatform", info.platform || "");
  setText("videoName",     info.title    || "Untitled");
  setText("videoUploader", `👤 ${info.uploader  || "—"}`);
  setText("videoDuration", `⏱ ${fmtDur(info.duration)}`);
  setText("videoViews",    `👁 ${fmtViews(info.view_count)}`);
  renderFormats(info.formats || []);
  show("videoResult");
}

function renderFormats(formats) {
  const grid = $("formatGrid"); if (!grid) return;
  grid.innerHTML = "";

  // Filter based on output type
  const isAudio = state.outputType === "audio";
  const label   = $("qualityLabel");
  if (label) label.textContent = isAudio ? "Audio Quality" : "Quality";

  const display = isAudio
    ? [{ format_id:"bestaudio", ext:"mp3", resolution:"Best Audio", filesize:null }]
    : formats;

  display.forEach((fmt, i) => {
    const card = document.createElement("div");
    card.className = "fmt-card" + (i === 0 ? " selected" : "");
    card.dataset.formatId = fmt.format_id;

    const size = fmtSize(fmt.filesize);
    // textContent, not innerHTML: format details come from remote sites.
    const addDiv = (cls, text) => {
      const d = document.createElement("div");
      d.className = cls; d.textContent = text;
      card.appendChild(d);
    };
    addDiv("fmt-res", fmt.resolution || "Auto");
    addDiv("fmt-ext", `${String(fmt.ext || "mp4").toUpperCase()}${fmt.fps ? ` · ${fmt.fps}fps` : ""}`);
    if (size) addDiv("fmt-size", size);
    if (i === 0) addDiv("fmt-badge", "Best");
    card.addEventListener("click", () => {
      grid.querySelectorAll(".fmt-card").forEach(c => c.classList.remove("selected"));
      card.classList.add("selected");
      state.selectedFormat = fmt;
    });
    grid.appendChild(card);
    if (i === 0) state.selectedFormat = fmt;
  });
}

function startDownload() {
  if (!state.videoInfo) return;
  const url      = state.videoInfo.canonical_url || videoUrlInput?.value.trim();
  const isAudio  = state.outputType === "audio";
  const format   = isAudio ? "bestaudio/best" : (state.selectedFormat?.format_id || "best");
  const ext      = isAudio ? "mp3" : "mp4";
  const filename = nextFileName(ext);

  const btn = $("downloadBtn");
  if (btn) { btn.disabled = true; btn.querySelector(".btn-label").textContent = "Starting..."; }

  show("dlProgress");
  setText("dlProgressText", "Preparing your download...");
  const fill = $("dlProgressFill");
  if (fill) { fill.classList.add("indeterminate"); fill.style.width = ""; }

  const form = document.createElement("form");
  form.method = "POST"; form.action = "/api/download"; form.style.display = "none";
  [["url",url],["format",format],["filename",filename.replace(/\.[^.]+$/,"")],["audioOnly", isAudio ? "1" : "0"]].forEach(([n,v]) => {
    const inp = document.createElement("input");
    inp.type = "hidden"; inp.name = n; inp.value = v;
    form.appendChild(inp);
  });
  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);

  setTimeout(() => {
    if (btn) { btn.disabled = false; btn.querySelector(".btn-label").textContent = "Download"; }
    setText("dlProgressText", `Download started → ${filename}`);
    if (fill) { fill.classList.remove("indeterminate"); fill.style.width = "100%"; }
  }, 3500);
}

function processLocalFile() {
  const file = state.dlFile;
  if (!file) return;
  // For local file we just re-download it with the clipzen name
  const ext = file.name.split(".").pop().toLowerCase() || "mp4";
  const filename = nextFileName(ext);
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
  showToast(`Saved as ${filename}`);
}

// ── TRANSCRIBE PANEL ──────────────────────────────────────────────────────────

on("trUrlBtn",  "click", () => switchTrSource("url"));
on("trFileBtn", "click", () => switchTrSource("file"));

function switchTrSource(src) {
  ["trUrlBtn","trFileBtn"].forEach(id => $(id)?.classList.toggle("active", $(id)?.dataset.source === src));
  if (src === "url") { show("trUrlSection"); hide("trFileSection"); }
  else               { hide("trUrlSection"); show("trFileSection"); }
}

setupDropZone("trDropZone","trFileInput","trBrowseBtn","trDropInner","trFileChosen","trFileName","trFileSize","trFileRemove",
  (file) => { state.trFile = file; $("transcribeFileBtn") && ($("transcribeFileBtn").disabled = false); },
  (     ) => { state.trFile = null; $("transcribeFileBtn") && ($("transcribeFileBtn").disabled = true); }
);

// Auto-transcribe on paste or Enter; reset on clear — mirrors download panel
const transcribeUrlInput = $("transcribeUrl");
if (transcribeUrlInput) {
  transcribeUrlInput.addEventListener("paste", () => setTimeout(() => {
    const url = transcribeUrlInput.value.trim();
    if (url) startTranscribeUrl(url);
  }, 120));
  transcribeUrlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const url = transcribeUrlInput.value.trim();
      if (url) startTranscribeUrl(url);
    }
  });
  transcribeUrlInput.addEventListener("input", () => {
    if (!transcribeUrlInput.value) resetTranscribe();
  });
}

on("transcribeUrlBtn", "click", () => {
  const url = $("transcribeUrl")?.value.trim();
  if (!url) { $("transcribeUrl")?.classList.add("shake"); setTimeout(()=>$("transcribeUrl")?.classList.remove("shake"),500); return; }
  startTranscribeUrl(url);
});
on("transcribeFileBtn", "click", () => {
  if (state.trFile) startTranscribeFile(state.trFile);
});
on("trRetryBtn","click", () => {
  hide("trError"); hide("transcriptResult");
});

// Transcript view toggle
document.querySelectorAll(".tr-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tr-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.transcriptView = btn.dataset.view;
    const el = $("transcriptText");
    if (el) el.textContent = state.transcriptView === "srt" ? state.transcriptSrt : state.transcriptPlain;
  });
});

on("copyBtn", "click", async () => {
  const text = state.transcriptView === "srt" ? state.transcriptSrt : state.transcriptPlain;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied to clipboard");
  } catch (_) { showToast("Copy failed"); }
});
on("dlTxtBtn","click", () => downloadBlob(state.transcriptPlain, nextFileName("txt")));
on("dlSrtBtn","click", () => downloadBlob(state.transcriptSrt,   nextFileName("srt"), "text/srt"));

function resetTranscribe() {
  state.transcriptPlain = ""; state.transcriptSrt = "";
  hide("trLoading"); hide("transcriptResult"); hide("trError");
  const log = $("trLog"); if (log) log.innerHTML = "";
}

function startTranscribeUrl(url) {
  resetTranscribe();
  show("trLoading");
  setText("trLoadingText", "Transcribing your video...");
  const btn = $("transcribeUrlBtn");
  if (btn) { btn.disabled = true; btn.querySelector(".btn-label").textContent = "Working..."; }

  streamSSE("/api/transcribe", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({url}) })
    .finally(() => { if (btn) { btn.disabled = false; btn.querySelector(".btn-label").textContent = "Start Transcription"; } });
}

function startTranscribeFile(file) {
  resetTranscribe();
  show("trLoading");
  setText("trLoadingText", "Uploading and transcribing...");
  const btn = $("transcribeFileBtn");
  if (btn) { btn.disabled = true; btn.querySelector(".btn-label").textContent = "Working..."; }

  const fd = new FormData(); fd.append("file", file);
  streamSSE("/api/transcribe/file", { method:"POST", body:fd })
    .finally(() => { if (btn) { btn.disabled = false; btn.querySelector(".btn-label").textContent = "Transcribe File"; } });
}

async function streamSSE(url, opts) {
  try {
    const res = await fetch(url, opts);
    if (!res.ok) {
      const err = await res.json().catch(()=>({}));
      throw new Error(err.error || "Request failed.");
    }

    const reader  = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "", curEvent = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const line of lines) {
        if (line.startsWith("event: ")) { curEvent = line.slice(7).trim(); }
        else if (line.startsWith("data: ")) {
          try { handleTrEvent(curEvent, JSON.parse(line.slice(6))); } catch (_) {}
        }
      }
    }
    onTranscribeDone();
  } catch (err) {
    hide("trLoading");
    show("trError");
    setText("trErrorText", err.message || "Transcription failed.");
  }
}

function handleTrEvent(event, payload) {
  switch (event) {
    case "status":
      setText("trLoadingText", payload.message || "");
      break;
    case "progress":
      addTrLog(payload.message || "");
      break;
    case "transcript":
      state.transcriptPlain = payload.text || "";
      break;
    case "srt":
      state.transcriptSrt = payload.text || "";
      break;
    case "done":
      onTranscribeDone();
      break;
    case "error":
      hide("trLoading");
      show("trError");
      setText("trErrorText", payload.message || "Error occurred.");
      break;
  }
}

function addTrLog(msg) {
  const log = $("trLog"); if (!log) return;
  if (log.children.length > 20) log.children[0].remove();
  const d = document.createElement("div");
  d.className = "tr-log-line";
  d.textContent = msg;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
}

function onTranscribeDone() {
  if (!state.transcriptPlain && !state.transcriptSrt) return;
  hide("trLoading");
  show("transcriptResult");
  const el = $("transcriptText");
  if (el) el.textContent = state.transcriptPlain || state.transcriptSrt;

  if (state.transcriptSrt) {
    show("dlSrtBtn");
    const tab = $("srtTabBtn");
    if (tab) tab.style.display = "inline-block";
  }
}

// ── Generic drop zone setup ───────────────────────────────────────────────────
function setupDropZone(zoneId, inputId, browseBtnId, innerId, chosenId, nameId, sizeId, removeId, onSelect, onClear) {
  const zone    = $(zoneId);
  const input   = $(inputId);
  const inner   = $(innerId);
  const chosen  = $(chosenId);
  if (!zone || !input) return;

  $(browseBtnId)?.addEventListener("click", (e) => { e.stopPropagation(); input.click(); });
  zone.addEventListener("click", () => { if (!chosen || chosen.classList.contains("hidden")) input.click(); });

  input.addEventListener("change", () => { if (input.files[0]) selectFile(input.files[0]); });

  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("drag-over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault(); zone.classList.remove("drag-over");
    const f = e.dataTransfer?.files[0]; if (f) selectFile(f);
  });

  $(removeId)?.addEventListener("click", (e) => {
    e.stopPropagation();
    input.value = "";
    inner?.classList.remove("hidden");
    chosen?.classList.add("hidden");
    onClear();
  });

  function selectFile(file) {
    setText(nameId, file.name);
    setText(sizeId, fmtSize(file.size));
    inner?.classList.add("hidden");
    chosen?.classList.remove("hidden");
    onSelect(file);
  }
}

// ── Shake animation style ─────────────────────────────────────────────────────
const shakeStyle = document.createElement("style");
shakeStyle.textContent = `
  @keyframes shake {
    0%,100%{transform:translateX(0)}
    20%{transform:translateX(-7px)}
    40%{transform:translateX(7px)}
    60%{transform:translateX(-4px)}
    80%{transform:translateX(4px)}
  }
  .shake { animation: shake 0.38s ease; }
`;
document.head.appendChild(shakeStyle);