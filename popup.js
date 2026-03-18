const HIDE_FEED_SETTING_KEY = "hideLinkedinMainFeed";

const checkbox = document.getElementById("hide-main-feed");
const status = document.getElementById("status");

initializePopup().catch((error) => {
  updateStatus(error.message || "Unable to initialize popup.");
});

async function initializePopup() {
  const { [HIDE_FEED_SETTING_KEY]: hideMainFeedEnabled = false } = await chrome.storage.local.get({
    [HIDE_FEED_SETTING_KEY]: false
  });

  checkbox.checked = Boolean(hideMainFeedEnabled);
  updateStatus(checkbox.checked ? "Feed hiding is enabled." : "Feed hiding is disabled.");

  checkbox.addEventListener("change", async () => {
    const enabled = checkbox.checked;

    await chrome.storage.local.set({
      [HIDE_FEED_SETTING_KEY]: enabled
    });

    const [activeTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });

    if (activeTab?.id) {
      try {
        await chrome.tabs.sendMessage(activeTab.id, {
          type: "linkedin-connect:set-hide-main-feed",
          enabled
        });
      } catch (_error) {
        // The current tab may not be a LinkedIn page with the content script loaded.
      }
    }

    updateStatus(enabled ? "Feed items from child 2 onward are now hidden." : "Feed items are visible again.");
  });
}

function updateStatus(message) {
  status.textContent = message;
}
