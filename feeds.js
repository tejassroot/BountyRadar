/**
 * BountyRadar Feeds Aggregator & Normalizer (Extension & Daemon)
 * Ingests multi-platform bug bounty, VDP, Swag, Hall of Fame, and worldwide country domain feeds.
 */

if (typeof require !== "undefined") {
  try {
    const dns = require("dns");
    if (dns && dns.setDefaultResultOrder) {
      dns.setDefaultResultOrder("ipv4first");
    }
    const { Agent, setGlobalDispatcher } = require("undici");
    setGlobalDispatcher(new Agent({
      connect: {
        timeout: 10000,
        lookup: (hostname, options, callback) => {
          dns.lookup(hostname, { ...options, family: 4 }, (err, address, family) => {
            callback(err, address, family);
          });
        }
      }
    }));
  } catch (_) {}
}

const PLATFORM_RULES = [
  ["hackerone.com", "HackerOne"],
  ["bugcrowd.com", "Bugcrowd"],
  ["intigriti.com", "Intigriti"],
  ["yeswehack.com", "YesWeHack"],
  ["immunefi.com", "Immunefi"],
  ["hackenproof.com", "HackenProof"],
  ["cantina.xyz", "Cantina"],
  ["federacy.com", "Federacy"],
  ["standoff365.com", "Standoff365"],
  ["bugbounty.ch", "BugBounty.ch"],
  ["gobugfree.com", "GObugfree"],
  ["bugbase.in", "BugBase"],
  ["bugv.io", "Bugv"],
  ["openbugbounty.org", "OpenBugBounty"],
  ["zerocopter.com", "Zerocopter"],
  ["huntr.com", "Huntr"],
  ["huntr.dev", "Huntr"],
  ["patchstack.com", "Patchstack"],
  ["wordfence.com", "Wordfence"],
  ["sherlock.xyz", "Sherlock"],
  ["code4rena.com", "Code4rena"],
  ["whitehub.net", "WhiteHub"],
  ["cyberarmy.id", "CyberArmyID"],
  ["bugrap.io", "BugRap"]
];

const PLATFORM_HOSTS = new Set([
  "hackerone.com", "bugcrowd.com", "intigriti.com", "app.intigriti.com",
  "yeswehack.com", "immunefi.com", "hackenproof.com", "dashboard.hackenproof.com",
  "cantina.xyz", "federacy.com", "standoff365.com", "bugbounty.standoff365.com",
  "bugbounty.ch", "app.bugbounty.ch", "gobugfree.com", "bugbase.in",
  "bugv.io", "app.bugv.io", "openbugbounty.org", "zerocopter.com", "app.zerocopter.com",
  "huntr.com", "huntr.dev", "patchstack.com", "wordfence.com",
  "sherlock.xyz", "audits.sherlock.xyz", "code4rena.com", "whitehub.net",
  "cyberarmy.id", "bugrap.io",
  "responsibledisclosure.com", "bountyfactory.io", "hacktify.eu", "disclose.io"
]);

function detectPlatform(url) {
  if (!url) return "Self-Hosted";
  const u = String(url).toLowerCase();
  for (const [needle, label] of PLATFORM_RULES) {
    if (u.includes(needle)) return label;
  }
  return "Self-Hosted";
}

const CANONICAL_POLICY_OVERRIDES = new Map([
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy", "https://internetnz.nz/report-a-vulnerability/"],
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy/", "https://internetnz.nz/report-a-vulnerability/"],
  ["registry.internetnz.nz", "https://internetnz.nz/report-a-vulnerability/"]
]);

function normalizeUrl(url) {
  if (!url) return "";
  let trimmed = String(url).trim();
  if (!trimmed || trimmed === "#" || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "undefined") return "";
  if (trimmed.toLowerCase().startsWith("mailto:")) return trimmed;

  const cleanTrimmed = trimmed.replace(/\/$/, "");
  if (CANONICAL_POLICY_OVERRIDES.has(cleanTrimmed)) return CANONICAL_POLICY_OVERRIDES.get(cleanTrimmed);
  if (CANONICAL_POLICY_OVERRIDES.has(trimmed)) return CANONICAL_POLICY_OVERRIDES.get(trimmed);

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    trimmed = "https://bugcrowd.com" + trimmed;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = "https://" + trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (CANONICAL_POLICY_OVERRIDES.has(u.hostname)) return CANONICAL_POLICY_OVERRIDES.get(u.hostname);
    u.hash = "";
    if (u.pathname.endsWith("/") && u.pathname.length > 1) u.pathname = u.pathname.slice(0, -1);
    return u.href;
  } catch (_) {
    return trimmed;
  }
}

function getFavicon(url, size = 32) {
  if (!url || String(url).toLowerCase().startsWith("mailto:")) return "";
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;
  } catch (_) {
    return "";
  }
}

function codeToFlag(alpha2) {
  if (!alpha2 || typeof alpha2 !== "string" || alpha2.length !== 2) return "🌐";
  const upper = alpha2.toUpperCase();
  if (upper === "UK") return "🇬🇧";
  if (upper === "EU") return "🇪🇺";
  if (!/^[A-Z]{2}$/.test(upper)) return "🌐";
  const base = 0x1F1E6;
  return String.fromCodePoint(base + upper.charCodeAt(0) - 65, base + upper.charCodeAt(1) - 65);
}

const COUNTRY_NAMES = {
  AD: "Andorra", AE: "United Arab Emirates", AF: "Afghanistan", AG: "Antigua and Barbuda",
  AL: "Albania", AO: "Angola", AR: "Argentina", AS: "American Samoa", AT: "Austria",
  AU: "Australia", AW: "Aruba", AX: "Åland Islands", AZ: "Azerbaijan", BA: "Bosnia and Herzegovina",
  BB: "Barbados", BD: "Bangladesh", BE: "Belgium", BF: "Burkina Faso", BG: "Bulgaria",
  BH: "Bahrain", BI: "Burundi", BJ: "Benin", BM: "Bermuda", BN: "Brunei",
  BO: "Bolivia", BR: "Brazil", BS: "Bahamas", BT: "Bhutan", BW: "Botswana",
  BY: "Belarus", BZ: "Belize", CA: "Canada", CD: "DR Congo", CF: "Central African Republic",
  CG: "Congo", CH: "Switzerland", CI: "Côte d'Ivoire", CK: "Cook Islands", CL: "Chile",
  CM: "Cameroon", CN: "China", CO: "Colombia", CR: "Costa Rica", CU: "Cuba",
  CV: "Cabo Verde", CW: "Curaçao", CY: "Cyprus", CZ: "Czechia", DE: "Germany",
  DJ: "Djibouti", DK: "Denmark", DM: "Dominica", DO: "Dominican Republic", DZ: "Algeria",
  EC: "Ecuador", EE: "Estonia", EG: "Egypt", ER: "Eritrea", ES: "Spain",
  ET: "Ethiopia", EU: "European Union", FI: "Finland", FJ: "Fiji", FK: "Falkland Islands",
  FO: "Faroe Islands", FR: "France", GA: "Gabon", GD: "Grenada", GE: "Georgia",
  GF: "French Guiana", GH: "Ghana", GI: "Gibraltar", GL_ISLAND: "Greenland", GM: "Gambia",
  GN: "Guinea", GQ: "Equatorial Guinea", GR: "Greece", GT: "Guatemala", GU: "Guam",
  GW: "Guinea-Bissau", GY: "Guyana", HK: "Hong Kong", HN: "Honduras", HR: "Croatia",
  HT: "Haiti", HU: "Hungary", ID: "Indonesia", IE: "Ireland", IL: "Israel",
  IN: "India", IQ: "Iraq", IR: "Iran", IS: "Iceland", IT: "Italy",
  JE: "Jersey", JM: "Jamaica", JO: "Jordan", JP: "Japan", KE: "Kenya",
  KG: "Kyrgyzstan", KH: "Cambodia", KI: "Kiribati", KM: "Comoros", KN: "Saint Kitts and Nevis",
  KP: "North Korea", KR: "South Korea", KW: "Kuwait", KY: "Cayman Islands", KZ: "Kazakhstan",
  LA: "Laos", LB: "Lebanon", LC: "Saint Lucia", LI: "Liechtenstein", LK: "Sri Lanka",
  LR: "Liberia", LS: "Lesotho", LT: "Lithuania", LU: "Luxembourg", LV: "Latvia",
  LY: "Libya", MA: "Morocco", MC: "Monaco", MD: "Moldova", ME: "Montenegro",
  MG: "Madagascar", MH: "Marshall Islands", MK: "North Macedonia", ML: "Mali", MM: "Myanmar",
  MN: "Mongolia", MO: "Macao", MP: "Northern Mariana Islands", MR: "Mauritania", MS: "Montserrat",
  MT: "Malta", MU: "Mauritius", MV: "Maldives", MW: "Malawi", MX: "Mexico",
  MY: "Malaysia", MZ: "Mozambique", NA: "Namibia", NC: "New Caledonia", NE: "Niger",
  NF: "Norfolk Island", NG: "Nigeria", NI: "Nicaragua", NL: "Netherlands", NO: "Norway",
  NP: "Nepal", NR: "Nauru", NU: "Niue", NZ: "New Zealand", OM: "Oman",
  PA: "Panama", PE: "Peru", PF: "French Polynesia", PG: "Papua New Guinea", PH: "Philippines",
  PK: "Pakistan", PL: "Poland", PR: "Puerto Rico", PS: "Palestine", PT: "Portugal",
  PW: "Palau", PY: "Paraguay", QA: "Qatar", RE: "Réunion", RO: "Romania",
  RS: "Serbia", RU: "Russia", RW: "Rwanda", SA: "Saudi Arabia", SB: "Solomon Islands",
  SC: "Seychelles", SD: "Sudan", SE: "Sweden", SG: "Singapore", SI: "Slovenia",
  SK: "Slovakia", SL: "Sierra Leone", SM: "San Marino", SN: "Senegal", SO: "Somalia",
  SR: "Suriname", SS: "South Sudan", ST: "São Tomé and Príncipe", SV: "El Salvador",
  SX: "Sint Maarten", SY: "Syria", SZ: "Eswatini", TC: "Turks and Caicos", TD: "Chad",
  TG: "Togo", TH: "Thailand", TJ: "Tajikistan", TL: "Timor-Leste", TM: "Turkmenistan",
  TN: "Tunisia", TR: "Turkey", TT: "Trinidad and Tobago", TW: "Taiwan", TZ: "Tanzania",
  UA: "Ukraine", UG: "Uganda", UK: "United Kingdom", US: "United States", UY: "Uruguay",
  UZ: "Uzbekistan", VA: "Vatican City", VC: "Saint Vincent and the Grenadines",
  VE: "Venezuela", VG: "British Virgin Islands", VI: "U.S. Virgin Islands", VN: "Vietnam",
  VU: "Vanuatu", WS: "Samoa", YE: "Yemen", YT: "Mayotte", ZA: "South Africa",
  ZM: "Zambia", ZW: "Zimbabwe"
};

const GENERICIZED_CCTLDS = new Set([
  "ai", "io", "co", "me", "tv", "cc", "gg", "sh", "to", "ly", "im", "so", "fm", "am", "ws", "nu", "vc", "ag", "bz", "gl", "ac", "as", "dj", "la", "ms", "sc", "st", "tk", "vu"
]);

const TLD_COUNTRY_MAP = {
  gov: { code: "GOV", flag: "🏛️", name: "Government" },
  mil: { code: "GOV", flag: "🏛️", name: "Government / Defense" },
  edu: { code: "EDU", flag: "🎓", name: "Education" },
  eu: { code: "EU", flag: "🇪🇺", name: "European Union" },
  uk: { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  gb: { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "co.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "gov.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "ac.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "org.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "nhs.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "police.uk": { code: "UK", flag: "🇬🇧", name: "United Kingdom" },
  "co.nz": { code: "NZ", flag: "🇳🇿", name: "New Zealand" },
  "govt.nz": { code: "NZ", flag: "🇳🇿", name: "New Zealand" },
  "org.nz": { code: "NZ", flag: "🇳🇿", name: "New Zealand" },
  "com.au": { code: "AU", flag: "🇦🇺", name: "Australia" },
  "gov.au": { code: "AU", flag: "🇦🇺", name: "Australia" },
  "edu.au": { code: "AU", flag: "🇦🇺", name: "Australia" },
  "net.au": { code: "AU", flag: "🇦🇺", name: "Australia" },
  "co.in": { code: "IN", flag: "🇮🇳", name: "India" },
  "gov.in": { code: "IN", flag: "🇮🇳", name: "India" },
  "nic.in": { code: "IN", flag: "🇮🇳", name: "India" },
  "ac.in": { code: "IN", flag: "🇮🇳", name: "India" },
  "co.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  "go.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  "ac.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  "or.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  "ne.jp": { code: "JP", flag: "🇯🇵", name: "Japan" },
  "co.kr": { code: "KR", flag: "🇰🇷", name: "South Korea" },
  "go.kr": { code: "KR", flag: "🇰🇷", name: "South Korea" },
  "com.cn": { code: "CN", flag: "🇨🇳", name: "China" },
  "gov.cn": { code: "CN", flag: "🇨🇳", name: "China" },
  "net.cn": { code: "CN", flag: "🇨🇳", name: "China" },
  "org.cn": { code: "CN", flag: "🇨🇳", name: "China" },
  "com.tw": { code: "TW", flag: "🇹🇼", name: "Taiwan" },
  "gov.tw": { code: "TW", flag: "🇹🇼", name: "Taiwan" },
  "com.hk": { code: "HK", flag: "🇭🇰", name: "Hong Kong" },
  "gov.hk": { code: "HK", flag: "🇭🇰", name: "Hong Kong" },
  "com.sg": { code: "SG", flag: "🇸🇬", name: "Singapore" },
  "gov.sg": { code: "SG", flag: "🇸🇬", name: "Singapore" },
  "com.my": { code: "MY", flag: "🇲🇾", name: "Malaysia" },
  "gov.my": { code: "MY", flag: "🇲🇾", name: "Malaysia" },
  "co.id": { code: "ID", flag: "🇮🇩", name: "Indonesia" },
  "go.id": { code: "ID", flag: "🇮🇩", name: "Indonesia" },
  "co.th": { code: "TH", flag: "🇹🇭", name: "Thailand" },
  "go.th": { code: "TH", flag: "🇹🇭", name: "Thailand" },
  "com.vn": { code: "VN", flag: "🇻🇳", name: "Vietnam" },
  "gov.vn": { code: "VN", flag: "🇻🇳", name: "Vietnam" },
  "com.ph": { code: "PH", flag: "🇵🇭", name: "Philippines" },
  "gov.ph": { code: "PH", flag: "🇵🇭", name: "Philippines" },
  "com.pk": { code: "PK", flag: "🇵🇰", name: "Pakistan" },
  "gov.pk": { code: "PK", flag: "🇵🇰", name: "Pakistan" },
  "com.bd": { code: "BD", flag: "🇧🇩", name: "Bangladesh" },
  "gov.bd": { code: "BD", flag: "🇧🇩", name: "Bangladesh" },
  "gov.np": { code: "NP", flag: "🇳🇵", name: "Nepal" },
  "com.np": { code: "NP", flag: "🇳🇵", name: "Nepal" },
  "gov.lk": { code: "LK", flag: "🇱🇰", name: "Sri Lanka" },
  "com.br": { code: "BR", flag: "🇧🇷", name: "Brazil" },
  "gov.br": { code: "BR", flag: "🇧🇷", name: "Brazil" },
  "org.br": { code: "BR", flag: "🇧🇷", name: "Brazil" },
  "com.ar": { code: "AR", flag: "🇦🇷", name: "Argentina" },
  "gob.ar": { code: "AR", flag: "🇦🇷", name: "Argentina" },
  "gob.cl": { code: "CL", flag: "🇨🇱", name: "Chile" },
  "com.co": { code: "CO", flag: "🇨🇴", name: "Colombia" },
  "gov.co": { code: "CO", flag: "🇨🇴", name: "Colombia" },
  "com.pe": { code: "PE", flag: "🇵🇪", name: "Peru" },
  "gob.pe": { code: "PE", flag: "🇵🇪", name: "Peru" },
  "com.mx": { code: "MX", flag: "🇲🇽", name: "Mexico" },
  "gob.mx": { code: "MX", flag: "🇲🇽", name: "Mexico" },
  "gouv.fr": { code: "FR", flag: "🇫🇷", name: "France" },
  "bund.de": { code: "DE", flag: "🇩🇪", name: "Germany" },
  "admin.ch": { code: "CH", flag: "🇨🇭", name: "Switzerland" },
  "gob.es": { code: "ES", flag: "🇪🇸", name: "Spain" },
  "gov.it": { code: "IT", flag: "🇮🇹", name: "Italy" },
  "gov.pt": { code: "PT", flag: "🇵🇹", name: "Portugal" },
  "gov.pl": { code: "PL", flag: "🇵🇱", name: "Poland" },
  "com.pl": { code: "PL", flag: "🇵🇱", name: "Poland" },
  "gov.ua": { code: "UA", flag: "🇺🇦", name: "Ukraine" },
  "com.ua": { code: "UA", flag: "🇺🇦", name: "Ukraine" },
  "gov.ru": { code: "RU", flag: "🇷🇺", name: "Russia" },
  "com.tr": { code: "TR", flag: "🇹🇷", name: "Turkey" },
  "gov.tr": { code: "TR", flag: "🇹🇷", name: "Turkey" },
  "co.il": { code: "IL", flag: "🇮🇱", name: "Israel" },
  "gov.il": { code: "IL", flag: "🇮🇱", name: "Israel" },
  "ac.il": { code: "IL", flag: "🇮🇱", name: "Israel" },
  "gov.ae": { code: "AE", flag: "🇦🇪", name: "United Arab Emirates" },
  "co.ae": { code: "AE", flag: "🇦🇪", name: "United Arab Emirates" },
  "com.sa": { code: "SA", flag: "🇸🇦", name: "Saudi Arabia" },
  "gov.sa": { code: "SA", flag: "🇸🇦", name: "Saudi Arabia" },
  "com.qa": { code: "QA", flag: "🇶🇦", name: "Qatar" },
  "gov.qa": { code: "QA", flag: "🇶🇦", name: "Qatar" },
  "com.kw": { code: "KW", flag: "🇰🇼", name: "Kuwait" },
  "com.bh": { code: "BH", flag: "🇧🇭", name: "Bahrain" },
  "com.eg": { code: "EG", flag: "🇪🇬", name: "Egypt" },
  "gov.eg": { code: "EG", flag: "🇪🇬", name: "Egypt" },
  "co.za": { code: "ZA", flag: "🇿🇦", name: "South Africa" },
  "gov.za": { code: "ZA", flag: "🇿🇦", name: "South Africa" },
  "com.ng": { code: "NG", flag: "🇳🇬", name: "Nigeria" },
  "gov.ng": { code: "NG", flag: "🇳🇬", name: "Nigeria" },
  "co.ke": { code: "KE", flag: "🇰🇪", name: "Kenya" },
  "go.ke": { code: "KE", flag: "🇰🇪", name: "Kenya" },
  "public.lu": { code: "LU", flag: "🇱🇺", name: "Luxembourg" },
  "etat.lu": { code: "LU", flag: "🇱🇺", name: "Luxembourg" },
  "gc.ca": { code: "CA", flag: "🇨🇦", name: "Canada" }
};

for (const [iso, cname] of Object.entries(COUNTRY_NAMES)) {
  if (iso === "GL_ISLAND") {
    if (!TLD_COUNTRY_MAP.gl) TLD_COUNTRY_MAP.gl = { code: "GL_ISLAND", flag: "🇬🇱", name: cname };
    continue;
  }
  const tld = iso.toLowerCase();
  if (!GENERICIZED_CCTLDS.has(tld) && !TLD_COUNTRY_MAP[tld]) {
    TLD_COUNTRY_MAP[tld] = { code: iso, flag: codeToFlag(iso), name: cname };
  }
}

const IDN_COUNTRY_TLDS = {
  "xn--p1ai": "RU", "xn--fiqs8s": "CN", "xn--fiqz9s": "CN", "xn--j6w193g": "HK",
  "xn--kpry57d": "TW", "xn--kprw13d": "TW", "xn--3e0b707e": "KR", "xn--o3cw4h": "TH",
  "xn--yfro4i67o": "SG", "xn--clchc0ea0b2g2a9gcd": "SG", "xn--mgbaam7a8h": "AE",
  "xn--mgberp4a5d4ar": "SA", "xn--j1amh": "UA", "xn--e1a4c": "EU", "xn--qxa6a": "EU",
  "xn--90ais": "BY", "xn--90a3ac": "RS", "xn--d1alf": "MK", "xn--node": "GE",
  "xn--qxam": "GR", "xn--h2brj9c": "IN", "xn--2scrj9c": "IN", "xn--3hcrj9c": "IN",
  "xn--45brj9c": "IN", "xn--fpcrj9c3d": "IN", "xn--gecrj9c": "IN", "xn--s9brj9c": "IN",
  "xn--wgbl6a": "QA", "xn--mgb9awbf": "OM", "xn--pgbs0dh": "TN", "xn--mgba3a4f16a": "IR",
  "xn--mgbai9azgqp6j": "PK", "xn--fzc2c9e2c": "LK", "xn--xkc2al3hye2a": "LK",
  "xn--mgbc0a9azcg": "MA", "xn--lgbbat1ad8j": "DZ", "xn--wgbh1c": "EG",
  "xn--mgbtx2b": "IQ", "xn--ygbi2ammx": "PS", "xn--mgbayh7gpa": "JO",
  "xn--mgb2ddes": "YE", "xn--80ao21a": "KZ", "xn--mix891f": "MO",
  "xn--y9a3aq": "AM", "xn--90ae": "BG", "xn--54b7fta0cc": "BD"
};
for (const [idnTld, iso] of Object.entries(IDN_COUNTRY_TLDS)) {
  if (COUNTRY_NAMES[iso] && !TLD_COUNTRY_MAP[idnTld]) {
    TLD_COUNTRY_MAP[idnTld] = { code: iso, flag: codeToFlag(iso), name: COUNTRY_NAMES[iso] };
  }
}

function countryFromCode(isoCode) {
  if (!isoCode) return null;
  let upper = String(isoCode).trim().toUpperCase();
  if (upper === "GB") upper = "UK";
  if (upper === "GOV") return { code: "GOV", flag: "🏛️", name: "Government" };
  if (upper === "EDU") return { code: "EDU", flag: "🎓", name: "Education" };
  if (upper === "EU") return { code: "EU", flag: "🇪🇺", name: "European Union" };
  if (upper === "GL") return { code: "GL", flag: "🌐", name: "Global / US" };
  if (COUNTRY_NAMES[upper]) return { code: upper, flag: codeToFlag(upper), name: COUNTRY_NAMES[upper] };
  return null;
}

function isGovernmentDomain(url, domains = []) {
  const list = [url, ...(Array.isArray(domains) ? domains : [])];
  for (const item of list) {
    if (!item) continue;
    let host = "";
    try { host = new URL(item).hostname.toLowerCase(); } catch (_) { host = String(item).toLowerCase().replace(/^\*\.?/, "").split("/")[0]; }
    if (!host) continue;
    if (
      host.endsWith(".gov") ||
      host.endsWith(".mil") ||
      host.endsWith(".int") ||
      /\.(?:gov|gob|gouv|govt|gub|go|gv|bund|admin|gc|mil)\.[a-z]{2}$/.test(host) ||
      host.endsWith(".public.lu") ||
      host.endsWith(".etat.lu") ||
      host.endsWith(".overheid.nl") ||
      host.endsWith(".rijksoverheid.nl") ||
      host.endsWith(".bund.de") ||
      host.endsWith(".admin.ch") ||
      host.endsWith(".nhs.uk") ||
      host.endsWith(".police.uk")
    ) {
      return true;
    }
  }
  return false;
}

function isAcademicDomain(url, domains = []) {
  const list = [url, ...(Array.isArray(domains) ? domains : [])];
  for (const item of list) {
    if (!item) continue;
    let host = "";
    try { host = new URL(item).hostname.toLowerCase(); } catch (_) { host = String(item).toLowerCase().replace(/^\*\.?/, "").split("/")[0]; }
    if (!host) continue;
    if (host.endsWith(".edu") || /\.(?:edu|ac|ed|k12|school|sch)\.[a-z]{2}$/.test(host)) {
      return true;
    }
  }
  return false;
}

const MULTI_PART_TLDS = new Set([
  "com.br", "co.uk", "com.au", "co.in", "co.jp", "com.mx", "co.kr", "co.za",
  "com.cn", "net.cn", "org.cn", "edu.cn", "ac.cn", "com.tw", "org.tw", "edu.tw", "net.tw",
  "com.sv", "gob.sv", "com.hr", "com.do", "gob.do", "co.br", "net.br", "edu.br", "jus.br", "leg.br",
  "com.kw", "gov.kw", "com.qa", "com.sa", "gov.sa", "com.bh", "gov.bh",
  "com.sg", "edu.sg", "org.sg", "com.my", "edu.my", "org.my", "com.ar", "com.co",
  "com.pe", "com.pk", "edu.pk", "com.ng", "com.eg", "com.tr", "org.tr", "edu.tr", "gen.tr", "bel.tr",
  "com.pl", "com.ua", "com.ro", "com.es", "nom.es", "org.es", "edu.es",
  "co.at", "or.at", "gv.at", "co.dk", "ac.za", "org.za", "net.za",
  "gov.uk", "gov.br", "gov.in", "gov.au", "edu.au", "ac.uk", "org.uk", "net.au", "id.au", "asn.au",
  "nhs.uk", "police.uk", "nic.in", "ac.in", "go.jp", "ac.jp", "or.jp", "ne.jp", "ed.jp", "lg.jp", "gr.jp",
  "go.kr", "gov.cn", "gov.tw", "gov.hk", "com.hk", "org.hk", "edu.hk",
  "com.vn", "gov.vn", "edu.vn", "gov.sg", "gov.my", "go.id", "ac.id", "or.id", "web.id", "my.id",
  "go.th", "in.th", "ac.th", "or.th", "gov.ph", "edu.ph", "org.ph",
  "gov.pk", "gov.bd", "edu.bd", "gov.np", "com.np", "edu.np", "org.np",
  "gov.lk", "gob.ar", "gob.cl", "gov.co", "gob.pe", "gob.mx", "gouv.fr", "asso.fr", "gob.es",
  "gov.it", "gov.pt", "com.pt", "org.pt", "edu.pt", "gov.pl", "gov.ua", "gov.ru", "org.ru", "ac.ru",
  "gov.tr", "co.il", "gov.il", "ac.il", "org.il", "muni.il", "gov.ae", "co.ae",
  "com.om", "gov.om", "gov.jo", "gov.za", "gov.ng", "co.ke", "go.ke", "or.ke", "ac.ke",
  "org.br", "gc.ca", "public.lu", "etat.lu", "bund.de", "admin.ch",
  "co.nz", "com.nz", "org.nz", "govt.nz", "ac.nz", "co.id", "com.ph", "co.th", "gov.qa",
  "gub.uy", "com.uy", "edu.uy", "gob.bo", "com.bo", "gob.ec", "com.ec", "gob.ve", "com.ve",
  "gob.gt", "com.gt", "go.cr", "ac.cr", "co.rs", "org.rs", "gov.rs", "ac.rs",
  "gov.by", "com.by", "gov.kz", "com.kz", "gov.ge", "com.ge", "gov.az", "com.az", "co.uz", "gov.uz"
]);

const MULTI_PART_PREFIXES = new Set([
  "co", "com", "net", "org", "gov", "gob", "gouv", "govt", "gub", "edu", "ac", "ed", "biz", "info", "me",
  "ltd", "plc", "ne", "or", "go", "gv", "gr", "lg", "asso", "nom", "web", "gen", "bel", "jus", "leg",
  "adv", "eng", "asn", "muni", "mil", "idv", "sch", "k12", "nic", "gc", "in"
]);

const TENANT_SAAS_ROOTS = new Set([
  "github.io", "gitlab.io", "bitbucket.io", "pages.dev", "workers.dev",
  "netlify.app", "vercel.app", "herokuapp.com", "herokussl.com", "firebaseapp.com", "web.app",
  "webflow.io", "gitbook.io", "notion.site", "myshopify.com", "statuspage.io",
  "replit.app", "onrender.com", "fly.dev", "railway.app", "glitch.me",
  "my.site.com", "force.com", "salesforce-sites.com", "my.salesforce.com",
  "service-now.com", "go-vip.net", "pantheonsite.io", "wpengine.com", "wpenginepowered.com",
  "kinsta.cloud", "cloudwaysapps.com", "zendesk.com", "freshdesk.com", "myfreshworks.com",
  "atlassian.net", "intercom.help", "helpscoutdocs.com", "readme.io",
  "workfront.com", "workfrontfusion.com", "azurewebsites.net", "azureedge.net", "azurefd.net",
  "okta.com", "oktapreview.com", "auth0.com", "coda.io"
]);

const BLOCK_EXPLORER_HOSTS = new Set([
  "etherscan.io", "optimistic.etherscan.io", "arbiscan.io", "basescan.org", "bscscan.com",
  "polygonscan.com", "snowtrace.io", "solscan.io", "oklink.com", "ftmscan.com",
  "blockscout.com", "gnosisscan.io", "scrollscan.com", "berascan.com", "tronscan.org",
  "aurorascan.dev", "moonscan.io", "celoscan.io", "seiscan.io", "mintscan.io",
  "tonscan.org", "iotexscan.io", "hyperevmscan.io", "snowscan.xyz", "worldscan.org",
  "sonicscan.org", "flarescan.com", "mantlescan.xyz", "lineascan.build", "fraxscan.com",
  "hashscan.io", "confluxscan.net", "katanascan.com", "monadscan.com", "plasmascan.to",
  "cornscan.io", "stablescan.xyz", "uniscan.xyz"
]);

const SHARED_INFRASTRUCTURE_ROOTS = new Set([
  "amazonaws.com", "s3.amazonaws.com", "cloudfront.net", "azurewebsites.net", "azureedge.net",
  "windows.net", "trafficmanager.net", "blob.core.windows.net", "cloudapp.azure.com",
  "cloudapp.net", "azure-api.net", "azurefd.net", "azure.com",
  "github.com", "gitlab.com", "bitbucket.org", "githubusercontent.com", "raw.githubusercontent.com", "gist.github.com",
  "github.io", "gitlab.io", "bitbucket.io", "herokuapp.com", "herokussl.com",
  "fastly.net", "fastlylb.net", "akamaized.net", "akamaihd.net", "akamaitechnologies.com",
  "googleusercontent.com", "googleapis.com", "appspot.com", "pages.dev", "workers.dev",
  "netlify.app", "vercel.app", "firebaseapp.com", "web.app", "wpengine.com", "wpenginepowered.com",
  "pantheonsite.io", "kinsta.cloud", "cloudwaysapps.com", "go-vip.net", "myshopify.com", "shopify.com",
  "zendesk.com", "hubspot.com", "salesforce.com", "force.com", "salesforce-sites.com", "my.salesforce.com",
  "site.com", "my.site.com", "freshdesk.com", "myfreshworks.com", "freshworks.com", "atlassian.net",
  "service-now.com", "servicenow.com", "workfront.com", "workfrontfusion.com",
  "statuspage.io", "webflow.io", "glitch.me", "replit.app", "onrender.com", "fly.dev", "railway.app",
  "oraclecloud.com", "digitaloceanspaces.com", "aliyuncs.com", "myvnc.com", "duckdns.org", "b-cdn.net",
  "medium.com", "notion.site", "notion.so", "gitbook.io", "intercom.help", "intercom.io", "helpscoutdocs.com", "readme.io",
  "readthedocs.io", "wordpress.com", "wordpress.org", "wordpress.net", "blogspot.com", "wixsite.com", "squarespace.com",
  "google.com", "docs.google.com", "drive.google.com", "sites.google.com", "youtube.com", "youtu.be", "vimeo.com",
  "apple.com", "microsoft.com", "sharepoint.com", "sharepoint.us", "office.com", "office365.com",
  "discord.com", "slack.com", "okta.com", "oktapreview.com", "auth0.com", "coda.io",
  "responsibledisclosure.com", "bountyfactory.io", "hacktify.eu", "disclose.io",
  "bit.ly", "t.me", "surveymonkey.com", "typeform.com", "formstack.com", "tfaforms.net", "123contactform.com", "jotform.com",
  "example.com", "example.org", "example.net", "test.com", "localhost.localdomain",
  ...BLOCK_EXPLORER_HOSTS
]);

const PLACEHOLDER_SUBDOMAIN_LABELS = new Set([
  "yourdomain", "your-domain", "yourcompany", "your-company", "yourstore", "your-store",
  "yoursite", "your-site", "yourorg", "your-org", "my-domain", "localhost"
]);

const INHERITED_SAAS_POLICY_FRAGMENTS = [
  "atlassian.com/trust/security/report-a-vulnerability",
  "g.co/vrp",
  "hackerone.com/automattic",
  "bugcrowd.com/resource/standard-disclosure-terms",
  "docs.moodle.org/dev/moodle_security_procedures",
  "moodledev.io/general/development/process/security",
  "mindtouch.com/disclosure",
  "zendesk.com/company/policies-procedures"
];

function isInheritedSaasPolicy(url, entityName = "") {
  if (!url) return false;
  const lowerUrl = String(url).toLowerCase();
  const lowerName = String(entityName || "").toLowerCase();
  for (const frag of INHERITED_SAAS_POLICY_FRAGMENTS) {
    if (lowerUrl.includes(frag)) {
      if (frag.includes("atlassian.com") && /\batlassian\b/.test(lowerName) && !lowerName.includes(".")) return false;
      if (frag.includes("g.co/vrp") && /\b(google|firebase|youtube|android)\b/.test(lowerName) && !lowerName.includes(".")) return false;
      if (frag.includes("automattic") && /\b(automattic|wordpress)\b/.test(lowerName) && !lowerName.includes(".")) return false;
      if (frag.includes("moodle") && /\bmoodle\b/.test(lowerName) && !lowerName.includes(".")) return false;
      if (frag.includes("mindtouch") && /\bmindtouch\b/.test(lowerName) && !lowerName.includes(".")) return false;
      if (frag.includes("zendesk.com") && /\bzendesk\b/.test(lowerName) && !lowerName.includes(".")) return false;
      return true;
    }
  }
  return false;
}

const VALID_TLDS = new Set("aaa,aarp,abb,abbott,abbvie,abc,able,abogado,abudhabi,ac,academy,accenture,accountant,accountants,aco,actor,ad,ads,adult,ae,aeg,aero,aetna,af,afl,africa,ag,agakhan,agency,ai,aig,airbus,airforce,airtel,akdn,al,alibaba,alipay,allfinanz,allstate,ally,alsace,alstom,am,amazon,americanexpress,americanfamily,amex,amfam,amica,amsterdam,analytics,android,anquan,anz,ao,aol,apartments,app,apple,aq,aquarelle,ar,arab,aramco,archi,army,arpa,art,arte,as,asda,asia,associates,at,athleta,attorney,au,auction,audi,audible,audio,auspost,author,auto,autos,aw,aws,ax,axa,az,azure,ba,baby,baidu,banamex,band,bank,bar,barcelona,barclaycard,barclays,barefoot,bargains,baseball,basketball,bauhaus,bayern,bb,bbc,bbt,bbva,bcg,bcn,bd,be,beats,beauty,beer,berlin,best,bestbuy,bet,bf,bg,bh,bharti,bi,bible,bid,bike,bing,bingo,bio,biz,bj,black,blackfriday,blockbuster,blog,bloomberg,blue,bm,bms,bmw,bn,bnpparibas,bo,boats,boehringer,bofa,bom,bond,boo,book,booking,bosch,bostik,boston,bot,boutique,box,br,bradesco,bridgestone,broadway,broker,brother,brussels,bs,bt,build,builders,business,buy,buzz,bv,bw,by,bz,bzh,ca,cab,cafe,cal,call,calvinklein,cam,camera,camp,canon,capetown,capital,capitalone,car,caravan,cards,care,career,careers,cars,casa,case,cash,casino,cat,catering,catholic,cba,cbn,cbre,cc,cd,center,ceo,cern,cf,cfa,cfd,cg,ch,chanel,channel,charity,chase,chat,cheap,chintai,christmas,chrome,church,ci,cipriani,circle,cisco,citadel,citi,citic,city,ck,cl,claims,cleaning,click,clinic,clinique,clothing,cloud,club,clubmed,cm,cn,co,coach,codes,coffee,college,cologne,com,commbank,community,company,compare,computer,comsec,condos,construction,consulting,contact,contractors,cooking,cool,coop,corsica,country,coupon,coupons,courses,cpa,cr,credit,creditcard,creditunion,cricket,crown,crs,cruise,cruises,cu,cuisinella,cv,cw,cx,cy,cymru,cyou,cz,dad,dance,data,date,dating,datsun,day,dclk,dds,de,deal,dealer,deals,degree,delivery,dell,deloitte,delta,democrat,dental,dentist,desi,design,dev,dhl,diamonds,diet,digital,direct,directory,discount,discover,dish,diy,dj,dk,dm,dnp,do,docs,doctor,dog,domains,dot,download,drive,dtv,dubai,dupont,durban,dvag,dvr,dz,earth,eat,ec,eco,edeka,edu,education,ee,eg,email,emerck,energy,engineer,engineering,enterprises,epson,equipment,er,ericsson,erni,es,esq,estate,et,eu,eurovision,eus,events,exchange,expert,exposed,express,extraspace,fage,fail,fairwinds,faith,family,fan,fans,farm,farmers,fashion,fast,fedex,feedback,ferrari,ferrero,fi,fidelity,fido,film,final,finance,financial,fire,firestone,firmdale,fish,fishing,fit,fitness,fj,fk,flickr,flights,flir,florist,flowers,fly,fm,fo,foo,food,football,ford,forex,forsale,forum,foundation,fox,fr,free,fresenius,frl,frogans,frontier,ftr,fujitsu,fun,fund,furniture,futbol,fyi,ga,gal,gallery,gallo,gallup,game,games,gap,garden,gay,gb,gbiz,gd,gdn,ge,gea,gent,genting,george,gf,gg,ggee,gh,gi,gift,gifts,gives,giving,gl,glass,gle,global,globo,gm,gmail,gmbh,gmo,gmx,gn,godaddy,gold,goldpoint,golf,goodyear,goog,google,gop,got,gov,gp,gq,gr,grainger,graphics,gratis,green,gripe,grocery,group,gs,gt,gu,gucci,guge,guide,guitars,guru,gw,gy,hair,hamburg,hangout,haus,hbo,hdfc,hdfcbank,health,healthcare,help,here,hermes,hiphop,hisamitsu,hitachi,hiv,hk,hkt,hm,hn,hockey,holdings,holiday,homedepot,homegoods,homes,homesense,honda,horse,hospital,host,hosting,hot,hotels,hotmail,house,how,hr,hsbc,ht,hu,hughes,hyatt,hyundai,ibm,icbc,ice,icu,id,ie,ieee,ifm,ikano,il,im,imamat,imdb,immo,immobilien,in,inc,industries,infiniti,info,ing,ink,institute,insurance,insure,int,international,intuit,investments,io,ipiranga,iq,ir,irish,is,ismaili,ist,istanbul,it,itau,itv,jaguar,java,jcb,je,jeep,jetzt,jewelry,jio,jll,jm,jmp,jnj,jo,jobs,joburg,jot,joy,jp,jpmorgan,jprs,juegos,kaufen,kddi,ke,kerryhotels,kerryproperties,kfh,kg,kh,ki,kia,kids,kim,kindle,kitchen,kiwi,km,kn,koeln,komatsu,kosher,kp,kpmg,kpn,kr,krd,kred,kuokgroup,kw,ky,kyoto,kz,la,lacaixa,lamborghini,lamer,land,landrover,lanxess,lasalle,lat,latino,latrobe,law,lawyer,lb,lc,lds,lease,leclerc,lefrak,legal,lego,lexus,lgbt,li,lidl,life,lifeinsurance,lifestyle,lighting,like,lilly,limited,limo,lincoln,link,live,living,lk,llc,llp,loan,loans,locker,locus,lol,london,lotte,lotto,love,lpl,lplfinancial,lr,ls,lt,ltd,ltda,lu,lundbeck,luxe,luxury,lv,ly,ma,madrid,maif,maison,makeup,man,management,mango,map,market,marketing,markets,marriott,marshalls,mattel,mba,mc,mckinsey,md,me,med,media,meet,melbourne,meme,memorial,men,menu,merck,merckmsd,mg,mh,miami,microsoft,mil,mini,mint,mit,mitsubishi,mk,ml,mlb,mls,mm,mma,mn,mo,mobi,mobile,moda,moe,moi,mom,monash,money,monster,mormon,mortgage,moscow,moto,motorcycles,mov,movie,mp,mq,mr,ms,msd,mt,mtn,mtr,mu,museum,music,mv,mw,mx,my,mz,na,nab,nagoya,name,navy,nba,nc,ne,nec,net,netbank,netflix,network,neustar,new,news,next,nextdirect,nexus,nf,nfl,ng,ngo,nhk,ni,nico,nike,nikon,ninja,nissan,nissay,nl,no,nokia,norton,now,nowruz,nowtv,np,nr,nra,nrw,ntt,nu,nyc,nz,obi,observer,office,okinawa,olayan,olayangroup,ollo,om,omega,one,ong,onion,onl,online,ooo,open,oracle,orange,org,organic,origins,osaka,otsuka,ott,ovh,pa,page,panasonic,paris,pars,partners,parts,party,pay,pccw,pe,pet,pf,pfizer,pg,ph,pharmacy,phd,philips,phone,photo,photography,photos,physio,pics,pictet,pictures,pid,pin,ping,pink,pioneer,pizza,pk,pl,place,play,playstation,plumbing,plus,pm,pn,pnc,pohl,poker,politie,porn,post,pr,praxi,press,prime,pro,prod,productions,prof,progressive,promo,properties,property,protection,pru,prudential,ps,pt,pub,pw,pwc,py,qa,qpon,quebec,quest,racing,radio,re,read,realestate,realtor,realty,recipes,red,redumbrella,rehab,reise,reisen,reit,reliance,ren,rent,rentals,repair,report,republican,rest,restaurant,review,reviews,rexroth,rich,richardli,ricoh,ril,rio,rip,ro,rocks,rodeo,rogers,room,rs,rsvp,ru,rugby,ruhr,run,rw,rwe,ryukyu,sa,saarland,safe,safety,sakura,sale,salon,samsclub,samsung,sandvik,sandvikcoromant,sanofi,sap,sarl,sas,save,saxo,sb,sbi,sbs,sc,scb,schaeffler,schmidt,scholarships,school,schule,schwarz,science,scot,sd,se,search,seat,secure,security,seek,select,sener,services,seven,sew,sex,sexy,sfr,sg,sh,shangrila,sharp,shell,shia,shiksha,shoes,shop,shopping,shouji,show,si,silk,sina,singles,site,sj,sk,ski,skin,sky,skype,sl,sling,sm,smart,smile,sn,sncf,so,soccer,social,softbank,software,sohu,solar,solutions,song,sony,soy,spa,space,sport,spot,sr,srl,ss,st,stada,staples,star,statebank,statefarm,stc,stcgroup,stockholm,storage,store,stream,studio,study,style,su,sucks,supplies,supply,support,surf,surgery,suzuki,sv,swatch,swiss,sx,sy,sydney,systems,sz,tab,taipei,talk,taobao,target,tatamotors,tatar,tattoo,tax,taxi,tc,tci,td,tdk,team,tech,technology,tel,temasek,tennis,teva,tf,tg,th,thd,theater,theatre,tiaa,tickets,tienda,tips,tires,tirol,tj,tjmaxx,tjx,tk,tkmaxx,tl,tm,tmall,tn,to,today,tokyo,tools,top,toray,toshiba,total,tours,town,toyota,toys,tr,trade,trading,training,travel,travelers,travelersinsurance,trust,trv,tt,tube,tui,tunes,tushu,tv,tvs,tw,tz,ua,ubank,ubs,ug,uk,unicom,university,uno,uol,ups,us,uy,uz,va,vacations,vana,vanguard,vc,ve,vegas,ventures,verisign,versicherung,vet,vg,vi,viajes,video,vig,viking,villas,vin,vip,virgin,visa,vision,viva,vivo,vlaanderen,vn,vodka,volvo,vote,voting,voto,voyage,vu,wales,walmart,walter,wang,wanggou,watch,watches,weather,weatherchannel,web,webcam,weber,website,wed,wedding,weibo,weir,wf,whoswho,wien,wiki,williamhill,win,windows,wine,winners,wme,woodside,work,works,world,wow,ws,wtc,wtf,xbox,xerox,xin,xn--11b4c3d,xn--1ck2e1b,xn--1qqw23a,xn--2scrj9c,xn--30rr7y,xn--3bst00m,xn--3ds443g,xn--3e0b707e,xn--3hcrj9c,xn--3pxu8k,xn--42c2d9a,xn--45br5cyl,xn--45brj9c,xn--45q11c,xn--4dbrk0ce,xn--4gbrim,xn--54b7fta0cc,xn--55qw42g,xn--55qx5d,xn--5su34j936bgsg,xn--5tzm5g,xn--6frz82g,xn--6qq986b3xl,xn--80adxhks,xn--80ao21a,xn--80aqecdr1a,xn--80asehdb,xn--80aswg,xn--8y0a063a,xn--90a3ac,xn--90ae,xn--90ais,xn--9dbq2a,xn--9et52u,xn--9krt00a,xn--b4w605ferd,xn--bck1b9a5dre4c,xn--c1avg,xn--c2br7g,xn--cck2b3b,xn--cckwcxetd,xn--cg4bki,xn--clchc0ea0b2g2a9gcd,xn--czr694b,xn--czrs0t,xn--czru2d,xn--d1acj3b,xn--d1alf,xn--e1a4c,xn--eckvdtc9d,xn--efvy88h,xn--fct429k,xn--fhbei,xn--fiq228c5hs,xn--fiq64b,xn--fiqs8s,xn--fiqz9s,xn--fjq720a,xn--flw351e,xn--fpcrj9c3d,xn--fzc2c9e2c,xn--fzys8d69uvgm,xn--g2xx48c,xn--gckr3f0f,xn--gecrj9c,xn--gk3at1e,xn--h2breg3eve,xn--h2brj9c,xn--h2brj9c8c,xn--hxt814e,xn--i1b6b1a6a2e,xn--imr513n,xn--io0a7i,xn--j1aef,xn--j1amh,xn--j6w193g,xn--jlq480n2rg,xn--jvr189m,xn--kcrx77d1x4a,xn--kprw13d,xn--kpry57d,xn--kput3i,xn--l1acc,xn--lgbbat1ad8j,xn--mgb9awbf,xn--mgba3a3ejt,xn--mgba3a4f16a,xn--mgba7c0bbn0a,xn--mgbaam7a8h,xn--mgbab2bd,xn--mgbah1a3hjkrd,xn--mgbai9azgqp6j,xn--mgbayh7gpa,xn--mgbbh1a,xn--mgbbh1a71e,xn--mgbc0a9azcg,xn--mgbca7dzdo,xn--mgbcpq6gpa1a,xn--mgberp4a5d4ar,xn--mgbgu82a,xn--mgbi4ecexp,xn--mgbpl2fh,xn--mgbt3dhd,xn--mgbtx2b,xn--mgbx4cd0ab,xn--mix891f,xn--mk1bu44c,xn--mxtq1m,xn--ngbc5azd,xn--ngbe9e0a,xn--ngbrx,xn--node,xn--nqv7f,xn--nqv7fs00ema,xn--nyqy26a,xn--o3cw4h,xn--ogbpf8fl,xn--otu796d,xn--p1acf,xn--p1ai,xn--pgbs0dh,xn--pssy2u,xn--q7ce6a,xn--q9jyb4c,xn--qcka1pmc,xn--qxa6a,xn--qxam,xn--rhqv96g,xn--rovu88b,xn--rvc1e0am3e,xn--s9brj9c,xn--ses554g,xn--t60b56a,xn--tckwe,xn--tiq49xqyj,xn--unup4y,xn--vermgensberater-ctb,xn--vermgensberatung-pwb,xn--vhquv,xn--vuq861b,xn--w4r85el8fhu5dnra,xn--w4rs40l,xn--wgbh1c,xn--wgbl6a,xn--xhq521b,xn--xkc2al3hye2a,xn--xkc2dl3a5ee0h,xn--y9a3aq,xn--yfro4i67o,xn--ygbi2ammx,xn--zfr164b,xxx,xyz,yachts,yahoo,yamaxun,yandex,ye,yodobashi,yoga,yokohama,you,youtube,yt,yun,za,zappos,zara,zero,zip,zm,zone,zuerich,zw".split(","));

const PLATFORM_VENDOR_MAP = {
  "apple.com": ["apple"],
  "google.com": ["google", "firebase", "google chrome", "google prp"],
  "googleapis.com": ["google", "firebase"],
  "youtube.com": ["youtube", "google", "firebase"],
  "microsoft.com": ["microsoft", "bing", "azure"],
  "azure.com": ["microsoft", "azure"],
  "office.com": ["microsoft"],
  "office365.com": ["microsoft"],
  "sharepoint.com": ["microsoft", "sharepoint"],
  "sharepoint.us": ["microsoft", "sharepoint"],
  "mozilla.org": ["mozilla", "firefox"],
  "github.com": ["github"],
  "github.net": ["github"],
  "githubapp.com": ["github"],
  "gitlab.com": ["gitlab"],
  "gitlab.net": ["gitlab"],
  "gitlab.org": ["gitlab"],
  "atlassian.com": ["atlassian", "jira", "trello", "confluence"],
  "bitbucket.org": ["atlassian", "bitbucket"],
  "npmjs.com": ["npm", "github"],
  "facebook.com": ["facebook", "meta"],
  "instagram.com": ["instagram", "meta"],
  "twitter.com": ["twitter", "x.com"],
  "x.com": ["twitter", "x.com"],
  "linkedin.com": ["linkedin"],
  "discord.com": ["discord"],
  "slack.com": ["slack"],
  "okta.com": ["okta"],
  "oktapreview.com": ["okta"],
  "auth0.com": ["auth0", "okta"],
  "service-now.com": ["servicenow", "service-now"],
  "servicenow.com": ["servicenow", "service-now"],
  "zendesk.com": ["zendesk"],
  "zendesk.de": ["zendesk"],
  "freshworks.com": ["freshworks"],
  "myfreshworks.com": ["freshworks"],
  "freshdesk.com": ["freshworks", "freshdesk"],
  "hubspot.com": ["hubspot"],
  "salesforce.com": ["salesforce"],
  "coda.io": ["coda"],
  "workfront.com": ["adobe", "workfront"],
  "workfrontfusion.com": ["adobe", "workfront"],
  "intercom.io": ["intercom"],
  "intercom.com": ["intercom"],
  "intercom.help": ["intercom"],
  "wordpress.org": ["wordpress", "automattic"],
  "wordpress.net": ["wordpress", "automattic"],
  "medium.com": ["medium"],
  "notion.so": ["notion"],
  "shopify.com": ["shopify"],
  "cloudflare.com": ["cloudflare"],
  "fastly.com": ["fastly"],
  "wpengine.io": ["wp engine", "wpengine"],
  "123contactform.com": ["123 contact", "123contact"],
  "tfaforms.net": ["formassembly"],
  "etherscan.io": ["etherscan"],
  "solscan.io": ["solscan"],
  "oklink.com": ["oklink", "okg", "okx"],
  "b-cdn.net": ["bunny", "bunnycdn", "bunny.net"],
  "amazonaws.com": ["amazon", "aws"],
  "hackerone.com": ["hackerone"],
  "bugcrowd.com": ["bugcrowd"],
  "intigriti.com": ["intigriti"],
  "yeswehack.com": ["yeswehack"],
  "immunefi.com": ["immunefi"],
  "hackenproof.com": ["hackenproof"],
  "cantina.xyz": ["cantina"],
  "federacy.com": ["federacy"],
  "standoff365.com": ["standoff365", "positive"]
};

function isAllowedVendorDomain(rootDomain, progName) {
  const allowedVendors = PLATFORM_VENDOR_MAP[rootDomain];
  if (!allowedVendors) return true;
  if (!progName) return false;
  const lowerProg = String(progName).toLowerCase().trim();
  if (
    lowerProg.includes(" for ") ||
    lowerProg.includes(" plugin") ||
    lowerProg.includes(" extension") ||
    /\.(net|io|com|org|app|dev|xyz)$/i.test(lowerProg)
  ) {
    return false;
  }
  return allowedVendors.some(v => lowerProg.includes(v));
}

const GENERIC_TENANT_SUBDOMAINS = new Set([
  "www", "api", "app", "auth", "login", "sso", "docs", "help", "support", "status",
  "blog", "cdn", "static", "assets", "media", "storage", "files", "mail", "portal",
  "admin", "console", "dashboard"
]);

function findMatchingSuffix(host, suffixSet) {
  if (!host) return null;
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join(".");
    if (suffixSet.has(candidate)) return candidate;
  }
  return null;
}

function getRootDomainAndOrg(hostOrWildcard) {
  if (!hostOrWildcard) return null;
  let clean = hostOrWildcard.replace(/^\*\.?/, "").replace(/^https?:\/\//, "").split("/")[0].split(":")[0].toLowerCase().trim();
  if (/[^\x00-\x7F]/.test(clean)) {
    try { clean = new URL(`http://${clean}`).hostname.toLowerCase(); } catch (_) {}
  }
  const parts = clean.split(".").filter(Boolean);
  if (parts.length < 2) return null;

  const secondLast = parts[parts.length - 2];
  const last = parts[parts.length - 1];

  if (parts.length === 2) {
    if (MULTI_PART_TLDS.has(clean) || (last.length === 2 && MULTI_PART_PREFIXES.has(secondLast))) {
      return null;
    }
  }

  if (parts.length >= 3) {
    const last2 = `${secondLast}.${last}`;
    if (MULTI_PART_TLDS.has(last2) || (last.length === 2 && MULTI_PART_PREFIXES.has(secondLast))) {
      const root = `${parts[parts.length - 3]}.${last2}`;
      const rawName = parts[parts.length - 3];
      if (MULTI_PART_PREFIXES.has(rawName) && last.length === 2) return null;
      return { root, rawName };
    }
  }

  const root = `${secondLast}.${last}`;
  const rawName = secondLast;
  const GENERIC_SUB_LABELS = new Set(["co", "com", "net", "org", "gov", "gob", "gouv", "govt", "edu", "ac", "io", "ai", "app", "dev", "int", "arpa"]);

  if (GENERIC_SUB_LABELS.has(rawName)) {
    if (parts.length >= 3) {
      const realRaw = parts[parts.length - 3];
      if (GENERIC_SUB_LABELS.has(realRaw)) return null;
      return { root: `${realRaw}.${root}`, rawName: realRaw };
    }
    return null;
  }

  return { root, rawName };
}

function cleanDomain(raw, progName = "", opts = {}) {
  if (!raw || typeof raw !== "string") return null;
  const { preserveSubdomain = false, allowTenantSaas = true } = opts || {};
  let s = raw.trim();
  s = s.replace(/\[.*?\]\((.*?)\)/g, "$1");
  s = s.replace(/\s*\(.*?\)\s*/g, "").trim();
  if (/\s/.test(s)) return null;

  s = s.replace(/^[a-z]+:\/\//i, "");
  s = s.split("/")[0].split("?")[0].split("#")[0].split(":")[0];
  if (!s || s.includes("@")) return null;

  const isWildcard = s.startsWith("*.") || s.startsWith("*");
  s = s.replace(/^\*\.?/, "").replace(/\*+/g, "").toLowerCase().trim();
  if (/[^\x00-\x7F]/.test(s)) {
    try { s = new URL(`http://${s}`).hostname.toLowerCase(); } catch (_) {}
  }

  if (/^[\d.]+$/.test(s)) return null;
  if (!s.includes(".") || s.endsWith(".") || s.startsWith(".")) return null;

  const parts = s.split(".");
  if (parts.length < 2) return null;
  for (const part of parts) {
    if (!part || part.length > 63) return null;
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(part)) return null;
  }

  const tld = parts[parts.length - 1];
  if (tld === "android" || tld === "ios" || tld === "ipa") return null;
  if (parts.length >= 3 && (parts[0] === "com" || parts[0] === "org")) {
    return null;
  }
  if (!VALID_TLDS.has(tld) && !tld.startsWith("xn--")) return null;
  if (MULTI_PART_TLDS.has(s)) return null;

  const parsed = getRootDomainAndOrg(s);
  if (!parsed || !parsed.root) return null;
  const root = parsed.root.toLowerCase().trim();
  if (PLACEHOLDER_SUBDOMAIN_LABELS.has(parts[0])) return null;

  const matchedShared = findMatchingSuffix(s, SHARED_INFRASTRUCTURE_ROOTS);
  if (matchedShared) {
    // Allow single-vendor ownership (e.g. Okta owning okta.com, GitHub owning github.com)
    if (PLATFORM_VENDOR_MAP[matchedShared] && isAllowedVendorDomain(matchedShared, progName)) {
      const outVendor = preserveSubdomain ? s : matchedShared;
      return isWildcard ? `*.${outVendor}` : outVendor;
    }
    // For multi-tenant SaaS roots, keep ONLY the concrete tenant host (never the bare/wildcard root)
    const matchedTenant = findMatchingSuffix(s, TENANT_SAAS_ROOTS);
    if (allowTenantSaas && matchedTenant && !isWildcard && s !== matchedTenant) {
      const rootDepth = matchedTenant.split(".").length;
      if (parts.length > rootDepth) {
        const tenantLabel = parts[parts.length - rootDepth - 1];
        if (
          !PLACEHOLDER_SUBDOMAIN_LABELS.has(tenantLabel) &&
          !(PLATFORM_VENDOR_MAP[matchedTenant] && GENERIC_TENANT_SUBDOMAINS.has(tenantLabel))
        ) {
          return preserveSubdomain ? s : parts.slice(-(rootDepth + 1)).join(".");
        }
      }
    }
    return null;
  }
  if (!isAllowedVendorDomain(root, progName)) return null;

  const out = preserveSubdomain ? s : root;
  return isWildcard ? `*.${out}` : out;
}

function isHostBlockedForProgram(candidateHost, progName) {
  if (!candidateHost) return true;
  const cleanHost = String(candidateHost).toLowerCase().trim();
  if (!cleanHost || !cleanHost.includes(".")) return true;
  if (findMatchingSuffix(cleanHost, PLATFORM_HOSTS)) return true;

  const matchedShared = findMatchingSuffix(cleanHost, SHARED_INFRASTRUCTURE_ROOTS);
  if (!matchedShared) return false;

  if (PLATFORM_VENDOR_MAP[matchedShared] && isAllowedVendorDomain(matchedShared, progName)) {
    return false;
  }

  const matchedTenant = findMatchingSuffix(cleanHost, TENANT_SAAS_ROOTS);
  if (matchedTenant && cleanHost !== matchedTenant) {
    const parts = cleanHost.split(".");
    const rootDepth = matchedTenant.split(".").length;
    if (parts.length > rootDepth) {
      const tenantLabel = parts[parts.length - rootDepth - 1];
      if (
        !PLACEHOLDER_SUBDOMAIN_LABELS.has(tenantLabel) &&
        !(PLATFORM_VENDOR_MAP[matchedTenant] && GENERIC_TENANT_SUBDOMAINS.has(tenantLabel))
      ) {
        return false;
      }
    }
  }
  return true;
}

function matchDomainAgainstPrograms(host, programs) {
  if (!host || !programs || programs.length === 0) return null;
  const cleanHost = String(host).toLowerCase().trim();
  if (!cleanHost || !cleanHost.includes(".")) return null;

  // Pass 1: Explicit program scope domains across all programs
  for (const prog of programs) {
    if (!prog || prog.platform === "Target Asset" || prog.isTargetAsset) continue;
    if (!Array.isArray(prog.domains)) continue;

    for (const d of prog.domains) {
      const cleanD = String(d || "").toLowerCase().trim();
      if (!cleanD) continue;
      if (cleanD.startsWith("*.")) {
        const root = cleanD.slice(2);
        if (!root || isHostBlockedForProgram(root, prog.name)) continue;
        if (TENANT_SAAS_ROOTS.has(root) && !isAllowedVendorDomain(root, prog.name)) continue;
        if (cleanHost === root || cleanHost.endsWith("." + root)) {
          return prog;
        }
      } else {
        if (isHostBlockedForProgram(cleanD, prog.name)) continue;
        if (cleanHost === cleanD || cleanHost.endsWith("." + cleanD)) {
          return prog;
        }
      }
    }
  }

  // Pass 2: Self-hosted program policy URL fallback (never for shared hosting / third-party portals)
  for (const prog of programs) {
    if (!prog || prog.platform === "Target Asset" || prog.isTargetAsset) continue;
    if (prog.isSelfHosted || prog.platform === "Self-Hosted") {
      try {
        const uHost = new URL(prog.url).hostname.replace(/^www\./, "").toLowerCase();
        if (uHost && !isHostBlockedForProgram(uHost, prog.name)) {
          if (cleanHost === uHost || cleanHost.endsWith("." + uHost)) {
            return prog;
          }
        }
      } catch (_) {}
    }
  }
  return null;
}

function detectCountry(url, domains = [], hintCode = "") {
  if (hintCode) {
    const hinted = countryFromCode(hintCode);
    if (hinted && hinted.code !== "GL") return hinted;
  }
  const getHostCountry = (item) => {
    if (!item || String(item).toLowerCase().startsWith("mailto:")) return null;
    let host = "";
    try { host = new URL(item).hostname.toLowerCase(); } catch (_) { host = String(item).toLowerCase().replace(/^\*\.?/, "").split("/")[0]; }
    if (!host || PLATFORM_HOSTS.has(host.replace(/^www\./, ""))) return null;
    const parts = host.split(".").filter(Boolean);
    if (parts.length >= 2) {
      const tld2 = parts.slice(-2).join(".");
      const tld1 = parts.slice(-1)[0];
      if (TLD_COUNTRY_MAP[tld2]) return TLD_COUNTRY_MAP[tld2];
      if (TLD_COUNTRY_MAP[tld1]) return TLD_COUNTRY_MAP[tld1];
    }
    return null;
  };

  try {
    const domList = Array.isArray(domains) ? domains : [];
    const urlCountry = getHostCountry(url);
    const distinctCountries = new Map();
    const counts = new Map();
    let genericCount = 0;

    for (let i = 0; i < domList.length; i++) {
      const c = getHostCountry(domList[i]);
      if (!c) {
        genericCount++;
      } else {
        distinctCountries.set(c.code, c);
        counts.set(c.code, (counts.get(c.code) || 0) + 1);
      }
    }

    const totalCcDomains = Array.from(counts.values()).reduce((a, b) => a + b, 0);

    if (distinctCountries.size >= 3 && !distinctCountries.has("GOV") && (!urlCountry || urlCountry.code !== "GOV")) {
      return { code: "GL", flag: "🌐", name: "Global / US" };
    }

    if (urlCountry) return urlCountry;

    if (((genericCount >= 3 && totalCcDomains <= 1) || (genericCount >= 4 && genericCount > totalCcDomains * 3)) && !distinctCountries.has("GOV")) {
      return { code: "GL", flag: "🌐", name: "Global / US" };
    }

    if (distinctCountries.size > 0) {
      if (distinctCountries.has("GOV")) return distinctCountries.get("GOV");
      const firstDomCountry = domList.length > 0 ? getHostCountry(domList[0]) : null;
      if (firstDomCountry && counts.size === 1) return firstDomCountry;

      let bestCode = null;
      let bestCnt = 0;
      for (const [code, cnt] of counts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestCode = code;
        }
      }
      if (bestCode) return distinctCountries.get(bestCode);
    }
  } catch (_) {}
  return { code: "GL", flag: "🌐", name: "Global / US" };
}

const TECH_TLDS = new Set([
  "io", "ai", "dev", "app", "cloud", "tech", "sh", "gg", "so", "software",
  "systems", "network", "digital", "codes", "computer", "domains", "page", "build", "tools", "engineering"
]);
const WEB3_FIN_TLDS = new Set([
  "xyz", "eth", "crypto", "finance", "financial", "exchange", "money", "bank",
  "fi", "fund", "capital", "trading", "broker", "insurance", "insure", "pay", "onion"
]);
const ORG_NET_TLDS = new Set([
  "org", "net", "info", "biz", "coop", "museum", "aero", "foundation", "community", "ngo", "ong", "international"
]);

function extractDomainTypes(url, domains = []) {
  const types = new Set();
  const list = [url, ...(Array.isArray(domains) ? domains : [])];
  for (const raw of list) {
    if (!raw || typeof raw !== "string") continue;
    let s = raw.trim().toLowerCase();
    if (s.startsWith("mailto:")) continue;
    if (s.startsWith("*.") || s.startsWith("*")) types.add("wildcard");
    s = s.replace(/^[a-z]+:\/\//i, "").replace(/^\*\.?/, "").split("/")[0].split(":")[0];
    if (!s || !s.includes(".")) continue;
    const parts = s.split(".").filter(Boolean);
    if (parts.length < 2) continue;
    const tld = parts[parts.length - 1];
    const tld2 = parts.slice(-2).join(".");
    if (PLATFORM_HOSTS.has(s.replace(/^www\./, ""))) continue;

    if (parts.some(p => p.startsWith("xn--"))) types.add("idn");
    if (isGovernmentDomain(s)) types.add("gov");
    if (isAcademicDomain(s)) types.add("edu");
    if (TLD_COUNTRY_MAP[tld2] || TLD_COUNTRY_MAP[tld]) {
      const c = TLD_COUNTRY_MAP[tld2] || TLD_COUNTRY_MAP[tld];
      if (c && c.code !== "GOV" && c.code !== "EDU") types.add("cctld");
    }
    if (tld === "com" || tld2.startsWith("com.") || tld2.startsWith("co.")) types.add("com");
    if (ORG_NET_TLDS.has(tld) || /^org\.[a-z]{2}$/.test(tld2) || /^net\.[a-z]{2}$/.test(tld2)) types.add("org");
    if (TECH_TLDS.has(tld)) types.add("tech");
    if (WEB3_FIN_TLDS.has(tld)) types.add("web3");

    const parsed = getRootDomainAndOrg(s);
    if (parsed && parsed.root && TENANT_SAAS_ROOTS.has(parsed.root) && s !== parsed.root) {
      types.add("saas");
    }
  }
  return Array.from(types);
}

function extractProgramTags(name, url, platform, domains, extra = {}) {
  const tags = new Set();
  const text = `${name || ""} ${url || ""} ${platform || ""} ${(domains || []).join(" ")} ${extra.swagDetails || ""}`.toLowerCase();

  if (extra.isSelfHosted || platform === "Self-Hosted") tags.add("self-hosted");
  if (extra.hasBounty) tags.add("bounty");
  if (extra.hasSwag) tags.add("swag");
  if (extra.isPrivate) tags.add("private");
  if (extra.hasSafeHarbor) tags.add("safe-harbor");
  if (extra.hasHallOfFame) tags.add("hall-of-fame");
  if (extra.hasSecurityTxt) tags.add("security.txt");
  if (extra.isGov || isGovernmentDomain(url, domains)) {
    tags.add("gov");
    tags.add("government");
  }
  if (isAcademicDomain(url, domains)) {
    tags.add("edu");
    tags.add("academic");
  }
  for (const dt of extractDomainTypes(url, domains)) {
    tags.add(`domain-${dt}`);
  }
  if (extra.country) {
    tags.add(extra.country.code.toLowerCase());
    tags.add(extra.country.name.toLowerCase());
  }

  if (text.includes("api") || text.includes("rest") || text.includes("graphql")) tags.add("api");
  if (text.includes("crypto") || text.includes("web3") || text.includes("token") || text.includes("blockchain") || text.includes("contract") || text.includes("wallet") || text.includes("defi")) tags.add("crypto");
  if (text.includes("mobile") || text.includes("android") || text.includes("ios") || text.includes("apk")) tags.add("mobile");
  if (text.includes("cloud") || text.includes("aws") || text.includes("azure") || text.includes("gcp")) tags.add("cloud");
  if (text.includes("finance") || text.includes("bank") || text.includes("pay") || text.includes("fintech")) tags.add("fintech");
  if (text.includes("shop") || text.includes("store") || text.includes("ecommerce") || text.includes("retail")) tags.add("ecommerce");

  return Array.from(tags);
}

const FEED_SOURCES = {
  diodb: "https://raw.githubusercontent.com/disclose/diodb/master/program-list.json",
  hackerone: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/hackerone_data.json",
  projectdiscovery: "https://raw.githubusercontent.com/projectdiscovery/public-bugbounty-programs/main/dist/data.json",
  intigriti: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/intigriti_data.json",
  yeswehack: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/yeswehack_data.json",
  bugcrowd: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/bugcrowd_data.json",
  wildcards: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/wildcards.txt",
  domains: "https://raw.githubusercontent.com/arkadiyt/bounty-targets-data/master/data/domains.txt",
  lissyPlatform: "https://raw.githubusercontent.com/Lissy93/bug-bounties/main/platform-programs.yml",
  lissyIndependent: "https://raw.githubusercontent.com/Lissy93/bug-bounties/main/independent-programs.yml",
  safeHarbourAll: "https://raw.githubusercontent.com/trickest/safe-harbour/main/all.csv",
  hackYourGov: "https://raw.githubusercontent.com/cablej/hack-your-government/master/README.md",
  immunefiApi: "https://immunefi.com/public-api/bounties.json",
  cantinaApi: "https://cantina.xyz/api/v0/bounties",
  intigritiApi: "https://app.intigriti.com/api/core/public/programs",
  yeswehackApi: "https://api.yeswehack.com/programs",
  standoff365Api: "https://api.standoff365.com/api/bug-bounty/program",
  hackenproofSitemap: "https://hackenproof.com/sitemap.xml"
};

const LOCAL_FEED_DIRS = [
  "/tmp/bounty-data",
  "/tmp/bounty-data/data",
  "/tmp/bounty-data/diodb",
  "/tmp/bounty-data/projectdiscovery/dist",
  "/tmp/bounty-data/lissy93",
  "/tmp/bounty-data/safe-harbour",
  "/tmp/bounty-data/hack-your-gov",
  "/tmp/bounty-targets-data/data"
];

function ensureLocalFeedCache() {
  if (typeof require === "undefined") return;
  try {
    const fs = require("fs");
    const { execSync } = require("child_process");
    const cloneIfMissing = (checkFile, repoUrl, destDir) => {
      if (!fs.existsSync(checkFile)) {
        execSync(`git clone --depth 1 ${repoUrl} ${destDir}`, {
          stdio: "ignore",
          timeout: 30000
        });
      }
    };
    cloneIfMissing("/tmp/bounty-data/data/hackerone_data.json", "https://github.com/arkadiyt/bounty-targets-data.git", "/tmp/bounty-data");
    cloneIfMissing("/tmp/bounty-data/diodb/program-list.json", "https://github.com/disclose/diodb.git", "/tmp/bounty-data/diodb");
    cloneIfMissing("/tmp/bounty-data/projectdiscovery/dist/data.json", "https://github.com/projectdiscovery/public-bugbounty-programs.git", "/tmp/bounty-data/projectdiscovery");
    cloneIfMissing("/tmp/bounty-data/lissy93/platform-programs.yml", "https://github.com/Lissy93/bug-bounties.git", "/tmp/bounty-data/lissy93");
    cloneIfMissing("/tmp/bounty-data/safe-harbour/all.csv", "https://github.com/trickest/safe-harbour.git", "/tmp/bounty-data/safe-harbour");
    cloneIfMissing("/tmp/bounty-data/hack-your-gov/README.md", "https://github.com/cablej/hack-your-government.git", "/tmp/bounty-data/hack-your-gov");
  } catch (_) {}
}

async function fetchLiveFeedText(filename, url, timeoutMs = 20000) {
  if (typeof require !== "undefined" && filename) {
    try {
      const fs = require("fs");
      const path = require("path");
      for (const d of LOCAL_FEED_DIRS) {
        const fullP = path.join(d, filename);
        if (fs.existsSync(fullP)) {
          return fs.readFileSync(fullP, "utf8");
        }
      }
    } catch (_) {}
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const sep = url.includes("?") ? "&" : "?";
    const dynamicUrl = `${url}${sep}_cb=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(dynamicUrl, {
        signal: controller.signal,
        cache: "no-cache",
        headers: { "User-Agent": "BountyRadar-Pro/2.0" }
      });
      if (!res.ok) {
        clearTimeout(timer);
        continue;
      }
      const txt = await res.text();
      clearTimeout(timer);
      return txt;
    } catch (_) {
      clearTimeout(timer);
    }
  }
  return "";
}

async function fetchLiveFeedJson(filename, url, timeoutMs = 20000) {
  const text = await fetchLiveFeedText(filename, url, timeoutMs);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

async function fetchLiveFeed(url, timeoutMs = 20000) {
  const sep = url.includes("?") ? "&" : "?";
  const dynamicUrl = `${url}${sep}_cb=${Date.now()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(dynamicUrl, {
      signal: controller.signal,
      cache: "no-cache",
      headers: { "User-Agent": "BountyRadar-Pro/2.0" }
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

function isTruthyFlag(v) {
  if (v === true) return true;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    return s === "yes" || s === "true" || s === "1" || s === "partial";
  }
  return false;
}

async function fetchDiscloseIO() {
  try {
    const list = await fetchLiveFeedJson("program-list.json", FEED_SOURCES.diodb);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      if (String(p.policy_url_status || "").toLowerCase() === "dead") return null;
      const rawUrl = p.policy_url || p.securitytxt_url || p.contact_url || "";
      const normUrl = normalizeUrl(rawUrl);
      if (!normUrl) return null;
      const progName = p.program_name || "";
      if (isInheritedSaasPolicy(normUrl, progName)) return null;
      const plat = detectPlatform(normUrl);
      const rawOffer = String(p.offers_bounty || "").trim().toLowerCase();
      const offersBounty = isTruthyFlag(p.offers_bounty);
      const bountyExplicitlyNo = rawOffer === "no";
      const bountyAuthoritative = rawOffer === "yes" || rawOffer === "no" || rawOffer === "partial";
      const hasSwag = isTruthyFlag(p.offers_swag);
      const pd = String(p.public_disclosure || "").toLowerCase();
      const isPrivate = pd === "nda" || pd === "no" || pd === "discretionary" ||
        (p.program_name || "").toLowerCase().includes("private") ||
        (normUrl || "").toLowerCase().includes("private");
      const hasSafeHarbor = ["full", "partial", "yes"].includes(String(p.safe_harbor || "").toLowerCase());
      const hallOfFameUrl = (typeof p.hall_of_fame === "string" && p.hall_of_fame.startsWith("http")) ? p.hall_of_fame.trim() : "";
      const hasHallOfFame = Boolean(hallOfFameUrl || p.hall_of_fame === true);
      const hasSecurityTxt = Boolean(p.securitytxt_url);
      const domains = [];

      for (const candidateUrl of [normUrl, p.securitytxt_url]) {
        if (!candidateUrl || String(candidateUrl).startsWith("mailto:")) continue;
        try {
          const host = new URL(candidateUrl).hostname;
          if (!PLATFORM_HOSTS.has(host.replace(/^www\./, "").toLowerCase())) {
            const c = cleanDomain(host, progName, { allowTenantSaas: false });
            if (c && !domains.includes(c)) domains.push(c);
          }
        } catch (_) {}
      }

      const isGov = isGovernmentDomain(normUrl, domains);
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.program_name, normUrl, plat, domains, {
        isSelfHosted: plat === "Self-Hosted",
        hasBounty: offersBounty,
        hasSwag,
        isPrivate,
        hasSafeHarbor,
        hasHallOfFame,
        hasSecurityTxt,
        isGov,
        country
      });

      return {
        id: normUrl || p.program_name,
        name: p.program_name || "Unknown Program",
        url: normUrl,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty: offersBounty,
        bountyAuthoritative,
        bountyExplicitlyNo,
        hasSwag,
        isPrivate,
        hasSafeHarbor,
        hasHallOfFame,
        hallOfFameUrl: hallOfFameUrl || undefined,
        hasSecurityTxt,
        isGov,
        country,
        tags,
        maxReward: null,
        domains,
        favicon: getFavicon(normUrl)
      };
    }).filter(Boolean);
  } catch (err) {
    console.warn("Failed to fetch Disclose.io feed:", err);
    return [];
  }
}

async function fetchHackerOne() {
  try {
    const list = await fetchLiveFeedJson("hackerone_data.json", FEED_SOURCES.hackerone);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const handle = p.handle || "";
      const normUrl = normalizeUrl(p.url || (handle ? `https://hackerone.com/${handle}` : ""));
      const progName = p.name || handle;
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidH1Types = new Set([
          "APPLE_STORE_APP_ID", "GOOGLE_PLAY_APP_ID", "OTHER_APK", "OTHER_IPA",
          "TESTFLIGHT", "WINDOWS_APP_STORE_APP_ID", "DOWNLOADABLE_EXECUTABLES",
          "CIDR", "IP_ADDRESS", "HARDWARE", "SMART_CONTRACT", "AI_MODEL", "SOURCE_CODE"
        ]);
        for (const t of p.targets.in_scope) {
          if (t.asset_type && invalidH1Types.has(t.asset_type)) continue;
          const c = cleanDomain(t.asset_identifier, progName);
          if (c && !domains.includes(c)) domains.push(c);
        }
      }
      const isPrivate = (p.name || "").toLowerCase().includes("private") ||
        (handle || "").toLowerCase().includes("private") ||
        normUrl.toLowerCase().includes("private");
      const hasBounty = Boolean(p.offers_bounties);
      const hasSwag = Boolean(p.offers_swag);
      const hasHallOfFame = Boolean(p.offers_thanks || (!hasBounty && !hasSwag));
      const isGov = isGovernmentDomain(normUrl, domains);
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name || handle, normUrl, "HackerOne", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag,
        isPrivate,
        hasHallOfFame,
        isGov,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name || handle,
        url: normUrl,
        platform: "HackerOne",
        isSelfHosted: false,
        hasBounty,
        bountyAuthoritative: true,
        bountyExplicitlyNo: !hasBounty,
        hasSwag,
        isPrivate,
        hasHallOfFame,
        isGov,
        country,
        tags,
        maxReward: null,
        domains: domains.slice(0, 150),
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch HackerOne feed:", err);
    return [];
  }
}

async function fetchProjectDiscovery() {
  try {
    const json = await fetchLiveFeedJson("data.json", FEED_SOURCES.projectdiscovery);
    const list = Array.isArray(json && json.programs) ? json.programs : [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url);
      const plat = detectPlatform(normUrl);
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const hasBounty = Boolean(p.bounty);
      const hasSwag = Boolean(p.swag);
      const progName = p.name || "";
      const domains = [];
      if (Array.isArray(p.domains)) {
        for (const d of p.domains) {
          const c = cleanDomain(d, progName);
          if (c && !domains.includes(c)) domains.push(c);
        }
      }
      const isGov = isGovernmentDomain(normUrl, domains);
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, plat, domains, {
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        hasSwag,
        isPrivate,
        isGov,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name || "Unknown Program",
        url: normUrl,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        bountyExplicitlyNo: p.bounty === false,
        hasSwag,
        isPrivate,
        isGov,
        country,
        tags,
        maxReward: null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch ProjectDiscovery feed:", err);
    return [];
  }
}

async function fetchIntigriti() {
  const out = [];
  try {
    const list = await fetchLiveFeedJson("intigriti_data.json", FEED_SOURCES.intigriti);
    if (Array.isArray(list)) {
      for (const p of list) {
        const normUrl = normalizeUrl(p.url);
        const progName = p.name || "";
        const domains = [];
        if (p.targets && Array.isArray(p.targets.in_scope)) {
          const invalidIntiTypes = new Set(["ios", "android", "device", "iprange"]);
          for (const t of p.targets.in_scope) {
            if (t.type && invalidIntiTypes.has(String(t.type).toLowerCase())) continue;
            if (t.endpoint && t.endpoint !== "all") {
              const c = cleanDomain(t.endpoint, progName);
              if (c && !domains.includes(c)) domains.push(c);
            }
          }
        }
        const maxVal = p.max_bounty?.value;
        const hasBounty = typeof maxVal === "number" && maxVal > 0;
        const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
        const isGov = isGovernmentDomain(normUrl, domains);
        const country = detectCountry(normUrl, domains);
        const tags = extractProgramTags(p.name, normUrl, "Intigriti", domains, {
          isSelfHosted: false,
          hasBounty,
          hasSwag: false,
          isPrivate,
          isGov,
          country
        });

        out.push({
          id: normUrl || p.name,
          name: p.name,
          url: normUrl,
          platform: "Intigriti",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag: false,
          isPrivate,
          isGov,
          country,
          tags,
          maxReward: hasBounty ? `${maxVal} ${p.max_bounty?.currency || "EUR"}` : null,
          domains,
          favicon: getFavicon(normUrl)
        });
      }
    }
  } catch (_) {}

  try {
    const live = await fetchLiveFeedJson(null, FEED_SOURCES.intigritiApi, 12000);
    if (Array.isArray(live)) {
      for (const p of live) {
        if (!p || p.status !== 3 || !p.companyHandle || !p.handle) continue;
        const normUrl = `https://www.intigriti.com/programs/${p.companyHandle}/${p.handle}/detail`;
        const maxVal = p.maxBounty?.value || 0;
        const hasBounty = typeof maxVal === "number" && maxVal > 0;
        const desc = (p.description || "").toLowerCase();
        const hasSwag = desc.includes("swag") || desc.includes("t-shirt");
        const hasHallOfFame = desc.includes("hall of fame") || desc.includes("acknowledg");
        const country = detectCountry(normUrl, []);
        const name = p.name || p.companyName;
        out.push({
          id: normUrl,
          name,
          url: normUrl,
          platform: "Intigriti",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag,
          hasHallOfFame,
          isPrivate: p.confidentialityLevel !== 2,
          country,
          tags: extractProgramTags(name, normUrl, "Intigriti", [], { hasBounty, hasSwag, hasHallOfFame, country }),
          maxReward: hasBounty ? `${maxVal} ${p.maxBounty?.currency || "EUR"}` : null,
          domains: [],
          favicon: getFavicon(normUrl)
        });
      }
    }
  } catch (_) {}

  return out;
}

async function fetchBugcrowd() {
  try {
    const list = await fetchLiveFeedJson("bugcrowd_data.json", FEED_SOURCES.bugcrowd);
    if (!Array.isArray(list)) return [];

    return list.map((p) => {
      const normUrl = normalizeUrl(p.url);
      const progName = p.name || "";
      const domains = [];
      if (p.targets && Array.isArray(p.targets.in_scope)) {
        const invalidBcTypes = new Set(["ios", "android", "hardware", "network", "ip_address", "iot"]);
        for (const t of p.targets.in_scope) {
          if (t.type && invalidBcTypes.has(String(t.type).toLowerCase())) continue;
          if (t.category && invalidBcTypes.has(String(t.category).toLowerCase())) continue;
          const target = t.target || t.uri || "";
          const c = cleanDomain(target, progName);
          if (c && !domains.includes(c)) domains.push(c);
        }
      }
      const hasBounty = typeof p.max_payout === "number" && p.max_payout > 0;
      const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
      const isGov = isGovernmentDomain(normUrl, domains);
      const country = detectCountry(normUrl, domains);
      const tags = extractProgramTags(p.name, normUrl, "Bugcrowd", domains, {
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        isPrivate,
        isGov,
        country
      });

      return {
        id: normUrl || p.name,
        name: p.name?.trim(),
        url: normUrl,
        platform: "Bugcrowd",
        isSelfHosted: false,
        hasBounty,
        bountyAuthoritative: true,
        bountyExplicitlyNo: !hasBounty,
        hasSwag: false,
        isPrivate,
        isGov,
        country,
        tags,
        maxReward: hasBounty ? `$${p.max_payout}` : null,
        domains,
        favicon: getFavicon(normUrl)
      };
    });
  } catch (err) {
    console.warn("Failed to fetch Bugcrowd feed:", err);
    return [];
  }
}

async function fetchYesWeHack() {
  const out = [];
  try {
    const list = await fetchLiveFeedJson("yeswehack_data.json", FEED_SOURCES.yeswehack);
    if (Array.isArray(list)) {
      for (const p of list) {
        const normUrl = normalizeUrl(p.url || `https://yeswehack.com/programs/${p.id}`);
        const progName = p.name || "";
        const domains = [];
        if (p.targets && Array.isArray(p.targets.in_scope)) {
          const invalidYwhTypes = new Set(["mobile-application-ios", "mobile-application-android", "mobile-application", "challenge"]);
          for (const t of p.targets.in_scope) {
            if (t.type && invalidYwhTypes.has(String(t.type).toLowerCase())) continue;
            const c = cleanDomain(t.target, progName);
            if (c && !domains.includes(c)) domains.push(c);
          }
        }
        const hasBounty = typeof p.max_bounty === "number" && p.max_bounty > 0;
        const hasSwag = Boolean(p.gift);
        const hasHallOfFame = Boolean(p.hall_of_fame);
        const isPrivate = (p.name || "").toLowerCase().includes("private") || normUrl.toLowerCase().includes("private");
        const isGov = isGovernmentDomain(normUrl, domains);
        const country = detectCountry(normUrl, domains, p.country || "");
        const tags = extractProgramTags(p.name, normUrl, "YesWeHack", domains, {
          isSelfHosted: false,
          hasBounty,
          hasSwag,
          hasHallOfFame,
          isPrivate,
          isGov,
          country
        });

        out.push({
          id: normUrl || p.name,
          name: p.name,
          url: normUrl,
          platform: "YesWeHack",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag,
          hasHallOfFame,
          isPrivate,
          isGov,
          country,
          tags,
          maxReward: hasBounty ? `€${p.max_bounty}` : null,
          domains,
          favicon: getFavicon(normUrl)
        });
      }
    }
  } catch (_) {}

  try {
    const page1 = await fetchLiveFeedJson(null, `${FEED_SOURCES.yeswehackApi}?page=1&resultsPerPage=50`, 10000);
    if (page1 && Array.isArray(page1.items)) {
      const items = [...page1.items];
      const nbPages = Math.min(5, page1.pagination?.nb_pages || 1);
      for (let pNum = 2; pNum <= nbPages; pNum++) {
        const nextP = await fetchLiveFeedJson(null, `${FEED_SOURCES.yeswehackApi}?page=${pNum}&resultsPerPage=50`, 8000);
        if (nextP && Array.isArray(nextP.items)) items.push(...nextP.items);
      }
      for (const raw of items) {
        if (!raw || !raw.slug || raw.disabled || raw.archived) continue;
        const normUrl = `https://yeswehack.com/programs/${raw.slug}`;
        const hasBounty = Boolean(raw.bounty) || (raw.bounty_reward_max > 0);
        const hasSwag = Boolean(raw.gift);
        const hasHallOfFame = Boolean(raw.hall_of_fame);
        const country = detectCountry(normUrl, [], raw.country || "");
        const name = raw.title || raw.slug;
        out.push({
          id: normUrl,
          name,
          url: normUrl,
          platform: "YesWeHack",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag,
          hasHallOfFame,
          isPrivate: !raw.public,
          country,
          tags: extractProgramTags(name, normUrl, "YesWeHack", [], { hasBounty, hasSwag, hasHallOfFame, country }),
          maxReward: raw.bounty_reward_max > 0 ? `€${raw.bounty_reward_max}` : null,
          domains: [],
          favicon: getFavicon(normUrl)
        });
      }
    }
  } catch (_) {}

  return out;
}

async function fetchImmunefiLive() {
  try {
    const list = await fetchLiveFeedJson(null, FEED_SOURCES.immunefiApi, 15000);
    if (!Array.isArray(list)) return [];
    return list
      .filter(p => p && !p.isPaused && p.project)
      .map(p => {
        const slug = p.slug || p.id;
        const url = slug ? `https://immunefi.com/bug-bounty/${slug}/information/` : "https://immunefi.com/explore/";
        const name = p.project || slug;
        const domains = [];
        if (p.websiteUrl) {
          const c = cleanDomain(p.websiteUrl, name);
          if (c) domains.push(c);
        }
        if (Array.isArray(p.assets)) {
          for (const a of p.assets) {
            if (!a || !a.url) continue;
            let assetHost = "";
            try { assetHost = new URL(a.url).hostname.replace(/^www\./, "").toLowerCase(); } catch (_) {}
            if (assetHost && (BLOCK_EXPLORER_HOSTS.has(assetHost) || findMatchingSuffix(assetHost, BLOCK_EXPLORER_HOSTS) || findMatchingSuffix(assetHost, SHARED_INFRASTRUCTURE_ROOTS))) {
              continue;
            }
            if (!a.url.includes("etherscan.io") && !a.url.includes("github.com")) {
              const c = cleanDomain(a.url, name);
              if (c && !domains.includes(c)) domains.push(c);
            }
          }
        }
        const maxBounty = typeof p.maxBounty === "number" ? p.maxBounty : 0;
        const hasBounty = maxBounty > 0;
        const country = detectCountry(url, domains);
        return {
          id: url,
          name,
          url,
          platform: "Immunefi",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag: false,
          hasSafeHarbor: Boolean(p.immunefiStandard),
          isPrivate: Boolean(p.inviteOnly),
          country,
          tags: extractProgramTags(name, url, "Immunefi", domains, { hasBounty, hasSafeHarbor: true, country }).concat(["crypto"]),
          maxReward: hasBounty ? `$${maxBounty}` : null,
          domains: domains.slice(0, 80),
          favicon: getFavicon(url)
        };
      });
  } catch (_) {
    return [];
  }
}

async function fetchCantinaLive() {
  try {
    const list = await fetchLiveFeedJson(null, FEED_SOURCES.cantinaApi, 12000);
    if (!Array.isArray(list)) return [];
    return list
      .filter(c => c && c.status === "live")
      .map(c => {
        const url = c.url || `https://cantina.xyz/bounties/${c.id}`;
        const name = c.name || c.company?.name || "Cantina Program";
        const domains = [];
        if (c.company?.website) {
          const cd = cleanDomain(c.company.website, name);
          if (cd) domains.push(cd);
        }
        const pot = typeof c.totalRewardPot === "number" ? c.totalRewardPot : 0;
        const hasBounty = pot > 0 || String(c.kind || "").toLowerCase().includes("bounty");
        const cur = c.currencyCode || "USDC";
        const country = detectCountry(url, domains);
        return {
          id: url,
          name,
          url,
          platform: "Cantina",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          hasSwag: false,
          hasSafeHarbor: true,
          isPrivate: c.kind === "private_bounty",
          country,
          tags: extractProgramTags(name, url, "Cantina", domains, { hasBounty, hasSafeHarbor: true, country }).concat(["crypto"]),
          maxReward: pot > 0 ? `${pot} ${cur}` : null,
          domains,
          favicon: getFavicon(url)
        };
      });
  } catch (_) {
    return [];
  }
}

async function fetchStandoff365Live() {
  try {
    const first = await fetchLiveFeedJson(null, `${FEED_SOURCES.standoff365Api}?page=1`, 10000);
    if (!first || !Array.isArray(first.items)) return [];
    const items = [...first.items];
    const totalPages = Math.min(25, first.total || 1);
    const pages = [];
    for (let p = 2; p <= totalPages; p++) pages.push(p);

    await Promise.all(pages.map(async (pNum) => {
      try {
        const d = await fetchLiveFeedJson(null, `${FEED_SOURCES.standoff365Api}?page=${pNum}`, 8000);
        if (d && Array.isArray(d.items)) items.push(...d.items);
      } catch (_) {}
    }));

    return items
      .filter(item => item && !item.archivedAt && !item.finished && item.slug)
      .map(item => {
        const url = `https://bugbounty.standoff365.com/programs/${item.slug}`;
        const name = item.name || item.vendorName || item.slug;
        const hasBounty = item.rewardKind === "money" || item.rewardKind === "cash";
        const desc = `${item.shortDescription || ""} ${item.description || ""}`.toLowerCase();
        const hasHallOfFame = desc.includes("зал славы") || desc.includes("hall of fame") || !hasBounty;
        const hasSwag = desc.includes("мерч") || desc.includes("swag");
        const country = countryFromCode("RU");
        return {
          id: url,
          name,
          url,
          platform: "Standoff365",
          isSelfHosted: false,
          hasBounty,
          bountyAuthoritative: true,
          bountyExplicitlyNo: !hasBounty,
          hasSwag,
          hasHallOfFame,
          hasSafeHarbor: true,
          isPrivate: item.visibility !== "public",
          country,
          tags: extractProgramTags(name, url, "Standoff365", [], { hasBounty, hasSwag, hasHallOfFame, country }),
          maxReward: null,
          domains: [],
          favicon: getFavicon(url)
        };
      });
  } catch (_) {
    return [];
  }
}

async function fetchHackenProofLive() {
  try {
    const xml = await fetchLiveFeedText(null, FEED_SOURCES.hackenproofSitemap, 12000);
    if (!xml) return [];
    const urls = Array.from(new Set(xml.match(/https:\/\/hackenproof\.com\/programs\/[a-zA-Z0-9_-]+/g) || []));
    return urls.map(u => {
      const slug = u.split("/programs/")[1] || "";
      const name = slug.split("-").filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
      if (!name || name.length < 2) return null;
      const hasBounty = !/\bvdp\b|disclosure/i.test(slug);
      return {
        id: u,
        name,
        url: u,
        platform: "HackenProof",
        isSelfHosted: false,
        hasBounty,
        hasSwag: false,
        hasSafeHarbor: true,
        isPrivate: false,
        country: { code: "GL", flag: "🌐", name: "Global / US" },
        tags: hasBounty ? ["bounty", "crypto", "safe-harbor"] : ["crypto", "safe-harbor"],
        maxReward: null,
        domains: [],
        favicon: getFavicon(u)
      };
    }).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function parseLissyYamlSimple(yamlText) {
  if (!yamlText) return [];
  const items = [];
  const lines = yamlText.split(/\r?\n/);
  let current = null;
  let currentKey = null;
  let inBlock = false;
  let blockIndent = 0;

  const unq = (s) => {
    const t = s.trim();
    if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) return t.slice(1, -1);
    return t;
  };

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith("#")) continue;
    const indent = rawLine.search(/\S/);
    const trimmed = rawLine.trim();
    if (inBlock) {
      if (indent >= blockIndent) continue;
      inBlock = false;
    }
    if (trimmed.startsWith("- company:")) {
      if (current) items.push(current);
      current = { company: unq(trimmed.slice("- company:".length)) };
      currentKey = null;
      continue;
    }
    if (!current) continue;
    if (indent >= 2 && trimmed.startsWith("- ") && currentKey) {
      if (!Array.isArray(current[currentKey])) current[currentKey] = [];
      current[currentKey].push(unq(trimmed.slice(2)));
      continue;
    }
    const km = rawLine.match(/^\s{2,4}([a-zA-Z0-9_]+):(.*)$/);
    if (km) {
      const k = km[1];
      const rest = km[2].trim();
      currentKey = k;
      if (rest === "|-" || rest === "|" || rest === ">-" || rest === ">") {
        inBlock = true;
        blockIndent = indent + 2;
      } else if (rest === "" || rest === "[]") {
        current[k] = [];
      } else {
        current[k] = unq(rest);
      }
    }
  }
  if (current) items.push(current);
  return items;
}

async function fetchLissy93() {
  try {
    const [platText, indText] = await Promise.all([
      fetchLiveFeedText("platform-programs.yml", FEED_SOURCES.lissyPlatform, 20000),
      fetchLiveFeedText("independent-programs.yml", FEED_SOURCES.lissyIndependent, 20000)
    ]);
    const entries = [...parseLissyYamlSimple(platText), ...parseLissyYamlSimple(indText)];
    const out = [];
    for (const raw of entries) {
      if (!raw || !raw.company || !raw.url) continue;
      const st = String(raw.status || "").toLowerCase();
      if (st === "inactive" || st === "closed" || st === "dead") continue;
      const url = normalizeUrl(raw.url);
      if (!url || url.startsWith("mailto:")) continue;
      if (isInheritedSaasPolicy(url, raw.company)) continue;

      const plat = detectPlatform(url);
      const rewardsArr = Array.isArray(raw.rewards) ? raw.rewards.map(r => String(r).toLowerCase()) : [];
      const pType = String(raw.program_type || "").toLowerCase();
      const maxNum = parseFloat(raw.max_payout);
      const hasExplicitMax = !isNaN(maxNum) && maxNum > 0;
      const vdpLikeText = /\b(?:vdp|vulnerability[-_\s]?disclosure|responsible[-_\s]?disclosure|coordinated[-_\s]?vulnerability)\b/i.test(`${raw.company} ${url}`);
      let hasBounty = false;
      if (pType === "vdp") {
        hasBounty = false;
      } else if (hasExplicitMax || pType === "bounty") {
        hasBounty = true;
      } else if (rewardsArr.some(r => r.includes("bounty"))) {
        hasBounty = plat === "Self-Hosted" && !vdpLikeText;
      }
      const hasSwag = rewardsArr.some(r => r.includes("swag")) || Boolean(raw.swag_details);
      const hallOfFameUrl = (raw.hall_of_fame_url && String(raw.hall_of_fame_url).startsWith("http")) ? String(raw.hall_of_fame_url).trim() : "";
      const hasHallOfFame = rewardsArr.some(r => r.includes("recognition") || r.includes("hall")) || Boolean(hallOfFameUrl);
      const domRaw = [];
      if (Array.isArray(raw.domains)) domRaw.push(...raw.domains);
      if (Array.isArray(raw.scope)) domRaw.push(...raw.scope);
      if (plat === "Self-Hosted") {
        try {
          const h = new URL(url).hostname;
          const cleanH = h.replace(/^www\./, "").toLowerCase();
          if (!PLATFORM_HOSTS.has(cleanH) && !findMatchingSuffix(cleanH, SHARED_INFRASTRUCTURE_ROOTS)) domRaw.push(h);
        } catch (_) {}
      }
      const domains = Array.from(new Set(domRaw.map(d => cleanDomain(d, raw.company)).filter(Boolean)));
      const isGov = isGovernmentDomain(url, domains);
      const country = detectCountry(url, domains);
      const maxReward = hasExplicitMax ? `${maxNum} ${(raw.currency || "USD").toUpperCase()}` : null;
      const hasSafeHarbor = ["full", "partial", "yes", "true"].includes(String(raw.safe_harbor || "").toLowerCase());
      const swagDetails = raw.swag_details ? String(raw.swag_details).trim() : undefined;

      out.push({
        id: url,
        name: raw.company.trim(),
        url,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        bountyExplicitlyNo: pType === "vdp",
        hasSwag,
        swagDetails,
        hasHallOfFame,
        hallOfFameUrl: hallOfFameUrl || undefined,
        hasSafeHarbor,
        isPrivate: false,
        isGov,
        country,
        tags: extractProgramTags(raw.company, url, plat, domains, {
          isSelfHosted: plat === "Self-Hosted",
          hasBounty,
          hasSwag,
          hasHallOfFame,
          hasSafeHarbor,
          isGov,
          country,
          swagDetails
        }),
        maxReward,
        domains: domains.slice(0, 150),
        favicon: getFavicon(url)
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

function parseCsvSimple(csvText) {
  const rows = [];
  if (!csvText) return rows;
  let row = [], field = "", inQ = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i], nx = csvText[i + 1];
    if (inQ) {
      if (ch === '"' && nx === '"') { field += '"'; i++; }
      else if (ch === '"') inQ = false;
      else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (ch !== "\r") field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

async function fetchSafeHarbourWorld() {
  try {
    const csvText = await fetchLiveFeedText("all.csv", FEED_SOURCES.safeHarbourAll, 20000);
    if (!csvText) return [];
    const rows = parseCsvSimple(csvText);
    const out = [];
    const firstUrl = (s) => {
      const m = String(s || "").match(/https?:\/\/[^\s,;"'<>]+/i);
      return m ? normalizeUrl(m[0]) : "";
    };

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 4) continue;
      const cleanedHost = cleanDomain(r[0] || "", r[0] || "");
      if (!cleanedHost) continue;
      const apex = cleanedHost.replace(/^\*\./, "");
      if (SHARED_INFRASTRUCTURE_ROOTS.has(apex) || PLATFORM_HOSTS.has(apex)) continue;

      const policyUrl = firstUrl(r[6]) || firstUrl(r[1]);
      const secUrl = firstUrl(r[3]) || `https://${apex}/.well-known/security.txt`;
      const programUrl = policyUrl || secUrl;
      if (isInheritedSaasPolicy(programUrl, apex)) continue;
      const hofUrl = firstUrl(r[4]);
      const hasHallOfFame = Boolean(hofUrl);
      const email = (r[2] || "").trim();
      if (!email && !policyUrl && !hasHallOfFame) continue;

      const plat = detectPlatform(programUrl);
      const isGov = isGovernmentDomain(programUrl, [apex]);
      const country = detectCountry(programUrl, [apex]);
      const rawComp = apex.split(".")[0];
      const name = rawComp.length >= 2 ? `${rawComp.charAt(0).toUpperCase() + rawComp.slice(1)} (${apex})` : apex;

      out.push({
        id: `sectxt:${apex}`,
        name,
        url: programUrl,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty: false,
        hasSwag: false,
        hasHallOfFame,
        hallOfFameUrl: hofUrl || undefined,
        hasSafeHarbor: true,
        hasSecurityTxt: true,
        isSecurityTxt: true,
        isPrivate: false,
        isGov,
        country,
        tags: extractProgramTags(name, programUrl, plat, [apex], {
          isSelfHosted: plat === "Self-Hosted",
          hasHallOfFame,
          hasSafeHarbor: true,
          hasSecurityTxt: true,
          isGov,
          country
        }),
        maxReward: null,
        domains: [apex],
        favicon: getFavicon(`https://${apex}`)
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function fetchHackYourGov() {
  try {
    const md = await fetchLiveFeedText("hack-your-gov/README.md", FEED_SOURCES.hackYourGov, 12000);
    if (!md) return [];
    const out = [];
    for (const line of md.split(/\r?\n/)) {
      if (!line.includes("|") || !line.includes("http")) continue;
      let cols = line.split("|").map(c => c.trim());
      if (cols[0] === "") cols.shift();
      if (cols.length > 0 && cols[cols.length - 1] === "") cols.pop();
      if (cols.length < 4 || cols[0].toLowerCase() === "organization" || cols[0].startsWith("---")) continue;

      const org = cols[0].replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1").trim();
      const typeStr = (cols[1] || "").toLowerCase();
      const rewStr = (cols[2] || "").trim();
      const lm = cols[3].match(/https?:\/\/[^\s\)\]]+/);
      if (!org || !lm) continue;

      const url = normalizeUrl(lm[0]);
      if (!url) continue;
      const plat = detectPlatform(url);
      const hasBounty = typeStr.includes("bounty") || /[\$€£₹]\d+/.test(rewStr);
      const notes = (cols[4] || "").toLowerCase();
      const hasHallOfFame = notes.includes("hall of fame") || notes.includes("acknowledg");
      const hasSafeHarbor = notes.includes("safe harbor");
      const domains = [];
      if (plat === "Self-Hosted") {
        try {
          const c = cleanDomain(new URL(url).hostname, org);
          if (c) domains.push(c);
        } catch (_) {}
      }
      const country = detectCountry(url, domains);

      out.push({
        id: url,
        name: org,
        url,
        platform: plat,
        isSelfHosted: plat === "Self-Hosted",
        hasBounty,
        hasSwag: false,
        hasHallOfFame,
        hasSafeHarbor,
        isPrivate: false,
        isGov: true,
        country,
        tags: extractProgramTags(org, url, plat, domains, {
          isSelfHosted: plat === "Self-Hosted",
          hasBounty,
          hasHallOfFame,
          hasSafeHarbor,
          isGov: true,
          country
        }),
        maxReward: hasBounty && /[\$€£₹]\d+/.test(rewStr) ? rewStr : null,
        domains,
        favicon: getFavicon(url)
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function fetchAllFeeds() {
  ensureLocalFeedCache();
  const results = await Promise.allSettled([
    fetchDiscloseIO(),
    fetchProjectDiscovery(),
    fetchHackerOne(),
    fetchIntigriti(),
    fetchBugcrowd(),
    fetchYesWeHack(),
    fetchImmunefiLive(),
    fetchCantinaLive(),
    fetchStandoff365Live(),
    fetchHackenProofLive(),
    fetchLissy93(),
    fetchSafeHarbourWorld(),
    fetchHackYourGov(),
    fetchLiveFeedText("wildcards.txt", FEED_SOURCES.wildcards),
    fetchLiveFeedText("domains.txt", FEED_SOURCES.domains)
  ]);

  const map = new Map();
  const domainIndex = new Map();
  const programFeedCount = 13;

  for (let i = 0; i < programFeedCount; i++) {
    const res = results[i];
    if (res.status === "fulfilled" && Array.isArray(res.value)) {
      for (const item of res.value) {
        if (!item.url && !item.name) continue;
        // Key SafeHarbour security.txt records by their own apex domain unless they don't carry an id,
        // preventing third-party sites that share a generic Policy URL from colliding onto one company.
        const key = (item.isSecurityTxt && item.id && String(item.id).startsWith("sectxt:")
          ? item.id
          : (item.url || item.name)
        ).toLowerCase();
        if (!map.has(key)) {
          map.set(key, item);
        } else {
          const existing = map.get(key);
          const isDomLike = (s) => /\.[a-z]{2,}$/i.test((s || "").trim()) || /\([a-z0-9.-]+\.[a-z]{2,}\)$/i.test((s || "").trim());
          if (isDomLike(existing.name) && item.name && !isDomLike(item.name)) {
            existing.name = item.name;
          }
          if (!existing.maxReward && item.maxReward) existing.maxReward = item.maxReward;
          if (item.bountyAuthoritative) {
            existing.hasBounty = Boolean(item.hasBounty);
            existing.bountyAuthoritative = true;
            existing.bountyExplicitlyNo = !item.hasBounty;
            if (Array.isArray(existing.tags)) {
              if (existing.hasBounty && !existing.tags.includes("bounty")) existing.tags.push("bounty");
              if (!existing.hasBounty) existing.tags = existing.tags.filter(t => t !== "bounty");
            }
          } else if (!existing.hasBounty && item.hasBounty && !existing.bountyAuthoritative && !existing.bountyExplicitlyNo) {
            existing.hasBounty = true;
            if (Array.isArray(existing.tags) && !existing.tags.includes("bounty")) existing.tags.push("bounty");
          }
          if (item.bountyExplicitlyNo && !existing.bountyAuthoritative && !existing.hasBounty) {
            existing.bountyExplicitlyNo = true;
          }
          if (item.hasSwag) existing.hasSwag = true;
          if (item.swagDetails && !existing.swagDetails) existing.swagDetails = item.swagDetails;
          if (item.isPrivate) existing.isPrivate = true;
          if (item.hasSafeHarbor) existing.hasSafeHarbor = true;
          if (item.hasHallOfFame) existing.hasHallOfFame = true;
          if (item.hallOfFameUrl && !existing.hallOfFameUrl) existing.hallOfFameUrl = item.hallOfFameUrl;
          if (item.hasSecurityTxt) existing.hasSecurityTxt = true;
          if (item.isSecurityTxt) existing.isSecurityTxt = true;
          if (item.isGov) existing.isGov = true;
          if (item.country && (!existing.country || existing.country.code === "GL")) {
            existing.country = item.country;
          }
          if (Array.isArray(item.tags) && Array.isArray(existing.tags)) {
            existing.tags = Array.from(new Set([...existing.tags, ...item.tags]));
          }
          if (item.domains && item.domains.length > 0 && !item.isSecurityTxt) {
            existing.domains = Array.from(new Set([...(existing.domains || []), ...item.domains]));
          }
        }
      }
    }
  }

  const indexProgram = (p) => {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const clean = cleanDomain(d, p.name);
        if (clean) {
          const unstarred = clean.replace(/^\*\.?/, "");
          if (!domainIndex.has(clean)) domainIndex.set(clean, p);
          if (!domainIndex.has(unstarred)) domainIndex.set(unstarred, p);
          const rootObj = getRootDomainAndOrg(unstarred);
          if (rootObj && rootObj.root && !findMatchingSuffix(rootObj.root, SHARED_INFRASTRUCTURE_ROOTS) && !domainIndex.has(rootObj.root)) {
            domainIndex.set(rootObj.root, p);
          }
        }
      }
    }
    if (p.url && (p.isSelfHosted || p.platform === "Self-Hosted")) {
      try {
        const host = new URL(p.url).hostname.replace(/^www\./, "").toLowerCase();
        if (host && !PLATFORM_HOSTS.has(host) && !findMatchingSuffix(host, SHARED_INFRASTRUCTURE_ROOTS)) {
          if (!domainIndex.has(host)) domainIndex.set(host, p);
          const rootObj = getRootDomainAndOrg(host);
          if (rootObj && rootObj.root && !findMatchingSuffix(rootObj.root, SHARED_INFRASTRUCTURE_ROOTS) && !domainIndex.has(rootObj.root)) {
            domainIndex.set(rootObj.root, p);
          }
        }
      } catch (_) {}
    }
  };

  // Index recognized platform programs before self-hosted/directory entries so wildcards.txt/domains.txt bind accurately
  for (const p of map.values()) {
    if (!p.isSelfHosted && p.platform !== "Self-Hosted" && !p.isSecurityTxt) indexProgram(p);
  }
  for (const p of map.values()) {
    if ((p.isSelfHosted || p.platform === "Self-Hosted") && !p.isSecurityTxt) indexProgram(p);
  }

  const wildRes = results[13];
  if (wildRes && wildRes.status === "fulfilled" && typeof wildRes.value === "string") {
    const wildcards = wildRes.value.split("\n").map(s => s.trim()).filter(Boolean);
    for (const w of wildcards) {
      const parsed = getRootDomainAndOrg(w);
      if (!parsed || !parsed.root) continue;
      if (findMatchingSuffix(parsed.root, SHARED_INFRASTRUCTURE_ROOTS)) continue;

      const matched = domainIndex.get(parsed.root);
      if (matched && isAllowedVendorDomain(parsed.root, matched.name)) {
        const wildcardRoot = `*.${parsed.root}`;
        if (!matched.domains.includes(wildcardRoot)) matched.domains.push(wildcardRoot);
        matched.isWildcard = true;
      }
    }
  }

  const domRes = results[14];
  if (domRes && domRes.status === "fulfilled" && typeof domRes.value === "string") {
    const domains = domRes.value.split("\n").map(s => s.trim()).filter(Boolean);
    for (const d of domains) {
      const cleanD = cleanDomain(d, "", { allowTenantSaas: true });
      if (!cleanD) continue;
      const apex = cleanD.replace(/^\*\./, "");
      if (findMatchingSuffix(apex, SHARED_INFRASTRUCTURE_ROOTS) && !findMatchingSuffix(apex, TENANT_SAAS_ROOTS)) continue;
      const parsed = getRootDomainAndOrg(apex);
      const matched = domainIndex.get(apex) || (parsed && parsed.root && !findMatchingSuffix(parsed.root, SHARED_INFRASTRUCTURE_ROOTS) && domainIndex.get(parsed.root));
      const vendorKey = findMatchingSuffix(apex, SHARED_INFRASTRUCTURE_ROOTS) || (parsed && parsed.root) || apex;
      if (matched && isAllowedVendorDomain(vendorKey, matched.name)) {
        if (!matched.domains.includes(cleanD)) {
          matched.domains.push(cleanD);
        }
      }
    }
  }

  const cleanList = [];
  const invalidNames = new Set([
    "com", "co", "org", "net", "io", "gov", "gob", "edu", "ac", "biz", "info", "me",
    "ai", "app", "dev", "mil", "int", "arpa", "www", "ltd", "plc", "null", "undefined"
  ]);

  for (const prog of map.values()) {
    if (prog.isTargetAsset || prog.platform === "Target Asset") continue;
    const n = (prog.name || "").toLowerCase().trim();
    const u = (prog.url || "").toLowerCase().trim();

    if (invalidNames.has(n) || n.length < 2) continue;
    if (isInheritedSaasPolicy(prog.url, prog.name)) continue;
    if (u === "https://com" || u === "https://co.uk" || u === "https://com.au" || u === "https://com.br" || u === "https://biz.pl" || u === "https://me.uk" || u.endsWith(".com/.") || u.endsWith(".co/.")) continue;
    if (!u.startsWith("mailto:")) {
      try {
        const parsedUrl = new URL(u);
        const hParts = parsedUrl.hostname.split(".").filter(Boolean);
        if (hParts.length <= 1) continue;
        if (hParts.length === 2 && (invalidNames.has(hParts[0]) || MULTI_PART_TLDS.has(parsedUrl.hostname))) continue;
        if (SHARED_INFRASTRUCTURE_ROOTS.has(parsedUrl.hostname) && parsedUrl.pathname === "/" && (!PLATFORM_VENDOR_MAP[parsedUrl.hostname] || !isAllowedVendorDomain(parsedUrl.hostname, prog.name))) continue;
      } catch (_) {
        continue;
      }
    }

    if (Array.isArray(prog.domains)) {
      const rootSet = new Set();
      for (const d of prog.domains) {
        const c = cleanDomain(d, prog.name);
        if (c) rootSet.add(c);
      }
      prog.domains = Array.from(rootSet);
    }

    if (prog.domains && prog.domains.some(d => d.startsWith("*"))) {
      prog.isWildcard = true;
      if (Array.isArray(prog.tags) && !prog.tags.includes("wildcard")) {
        prog.tags.push("wildcard");
      }
    }

    prog.domainTypes = extractDomainTypes(prog.url, prog.domains);
    if (Array.isArray(prog.tags)) {
      for (const dt of prog.domainTypes) {
        const dtTag = `domain-${dt}`;
        if (!prog.tags.includes(dtTag)) prog.tags.push(dtTag);
      }
    }

    if (prog.isGov || (prog.country && prog.country.code === "GOV")) {
      if (!prog.country || prog.country.code !== "GOV") {
        prog.country = detectCountry(prog.url, prog.domains);
      }
    } else if (prog.platform !== "YesWeHack" || !prog.country || prog.country.code === "GL") {
      if (!prog.country || prog.country.code === "GL" || (Array.isArray(prog.domains) && prog.domains.length > 1)) {
        prog.country = detectCountry(prog.url, prog.domains);
      }
    }

    delete prog.bountyAuthoritative;
    delete prog.bountyExplicitlyNo;
    cleanList.push(prog);
  }

  return cleanList;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    detectPlatform,
    normalizeUrl,
    detectCountry,
    countryFromCode,
    isGovernmentDomain,
    isAcademicDomain,
    extractDomainTypes,
    cleanDomain,
    getRootDomainAndOrg,
    isAllowedVendorDomain,
    TLD_COUNTRY_MAP,
    COUNTRY_NAMES,
    SHARED_INFRASTRUCTURE_ROOTS,
    TENANT_SAAS_ROOTS,
    BLOCK_EXPLORER_HOSTS,
    PLATFORM_HOSTS,
    VALID_TLDS,
    PLATFORM_VENDOR_MAP,
    findMatchingSuffix,
    isInheritedSaasPolicy,
    isHostBlockedForProgram,
    matchDomainAgainstPrograms,
    fetchLiveFeed,
    getFavicon,
    fetchAllFeeds
  };
}
