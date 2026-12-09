# BountyRadar 📡
> **Autonomous Fresh Bug Bounty & VDP Discovery Radar**  
> Discovers newly launched, self-hosted, and unlisted bug bounty programs in the background without needing to visit websites.

[![GitHub license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-success.svg)](manifest.json)
[![Supported Browsers](https://img.shields.io/badge/Browsers-Chrome%20%7C%20Firefox%20%7C%20Brave%20%7C%20Edge-purple.svg)](https://github.com/tejassroot/BountyRadar)

<p align="center">
  <img src="assets/images/bountyradar-hero.jpg" alt="BountyRadar Hero Banner" width="100%" />
</p>

---

## 📸 Interface & Live Radar Preview

<p align="center">
  <img src="assets/images/bountyradar-v12-showcase.png" alt="BountyRadar v1.2 Auto-Update & Active Scope Sniffer" width="370" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="assets/images/bountyradar-popup-ui.png" alt="BountyRadar Ultra-Pro Cyberpunk Bento UI" width="370" />
</p>

> **Left (v1.2 Showcase):** In-app auto-update notifications, **Active Tab Target Sniffer** (detects current browsing targets), ⭐ Bookmarks, 📝 Private Recon Notes, and multi-tool exports.  
> **Right:** Cyberpunk Bento Grid with 5 reactive metric cards (**13,757+ Programs**, **39,642+ Targets**, **852+ Fresh**, **1,586+ Self-Hosted**, **224+ Private**), global regional radar, and 1-click scope copy.

---

## ⚡ How It Works (Without Visiting Sites)

Traditional browser extensions require you to manually browse to target websites before they detect anything. **BountyRadar** inverts this model:

1. **Autonomous Feed Ingestion**: In the background, BountyRadar pulls from live global trackers: **Disclose.io (diodb)**, **HackerOne**, **Bugcrowd**, **ProjectDiscovery**, **Intigriti**, **YesWeHack**, plus **3,500+ in-scope Wildcards** and **36,000+ Target Domains**.
2. **Massive Index of 12,500+ Organizations & 30,000+ Targets**: Dynamically aggregates over **12,500+ verified bug bounty & VDP organizations** and **30,000+ in-scope target domains** across 20+ countries and sovereign extensions.
3. **🎯 Dedicated Wildcard Scope Radar**: Filter directly by wildcard targets (`*.example.com`) across 1,800+ programs for deep subdomain takeover & enumeration workflows.
4. **🌍 Global Country & TLD Regional Radar**: Automatically detects and tags programs by national domain extensions and sovereign regions (`🏛️ .gov`, `🇩🇪 .de`, `🇬🇧 .uk`, `🇳🇱 .nl`, `🇨🇭 .ch`, `🇮🇳 .in`, `🇦🇺 .au`, `🇨🇦 .ca`, `🇫🇷 .fr`, `🇪🇺 .eu`, `🎓 .edu`, `🇧🇷 .br`, `🌐 US/Global`).
5. **Zero-Click Auto-Sync**: Automatically checks and syncs live feeds on browser startup and popup launch—no manual buttons required.
6. **Diff & Fresh Discovery Engine**: Tracks newly added programs and flags them with `🔥 NEW`.
7. **1-Click Scope Copy**: Copy all in-scope domains formatted line-by-line, ready to pipe into `subfinder`, `httpx`, or `nuclei`.

---

## 🚀 Installation Guide

BountyRadar works identically on **Windows**, **Linux**, and **macOS** across any Chromium or Firefox-based browser.

### Step 1: Download the Repository

#### Option A: Via Git (Windows / Linux / macOS)
```bash
git clone https://github.com/tejassroot/BountyRadar.git
```

#### Option B: Download as ZIP (No Git Required)
1. Click the green **Code** button at the top of this repository.
2. Click **Download ZIP**.
3. Extract the downloaded `BountyRadar-main.zip` folder on your computer.

---

### Step 2: Load into Your Browser

#### 🌐 Google Chrome, Brave, Microsoft Edge, Opera (Windows & Linux)
> *Recommended: Stays permanently installed across all browser sessions.*

1. Open your browser and navigate to the extensions page:
   - **Chrome**: `chrome://extensions`
   - **Brave**: `brave://extensions`
   - **Edge**: `edge://extensions`
2. Toggle on **Developer mode** (switch in the top-right corner).
3. Click the **"Load unpacked"** button in the top-left corner.
4. Select the extracted `BountyRadar` folder (containing `manifest.json`).
5. **Done!** Click the puzzle icon (🧩) on your browser toolbar and pin **BountyRadar**.

---

#### 🦊 Mozilla Firefox (Windows & Linux)
1. Open Firefox and type in the address bar:
   ```text
   about:debugging#/runtime/this-firefox
   ```
2. Click **"Load Temporary Add-on…"**.
3. Open the `BountyRadar` folder and select the [`manifest.json`](manifest.json) file.
4. Pin the icon to your toolbar from the Extensions (🧩) menu.

*Or run from terminal with live reload:*
```bash
# Linux / macOS
cd BountyRadar && npx web-ext run

# Windows (PowerShell / Command Prompt)
cd BountyRadar; npx web-ext run
```

---

## 🎯 Features & Usage

| Feature | Description |
| :--- | :--- |
| **📜 RFC 9116 security.txt Sniffer** | Passively detects hidden & unlisted VDPs on any domain you browse (`/.well-known/security.txt`) with PGP keys, direct contacts, and 1-click bookmarks. |
| **🚀 In-App Auto-Updates** | Checks GitHub releases in the background and alerts researchers with 1-click update downloads. |
| **✈️ Telegram & ✉️ Email Alerts** | Instant push webhook alerts to your Telegram bot or email digest when fresh bug bounty programs drop. |
| **🎯 Active Tab Target Sniffer** | Instantly highlights when you browse an in-scope website (`💰 $15,000` / `🎯 In-Scope` / `📜 VDP`). |
| **🧰 Multi-Tool Exporter** | 1-Click exports for **Nuclei** (`targets.txt`), **Burp Suite Scope** (`burp_scope.json`), and **Subfinder**. |
| **⭐ Bookmarks & 📝 Notes** | Star favorite programs and write private confidential recon notes directly onto target cards. |
| **⚡ Zero-Click Sync** | Automatically pulls fresh data on startup; no manual sync clicking needed. |
| **🎯 Wildcard Radar** | Isolate 1,800+ wildcard domain programs (`*.example.com`) for massive subdomain expansion. |
| **🌐 Global Multi-Platform Feed** | Live ingestion across 18+ platforms including **HackerOne**, **Bugcrowd**, **Intigriti**, **YesWeHack**, **Immunefi**, **HackenProof**, **Cantina**, **Standoff365**, **Federacy**, and **Self-Hosted**. |
| **🎁 Swag & 🏆 Hall of Fame** | Dedicated filter tabs, chips, and badges for Swag rewards and clickable Hall of Fame recognition pages (`swag`, `hof` search operators). |
| **🌍 All World & Gov Domains** | Coverage across 230+ country TLDs/SLDs and global `.gov` directories with an All-Countries dropdown and `country:` / `tld:` search operators. |
| **♾️ Unlimited Live Ingestion** | Ingests 13,750+ programs and 39,600+ targets dynamically with cache-busting live diffs. |
| **📊 5-Card Bento Grid** | Real-time counts for **Programs**, **🎯 Targets**, **🔥 Fresh**, **🌐 Self-Hosted**, and **🔒 Private**. |
| **📋 1-Click Scope Copy** | Click **"Copy Scope"** on any program to copy all target domains formatted for recon CLI tools. |
| **🏷️ Asset Category Chips** | Filter across `Web`, `API`, `Mobile`, `Cloud`, `Crypto`, `Hardware/IoT`, and `security.txt`. |
| **🔍 Smart Search & Hotkey** | Press **`/`** to focus search across 30,000+ target domains, companies, countries, and platforms. |

---

## ✈️ Real-Time Telegram & Email Alert Webhooks

BountyRadar autonomously monitors global trackers in the background. When fresh bug bounty programs, unlisted self-hosted VDPs, or escalated scopes are detected, it immediately pushes structured alerts straight to your phone or desktop.

### 📱 Live Preview: What Your Alert Looks Like

```text
🚨 BountyRadar Discovery Alert
Found 3 newly discovered bug bounty programs!

1. Acme Cloud Security
• Type: 💰 Bounty | 🏢 HackerOne
• Policy: https://hackerone.com/acme
• In-Scope: *.acmecloud.com, api.acme.io

2. Fintech Secure Ltd
• Type: 🎯 VDP | 🌐 Self-Hosted
• Policy: https://fintech.de/.well-known/security.txt
• In-Scope: *.fintech.de, auth.fintech.de
```

### ⚙️ Setup Instructions

#### 1. Telegram Bot Alerts (Zero Infrastructure, Free)
1. **Create Bot:** Message [@BotFather](https://t.me/BotFather) on Telegram and send `/newbot`. Follow prompts and copy the **HTTP API Token**.
2. **Activate:** Open your new bot's link (e.g., `t.me/your_bounty_bot`) and press **Start** (or send `/start`).
3. **Get Chat ID:** Message [@userinfobot](https://t.me/userinfobot) on Telegram to get your numeric user **`Id`**.
4. **Configure:** Open BountyRadar, click the **⚙️ (Settings)** icon in the header, toggle **Telegram Push Alerts**, paste your token and Chat ID, and click **"Ping Telegram Test"**.

#### 2. Email Digest Alerts (via Resend API)
1. Create a free account at [resend.com](https://resend.com) (includes 3,000 free emails/month) and generate an API key.
2. Open BountyRadar Settings (**⚙️**), toggle **Email Digest Alerts**, enter your **Resend API Key** and **Destination Email**, then click **"Send Test Email"**.

## 🛠️ Tech Stack & Structure

```text
BountyRadar/
├── manifest.json       # Manifest V3 cross-browser configuration
├── background.js       # Background service worker & auto-sync alarms
├── feeds.js            # Multi-source parser (Disclose.io, H1, Bugcrowd, etc.)
├── popup.html          # Cyber-obsidian bento grid dashboard
├── popup.css           # Glassmorphic responsive dark stylesheet
├── popup.js            # Reactive state, token search & clipboard integration
├── icons/              # Extension brand assets (16px, 48px, 128px)
├── assets/images/      # Interface preview screenshots and hero banner
└── dist/               # Packaged production zip release
```

---

## 🤝 Contributing & License
Contributions, feedback, and feed additions are welcome! Open an issue or pull request.  
Licensed under the [MIT License](LICENSE).
