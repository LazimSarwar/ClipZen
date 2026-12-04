/**
 * utils/url.js — validate user-supplied video URLs
 *
 * Everything the user pastes ends up as an argument to yt-dlp, so it must be a
 * plain public http(s) URL. Anything else (yt-dlp options such as "--exec",
 * file:// paths, local network addresses) is rejected here.
 */

const net = require("net");

const MAX_URL_LENGTH = 2048;

class InvalidUrlError extends Error {}

function isPrivateIPv4(ip) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||   // carrier-grade NAT
    (a === 169 && b === 254) ||             // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224                                // multicast and reserved
  );
}

function isPrivateIPv6(ip) {
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  // IPv4-mapped addresses: "::ffff:127.0.0.1", which URL parsing turns into "::ffff:7f00:1"
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  const mappedHex = v.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16), lo = parseInt(mappedHex[2], 16);
    return isPrivateIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return /^(fc|fd|fe[89ab])/.test(v);       // unique-local and link-local
}

/**
 * Returns a normalised http(s) URL, or throws InvalidUrlError.
 * A missing scheme is treated as https ("youtube.com/watch?v=..." works).
 * @param {unknown} input
 * @returns {string}
 */
function normalizeUrl(input) {
  if (typeof input !== "string") throw new InvalidUrlError("A valid video URL is required.");
  let raw = input.trim();
  if (!raw || raw.length > MAX_URL_LENGTH || /\s/.test(raw)) {
    throw new InvalidUrlError("A valid video URL is required.");
  }
  if (raw.startsWith("-")) throw new InvalidUrlError("A valid video URL is required.");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;

  let url;
  try {
    url = new URL(raw);
  } catch (_) {
    throw new InvalidUrlError("A valid video URL is required.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InvalidUrlError("Only http and https links are supported.");
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || !host.includes(".") && net.isIP(host) === 0) {
    throw new InvalidUrlError("A valid video URL is required.");
  }
  if (
    host === "localhost" || host.endsWith(".localhost") ||
    host.endsWith(".local") || host.endsWith(".internal") ||
    (net.isIPv4(host) && isPrivateIPv4(host)) ||
    (net.isIPv6(host) && isPrivateIPv6(host))
  ) {
    throw new InvalidUrlError("Links to local or private network addresses are not supported.");
  }

  return url.href;
}

/**
 * Validate a URL from a request body and apply the content filter.
 * @returns {{url: string} | {status: number, error: string}}
 */
function validateRequestUrl(input) {
  // Required here rather than at the top to keep the two modules independent.
  const { checkUrl } = require("./blocklist");
  let url;
  try {
    url = normalizeUrl(input);
  } catch (err) {
    return { status: 400, error: err.message };
  }
  const blocked = checkUrl(url);
  if (blocked) return { status: 403, error: blocked };
  return { url };
}

module.exports = { normalizeUrl, validateRequestUrl, InvalidUrlError };
