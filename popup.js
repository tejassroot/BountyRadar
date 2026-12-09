/**
 * BountyRadar Ultra-Pro Controller (v1.2)
 * Manages:
 * - Reactive state & 5-card bento grid
 * - In-app auto-update notifications
 * - Active tab target sniffer (current browsing scope detection)
 * - Multi-tool recon exporters (Burp Suite Target Scope, Nuclei, Subfinder, JSON)
 * - Hunter bookmarks (⭐) and confidential recon notes (📝)
 * - Asset category tags (Web, API, Mobile, Cloud, Crypto, Hardware)
 * - Zero-click autonomous background sync
 */

const state = {
  programs: [],
  bookmarks: [],
  notes: {},
  updateInfo: null,
  activeTabMatch: null,
  lastSync: 0,
  newCount: 0,
  isSyncing: false,
  activeFilter: "all",
  activeCountry: "all",
  activeDomainType: "all",
  searchQuery: "",
  visibleLimit: 100
};

// UI Elements
const programListEl = document.getElementById("program-list");
const loadingEl = document.getElementById("loading-state");
const emptyEl = document.getElementById("empty-state");
const emptyTitleEl = document.getElementById("empty-title");
const searchInput = document.getElementById("search-input");
const searchClearBtn = document.getElementById("search-clear");
const resultsCountPill = document.getElementById("results-count-pill");
const filterTabs = document.querySelectorAll(".tab-btn");
const chipsBtns = document.querySelectorAll(".chip-btn");
const countryChips = document.querySelectorAll(".country-chip");
const platformSelect = document.getElementById("platform-select");
const countrySelect = document.getElementById("country-select");
const domainTypeSelect = document.getElementById("domain-type-select");
const metricCards = document.querySelectorAll(".metric-card");
const syncBtn = document.getElementById("sync-btn");
const syncIcon = document.getElementById("sync-icon");
const syncText = document.getElementById("sync-text");
const exportBtn = document.getElementById("export-btn");
const exportMenu = document.getElementById("export-menu");
const exportOptBtns = document.querySelectorAll(".export-opt-btn");
const markReadBtn = document.getElementById("mark-read-btn");
const lastSyncLabel = document.getElementById("last-sync-label");
const toastEl = document.getElementById("toast-notify");
const toastMsg = document.getElementById("toast-msg");
const toastIcon = document.getElementById("toast-icon");

// Fresh Drops Alert Banner Elements
const freshDropsBanner = document.getElementById("fresh-drops-banner");
const freshDropsTitle = document.getElementById("fresh-drops-title");
const btnViewFreshDrops = document.getElementById("btn-view-fresh-drops");

// Update Banner Elements
const updateBanner = document.getElementById("update-banner");
const updateTitle = document.getElementById("update-title");
const updateDesc = document.getElementById("update-desc");
const updateDownloadBtn = document.getElementById("update-download-btn");
const updateReleaseBtn = document.getElementById("update-release-btn");
const updateDismissBtn = document.getElementById("update-dismiss-btn");

// Active Tab Sniffer Elements
const activeTabBanner = document.getElementById("active-tab-banner");
const activeTabPulse = document.getElementById("active-tab-pulse");
const activeTabPill = document.getElementById("active-tab-pill");
const activeTabReward = document.getElementById("active-tab-reward");
const activeTabVerifiedBadge = document.getElementById("active-tab-verified-badge");
const activeTabName = document.getElementById("active-tab-name");
const activeTabCopyBtn = document.getElementById("active-tab-copy-btn");
const activeTabSaveBtn = document.getElementById("active-tab-save-btn");
const activeTabPolicyLink = document.getElementById("active-tab-policy-link");
const activeTabDomains = document.getElementById("active-tab-domains");
const activeTabSectxtDetails = document.getElementById("active-tab-sectxt-details");
const activeTabRawSectxtBtn = document.getElementById("active-tab-raw-sectxt-btn");
const sectxtContacts = document.getElementById("sectxt-contacts");
const sectxtPgpItem = document.getElementById("sectxt-pgp-item");
const sectxtPgpLink = document.getElementById("sectxt-pgp-link");
const sectxtPolicyItem = document.getElementById("sectxt-policy-item");
const sectxtPolicyLink = document.getElementById("sectxt-policy-link");
const sectxtHofItem = document.getElementById("sectxt-hof-item");
const sectxtHofLink = document.getElementById("sectxt-hof-link");
const sectxtHiringItem = document.getElementById("sectxt-hiring-item");
const sectxtHiringLink = document.getElementById("sectxt-hiring-link");
const sectxtExpiresItem = document.getElementById("sectxt-expires-item");
const sectxtExpires = document.getElementById("sectxt-expires");

// Settings & Webhooks Modal Elements
const settingsBtn = document.getElementById("settings-btn");
const settingsModal = document.getElementById("settings-modal");
const settingsCloseBtn = document.getElementById("settings-close-btn");
const settingsCancelBtn = document.getElementById("settings-cancel-btn");
const settingsSaveBtn = document.getElementById("settings-save-btn");
const settingSyncInterval = document.getElementById("setting-sync-interval");
const settingTgEnabled = document.getElementById("setting-tg-enabled");
const settingTgToken = document.getElementById("setting-tg-token");
const settingTgChatId = document.getElementById("setting-tg-chatid");
const tgToggleVisibility = document.getElementById("tg-toggle-visibility");
const btnTestTelegram = document.getElementById("btn-test-telegram");
const tgTestStatus = document.getElementById("tg-test-status");
const tgFieldsGroup = document.getElementById("tg-fields-group");
const settingEmailEnabled = document.getElementById("setting-email-enabled");
const settingEmailKey = document.getElementById("setting-email-key");
const settingEmailTo = document.getElementById("setting-email-to");
const settingEmailFrom = document.getElementById("setting-email-from");
const emailToggleVisibility = document.getElementById("email-toggle-visibility");
const btnTestEmail = document.getElementById("btn-test-email");
const emailTestStatus = document.getElementById("email-test-status");
const emailFieldsGroup = document.getElementById("email-fields-group");

let currentSettings = {
  syncIntervalMinutes: 60,
  notifications: true,
  telegram: { enabled: false, botToken: "", chatId: "" },
  email: { enabled: false, apiKey: "", toEmail: "", fromEmail: "" }
};

// Metrics Counters
const statTotalEl = document.getElementById("stat-total");
const statTargetsEl = document.getElementById("stat-targets");
const statFreshEl = document.getElementById("stat-fresh");
const statSelfHostedEl = document.getElementById("stat-selfhosted");
const statPrivateEl = document.getElementById("stat-private");

let toastTimer = null;
function showToast(message, icon = "✓") {
  if (toastTimer) clearTimeout(toastTimer);
  toastMsg.textContent = message;
  toastIcon.textContent = icon;
  toastEl.classList.remove("hidden");
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 2200);
}

function timeAgo(timestamp) {
  if (!timestamp) return "Never";
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function renderFreshDropsBanner() {
  if (!freshDropsBanner) return;
  const freshItems = state.programs.filter((p) => p.isNew || p.isExpanded || p.isEscalated);
  const freshCount = freshItems.length;
  if (freshCount > 0) {
    const expandedCount = freshItems.filter((p) => p.isExpanded).length;
    const escalatedCount = freshItems.filter((p) => p.isEscalated).length;
    const newProgsCount = freshItems.filter((p) => p.isNewProgram || (!p.isExpanded && !p.isEscalated)).length;

    let titleText = `🔥 ${freshCount} NEW DROPS DETECTED`;
    if (expandedCount > 0 && newProgsCount === 0) {
      titleText = `⚡ ${expandedCount} SCOPE EXPANSION${expandedCount > 1 ? "S" : ""} DETECTED`;
    } else if (expandedCount > 0 && newProgsCount > 0) {
      titleText = `🔥 ${newProgsCount} NEW PROGRAM${newProgsCount > 1 ? "S" : ""} + ⚡ ${expandedCount} EXPANSION${expandedCount > 1 ? "S" : ""}`;
    } else if (escalatedCount > 0 && newProgsCount === 0) {
      titleText = `💰 ${escalatedCount} BOUNTY ESCALATION${escalatedCount > 1 ? "S" : ""} DETECTED`;
    }
    if (freshDropsTitle) freshDropsTitle.textContent = titleText;
    freshDropsBanner.classList.remove("hidden");
  } else {
    freshDropsBanner.classList.add("hidden");
  }
}

function updateMetrics() {
  statTotalEl.textContent = state.programs.length.toLocaleString();

  const totalTargets = state.programs.reduce((acc, p) => acc + (p.domains ? p.domains.length : 0), 0);
  if (statTargetsEl) statTargetsEl.textContent = totalTargets.toLocaleString();

  const freshCount = state.programs.filter((p) => p.isNew || p.isExpanded || p.isEscalated).length;
  statFreshEl.textContent = freshCount.toLocaleString();

  const selfHostedCount = state.programs.filter((p) => p.isSelfHosted).length;
  statSelfHostedEl.textContent = selfHostedCount.toLocaleString();

  const privateCount = state.programs.filter((p) => p.isPrivate).length;
  if (statPrivateEl) statPrivateEl.textContent = privateCount.toLocaleString();

  lastSyncLabel.textContent = `Last synced: ${timeAgo(state.lastSync)}`;
  renderFreshDropsBanner();
}

// Category matcher helper for asset types
function checkCategory(p, cat) {
  const domainsStr = Array.isArray(p.domains) ? p.domains.join(" ").toLowerCase() : "";
  const tagsStr = Array.isArray(p.tags) ? p.tags.join(" ").toLowerCase() : "";
  const corpus = `${p.name || ""} ${p.url || ""} ${domainsStr} ${tagsStr}`.toLowerCase();

  switch (cat) {
    case "api":
      return corpus.includes("api") || domainsStr.includes("api.") || domainsStr.includes("graphql");
    case "mobile":
      return corpus.includes("mobile") || corpus.includes("android") || corpus.includes("ios") || corpus.includes("apk");
    case "cloud":
      return corpus.includes("cloud") || corpus.includes("aws") || corpus.includes("azure") || corpus.includes("gcp") || corpus.includes("s3");
    case "crypto":
      return corpus.includes("crypto") || corpus.includes("blockchain") || corpus.includes("wallet") || corpus.includes("token") || corpus.includes("defi");
    case "hardware":
      return corpus.includes("hardware") || corpus.includes("iot") || corpus.includes("device") || corpus.includes("firmware");
    case "web":
    default:
      return Boolean(p.domains && p.domains.length > 0);
  }
}

const PLATFORM_TAB_SLUGS = {
  bugcrowd: "bugcrowd",
  hackerone: "hackerone",
  intigriti: "intigriti",
  yeswehack: "yeswehack",
  immunefi: "immunefi",
  hackenproof: "hackenproof",
  cantina: "cantina",
  standoff365: "standoff365",
  federacy: "federacy",
  openbugbounty: "openbugbounty",
  bugbountych: "bugbounty.ch",
  gobugfree: "gobugfree",
  bugbase: "bugbase",
  bugv: "bugv",
  zerocopter: "zerocopter",
  huntr: "huntr",
  patchstack: "patchstack",
  wordfence: "wordfence",
  sherlock: "sherlock",
  code4rena: "code4rena",
  whitehub: "whitehub",
  cyberarmyid: "cyberarmyid",
  bugrap: "bugrap"
};

function getPlatformBadgeClass(platform) {
  const plat = String(platform || "").toLowerCase();
  if (plat === "bugcrowd") return "badge-bugcrowd";
  if (plat === "hackerone") return "badge-hackerone";
  if (plat === "intigriti") return "badge-intigriti";
  if (plat === "yeswehack") return "badge-yeswehack";
  if (plat === "immunefi") return "badge-immunefi";
  if (plat === "hackenproof") return "badge-hackenproof";
  if (plat === "cantina") return "badge-cantina";
  if (plat === "standoff365") return "badge-standoff365";
  if (plat === "federacy") return "badge-federacy";
  if (plat === "openbugbounty") return "badge-openbugbounty";
  if (["self-hosted", "government", "academic"].includes(plat)) return "badge-selfhosted";
  return plat ? "badge-emerging" : "badge-platform";
}

function populateDynamicSelects(programs) {
  const list = Array.isArray(programs) ? programs : [];
  if (state._lastSelectProgramCount === list.length) return;
  state._lastSelectProgramCount = list.length;

  if (platformSelect) {
    const platCounts = new Map();
    for (const p of list) {
      if (!p || !p.platform || p.platform === "Target Asset") continue;
      platCounts.set(p.platform, (platCounts.get(p.platform) || 0) + 1);
    }
    const prevPlat = platformSelect.value;
    platformSelect.textContent = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = `All Platforms (${platCounts.size})`;
    platformSelect.appendChild(defOpt);
    Array.from(platCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .forEach(([plat, count]) => {
        const opt = document.createElement("option");
        opt.value = plat;
        opt.textContent = `${plat} (${count})`;
        platformSelect.appendChild(opt);
      });
    if (prevPlat && platCounts.has(prevPlat)) platformSelect.value = prevPlat;
  }

  if (countrySelect) {
    const countryCounts = new Map();
    for (const p of list) {
      if (!p || !p.country || !p.country.code) continue;
      const code = p.country.code;
      const cur = countryCounts.get(code) || {
        code,
        name: p.country.name || code,
        flag: p.country.flag || "🌐",
        count: 0
      };
      cur.count += 1;
      countryCounts.set(code, cur);
    }
    const prevCountry = state.activeCountry || "all";
    countrySelect.textContent = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = `🌍 All Countries (${countryCounts.size})`;
    countrySelect.appendChild(allOpt);
    Array.from(countryCounts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.code;
        opt.textContent = `${c.flag} ${c.name} (${c.code}) — ${c.count}`;
        countrySelect.appendChild(opt);
      });
    countrySelect.value = countryCounts.has(prevCountry) ? prevCountry : "all";
  }

  if (domainTypeSelect) {
    const dtLabels = {
      gov: "🏛️ Gov (.gov/.mil)",
      edu: "🎓 Edu (.edu/.ac)",
      cctld: "🗺️ Country (ccTLD)",
      tech: "⚡ Tech (.io/.ai/.dev)",
      web3: "🪙 Web3 (.xyz/.bank)",
      com: "🌐 .com",
      org: "🤝 .org / .net",
      saas: "☁️ SaaS Subdomains",
      idn: "🔤 IDN (xn--*)",
      wildcard: "🎯 Wildcard"
    };
    const dtCounts = {};
    for (const p of list) {
      if (Array.isArray(p.domainTypes)) {
        for (const dt of p.domainTypes) dtCounts[dt] = (dtCounts[dt] || 0) + 1;
      }
    }
    const prevDt = state.activeDomainType || "all";
    domainTypeSelect.textContent = "";
    const allDt = document.createElement("option");
    allDt.value = "all";
    allDt.textContent = "🌐 All Domains";
    domainTypeSelect.appendChild(allDt);
    for (const [dt, label] of Object.entries(dtLabels)) {
      const opt = document.createElement("option");
      opt.value = dt;
      opt.textContent = dtCounts[dt] ? `${label} (${dtCounts[dt]})` : label;
      domainTypeSelect.appendChild(opt);
    }
    domainTypeSelect.value = prevDt;
  }
}

function matchesDomainType(p, dt) {
  if (!dt || dt === "all") return true;
  if (Array.isArray(p.domainTypes) && p.domainTypes.includes(dt)) return true;
  if (Array.isArray(p.tags) && p.tags.includes(`domain-${dt}`)) return true;
  const doms = Array.isArray(p.domains) ? p.domains : [];
  if (dt === "gov") return Boolean(p.isGov || doms.some((d) => /\.(gov|mil|int)(\.[a-z]{2})?$/i.test(d)));
  if (dt === "edu") return doms.some((d) => /\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/i.test(d));
  if (dt === "tech") return doms.some((d) => /\.(io|ai|dev|app|cloud|tech|sh|gg|so)$/i.test(d));
  if (dt === "web3") return doms.some((d) => /\.(xyz|eth|crypto|finance|exchange|money|bank|fi|onion)$/i.test(d));
  if (dt === "com") return doms.some((d) => /\.com$/i.test(d));
  if (dt === "org") return doms.some((d) => /\.(org|net|info|biz)$/i.test(d));
  if (dt === "idn") return doms.some((d) => /(^|\.)xn--/i.test(d));
  if (dt === "wildcard") return Boolean(p.isWildcard || doms.some((d) => d.startsWith("*.")));
  return false;
}

function matchesFilter(p) {
  if (!p || p.platform === "Target Asset" || p.isTargetAsset) return false;
  if (state.activeDomainType && state.activeDomainType !== "all") {
    if (!matchesDomainType(p, state.activeDomainType)) return false;
  }
  if (state.activeCountry !== "all") {
    const pCode = (p.country && p.country.code) || "GL";
    if (state.activeCountry === "GOV") {
      const isGovProg = Boolean(
        p.isGov ||
        pCode === "GOV" ||
        (Array.isArray(p.domains) && p.domains.some((d) => /\.(gov|mil)(\.[a-z]{2,3})?$/i.test(d)))
      );
      if (!isGovProg) return false;
    } else if (state.activeCountry === "EDU") {
      if (!(pCode === "EDU" || matchesDomainType(p, "edu"))) return false;
    } else if (state.activeCountry === "GL") {
      if (pCode !== "GL") return false;
    } else if (pCode !== state.activeCountry) {
      return false;
    }
  }

  if (state.activeFilter === "bookmarks") return state.bookmarks.includes(p.id);
  if (state.activeFilter === "wildcards") return Boolean(p.isWildcard);
  if (state.activeFilter === "fresh") return Boolean(p.isNew || p.isExpanded || p.isEscalated);
  if (state.activeFilter === "swag") return Boolean(p.hasSwag || p.swagDetails || (Array.isArray(p.tags) && p.tags.includes("swag")));
  if (state.activeFilter === "hof") return Boolean(p.hasHallOfFame || p.hallOfFameUrl || (Array.isArray(p.tags) && p.tags.includes("hall-of-fame")));
  if (state.activeFilter === "gov") {
    return Boolean(
      p.isGov ||
      (p.country && p.country.code === "GOV") ||
      (Array.isArray(p.domains) && p.domains.some((d) => /\.(gov|mil)(\.[a-z]{2,3})?$/i.test(d)))
    );
  }
  if (state.activeFilter === "private") return p.isPrivate;
  if (state.activeFilter === "selfhosted") return p.isSelfHosted;
  if (state.activeFilter === "bounty") return p.hasBounty;
  if (state.activeFilter === "vdp") return !p.hasBounty;

  if (state.activeFilter && state.activeFilter.startsWith("platform:")) {
    const targetPlat = state.activeFilter.slice("platform:".length).toLowerCase();
    return (p.platform || "").toLowerCase() === targetPlat;
  }

  if (PLATFORM_TAB_SLUGS[state.activeFilter]) {
    return (p.platform || "").toLowerCase() === PLATFORM_TAB_SLUGS[state.activeFilter];
  }

  // Asset category filters
  if (["web", "api", "mobile", "cloud", "crypto", "hardware"].includes(state.activeFilter)) {
    return checkCategory(p, state.activeFilter);
  }

  return true;
}

function matchesSearch(p, query) {
  if (!query) return true;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;

  const domainsStr = Array.isArray(p.domains) ? p.domains.join(" ") : "";
  const tagsStr = Array.isArray(p.tags) ? p.tags.join(" ") : "";
  const countryCode = p.country && p.country.code ? p.country.code : "";
  const countryName = p.country && p.country.name ? p.country.name : "";
  const userNote = state.notes[p.id] || "";
  const corpus = `${p.name || ""} ${p.url || ""} ${p.platform || ""} ${countryCode} ${countryName} ${domainsStr} ${tagsStr} ${p.swagDetails || ""} ${p.hallOfFameUrl || ""} ${userNote} ${p.isWildcard ? "wildcard *. " : ""} ${p.isPrivate ? "private nda unlisted" : ""} ${p.isSelfHosted ? "self-hosted selfhosted independent" : ""} ${p.hasBounty ? "bounty cash paid reward money" : "vdp"} ${p.hasSwag ? "swag gift merch shirt" : ""} ${p.hasHallOfFame || p.hallOfFameUrl ? "hall of fame hall-of-fame hof recognition" : ""} ${p.isGov ? "gov government" : ""} ${p.isNew ? "new fresh" : ""}`.toLowerCase();

  return terms.every((term) => {
    if (term.startsWith("country:")) {
      const code = term.slice(8).toUpperCase();
      return !code || countryCode.toUpperCase() === code;
    }
    if (term.startsWith("tld:")) {
      const wantTld = term.slice(4).replace(/^\./, "");
      return !wantTld || (Array.isArray(p.domains) && p.domains.some((d) => d.toLowerCase().endsWith(`.${wantTld}`)));
    }
    if (term.startsWith("domain:")) {
      const dt = term.slice(7).trim();
      return !dt || matchesDomainType(p, dt);
    }
    if (term.startsWith("platform:")) {
      const plat = term.slice(9);
      return !plat || (p.platform || "").toLowerCase().includes(plat);
    }
    if (term === "wildcard" || term === "*") return Boolean(p.isWildcard);
    if (term === "bc") return corpus.includes("bugcrowd");
    if (term === "h1") return corpus.includes("hackerone");
    if (term === "ywh") return corpus.includes("yeswehack");
    if (term === "ig") return corpus.includes("intigriti");
    if (term === "imm") return corpus.includes("immunefi");
    if (term === "hp") return corpus.includes("hackenproof");
    if (term === "can") return corpus.includes("cantina");
    if (term === "s365") return corpus.includes("standoff365");
    if (term === "obb") return corpus.includes("openbugbounty");
    if (term === "fed") return corpus.includes("federacy");
    if (term === "swag") return Boolean(p.hasSwag || p.swagDetails) || corpus.includes("swag");
    if (term === "hof") return Boolean(p.hasHallOfFame || p.hallOfFameUrl) || corpus.includes("hall of fame") || corpus.includes("hall-of-fame") || corpus.includes("hof");
    if (term === "gov") return Boolean(p.isGov) || countryCode.toUpperCase() === "GOV" || corpus.includes(".gov");
    if (term === "fresh") return p.isNew || corpus.includes("fresh") || corpus.includes("new");
    if (term === "private") return p.isPrivate || corpus.includes("private") || corpus.includes("nda");
    if (term === "self-hosted" || term === "selfhosted") return p.isSelfHosted || corpus.includes("self-hosted");
    if (term === "bookmarked" || term === "bookmark") return state.bookmarks.includes(p.id);
    if (term === "note" || term === "notes") return Boolean(state.notes[p.id]);
    return corpus.includes(term);
  });
}

const PLATFORM_HOSTS = new Set([
  "hackerone.com", "bugcrowd.com", "intigriti.com", "yeswehack.com",
  "hackenproof.com", "bugbounty.ch", "openbugbounty.org", "federacy.com"
]);

const SHARED_INFRASTRUCTURE_ROOTS = new Set([
  "amazonaws.com", "cloudfront.net", "azurewebsites.net", "azureedge.net",
  "windows.net", "trafficmanager.net", "blob.core.windows.net",
  "github.io", "gitlab.io", "herokuapp.com", "herokussl.com",
  "fastly.net", "fastlylb.net", "akamaized.net", "akamaihd.net", "akamaitechnologies.com",
  "googleusercontent.com", "appspot.com", "pages.dev", "workers.dev",
  "netlify.app", "vercel.app", "firebaseapp.com", "wpengine.com", "myshopify.com",
  "zendesk.com", "hubspot.com", "salesforce.com", "freshdesk.com", "atlassian.net",
  "oraclecloud.com", "digitaloceanspaces.com", "aliyuncs.com", "myvnc.com", "duckdns.org",
  "medium.com", "notion.site", "notion.so", "gitbook.io",
  "readthedocs.io", "wordpress.com", "blogspot.com", "wixsite.com", "squarespace.com",
  "docs.google.com", "bit.ly", "t.me", "surveymonkey.com", "typeform.com", "formstack.com"
]);

// Active Tab Domain Matcher
function matchDomainAgainstPrograms(host, programs) {
  if (!host || !programs || programs.length === 0) return null;
  const cleanHost = host.toLowerCase().trim();

  // Guard: Never match bare shared infrastructure roots
  if (SHARED_INFRASTRUCTURE_ROOTS.has(cleanHost)) return null;

  for (const prog of programs) {
    if (!prog || prog.platform === "Target Asset" || prog.isTargetAsset) continue;

    // Only match prog.url if self-hosted (avoid matching shared bounty platform domains & doc hosts)
    if (prog.isSelfHosted || prog.platform === "Self-Hosted") {
      try {
        const uHost = new URL(prog.url).hostname.replace(/^www\./, "").toLowerCase();
        if (uHost && !PLATFORM_HOSTS.has(uHost) && !SHARED_INFRASTRUCTURE_ROOTS.has(uHost)) {
          if (cleanHost === uHost || cleanHost.endsWith("." + uHost)) return prog;
        }
      } catch (_) {}
    }

    if (Array.isArray(prog.domains)) {
      for (const d of prog.domains) {
        const cleanD = d.toLowerCase().trim();
        if (cleanD.startsWith("*.")) {
          const root = cleanD.slice(2);
          if (!SHARED_INFRASTRUCTURE_ROOTS.has(root)) {
            if (cleanHost === root || cleanHost.endsWith("." + root)) {
              return prog;
            }
          }
        } else {
          if (cleanHost === cleanD || cleanHost.endsWith("." + cleanD)) {
            return prog;
          }
        }
      }
    }
  }
  return null;
}

// Canonical Policy Overrides mapping defunct or relocated policy URLs to active working destinations
const CANONICAL_POLICY_OVERRIDES = new Map([
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy", "https://internetnz.nz/report-a-vulnerability/"],
  ["https://registry.internetnz.nz/about/vulnerability-disclosure-policy/", "https://internetnz.nz/report-a-vulnerability/"],
  ["registry.internetnz.nz", "https://internetnz.nz/report-a-vulnerability/"]
]);

function getEffectiveUrl(progOrUrl) {
  if (!progOrUrl) return "#";
  const rawUrl = typeof progOrUrl === "string" ? progOrUrl : (progOrUrl.effectivePolicyUrl || progOrUrl.url || "");
  const trimmed = String(rawUrl).trim().replace(/\/$/, "");
  if (CANONICAL_POLICY_OVERRIDES.has(trimmed)) return CANONICAL_POLICY_OVERRIDES.get(trimmed);
  if (CANONICAL_POLICY_OVERRIDES.has(rawUrl)) return CANONICAL_POLICY_OVERRIDES.get(rawUrl);
  try {
    const host = new URL(rawUrl).hostname;
    if (CANONICAL_POLICY_OVERRIDES.has(host)) return CANONICAL_POLICY_OVERRIDES.get(host);
  } catch (_) {}
  return rawUrl || "#";
}

// Bulletproof Cross-Platform Link Opener for Chrome Extension Popups
function openExternalUrl(url) {
  if (!url || url === "#" || url.toLowerCase() === "null") {
    showToast("No policy URL available for this target", "⚠️");
    return;
  }
  let finalUrl = getEffectiveUrl(String(url).trim());
  if (finalUrl.startsWith("mailto:")) {
    window.open(finalUrl, "_blank");
    return;
  }
  if (finalUrl.startsWith("/") && !finalUrl.startsWith("//")) {
    finalUrl = "https://bugcrowd.com" + finalUrl;
  }
  if (!/^https?:\/\//i.test(finalUrl)) {
    finalUrl = "https://" + finalUrl;
  }
  try {
    new URL(finalUrl);
  } catch (_) {
    showToast("Invalid URL destination", "⚠️");
    return;
  }
  if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.create) {
    chrome.tabs.create({ url: finalUrl, active: true });
  } else {
    window.open(finalUrl, "_blank", "noopener,noreferrer");
  }
}

function renderSecurityTxtDirectives(secTxt) {
  if (!secTxt || !activeTabSectxtDetails) return;
  activeTabSectxtDetails.classList.remove("hidden");

  // Contacts
  if (sectxtContacts) {
    sectxtContacts.replaceChildren();
    if (Array.isArray(secTxt.contacts) && secTxt.contacts.length > 0) {
      secTxt.contacts.forEach((contact, idx) => {
        if (idx > 0) {
          const sep = document.createTextNode(" • ");
          sectxtContacts.appendChild(sep);
        }
        const cleanContact = contact.trim();
        if (cleanContact.startsWith("mailto:") || cleanContact.startsWith("http")) {
          const a = document.createElement("a");
          a.href = cleanContact;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = cleanContact.replace(/^mailto:/, "");
          a.onclick = (e) => {
            e.preventDefault();
            openExternalUrl(cleanContact);
          };
          sectxtContacts.appendChild(a);
        } else {
          const span = document.createElement("span");
          span.textContent = cleanContact;
          sectxtContacts.appendChild(span);
        }
      });
    } else {
      sectxtContacts.textContent = "None specified";
    }
  }

  // PGP Key / Encryption
  if (sectxtPgpItem && sectxtPgpLink) {
    if (secTxt.encryption) {
      sectxtPgpItem.classList.remove("hidden");
      sectxtPgpLink.href = secTxt.encryption;
      sectxtPgpLink.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(secTxt.encryption);
      };
    } else {
      sectxtPgpItem.classList.add("hidden");
    }
  }

  // Policy
  if (sectxtPolicyItem && sectxtPolicyLink) {
    if (secTxt.policy) {
      sectxtPolicyItem.classList.remove("hidden");
      sectxtPolicyLink.href = secTxt.policy;
      sectxtPolicyLink.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(secTxt.policy);
      };
    } else {
      sectxtPolicyItem.classList.add("hidden");
    }
  }

  // Hall of Fame / Acknowledgments
  if (sectxtHofItem && sectxtHofLink) {
    if (secTxt.acknowledgments) {
      sectxtHofItem.classList.remove("hidden");
      sectxtHofLink.href = secTxt.acknowledgments;
      sectxtHofLink.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(secTxt.acknowledgments);
      };
    } else {
      sectxtHofItem.classList.add("hidden");
    }
  }

  // Hiring
  if (sectxtHiringItem && sectxtHiringLink) {
    if (secTxt.hiring) {
      sectxtHiringItem.classList.remove("hidden");
      sectxtHiringLink.href = secTxt.hiring;
      sectxtHiringLink.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(secTxt.hiring);
      };
    } else {
      sectxtHiringItem.classList.add("hidden");
    }
  }

  // Expires
  if (sectxtExpiresItem && sectxtExpires) {
    if (secTxt.expires) {
      sectxtExpiresItem.classList.remove("hidden");
      sectxtExpires.replaceChildren();

      const dateText = document.createTextNode(secTxt.expires.slice(0, 10));
      sectxtExpires.appendChild(dateText);

      const statusBadge = document.createElement("span");
      if (secTxt.isExpired) {
        statusBadge.className = "sectxt-badge-expired";
        statusBadge.textContent = "⚠️ EXPIRED";
      } else {
        statusBadge.className = "sectxt-badge-valid";
        statusBadge.textContent = "✓ ACTIVE";
      }
      sectxtExpires.appendChild(statusBadge);
    } else {
      sectxtExpiresItem.classList.add("hidden");
    }
  }

  // Raw file copy button
  if (activeTabRawSectxtBtn) {
    activeTabRawSectxtBtn.onclick = (e) => {
      e.preventDefault();
      if (secTxt.raw) {
        navigator.clipboard.writeText(secTxt.raw).then(() => {
          showToast("Copied raw security.txt!", "📋");
        });
      }
    };
  }
}

function renderActiveTabBanner(host, target) {
  if (!target || !activeTabBanner) return;
  activeTabBanner.classList.remove("hidden");

  const cleanHost = (host || "").toLowerCase().trim();

  if (target.isSecurityTxt) {
    // Unlisted RFC 9116 security.txt target mode
    activeTabBanner.classList.add("is-sectxt-mode");
    if (activeTabPill) activeTabPill.textContent = "📜 RFC 9116 VDP DETECTED";
    if (activeTabVerifiedBadge) activeTabVerifiedBadge.classList.add("hidden");

    activeTabName.textContent = host;
    activeTabReward.textContent = "Unlisted VDP";
    activeTabReward.className = "badge badge-vdp";

    const targetId = `sectxt_${cleanHost.replace(/^www\./, "")}`;
    const isBookmarked = state.bookmarks.includes(targetId) || (target.id && state.bookmarks.includes(target.id));

    if (activeTabSaveBtn) {
      activeTabSaveBtn.classList.remove("hidden");
      activeTabSaveBtn.textContent = isBookmarked ? "★ Saved Target" : "⭐ Save Target";
      activeTabSaveBtn.classList.toggle("is-saved", isBookmarked);
      activeTabSaveBtn.title = isBookmarked ? "Target saved in BountyRadar Bookmarks" : "Save this target to Bookmarks";

      activeTabSaveBtn.onclick = async () => {
        const sec = target.securityTxt || {};
        const customTarget = {
          id: targetId,
          name: host,
          url: sec.policy || (sec.contacts && sec.contacts[0]) || `https://${host}/.well-known/security.txt`,
          platform: "Self-Hosted",
          isSelfHosted: true,
          hasBounty: false,
          maxReward: "VDP",
          isWildcard: true,
          isTargetAsset: false,
          domains: [`*.${cleanHost.replace(/^www\./, "")}`, cleanHost],
          tags: ["security.txt", "vdp", "rfc9116", "self-hosted"],
          country: { code: "GL", name: "Global / Discovered", flag: "🌐" },
          isSecurityTxt: true,
          securityTxt: sec,
          discoveredAt: Date.now()
        };

        if (isBookmarked) {
          await chrome.runtime.sendMessage({
            type: "BOUNTYRADAR_DELETE_CUSTOM_TARGET",
            id: targetId
          });
          showToast(`Removed ${host} from bookmarks`, "⭐");
        } else {
          await chrome.runtime.sendMessage({
            type: "BOUNTYRADAR_SAVE_CUSTOM_TARGET",
            target: customTarget
          });
          showToast(`Saved ${host} to Bookmarks!`, "⭐");
        }
        await refreshState();
      };
    }

    const policyUrl = (target.securityTxt && (target.securityTxt.policy || target.securityTxt.primaryContact)) || `https://${host}`;
    activeTabPolicyLink.href = policyUrl;
    activeTabPolicyLink.textContent = target.securityTxt && target.securityTxt.policy ? "Policy ↗" : "Contact ↗";
    activeTabPolicyLink.title = `Open disclosure policy or contact for ${host}`;
    activeTabPolicyLink.onclick = (e) => {
      e.preventDefault();
      openExternalUrl(policyUrl);
    };

    activeTabDomains.replaceChildren();
    const sectxtPathCode = document.createElement("code");
    sectxtPathCode.textContent = target.securityTxt?.url ? new URL(target.securityTxt.url).pathname : "/.well-known/security.txt";
    activeTabDomains.appendChild(sectxtPathCode);

    const hostCode = document.createElement("code");
    hostCode.textContent = cleanHost;
    activeTabDomains.appendChild(hostCode);

    activeTabCopyBtn.textContent = "📋 Copy security.txt";
    activeTabCopyBtn.onclick = () => {
      const copyVal = target.securityTxt?.raw || (target.securityTxt?.contacts || []).join("\n") || host;
      navigator.clipboard.writeText(copyVal).then(() => {
        showToast("Copied security.txt to clipboard!", "📋");
      });
    };

    if (target.securityTxt) {
      renderSecurityTxtDirectives(target.securityTxt);
    }
  } else {
    // Known Program mode (HackerOne, Bugcrowd, Self-Hosted, etc.)
    activeTabBanner.classList.remove("is-sectxt-mode");
    if (activeTabPill) activeTabPill.textContent = "🎯 CURRENT TAB IN SCOPE";
    if (activeTabSaveBtn) activeTabSaveBtn.classList.add("hidden");

    activeTabName.textContent = target.name;
    activeTabReward.textContent = target.hasBounty ? (target.maxReward || "Bounty") : "VDP";
    activeTabReward.className = `badge ${target.hasBounty ? "badge-bounty" : "badge-vdp"}`;

    const effectiveUrl = getEffectiveUrl(target);
    activeTabPolicyLink.href = effectiveUrl;
    activeTabPolicyLink.textContent = "Policy ↗";
    activeTabPolicyLink.title = `Open ${target.name} rules & policy`;
    activeTabPolicyLink.onclick = (e) => {
      e.preventDefault();
      if (effectiveUrl && effectiveUrl !== "#") {
        openExternalUrl(effectiveUrl);
      } else {
        showToast("No policy URL found for active tab", "⚠️");
      }
    };

    activeTabDomains.replaceChildren();
    if (Array.isArray(target.domains)) {
      for (const d of target.domains.slice(0, 4)) {
        const code = document.createElement("code");
        code.textContent = d;
        activeTabDomains.appendChild(code);
      }
      if (target.domains.length > 4) {
        const more = document.createElement("span");
        more.textContent = `+${target.domains.length - 4} more`;
        more.style.color = "var(--text-muted)";
        activeTabDomains.appendChild(more);
      }
    }

    activeTabCopyBtn.textContent = "📋 Copy Scope";
    activeTabCopyBtn.onclick = () => {
      navigator.clipboard.writeText((target.domains || []).join("\n")).then(() => {
        showToast(`Copied ${target.domains.length} in-scope domains!`, "📋");
      });
    };

    if (target.securityTxt) {
      if (activeTabVerifiedBadge) activeTabVerifiedBadge.classList.remove("hidden");
      renderSecurityTxtDirectives(target.securityTxt);
    } else {
      if (activeTabVerifiedBadge) activeTabVerifiedBadge.classList.add("hidden");
      if (activeTabSectxtDetails) activeTabSectxtDetails.classList.add("hidden");
    }
  }
}

function renderUpdateBanner() {
  if (!updateBanner) return;
  if (state.updateInfo && state.updateInfo.hasUpdate) {
    updateBanner.classList.remove("hidden");
    if (updateTitle) updateTitle.textContent = `🚀 Update v${state.updateInfo.newVersion} Available!`;
    if (updateDesc) updateDesc.textContent = `Current v${state.updateInfo.currentVersion} • Ready to download`;
    const zip = state.updateInfo.zipUrl || "https://github.com/tejassroot/BountyRadar/releases";
    const rel = state.updateInfo.downloadUrl || "https://github.com/tejassroot/BountyRadar/releases";
    if (updateDownloadBtn) {
      updateDownloadBtn.href = zip;
      updateDownloadBtn.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(zip);
      };
    }
    if (updateReleaseBtn) {
      updateReleaseBtn.href = rel;
      updateReleaseBtn.onclick = (e) => {
        e.preventDefault();
        openExternalUrl(rel);
      };
    }
  } else {
    updateBanner.classList.add("hidden");
  }
}

if (updateDismissBtn) {
  updateDismissBtn.addEventListener("click", () => {
    updateBanner.classList.add("hidden");
  });
}

function renderList() {
  programListEl.replaceChildren();
  populateDynamicSelects(state.programs);
  if (platformSelect) {
    if (state.activeFilter && state.activeFilter.startsWith("platform:")) {
      platformSelect.value = state.activeFilter.slice("platform:".length);
    } else if (PLATFORM_TAB_SLUGS[state.activeFilter]) {
      const targetLower = PLATFORM_TAB_SLUGS[state.activeFilter];
      const matchedOpt = Array.from(platformSelect.options).find((o) => o.value.toLowerCase() === targetLower);
      platformSelect.value = matchedOpt ? matchedOpt.value : "";
    } else {
      platformSelect.value = "";
    }
  }
  if (countrySelect) {
    const hasOpt = Array.from(countrySelect.options).some((o) => o.value === state.activeCountry);
    countrySelect.value = hasOpt ? state.activeCountry : "all";
  }

  const q = state.searchQuery.trim().toLowerCase();

  const filtered = state.programs.filter((p) => matchesFilter(p) && matchesSearch(p, q));

  if (resultsCountPill) {
    resultsCountPill.textContent = `${filtered.length.toLocaleString()} targets`;
  }

  if (state.isSyncing && state.programs.length === 0) {
    loadingEl.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    return;
  }
  loadingEl.classList.add("hidden");

  if (filtered.length === 0) {
    emptyEl.classList.remove("hidden");
    if (q) {
      emptyTitleEl.textContent = `No programs match "${state.searchQuery}"`;
    } else if (state.activeFilter === "bookmarks") {
      emptyTitleEl.textContent = "No bookmarked programs yet";
    } else if (state.activeFilter === "fresh") {
      emptyTitleEl.textContent = "No fresh programs discovered yet";
    } else {
      emptyTitleEl.textContent = "No programs in this category";
    }
    return;
  }
  emptyEl.classList.add("hidden");

  const displaySlice = filtered.slice(0, state.visibleLimit || 100);
  const fragment = document.createDocumentFragment();

  for (const prog of displaySlice) {
    const isBookmarked = state.bookmarks.includes(prog.id);
    const existingNote = state.notes[prog.id] || "";

    const card = document.createElement("div");
    card.className = `program-card ${prog.isNew ? "is-new-card" : ""}`;

    // Top Row
    const top = document.createElement("div");
    top.className = "card-top";

    const ident = document.createElement("div");
    ident.className = "card-identity";

    const img = document.createElement("img");
    img.className = "card-favicon";
    img.src = prog.favicon || "icons/icon16.png";
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.src = "icons/icon16.png";
    });

    const effectiveUrl = getEffectiveUrl(prog);
    const link = document.createElement("a");
    link.className = "card-name";
    link.href = effectiveUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = prog.name;
    link.title = prog.isTargetAsset ? `Open ${prog.name} asset website` : `Open ${prog.name} program policy`;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openExternalUrl(effectiveUrl);
    });

    ident.appendChild(img);
    ident.appendChild(link);

    const badges = document.createElement("div");
    badges.className = "card-badges";

    if (prog.isNewProgram || (prog.isNew && !prog.isExpanded && !prog.isEscalated)) {
      const newBadge = document.createElement("span");
      newBadge.className = "badge badge-new";
      newBadge.textContent = "🔥 NEW";
      newBadge.title = "Newly launched bug bounty program";
      badges.appendChild(newBadge);
    }

    if (prog.isEscalated) {
      const escBadge = document.createElement("span");
      escBadge.className = "badge badge-escalated";
      escBadge.textContent = "💰 NEW BOUNTY";
      escBadge.title = "Escalated from unpaid VDP to cash rewards!";
      badges.appendChild(escBadge);
    }

    if (prog.isExpanded) {
      const expBadge = document.createElement("span");
      expBadge.className = "badge badge-expanded";
      expBadge.textContent = "⚡ NEW SCOPE";
      expBadge.title = "Scope expanded with newly added target domains!";
      badges.appendChild(expBadge);
    }

    if (prog.isPrivate) {
      const privBadge = document.createElement("span");
      privBadge.className = "badge badge-private";
      privBadge.textContent = "🔒 Private";
      badges.appendChild(privBadge);
    }

    const platBadge = document.createElement("span");
    const platClass = prog.isSelfHosted ? "badge-selfhosted" : getPlatformBadgeClass(prog.platform);
    platBadge.className = `badge ${platClass}`;
    platBadge.textContent = prog.platform;
    badges.appendChild(platBadge);

    const typeBadge = document.createElement("span");
    typeBadge.className = `badge ${prog.hasBounty ? "badge-bounty" : "badge-vdp"}`;
    typeBadge.textContent = prog.hasBounty ? "Bounty" : "VDP";
    badges.appendChild(typeBadge);

    if (prog.hasSwag) {
      const swagBadge = document.createElement("span");
      swagBadge.className = "badge badge-swag";
      swagBadge.textContent = "🎁 Swag";
      swagBadge.title = prog.swagDetails || "Offers Swag / Merch rewards";
      badges.appendChild(swagBadge);
    }

    if (prog.hasHallOfFame || prog.hallOfFameUrl) {
      let hofEl;
      const safeHofUrl = prog.hallOfFameUrl && /^https?:\/\//i.test(prog.hallOfFameUrl) ? prog.hallOfFameUrl : null;
      if (safeHofUrl) {
        hofEl = document.createElement("a");
        hofEl.href = safeHofUrl;
        hofEl.target = "_blank";
        hofEl.rel = "noopener noreferrer";
        hofEl.addEventListener("click", (e) => e.stopPropagation());
      } else {
        hofEl = document.createElement("span");
      }
      hofEl.className = "badge badge-hof";
      hofEl.textContent = "🏆 HoF";
      hofEl.title = safeHofUrl ? `Hall of Fame: ${safeHofUrl}` : "Offers Hall of Fame / Recognition";
      badges.appendChild(hofEl);
    }

    if (prog.isGov && !(prog.country && prog.country.code === "GOV")) {
      const govBadge = document.createElement("span");
      govBadge.className = "badge badge-gov";
      govBadge.textContent = "🏛️ Gov";
      govBadge.title = "Government Vulnerability Disclosure Program";
      badges.appendChild(govBadge);
    }

    if (prog.country && prog.country.code) {
      const countryBadge = document.createElement("span");
      countryBadge.className = "badge badge-country";
      countryBadge.textContent = `${prog.country.flag} ${prog.country.code}`;
      countryBadge.title = `Region: ${prog.country.name}`;
      badges.appendChild(countryBadge);
    }

    if (prog.isWildcard) {
      const wildBadge = document.createElement("span");
      wildBadge.className = "badge badge-wildcard";
      wildBadge.textContent = "🎯 Wildcard";
      badges.appendChild(wildBadge);
    }

    if (prog.isSecurityTxt) {
      const secBadge = document.createElement("span");
      secBadge.className = "badge badge-sectxt";
      secBadge.textContent = "📜 security.txt";
      secBadge.title = "RFC 9116 security.txt vulnerability disclosure policy";
      badges.appendChild(secBadge);
    }

    // Hunter Tools: Bookmark ⭐ & Recon Note 📝
    const tools = document.createElement("div");
    tools.className = "card-tools";

    const starBtn = document.createElement("button");
    starBtn.className = `tool-btn btn-bookmark ${isBookmarked ? "is-bookmarked" : ""}`;
    starBtn.textContent = isBookmarked ? "★" : "☆";
    starBtn.title = isBookmarked ? "Remove from bookmarks" : "Bookmark this program";
    starBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_TOGGLE_BOOKMARK",
        id: prog.id
      });
      if (res && res.ok) {
        state.bookmarks = res.bookmarks;
        starBtn.className = `tool-btn btn-bookmark ${res.isBookmarked ? "is-bookmarked" : ""}`;
        starBtn.textContent = res.isBookmarked ? "★" : "☆";
        showToast(res.isBookmarked ? `Bookmarked ${prog.name}` : `Removed bookmark`, "⭐");
        if (state.activeFilter === "bookmarks") renderList();
      }
    });

    const noteBtn = document.createElement("button");
    noteBtn.className = `tool-btn btn-note ${existingNote ? "has-notes" : ""}`;
    noteBtn.textContent = "📝";
    noteBtn.title = existingNote ? "View / Edit Recon Notes" : "Add Private Recon Note";

    tools.appendChild(starBtn);
    tools.appendChild(noteBtn);

    top.appendChild(ident);
    top.appendChild(badges);
    top.appendChild(tools);
    card.appendChild(top);

    // Domains Scope Preview with 1-Click Copy
    if (Array.isArray(prog.domains) && prog.domains.length > 0) {
      const scopeRow = document.createElement("div");
      scopeRow.className = "card-scope-row";

      const domText = document.createElement("span");
      domText.className = "card-domains-text";
      domText.textContent = `🎯 ${prog.domains.slice(0, 3).join(", ")}${prog.domains.length > 3 ? ` +${prog.domains.length - 3} more` : ""}`;
      domText.title = prog.domains.join("\n");

      const copyBtn = document.createElement("button");
      copyBtn.className = "btn-copy-scope";
      copyBtn.textContent = "📋 Copy Scope";
      copyBtn.title = "Copy in-scope domains to clipboard for recon tools";
      copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(prog.domains.join("\n")).then(() => {
          showToast(`Copied ${prog.domains.length} targets!`, "📋");
        }).catch(() => {
          showToast("Failed to copy", "⚠️");
        });
      });

      scopeRow.appendChild(domText);
      scopeRow.appendChild(copyBtn);
      card.appendChild(scopeRow);
    }

    // Newly Added Targets Highlight Box
    if (prog.isExpanded && Array.isArray(prog.newDomainsAdded) && prog.newDomainsAdded.length > 0) {
      const newTargetsBox = document.createElement("div");
      newTargetsBox.className = "card-new-targets-box";

      const label = document.createElement("span");
      label.className = "new-targets-label";
      label.textContent = "⚡ Newly Added Scope Targets:";

      const list = document.createElement("span");
      list.className = "new-targets-list";
      list.textContent = prog.newDomainsAdded.join(", ");

      newTargetsBox.appendChild(label);
      newTargetsBox.appendChild(list);
      card.appendChild(newTargetsBox);
    }

    // Display Saved Recon Note if exists
    if (existingNote) {
      const noteDisplay = document.createElement("div");
      noteDisplay.className = "display-saved-note";
      noteDisplay.textContent = `📝 Note: ${existingNote}`;
      card.appendChild(noteDisplay);
    }

    // Notes Drawer (Expandable)
    const notesDrawer = document.createElement("div");
    notesDrawer.className = "notes-drawer hidden";

    const textarea = document.createElement("textarea");
    textarea.className = "notes-textarea";
    textarea.placeholder = "Confidential hunter notes (e.g. found open redirect, staging endpoints, tested CVEs)...";
    textarea.value = existingNote;

    const notesActions = document.createElement("div");
    notesActions.className = "notes-actions";

    const saveNoteBtn = document.createElement("button");
    saveNoteBtn.className = "btn-note-action btn-note-save";
    saveNoteBtn.textContent = "Save Note";

    const delNoteBtn = document.createElement("button");
    delNoteBtn.className = "btn-note-action btn-note-delete";
    delNoteBtn.textContent = "Clear";

    const cancelNoteBtn = document.createElement("button");
    cancelNoteBtn.className = "btn-note-action btn-note-cancel";
    cancelNoteBtn.textContent = "Cancel";

    saveNoteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const val = textarea.value.trim();
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_SAVE_NOTE",
        id: prog.id,
        note: val
      });
      if (res && res.ok) {
        state.notes = res.notes;
        showToast("Recon note saved!", "📝");
        renderList();
      }
    });

    delNoteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_SAVE_NOTE",
        id: prog.id,
        note: ""
      });
      if (res && res.ok) {
        state.notes = res.notes;
        showToast("Note cleared", "🗑️");
        renderList();
      }
    });

    cancelNoteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      notesDrawer.classList.add("hidden");
    });

    noteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      notesDrawer.classList.toggle("hidden");
      if (!notesDrawer.classList.contains("hidden")) {
        textarea.focus();
      }
    });

    notesActions.appendChild(delNoteBtn);
    notesActions.appendChild(cancelNoteBtn);
    notesActions.appendChild(saveNoteBtn);
    notesDrawer.appendChild(textarea);
    notesDrawer.appendChild(notesActions);
    card.appendChild(notesDrawer);

    // Footer
    const footer = document.createElement("div");
    footer.className = "card-footer";

    const urlA = document.createElement("a");
    urlA.className = "card-url-link";
    urlA.href = effectiveUrl;
    urlA.target = "_blank";
    urlA.rel = "noopener noreferrer";
    urlA.textContent = (effectiveUrl || "").replace(/^https?:\/\//, "");
    urlA.title = prog.isTargetAsset ? `Asset Domain: ${effectiveUrl}` : `Policy URL: ${effectiveUrl}`;
    urlA.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openExternalUrl(effectiveUrl);
    });
    footer.appendChild(urlA);

    if (prog.maxReward) {
      const rew = document.createElement("span");
      rew.className = "card-reward";
      rew.textContent = `Max: ${prog.maxReward}`;
      footer.appendChild(rew);
    }

    card.appendChild(footer);
    fragment.appendChild(card);
  }

  programListEl.appendChild(fragment);

  if (filtered.length > displaySlice.length) {
    const loadMoreRow = document.createElement("div");
    loadMoreRow.className = "load-more-row";

    const loadMoreBtn = document.createElement("button");
    loadMoreBtn.className = "btn-load-more";
    loadMoreBtn.textContent = `⚡ Load More (+100) — Showing ${displaySlice.length} of ${filtered.length.toLocaleString()}`;
    loadMoreBtn.addEventListener("click", () => {
      state.visibleLimit = (state.visibleLimit || 100) + 100;
      renderList();
    });

    loadMoreRow.appendChild(loadMoreBtn);
    programListEl.appendChild(loadMoreRow);
  }
}

// Recon Tool File Download Helper
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Multi-Tool Export Handlers
function exportForNuclei(filteredPrograms) {
  const urlSet = new Set();
  for (const p of filteredPrograms) {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const clean = d.replace(/^\*\.?/, "").trim();
        if (clean) {
          urlSet.add(`https://${clean}`);
          urlSet.add(`http://${clean}`);
        }
      }
    }
  }
  const data = Array.from(urlSet).join("\n");
  downloadFile(data, `bountyradar-nuclei-targets-${Date.now()}.txt`, "text/plain");
  showToast(`Exported ${urlSet.size} targets for Nuclei!`, "⚡");
}

function exportForBurpScope(filteredPrograms) {
  const includeRules = [];
  for (const p of filteredPrograms) {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const isWild = d.startsWith("*.") || d.startsWith("*");
        const root = d.replace(/^\*\.?/, "").trim();
        if (!root) continue;
        // Regex matches both root domain and any subdomain for wildcards
        const hostRegex = isWild ? `^(.*\\.)?${root.replace(/\./g, "\\.")}$` : `^${root.replace(/\./g, "\\.")}$`;
        includeRules.push({
          enabled: true,
          host: hostRegex,
          protocol: "any"
        });
      }
    }
  }
  const burpScope = {
    target: {
      scope: {
        advanced_mode: true,
        include: includeRules
      }
    }
  };
  downloadFile(JSON.stringify(burpScope, null, 2), `bountyradar-burp-scope-${Date.now()}.json`, "application/json");
  showToast(`Exported ${includeRules.length} Burp Scope rules!`, "🎯");
}

function exportForCaidoScope(filteredPrograms) {
  const rules = [];
  for (const p of filteredPrograms) {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const isWild = d.startsWith("*.") || d.startsWith("*");
        const root = d.replace(/^\*\.?/, "").trim().toLowerCase();
        if (!root) continue;
        rules.push({
          name: p.name || root,
          wildcard: isWild,
          host: root
        });
      }
    }
  }
  const caidoScope = {
    version: "1.0",
    name: `BountyRadar-Scope-${state.activeFilter}`,
    rules: rules
  };
  downloadFile(JSON.stringify(caidoScope, null, 2), `bountyradar-caido-scope-${Date.now()}.json`, "application/json");
  showToast(`Exported ${rules.length} scope rules for Caido!`, "🛡️");
}

function exportForSubfinder(filteredPrograms) {
  const domainSet = new Set();
  for (const p of filteredPrograms) {
    if (Array.isArray(p.domains)) {
      for (const d of p.domains) {
        const clean = d.replace(/^\*\.?/, "").trim().toLowerCase();
        if (clean) domainSet.add(clean);
      }
    }
  }
  const data = Array.from(domainSet).join("\n");
  downloadFile(data, `bountyradar-subfinder-domains-${Date.now()}.txt`, "text/plain");
  showToast(`Exported ${domainSet.size} domains for Subfinder!`, "📡");
}

function exportFullJSON(filteredPrograms) {
  downloadFile(JSON.stringify(filteredPrograms, null, 2), `bountyradar-${state.activeFilter}-${Date.now()}.json`, "application/json");
  showToast(`Exported ${filteredPrograms.length} programs!`, "📥");
}

// Export Menu Toggle
if (exportBtn && exportMenu) {
  exportBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    exportMenu.classList.toggle("hidden");
  });

  document.addEventListener("click", (e) => {
    if (!exportMenu.contains(e.target) && e.target !== exportBtn) {
      exportMenu.classList.add("hidden");
    }
  });

  exportOptBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      exportMenu.classList.add("hidden");
      const exportType = btn.getAttribute("data-export");
      const q = state.searchQuery.trim().toLowerCase();
      const exportData = state.programs.filter((p) => matchesFilter(p) && matchesSearch(p, q));

      switch (exportType) {
        case "nuclei":
          exportForNuclei(exportData);
          break;
        case "burp":
          exportForBurpScope(exportData);
          break;
        case "caido":
          exportForCaidoScope(exportData);
          break;
        case "subfinder":
          exportForSubfinder(exportData);
          break;
        case "json":
        default:
          exportFullJSON(exportData);
          break;
      }
    });
  });
}

async function triggerAutoSync() {
  if (state.isSyncing) return;
  state.isSyncing = true;
  if (syncIcon) syncIcon.classList.add("spinning");
  if (syncText) syncText.textContent = "Syncing…";

  try {
    const res = await chrome.runtime.sendMessage({ type: "BOUNTYRADAR_FORCE_SYNC" });
    if (res && res.ok) {
      if (syncText) syncText.textContent = "Synced!";
      const count = res.total || state.programs.length;
      const totalTargets = state.programs.reduce((acc, p) => acc + (p.domains ? p.domains.length : 0), 0);
      showToast(`Radar Active: ${count.toLocaleString()} Orgs (${totalTargets.toLocaleString()} Targets)!`, "🔄");
      setTimeout(() => {
        if (syncText) syncText.textContent = "Sync";
      }, 1500);
    }
  } catch (_) {
    if (syncText) syncText.textContent = "Sync";
  } finally {
    state.isSyncing = false;
    if (syncIcon) syncIcon.classList.remove("spinning");
    const updated = await chrome.runtime.sendMessage({ type: "BOUNTYRADAR_GET_STATE" });
    if (updated && updated.ok) {
      state.programs = updated.programs || [];
      state.bookmarks = updated.bookmarks || [];
      state.notes = updated.notes || {};
      state.updateInfo = updated.updateInfo || null;
      state.lastSync = updated.lastSync || 0;
      state.newCount = updated.newCount || 0;
      updateMetrics();
      renderUpdateBanner();
      renderList();
    }
  }
}

async function refreshState() {
  try {
    const res = await chrome.runtime.sendMessage({ type: "BOUNTYRADAR_GET_STATE" });
    if (res && res.ok) {
      state.programs = (res.programs || []).filter((p) => p && p.platform !== "Target Asset" && !p.isTargetAsset);
      state.bookmarks = res.bookmarks || [];
      state.notes = res.notes || {};
      state.updateInfo = res.updateInfo || null;
      state.lastSync = res.lastSync || 0;
      state.newCount = res.newCount || 0;
      state.isSyncing = res.isSyncing || false;
      if (res.settings) {
        currentSettings = { ...currentSettings, ...res.settings };
      }

      updateMetrics();
      renderUpdateBanner();
      renderList();

      // Active tab detection
      if (chrome.tabs && chrome.tabs.query) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs && tabs[0] && tabs[0].url) {
            try {
              const host = new URL(tabs[0].url).hostname;
              const matched = matchDomainAgainstPrograms(host, state.programs);
              if (matched) {
                if (res.activeTabMatch && res.activeTabMatch.host === host && res.activeTabMatch.securityTxt) {
                  matched.securityTxt = res.activeTabMatch.securityTxt;
                }
                renderActiveTabBanner(host, matched);
              } else if (res.activeTabMatch && res.activeTabMatch.host === host && res.activeTabMatch.isSecurityTxt) {
                renderActiveTabBanner(host, res.activeTabMatch);
              } else {
                // Query background RFC 9116 security.txt sniffer
                chrome.runtime.sendMessage({ type: "BOUNTYRADAR_CHECK_SECURITY_TXT", host }).then((secRes) => {
                  if (secRes && secRes.securityTxt) {
                    renderActiveTabBanner(host, { isSecurityTxt: true, host, securityTxt: secRes.securityTxt });
                  } else if (activeTabBanner) {
                    activeTabBanner.classList.add("hidden");
                  }
                }).catch(() => {
                  if (activeTabBanner) activeTabBanner.classList.add("hidden");
                });
              }
            } catch (_) {}
          }
        });
      }

      // Check for updates if not checked recently
      chrome.runtime.sendMessage({ type: "BOUNTYRADAR_CHECK_UPDATE" }).then((upRes) => {
        if (upRes && upRes.updateInfo) {
          state.updateInfo = upRes.updateInfo;
          renderUpdateBanner();
        }
      }).catch(() => {});

      // AUTOMATIC ZERO-CLICK SYNC: If storage is empty or older than 2 hours, auto-sync immediately!
      const isStale = !state.lastSync || (Date.now() - state.lastSync > 1000 * 60 * 120);
      if (!state.isSyncing && (state.programs.length === 0 || isStale)) {
        triggerAutoSync();
      }
    }
  } catch (err) {
    console.debug("Background communication error:", err);
  }
}

// Search Inputs & Clear
searchInput.addEventListener("input", (e) => {
  state.visibleLimit = 100;
  state.searchQuery = e.target.value;
  searchClearBtn.classList.toggle("hidden", state.searchQuery === "");
  renderList();
});

searchClearBtn.addEventListener("click", () => {
  state.visibleLimit = 100;
  searchInput.value = "";
  state.searchQuery = "";
  searchClearBtn.classList.add("hidden");
  renderList();
  searchInput.focus();
});

// Interactive Bento Metric Cards: Click to Filter
metricCards.forEach((card) => {
  card.addEventListener("click", () => {
    const targetFilter = card.getAttribute("data-filter-target");
    if (!targetFilter) return;

    filterTabs.forEach((t) => {
      t.classList.toggle("active", t.getAttribute("data-filter") === targetFilter);
    });
    state.visibleLimit = 100;
    state.activeFilter = targetFilter;
    state.searchQuery = "";
    searchInput.value = "";
    searchClearBtn.classList.add("hidden");
    renderList();
  });
});

// Quick Tags / Chips (Includes Asset Categories)
chipsBtns.forEach((chip) => {
  chip.addEventListener("click", () => {
    const word = chip.getAttribute("data-word");
    if (!word) return;

    state.visibleLimit = 100;
    const matchedTab = Array.from(filterTabs).find((t) => t.getAttribute("data-filter") === word);
    if (matchedTab) {
      filterTabs.forEach((t) => t.classList.remove("active"));
      matchedTab.classList.add("active");
      state.activeFilter = word;
      state.searchQuery = "";
      searchInput.value = "";
      searchClearBtn.classList.add("hidden");
    } else {
      searchInput.value = word;
      state.searchQuery = word;
      searchClearBtn.classList.remove("hidden");
    }
    renderList();
  });
});

// Filter Tabs
filterTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    filterTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.visibleLimit = 100;
    state.activeFilter = tab.getAttribute("data-filter");
    renderList();
  });
});

// Country & Regional Discovery Chips
countryChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    countryChips.forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.visibleLimit = 100;
    state.activeCountry = chip.getAttribute("data-country") || "all";
    if (countrySelect) countrySelect.value = state.activeCountry;
    renderList();
  });
});

if (platformSelect) {
  platformSelect.addEventListener("change", () => {
    const val = platformSelect.value;
    state.activeFilter = val ? `platform:${val}` : "all";
    filterTabs.forEach((t) => {
      const tf = t.getAttribute("data-filter");
      const slugMatch = tf && PLATFORM_TAB_SLUGS[tf] && val && PLATFORM_TAB_SLUGS[tf] === val.toLowerCase();
      t.classList.toggle("active", val ? Boolean(slugMatch) : tf === "all");
    });
    state.visibleLimit = 100;
    renderList();
  });
}

if (countrySelect) {
  countrySelect.addEventListener("change", () => {
    state.activeCountry = countrySelect.value || "all";
    countryChips.forEach((c) => {
      c.classList.toggle("active", (c.getAttribute("data-country") || "all") === state.activeCountry);
    });
    state.visibleLimit = 100;
    renderList();
  });
}

if (domainTypeSelect) {
  domainTypeSelect.addEventListener("change", () => {
    state.activeDomainType = domainTypeSelect.value || "all";
    state.visibleLimit = 100;
    renderList();
  });
}

// Fresh Drops Banner Action
if (btnViewFreshDrops) {
  btnViewFreshDrops.addEventListener("click", () => {
    filterTabs.forEach((t) => {
      t.classList.toggle("active", t.getAttribute("data-filter") === "fresh");
    });
    state.visibleLimit = 100;
    state.activeFilter = "fresh";
    state.searchQuery = "";
    searchInput.value = "";
    searchClearBtn.classList.add("hidden");
    renderList();
  });
}

// Sync Button
syncBtn.addEventListener("click", () => {
  triggerAutoSync();
});

// Mark Read Button
markReadBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "BOUNTYRADAR_MARK_READ" });
  showToast("All fresh badges cleared", "✓");
  await refreshState();
});

// Global Keyboard Shortcut: '/' to search
window.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== searchInput) {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// GitHub Footer Link
const ghFooterLink = document.querySelector(".footer-github-link");
if (ghFooterLink) {
  ghFooterLink.addEventListener("click", (e) => {
    e.preventDefault();
    openExternalUrl("https://github.com/tejassroot/BountyRadar");
  });
}

// ==========================================================================
// Settings & Alert Webhooks Management
// ==========================================================================

function maskSecret(val) {
  if (!val || typeof val !== "string") return "";
  if (val.length <= 6) return "••••••";
  return val.slice(0, 4) + "••••••••" + val.slice(-2);
}

function updateSettingsFieldsState() {
  if (!tgFieldsGroup || !emailFieldsGroup) return;
  if (settingTgEnabled && settingTgEnabled.checked) {
    tgFieldsGroup.classList.remove("disabled");
  } else if (tgFieldsGroup) {
    tgFieldsGroup.classList.add("disabled");
  }

  if (settingEmailEnabled && settingEmailEnabled.checked) {
    emailFieldsGroup.classList.remove("disabled");
  } else if (emailFieldsGroup) {
    emailFieldsGroup.classList.add("disabled");
  }
}

function openSettingsModal() {
  if (!settingsModal) return;
  if (settingSyncInterval) settingSyncInterval.value = String(currentSettings.syncIntervalMinutes || 60);
  if (settingTgEnabled) settingTgEnabled.checked = Boolean(currentSettings.telegram?.enabled);
  if (settingTgToken) {
    settingTgToken.value = "";
    settingTgToken.placeholder = currentSettings.telegram?.botToken
      ? maskSecret(currentSettings.telegram.botToken)
      : "e.g. 7123456789:AAHfdk_...";
  }
  if (settingTgChatId) settingTgChatId.value = currentSettings.telegram?.chatId || "";

  if (settingEmailEnabled) settingEmailEnabled.checked = Boolean(currentSettings.email?.enabled);
  if (settingEmailKey) {
    settingEmailKey.value = "";
    settingEmailKey.placeholder = currentSettings.email?.apiKey
      ? maskSecret(currentSettings.email.apiKey)
      : "re_12345678_...";
  }
  if (settingEmailTo) settingEmailTo.value = currentSettings.email?.toEmail || "";
  if (settingEmailFrom) settingEmailFrom.value = currentSettings.email?.fromEmail || "";

  updateSettingsFieldsState();
  if (tgTestStatus) {
    tgTestStatus.textContent = "";
    tgTestStatus.className = "test-status";
  }
  if (emailTestStatus) {
    emailTestStatus.textContent = "";
    emailTestStatus.className = "test-status";
  }
  settingsModal.classList.remove("hidden");
}

function closeSettingsModal() {
  if (settingsModal) settingsModal.classList.add("hidden");
}

if (settingsBtn) {
  settingsBtn.addEventListener("click", () => {
    openSettingsModal();
  });
}

if (settingsCloseBtn) {
  settingsCloseBtn.addEventListener("click", () => {
    closeSettingsModal();
  });
}

if (settingsCancelBtn) {
  settingsCancelBtn.addEventListener("click", () => {
    closeSettingsModal();
  });
}

if (settingsModal) {
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) {
      closeSettingsModal();
    }
  });
}

if (settingTgEnabled) {
  settingTgEnabled.addEventListener("change", () => {
    updateSettingsFieldsState();
  });
}

if (settingEmailEnabled) {
  settingEmailEnabled.addEventListener("change", () => {
    updateSettingsFieldsState();
  });
}

if (tgToggleVisibility && settingTgToken) {
  tgToggleVisibility.addEventListener("click", () => {
    settingTgToken.type = settingTgToken.type === "password" ? "text" : "password";
  });
}

if (emailToggleVisibility && settingEmailKey) {
  emailToggleVisibility.addEventListener("click", () => {
    settingEmailKey.type = settingEmailKey.type === "password" ? "text" : "password";
  });
}

// Save Settings Handler
if (settingsSaveBtn) {
  settingsSaveBtn.addEventListener("click", async () => {
    const enteredTgToken = settingTgToken ? settingTgToken.value.trim() : "";
    const enteredEmailKey = settingEmailKey ? settingEmailKey.value.trim() : "";

    const updatedSettings = {
      ...currentSettings,
      syncIntervalMinutes: settingSyncInterval ? (parseInt(settingSyncInterval.value, 10) || 60) : 60,
      telegram: {
        enabled: settingTgEnabled ? settingTgEnabled.checked : false,
        botToken: enteredTgToken ? enteredTgToken : (currentSettings.telegram?.botToken || ""),
        chatId: settingTgChatId ? settingTgChatId.value.trim() : ""
      },
      email: {
        enabled: settingEmailEnabled ? settingEmailEnabled.checked : false,
        apiKey: enteredEmailKey ? enteredEmailKey : (currentSettings.email?.apiKey || ""),
        toEmail: settingEmailTo ? settingEmailTo.value.trim() : "",
        fromEmail: settingEmailFrom ? settingEmailFrom.value.trim() : ""
      }
    };

    try {
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_SAVE_SETTINGS",
        settings: updatedSettings
      });

      if (res && res.ok) {
        currentSettings = res.settings;
        showToast("Push alert settings saved successfully!", "✓");
        closeSettingsModal();
      } else {
        showToast("Error saving settings", "✕");
      }
    } catch (err) {
      console.error("Save settings error:", err);
      showToast("Failed to save settings", "✕");
    }
  });
}

// Telegram Test Ping Handler
if (btnTestTelegram) {
  btnTestTelegram.addEventListener("click", async () => {
    const token = (settingTgToken ? settingTgToken.value.trim() : "") || currentSettings.telegram?.botToken;
    const chatId = (settingTgChatId ? settingTgChatId.value.trim() : "") || currentSettings.telegram?.chatId;

    if (!token || !chatId) {
      if (tgTestStatus) {
        tgTestStatus.textContent = "Please provide both Bot Token and Chat ID.";
        tgTestStatus.className = "test-status error";
      }
      return;
    }

    btnTestTelegram.disabled = true;
    if (tgTestStatus) {
      tgTestStatus.textContent = "Sending test ping...";
      tgTestStatus.className = "test-status";
    }

    try {
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_TEST_TELEGRAM",
        botToken: token,
        chatId: chatId
      });

      if (res && res.ok) {
        if (tgTestStatus) {
          tgTestStatus.textContent = "✓ Connected! Message received in Telegram.";
          tgTestStatus.className = "test-status success";
        }
        showToast("Telegram Ping Delivered!", "✈️");
      } else {
        if (tgTestStatus) {
          tgTestStatus.textContent = `✕ Failed: ${res?.error || "Check bot token/chat ID"}`;
          tgTestStatus.className = "test-status error";
        }
      }
    } catch (err) {
      if (tgTestStatus) {
        tgTestStatus.textContent = `✕ Network error: ${err.message || err}`;
        tgTestStatus.className = "test-status error";
      }
    } finally {
      btnTestTelegram.disabled = false;
    }
  });
}

// Email Test Handler
if (btnTestEmail) {
  btnTestEmail.addEventListener("click", async () => {
    const apiKey = (settingEmailKey ? settingEmailKey.value.trim() : "") || currentSettings.email?.apiKey;
    const toEmail = (settingEmailTo ? settingEmailTo.value.trim() : "") || currentSettings.email?.toEmail;
    const fromEmail = (settingEmailFrom ? settingEmailFrom.value.trim() : "") || currentSettings.email?.fromEmail;

    if (!apiKey || !toEmail) {
      if (emailTestStatus) {
        emailTestStatus.textContent = "Please provide both Resend API Key and Destination Email.";
        emailTestStatus.className = "test-status error";
      }
      return;
    }

    btnTestEmail.disabled = true;
    if (emailTestStatus) {
      emailTestStatus.textContent = "Sending test email...";
      emailTestStatus.className = "test-status";
    }

    try {
      const res = await chrome.runtime.sendMessage({
        type: "BOUNTYRADAR_TEST_EMAIL",
        apiKey: apiKey,
        toEmail: toEmail,
        fromEmail: fromEmail
      });

      if (res && res.ok) {
        if (emailTestStatus) {
          emailTestStatus.textContent = "✓ Sent! Check your inbox.";
          emailTestStatus.className = "test-status success";
        }
        showToast("Test Email Delivered!", "✉️");
      } else {
        if (emailTestStatus) {
          emailTestStatus.textContent = `✕ Failed: ${res?.error || "Check Resend API key"}`;
          emailTestStatus.className = "test-status error";
        }
      }
    } catch (err) {
      if (emailTestStatus) {
        emailTestStatus.textContent = `✕ Network error: ${err.message || err}`;
        emailTestStatus.className = "test-status error";
      }
    } finally {
      btnTestEmail.disabled = false;
    }
  });
}

// Initial boot
refreshState();
