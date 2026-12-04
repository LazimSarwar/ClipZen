require("dotenv").config();
const express   = require("express");
const net       = require("net");
const path      = require("path");
const rateLimit = require("express-rate-limit");

const downloadRoutes   = require("./routes/download");
const transcribeRoutes = require("./routes/transcribe");
const infoRoutes       = require("./routes/info");

const app  = express();
const PORT = Number(process.env.PORT) || 3000;
// Listen on this computer only unless HOST is set (Docker sets HOST=0.0.0.0).
const HOST = process.env.HOST || "127.0.0.1";

const isLoopback = (h) => h === "localhost" || h === "::1" || (net.isIPv4(h) && h.startsWith("127."));

// Host names the app may be reached under. Checking the Host header blocks
// DNS-rebinding attacks, where a website points its own domain at 127.0.0.1.
const allowedHosts = new Set(
  (process.env.ALLOWED_HOSTS || "")
    .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
);
if (isLoopback(HOST)) ["localhost", "127.0.0.1", "[::1]"].forEach((h) => allowedHosts.add(h));

app.disable("x-powered-by");

app.use((req, res, next) => {
  const hostHeader = (req.get("host") || "").toLowerCase();
  const hostname   = hostHeader.replace(/:\d+$/, "");

  if (allowedHosts.size && !allowedHosts.has(hostname)) {
    return res.status(403).type("text").send("Host not allowed. Add it to ALLOWED_HOSTS.");
  }

  // Reject API calls made by other websites in your browser.
  const origin = req.get("origin");
  if (origin && req.path.startsWith("/api/")) {
    let originHost = null;
    try { originHost = new URL(origin).host.toLowerCase(); } catch (_) {}
    if (originHost !== hostHeader) {
      return res.status(403).json({ error: "Cross-site requests are not allowed." });
    }
  }
  next();
});

app.use(express.json({ limit: "16kb" }));
app.use(express.static(path.join(__dirname, "public")));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30,
  message: { error: "Too many requests, please try again later." },
});
app.use("/api/", limiter);

app.use("/api/info",       infoRoutes);
app.use("/api/download",   downloadRoutes);
app.use("/api/transcribe", transcribeRoutes);

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.use((err, _req, res, _next) => {
  console.error(err.stack || err);
  if (res.headersSent) return res.end();
  // Errors from file uploads (wrong type, too large) are safe to show.
  const status = err.status || err.statusCode || (err.name === "MulterError" ? 400 : 500);
  res.status(status).json({ error: status < 500 ? err.message : "Something went wrong." });
});

app.listen(PORT, HOST, () => {
  const shown = isLoopback(HOST) || HOST === "0.0.0.0" ? "localhost" : HOST;
  console.log(`\n◆ ClipZen running at http://${shown}:${PORT}\n`);
  if (!isLoopback(HOST)) {
    console.warn("⚠️  Listening on a network interface. ClipZen has no login: " +
      "do not expose it to the internet.");
  }
});
