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
const { fetchAllFeeds } = require("./feeds.js");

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

function loadKnownIds() {
  if (fs.existsSync(CACHE_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
      return new Set(Array.isArray(data) ? data : data.ids || []);
    } catch (_) {}
  }
  return new Set();
}

function saveKnownIds(idsSet) {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(Array.from(idsSet), null, 2));
  } catch (err) {
    log(`[-] Failed saving cache: ${err.message}`);
  }
}

async function scrapeCycle() {
  log("==========================================================");
  log("📡 Starting 24/7 Autonomous Bug Bounty Scraper Cycle...");
  log("==========================================================");

  const knownIds = loadKnownIds();
  const isFirstRun = knownIds.size === 0;

  try {
    const startTime = Date.now();
    const programs = await fetchAllFeeds();
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    log(`[+] Scraped ${programs.length.toLocaleString()} verified programs in ${duration}s`);

    const freshDiscoveries = [];
    let newKnownCount = 0;

    for (const prog of programs) {
      const id = String(prog.id || prog.url).toLowerCase();
      if (!knownIds.has(id)) {
        knownIds.add(id);
        newKnownCount++;
        if (!isFirstRun) {
          freshDiscoveries.push(prog);
        }
      }
    }

    saveKnownIds(knownIds);

    if (isFirstRun) {
      log(`[i] Baseline initialized: ${knownIds.size.toLocaleString()} programs indexed. Monitoring for new drops 24/7.`);
    } else if (freshDiscoveries.length > 0) {
      log(`🔥 ALERT: Discovered ${freshDiscoveries.length} NEW programs!`);

      for (const p of freshDiscoveries) {
        const rew = p.maxReward ? `💰 Up to $${Number(p.maxReward).toLocaleString()}` : (p.hasBounty ? "💰 Cash Bounty" : "🎯 VDP");
        log(`   → [${p.platform || 'Self-Hosted'}] ${p.name || p.company} (${rew}) - ${p.url}`);

        if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
          const msg = `🚨 <b>New Bug Bounty Scope Discovered!</b>\n\n` +
            `🏢 <b>Company:</b> ${p.name || p.company}\n` +
            `⚡ <b>Platform:</b> ${p.platform || "Self-Hosted"}\n` +
            `💵 <b>Reward:</b> ${rew}\n` +
            `🌐 <b>Target Scope:</b> ${(p.domains || []).slice(0, 3).join(", ") || "Web Scope"}\n` +
            `🔗 <b>Policy:</b> <a href="${p.url}">View Program Rules</a>`;
          await sendTelegramNotification(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, msg);
        }
      }
    } else {
      log(`[✓] Cycle complete. No new programs since last check. All ${knownIds.size.toLocaleString()} targets current.`);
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
