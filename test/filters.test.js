// Tests for URL validation and the content filter. Uses example domains only.
const test = require("node:test");
const assert = require("node:assert");
const { normalizeUrl } = require("../utils/url");
const { checkUrl, isBlockedExtractor, isBlockedInfo, ytdlpFilterArgs } = require("../utils/blocklist");

const verdict = (input) => {
  try { return checkUrl(normalizeUrl(input)) ? "blocked" : "allowed"; }
  catch (_) { return "invalid"; }
};

test("rejects anything that is not a public http(s) link", () => {
  for (const input of [
    "--version", "--exec=calc", "-f", "", "x".repeat(3000), "https://exa mple.com",
    "file:///etc/passwd", "ftp://example.com/a", "javascript:alert(1)",
    "http://localhost:3000/", "http://127.0.0.1/", "http://10.0.0.5/", "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[::ffff:127.0.0.1]/",
    "http://router.local/",
  ]) assert.strictEqual(verdict(input), "invalid", input);
});

test("adds https:// when the scheme is missing", () => {
  assert.strictEqual(normalizeUrl("example.com/watch?v=1"), "https://example.com/watch?v=1");
});

test("blocks listed domains, their subdomains and keywords", () => {
  for (const input of [
    "https://vixen.com/x", "https://www.vixen.com/x", "https://members.vixen.com/x",
    "vixen.com/x", "https://VIXEN.COM:443/x", "https://user@pornhub.com/x",
    "https://sex.example.com", "https://sex24.example", "https://my-sex-site.example",
    "https://someporn.example",
  ]) assert.strictEqual(verdict(input), "blocked", input);
});

test("does not block ordinary sites that contain a keyword inside a word", () => {
  for (const input of [
    "https://www.essex.ac.uk/video", "https://www.middlesex.edu/v", "https://www.banglanews24.com/v",
    "https://www.peacocktv.com/x", "https://www.adultswim.com/videos", "https://analytics.example.com",
    "https://www.youtube.com/watch?v=1", "https://youtu.be/abc", "https://www.reddit.com/r/x",
  ]) assert.strictEqual(verdict(input), "allowed", input);
});

test("checks the video yt-dlp resolved", () => {
  assert.strictEqual(isBlockedExtractor("PornHub"), true);
  assert.strictEqual(isBlockedExtractor("Youtube"), false);
  assert.strictEqual(isBlockedInfo({ extractor_key: "Generic", webpage_url: "https://www.xvideos.com/v" }), true);
  assert.strictEqual(isBlockedInfo({ extractor_key: "Youtube", webpage_url: "https://www.youtube.com/watch?v=1", age_limit: 18 }), true);
  assert.strictEqual(isBlockedInfo({ extractor_key: "Youtube", webpage_url: "https://www.youtube.com/watch?v=1", age_limit: 0 }), false);
});

test("builds a yt-dlp filter that yt-dlp can parse", () => {
  const [flag, filter] = ytdlpFilterArgs();
  assert.strictEqual(flag, "--match-filters");
  assert.ok(filter.startsWith("age_limit<?18 & "));
  assert.ok(!/&(?! extractor_key| webpage_url)/.test(filter), "a stray & would split the filter");
  assert.ok(!filter.slice(filter.indexOf("'")).replace(/^'|'$/g, "").includes("\\\\"), "no double backslashes");
});
