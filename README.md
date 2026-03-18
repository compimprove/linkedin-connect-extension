# linkedin-connect

Minimal Chrome Extension (Manifest V3) scaffold for LinkedIn only.

## What it does

- Loads only on `linkedin.com`
- Registers a background service worker
- Injects a content script on LinkedIn pages
- Adds an extension popup with a toggle to hide the LinkedIn main feed
- Adds a small floating control panel positioned just outside the "People you may know based on your recent activity" popup
- Highlights eligible `Connect` buttons in red when mutual connections are at least `100` and the role title matches the configured scoring keywords
- Excludes QA/testing roles such as `automation tester`, `tester`, `qc`, and `qa`
- Shows only non-matching profiles with `>= 100` mutual connections in a list below the popup controls
- `Connect` clicks only matching profiles whose buttons are currently visible in the popup UI
- Waits a random `4-10s` between each connect click and before scrolling
- When no eligible visible match is available, it scrolls the popup to reveal more profiles
- Stops automatically after `70` successful connect clicks in one session
- Stops immediately and locks the controller if LinkedIn shows the weekly invitation limit alert
- `Stop` ends the loop immediately
- When enabled from the popup, hides direct children `2..n` inside `componentkey="container-update-list_mainFeed-lazy-container"`

## Run locally

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder
