/**
 * utils/blocklist.js — default content filter
 *
 * Blocks adult sites. The same rules are used in two places:
 *   1. In Node, on the URL the user pastes (fast, before yt-dlp runs).
 *   2. Inside yt-dlp, through --match-filters, on the video yt-dlp actually
 *      resolves. This catches short links, redirects and embeds, and works for
 *      every route (info, download, audio, transcribe).
 *
 * A filter like this can never be complete. It is a sensible default, not a
 * guarantee. False positives and misses can be reported as issues.
 */

const BLOCKED_MESSAGE = "This website is not supported by ClipZen.";

// ── yt-dlp extractors for adult sites (matched exactly, case-insensitive) ─────
const BLOCKED_EXTRACTORS = [
  "AlphaPorno","BangBros","Beeg","BehindKink","BongaCams",
  "CamFMEpisode","CamFMShow","CamModels","Camsoda","CAM4",
  "Chaturbate","DrTuber","EmpFlix","Eporner","Erocast",
  "EroProfile","GayBeeg","GayTube","GigaPeta","Hclips",
  "HellPorno","HotMovies","Hpjav",
  "IcePorn","Keez","Kink","LoveHomePorn","ManWin",
  "Motherless","MotherlessGallery","MotherlessGroup",
  "MotherlessUploader","Murrtube","MurrtubeUser",
  "NonkTube","NoodleMagazine","NubilesPorn","Nuvid",
  "PeekVids","PlanetSuzy","PornerBros",
  "PornFlip","PornHub","PornHubPagedVideoList",
  "PornHubPlaylist","PornHubUser","PornHubUserVideosUpload",
  "Pornotube","PornoVoisines","PornoXO","PornTop","PornTube",
  "PornBox","RedTube","Rule34Video","SaucePlus",
  "SaucePlusChannel","SpankBang","SpankBangPlaylist",
  "Stripchat","Slutload","SunPorno","ThisVid","ThisVidMember",
  "ThisVidPlaylist","TNAFlix","TNAFlixNetworkEmbed",
  "Toypics","ToypicsUser","Tube8","Txxx",
  "VoyeurHit","WankTank","XHamster","XHamsterEmbed",
  "XHamsterUser","XNXX","XVideos","xvideos:quickies",
  "XXXYMovies","YouJizz","YouPorn","YouPornCategory",
  "YouPornChannel","YouPornCollection","YouPornStar",
  "YouPornTag","YouPornVideos","ZenPorn","Fux",
  "Goshgay","HotPorn","Hporno","LustHub",
  "Mofos","NaughtyAmerica","OneModel",
  "PervClips","PinkRod",
  "PornCom","Porncor","PorndoesPremium","PornGo",
  "PornMD","PornPics","PornRabbit",
  "PornRewind","PornTrex","PornVibe","PornXS",
  "PremiumBukkake","PrimeCurves","PrivateSex","Proporn",
  "PureTaboo","Reality Kings","RealityKings",
  "Shemale","ShemaleZ","SheWillCheat",
  "SleazyNeasy","SmashingBabe","SuicideGirls",
  "TheLifeErotic","ThirdMovies","TitsPorn","TubeDupe","TubePleasure",
  "TubePornClassic","TubeRaiders","TubeStack","TubeV",
  "TubeWolf","UncensoredAnime","VipTube","VividEntertainment",
  "VoyeurHouse","WankzVR","WildOnCam","WinPorn",
  "WoodmanCastingX","XArt","Xempire","Xfantazy",
  "Xgroovy","XHamsterVideoUploader","Xmilf","Xmovies8",
  "XoZilla","XPee","Xpics","Xporn","Xpornplease",
  "Xpuba","Xsexpics","Xtits","Xube","Xufei",
  "XXXMom","Yuvutu","ZooPorn",
];

// ── Domains blocked together with all their subdomains ────────────────────────
const BLOCKED_DOMAINS = [
  "pornhub.com","xvideos.com","xhamster.com","xnxx.com","wierdjapan.com",
  "redtube.com","youporn.com","tube8.com","spankbang.com",
  "chaturbate.com","cam4.com","camsoda.com","bongacams.com",
  "stripchat.com","livejasmin.com","myfreecams.com",
  "brazzers.com","bangbros.com","realitykings.com","mofos.com",
  "naughtyamerica.com","nubiles.net","wankz.com","babes.com",
  "beeg.com","tnaflix.com","drtuber.com","eporner.com",
  "empflix.com","nuvid.com","txxx.com","slutload.com",
  "hellporno.com","sunporno.com","alphaporno.com",
  "porntrex.com","pornbox.com","nonktube.com",
  "noodlemagazine.com","nubilesporn.com","yuvutu.com",
  "motherless.com","thisvid.com","pornflip.com",
  "rule34video.com","fux.com","peekvids.com",
  "metart.com","hegre.com","girlsdoporn.com",
  "girlsway.com","puretaboo.com","vivid.com",
  "kink.com","sauceplusone.com","sauceplus.com",
  "suicidegirls.com","pornmd.com",
  "pornxo.com","porngo.com","pronhub.com",
  "erotube.com","erocast.com","eroprofile.com",
  "mangoporn.net","pornrabbit.com","pornrewind.com",
  "porntube.com","porntop.com","pornxs.com",
  "pornerbros.com","porndoespremium.com","porncom.xxx",
  "cammodels.com","camfm.co.uk","goshgay.com",
  "xempire.com","xart.com","woodmancastingx.com",
  "realityjunkies.com","hardx.com","devilsfilm.com",
  "wicked.com","adam-eve.com","evildoer.com",
  "fakehub.com","21sextury.com","21naturals.com",
  "weliketosuck.com","sexart.com","dorcelclub.com",
  "vixen.com","blacked.com","tushy.com","deeper.com",
  "slayed.com","milfy.com","mylf.com","teamskeet.com",
  "povd.com","hentai.tv","hentaihaven.org",
  "nhentai.net","hanime.tv","fakku.net","youjizz.com",
  "xhamsterlive.com","onlyfans.com","fansly.com","manyvids.com",
];

// ── Keywords that block a hostname wherever they appear in it ─────────────────
// Only distinctive words belong here: anything that can appear inside an
// ordinary word causes false positives ("sex" in essex, "bang" in bangla).
const HOST_SUBSTRINGS = [
  "porn","xxx","hentai","xhamster","xvideos","xnxx","pornhub","redtube",
  "youporn","spankbang","chaturbate","camsoda","cammodels","bongacams",
  "stripchat","livejasmin","myfreecams","brazzers","bangbros","realitykings",
  "naughtyamerica","nubiles","wankz","tnaflix","drtuber","eporner","empflix",
  "slutload","motherless","rule34","futanari","shemale","ladyboy","creampie",
  "blowjob","bdsm","erotic","erotube","erochan","eroprofile","noodlemagazine",
  "nonktube","yuvutu","girlsdoporn","girlsway","puretaboo","pronhub",
  "fetish","dildo","milf","incest","tranny","onlyfans",
];

// ── Keywords that block a hostname only as a whole part of it ─────────────────
// "sex.example.com" and "sex24.com" are blocked; "essex.ac.uk" and
// "banglanews24.com" are not. Parts are split on dots and hyphens.
const HOST_WORDS = [
  "sex","adult","adults","nude","nudes","naked","anal","cock","pussy","nsfw",
  "hardcore","softcore","bondage","taboo","babes","bang","kink","xxx",
];

// ── Build the patterns ────────────────────────────────────────────────────────
// Patterns are written once and compiled both by JavaScript (case-insensitive
// flag) and by yt-dlp's Python regex engine (with a (?i) prefix). Keep them to
// the syntax both engines share.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const HOST_PATTERN =
  "(?:" +
    // Blocked domains and any of their subdomains
    "(?:[^/?#@]*\\.)?(?:" + BLOCKED_DOMAINS.map(esc).join("|") + ")(?:[:/?#]|$)" +
  "|" +
    // Distinctive keyword anywhere in the hostname
    "[^/?#@]*(?:" + HOST_SUBSTRINGS.map(esc).join("|") + ")" +
  "|" +
    // Whole-word keyword, optionally with digits around it
    "(?:[^/?#@]*[.-])?\\d*(?:" + HOST_WORDS.map(esc).join("|") + ")\\d*(?:[.:/?#-]|$)" +
  ")";

// Matches a full http(s) URL whose hostname is blocked.
const URL_PATTERN = "^https?://(?:[^/?#@]*@)?(?:www\\.)?" + HOST_PATTERN;

// Matches a blocked yt-dlp extractor key.
const EXTRACTOR_PATTERN =
  "^(?:" + BLOCKED_EXTRACTORS.map(esc).join("|") + ")$" +
  "|(?:" + HOST_SUBSTRINGS.map(esc).join("|") + ")";

const URL_RE       = new RegExp(URL_PATTERN, "i");
const EXTRACTOR_RE = new RegExp(EXTRACTOR_PATTERN, "i");

/**
 * Check a normalised http(s) URL. Returns an error message if blocked, else null.
 * @param {string} url
 * @returns {string|null}
 */
function checkUrl(url) {
  if (typeof url !== "string") return null;
  return URL_RE.test(url) ? BLOCKED_MESSAGE : null;
}

/**
 * Check an extractor name returned by yt-dlp.
 * @param {string} extractor
 * @returns {boolean} true if blocked
 */
function isBlockedExtractor(extractor) {
  return !!extractor && EXTRACTOR_RE.test(extractor);
}

/**
 * Check the metadata yt-dlp returned for a video.
 * @param {{extractor_key?: string, extractor?: string, webpage_url?: string, age_limit?: number}} info
 * @returns {boolean} true if blocked
 */
function isBlockedInfo(info) {
  if (!info) return false;
  if (typeof info.age_limit === "number" && info.age_limit >= 18) return true;
  if (isBlockedExtractor(info.extractor_key) || isBlockedExtractor(info.extractor)) return true;
  return !!info.webpage_url && checkUrl(info.webpage_url) !== null;
}

/**
 * yt-dlp arguments that make yt-dlp itself refuse blocked videos before
 * downloading anything. A refused video is skipped with a
 * "does not pass filter" message and exit code 0.
 */
function ytdlpFilterArgs() {
  const filter = [
    "age_limit<?18",
    `extractor_key!~='(?i)${EXTRACTOR_PATTERN}'`,
    `webpage_url!~='(?i)${URL_PATTERN}'`,
  ].join(" & ");
  return ["--match-filters", filter];
}

/** True if yt-dlp output shows the video was refused by ytdlpFilterArgs(). */
function isFilterRejection(output) {
  return /does not pass filter/i.test(output || "");
}

module.exports = {
  BLOCKED_MESSAGE,
  checkUrl,
  isBlockedExtractor,
  isBlockedInfo,
  ytdlpFilterArgs,
  isFilterRejection,
};
