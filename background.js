/**
 * BountyRadar Background Service Worker / Script
 * Handles:
 * - Periodic autonomous feed syncing & diff tracking
 * - In-app auto-update checking against GitHub releases
 * - Active tab target sniffer (instant scope detection)
 * - Hunter bookmarks & private recon notes persistence
 * - Desktop notifications & toolbar badge management
 */

if (typeof importScripts === "function") {
  try {
    importScripts("feeds.js");
  } catch (err) {
    console.error("[BountyRadar] Failed to load feeds.js:", err);
  }
}

const STORAGE_KEYS = {
  PROGRAMS: "BOUNTYRADAR_PROGRAMS",
  CUSTOM_TARGETS: "BOUNTYRADAR_CUSTOM_TARGETS",
  KNOWN_IDS: "BOUNTYRADAR_KNOWN_IDS",
  NOTIFIED_IDS: "BOUNTYRADAR_NOTIFIED_IDS",
  LAST_SYNC: "BOUNTYRADAR_LAST_SYNC",
  NEW_COUNT: "BOUNTYRADAR_NEW_COUNT",
  SETTINGS: "BOUNTYRADAR_SETTINGS",
  BOOKMARKS: "BOUNTYRADAR_BOOKMARKS",
  NOTES: "BOUNTYRADAR_NOTES",
  UPDATE_INFO: "BOUNTYRADAR_UPDATE_INFO",
  SCHEMA_VERSION: "BOUNTYRADAR_SCHEMA_VERSION"
};

const CURRENT_SCHEMA_VERSION = "1.5.3";

const UPDATE_CHECK_URL = "https://raw.githubusercontent.com/tejassroot/BountyRadar/main/version.json";
const ALARM_NAME = "bountyradar_periodic_sync";
const UPDATE_ALARM_NAME = "bountyradar_check_update";

let isSyncing = false;
let activeTabMatch = null;

async function getStorageData() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.PROGRAMS,
    STORAGE_KEYS.CUSTOM_TARGETS,
    STORAGE_KEYS.KNOWN_IDS,
    STORAGE_KEYS.NOTIFIED_IDS,
    STORAGE_KEYS.LAST_SYNC,
    STORAGE_KEYS.NEW_COUNT,
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.BOOKMARKS,
    STORAGE_KEYS.NOTES,
    STORAGE_KEYS.UPDATE_INFO
  ]);

  const defaultSettings = {
    syncIntervalMinutes: 60,
    notifications: true,
    securityTxtSniffer: true,
    telegram: { enabled: false, botToken: "", chatId: "" },
    email: { enabled: false, apiKey: "", toEmail: "", fromEmail: "" }
  };
  const storedSettings = data[STORAGE_KEYS.SETTINGS] || {};
  const settings = {
    ...defaultSettings,
    ...storedSettings,
    telegram: { ...defaultSettings.telegram, ...(storedSettings.telegram || {}) },
    email: { ...defaultSettings.email, ...(storedSettings.email || {}) }
  };

  const customTargets = Array.isArray(data[STORAGE_KEYS.CUSTOM_TARGETS]) ? data[STORAGE_KEYS.CUSTOM_TARGETS] : [];
  const storedPrograms = Array.isArray(data[STORAGE_KEYS.PROGRAMS]) ? data[STORAGE_KEYS.PROGRAMS] : [];
  const programs = [...customTargets, ...storedPrograms];

  return {
    programs,
    customTargets,
    knownIds: Array.isArray(data[STORAGE_KEYS.KNOWN_IDS]) ? new Set(data[STORAGE_KEYS.KNOWN_IDS]) : new Set(),
    notifiedIds: Array.isArray(data[STORAGE_KEYS.NOTIFIED_IDS]) ? new Set(data[STORAGE_KEYS.NOTIFIED_IDS]) : new Set(),
    lastSync: data[STORAGE_KEYS.LAST_SYNC] || 0,
    newCount: data[STORAGE_KEYS.NEW_COUNT] || 0,
    settings,
    bookmarks: Array.isArray(data[STORAGE_KEYS.BOOKMARKS]) ? data[STORAGE_KEYS.BOOKMARKS] : [],
    notes: data[STORAGE_KEYS.NOTES] || {},
    updateInfo: data[STORAGE_KEYS.UPDATE_INFO] || null,
    activeTabMatch
  };
}

async function updateBadge(count) {
  if (activeTabMatch) {
    // If currently browsing an active in-scope target, keep target icon
    return;
  }
  try {
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
      await chrome.action.setBadgeText({ text: String(count) });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
  } catch (err) {
    console.debug("Badge update skipped:", err);
  }
}

// Version comparison utility supporting "v" prefixes and semantic suffixes
function compareVersions(v1, v2) {
  const sanitize = (v) => String(v || "0").replace(/^[^\d]+/, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const p1 = sanitize(v1);
  const p2 = sanitize(v2);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const num1 = p1[i] || 0;
    const num2 = p2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

// In-app Auto-Update Checker against GitHub
async function checkExtensionUpdate() {
  try {
    const res = await fetch(`${UPDATE_CHECK_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const remote = await res.json();
    const manifest = chrome.runtime.getManifest();
    const localVersion = manifest.version;

    if (remote && remote.version && compareVersions(remote.version, localVersion) > 0) {
      const updateData = {
        hasUpdate: true,
        currentVersion: localVersion,
        newVersion: remote.version,
        name: remote.name || `BountyRadar v${remote.version}`,
        downloadUrl: remote.downloadUrl || "https://github.com/tejassroot/BountyRadar/releases/latest",
        zipUrl: remote.zipUrl || "https://raw.githubusercontent.com/tejassroot/BountyRadar/main/dist/bountyradar-latest.zip",
        changelog: remote.changelog || [],
        checkedAt: Date.now()
      };
      await chrome.storage.local.set({ [STORAGE_KEYS.UPDATE_INFO]: updateData });

      if (chrome.notifications) {
        chrome.notifications.create("bountyradar_new_release", {
          type: "basic",
          iconUrl: "icons/icon128.png",
          title: "BountyRadar Update Available! 🚀",
          message: `Version ${remote.version} is available on GitHub with fresh features!`
        });
      }
      return updateData;
    } else {
      await chrome.storage.local.remove(STORAGE_KEYS.UPDATE_INFO);
      return { hasUpdate: false, currentVersion: localVersion };
    }
  } catch (err) {
    console.debug("Update check skipped:", err);
    return null;
  }
}

// Matcher & shared infrastructure lists are provided by feeds.js (loaded via importScripts / background.scripts).
if (typeof matchDomainAgainstPrograms !== "function") {
  globalThis.matchDomainAgainstPrograms = () => null;
}

// ==========================================================================
// RFC 9116 security.txt Passive Sniffer & Parser
// ==========================================================================
const securityTxtCache = new Map();
const SECTXT_CACHE_TTL = 12 * 60 * 60 * 1000; // 12-hour TTL to prevent redundant requests

function parseSecurityTxt(rawText, sourceUrl, host) {
  if (!rawText || typeof rawText !== "string") return null;

  const trimmed = rawText.trim();
  const lower = trimmed.toLowerCase();
  // Reject HTML / XML / SVG false positives and soft-404 / error responses
  if (
    trimmed.startsWith("<") ||
    lower === "invalid host" ||
    lower.includes("invalid host") ||
    /<html[\s>]/i.test(trimmed) ||
    /<body[\s>]/i.test(trimmed) ||
    /<head[\s>]/i.test(trimmed) ||
    /<script[\s>]/i.test(trimmed) ||
    /<svg[\s>]/i.test(trimmed) ||
    /<!doctype/i.test(trimmed) ||
    /<\?xml/i.test(trimmed) ||
    /^\s*\{[\s\S]*"(?:error|message|status)"/i.test(trimmed) ||
    /\b(?:404\s+not\s+found|page\s+not\s+found|cannot\s+get\s+\/)\b/i.test(lower.slice(0, 512))
  ) {
    return null;
  }

  const lines = trimmed.split(/\r?\n/);
  const contacts = [];
  let policy = null;
  let encryption = null;
  let acknowledgments = null;
  let hiring = null;
  let expires = null;
  let preferredLanguages = null;
  let canonical = null;

  let inPgpSignature = false;

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    // Handle OpenPGP cleartext signature boundaries
    if (line.startsWith("-----BEGIN PGP SIGNATURE-----")) {
      inPgpSignature = true;
      continue;
    }
    if (line.startsWith("-----END PGP SIGNATURE-----")) {
      inPgpSignature = false;
      continue;
    }
    if (inPgpSignature) continue;
    if (line.startsWith("-----BEGIN PGP SIGNED MESSAGE-----") || line.startsWith("Hash:")) {
      continue;
    }

    // Skip comment lines
    if (line.startsWith("#")) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();
    if (!value) continue;

    switch (directive) {
      case "contact":
        // RFC 9116 Section 2.5.3 requires Contact values to be URIs (mailto:, https://, http://, tel:)
        if (/^(?:mailto:|https?:\/\/|tel:)/i.test(value)) {
          contacts.push(value);
        }
        break;
      case "policy":
        if (!policy && /^https?:\/\//i.test(value)) policy = value;
        break;
      case "encryption":
        if (!encryption) encryption = value;
        break;
      case "acknowledgments":
      case "acknowledgements":
        if (!acknowledgments) acknowledgments = value;
        break;
      case "hiring":
        if (!hiring) hiring = value;
        break;
      case "expires":
        if (!expires) expires = value;
        break;
      case "preferred-languages":
        if (!preferredLanguages) preferredLanguages = value;
        break;
      case "canonical":
        if (!canonical) canonical = value;
        break;
    }
  }

  // RFC 9116 Section 2.5.3 mandates at least one valid Contact directive
  if (contacts.length === 0) {
    return null;
  }

  // Ignore SaaS-inherited boilerplate policies (WordPress.com, Blogspot, Statuspage, Moodle) on customer domains
  if (policy && typeof isInheritedSaasPolicy === "function" && isInheritedSaasPolicy(policy, host)) {
    return null;
  }

  let isExpired = false;
  let expiresDate = null;
  if (expires) {
    try {
      const d = new Date(expires);
      if (!isNaN(d.getTime())) {
        expiresDate = d.toISOString();
        isExpired = d.getTime() < Date.now();
      }
    } catch (_) {}
  }

  return {
    raw: rawText,
    url: sourceUrl,
    host: host || "",
    contacts,
    primaryContact: contacts[0] || null,
    policy,
    encryption,
    acknowledgments,
    hiring,
    expires,
    expiresDate,
    isExpired,
    preferredLanguages,
    canonical
  };
}

async function fetchSecurityTxt(host) {
  if (!host || typeof host !== "string") return null;
  const cleanHost = host.toLowerCase().trim().replace(/^www\./, "");

  // Exclude non-routable, internal, or IP hostnames
  if (
    cleanHost === "localhost" ||
    cleanHost.endsWith(".local") ||
    cleanHost.endsWith(".internal") ||
    cleanHost.endsWith(".onion") ||
    !cleanHost.includes(".") ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(cleanHost) ||
    cleanHost.includes(":")
  ) {
    return null;
  }

  const cached = securityTxtCache.get(cleanHost);
  if (cached && (Date.now() - cached.timestamp < SECTXT_CACHE_TTL)) {
    return cached.data;
  }

  function getRootDomain(h) {
    if (!h) return null;
    if (typeof getRootDomainAndOrg === "function") {
      const parsed = getRootDomainAndOrg(h);
      if (parsed && parsed.root) return parsed.root;
    }
    const parts = h.split(".").filter(Boolean);
    if (parts.length <= 2) return h;
    const secondTld = parts[parts.length - 2];
    const topTld = parts[parts.length - 1];
    const multiPartTlds = new Set([
      "co", "com", "net", "org", "gov", "gob", "gouv", "govt", "gub", "go", "gv",
      "or", "ne", "ac", "edu", "ed", "gr", "lg", "asso", "nom", "nic", "gc",
      "bund", "admin", "mil", "sch", "k12", "bel", "jus", "leg", "adv", "eng", "asn", "muni"
    ]);
    if (multiPartTlds.has(secondTld) && (topTld.length === 2 || topTld.startsWith("xn--"))) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }

  // Never probe bare multi-tenant shared infrastructure roots (e.g. github.io, b-cdn.net, googleapis.com)
  if (
    typeof SHARED_INFRASTRUCTURE_ROOTS !== "undefined" &&
    SHARED_INFRASTRUCTURE_ROOTS.has(cleanHost) &&
    (typeof PLATFORM_VENDOR_MAP === "undefined" || !PLATFORM_VENDOR_MAP[cleanHost])
  ) {
    return null;
  }

  const rootHost = getRootDomain(cleanHost);
  const testHosts = [cleanHost];
  if (
    rootHost &&
    rootHost !== cleanHost &&
    !testHosts.includes(rootHost) &&
    (typeof SHARED_INFRASTRUCTURE_ROOTS === "undefined" || !SHARED_INFRASTRUCTURE_ROOTS.has(rootHost))
  ) {
    testHosts.push(rootHost);
  }

  for (const h of testHosts) {
    const urls = [
      `https://${h}/.well-known/security.txt`,
      `https://${h}/security.txt`
    ];

    for (const url of urls) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch(url, {
          method: "GET",
          signal: controller.signal,
          headers: { "Accept": "text/plain, text/*;q=0.9" },
          cache: "no-store",
          redirect: "follow"
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          // Verify redirects did not land on a soft-404, login page, or off-domain SaaS/CDN host
          if (res.url) {
            try {
              const finalU = new URL(res.url);
              const finalHost = finalU.hostname.toLowerCase().replace(/^www\./, "");
              const expectedHost = h.replace(/^www\./, "");
              const sameDomain = finalHost === expectedHost ||
                (rootHost && (finalHost === rootHost || finalHost.endsWith("." + rootHost)));
              const isSecurityPath = /\/security\.txt$/i.test(finalU.pathname);
              if (!sameDomain || !isSecurityPath) {
                continue;
              }
            } catch (_) {
              continue;
            }
          }

          const contentType = (res.headers.get("content-type") || "").toLowerCase();
          if (
            contentType.includes("text/html") ||
            contentType.includes("application/xhtml") ||
            contentType.includes("application/json") ||
            contentType.includes("application/xml") ||
            contentType.includes("text/xml") ||
            contentType.includes("application/javascript") ||
            contentType.includes("text/javascript") ||
            contentType.includes("text/css") ||
            contentType.includes("application/pdf") ||
            contentType.includes("image/")
          ) {
            continue;
          }

          const contentLength = parseInt(res.headers.get("content-length") || "0", 10);
          if (contentLength > 131072) {
            continue;
          }

          const rawText = await res.text();
          if (rawText.toLowerCase().includes("invalid host")) {
            continue;
          }
          const text = rawText.slice(0, 131072);
          const parsed = parseSecurityTxt(text, url, cleanHost);
          if (parsed) {
            securityTxtCache.set(cleanHost, { data: parsed, timestamp: Date.now() });
            return parsed;
          }
        }
      } catch (_) {
        // Network timeout / connection reset / CORS error -> proceed
      }
    }
  }

  // Cache null result to prevent repetitive network probes
  securityTxtCache.set(cleanHost, { data: null, timestamp: Date.now() });
  return null;
}

async function isTabStillActive(tabId) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs && tabs.length > 0 && tabs[0].id === tabId;
  } catch (_) {
    return true;
  }
}

async function evaluateTab(tabId, url) {
  if (!url || !url.startsWith("http")) {
    activeTabMatch = null;
    const { newCount } = await getStorageData();
    updateBadge(newCount);
    try {
      chrome.action.setTitle({ title: "BountyRadar" });
    } catch (_) {}
    return;
  }

  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const { programs, newCount } = await getStorageData();
    const matched = matchDomainAgainstPrograms(host, programs);

    if (matched) {
      if (!(await isTabStillActive(tabId))) return;

      activeTabMatch = {
        host,
        program: matched,
        matchedAt: Date.now()
      };
      await chrome.action.setBadgeBackgroundColor({ color: matched.hasBounty ? "#10b981" : "#06b6d4" });
      await chrome.action.setBadgeText({ text: matched.hasBounty ? "💰" : "🎯" });
      chrome.action.setTitle({
        title: `BountyRadar: 🎯 In-Scope [${matched.name}] (${matched.hasBounty ? "Bounty" : "VDP"})`
      });

      // Passive check for security.txt to enrich matched program with direct PGP/contact details
      fetchSecurityTxt(host).then((secTxt) => {
        if (secTxt && activeTabMatch && activeTabMatch.host === host) {
          activeTabMatch.securityTxt = secTxt;
        }
      }).catch(() => {});
    } else {
      // Check passive RFC 9116 security.txt sniffer for unlisted VDP
      const secTxt = await fetchSecurityTxt(host);
      if (!(await isTabStillActive(tabId))) return;

      if (secTxt) {
        activeTabMatch = {
          host,
          isSecurityTxt: true,
          securityTxt: secTxt,
          matchedAt: Date.now()
        };
        if (secTxt.isExpired) {
          await chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
          await chrome.action.setBadgeText({ text: "EXP" });
          chrome.action.setTitle({
            title: `BountyRadar: ⚠️ Expired security.txt [${host}]`
          });
        } else {
          await chrome.action.setBadgeBackgroundColor({ color: "#0284c7" });
          await chrome.action.setBadgeText({ text: "📜" });
          chrome.action.setTitle({
            title: `BountyRadar: 📜 RFC 9116 VDP Found [${host}]`
          });
        }
      } else {
        activeTabMatch = null;
        updateBadge(newCount);
        chrome.action.setTitle({ title: "BountyRadar" });
      }
    }
  } catch (err) {
    console.debug("evaluateTab error:", err);
  }
}

// Listen to tab events for Active Tab Sniffer
chrome.tabs?.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab && tab.url) {
      evaluateTab(activeInfo.tabId, tab.url);
    }
  } catch (_) {}
});

chrome.tabs?.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active && tab.url) {
    evaluateTab(tabId, tab.url);
  }
});

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeTelegramHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendTelegramAlert(botToken, chatId, programs, isTest = false) {
  if (!botToken || !chatId) {
    return { ok: false, error: "Bot token or Chat ID is missing." };
  }

  let text = "";
  if (isTest) {
    text = `📡 <b>BountyRadar Connected!</b>\n\n` +
      `Your Telegram alert webhook integration is working properly.\n` +
      `You will receive immediate alerts whenever newly launched bug bounty programs or updated scopes are detected.`;
  } else {
    if (!programs || programs.length === 0) return { ok: true };
    const count = programs.length;
    text = `🚨 <b>BountyRadar Discovery Alert</b>\n` +
      `Found <b>${count}</b> newly discovered bug bounty program${count > 1 ? "s" : ""}!\n\n`;

    // Sort newest discovery first
    const sorted = programs.slice().sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0));
    const sample = sorted.slice(0, 6);
    sample.forEach((p, idx) => {
      let type = p.hasBounty ? "💰 Bounty" : "🎯 VDP";
      if (p.isEscalated) type += " (🔥 ESCALATED TO CASH)";
      if (p.isExpanded) type += " (⚡ SCOPE EXPANDED)";

      const host = p.isSelfHosted ? "🌐 Self-Hosted" : `🏢 ${escapeTelegramHtml(p.platform)}`;
      const name = escapeTelegramHtml(p.name || "Unknown");
      const url = escapeTelegramHtml(p.url || "#");
      text += `${idx + 1}. <b><a href="${url}">${name}</a></b>\n`;
      text += `• Status: ${type} | ${host}\n`;
      if (p.newDomainsAdded && p.newDomainsAdded.length > 0) {
        text += `• ⚡ <b>New Targets:</b> <code>${escapeTelegramHtml(p.newDomainsAdded.slice(0, 4).join(", "))}</code>\n`;
      } else if (p.domains && p.domains.length > 0) {
        const topDomains = escapeTelegramHtml(p.domains.slice(0, 3).join(", "));
        text += `• In-Scope: <code>${topDomains}</code>\n`;
      }
      text += `\n`;
    });

    if (count > sample.length) {
      text += `<i>...and ${count - sample.length} more new programs available in BountyRadar.</i>`;
    }
  }

  // Ensure message stays safely within Telegram's 4096 character limit
  if (text.length > 4000) {
    text = text.slice(0, 3950) + "...\n<i>(truncated)</i>";
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: "HTML",
        disable_web_page_preview: true
      })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || !result.ok) {
      const errMsg = result.description || `HTTP ${res.status}`;
      console.warn("Telegram alert failed:", errMsg);
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  } catch (err) {
    console.error("Error sending Telegram alert:", err);
    return { ok: false, error: String(err.message || err) };
  }
}

async function sendEmailAlert(apiKey, toEmail, programs, isTest = false, customFrom = "") {
  if (!apiKey || !toEmail) {
    return { ok: false, error: "Resend API key or recipient email is missing." };
  }

  let subject = "";
  let html = "";
  const fromAddress = (customFrom && customFrom.includes("@")) ? customFrom : "BountyRadar Alerts <onboarding@resend.dev>";

  if (isTest) {
    subject = "[BountyRadar] 📡 Alert Notification Test";
    html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; padding: 24px; background: #0b1120; color: #e2e8f0; border-radius: 8px; border: 1px solid rgba(56, 189, 248, 0.3);">
        <h2 style="color: #38bdf8; margin-top: 0;">📡 BountyRadar Connected!</h2>
        <p>Your email notification integration via Resend is working properly.</p>
        <p style="color: #94a3b8;">You will receive automated digest alerts whenever fresh bug bounty targets and newly published VDP scopes are detected.</p>
        <hr style="border: 0; border-top: 1px solid rgba(255,255,255,0.1); margin: 20px 0;" />
        <small style="color: #64748b;">BountyRadar Autonomous Discovery Engine</small>
      </div>
    `;
  } else {
    if (!programs || programs.length === 0) return { ok: true };
    const count = programs.length;
    subject = `[BountyRadar] 🔥 ${count} New Bug Bounty Programs Discovered`;
    let itemsHtml = "";
    const sorted = programs.slice().sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0));
    sorted.slice(0, 8).forEach((p) => {
      const type = p.hasBounty ? "💰 Bounty" : "🎯 VDP";
      const host = p.isSelfHosted ? "🌐 Self-Hosted" : escapeHtml(p.platform);
      const name = escapeHtml(p.name || "Unknown");
      const url = escapeHtml(p.url || "#");
      const domains = p.domains && p.domains.length > 0 ? escapeHtml(p.domains.slice(0, 3).join(", ")) : "Listed in policy";
      itemsHtml += `
        <li style="margin-bottom: 14px; background: #131b2e; padding: 12px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.06);">
          <strong style="font-size: 15px;"><a href="${url}" style="color: #38bdf8; text-decoration: none;">${name}</a></strong>
          <span style="color: #94a3b8; font-size: 12px; margin-left: 8px;">(${host})</span><br/>
          <span style="display: inline-block; margin-top: 4px; font-size: 12px; color: #10b981;">${type}</span><br/>
          <code style="background: rgba(0,0,0,0.3); color: #cbd5e1; padding: 2px 6px; border-radius: 4px; font-size: 12px;">${domains}</code>
        </li>
      `;
    });

    html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; padding: 24px; background: #0b1120; color: #e2e8f0; border-radius: 8px;">
        <h2 style="color: #38bdf8; margin-top: 0;">🚨 Fresh Bug Bounty Targets Found</h2>
        <p>BountyRadar detected <strong>${count}</strong> newly added or escalated programs:</p>
        <ul style="list-style: none; padding-left: 0;">
          ${itemsHtml}
        </ul>
        ${count > 8 ? `<p style="color: #94a3b8;"><em>...plus ${count - 8} more programs available in the BountyRadar extension.</em></p>` : ""}
        <hr style="border: 0; border-top: 1px solid rgba(255,255,255,0.1); margin: 20px 0;" />
        <small style="color: #64748b;">BountyRadar Autonomous Discovery Engine</small>
      </div>
    `;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [toEmail],
        subject: subject,
        html: html
      })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = result.message || `HTTP ${res.status}`;
      console.warn("Resend email alert failed:", errMsg);
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  } catch (err) {
    console.error("Error sending email alert:", err);
    return { ok: false, error: String(err.message || err) };
  }
}

async function reconcileStorageSchema() {
  try {
    const data = await chrome.storage.local.get([
      STORAGE_KEYS.SCHEMA_VERSION,
      STORAGE_KEYS.PROGRAMS,
      STORAGE_KEYS.CUSTOM_TARGETS
    ]);
    if (data[STORAGE_KEYS.SCHEMA_VERSION] === CURRENT_SCHEMA_VERSION) {
      return false;
    }

    const sanitizeList = (list) => {
      if (!Array.isArray(list)) return [];
      const out = [];
      for (const p of list) {
        if (!p || p.platform === "Target Asset" || p.isTargetAsset) continue;
        if (typeof isInheritedSaasPolicy === "function" && isInheritedSaasPolicy(p.url, p.name)) continue;
        const cleanedDomains = Array.isArray(p.domains) && typeof cleanDomain === "function"
          ? Array.from(new Set(p.domains.map(d => cleanDomain(d, p.name)).filter(Boolean)))
          : (Array.isArray(p.domains) ? p.domains : []);
        out.push({
          ...p,
          domains: cleanedDomains,
          isNew: false,
          isNewProgram: false,
          isEscalated: false,
          isExpanded: false,
          newDomainsAdded: []
        });
      }
      return out;
    };

    const cleanedPrograms = sanitizeList(data[STORAGE_KEYS.PROGRAMS]);
    const cleanedCustom = sanitizeList(data[STORAGE_KEYS.CUSTOM_TARGETS]);
    securityTxtCache.clear();

    await chrome.storage.local.set({
      [STORAGE_KEYS.PROGRAMS]: cleanedPrograms,
      [STORAGE_KEYS.CUSTOM_TARGETS]: cleanedCustom,
      [STORAGE_KEYS.NEW_COUNT]: 0,
      [STORAGE_KEYS.SCHEMA_VERSION]: CURRENT_SCHEMA_VERSION
    });
    await updateBadge(0);
    return true;
  } catch (err) {
    console.debug("Schema reconciliation error:", err);
    return false;
  }
}

async function syncFeeds(isPeriodic = false, silentRebaseline = false) {
  if (isSyncing) return { status: "already_syncing" };
  isSyncing = true;

  try {
    const migrated = await reconcileStorageSchema();
    const effectiveSilent = silentRebaseline || migrated;
    const { programs: currentPrograms, knownIds, notifiedIds, settings } = await getStorageData();
    const fetched = await fetchAllFeeds();
    if (!fetched || fetched.length === 0) {
      isSyncing = false;
      return { status: "empty_or_failed" };
    }

    const now = Date.now();
    const isFirstRun = knownIds.size === 0 || effectiveSilent;
    const updatedPrograms = [];
    const updatedKnownIds = new Set(knownIds);
    const updatedNotifiedIds = new Set(notifiedIds);
    const justDiscovered = [];
    let newlyFoundCount = 0;
    let newSelfHostedCount = 0;

    const currentMap = new Map();
    for (const p of currentPrograms) {
      currentMap.set(p.id.toLowerCase(), p);
    }

    for (const item of fetched) {
      if (!item || item.platform === "Target Asset" || item.isTargetAsset) continue;
      const key = item.id.toLowerCase();
      const existing = currentMap.get(key);

      if (!existing && !isFirstRun) {
        newlyFoundCount++;
        if (item.isSelfHosted) newSelfHostedCount++;
        updatedKnownIds.add(key);
        const newProg = {
          ...item,
          firstSeen: now,
          isNew: true,
          isNewProgram: true
        };
        updatedPrograms.push(newProg);
        justDiscovered.push(newProg);
      } else if (existing) {
        // 1. Check if bounty escalated from VDP
        const wasVdpOnly = !existing.hasBounty && item.hasBounty;

        // 2. Check if NEW target domains/scopes were added
        const existingDomains = Array.isArray(existing.domains) ? existing.domains : [];
        const itemDomains = Array.isArray(item.domains) ? item.domains : [];
        const newDomainsAdded = itemDomains.filter((d) => !existingDomains.includes(d));
        const hasScopeExpansion = newDomainsAdded.length > 0 && !isFirstRun;

        const isFresh = wasVdpOnly || hasScopeExpansion;

        if (isFresh && !isFirstRun) {
          newlyFoundCount++;
          justDiscovered.push({
            ...item,
            firstSeen: now,
            isNew: true,
            isEscalated: wasVdpOnly,
            isExpanded: hasScopeExpansion,
            newDomainsAdded
          });
        }
        updatedPrograms.push({
          ...item,
          firstSeen: existing.firstSeen || now,
          isNew: effectiveSilent ? false : (existing.isNew || isFresh),
          isEscalated: effectiveSilent ? false : (item.hasBounty ? (wasVdpOnly || existing.isEscalated) : false),
          isExpanded: effectiveSilent ? false : (hasScopeExpansion || existing.isExpanded),
          newDomainsAdded: effectiveSilent ? [] : (hasScopeExpansion ? newDomainsAdded : (existing.newDomainsAdded || []))
        });
      } else {
        // First run baseline: mark existing feeds
        updatedKnownIds.add(key);
        updatedNotifiedIds.add(key);
        // On initial install (not silent migration), surface the top 15 highest-value bounty programs as initial fresh discoveries
        const isInitialFresh = !effectiveSilent && isFirstRun && item.hasBounty && item.domains && item.domains.length >= 3 && newlyFoundCount < 15;
        if (isInitialFresh) {
          newlyFoundCount++;
        }
        updatedPrograms.push({
          ...item,
          firstSeen: now,
          isNew: isInitialFresh,
          isNewProgram: isInitialFresh
        });
      }
    }

    updatedPrograms.sort((a, b) => {
      if (a.isNew && !b.isNew) return -1;
      if (!a.isNew && b.isNew) return 1;
      return a.name.localeCompare(b.name);
    });

    const totalNewCount = newlyFoundCount;

    await chrome.storage.local.set({
      [STORAGE_KEYS.PROGRAMS]: updatedPrograms,
      [STORAGE_KEYS.KNOWN_IDS]: Array.from(updatedKnownIds),
      [STORAGE_KEYS.NOTIFIED_IDS]: Array.from(updatedNotifiedIds),
      [STORAGE_KEYS.LAST_SYNC]: now,
      [STORAGE_KEYS.NEW_COUNT]: totalNewCount
    });

    await updateBadge(totalNewCount);

    if (totalNewCount > 0) {
      if (settings.notifications && chrome.notifications) {
        const msg = newSelfHostedCount > 0
          ? `Found ${totalNewCount} new bug bounty programs (${newSelfHostedCount} self-hosted)!`
          : `Found ${totalNewCount} new bug bounty programs!`;

        chrome.notifications.create({
          type: "basic",
          iconUrl: "icons/icon128.png",
          title: "BountyRadar Discovery",
          message: msg
        });
      }

      // External Push Alerts (Telegram & Email) strictly on BRAND NEW discoveries
      if (!isFirstRun && justDiscovered.length > 0) {
        const unnotified = justDiscovered.filter((p) => !notifiedIds.has(p.id.toLowerCase()));
        if (unnotified.length > 0) {
          unnotified.sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0));

          if (settings.telegram?.enabled && settings.telegram?.botToken && settings.telegram?.chatId) {
            sendTelegramAlert(settings.telegram.botToken, settings.telegram.chatId, unnotified).catch((err) => {
              console.debug("Background Telegram alert failed:", err);
            });
          }
          if (settings.email?.enabled && settings.email?.apiKey && settings.email?.toEmail) {
            sendEmailAlert(settings.email.apiKey, settings.email.toEmail, unnotified, false, settings.email.fromEmail).catch((err) => {
              console.debug("Background Email alert failed:", err);
            });
          }

          for (const p of unnotified) {
            updatedNotifiedIds.add(p.id.toLowerCase());
          }
          await chrome.storage.local.set({
            [STORAGE_KEYS.NOTIFIED_IDS]: Array.from(updatedNotifiedIds)
          });
        }
      }
    }

    // Also run auto-update check during periodic sync
    checkExtensionUpdate();

    return {
      status: "success",
      total: updatedPrograms.length,
      newCount: totalNewCount,
      lastSync: now
    };
  } catch (err) {
    console.error("Error during feed sync:", err);
    return { status: "error", error: String(err) };
  } finally {
    isSyncing = false;
  }
}

async function markAllAsRead() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.PROGRAMS, STORAGE_KEYS.CUSTOM_TARGETS]);
  const storedPrograms = Array.isArray(data[STORAGE_KEYS.PROGRAMS]) ? data[STORAGE_KEYS.PROGRAMS] : [];
  const customTargets = Array.isArray(data[STORAGE_KEYS.CUSTOM_TARGETS]) ? data[STORAGE_KEYS.CUSTOM_TARGETS] : [];

  const cleanedPrograms = storedPrograms.map((p) => ({ ...p, isNew: false, isEscalated: false }));
  const cleanedCustom = customTargets.map((p) => ({ ...p, isNew: false, isEscalated: false }));

  await chrome.storage.local.set({
    [STORAGE_KEYS.PROGRAMS]: cleanedPrograms,
    [STORAGE_KEYS.CUSTOM_TARGETS]: cleanedCustom,
    [STORAGE_KEYS.NEW_COUNT]: 0
  });
  await updateBadge(0);
}

// Alarm initialization
async function setupAlarms() {
  const { settings } = await getStorageData();
  chrome.alarms.create(ALARM_NAME, {
    periodInMinutes: settings.syncIntervalMinutes || 360
  });
  // Check updates every 12 hours
  chrome.alarms.create(UPDATE_ALARM_NAME, {
    periodInMinutes: 720
  });
}

chrome.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    syncFeeds(true);
  } else if (alarm.name === UPDATE_ALARM_NAME) {
    checkExtensionUpdate();
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  const migrated = await reconcileStorageSchema();
  setupAlarms();
  syncFeeds(false, migrated);
  checkExtensionUpdate();
});

chrome.runtime.onStartup.addListener(async () => {
  const migrated = await reconcileStorageSchema();
  const { lastSync, programs } = await getStorageData();
  const oneHour = 60 * 60 * 1000;
  if (migrated || !lastSync || programs.length === 0 || Date.now() - lastSync > oneHour) {
    syncFeeds(true, migrated);
  }
  checkExtensionUpdate();
});

// Messaging interface
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "BOUNTYRADAR_GET_STATE") {
    getStorageData().then((state) => {
      sendResponse({
        ok: true,
        ...state,
        isSyncing
      });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_FORCE_SYNC") {
    syncFeeds(false).then((res) => {
      sendResponse({ ok: true, ...res });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_CHECK_UPDATE") {
    checkExtensionUpdate().then((updateInfo) => {
      sendResponse({ ok: true, updateInfo });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_MARK_READ") {
    markAllAsRead().then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_TOGGLE_BOOKMARK") {
    getStorageData().then(async ({ bookmarks }) => {
      const id = msg.id;
      let updated = [];
      if (bookmarks.includes(id)) {
        updated = bookmarks.filter((b) => b !== id);
      } else {
        updated = [...bookmarks, id];
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.BOOKMARKS]: updated });
      sendResponse({ ok: true, bookmarks: updated, isBookmarked: updated.includes(id) });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_SAVE_NOTE") {
    getStorageData().then(async ({ notes }) => {
      const updated = { ...notes };
      const noteContent = (msg.note || "").trim();
      if (noteContent) {
        updated[msg.id] = noteContent;
      } else {
        delete updated[msg.id];
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.NOTES]: updated });
      sendResponse({ ok: true, notes: updated });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_SAVE_SETTINGS") {
    getStorageData().then(async ({ settings: currentSettings }) => {
      const newSettings = {
        ...currentSettings,
        ...(msg.settings || {})
      };
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: newSettings });
      if (newSettings.syncIntervalMinutes && chrome.alarms) {
        chrome.alarms.create(ALARM_NAME, {
          periodInMinutes: Number(newSettings.syncIntervalMinutes)
        });
      }
      sendResponse({ ok: true, settings: newSettings });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_TEST_TELEGRAM") {
    sendTelegramAlert(msg.botToken, msg.chatId, null, true).then((res) => {
      sendResponse(res);
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_TEST_EMAIL") {
    sendEmailAlert(msg.apiKey, msg.toEmail, null, true, msg.fromEmail).then((res) => {
      sendResponse(res);
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_CHECK_SECURITY_TXT") {
    fetchSecurityTxt(msg.host).then((secTxt) => {
      sendResponse({ ok: true, securityTxt: secTxt });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_SAVE_CUSTOM_TARGET") {
    getStorageData().then(async ({ customTargets, bookmarks }) => {
      const target = msg.target;
      if (!target || !target.id) {
        sendResponse({ ok: false, error: "Invalid target" });
        return;
      }
      const existing = (customTargets || []).filter((t) => t.id !== target.id);
      const updatedTargets = [target, ...existing];
      const updatedBookmarks = bookmarks.includes(target.id) ? bookmarks : [target.id, ...bookmarks];

      await chrome.storage.local.set({
        [STORAGE_KEYS.CUSTOM_TARGETS]: updatedTargets,
        [STORAGE_KEYS.BOOKMARKS]: updatedBookmarks
      });

      sendResponse({ ok: true, customTargets: updatedTargets, bookmarks: updatedBookmarks });
    });
    return true;
  }

  if (msg.type === "BOUNTYRADAR_DELETE_CUSTOM_TARGET") {
    getStorageData().then(async ({ customTargets, bookmarks }) => {
      const id = msg.id;
      const updatedTargets = (customTargets || []).filter((t) => t.id !== id);
      const updatedBookmarks = (bookmarks || []).filter((b) => b !== id);

      await chrome.storage.local.set({
        [STORAGE_KEYS.CUSTOM_TARGETS]: updatedTargets,
        [STORAGE_KEYS.BOOKMARKS]: updatedBookmarks
      });

      sendResponse({ ok: true, customTargets: updatedTargets, bookmarks: updatedBookmarks });
    });
    return true;
  }

  return false;
});
