// PageMind AI — popup.js

let profile   = null;   // scraped LinkedIn payload
let hasApiKey = false;
let hasResume = false;
let tabId     = null;   // current LinkedIn tab id

// ─── DOM ──────────────────────────────────────────────────────────────────────
const mainView     = document.getElementById("main-view");
const settingsView = document.getElementById("settings-view");
const openSetBtn   = document.getElementById("open-settings-btn");
const backBtn      = document.getElementById("back-btn");

const apiBanner    = document.getElementById("api-banner");
const resumeBanner = document.getElementById("resume-banner");

const urlInp       = document.getElementById("url-input");

const profileCard  = document.getElementById("profile-card");
const pName        = document.getElementById("p-name");
const pRole        = document.getElementById("p-role");
const sponsorRow   = document.getElementById("sponsor-row");
const whoBox       = document.getElementById("who-box");

const actionRow    = document.getElementById("action-row");
const btnReach     = document.getElementById("btn-reach");
const btnMatch     = document.getElementById("btn-match");

const emailRow     = document.getElementById("email-row");
const emailAddr    = document.getElementById("email-addr");
const emailCopyBtn = document.getElementById("email-copy-btn");
const emailTip     = document.getElementById("email-tip");

const resultPanel  = document.getElementById("result-panel");

const apiKeyInp    = document.getElementById("api-key-input");
const hunterKeyInp = document.getElementById("hunter-key-input");
const visaSel      = document.getElementById("visa-select");
const gradInp      = document.getElementById("grad-input");
const roleInp      = document.getElementById("role-input");
const resumeInp    = document.getElementById("resume-input");
const resumeFile   = document.getElementById("resume-file");
const uploadStat   = document.getElementById("upload-stat");
const saveBtn      = document.getElementById("save-btn");
const sStat        = document.getElementById("s-stat");

// ─── Boot ─────────────────────────────────────────────────────────────────────
async function init() {
  const s = await chrome.storage.local.get(["apiKey","resume","visaStatus","gradDate","targetRole","hunterKey"]);
  hasApiKey = !!s.apiKey;
  hasResume = !!(s.resume && s.resume.trim());

  if (!hasApiKey) apiBanner.classList.add("show");
  if (!hasResume) resumeBanner.classList.add("show");

  if (s.apiKey)     apiKeyInp.value    = s.apiKey;
  if (s.hunterKey)  hunterKeyInp.value = s.hunterKey;
  if (s.resume)     resumeInp.value    = s.resume;
  if (s.visaStatus) visaSel.value      = s.visaStatus;
  if (s.gradDate)   gradInp.value      = s.gradDate;
  if (s.targetRole) roleInp.value      = s.targetRole;

  // Auto-detect current tab
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    tabId = tab.id;
    const url = tab.url || tab.pendingUrl || "";
    if (!url.includes("linkedin.com/in/")) return;

    // Try content script first
    try {
      const r = await chrome.tabs.sendMessage(tab.id, { action: "scrape" });
      if (r?.success && r?.payload) {
        loadProfile(r.payload);
        // Async: try contact info overlay for email, then Hunter.io as fallback
        chrome.tabs.sendMessage(tab.id, { action: "get_email" })
          .then(er => {
            const email = er?.email || "";
            if (email) { setEmail(email); }
            else       { tryHunterLookup(); }
          })
          .catch(() => tryHunterLookup());
        return;
      }
    } catch (_) {}

    // Fallback stub
    loadProfile({
      type: "linkedin_profile", url,
      data: { name: tab.title?.split(" | ")[0] || "LinkedIn Profile", headline: "", currentCompany: "" }
    });
  } catch (_) {}
}

// ─── URL paste → analyze ──────────────────────────────────────────────────────
urlInp.addEventListener("keydown", e => { if (e.key === "Enter") analyzeUrl(); });
urlInp.addEventListener("paste", () => setTimeout(analyzeUrl, 50));

async function analyzeUrl() {
  let raw = urlInp.value.trim();
  if (!raw) return;
  if (!raw.startsWith("http")) raw = "https://" + raw;
  if (!raw.includes("linkedin.com/in/")) {
    showError("LinkedIn only", "Paste a linkedin.com/in/… profile URL.");
    return;
  }

  urlInp.disabled = true;
  showProfileLoading();

  try {
    const r = await chrome.runtime.sendMessage({ action: "scrapeUrl", url: raw });
    if (r?.success && r?.payload) {
      loadProfile(r.payload);
    } else {
      resetProfileCard();
      showError("Could not read profile", r?.error || "Make sure you are logged into LinkedIn in Chrome.");
    }
  } catch (e) {
    resetProfileCard();
    showError("Error", e.message);
  } finally {
    urlInp.disabled = false;
  }
}

// ─── Email helpers ────────────────────────────────────────────────────────────
function setEmail(email) {
  if (!email || !profile?.data) return;
  profile.data.email = email;
  emailAddr.textContent = email;
  emailRow.classList.add("show");
  emailTip.classList.remove("show");
  emailCopyBtn.onclick = () => {
    navigator.clipboard.writeText(email);
    emailCopyBtn.textContent = "Copied!";
    emailCopyBtn.classList.add("done");
    setTimeout(() => { emailCopyBtn.textContent = "Copy"; emailCopyBtn.classList.remove("done"); }, 1500);
  };
}

async function tryHunterLookup() {
  if (profile?.data?.email) return; // already have one
  const d = profile?.data || {};
  try {
    const r = await chrome.runtime.sendMessage({
      action: "findEmail",
      name: d.name || "",
      company: d.currentCompany || "",
      website: d.website || "",
    });
    if (r?.email) setEmail(r.email);
  } catch (_) {}
}

// ─── Load profile → show card → auto-run "Who is this?" ───────────────────────
function loadProfile(payload) {
  profile = payload;
  const d = payload.data || {};

  // Show person row
  profileCard.classList.add("show");
  pName.textContent = d.name || "LinkedIn Profile";
  pRole.textContent = [d.headline, d.currentCompany].filter(Boolean).join(" · ") || "LinkedIn";

  // Show email if found, tip if not
  emailRow.classList.remove("show");
  emailTip.classList.remove("show");
  if (d.email) {
    emailAddr.textContent = d.email;
    emailRow.classList.add("show");
    emailCopyBtn.onclick = () => {
      navigator.clipboard.writeText(d.email);
      emailCopyBtn.textContent = "Copied!";
      emailCopyBtn.classList.add("done");
      setTimeout(() => { emailCopyBtn.textContent = "Copy"; emailCopyBtn.classList.remove("done"); }, 1500);
    };
  } else {
    emailTip.classList.add("show");
  }

  // Show sponsor placeholder while we wait for Claude
  sponsorRow.innerHTML = `
    <div class="sponsor-row sponsor-unknown" style="margin-top:7px">
      <div class="mini-spin" style="flex-shrink:0;margin-top:2px"></div>
      <div style="font-size:11.5px;color:#4a4e5a">Checking sponsor likelihood…</div>
    </div>`;

  // Who-is-this: loading state
  whoBox.innerHTML = `<div class="who-loading"><div class="mini-spin"></div>Summarising profile…</div>`;

  // Show action buttons
  actionRow.style.display = "grid";
  clearResult();

  // Auto-run combined summary+sponsor call
  if (hasApiKey) {
    runAutoSummary(d);
  } else {
    sponsorRow.innerHTML = "";
    whoBox.textContent = "Add your API key in Settings to get the full profile breakdown.";
  }
}

function showProfileLoading() {
  profileCard.classList.add("show");
  pName.textContent = "Loading…";
  pRole.textContent = "";
  sponsorRow.innerHTML = "";
  whoBox.innerHTML = `<div class="who-loading"><div class="mini-spin"></div>Opening page…</div>`;
  actionRow.style.display = "none";
  clearResult();
}

function resetProfileCard() {
  profileCard.classList.remove("show");
  actionRow.style.display = "none";
}

async function runAutoSummary(d) {
  try {
    const r = await chrome.runtime.sendMessage({ action: "callClaude", task: "li_auto", payload: d });
    if (r?.success) {
      renderAutoSummary(r.result);
    } else {
      whoBox.textContent = r?.error || "Could not load summary.";
      sponsorRow.innerHTML = "";
    }
  } catch (e) {
    whoBox.textContent = "Error: " + e.message;
    sponsorRow.innerHTML = "";
  }
}

function renderAutoSummary(text) {
  // Parse sponsor likelihood
  const lvlMatch   = text.match(/SPONSOR:\s*(High|Medium|Low|Unknown)/i);
  const reasonMatch= text.match(/REASON:\s*(.+)/i);
  const summaryMatch = text.match(/SUMMARY:([\s\S]*?)(?=SPONSOR:|$)/i);
  const approachMatch= text.match(/APPROACH:([\s\S]*?)$/i);

  const lvl    = lvlMatch?.[1]?.toLowerCase() || "unknown";
  const reason = reasonMatch?.[1]?.trim() || "";
  const summary= summaryMatch?.[1]?.trim() || text.trim();
  const approach = approachMatch?.[1]?.trim() || "";

  // Sponsor badge
  const cfg = {
    high:    { cls: "sponsor-high",    dot: "🟢", label: "HIGH SPONSOR LIKELIHOOD" },
    medium:  { cls: "sponsor-medium",  dot: "🟡", label: "MEDIUM SPONSOR LIKELIHOOD" },
    low:     { cls: "sponsor-low",     dot: "🔴", label: "LOW / NO SPONSORSHIP LIKELY" },
    unknown: { cls: "sponsor-unknown", dot: "⚪", label: "SPONSORSHIP UNKNOWN" },
  }[lvl] || { cls: "sponsor-unknown", dot: "⚪", label: "SPONSORSHIP UNKNOWN" };

  sponsorRow.innerHTML = `
    <div class="sponsor-row ${cfg.cls}">
      <div class="sponsor-dot">${cfg.dot}</div>
      <div class="sponsor-body">
        <div class="sponsor-label">${cfg.label}</div>
        ${reason ? `<div class="sponsor-desc">${esc(reason)}</div>` : ""}
      </div>
    </div>`;

  // Who-is-this summary
  let whoHtml = `<span style="color:#b8bcc8">${esc(summary)}</span>`;
  if (approach) whoHtml += `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #1e2028;font-size:11.5px;color:#4d96c4">${esc(approach)}</div>`;
  whoBox.innerHTML = whoHtml;
}

// ─── Action buttons ───────────────────────────────────────────────────────────
btnReach.addEventListener("click", () => runAction("li_reach", "REACH OUT"));
btnMatch.addEventListener("click", () => runAction("li_match", "RESUME FIT"));

async function runAction(task, label) {
  if (!hasApiKey) { showError("No API key", "Open ⚙️ Settings and save your Anthropic key."); return; }
  if (!profile)   { showError("No profile", "Load a LinkedIn profile first."); return; }
  if (task === "li_match" && !hasResume) {
    showError("No resume saved", "Go to ⚙️ Settings and add your resume so I can score the fit.");
    return;
  }

  showLoading("Asking Claude…");
  setBtns(true);

  try {
    const r = await chrome.runtime.sendMessage({ action: "callClaude", task, payload: profile.data });
    if (r?.success) {
      if (task === "li_reach") renderReach(r.result, label);
      else                     renderMatch(r.result, label);
    } else {
      showError("Claude Error", r?.error || "Unknown error");
    }
  } catch (e) {
    showError("Error", e.message);
  } finally {
    setBtns(false);
  }
}

function setBtns(disabled) {
  btnReach.disabled = disabled;
  btnMatch.disabled = disabled;
}

// ─── Renderers ────────────────────────────────────────────────────────────────
function clearResult() { resultPanel.style.display = "none"; resultPanel.innerHTML = ""; }

function showLoading(msg) {
  resultPanel.style.display = "block";
  resultPanel.innerHTML = `<div class="r-loading"><div class="r-spinner"></div><div class="r-ltxt">${esc(msg)}</div></div>`;
}

function showError(title, msg) {
  resultPanel.style.display = "block";
  resultPanel.innerHTML = `<div class="r-error"><div class="r-etitle">⚠ ${esc(title)}</div><div class="r-emsg">${esc(msg)}</div></div>`;
}

function renderReach(text, label) {
  const note    = text.match(/CONNECTION NOTE:\s*([\s\S]*?)(?=FOLLOW-UP MESSAGE:|$)/i)?.[1]?.trim() || "";
  const follow  = text.match(/FOLLOW-UP MESSAGE:\s*([\s\S]*?)(?=IF ASKED ABOUT VISA:|$)/i)?.[1]?.trim() || "";
  const visa    = text.match(/IF ASKED ABOUT VISA:\s*([\s\S]*?)(?=EMAIL SUBJECT:|$)/i)?.[1]?.trim() || "";
  const subject = text.match(/EMAIL SUBJECT:\s*(.+)/i)?.[1]?.trim() || "";
  const body    = text.match(/EMAIL BODY:\s*([\s\S]*?)$/i)?.[1]?.trim() || "";

  if (!note && !subject) { renderPlain(text, label); return; }

  const cc = note.length;
  const ccClass = cc > 280 ? "char-bad" : "char-ok";
  const email = profile?.data?.email || "";

  const copyAll = [
    note    ? `CONNECTION NOTE:\n${note}` : "",
    follow  ? `\nFOLLOW-UP MESSAGE:\n${follow}` : "",
    visa    ? `\nIF ASKED ABOUT VISA:\n${visa}` : "",
    subject ? `\nEMAIL SUBJECT: ${subject}` : "",
    body    ? `\nEMAIL BODY:\n${body}` : "",
  ].filter(Boolean).join("\n");

  function buildMailto(addr) {
    const params = [];
    if (subject) params.push("subject=" + encodeURIComponent(subject));
    if (body)    params.push("body="    + encodeURIComponent(body));
    return `mailto:${encodeURIComponent(addr)}` + (params.length ? "?" + params.join("&") : "");
  }

  resultPanel.style.display = "block";
  resultPanel.innerHTML = `
    <div class="r-card">
      <div class="r-head">
        <span class="r-label">${esc(label)}</span>
        <button class="r-copy" id="copy-btn" data-copy="${esc(copyAll)}">Copy all</button>
      </div>
      <div class="r-body" style="white-space:normal">

        ${note ? `
        <div class="r-section-header">💬 LINKEDIN</div>
        <div class="r-section">
          <div class="r-slabel">CONNECTION NOTE <span class="char-count ${ccClass}">${cc}/280</span></div>
          <div class="r-bubble">${esc(note)}</div>
        </div>
        ${follow ? `<div class="r-section">
          <div class="r-slabel">FOLLOW-UP (after they accept)</div>
          <div class="r-bubble">${esc(follow)}</div>
        </div>` : ""}
        ${visa ? `<div class="r-section">
          <div class="r-slabel" style="color:#5ba8d4">IF THEY ASK ABOUT VISA</div>
          <div class="r-bubble" style="border-color:#1d5f8a44">${esc(visa)}</div>
        </div>` : ""}` : ""}

        ${subject || body ? `
        <div class="r-section-header" style="margin-top:${note ? "12px" : "0"}">📧 COLD EMAIL</div>
        ${subject ? `<div class="email-subject-row">
          <span class="email-subject-label">SUBJECT</span>
          <span class="email-subject-text">${esc(subject)}</span>
        </div>` : ""}
        ${body ? `<div class="r-bubble" style="margin-top:8px">${esc(body)}</div>` : ""}
        ${email
          ? `<a class="open-mail-btn" href="${esc(buildMailto(email))}" target="_blank">📨 Open in Mail App &mdash; ${esc(email)}</a>`
          : `<div class="no-email-input-row">
               <input type="email" class="email-inp-field" id="email-inp-override" placeholder="Enter email address to send…" />
               <button class="use-email-btn" id="use-email-btn">Open Mail</button>
             </div>`
        }` : ""}

      </div>
    </div>`;
  bindCopy();

  if (!email) {
    const useBtn   = document.getElementById("use-email-btn");
    const inpField = document.getElementById("email-inp-override");
    if (useBtn && inpField) {
      useBtn.addEventListener("click", () => {
        const addr = inpField.value.trim();
        if (!addr || !addr.includes("@")) {
          inpField.style.borderColor = "#f8717155";
          return;
        }
        window.open(buildMailto(addr), "_blank");
      });
    }
  }
}

function renderMatch(raw, label) {
  // Strip any accidental markdown fences
  const jsonStr = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  let d;
  try { d = JSON.parse(jsonStr); } catch (_) { renderPlain(raw, label); return; }

  const score    = d.score ?? "?";
  const matching = d.matchingKeywords || [];
  const missing  = d.missingKeywords  || [];
  const updates  = d.resumeUpdates    || [];
  const edge     = d.edge             || "";
  const hook     = d.outreachHook     || "";

  // Keyword chips
  const matchChips = matching.map(k => `<span class="chip match">${esc(k)}</span>`).join("");
  const missChips  = missing .map(k => `<span class="chip miss">${esc(k)}</span>`).join("");

  // Resume section badges
  function badgeClass(section) {
    const s = (section || "").toLowerCase();
    if (s.includes("skill"))   return "badge-skills";
    if (s.includes("exp") || s.includes("work")) return "badge-exp";
    if (s.includes("sum") || s.includes("obj"))  return "badge-summary";
    return "badge-other";
  }
  const updateRows = updates.map(u => `
    <div class="update-item">
      <span class="update-badge ${badgeClass(u.section)}">${esc(u.section)}</span>
      <span class="update-text">${esc(u.action)}</span>
    </div>`).join("");

  // Copy text (plain)
  const copyText = [
    `MATCH SCORE: ${score}/10`,
    matching.length ? `\nMATCHING: ${matching.join(", ")}` : "",
    missing.length  ? `\nMISSING: ${missing.join(", ")}`   : "",
    updates.length  ? "\nRESUME UPDATES:\n" + updates.map(u => `• ${u.section}: ${u.action}`).join("\n") : "",
    edge  ? `\nYOUR EDGE: ${edge}`   : "",
    hook  ? `\nOUTREACH HOOK: ${hook}` : "",
  ].filter(Boolean).join("\n");

  resultPanel.style.display = "block";
  resultPanel.innerHTML = `
    <div class="r-card">
      <div class="r-head">
        <span class="r-label">${esc(label)}</span>
        <button class="r-copy" id="copy-btn" data-copy="${esc(copyText)}">Copy</button>
      </div>
      <div class="r-body" style="white-space:normal">

        <div class="match-top">
          <span class="match-num">${esc(String(score))}</span>
          <span class="match-den">/ 10 fit</span>
        </div>

        ${matchChips ? `
        <div class="kw-section">
          <div class="kw-label green">✓ ALREADY IN YOUR RESUME</div>
          <div class="kw-chips">${matchChips}</div>
        </div>` : ""}

        ${missChips ? `
        <div class="kw-section">
          <div class="kw-label red">✗ MISSING — ADD THESE</div>
          <div class="kw-chips">${missChips}</div>
        </div>` : ""}

        ${updateRows ? `
        <div class="update-section">
          <div class="update-label">WHERE TO UPDATE YOUR RESUME</div>
          ${updateRows}
        </div>` : ""}

        ${edge ? `
        <div class="match-section">
          <div class="match-slabel blue">YOUR EDGE AS AN INTL CANDIDATE</div>
          <div class="match-sbody">${esc(edge)}</div>
        </div>` : ""}

        ${hook ? `
        <div class="match-section">
          <div class="match-slabel yellow">USE THIS IN YOUR OUTREACH</div>
          <div class="match-sbody">${esc(hook)}</div>
        </div>` : ""}

      </div>
    </div>`;
  bindCopy();
}

function renderPlain(text, label) {
  resultPanel.style.display = "block";
  resultPanel.innerHTML = `
    <div class="r-card">
      <div class="r-head">
        <span class="r-label">${esc(label)}</span>
        <button class="r-copy" id="copy-btn" data-copy="${esc(text.trim())}">Copy</button>
      </div>
      <div class="r-body">${esc(text.trim())}</div>
    </div>`;
  bindCopy();
}

function msec(label, content, color) {
  return `<div class="match-section">
    <div class="match-slabel ${color}">${esc(label)}</div>
    <div class="match-sbody">${esc(content)}</div>
  </div>`;
}

function bindCopy() {
  const btn = document.getElementById("copy-btn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy || "");
      btn.textContent = "Copied!"; btn.classList.add("done");
      setTimeout(() => { btn.textContent = "Copy all"; btn.classList.remove("done"); }, 1500);
    } catch (_) {}
  });
}

// ─── Settings ─────────────────────────────────────────────────────────────────
openSetBtn.addEventListener("click", openSettings);
apiBanner .addEventListener("click", openSettings);
resumeBanner.addEventListener("click", openSettings);

backBtn.addEventListener("click", () => {
  settingsView.classList.remove("show");
  mainView.classList.remove("hidden");
  sStat.textContent = "";
});

saveBtn.addEventListener("click", async () => {
  const key       = apiKeyInp.value.trim();
  const hunterKey = hunterKeyInp.value.trim();
  const res       = resumeInp.value.trim();
  const visa      = visaSel.value;
  const grad      = gradInp.value.trim();
  const role      = roleInp.value.trim();

  if (key && !key.startsWith("sk-ant-")) {
    sStat.textContent = "Key should start with sk-ant-…";
    sStat.className = "s-stat err"; return;
  }
  const save = {};
  if (key)       save.apiKey     = key;
  if (hunterKey) save.hunterKey  = hunterKey;
  if (res)       save.resume     = res;
  if (visa)      save.visaStatus = visa;
  if (grad)      save.gradDate   = grad;
  if (role)      save.targetRole = role;

  await chrome.storage.local.set(save);

  if (key) { hasApiKey = true; apiBanner.classList.remove("show"); }
  if (res) { hasResume = true; resumeBanner.classList.remove("show"); }

  sStat.textContent = "✓ Saved!";
  sStat.className = "s-stat ok";
  setTimeout(() => backBtn.click(), 700);
});

function openSettings() {
  mainView.classList.add("hidden");
  settingsView.classList.add("show");
  sStat.textContent = "";
}

// ─── PDF upload ───────────────────────────────────────────────────────────────
resumeFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  uploadStat.textContent = "Reading…";
  uploadStat.style.color = "#6b7280";
  try {
    const text = file.name.endsWith(".pdf") ? await extractPdf(file) : await file.text();
    if (!text || text.trim().length < 30) {
      uploadStat.style.color = "#f87171";
      uploadStat.textContent = "Couldn't extract text — try copying and pasting your resume instead.";
      return;
    }
    resumeInp.value = text.trim();
    uploadStat.style.color = "#4ade80";
    uploadStat.textContent = `✓ ${file.name} (${(text.length/1000).toFixed(1)}k chars)`;
  } catch (err) {
    uploadStat.style.color = "#f87171";
    uploadStat.textContent = "Error: " + err.message;
  }
  resumeFile.value = "";
});

async function decompressFlate(data) {
  for (const fmt of ["deflate", "deflate-raw"]) {
    try {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      writer.write(data);
      writer.close();
      const chunks = [];
      const reader = ds.readable.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return new TextDecoder("latin1").decode(out);
    } catch (_) {}
  }
  return "";
}

// Parse a ToUnicode CMap stream into a Map<charCode, unicodeString>
function parseCMap(cmapText, map) {
  // beginbfchar / endbfchar — individual char mappings
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfcharRe.exec(cmapText)) !== null) {
    for (const [, src, dst] of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const code = parseInt(src, 16);
      let uni = "";
      for (let i = 0; i < dst.length; i += 4)
        uni += String.fromCodePoint(parseInt(dst.slice(i, i + 4), 16) || 0x20);
      if (uni) map.set(code, uni);
    }
  }
  // beginbfrange / endbfrange — sequential range mappings
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(cmapText)) !== null) {
    for (const [, s, e, d] of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const start = parseInt(s, 16), end = parseInt(e, 16), dst = parseInt(d, 16);
      for (let i = 0; i <= end - start; i++)
        map.set(start + i, String.fromCodePoint(dst + i));
    }
  }
}

// Walk the PDF binary and return [{dict, content}] for every stream
async function collectPdfStreams(bytes, raw) {
  const result = [];
  let pos = 0;
  while (pos < raw.length) {
    const si = raw.indexOf("stream", pos);
    if (si === -1) break;
    const after = si + 6;
    let dataStart;
    if (raw[after] === "\n") dataStart = after + 1;
    else if (raw[after] === "\r" && raw[after + 1] === "\n") dataStart = after + 2;
    else { pos = after; continue; }
    const endsi = raw.indexOf("endstream", dataStart);
    if (endsi === -1) break;
    let dataEnd = endsi;
    if (raw[dataEnd - 1] === "\n") dataEnd--;
    if (raw[dataEnd - 1] === "\r") dataEnd--;
    const dictStart = raw.lastIndexOf("<<", si);
    const dict = dictStart >= 0 ? raw.slice(dictStart, si) : "";
    const streamBytes = bytes.slice(dataStart, dataEnd);
    let content;
    if (/\/FlateDecode/.test(dict)) {
      content = await decompressFlate(streamBytes);
    } else {
      content = new TextDecoder("latin1").decode(streamBytes);
    }
    result.push({ dict, content: content || "" });
    pos = endsi + 9;
  }
  return result;
}

function parsePdfContentStream(content, toUnicode) {
  const decodeHex = (hex) => {
    const step = hex.length % 4 === 0 && hex.length >= 4 ? 4 : 2;
    let t = "";
    for (let i = 0; i < hex.length; i += step) {
      const code = parseInt(hex.slice(i, i + step), 16);
      t += toUnicode?.get(code) ?? (code >= 0x20 ? String.fromCodePoint(code) : "");
    }
    return t;
  };

  // Process operators in stream order (stateful — spaces come from glyphs & position ops)
  const TOK = /\[([^\]]*)\]\s*TJ|\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj|<([0-9a-fA-F]{2,})>\s*Tj|([-\d.]+)\s+([-\d.]+)\s+T[dD]|[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+([-\d.]+)\s+([-\d.]+)\s+Tm|T\*/g;

  let out = "";
  for (const blk of (content.match(/BT[\s\S]*?ET/g) || [])) {
    let s = "";
    let tmY = null;

    for (const m of blk.matchAll(TOK)) {
      if (m[1] !== undefined) {
        // [array] TJ — hex/string items interleaved with kerning numbers
        for (const it of (m[1].match(/<[0-9a-fA-F]+>|\([^)]*\)|[-\d.]+/g) || [])) {
          if (it[0] === "<") s += decodeHex(it.slice(1, -1));
          else if (it[0] === "(") s += pdec(it.slice(1, -1));
          // negative TJ value = forward advance; < -100 units ≈ word-space width
          else if (parseFloat(it) < -100 && !/[ \n]$/.test(s)) s += " ";
        }
      } else if (m[2] !== undefined) {
        s += pdec(m[2]);                   // (string) Tj
      } else if (m[3] !== undefined) {
        s += decodeHex(m[3]);              // <hex> Tj — no auto-space; space glyphs provide it
      } else if (m[4] !== undefined) {
        // x y Td/TD — relative position move
        const x = parseFloat(m[4]), y = parseFloat(m[5]);
        if (Math.abs(y) > 0.1) {
          s = s.trimEnd() + "\n";          // vertical move → line break
        } else if (x > 1 && !/[ \n]$/.test(s)) {
          s += " ";                        // horizontal gap → word space
        }
      } else if (m[6] !== undefined) {
        // a b c d e f Tm — absolute text matrix; e=x(m[6]), f=y(m[7])
        const y = parseFloat(m[7]);
        if (tmY !== null && Math.abs(y - tmY) > 2) {
          s = s.trimEnd() + "\n";          // y jumped → line break
        } else if (s.length && !/[ \n]$/.test(s)) {
          s += " ";                        // same-ish y, new position → word gap
        }
        tmY = y;
      } else {
        s = s.trimEnd() + "\n";            // T* → next line
      }
    }

    out += s.trim() + "\n";
  }
  return out;
}

async function extractPdf(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const raw = new TextDecoder("latin1").decode(bytes);

  // Decompress every stream in the PDF
  const streams = await collectPdfStreams(bytes, raw);

  // Pass 1 — build unified ToUnicode map from all CMap streams
  const toUnicode = new Map();
  for (const { content } of streams) {
    if (content.includes("beginbfchar") || content.includes("beginbfrange"))
      parseCMap(content, toUnicode);
  }

  // Pass 2 — extract text from content streams (skip image/font binary streams)
  let allText = "";
  for (const { dict, content } of streams) {
    if (!content) continue;
    const skip = /\/Subtype\s*\/Image/.test(dict) || /\/FontFile\d*\b/.test(dict);
    if (!skip) allText += parsePdfContentStream(content, toUnicode);
  }

  // Fallback for truly uncompressed PDFs
  if (allText.trim().length < 50)
    allText = parsePdfContentStream(raw, toUnicode);

  return allText.replace(/\s{3,}/g, "\n").trim();
}
function pdec(s) {
  // Single-pass: handles all PDF string escape sequences without double-processing
  return s.replace(/\\(\\|n|r|t|\d{3}|.)/g, (_, c) => {
    if (c === "\\") return "\\";
    if (c === "n" || c === "r") return " ";
    if (c === "t") return " ";
    if (/^\d{3}$/.test(c)) return String.fromCharCode(parseInt(c, 8));
    return c; // \x → x  (unknown escape = literal char)
  });
}

// ─── Util ─────────────────────────────────────────────────────────────────────
function esc(s) {
  if (typeof s !== "string") return "";
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
          .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}

init();
