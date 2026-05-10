# 818Long Daily Rewards

A browser extension that automates daily sign-in and task reward claims for [mf.818long.com](http://mf.818long.com/).

## Features

- **Automated Daily Claims** – Claim sign-in rewards and task prizes with one click
- **Multi-Account Support** – Save and manage multiple game accounts
- **Bulk Account Import** – Add multiple accounts at once using `username,password` format
- **Smart Claim Detection** – Already-claimed accounts are marked with ✅ so you won't claim twice
- **Captcha Handling** – Automatically fetches and displays captcha for manual input during login
- **Bilingual UI** – Supports English and Vietnamese (Tiếng Việt)

## Requirements

- A Chromium-based browser (Chrome, Edge, Brave, Opera, etc.)
- The website [mf.818long.com](http://mf.818long.com/) must be accessible
- At least one tab with `mf.818long.com` open (or the extension will open one automatically)

## Installation (Developer / Unpacked)

This extension is not published on the Chrome Web Store. You need to install it as an unpacked extension.

### Step 1: Download the Extension

Clone or download this repository to your computer.

```bash
git clone <repository-url>
cd auto_daily
```

Or download the ZIP and extract it.

### Step 2: Open Chrome Extensions Page

Open your browser and navigate to:

```
chrome://extensions/
```

Or for Microsoft Edge:

```
edge://extensions/
```

### Step 3: Enable Developer Mode

Toggle **Developer mode** ON (usually a switch in the top-right corner).

### Step 4: Load Unpacked Extension

1. Click **Load unpacked** (or **Load unpacked extension**)
2. Select the **`extension/`** folder inside this project (the folder containing `manifest.json`)
3. The extension should now appear in your extensions list

### Step 5: Pin the Extension (Optional)

Click the extensions icon (🧩) in your browser toolbar and pin **"818Long Daily Rewards"** for quick access.

## How to Use

1. **Open the game website**: Make sure [mf.818long.com](http://mf.818long.com/) is open in at least one browser tab.
2. **Open the extension**: Click the extension icon in your toolbar.
3. **Add accounts**:
   - Enter a single `username` and `password`, then click **Add Account**
   - Or click **Bulk Add** to paste multiple accounts:
     ```
     username1,password1
     username2,password2
     username3,password3
     ```
4. **Claim rewards**: Click the **Claim** button next to any account.
5. **Enter captcha**: If prompted, type the captcha code shown in the popup and click **Login & Claim**.
6. **Done!** The extension will automatically claim both daily sign-in and task rewards.

Accounts marked with ✅ have already claimed today (based on China/Shanghai timezone).

## File Structure

```
extension/
├── manifest.json      # Extension manifest (Manifest V3)
├── popup.html         # Popup UI
├── popup.js           # Main logic & reward claiming
├── popup.css          # Styles
├── apiClient.js       # API communication utilities
└── i18n.js            # Internationalization (EN / VI)
```

## Permissions

The extension requests the following permissions:

- `activeTab` – Interact with the current tab
- `cookies` – Access cookies for authentication
- `scripting` – Inject scripts to communicate with the game API
- `storage` – Save your account list locally
- `tabs` – Find or open the game website tab

Host permissions are restricted to:
- `http://mf.818long.com/*`
- `http://mfapi.818long.com/*`

Your credentials are stored **locally** in your browser and are never sent anywhere except to the official game servers.

## Notes

- Claims reset daily at midnight **China/Shanghai time (UTC+8)**.
- If login fails due to an expired captcha, simply retry.
- The extension requires an open tab with the game website to share cookies/session data.

## Disclaimer

This is an unofficial third-party tool. Use at your own risk. The authors are not affiliated with 818Long or its operators.
