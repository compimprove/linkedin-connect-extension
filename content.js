const LINKEDIN_HOSTS = new Set(["www.linkedin.com", "linkedin.com"]);
const TARGET_TITLE = "People you may know based on your recent activity";
const PANEL_ID = "linkedin-connect-panel";
const MIN_MUTUAL_CONNECTIONS = 100;
const MAX_CONNECTS_PER_SESSION = 70;
const MATCHED_BUTTON_CLASS = "linkedin-connect-match-button";
const PROCESSED_BUTTON_ATTR = "data-linkedin-connect-processed";
const WEEKLY_LIMIT_TEXT = "reached the weekly limit for connection invitations";
const MAIN_FEED_CONTAINER_SELECTOR = '[componentkey="container-update-list_mainFeed-lazy-container"]';
const HIDDEN_FEED_CHILD_ATTR = "data-linkedin-connect-feed-hidden";
const HIDE_FEED_SETTING_KEY = "hideLinkedinMainFeed";
const TITLE_SCORING = {
  strongInclude: [
    "software engineer",
    "software developer",
    "senior software engineer",
    "senior software developer",
    "full stack",
    "fullstack",
    "backend developer",
    "backend engineer",
    "frontend developer",
    "frontend engineer",
    "java developer",
    "java software engineer",
    "senior java developer",
    ".net engineer",
    "golang developer",
    "devops engineer",
    "data engineer",
    "analytics engineer",
    "ai engineer",
    "ml engineer",
    "machine learning engineer",
    "business analyst",
    "it business analyst",
    "talent acquisition",
    "talent acquisition specialist",
    "talent acquisition executive",
    "talent acquisition lead",
    "talent acquisition leader",
    "talent acquisition manager",
    "head of talent acquisition",
    "technical recruiter",
    "recruiter",
    "recruitment consultant",
    "recruitment executive",
    "headhunter",
    "human resources",
    "hr specialist",
    "hr generalist",
    "hr manager",
    "solution architect",
    "technical leader",
    "technical architect",
    "enterprise architect"
  ],
  mediumInclude: [
    "backend",
    "frontend",
    "front end",
    "back end",
    "full stack developer",
    "full stack engineer",
    "software",
    "developer",
    "engineer",
    "data analytics",
    "data",
    "business analyst",
    "ba",
    "recruitment",
    "talent partner",
    "employer branding",
    "people ops",
    "hr",
    "human resource",
    "recruiter",
    "technical recruitment"
  ],
  strongExclude: [
    "business development representative",
    "customer service",
    "sales",
    "service delivery director",
    "automation tester",
    "tester",
    "test lead",
    "qc engineer",
    "qa engineer",
    "quality assurance",
    "testing",
    "lecturer",
    "co-founder",
    "career advisor"
  ],
  reviewOnly: [
    "consultant",
    "specialist",
    "manager",
    "director",
    "lead"
  ]
};

const state = {
  isRunning: false,
  loopToken: 0,
  lastCount: 0,
  lastMatchCount: 0,
  sessionConnectCount: 0,
  isBlockedByWeeklyLimit: false,
  isSyncScheduled: false,
  lastDialog: null,
  nonMatchingProfiles: new Map(),
  hideMainFeedEnabled: false
};

if (LINKEDIN_HOSTS.has(window.location.hostname)) {
  startLinkedinConnect();
}

function startLinkedinConnect() {
  injectPanelStyles();
  initializeFeedSetting();
  registerRuntimeListeners();
  syncPanel();

  const observer = new MutationObserver((mutations) => {
    if (shouldIgnoreMutations(mutations)) {
      return;
    }

    scheduleSync();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

function scheduleSync() {
  if (state.isSyncScheduled) {
    return;
  }

  state.isSyncScheduled = true;

  window.setTimeout(() => {
    state.isSyncScheduled = false;
    syncPanel();
  }, 150);
}

function syncPanel() {
  syncMainFeedVisibility();

  if (hasWeeklyInvitationLimitAlert()) {
    handleWeeklyLimitReached();
  }

  const targetDialog = findTargetDialog();
  const existingPanel = document.getElementById(PANEL_ID);

  if (!targetDialog) {
    stopLoop();
    state.lastDialog = null;
    state.nonMatchingProfiles.clear();
    if (existingPanel) {
      existingPanel.remove();
    }
    return;
  }

  if (getComputedStyle(targetDialog).position === "static") {
    targetDialog.style.position = "relative";
  }

  targetDialog.style.overflow = "visible";

  if (existingPanel && existingPanel.parentElement !== targetDialog) {
    existingPanel.remove();
  }

  const panel = document.getElementById(PANEL_ID) || createPanel();
  if (panel.parentElement !== targetDialog) {
    targetDialog.appendChild(panel);
  }

  if (state.lastDialog !== targetDialog) {
    refreshDialogMetrics(targetDialog);
    state.lastDialog = targetDialog;
  } else {
    highlightMatchingProfiles(targetDialog);
  }

  updatePanel();
}

function initializeFeedSetting() {
  chrome.storage.local.get({ [HIDE_FEED_SETTING_KEY]: false }, (result) => {
    state.hideMainFeedEnabled = Boolean(result[HIDE_FEED_SETTING_KEY]);
    syncMainFeedVisibility();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[HIDE_FEED_SETTING_KEY]) {
      return;
    }

    state.hideMainFeedEnabled = Boolean(changes[HIDE_FEED_SETTING_KEY].newValue);
    syncMainFeedVisibility();
  });
}

function registerRuntimeListeners() {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== "object") {
      return;
    }

    if (message.type === "linkedin-connect:set-hide-main-feed") {
      state.hideMainFeedEnabled = Boolean(message.enabled);
      syncMainFeedVisibility();
      sendResponse({ ok: true, enabled: state.hideMainFeedEnabled });
    }

    if (message.type === "linkedin-connect:get-hide-main-feed-state") {
      sendResponse({ enabled: state.hideMainFeedEnabled });
    }
  });
}

function syncMainFeedVisibility() {
  const feedContainers = document.querySelectorAll(MAIN_FEED_CONTAINER_SELECTOR);

  for (const container of feedContainers) {
    toggleMainFeedChildren(container, state.hideMainFeedEnabled);
  }
}

function toggleMainFeedChildren(container, shouldHide) {
  const children = Array.from(container.children);

  children.forEach((child, index) => {
    if (!(child instanceof HTMLElement) || index === 0) {
      return;
    }

    if (shouldHide) {
      if (!child.dataset.linkedinConnectOriginalDisplay) {
        child.dataset.linkedinConnectOriginalDisplay = child.style.display || "";
      }
      child.style.display = "none";
      child.setAttribute(HIDDEN_FEED_CHILD_ATTR, "true");
      return;
    }

    if (child.getAttribute(HIDDEN_FEED_CHILD_ATTR) !== "true") {
      return;
    }

    child.style.display = child.dataset.linkedinConnectOriginalDisplay || "";
    delete child.dataset.linkedinConnectOriginalDisplay;
    child.removeAttribute(HIDDEN_FEED_CHILD_ATTR);
  });
}

function findTargetDialog() {
  const dialogs = document.querySelectorAll("dialog[open]");

  for (const dialog of dialogs) {
    const heading = dialog.querySelector("h1, h2, h3, header h1, header h2, header h3");
    if (heading && normalizeText(heading.textContent) === TARGET_TITLE) {
      return dialog;
    }
  }

  return null;
}

function createPanel() {
  const panel = document.createElement("section");
  panel.id = PANEL_ID;
  panel.className = PANEL_ID;

  const title = document.createElement("div");
  title.className = `${PANEL_ID}__title`;
  title.textContent = "Ready to connect";

  const status = document.createElement("div");
  status.className = `${PANEL_ID}__status`;
  status.dataset.role = "status";

  const button = document.createElement("button");
  button.type = "button";
  button.className = `${PANEL_ID}__button`;
  button.dataset.role = "toggle";
  button.addEventListener("click", onToggleClick);

  const list = document.createElement("div");
  list.className = `${PANEL_ID}__list`;
  list.dataset.role = "list";

  panel.appendChild(title);
  panel.appendChild(status);
  panel.appendChild(button);
  panel.appendChild(list);

  return panel;
}

function updatePanel() {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) {
    return;
  }

  const button = panel.querySelector('[data-role="toggle"]');
  const status = panel.querySelector('[data-role="status"]');
  const list = panel.querySelector('[data-role="list"]');
  const count = state.lastCount;
  const matchCount = state.lastMatchCount;

  if (status) {
    if (state.isBlockedByWeeklyLimit) {
      status.textContent = "Blocked: LinkedIn weekly invitation limit reached. Automation is locked for this page.";
    } else {
      status.textContent = state.isRunning
        ? `${count} profiles found, ${matchCount} visible matches (>= ${MIN_MUTUAL_CONNECTIONS}). Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`
        : `${count} profiles found, ${matchCount} matches (>= ${MIN_MUTUAL_CONNECTIONS}). Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`;
    }
  }

  if (button) {
    button.textContent = state.isBlockedByWeeklyLimit ? "Blocked" : (state.isRunning ? "Stop" : "Connect");
    button.dataset.running = String(state.isRunning);
    button.disabled = state.isBlockedByWeeklyLimit;
  }

  if (list) {
    renderMatchedProfileList(list);
  }
}

function onToggleClick() {
  if (state.isBlockedByWeeklyLimit || hasWeeklyInvitationLimitAlert()) {
    handleWeeklyLimitReached();
    updatePanel();
    return;
  }

  const targetDialog = findTargetDialog();
  if (!targetDialog) {
    stopLoop();
    syncPanel();
    return;
  }

  if (state.isRunning) {
    stopLoop();
    updatePanel();
    return;
  }

  startLoop(targetDialog);
}

function startLoop(targetDialog) {
  state.isRunning = true;
  state.loopToken += 1;
  const token = state.loopToken;
  state.nonMatchingProfiles.clear();
  state.sessionConnectCount = 0;
  refreshDialogMetrics(targetDialog);
  updatePanel();
  runScrollLoop(token);
}

function stopLoop() {
  state.isRunning = false;
  state.loopToken += 1;
}

async function runScrollLoop(token) {
  while (state.isRunning && token === state.loopToken) {
    if (state.isBlockedByWeeklyLimit || hasWeeklyInvitationLimitAlert()) {
      handleWeeklyLimitReached();
      updatePanel();
      return;
    }

    if (state.sessionConnectCount >= MAX_CONNECTS_PER_SESSION) {
      stopLoop();
      updatePanel();
      return;
    }

    const targetDialog = findTargetDialog();
    if (!targetDialog) {
      stopLoop();
      syncPanel();
      return;
    }

    const scanResult = refreshDialogMetrics(targetDialog);
    updatePanel();

    const scrollContainer = findScrollContainer(targetDialog);
    if (!scrollContainer) {
      stopLoop();
      updatePanel();
      return;
    }

    const nextMatch = scanResult.matches.find((buttonElement) => {
      return isElementVisibleInContainer(buttonElement, scrollContainer);
    });

    if (nextMatch) {
      nextMatch.setAttribute(PROCESSED_BUTTON_ATTR, "true");
      nextMatch.click();
      state.sessionConnectCount += 1;
      updatePanel();

      await waitRandom(4000, 10000);

      if (!state.isRunning || token !== state.loopToken) {
        return;
      }

      continue;
    }

    await waitRandom(4000, 10000);

    if (!state.isRunning || token !== state.loopToken) {
      return;
    }

    const previousTop = scrollContainer.scrollTop;
    const nextTop = Math.min(
      previousTop + Math.max(320, Math.floor(scrollContainer.clientHeight * 0.8)),
      scrollContainer.scrollHeight
    );

    scrollContainer.scrollTo({
      top: nextTop,
      behavior: "smooth"
    });

    await waitRandom(4000, 10000);

    if (!state.isRunning || token !== state.loopToken) {
      return;
    }

    refreshDialogMetrics(targetDialog);
    updatePanel();

    if (scrollContainer.scrollTop === previousTop && nextTop >= scrollContainer.scrollHeight) {
      continue;
    }
  }
}

function refreshDialogMetrics(targetDialog) {
  const scanResult = scanProfiles(targetDialog);
  state.lastCount = scanResult.totalProfiles;
  state.lastMatchCount = scanResult.matches.length;
  return scanResult;
}

function scanProfiles(targetDialog) {
  const profileLinks = targetDialog.querySelectorAll('a[href*="/in/"]');
  const uniqueProfiles = new Set();
  const matches = [];

  for (const link of profileLinks) {
    const href = link.getAttribute("href");
    if (href) {
      uniqueProfiles.add(href);
    }
  }

  const connectButtons = targetDialog.querySelectorAll('button[aria-label^="Invite "]');

  for (const button of connectButtons) {
    const buttonElement = button instanceof HTMLButtonElement ? button : null;
    if (!buttonElement) {
      continue;
    }

    const mutualCount = getMutualConnectionCount(buttonElement);
    const profileTitle = getProfileTitle(buttonElement);
    const profileHref = getProfileHref(buttonElement);
    const titleScore = scoreProfileTitle(profileTitle);
    const isProcessed = buttonElement.getAttribute(PROCESSED_BUTTON_ATTR) === "true";
    const isMatch = mutualCount >= MIN_MUTUAL_CONNECTIONS && titleScore.isMatch;

    buttonElement.classList.toggle(MATCHED_BUTTON_CLASS, isMatch);

    if (isMatch && !isProcessed) {
      matches.push(buttonElement);
    } else if (!isMatch) {
      buttonElement.removeAttribute(PROCESSED_BUTTON_ATTR);
    }

    if (!isMatch && mutualCount >= MIN_MUTUAL_CONNECTIONS && profileHref && profileTitle) {
      state.nonMatchingProfiles.set(profileHref, {
        title: profileTitle,
        mutualCount,
        score: titleScore.score,
        matchedTerms: titleScore.matchedTerms
      });
    }
  }

  return {
    totalProfiles: uniqueProfiles.size,
    matches
  };
}

function isElementVisibleInContainer(element, container) {
  if (!element || !container || element.disabled || element.getAttribute("aria-disabled") === "true") {
    return false;
  }

  const elementStyles = getComputedStyle(element);
  if (elementStyles.display === "none" || elementStyles.visibility === "hidden" || Number.parseFloat(elementStyles.opacity) === 0) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return false;
  }

  const containerRect = container.getBoundingClientRect();

  return rect.bottom > containerRect.top
    && rect.top < containerRect.bottom
    && rect.right > containerRect.left
    && rect.left < containerRect.right;
}

function hasWeeklyInvitationLimitAlert() {
  const alerts = document.querySelectorAll('[role="alert"]');

  for (const alert of alerts) {
    const text = normalizeText(alert.textContent || "").toLowerCase();
    if (text.includes(WEEKLY_LIMIT_TEXT)) {
      return true;
    }
  }

  return false;
}

function handleWeeklyLimitReached() {
  if (!state.isBlockedByWeeklyLimit) {
    stopLoop();
    state.isBlockedByWeeklyLimit = true;
  }
}

function highlightMatchingProfiles(targetDialog) {
  scanProfiles(targetDialog);
}

function getMutualConnectionCount(buttonElement) {
  const card = findProfileCard(buttonElement);
  if (!card) {
    return 0;
  }

  const mutualText = card.textContent || "";
  const match = mutualText.match(/and\s+([\d,]+)\s+other mutual connection/i);

  if (match) {
    return Number.parseInt(match[1].replaceAll(",", ""), 10) || 0;
  }

  return 0;
}

function getProfileTitle(buttonElement) {
  const card = findProfileCard(buttonElement);
  if (!card) {
    return "";
  }

  const link = card.querySelector('a[href*="/in/"]');
  if (!link) {
    return "";
  }

  const paragraphCandidates = Array.from(link.querySelectorAll("p"))
    .map((node) => normalizeText(node.textContent || ""))
    .filter(Boolean);

  if (paragraphCandidates.length > 0) {
    return paragraphCandidates[paragraphCandidates.length - 1];
  }

  const textCandidates = Array.from(link.querySelectorAll("span"))
    .map((node) => normalizeText(node.textContent || ""))
    .filter(Boolean);

  return textCandidates[1] || textCandidates[0] || normalizeText(link.textContent || "");
}

function getProfileHref(buttonElement) {
  const card = findProfileCard(buttonElement);
  const link = card ? card.querySelector('a[href*="/in/"]') : null;
  return link ? link.getAttribute("href") || "" : "";
}

function findProfileCard(buttonElement) {
  let current = buttonElement.parentElement;

  while (current && current !== document.body) {
    if (current.querySelector('a[href*="/in/"]')) {
      return current;
    }

    current = current.parentElement;
  }

  return null;
}

function scoreProfileTitle(title) {
  const normalizedTitle = normalizeTitleForScoring(title);
  let score = 0;
  const matchedTerms = [];

  for (const keyword of TITLE_SCORING.strongInclude) {
    if (normalizedTitle.includes(keyword)) {
      score += 3;
      matchedTerms.push(keyword);
    }
  }

  for (const keyword of TITLE_SCORING.mediumInclude) {
    if (normalizedTitle.includes(keyword)) {
      score += 2;
      matchedTerms.push(keyword);
    }
  }

  for (const keyword of TITLE_SCORING.strongExclude) {
    if (normalizedTitle.includes(keyword)) {
      score -= 3;
      matchedTerms.push(`!${keyword}`);
    }
  }

  const hasReviewOnlyTerm = TITLE_SCORING.reviewOnly.some((keyword) => normalizedTitle.includes(keyword));
  const hasIncludeTerm = matchedTerms.some((keyword) => !keyword.startsWith("!"));

  if (hasReviewOnlyTerm && !hasIncludeTerm) {
    score = Math.min(score, 0);
  }

  return {
    score,
    matchedTerms,
    isMatch: score >= 3
  };
}

function normalizeTitleForScoring(title) {
  return normalizeText(title)
    .toLowerCase()
    .replace(/[#|@]/g, " ")
    .replace(/\bfront\s*end\b/g, "frontend")
    .replace(/\bback\s*end\b/g, "backend")
    .replace(/\bfull\s*-\s*stack\b/g, "full stack")
    .replace(/\btalent accquisition\b/g, "talent acquisition")
    .replace(/\bhr it\b/g, "hr")
    .replace(/[^\p{L}\p{N}.+\s/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findScrollContainer(targetDialog) {
  const candidates = targetDialog.querySelectorAll("div, section");
  let bestCandidate = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    const styles = getComputedStyle(candidate);
    const overflowY = styles.overflowY;
    const isScrollable = (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay")
      && candidate.scrollHeight > candidate.clientHeight + 24;

    const score = candidate.scrollHeight - candidate.clientHeight;

    if (isScrollable && score > bestScore) {
      bestCandidate = candidate;
      bestScore = score;
    }
  }

  return bestCandidate || targetDialog;
}

function injectPanelStyles() {
  const styleId = `${PANEL_ID}-styles`;
  if (document.getElementById(styleId)) {
    return;
  }

  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
    .${PANEL_ID} {
      position: absolute;
      top: 16px;
      left: calc(100% + 16px);
      z-index: 2147483647;
      min-width: 220px;
      padding: 12px;
      border-radius: 16px;
      background: rgba(11, 24, 41, 0.94);
      color: #ffffff;
      box-shadow: 0 18px 36px rgba(3, 20, 40, 0.32);
      font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      backdrop-filter: blur(10px);
    }

    .${PANEL_ID}__title {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.01em;
    }

    .${PANEL_ID}__status {
      margin-top: 6px;
      color: rgba(255, 255, 255, 0.82);
    }

    .${PANEL_ID}__button {
      margin-top: 10px;
      width: 100%;
      border: 0;
      border-radius: 10px;
      padding: 10px 12px;
      background: linear-gradient(135deg, #0a66c2, #004182);
      color: #ffffff;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    .${PANEL_ID}__button[data-running="true"] {
      background: linear-gradient(135deg, #c62828, #8e0000);
    }

    .${PANEL_ID}__list {
      margin-top: 12px;
      max-height: 260px;
      overflow-y: auto;
      padding-right: 4px;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }

    .${PANEL_ID}__item {
      padding: 8px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .${PANEL_ID}__item:last-child {
      border-bottom: 0;
    }

    .${PANEL_ID}__item-title {
      font-weight: 600;
      color: #ffffff;
    }

    .${PANEL_ID}__item-meta {
      margin-top: 2px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.7);
    }

    .${MATCHED_BUTTON_CLASS} {
      border: 2px solid #d32f2f !important;
      box-shadow: 0 0 0 2px rgba(211, 47, 47, 0.18);
    }
  `;

  document.head.appendChild(style);
}

function shouldIgnoreMutations(mutations) {
  return mutations.every((mutation) => {
    const target = mutation.target instanceof Element ? mutation.target : null;
    return Boolean(target && target.closest(`#${PANEL_ID}`));
  });
}

function normalizeText(value) {
  return value.replace(/\s+/g, " ").trim();
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function waitRandom(minMs, maxMs) {
  const duration = randomBetween(minMs, maxMs);
  return wait(duration);
}

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function renderMatchedProfileList(container) {
  const profiles = Array.from(state.nonMatchingProfiles.values());

  if (profiles.length === 0) {
    container.innerHTML = `<div class="${PANEL_ID}__item"><div class="${PANEL_ID}__item-meta">No non-matching profiles seen yet.</div></div>`;
    return;
  }

  container.innerHTML = profiles
    .map((profile) => {
      return `
        <div class="${PANEL_ID}__item">
          <div class="${PANEL_ID}__item-title">${escapeHtml(profile.title)}</div>
          <div class="${PANEL_ID}__item-meta">${profile.mutualCount} mutual connections</div>
        </div>
      `;
    })
    .join("");
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
