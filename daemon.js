#!/usr/bin/env node
/**
 * BountyRadar 24/7 Autonomous Scraper Daemon
 * Runs headless in terminal/systemd:
 * - Scrapes HackerOne, Bugcrowd, Intigriti, YesWeHack, Disclose.io, ProjectDiscovery
 * - Continuous 24/7 polling loop with diff tracking
 * - Dispatches instant Telegram alerts on newly dropped programs and bounty escalations
 */

const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");

const fs = require("fs");
const path = require("path");
const { fetchAllFeeds, cleanDomain, isInheritedSaasPolicy } = require("./feeds.js");

const INTERVAL_MINUTES = parseInt(process.env.SCRAPE_INTERVAL_MINUTES || "30", 10);
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";
const CACHE_DIR = path.join(__dirname, "dist");
const CACHE_FILE = path.join(CACHE_DIR, "known-programs.json");
const LOG_DIR = path.join(__dirname, "logs");
const LOG_FILE = path.join(LOG_DIR, "scraper.log");

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(LOG_DIR, { recursive: true });

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n");
  } catch (_) {}
}

async function sendTelegramNotification(token, chatId, text) {
  if (!token || !chatId) return;
  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: false
      })
    });
    if (!res.ok) {
      log(`[-] Telegram error: HTTP ${res.status}`);
    }
  } catch (err) {
    log(`[-] Telegram dispatch failed: ${err.message}`);
  }
}

function escapeTelegramHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function loadKnownPrograms() {
  if (fs.existsSync(CACHE_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
      if (Array.isArray(data)) {
        const map = new Map();
        for (const id of data) {
          map.set(String(id).toLowerCase(), { hasBounty: false, domains: [] });
        }
        return map;
      } else if (typeof data === "object" && data !== null) {
        const map = new Map();
        for (const [k, v] of Object.entries(data)) {
          if (v && isInheritedSaasPolicy && isInheritedSaasPolicy(v.url, v.name)) continue;
          const rawDomains = Array.isArray(v && v.domains) ? v.domains : [];
          const progName = (v && v.name) || "";
          // Purge any legacy subdomains or invalid domains from cached records
          const cleanedDomains = Array.from(new Set(rawDomains.map(d => cleanDomain(d, progName)).filter(Boolean)));
          map.set(k.toLowerCase(), {
            id: v && v.id,
            name: v && v.name,
            url: v && v.url,
            platform: v && v.platform,
            hasBounty: Boolean(v && v.hasBounty),
            domains: cleanedDomains
          });
        }
        return map;
      }
    } catch (_) {}
  }
  return new Map();
}

function saveKnownPrograms(progMap) {
  try {
    const obj = {};
    for (const [k, v] of progMap.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(CACHE_FILE, JSON.stringify(obj, null, 2));
  } catch (err) {
    log(`[-] Failed saving cache: ${err.message}`);
  }
}

async function scrapeCycle() {
  log("==========================================================");
  log("📡 Starting 24/7 Autonomous Bug Bounty Scraper Cycle...");
  log("==========================================================");

  const isRebaseline = process.argv.includes("--rebaseline");
  const knownMap = isRebaseline ? new Map() : loadKnownPrograms();
  const isFirstRun = knownMap.size === 0;

  try {
    const startTime = Date.now();
    const programs = await fetchAllFeeds();
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    log(`[+] Scraped ${programs.length.toLocaleString()} verified programs in ${duration}s`);

    const freshPrograms = [];
    const expandedPrograms = [];
    const escalatedPrograms = [];

    for (const prog of programs) {
      if (!prog || prog.platform === "Target Asset" || prog.isTargetAsset) continue;
      const id = String(prog.id || prog.url).toLowerCase();
      const existing = knownMap.get(id);
      const progDomains = Array.isArray(prog.domains) ? prog.domains : [];

      if (!existing) {
        knownMap.set(id, {
          id: prog.id,
          name: prog.name,
          url: prog.url,
          platform: prog.platform,
          hasBounty: Boolean(prog.hasBounty),
          domains: progDomains
        });
        if (!isFirstRun) {
          freshPrograms.push(prog);
        }
      } else {
        const wasVdpOnly = !existing.hasBounty && Boolean(prog.hasBounty);
        const existingDomains = Array.isArray(existing.domains) ? existing.domains : [];
        const newDomains = progDomains.filter((d) => !existingDomains.includes(d));

        if (!isFirstRun && wasVdpOnly) {
          escalatedPrograms.push(prog);
        }
        if (!isFirstRun && newDomains.length > 0) {
          expandedPrograms.push({
            ...prog,
            newDomainsAdded: newDomains
          });
        }

        knownMap.set(id, {
          id: prog.id,
          name: prog.name,
          url: prog.url,
          platform: prog.platform,
          hasBounty: Boolean(prog.hasBounty),
          domains: progDomains
        });
      }
    }

    saveKnownPrograms(knownMap);

    if (isFirstRun) {
      log(`[i] Baseline initialized: ${knownMap.size.toLocaleString()} programs indexed. Monitoring for new drops 24/7.`);
    } else {
      let totalAlerts = freshPrograms.length + expandedPrograms.length + escalatedPrograms.length;

      const formatRewardLabel = (p) => {
        const perks = [];
        if (p.hasSwag) perks.push("🎁 Swag");
        if (p.hasHallOfFame || p.hallOfFameUrl) perks.push("🏆 HoF");
        let base = p.hasBounty ? "💰 Cash Bounty" : "🎯 VDP";
        if (p.maxReward !== undefined && p.maxReward !== null && p.maxReward !== "") {
          if (typeof p.maxReward === "number" && Number.isFinite(p.maxReward) && p.maxReward > 0) {
            base = `💰 Up to $${p.maxReward.toLocaleString()}`;
          } else {
            const raw = String(p.maxReward).trim();
            const numeric = Number(raw.replace(/,/g, ""));
            if (/^\d+(\.\d+)?$/.test(raw.replace(/,/g, "")) && Number.isFinite(numeric) && numeric > 0) {
              base = `💰 Up to $${numeric.toLocaleString()}`;
            } else if (raw) {
              base = `💰 ${raw}`;
            }
          }
        }
        return perks.length ? `${base} + ${perks.join(" ")}` : base;
      };

      // 1. Newly launched programs
      if (freshPrograms.length > 0) {
        log(`🔥 ALERT: Discovered ${freshPrograms.length} NEW programs!`);
        for (const p of freshPrograms) {
          const rew = formatRewardLabel(p);
          const regionLabel = p.country && p.country.code ? ` [${p.country.flag || "🌐"} ${p.country.code}]` : "";
          log(`   → [${p.platform || 'Self-Hosted'}]${regionLabel} ${p.name || p.company} (${rew}) - ${p.url}`);

          if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
            const regionText = p.country && p.country.name ? `${p.country.flag || "🌐"} ${p.country.name} (${p.country.code})` : "🌐 Global";
            const hofLine = p.hallOfFameUrl ? `\n🏆 <b>Hall of Fame:</b> <a href="${p.hallOfFameUrl}">View HoF</a>` : "";
            const swagLine = p.swagDetails ? `\n🎁 <b>Swag:</b> ${escapeTelegramHtml(p.swagDetails)}` : "";
            const msg = `🚨 <b>New Bug Bounty Program Discovered!</b>\n\n` +
              `🏢 <b>Company:</b> ${escapeTelegramHtml(p.name || p.company)}\n` +
              `⚡ <b>Platform:</b> ${escapeTelegramHtml(p.platform || "Self-Hosted")}\n` +
              `🌍 <b>Region:</b> ${escapeTelegramHtml(regionText)}\n` +
              `💵 <b>Reward:</b> ${escapeTelegramHtml(rew)}${swagLine}${hofLine}\n` +
              `🌐 <b>Target Scope:</b> <code>${escapeTelegramHtml((p.domains || []).slice(0, 4).join(", ") || "Web Scope")}</code>\n` +
              `🔗 <b>Policy:</b> <a href="${p.url}">View Program Rules</a>`;
            await sendTelegramNotification(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, msg);
          }
        }
      }

      // 2. Newly expanded scopes / domains
      if (expandedPrograms.length > 0) {
        log(`⚡ ALERT: ${expandedPrograms.length} programs EXPANDED SCOPE with new domains!`);
        for (const p of expandedPrograms) {
          log(`   → [Scope Expansion] ${p.name || p.company}: Added ${p.newDomainsAdded.join(", ")}`);
          if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
            const msg = `⚡ <b>Target Scope Expansion!</b>\n\n` +
              `🏢 <b>Company:</b> ${escapeTelegramHtml(p.name || p.company)}\n` +
              `⚡ <b>Platform:</b> ${escapeTelegramHtml(p.platform || "Self-Hosted")}\n` +
              `🎯 <b>New Targets:</b> <code>${escapeTelegramHtml(p.newDomainsAdded.slice(0, 5).join(", "))}</code>\n` +
              `🔗 <b>Policy:</b> <a href="${p.url}">View Updated Scope</a>`;
            await sendTelegramNotification(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, msg);
          }
        }
      }

      // 3. Bounty Escalations (VDP -> Cash)
      if (escalatedPrograms.length > 0) {
        log(`💰 ALERT: ${escalatedPrograms.length} programs ESCALATED to Cash Bounties!`);
        for (const p of escalatedPrograms) {
          log(`   → [Escalated to Bounty] ${p.name || p.company} - ${p.url}`);
          if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
            const msg = `💰 <b>Program Escalated to Cash Bounties!</b>\n\n` +
              `🏢 <b>Company:</b> ${escapeTelegramHtml(p.name || p.company)}\n` +
              `⚡ <b>Platform:</b> ${escapeTelegramHtml(p.platform || "Self-Hosted")}\n` +
              `💵 <b>Status:</b> Escalated from unpaid VDP to Cash Rewards\n` +
              `🔗 <b>Policy:</b> <a href="${p.url}">View Program Rules</a>`;
            await sendTelegramNotification(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, msg);
          }
        }
      }

      if (totalAlerts === 0) {
        log(`[✓] Cycle complete. No new programs or scope changes. All ${knownMap.size.toLocaleString()} targets current.`);
      }
    }
  } catch (err) {
    log(`[-] Scraping cycle error: ${err.message}`);
  }
}

async function main() {
  const isSingleRun = process.argv.includes("--once");

  log(`[+] BountyRadar 24/7 Scraper Daemon active (Cadence: Every ${INTERVAL_MINUTES} mins)`);
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    log("[+] Telegram notifications configured: ONLINE");
  } else {
    log("[i] Telegram notifications disabled (Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to enable).");
  }

  await scrapeCycle();

  if (isSingleRun) {
    process.exit(0);
  }

  setInterval(scrapeCycle, INTERVAL_MINUTES * 60 * 1000);
}

main().catch((err) => {
  console.error("Fatal daemon error:", err);
  process.exit(1);
});
