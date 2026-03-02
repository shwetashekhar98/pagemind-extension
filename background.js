// PageMind AI — Background Service Worker
// LinkedIn copilot for international students on OPT/CPT.

const MODEL = "claude-opus-4-6";
const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const MAX_TOKENS = 1500;

// ─── Message Router ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "callClaude") {
    handleClaudeRequest(request)
      .then((result) => sendResponse({ success: true, result }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.action === "scrapeUrl") {
    scrapeUrlInBackground(request.url)
      .then((payload) => sendResponse({ success: true, payload }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.action === "findEmail") {
    chrome.storage.local.get(["hunterKey"])
      .then(s => findEmailWithHunter(request.name, request.company, request.website, s.hunterKey))
      .then(email => sendResponse({ success: true, email }))
      .catch(() => sendResponse({ success: true, email: "" }));
    return true;
  }
  return false;
});

// ─── Background Tab Scraper ───────────────────────────────────────────────────

async function scrapeUrlInBackground(url) {
  if (!url || !url.includes("linkedin.com")) {
    throw new Error("Only LinkedIn profile URLs are supported.");
  }

  // Strip query/hash so the overlay URL is clean
  const cleanUrl = url.split(/[?#]/)[0].replace(/\/$/, "");
  const tab = await chrome.tabs.create({ url: cleanUrl, active: false });

  try {
    await waitForTabComplete(tab.id, 20000);
    await delay(4000); // LinkedIn lazy-loads heavily
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeLinkedInInContext,
    });
    const result = results?.[0]?.result;
    if (!result) throw new Error("Script returned no result. The page may require login.");
    if (!result.success) throw new Error(result.error);
    const payload = result.payload;

    // Navigate to contact-info overlay to grab email + website
    try {
      await chrome.tabs.update(tab.id, { url: cleanUrl + "/overlay/contact-info/" });
      await delay(3500); // LinkedIn SPA needs time to render the overlay
      const overlayResults = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const emailEl = document.querySelector('a[href^="mailto:"]');
          const email = emailEl ? emailEl.href.replace("mailto:", "").trim() : "";
          // Grab first non-LinkedIn website URL (for Hunter.io domain lookup)
          let website = "";
          document.querySelectorAll('a[href^="http"]').forEach(a => {
            if (!website && !a.href.includes("linkedin.com")) website = a.href.trim();
          });
          return { email, website };
        },
      });
      const overlayData = overlayResults?.[0]?.result || {};
      if (overlayData.email) payload.data.email = overlayData.email;
      if (overlayData.website) payload.data.website = overlayData.website;
    } catch (_) {}

    // Fallback: try Hunter.io if email still not found
    if (!payload.data.email) {
      try {
        const stored = await chrome.storage.local.get(["hunterKey"]);
        const hunterEmail = await findEmailWithHunter(
          payload.data.name, payload.data.currentCompany,
          payload.data.website, stored.hunterKey
        );
        if (hunterEmail) payload.data.email = hunterEmail;
      } catch (_) {}
    }

    return payload;
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch (_) {}
  }
}

// Runs inside the LinkedIn page — fully self-contained, no outside references.
function scrapeLinkedInInContext() {
  const url = window.location.href;
  if (!url.includes("linkedin.com/in/")) {
    return { success: false, error: "Not a LinkedIn profile URL (/in/username). Paste a direct profile link." };
  }

  function txt(sel) {
    const el = document.querySelector(sel);
    return el ? el.innerText.trim() : "";
  }

  const name =
    txt("h1.text-heading-xlarge") ||
    txt(".pv-text-details__left-panel h1") ||
    txt("h1");

  const headline =
    txt(".text-body-medium.break-words") ||
    txt(".pv-text-details__left-panel .text-body-medium");

  const location =
    txt(".text-body-small.inline.t-black--light.break-words") ||
    txt(".text-body-small.inline");

  // Company (first experience entry)
  let currentCompany = "";
  const expSection = document.querySelector("#experience");
  if (expSection) {
    const c = expSection.closest("section");
    if (c) {
      const first = c.querySelector("li.artdeco-list__item");
      if (first) {
        const spans = first.querySelectorAll(".t-14.t-normal span[aria-hidden='true']");
        currentCompany = spans[0]?.innerText?.trim() || "";
      }
    }
  }

  // About
  let about = "";
  const aboutSection = document.querySelector("#about");
  if (aboutSection) {
    const c = aboutSection.closest("section");
    if (c) {
      c.querySelectorAll("span[aria-hidden='true']").forEach((s) => {
        if (!about && s.innerText.trim().length > 30) about = s.innerText.trim();
      });
    }
  }

  // Experience — top 6
  const experience = [];
  if (expSection) {
    const c = expSection.closest("section");
    if (c) {
      c.querySelectorAll("li.artdeco-list__item").forEach((item, i) => {
        if (i >= 6) return;
        const title = item.querySelector(".t-bold span[aria-hidden='true']")?.innerText?.trim() || "";
        const company = item.querySelector(".t-14.t-normal span[aria-hidden='true']")?.innerText?.trim() || "";
        if (title || company) experience.push(`${title}${company ? " at " + company : ""}`);
      });
    }
  }

  // Education — top 4
  const education = [];
  const eduSection = document.querySelector("#education");
  if (eduSection) {
    const c = eduSection.closest("section");
    if (c) {
      c.querySelectorAll("li.artdeco-list__item").forEach((item, i) => {
        if (i >= 4) return;
        const school = item.querySelector(".t-bold span[aria-hidden='true']")?.innerText?.trim() || "";
        const degree = item.querySelector(".t-14.t-normal span[aria-hidden='true']")?.innerText?.trim() || "";
        if (school) education.push(`${school}${degree ? " — " + degree : ""}`);
      });
    }
  }

  // Skills — top 10
  const skills = [];
  const skillsSection = document.querySelector("#skills");
  if (skillsSection) {
    const c = skillsSection.closest("section");
    if (c) {
      c.querySelectorAll(".t-bold span[aria-hidden='true']").forEach((el, i) => {
        if (i < 10 && el.innerText.trim()) skills.push(el.innerText.trim());
      });
    }
  }

  // Recent activity (posts)
  let recentActivity = "";
  document.querySelectorAll("span[dir='ltr']").forEach((el) => {
    if (!recentActivity && el.innerText.trim().length > 60) {
      recentActivity = el.innerText.trim().slice(0, 300);
    }
  });

  if (!name && !headline) {
    return {
      success: false,
      error: "Could not read this profile. Make sure you are logged into LinkedIn in Chrome, then try again.",
    };
  }

  return {
    success: true,
    payload: {
      type: "linkedin_profile",
      url,
      data: { name, headline, location, currentCompany, about, experience, education, skills, recentActivity },
    },
  };
}

// ─── Hunter.io Email Finder ───────────────────────────────────────────────────

async function findEmailWithHunter(name, company, website, hunterKey) {
  if (!hunterKey || !name) return "";

  const parts = name.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] || "";
  const lastName  = parts.length > 1 ? parts[parts.length - 1] : "";
  if (!firstName || !lastName) return "";

  let domain = "";
  if (website) {
    try { domain = new URL(website).hostname.replace(/^www\./, ""); } catch (_) {}
  }

  const params = new URLSearchParams({ first_name: firstName, last_name: lastName, api_key: hunterKey });
  if (domain)   params.set("domain",  domain);
  else if (company) params.set("company", company);
  else return "";

  const res = await fetch(`https://api.hunter.io/v2/email-finder?${params}`);
  if (!res.ok) return "";
  const data = await res.json();
  return data?.data?.email || "";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("Page took too long to load. Check your internet and try again."));
    }, timeoutMs);
    const listener = (id, info) => {
      if (id !== tabId || info.status !== "complete") return;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Claude Request Handler ───────────────────────────────────────────────────

async function handleClaudeRequest(request) {
  const { task, payload } = request;
  const stored = await chrome.storage.local.get(["apiKey", "resume", "visaStatus", "gradDate", "targetRole"]);

  const apiKey = stored.apiKey;
  if (!apiKey) throw new Error("No API key saved. Open Settings (⚙️) to add your Anthropic key.");

  const studentCtx = {
    resume: stored.resume || "",
    visaStatus: stored.visaStatus || "",
    gradDate: stored.gradDate || "",
    targetRole: stored.targetRole || "",
  };

  const prompt = buildPrompt(task, payload, studentCtx);
  if (!prompt) throw new Error(`Unknown task: ${task}`);

  const response = await fetch(CLAUDE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    let errMsg = `API error ${response.status}: ${response.statusText}`;
    try {
      const body = await response.json();
      if (body?.error?.message) errMsg = body.error.message;
    } catch (_) {}
    throw new Error(errMsg);
  }

  const data = await response.json();
  return data?.content?.[0]?.text ?? "";
}

// ─── Prompt Builders ──────────────────────────────────────────────────────────

function buildPrompt(task, d, ctx) {
  const profile = `Name: ${d.name || "N/A"}
Headline: ${d.headline || "N/A"}
Current Company: ${d.currentCompany || "N/A"}
Location: ${d.location || "N/A"}
About: ${d.about || "N/A"}
Experience: ${(d.experience || []).join(" | ") || "N/A"}
Education: ${(d.education || []).join(" | ") || "N/A"}
Skills: ${(d.skills || []).join(", ") || "N/A"}
Recent Posts: ${d.recentActivity || "N/A"}`;

  const student = [
    ctx.resume     ? `Resume:\n${ctx.resume.slice(0, 1800)}` : "",
    ctx.visaStatus ? `Visa/Work Auth: ${ctx.visaStatus}`     : "",
    ctx.gradDate   ? `OPT Start / Grad: ${ctx.gradDate}`     : "",
    ctx.targetRole ? `Target Role: ${ctx.targetRole}`        : "",
  ].filter(Boolean).join("\n") || "(No resume saved — write in general terms)";

  switch (task) {

    // ── AUTO: Who is this + sponsor in one call ───────────────────────────
    case "li_auto":
      return `You are an advisor helping an international student on F1-OPT decide whether and how to reach out to someone on LinkedIn.

THEIR PROFILE:
${profile}

Do three things:

1. SUMMARY — 2 sentences max. Who is this person and what is one specific thing that makes them worth reaching out to?

2. SPONSOR likelihood — based on company name, size, industry, and location.
   Big tech (Google, Meta, Amazon, Microsoft, Apple, Salesforce, etc.) = High.
   Mid-size tech or consulting or finance = Medium.
   Small startup, agency, non-profit = Low.
   Unknown company = Unknown.

3. APPROACH — one sentence on how the student should position themselves with this specific person (recruiter → apply + connect, engineer → coffee chat, founder → value-first pitch).

Return EXACTLY this format (no extra text):
SUMMARY: [2 sentences]
SPONSOR: [High / Medium / Low / Unknown]
REASON: [one short reason, e.g. "Google filed 14k+ H1B petitions in 2024"]
APPROACH: [one actionable sentence for the student]`;

    // ── REACH OUT: LinkedIn note + cold email in one call ─────────────────
    case "li_reach":
      return `You are a career coach helping an international student reach out to someone on LinkedIn. The student must NOT lead with visa questions — they lead with VALUE.

PERSON BEING CONTACTED:
${profile}

STUDENT BACKGROUND:
${student}

Generate TWO sections:

━━ SECTION 1 — LINKEDIN ━━

CONNECTION NOTE — strict max 280 characters (count every space and punctuation):
- Open with ONE specific thing about their work, company, or a post they wrote
- Reference ONE skill or achievement from the student's resume that's relevant
- End with a soft human ask (not "I'm looking for a job")
- Never mention visa or sponsorship here

FOLLOW-UP MESSAGE — 3 sentences, to send after they accept:
- Thank them warmly
- One-sentence pitch of the student's strongest relevant skill/experience
- If student is on OPT/CPT: naturally slip in "I'm currently authorized to work in the US on OPT"
- One low-pressure ask (15-min chat, advice, referral)

IF ASKED ABOUT VISA — a ready response if they bring up sponsorship:
- One confident, warm sentence that addresses it without panic
- Mention OPT duration if relevant (STEM OPT = up to 3 years)

━━ SECTION 2 — COLD EMAIL ━━

EMAIL SUBJECT — 8 words max, specific and curiosity-driven. Reference something real about their work or company. No "Job Opportunity" or "Quick Question".

EMAIL BODY:
Paragraph 1 (2 sentences): One specific, genuine observation about their work, company, or something they've built.
Paragraph 2 (2–3 sentences): Pitch the student's strongest relevant skill or achievement. If on OPT/CPT, slip in "I'm currently authorized to work in the US on OPT" as one natural clause — not the focus.
Paragraph 3 (1–2 sentences): One low-pressure, specific ask. Easy to say yes or no.
Sign-off: Professional. Placeholder [YOUR NAME].

Return EXACTLY this format (no extra text):
CONNECTION NOTE: [text — max 280 chars]
FOLLOW-UP MESSAGE: [text]
IF ASKED ABOUT VISA: [text]
EMAIL SUBJECT: [subject line]
EMAIL BODY:
[full email body]`;

    // ── OUTREACH (LinkedIn only) ───────────────────────────────────────────
    case "li_outreach":
      return `You are a career coach helping an international student write a LinkedIn outreach message. The student must NOT lead with visa questions — they lead with VALUE.

PERSON BEING CONTACTED:
${profile}

STUDENT BACKGROUND:
${student}

Write THREE things:

1. CONNECTION NOTE — strict max 280 characters (count every space and punctuation):
   - Open with ONE specific thing about their work, company, or a post they wrote
   - Reference ONE skill or achievement from the student's resume that's relevant
   - End with a soft human ask (not "I'm looking for a job")
   - Never mention visa or sponsorship here

2. FOLLOW-UP MESSAGE — 3 sentences, to send after they accept:
   - Thank them warmly
   - One-sentence pitch of the student's strongest relevant skill/experience
   - If student is on OPT/CPT: naturally slip in "I'm currently authorized to work in the US on OPT"
   - One low-pressure ask (15-min chat, advice, referral)

3. IF ASKED ABOUT VISA — a ready response if they bring up sponsorship:
   - One confident, warm sentence that addresses it without panic
   - Mention OPT duration if relevant (STEM OPT = up to 3 years)

Format EXACTLY:
CONNECTION NOTE: [text — max 280 chars]
FOLLOW-UP MESSAGE: [text]
IF ASKED ABOUT VISA: [text]`;

    // ── RESUME FIT — keyword highlighting + section-level rewrite advice ──
    case "li_match":
      return `You are a career coach doing a keyword gap analysis. Compare the student's resume against the company/role context of the person they want to reach.

PERSON'S PROFILE (target company/team context):
${profile}

STUDENT BACKGROUND:
${student}

Extract specific keywords (skills, tools, frameworks, domain terms) that matter for this company's world.
Be concrete — use real terms like "Python", "AWS", "CRM", "Apex", "React", "SQL", "Agile", not vague phrases.

Return ONLY a valid JSON object — no markdown, no code fences, no extra text:
{
  "score": <number 1-10>,
  "matchingKeywords": ["keyword1", "keyword2", ...],
  "missingKeywords": ["keyword1", "keyword2", ...],
  "resumeUpdates": [
    { "section": "Skills", "action": "Add X, Y, Z" },
    { "section": "Experience", "action": "Reframe bullet about X to mention Y" },
    { "section": "Summary", "action": "Add mention of Z domain" }
  ],
  "edge": "1-2 sentences on unique value as an international candidate",
  "outreachHook": "One specific talking point to use in outreach that connects resume to this company"
}`;

    // ── COLD EMAIL ────────────────────────────────────────────────────────
    case "li_email":
      return `You are a career coach helping an international student write a cold email to someone they found on LinkedIn.
The email must lead with VALUE — not with asking for a job or mentioning visa.

PERSON BEING EMAILED:
${profile}

STUDENT BACKGROUND:
${student}

Write a cold email with THREE parts:

SUBJECT: [8 words max — specific and curiosity-driven, not generic. No "Job Opportunity" or "Quick Question". Reference something real about their work or company.]

BODY:
Paragraph 1 (2 sentences): Open with one specific, genuine observation about their work, company, or something they've built. Make it clear you actually know who they are.

Paragraph 2 (2–3 sentences): Pitch yourself in third person. Lead with your strongest relevant skill or achievement. If on OPT/CPT, slip in "I'm currently authorized to work in the US on OPT" as one natural clause — not as the focus.

Paragraph 3 (1–2 sentences): One low-pressure, specific ask. A 15-min call, their perspective on breaking into the field, or a referral if they know of openings. Make it easy to say yes or no.

Sign-off: Professional. Include the student's name placeholder as [YOUR NAME].

Format EXACTLY:
SUBJECT: [subject line]
BODY:
[full email body]`;

    default:
      return null;
  }
}
