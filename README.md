# PageMind AI — Chrome Extension

An AI copilot for international students on **F1 OPT/CPT** navigating the US job search.
Open it on any LinkedIn profile → get a connection note, cold email, and resume fit score — all in one click.

---

## Install (Developer Mode)

> No Chrome Web Store listing yet — load it directly from GitHub.

1. **Download** → [Code → Download ZIP](https://github.com/shwetashekhar98/pagemind-extension/archive/refs/heads/main.zip) → unzip it
2. Open Chrome → go to `chrome://extensions`
3. Enable **Developer mode** (toggle, top-right)
4. Click **Load unpacked** → select the unzipped `pagemind-extension` folder
5. Pin the PageMind icon to your toolbar (puzzle piece → pin)

---

## First-Time Setup

Click the extension icon → **⚙️ Settings** and fill in:

| Field | Where to get it |
|-------|----------------|
| **Anthropic API Key** | [console.anthropic.com](https://console.anthropic.com) → API Keys |
| **Hunter.io Key** *(optional)* | [hunter.io](https://hunter.io) — free tier: 25 lookups/month |
| **Your Resume** | Upload a PDF or paste plain text |
| Visa / Work Auth | e.g. `F1 OPT`, `CPT`, `H1B` |
| Grad / OPT Start Date | e.g. `May 2026` |
| Target Role | e.g. `Software Engineer`, `ML Engineer` |

Hit **Save Settings**. You're ready.

---

## What It Does

Open the extension on any **LinkedIn profile** (`linkedin.com/in/...`):

### 📨 Reach Out
Generates in one Claude call:
- **Connection Note** — ≤280 chars, value-first, visa-safe
- **Follow-Up Message** — to send after they accept
- **Visa Response** — ready answer if they ask about sponsorship
- **Cold Email** — subject line + full body, opens directly in your mail app
- **Email auto-discovered** via LinkedIn Contact Info overlay or Hunter.io API

### 🎯 Resume Fit
- Match score (1–10) against the target company's tech stack
- Matching vs. missing keywords (specific tools, not vague phrases)
- Section-level resume rewrite advice
- Your unique edge as an international candidate
- Outreach hook tailored to this specific company

---

## File Structure

```
pagemind-extension/
├── manifest.json       — Chrome Manifest V3: permissions, content scripts, service worker
├── popup.html          — Extension UI: dark-themed 360px popup
├── popup.js            — Popup logic: scraping, PDF extraction, Claude calls, rendering
├── content.js          — Content script: LinkedIn DOM scraper + Contact Info email extraction
├── background.js       — Service worker: Claude API, Hunter.io, prompt builder
├── __tests__/
│   └── unit.test.js    — 35 Jest unit tests (CMap parser, PDF extraction, mailto encoding)
├── package.json        — Jest test runner
└── icons/              — 16px / 48px / 128px extension icons
```

---

## Running Tests

```bash
npm install
npm test
```

35 tests covering: PDF CMap parsing, text extraction, `mailto:` URL encoding, manifest integrity, file structure.

---

## How It Works

```
1. SCRAPE
   popup.js opens LinkedIn profile in background tab
   → waits 4s for lazy-load → scrapes DOM via chrome.scripting.executeScript
   → navigates to /overlay/contact-info/ → extracts email
   → fallback: Hunter.io email-finder API

2. CALL CLAUDE
   popup.js → chrome.runtime.sendMessage({ action: "callClaude", task, payload })
   → background.js builds prompt with profile + student context
   → POST https://api.anthropic.com/v1/messages (claude-opus-4-6)
   → returns { success, result }

3. RENDER
   Reach Out → connection note + follow-up + visa response + cold email card
   Resume Fit → score card with matching/missing keywords + resume tips
```

---

## PDF Resume Upload

Supports:
- **Plain text PDFs** (simple resume exports)
- **Google Docs PDFs** — FlateDecode (zlib) compressed streams + CID fonts with ToUnicode CMap decoding

If extraction fails, paste your resume text directly into the Settings textarea.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Empty profile data | Scroll to bottom of LinkedIn profile before clicking, then try again |
| "No API key" banner | Click ⚙️ → paste `sk-ant-...` key → Save Settings |
| Email not found | Add a Hunter.io key in Settings for API-based lookup |
| PDF shows garbled text | Try pasting resume as plain text instead |
| Cold email has `+` instead of spaces | Reload extension (fixed in latest version) |
| Content script not working | Refresh the LinkedIn tab after installing/updating the extension |

---

## Privacy

- Your **API key** is stored only in `chrome.storage.local` — sent only to `api.anthropic.com`
- **Hunter.io key** is stored locally — sent only to `api.hunter.io`
- No data is logged, persisted, or sent anywhere except the two API endpoints above
- Resume text stays in your browser's local storage only

---

## Built For

~200,000 international CS students in the US on F1 OPT/CPT who are great engineers but need help navigating US networking while on a visa clock — without leading with "do you sponsor?"

---

*Part of a #30DayBuildInPublic challenge — Day 20*
