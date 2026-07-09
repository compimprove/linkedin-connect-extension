const LINKEDIN_HOSTS = new Set(["www.linkedin.com", "linkedin.com"]);
const GROW_PATH = "/mynetwork/grow";
const PANEL_ID = "linkedin-connect-panel";
const MIN_MUTUAL_CONNECTIONS = 100;
const MAX_CONNECTS_PER_SESSION = 70;
const MAX_AUTO_REFRESH_ATTEMPTS = 3;
const AUTO_REFRESH_RESUME_KEY = "linkedin-connect-auto-refresh-resume";
const PANEL_MINIMIZED_KEY = "linkedin-connect-panel-minimized";
const AUTO_RESUME_MAX_AGE_MS = 10 * 60 * 1000;
const AUTO_REFRESH_DELAY_MS = 1500;
const AUTO_RESUME_TIMEOUT_MS = 15000;
const AUTO_RESUME_POLL_MS = 500;
const MATCHED_BUTTON_CLASS = "linkedin-connect-match-button";
const PROCESSED_MATCHED_BUTTON_CLASS = "linkedin-connect-processed-button";
const PROCESSED_BUTTON_ATTR = "data-linkedin-connect-processed";
const WEEKLY_LIMIT_TEXT = "reached the weekly limit for connection invitations";
const INVITE_MODAL_TITLE = "Add a note to your invitation?";
const SEND_WITHOUT_NOTE_LABEL = "Send without a note";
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
    "business development expertise",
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
  lastActionableMatchCount: 0,
  sessionConnectCount: 0,
  isBlockedByWeeklyLimit: false,
  isAutoRefreshing: false,
  isRecommendationListExhausted: false,
  isPanelMinimized: readPanelMinimizedState(),
  autoRefreshAttempts: 0,
  autoRefreshTimeoutId: null,
  isSyncScheduled: false,
  nonMatchingProfiles: new Map()
};

if (LINKEDIN_HOSTS.has(window.location.hostname)) {
  startLinkedinConnect();
}

function startLinkedinConnect() {
  injectPanelStyles();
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

  resumeLoopAfterRefreshIfNeeded();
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
  if (hasWeeklyInvitationLimitAlert()) {
    handleWeeklyLimitReached();
  }

  const scanRoot = getActiveTarget();
  const existingPanel = document.getElementById(PANEL_ID);

  if (!scanRoot) {
    stopLoop();
    state.nonMatchingProfiles.clear();
    if (existingPanel) {
      existingPanel.remove();
    }
    return;
  }

  const panel = document.getElementById(PANEL_ID) || createPanel();
  if (panel.parentElement !== document.body) {
    panel.dataset.mode = "fixed";
    document.body.appendChild(panel);
  }

  refreshDialogMetrics(scanRoot);
  updatePanel();
}

function getActiveTarget() {
  return findGrowPageRoot();
}

function findGrowPageRoot() {
  if (!isGrowPage()) {
    return null;
  }

  return document.querySelector('[role="main"][data-sdui-screen*="Grow"]')
    || document.querySelector('[data-sdui-screen*="mynetwork.Grow"]')
    || document.querySelector('[data-sdui-screen*="Grow"]')
    || document.querySelector('[role="main"]');
}

function isGrowPage() {
  return normalizePath(window.location.pathname) === GROW_PATH;
}

function normalizePath(pathname) {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized || "/";
}

function createPanel() {
  const panel = document.createElement("section");
  panel.id = PANEL_ID;
  panel.className = PANEL_ID;

  const header = document.createElement("div");
  header.className = `${PANEL_ID}__header`;

  const title = document.createElement("div");
  title.className = `${PANEL_ID}__title`;
  title.textContent = "Ready to connect";

  const minimizeButton = document.createElement("button");
  minimizeButton.type = "button";
  minimizeButton.className = `${PANEL_ID}__minimize`;
  minimizeButton.dataset.role = "minimize";
  minimizeButton.addEventListener("click", onMinimizeClick);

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

  header.appendChild(title);
  header.appendChild(minimizeButton);

  panel.appendChild(header);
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
  const minimizeButton = panel.querySelector('[data-role="minimize"]');
  const status = panel.querySelector('[data-role="status"]');
  const list = panel.querySelector('[data-role="list"]');
  const count = state.lastCount;
  const actionableMatchCount = state.lastActionableMatchCount;
  const isMinimized = state.isPanelMinimized;

  panel.dataset.minimized = String(isMinimized);

  if (status) {
    if (isMinimized) {
      status.textContent = `${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION} sent`;
    } else if (state.isBlockedByWeeklyLimit) {
      status.textContent = "Blocked: LinkedIn weekly invitation limit reached. Automation is locked for this page.";
    } else if (state.isAutoRefreshing) {
      status.textContent = `Refreshing recommendation list (${state.autoRefreshAttempts}/${MAX_AUTO_REFRESH_ATTEMPTS})... Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`;
    } else if (state.isRecommendationListExhausted) {
      status.textContent = state.autoRefreshAttempts >= MAX_AUTO_REFRESH_ATTEMPTS
        ? `${count} profiles found, no more recommendations are available after ${MAX_AUTO_REFRESH_ATTEMPTS} refresh attempts. Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`
        : `${count} profiles found, no more recommendations are available in this list. Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`;
    } else {
      status.textContent = state.isRunning
        ? `${count} profiles found, ${actionableMatchCount} visible matches (>= ${MIN_MUTUAL_CONNECTIONS}). Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`
        : `${count} profiles found, ${actionableMatchCount} matches (>= ${MIN_MUTUAL_CONNECTIONS}). Connected ${state.sessionConnectCount}/${MAX_CONNECTS_PER_SESSION}.`;
    }
  }

  if (minimizeButton) {
    minimizeButton.textContent = isMinimized ? "+" : "Minimize";
    minimizeButton.setAttribute("aria-label", isMinimized ? "Expand Ready to connect panel" : "Minimize Ready to connect panel");
    minimizeButton.setAttribute("aria-expanded", String(!isMinimized));
    minimizeButton.title = isMinimized ? "Expand" : "Minimize";
  }

  if (button) {
    if (state.isBlockedByWeeklyLimit) {
      button.textContent = isMinimized ? "!" : "Blocked";
      button.setAttribute("aria-label", "LinkedIn weekly invitation limit reached");
      button.title = "Blocked";
    } else if (state.isAutoRefreshing) {
      button.textContent = isMinimized ? "X" : "Cancel refresh";
      button.setAttribute("aria-label", "Cancel refresh");
      button.title = "Cancel refresh";
    } else if (state.isRecommendationListExhausted) {
      button.textContent = isMinimized ? "R" : "Retry scan";
      button.setAttribute("aria-label", "Retry scan");
      button.title = "Retry scan";
    } else {
      button.textContent = isMinimized
        ? (state.isRunning ? "S" : "C")
        : (state.isRunning ? "Stop" : "Connect");
      button.setAttribute("aria-label", state.isRunning ? "Stop connecting" : "Start connecting");
      button.title = state.isRunning ? "Stop" : "Connect";
    }
    button.dataset.running = String(state.isRunning);
    button.disabled = state.isBlockedByWeeklyLimit;
  }

  if (list) {
    renderMatchedProfileList(list);
  }
}

function onMinimizeClick() {
  state.isPanelMinimized = !state.isPanelMinimized;
  writePanelMinimizedState(state.isPanelMinimized);
  updatePanel();
}

function onToggleClick() {
  if (state.isAutoRefreshing) {
    cancelScheduledAutoRefresh();
    updatePanel();
    return;
  }

  if (state.isBlockedByWeeklyLimit || hasWeeklyInvitationLimitAlert()) {
    handleWeeklyLimitReached();
    updatePanel();
    return;
  }

  const scanRoot = getActiveTarget();
  if (!scanRoot) {
    stopLoop();
    syncPanel();
    return;
  }

  if (state.isRunning) {
    stopLoop();
    updatePanel();
    return;
  }

  startLoop(scanRoot);
}

function startLoop(targetRoot, options = {}) {
  const isResume = options.isResume === true;
  state.isRunning = true;
  state.loopToken += 1;
  const token = state.loopToken;
  state.nonMatchingProfiles.clear();
  state.sessionConnectCount = isResume
    ? clampSessionConnectCount(options.sessionConnectCount)
    : 0;
  state.autoRefreshAttempts = isResume
    ? clampAutoRefreshAttempts(options.refreshAttempts)
    : 0;
  state.isAutoRefreshing = false;
  state.isRecommendationListExhausted = false;
  state.autoRefreshTimeoutId = null;

  if (!isResume) {
    clearAutoRefreshState();
  }

  refreshDialogMetrics(targetRoot);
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

    const scanRoot = getActiveTarget();
    if (!scanRoot) {
      stopLoop();
      syncPanel();
      return;
    }

    const scanResult = refreshDialogMetrics(scanRoot);
    updatePanel();

    const scrollContainer = findScrollContainer();
    if (!scrollContainer) {
      stopLoop();
      updatePanel();
      return;
    }

    const nextReadyMatch = scanResult.matches.find((buttonElement) => {
      return isElementReadyToClick(buttonElement, scrollContainer);
    });

    if (!nextReadyMatch && scanResult.matches.length > 0) {
      const nextPendingMatch = scanResult.matches[0];
      scrollMatchIntoView(nextPendingMatch, scrollContainer);
      await waitRandom(1200, 2200);

      if (!state.isRunning || token !== state.loopToken) {
        return;
      }

      continue;
    }

    if (nextReadyMatch) {
      nextReadyMatch.setAttribute(PROCESSED_BUTTON_ATTR, "true");
      const sentInvitation = await triggerConnection(nextReadyMatch, scrollContainer);

      if (sentInvitation) {
        state.sessionConnectCount += 1;
        updatePanel();
        await waitRandom(4000, 10000);
      } else {
        nextReadyMatch.removeAttribute(PROCESSED_BUTTON_ATTR);
        await waitRandom(1500, 3000);
      }

      if (!state.isRunning || token !== state.loopToken) {
        return;
      }

      continue;
    }

    await waitRandom(4000, 10000);

    if (!state.isRunning || token !== state.loopToken) {
      return;
    }

    const previousTop = getScrollTop(scrollContainer);
    const delta = Math.max(320, Math.floor(getScrollViewportHeight(scrollContainer) * 0.8));

    scrollContainerBy(scrollContainer, delta);

    await waitRandom(4000, 10000);

    if (!state.isRunning || token !== state.loopToken) {
      return;
    }

    refreshDialogMetrics(scanRoot);
    updatePanel();

    if (getScrollTop(scrollContainer) === previousTop) {
      const loadMoreButton = findLoadMoreButton(scanRoot);
      if (loadMoreButton) {
        scrollMatchIntoView(loadMoreButton, scrollContainer);
        await waitRandom(1200, 2200);

        if (!state.isRunning || token !== state.loopToken) {
          return;
        }

        if (isElementReadyToClick(loadMoreButton, scrollContainer)) {
          loadMoreButton.click();
          await waitRandom(2500, 4500);
        }

        continue;
      }

      handleRecommendationListExhausted();
      return;
    }
  }
}

function handleRecommendationListExhausted() {
  if (scheduleAutoRefreshAfterExhaustion()) {
    return;
  }

  stopLoop();
  state.isRecommendationListExhausted = true;
  state.isAutoRefreshing = false;
  clearAutoRefreshState();
  updatePanel();
}

function scheduleAutoRefreshAfterExhaustion() {
  const resumeState = readAutoRefreshState();
  const currentAttempts = resumeState
    ? clampAutoRefreshAttempts(resumeState.refreshAttempts)
    : clampAutoRefreshAttempts(state.autoRefreshAttempts);

  if (currentAttempts >= MAX_AUTO_REFRESH_ATTEMPTS) {
    return false;
  }

  const nextAttempts = currentAttempts + 1;
  const nextResumeState = {
    shouldResume: true,
    refreshAttempts: nextAttempts,
    sessionConnectCount: clampSessionConnectCount(state.sessionConnectCount),
    createdAt: Date.now()
  };

  if (!writeAutoRefreshState(nextResumeState)) {
    return false;
  }

  stopLoop();
  state.isAutoRefreshing = true;
  state.isRecommendationListExhausted = false;
  state.autoRefreshAttempts = nextAttempts;
  updatePanel();

  state.autoRefreshTimeoutId = window.setTimeout(() => {
    state.autoRefreshTimeoutId = null;
    window.location.reload();
  }, AUTO_REFRESH_DELAY_MS);

  return true;
}

function cancelScheduledAutoRefresh() {
  if (state.autoRefreshTimeoutId) {
    window.clearTimeout(state.autoRefreshTimeoutId);
    state.autoRefreshTimeoutId = null;
  }

  clearAutoRefreshState();
  state.isAutoRefreshing = false;
  state.isRecommendationListExhausted = false;
  stopLoop();
}

async function resumeLoopAfterRefreshIfNeeded() {
  const resumeState = readAutoRefreshState();
  if (!resumeState || !isGrowPage()) {
    return;
  }

  if (hasWeeklyInvitationLimitAlert()) {
    clearAutoRefreshState();
    return;
  }

  state.sessionConnectCount = clampSessionConnectCount(resumeState.sessionConnectCount);
  state.autoRefreshAttempts = clampAutoRefreshAttempts(resumeState.refreshAttempts);
  state.isRecommendationListExhausted = false;
  state.isAutoRefreshing = false;
  syncPanel();
  updatePanel();

  const scanRoot = await waitForActiveTarget(AUTO_RESUME_TIMEOUT_MS);
  if (!scanRoot) {
    return;
  }

  clearAutoRefreshState();
  startLoop(scanRoot, {
    isResume: true,
    refreshAttempts: resumeState.refreshAttempts,
    sessionConnectCount: resumeState.sessionConnectCount
  });
}

async function waitForActiveTarget(timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (hasWeeklyInvitationLimitAlert()) {
      handleWeeklyLimitReached();
      return null;
    }

    const scanRoot = getActiveTarget();
    if (scanRoot) {
      return scanRoot;
    }

    await wait(AUTO_RESUME_POLL_MS);
  }

  return null;
}

function readAutoRefreshState() {
  try {
    const rawValue = window.sessionStorage.getItem(AUTO_REFRESH_RESUME_KEY);
    if (!rawValue) {
      return null;
    }

    const parsedValue = JSON.parse(rawValue);
    if (!parsedValue || parsedValue.shouldResume !== true || typeof parsedValue.createdAt !== "number") {
      clearAutoRefreshState();
      return null;
    }

    if (Date.now() - parsedValue.createdAt > AUTO_RESUME_MAX_AGE_MS) {
      clearAutoRefreshState();
      return null;
    }

    return {
      shouldResume: true,
      refreshAttempts: clampAutoRefreshAttempts(parsedValue.refreshAttempts),
      sessionConnectCount: clampSessionConnectCount(parsedValue.sessionConnectCount),
      createdAt: parsedValue.createdAt
    };
  } catch (error) {
    clearAutoRefreshState();
    return null;
  }
}

function writeAutoRefreshState(nextState) {
  try {
    window.sessionStorage.setItem(AUTO_REFRESH_RESUME_KEY, JSON.stringify(nextState));
    return true;
  } catch (error) {
    // If sessionStorage is unavailable, fall back to the existing stop behavior.
    return false;
  }
}

function clearAutoRefreshState() {
  try {
    window.sessionStorage.removeItem(AUTO_REFRESH_RESUME_KEY);
  } catch (error) {
    // Ignore storage failures; the in-memory loop state still controls this page.
  }
}

function readPanelMinimizedState() {
  try {
    return window.localStorage.getItem(PANEL_MINIMIZED_KEY) === "true";
  } catch (error) {
    return false;
  }
}

function writePanelMinimizedState(isMinimized) {
  try {
    window.localStorage.setItem(PANEL_MINIMIZED_KEY, String(isMinimized));
  } catch (error) {
    // Ignore storage failures; the current in-memory minimized state still works.
  }
}

function clampAutoRefreshAttempts(value) {
  const parsedValue = Number.parseInt(value, 10);
  if (!Number.isFinite(parsedValue)) {
    return 0;
  }

  return Math.min(Math.max(parsedValue, 0), MAX_AUTO_REFRESH_ATTEMPTS);
}

function clampSessionConnectCount(value) {
  const parsedValue = Number.parseInt(value, 10);
  if (!Number.isFinite(parsedValue)) {
    return 0;
  }

  return Math.min(Math.max(parsedValue, 0), MAX_CONNECTS_PER_SESSION);
}

function refreshDialogMetrics(targetDialog) {
  const scanResult = scanProfiles(targetDialog);
  state.lastCount = scanResult.totalProfiles;
  state.lastActionableMatchCount = scanResult.matches.length;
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

  const connectButtons = targetDialog.querySelectorAll([
    'button[aria-label^="Invite "]',
    'a[aria-label^="Invite "]',
    'a[componentkey*="ConnectButtonstate"][componentkey$="_connect"]',
    'button[componentkey*="ConnectButtonstate"][componentkey$="_connect"]'
  ].join(", "));

  for (const button of connectButtons) {
    const buttonElement = button instanceof HTMLElement ? button : null;
    if (!buttonElement) {
      continue;
    }

    const mutualCount = getMutualConnectionCount(buttonElement);
    const profileTitle = getProfileTitle(buttonElement);
    const profileHref = getProfileHref(buttonElement);
    const titleScore = scoreProfileTitle(profileTitle);
    const isProcessed = buttonElement.getAttribute(PROCESSED_BUTTON_ATTR) === "true";
    const isMatch = mutualCount >= MIN_MUTUAL_CONNECTIONS && titleScore.isMatch;
    const isActionable = isDirectConnectControl(buttonElement);

    buttonElement.classList.toggle(MATCHED_BUTTON_CLASS, isMatch);
    buttonElement.classList.toggle(PROCESSED_MATCHED_BUTTON_CLASS, isMatch && isProcessed);

    if (isMatch && isActionable && !isProcessed) {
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

function isDirectConnectControl(element) {
  return element instanceof HTMLButtonElement || isPreloadInviteLink(element) || isLinkedinConnectStateLink(element);
}

function isPreloadInviteLink(element) {
  return element instanceof HTMLAnchorElement && element.getAttribute("href")?.includes("/preload/custom-invite/") === true;
}

function isLinkedinConnectStateLink(element) {
  if (!(element instanceof HTMLAnchorElement)) {
    return false;
  }

  const componentKey = element.getAttribute("componentkey") || "";
  const ariaLabel = normalizeText(element.getAttribute("aria-label") || "");

  return componentKey.includes("ConnectButtonstate")
    && componentKey.endsWith("_connect")
    && ariaLabel.startsWith("Invite ")
    && ariaLabel.endsWith(" to connect");
}

async function triggerConnection(element, scrollContainer) {
  if (!isElementReadyToClick(element, scrollContainer)) {
    scrollMatchIntoView(element, scrollContainer);
    await waitRandom(1200, 2200);
  }

  if (!isElementReadyToClick(element, scrollContainer)) {
    return false;
  }

  element.click();

  const inviteHandled = await handleInviteModal(element instanceof HTMLButtonElement ? 2500 : 10000);
  if (inviteHandled) {
    return true;
  }

  if (element instanceof HTMLButtonElement) {
    return true;
  }

  if (hasWeeklyInvitationLimitAlert()) {
    handleWeeklyLimitReached();
  }

  return false;
}

async function handleInviteModal(timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (hasWeeklyInvitationLimitAlert()) {
      return false;
    }

    const sendButton = findSendWithoutNoteButton();
    if (sendButton) {
      await waitRandom(1000, 2000);
      sendButton.click();
      await wait(1200);
      return true;
    }

    await wait(250);
  }

  return false;
}

function findSendWithoutNoteButton() {
  const dialog = findSendInviteModal();
  const searchRoot = dialog || document;
  const buttons = queryAllDeep('button[aria-label], button', searchRoot);

  for (const button of buttons) {
    const buttonLabel = normalizeText(button.getAttribute("aria-label") || button.textContent || "");
    if (buttonLabel === SEND_WITHOUT_NOTE_LABEL && isInviteModalButton(button, dialog)) {
      return button instanceof HTMLButtonElement ? button : null;
    }
  }

  return null;
}

function isInviteModalButton(button, knownDialog) {
  if (!(button instanceof HTMLButtonElement) || button.disabled || button.getAttribute("aria-disabled") === "true") {
    return false;
  }

  if (knownDialog) {
    return true;
  }

  let current = button.parentElement;
  while (current && current !== document.body) {
    if (normalizeText(current.textContent || "").includes(INVITE_MODAL_TITLE)) {
      return true;
    }

    const root = current.getRootNode();
    current = current.parentElement || (root instanceof ShadowRoot ? root.host : null);
  }

  if (document.body && normalizeText(document.body.textContent || "").includes(INVITE_MODAL_TITLE)) {
    return true;
  }

  return false;
}

function findSendInviteModal() {
  const dialogs = queryAllDeep('[role="dialog"]');

  for (const dialog of dialogs) {
    const text = normalizeText(dialog.textContent || "");
    if (!text.includes(INVITE_MODAL_TITLE)) {
      continue;
    }

    const modal = dialog instanceof HTMLElement ? dialog : null;
    if (!modal) {
      continue;
    }

    const styles = getComputedStyle(modal);
    if (styles.display === "none" || styles.visibility === "hidden") {
      continue;
    }

    return modal;
  }

  return null;
}

function findLoadMoreButton(root) {
  const buttons = queryAllDeep("button", root);

  for (const button of buttons) {
    if (!(button instanceof HTMLButtonElement) || button.disabled || button.getAttribute("aria-disabled") === "true") {
      continue;
    }

    if (normalizeText(button.textContent || "") === "Load more") {
      return button;
    }
  }

  return null;
}

function queryAllDeep(selector, root = document) {
  const results = [];
  const seenRoots = new Set();

  collectMatches(root);
  return results;

  function collectMatches(currentRoot) {
    if (!currentRoot || seenRoots.has(currentRoot)) {
      return;
    }

    seenRoots.add(currentRoot);

    if ("querySelectorAll" in currentRoot) {
      results.push(...currentRoot.querySelectorAll(selector));
    }

    const elements = "querySelectorAll" in currentRoot
      ? currentRoot.querySelectorAll("*")
      : [];

    for (const element of elements) {
      if (element instanceof HTMLElement && element.shadowRoot) {
        collectMatches(element.shadowRoot);
      }
    }
  }
}

function scrollMatchIntoView(element, scrollContainer) {
  if (!element) {
    return;
  }

  const card = findProfileCard(element) || element;

  if (card instanceof HTMLElement) {
    card.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "smooth"
    });
  }

  if (element instanceof HTMLElement) {
    element.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "smooth"
    });
  }

  if (scrollContainer && !isElementVisibleInContainer(element, scrollContainer)) {
    const containerRect = scrollContainer.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const delta = elementRect.top - containerRect.top - (scrollContainer.clientHeight / 2) + (elementRect.height / 2);

    scrollContainerBy(scrollContainer, delta);
  }

  if (!isElementFullyVisibleOnScreen(element)) {
    const viewportTopMargin = 96;
    const viewportBottomMargin = 16;
    const rect = element.getBoundingClientRect();
    let delta = 0;

    if (rect.top < viewportTopMargin) {
      delta = rect.top - viewportTopMargin - 12;
    } else if (rect.bottom > window.innerHeight - viewportBottomMargin) {
      delta = rect.bottom - (window.innerHeight - viewportBottomMargin) + 12;
    }

    if (delta !== 0) {
      window.scrollBy({
        top: delta,
        behavior: "smooth"
      });
    }
  }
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

function isElementFullyVisibleOnScreen(element) {
  if (!element) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  const viewportTopMargin = 96;
  const viewportSideMargin = 8;
  const viewportBottomMargin = 16;

  return rect.width > 0
    && rect.height > 0
    && rect.top >= viewportTopMargin
    && rect.left >= viewportSideMargin
    && rect.bottom <= window.innerHeight - viewportBottomMargin
    && rect.right <= window.innerWidth - viewportSideMargin;
}

function isElementReadyToClick(element, container) {
  return isElementVisibleInContainer(element, container) && isElementFullyVisibleOnScreen(element);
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
  cancelScheduledAutoRefresh();
  clearAutoRefreshState();

  if (!state.isBlockedByWeeklyLimit) {
    stopLoop();
    state.isBlockedByWeeklyLimit = true;
  }
}

function getMutualConnectionCount(buttonElement) {
  const card = findProfileCard(buttonElement);
  if (!card) {
    return 0;
  }

  const mutualText = card.textContent || "";
  const match = mutualText.match(/and\s+([\d,]+)\s+other mutual connection/i)
    || mutualText.match(/\b([\d,]+)\s+mutual connection/i);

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
  const listItem = buttonElement.closest('[role="listitem"]');
  if (listItem && listItem.querySelector('a[href*="/in/"]')) {
    return listItem;
  }

  let current = buttonElement.parentElement;

  while (current && current !== document.body) {
    if (current.querySelector('a[href*="/in/"]') && current.querySelector('[aria-label^="Invite "], [componentkey*="ConnectButtonstate"]')) {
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

function findScrollContainer() {
  const candidates = Array.from(document.querySelectorAll("main, div, section"));
    let bestCandidate = null;
    let bestScore = 0;

    for (const candidate of candidates) {
      if (!(candidate instanceof HTMLElement)) {
        continue;
      }

      const styles = getComputedStyle(candidate);
      const isScrollable = ["auto", "scroll", "overlay"].includes(styles.overflowY)
        && candidate.scrollHeight > candidate.clientHeight + 20;

      if (!isScrollable) {
        continue;
      }

      const visibilityScore = candidate.clientHeight;
      const depthPenalty = candidate.querySelectorAll("main, div, section").length * 0.01;
      const workspaceBonus = candidate.tagName === "MAIN" ? 1000 : 0;
      const score = visibilityScore + workspaceBonus - depthPenalty;

      if (score > bestScore) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }

  return bestCandidate || document.scrollingElement || document.documentElement;
}

function getScrollTop(container) {
  return isGlobalScrollContainer(container)
    ? window.scrollY
    : container.scrollTop;
}

function getScrollViewportHeight(container) {
  return isGlobalScrollContainer(container)
    ? window.innerHeight
    : container.clientHeight;
}

function isGlobalScrollContainer(container) {
  return container === document.body || container === document.documentElement || container === document.scrollingElement;
}

function scrollContainerBy(container, delta) {
  if (isGlobalScrollContainer(container)) {
    window.scrollBy({
      top: delta,
      behavior: "smooth"
    });
    return;
  }

  container.scrollBy({
    top: delta,
    behavior: "smooth"
  });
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

    .${PANEL_ID}[data-minimized="true"] {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      padding: 6px;
      border-radius: 12px;
    }

    .${PANEL_ID}[data-mode="fixed"] {
      position: fixed;
      top: 88px;
      right: 16px;
      left: auto;
      width: min(280px, calc(100vw - 32px));
      max-height: calc(100vh - 104px);
    }

    .${PANEL_ID}[data-mode="fixed"][data-minimized="true"] {
      width: auto;
      max-width: calc(100vw - 32px);
    }

    .${PANEL_ID}__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__header {
      gap: 0;
    }

    .${PANEL_ID}__title {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.01em;
      white-space: nowrap;
    }

    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__title {
      display: none;
    }

    .${PANEL_ID}__minimize {
      flex: 0 0 auto;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 8px;
      padding: 4px 8px;
      background: rgba(255, 255, 255, 0.08);
      color: #ffffff;
      font: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }

    .${PANEL_ID}__minimize:hover {
      background: rgba(255, 255, 255, 0.16);
    }

    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__minimize,
    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      margin: 0;
      padding: 0;
      border-radius: 8px;
      font-size: 13px;
      line-height: 1;
    }

    .${PANEL_ID}__status {
      margin-top: 6px;
      color: rgba(255, 255, 255, 0.82);
    }

    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__status {
      margin: 0;
      font-size: 12px;
      line-height: 1;
      white-space: nowrap;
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

    .${PANEL_ID}[data-minimized="true"] .${PANEL_ID}__list {
      display: none;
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

    .${PROCESSED_MATCHED_BUTTON_CLASS} {
      border: 2px solid #2e7d32 !important;
      box-shadow: 0 0 0 2px rgba(46, 125, 50, 0.2);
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
