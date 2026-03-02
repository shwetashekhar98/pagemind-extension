# PageMind AI — Chrome Extension

A browser AI copilot that reads **LinkedIn profiles** and **GitHub repos** and uses the **Anthropic Claude API** to generate summaries, outreach drafts, and architecture breakdowns — all from within a 360px popup.

---

## What It Does

| Page | Feature | Output |
|------|---------|--------|
| LinkedIn Profile (`/in/...`) | Summarize Profile | 2–3 sentence professional summary with an outreach hook |
| LinkedIn Profile (`/in/...`) | Generate Outreach | Connection request note (≤280 chars) + follow-up message |
| GitHub Repo (`/owner/repo`) | Explain Repo | Plain-English explanation: what it does, use case, and audience |
| GitHub Repo (`/owner/repo`) | Architecture Breakdown | Color-coded layer table: language, framework, data layer, deployment, key patterns |

---

## Setup

### 1. Get an Anthropic API Key
Visit [console.anthropic.com](https://console.anthropic.com), create an account, and copy your key (starts with `sk-ant-`).

### 2. Load the Extension in Chrome
1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `pagemind-extension/` folder

### 3. Add Your API Key
1. Click the PageMind icon in your Chrome toolbar
2. Click the ⚙️ gear icon (or the yellow warning banner)
3. Paste your API key and click **Save Key**

You're ready. Navigate to any LinkedIn profile or GitHub repo and click the extension icon.

---

## File Structure

```
pagemind-extension/
├── manifest.json     — Chrome Manifest V3 config: permissions, content scripts, service worker
├── popup.html        — Extension popup UI: dark-themed 360px layout with all panels
├── popup.js          — Popup logic: scraping, tab switching, Claude calls, result rendering
├── content.js        — Content script: scrapes LinkedIn and GitHub DOM and returns structured data
├── background.js     — Service worker: holds API key, builds prompts, calls Claude API
├── icons/
│   ├── icon16.png    — 16×16 toolbar icon
│   ├── icon48.png    — 48×48 extension management icon
│   └── icon128.png   — 128×128 Chrome Web Store icon
└── README.md         — This file
```

---

## Data Flow

```
1. SCRAPE
   popup.js  →  chrome.tabs.sendMessage({ action: "scrape" })
              →  content.js reads LinkedIn/GitHub DOM
              →  returns { type, url, data }

2. CALL CLAUDE
   popup.js  →  chrome.runtime.sendMessage({ action: "callClaude", task, payload })
              →  background.js reads apiKey from chrome.storage.local
              →  builds prompt for the requested task
              →  POST https://api.anthropic.com/v1/messages
              →  returns { success, result }

3. RENDER
   popup.js  →  plain text card  (summary, outreach, explain)
              →  colored arch layers  (architecture breakdown)
```

---

## Customizing Prompts

All prompts live in `background.js` inside the `buildPrompt()` function. Each `case` maps to a task:

| Task key | What it generates |
|----------|-------------------|
| `li_summary` | LinkedIn profile summary |
| `li_outreach` | Connection note + follow-up |
| `gh_explain` | Plain-English repo explanation |
| `gh_arch` | Architecture JSON breakdown |

Edit the template string for the relevant case to change tone, length, or output format.

---

## Switching to a Cheaper Model

Open `background.js` and change line 3:

```js
// Before
const MODEL = "claude-opus-4-6";

// After (faster, cheaper)
const MODEL = "claude-haiku-4-5-20251001";
```

Available models (as of 2025):
- `claude-opus-4-6` — most capable, higher cost
- `claude-sonnet-4-6` — balanced speed and quality
- `claude-haiku-4-5-20251001` — fastest, lowest cost

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "No API key configured" banner | Click ⚙️, paste your `sk-ant-...` key, save |
| Empty name / headline on LinkedIn | LinkedIn lazy-loads content. Scroll down the profile page fully, then click the extension |
| Popup shows "Not a supported page" | You must be on `linkedin.com/in/[username]` or `github.com/[owner]/[repo]` |
| "Claude API Error: 401" | Your API key is invalid or expired — get a new one from console.anthropic.com |
| "Claude API Error: 429" | Rate limit hit — wait a moment and try again |
| Architecture JSON parse error | Rare edge case where Claude added extra text. Retry — the prompt instructs Claude to return only JSON |
| Content script not working | After installing/updating the extension, refresh the LinkedIn or GitHub tab before using |
| Extension icon missing from toolbar | Click the puzzle piece icon in Chrome's toolbar and pin PageMind |

---

## Privacy

- Your **Anthropic API key** is stored only in `chrome.storage.local` — it never leaves your browser except to call `api.anthropic.com` directly from the background service worker.
- No data is sent to any third-party server other than Anthropic.
- Scraped page data is passed in-memory between the content script, popup, and background — nothing is persisted or logged.

---

## LinkedIn Scraping Limitations

LinkedIn uses heavy JavaScript rendering and lazy-loads most profile sections. If fields come back empty:
- Scroll to the bottom of the profile before opening the extension
- Make sure you're on a `/in/username` URL (not search results or feed)
- Some fields (skills, activity) require the user to have populated them

The extension degrades gracefully — Claude will summarize whatever data it receives.
