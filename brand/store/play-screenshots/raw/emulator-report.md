# IQRA Android test — PR 45 (launch-crash fix)

Date: 2026-12-22 · Emulator: Medium_Phone_API_36.1 (emulator-5554, Android 16, Chrome 159.0.8154.112)
Branch: `claude/project-thread-xpovxm` @ 8c0b308 of shockernburner/iqrafinal

## Build
- `./gradlew assembleRelease` with Android Studio's bundled JDK 21 (no system Java on this Mac): BUILD SUCCESSFUL, unsigned APK.
- Zipaligned, then signed with `~/.android/debug.keystore` (androiddebugkey) via build-tools 36.1.0 apksigner: `iqra-pr45-debugsigned.apk`. Verifies.
- This APK is for testing only. The Play upload must be signed with the real upload key.

## Results
| Check | Result |
|---|---|
| Launch (old crash: "keeps stopping") | **Fixed.** Opens straight to iqra.live. No FATAL/AndroidRuntime crash in logcat. |
| Address bar | **Shows** (`iqra.live` bar with X / share / menu) because assetlinks.json is still `[]`. See `shots/10-pr45-launch.png`. |
| Guest question | Works. "A Shariah Visa card" → "Ask IQRA about this" answers in ~30 s; free counter goes down (9 → 7 of 10 over two asks). |
| Sources | Shown: Qur'an 2:275, 2:279, 5:1 with Arabic text, and once "References from the IQRA library" (Ibn Taymiyyah, *Gardens of Purification*). |
| Report button | Opens the "Report this answer" sheet (4 reasons + note, Send / Cancel). I cancelled, nothing sent. `shots/11-report-dialog.png`. |
| Dark mode | System bars go dark, but the page stays light. The site has `.dark` CSS but nothing turns it on (no prefers-color-scheme), so it is light-only. Not a crash. `shots/12-dark-mode.png`. |
| Rotation | Stays portrait. That is by design: the manifest sets SCREEN_ORIENTATION = portrait-primary. No crash or reload. |
| Logcat | Only normal Chrome noise (`cr_CompositorSurfaceMgr surfaceDestroyed`, sandboxed renderer recycled). Full dump: `logcat-pr45.txt`. |
| Prices screen | **Not tested.** `/plans` sits behind sign-in (ProtectedRoute) and is not in the guest menu. I had no test account, and I don't type passwords into the live site. |
| Play payments / account deletion | Not tested, same reason (they need a signed-in account). |

## Issues found
1. **assetlinks.json is still `[]`.** Until it lists `live.iqra.app` with the upload key's and the Play app-signing key's SHA-256, users see the address bar.
2. **Answer card scrolls inside itself.** The sources sit below the fold of a fixed-height card. In one answer the "Reference" heading showed with empty space under it until I scrolled inside the card, which looks like a missing reference.
3. The "Running in Chrome" toast comes back after a config change (dark-mode toggle). That is Chrome's behaviour for TWAs.

## Store screenshots (`shots/store/`, 1080×2400 portrait)
`01-landing.png`, `02-guest-answer.png`, `03-answer-sources.png`, `04-menu.png`.
I took these in full-screen TWA mode. To get that before assetlinks is fixed, I briefly turned on Chrome's
`--disable-digital-asset-link-verification-for-url` (a chrome://flags switch plus a command-line file), so they match what users will see once assetlinks is right.
I used SystemUI demo mode for the status bar (9:00, full battery). Two notification icons (Google, Photos) are still in the top left.
There is no Prices screenshot (see above).

## Cleanup
- The emulator's `http_proxy` (was 10.0.2.2:8899, with nothing listening) is now deleted. The emulator reaches iqra.live directly, so I needed no proxy and none was running.
- I deleted the Chrome command-line file and set the flag back to Default. I exited demo mode and set rotation back to 0.
