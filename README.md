# ITACHI Mobile (demo build 1.0)

An installable web app (PWA) for the ITACHI phone companion: Today briefing, Ask (text and hold-to-talk), Approvals with hold-to-approve, Pipeline, and a Control Center.

**This is a demo build.** It runs on sample data and is not connected to the cloud or your desktop. Nothing it shows is live, and approving something here does not run any external action.

## Files

| File | Purpose |
|---|---|
| `index.html` | App shell and navigation |
| `styles.css` | Light and dark themes, safe-area handling, reduced motion |
| `app.js` | All app logic: views, approvals, request queue, voice, settings |
| `data.js` | Sample fixtures (replace with cloud snapshot when connected) |
| `sw.js` | Service worker: caches the app shell for offline launch |
| `manifest.webmanifest` | Install metadata for home screen |
| `icon-192.png`, `icon-512.png` | App icons |

No build step and no dependencies.

## Run it

Service workers need HTTPS or `localhost`.

```bash
cd itachi-mobile
python3 -m http.server 8080
```

Open `http://localhost:8080` in a desktop browser. To test on a phone on the same Wi-Fi, use HTTPS hosting (see below). A plain `http://` LAN address will load the page but will not register the offline service worker.

## Install on a phone

Host the folder on any static HTTPS host (for example, a free static host you already use). Then:

- **iPhone (Safari):** Share → Add to Home Screen. Open from the new icon. Web push and some features only work from the Home Screen install.
- **Android (Chrome):** Menu → Install app (or Add to Home screen).

## What works now

- Today: priorities, deadlines, blockers, held notifications, with a "Sample" label and owner time (Asia/Kolkata).
- Ask: typed requests and hold-to-talk voice input where the browser supports it. Your words appear in the box and you press Send yourself. Replies are answered from sample data only. "Read aloud" speaks the first two sentences; tap anywhere to stop.
- Desktop offline: requests queue as "Will run when the desktop reconnects." When the desktop comes back, each queued request runs exactly once.
- Approvals: each shows action, target, scope, limits, expiry and exact details. Approve by holding for 1.5 seconds, or with keyboard Enter/Space plus a confirmation prompt. If the server copy changes, the approval is marked changed and cannot be approved until you review the new details.
- Notifications: silent, important-only or standard levels. Non-urgent items are held during quiet hours (22:30–07:00) and personal time (13:00–15:00). Held items stay on Today.
- Offline: the app shell opens without a network. Data shown is the last saved snapshot.
- Control Center: notification levels, quiet hours, data mode, motion, sync log, local storage size, and a full local data erase.

## What is NOT real yet

- No cloud connection, sign-in, or device registration.
- No passkey or biometric approval. Hold-to-approve is a stand-in for the fresh confirmation the spec requires.
- No server-side approval binding. The "server change" is simulated locally from Control Center.
- No Web Push. The app asks for system notification permission, but no server sends pushes.
- No Live voice session. Only push-to-talk is included. No wake word, by design.
- No spoken replies from a cloud model. Speech uses the browser's built-in speech APIs, and their voices and quality vary by device.
- Replies to Ask come from a local demo responder, not from ITACHI's reasoning.

## Connecting to the cloud (next step)

Replace `data.js` with a fetch from an authenticated endpoint. The contract the app expects:

| Method | Path | Purpose |
|---|---|---|
| GET | `/mobile/v1/snapshot` | Priorities, deadlines, blockers, pipeline, desktop status, timestamp |
| GET | `/mobile/v1/approvals` | Pending approvals with exact params and expiry |
| POST | `/mobile/v1/approvals/{id}/decision` | Approve or decline. Body includes the bound params hash and an idempotency key. The server rejects it if the params changed. |
| POST | `/mobile/v1/requests` | Ask or queue a request. Body includes an idempotency key. |
| GET | `/mobile/v1/requests/{id}` | Current state and verified result |

Auth should use a server-set, httpOnly, secure session cookie. Do not store tokens in `localStorage`. The current demo stores only UI state and settings in `localStorage`, with no secrets.

## Test status

Honest status, as of this build:

- **Verified here:** JavaScript syntax check (Node) and manifest JSON validation. A scripted run against a stub DOM covered: all five screens render; simulated server change marks an approval changed; rebind loads new details; a request answered while the desktop is online; a request queued while offline and run exactly once on reconnect; silent mode holds notifications; approval through the keyboard confirm path records a decision.
- **Not yet verified:** the hold-to-approve gesture, real voice capture, the offline service worker, home-screen install, and layout on any phone. These need testing on a real iPhone and a real Android phone.
- **Not verified:** expiry handling and the escape of user text in the UI were not directly tested.

Device test checklist to run before calling any screen "functional":

1. Install to home screen on iPhone and Android. Launch to Today.
2. Turn on airplane mode. Today and Approvals load from cache with a timestamp.
3. Hold "Approve" on an approval. The fill should move smoothly and approve only after 1.5 s. Release early and nothing happens.
4. Simulate a server change, then confirm the approval cannot be approved until you review it.
5. Hold to talk on Ask. Confirm the microphone indicator shows while held, and text appears for review.
6. Turn on Reduced motion in the phone's settings and confirm the transitions stop.
7. Check text stays readable at 200% text size and that buttons remain tappable with one hand.
8. Check the bottom bar clears the home indicator on iPhone.

## Known limits

- iOS speech recognition in the browser depends on the iOS version and may not be available inside a Home Screen web app. If it is missing, the app falls back to typing and says so.
- Storage is per-browser. Erasing local data on one device does not affect another.
- Bundled icons are plain placeholders. Replace them with licensed or original artwork before public use.
