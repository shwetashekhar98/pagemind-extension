// PageMind AI — Content Script
// Runs on LinkedIn and GitHub pages, listens for scrape requests from popup.

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const url = window.location.href;

  if (request.action === "scrape") {
    if (url.includes("linkedin.com/in/")) {
      sendResponse({ success: true, payload: scrapeLinkedIn(url) });
    } else {
      sendResponse({ success: false, error: "Unsupported page" });
    }
    return true;
  }

  if (request.action === "get_email") {
    getEmailFromContactInfo()
      .then(email => sendResponse({ email }))
      .catch(() => sendResponse({ email: "" }));
    return true; // async
  }

  return false;
});

// ─── LinkedIn Scraper ───────────────────────────────────────────────────────

function scrapeLinkedIn(url) {
  const getText = (selector) => {
    const el = document.querySelector(selector);
    return el ? el.innerText.trim() : "";
  };

  const name =
    getText("h1") ||
    getText(".text-heading-xlarge") ||
    getText(".pv-text-details__left-panel h1");

  const headline =
    getText(".text-body-medium.break-words") ||
    getText(".pv-text-details__left-panel .text-body-medium");

  const location =
    getText(".text-body-small.inline.t-black--light.break-words") ||
    getText(".text-body-small.inline");

  // About section
  let about = "";
  const aboutSection = document.querySelector("#about");
  if (aboutSection) {
    const aboutContainer = aboutSection.closest("section");
    if (aboutContainer) {
      const aboutEl =
        aboutContainer.querySelector(".pv-shared-text-with-see-more span") ||
        aboutContainer.querySelector(".visually-hidden") ||
        aboutContainer.querySelector("span[aria-hidden='true']");
      about = aboutEl ? aboutEl.innerText.trim() : "";
    }
  }
  if (!about) {
    const spans = document.querySelectorAll(
      ".pv-shared-text-with-see-more span[aria-hidden='true']"
    );
    if (spans.length > 0) about = spans[0].innerText.trim();
  }

  // Experience — top 6 entries
  const experience = [];
  const expSection = document.querySelector("#experience");
  if (expSection) {
    const expContainer = expSection.closest("section");
    if (expContainer) {
      const items = expContainer.querySelectorAll("li.artdeco-list__item");
      items.forEach((item, i) => {
        if (i >= 6) return;
        const title =
          item.querySelector(".t-bold span[aria-hidden='true']")?.innerText?.trim() ||
          item.querySelector(".mr1.t-bold span")?.innerText?.trim() ||
          "";
        const company =
          item.querySelector(".t-14.t-normal span[aria-hidden='true']")?.innerText?.trim() ||
          item.querySelector(".pv-entity__secondary-title")?.innerText?.trim() ||
          "";
        if (title || company) experience.push(`${title} at ${company}`.trim());
      });
    }
  }

  // Education — top 4 entries
  const education = [];
  const eduSection = document.querySelector("#education");
  if (eduSection) {
    const eduContainer = eduSection.closest("section");
    if (eduContainer) {
      const items = eduContainer.querySelectorAll("li.artdeco-list__item");
      items.forEach((item, i) => {
        if (i >= 4) return;
        const school =
          item.querySelector(".t-bold span[aria-hidden='true']")?.innerText?.trim() ||
          "";
        const degree =
          item.querySelector(".t-14.t-normal span[aria-hidden='true']")?.innerText?.trim() ||
          "";
        if (school) education.push(`${school}${degree ? " — " + degree : ""}`.trim());
      });
    }
  }

  // Skills — top 10
  const skills = [];
  const skillsSection = document.querySelector("#skills");
  if (skillsSection) {
    const skillsContainer = skillsSection.closest("section");
    if (skillsContainer) {
      const items = skillsContainer.querySelectorAll(".t-bold span[aria-hidden='true']");
      items.forEach((el, i) => {
        if (i >= 10) return;
        const text = el.innerText.trim();
        if (text) skills.push(text);
      });
    }
  }

  // Current company — from first experience entry
  let currentCompany = "";
  if (expSection) {
    const expContainer = expSection.closest("section");
    if (expContainer) {
      const first = expContainer.querySelector("li.artdeco-list__item");
      if (first) {
        currentCompany =
          first.querySelector(".t-14.t-normal span[aria-hidden='true']")?.innerText?.trim() || "";
      }
    }
  }

  // Recent activity — first post text, first 300 chars
  let recentActivity = "";
  const activitySection = document.querySelector("#recent-activity-section");
  if (activitySection) {
    const postEl = activitySection.querySelector(
      ".feed-shared-update-v2__description span[dir='ltr']"
    );
    if (postEl) recentActivity = postEl.innerText.trim().slice(0, 300);
  }
  if (!recentActivity) {
    const postEls = document.querySelectorAll(
      ".feed-shared-update-v2__description span[dir='ltr']"
    );
    if (postEls.length > 0) recentActivity = postEls[0].innerText.trim().slice(0, 300);
  }

  return {
    type: "linkedin_profile",
    url,
    data: { name, headline, location, currentCompany, about, experience, education, skills, recentActivity },
  };
}

// ─── Email from Contact Info overlay (live page, user is logged in) ──────────

async function getEmailFromContactInfo() {
  const contactLink =
    document.querySelector('a[href*="overlay/contact-info"]') ||
    document.querySelector('a[href*="contact-info"]');
  if (!contactLink) return "";

  contactLink.click();
  await new Promise(r => setTimeout(r, 2500)); // wait for modal to render

  const emailLink = document.querySelector('a[href^="mailto:"]');
  const email = emailLink ? emailLink.href.replace("mailto:", "").trim() : "";

  // Close the modal
  const closeBtn =
    document.querySelector('button[aria-label="Dismiss"]') ||
    document.querySelector('.artdeco-modal__dismiss') ||
    document.querySelector('button[data-test-modal-close-btn]');
  if (closeBtn) closeBtn.click();

  return email;
}

// ─── GitHub Scraper ─────────────────────────────────────────────────────────

function isGitHubRepo(url) {
  // Match github.com/owner/repo but not github.com/owner or root
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  return url.includes("github.com") && parts.length >= 2;
}

function scrapeGitHub(url) {
  const getText = (selector) => {
    const el = document.querySelector(selector);
    return el ? el.innerText.trim() : "";
  };

  const repoName =
    getText('[itemprop="name"] a') ||
    getText(".AppHeader-context-item-label") ||
    document.title.split("·")[0]?.trim() ||
    "";

  const description =
    getText(".f4.my-3") ||
    getText(".repository-description") ||
    getText('[data-target="about-sidebar.description"] p') ||
    "";

  // Stars & forks
  const starsEl =
    document.querySelector('#repo-stars-counter-star') ||
    document.querySelector('[href$="/stargazers"] .Counter') ||
    document.querySelector('[id="repo-stars-counter-star"]');
  const stars = starsEl ? starsEl.title || starsEl.innerText.trim() : "0";

  const forksEl =
    document.querySelector('[href$="/forks"] .Counter') ||
    document.querySelector('#repo-network-counter');
  const forks = forksEl ? forksEl.title || forksEl.innerText.trim() : "0";

  // Primary language
  const language =
    getText('[data-ga-click*="language"]') ||
    getText('.d-inline .color-fg-default') ||
    getText('[itemprop="programmingLanguage"]') ||
    getText('.repository-lang-stats-graph + ul .d-inline') ||
    "";

  // Topics
  const topics = [];
  document.querySelectorAll('[data-octo-click="topic_click"] span').forEach((el) => {
    topics.push(el.innerText.trim());
  });
  // fallback
  if (topics.length === 0) {
    document.querySelectorAll('.topic-tag').forEach((el) => {
      topics.push(el.innerText.trim());
    });
  }

  // File list — top 20 from file explorer table
  const fileList = [];
  const fileRows = document.querySelectorAll(
    "table.files tbody tr, [aria-label='Files'] [role='row'], .js-navigation-item"
  );
  fileRows.forEach((row, i) => {
    if (i >= 20) return;
    const nameEl =
      row.querySelector(".js-navigation-open") ||
      row.querySelector("[data-testid='filename']") ||
      row.querySelector(".react-directory-filename-cell a");
    if (nameEl) fileList.push(nameEl.innerText.trim());
  });

  // README — first 1500 chars
  let readme = "";
  const readmeEl =
    document.querySelector("#readme article") ||
    document.querySelector(".markdown-body");
  if (readmeEl) readme = readmeEl.innerText.trim().slice(0, 1500);

  // Latest commit message
  const latestCommit =
    getText('[data-testid="latest-commit-message"] a') ||
    getText(".commit-message") ||
    getText('[aria-label="Latest commit"] .Link--primary") ') ||
    "";

  return {
    type: "github_repo",
    url,
    data: { repoName, description, stars, forks, language, topics, fileList, readme, latestCommit },
  };
}
