# IQRA for Android

The Play Store app is a **Trusted Web Activity** (TWA): a small Android app that opens
https://iqra.live full screen in Chrome, with no address bar. Everything users see is the
website, so a change to the site reaches the app as soon as it is published, without a new
app release. Google sign-in works because the page runs in Chrome, not in a WebView.

It is built like [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap)'s template,
with its Play Billing feature, using Google's
[android-browser-helper](https://github.com/GoogleChrome/android-browser-helper).

| | |
|---|---|
| Package name | `live.iqra.app` (permanent once uploaded) |
| Version | `versionCode` and `versionName` in `app/build.gradle` |
| Android | 7.0 and later (minSdk 24), targets Android 16 (API 36) |
| Icons and colours | from `brand/android/res` |

## How the app and the site work together

- **Asset links.** Chrome hides the address bar only if
  https://iqra.live/.well-known/assetlinks.json lists the SHA-256 fingerprint of the key that
  signed the installed app. The API server builds that file from the `ANDROID_CERT_SHA256`
  secret (comma-separated fingerprints). Set it to **both**:
  1. the *App signing key* fingerprint from Play Console → Test and release → App integrity
     (Google re-signs every copy installed from Play with this key), and
  2. the *upload key* fingerprint below, so copies installed by hand also open full screen.
- **"Inside the app" signal.** `LauncherActivity` adds `?app=android` to every page it opens.
  The site remembers it for the visit (`artifacts/iqra-assistant/src/lib/android-app.ts`).
  Inside the app, packs are bought with Google Play, and Stripe checkout, gifts and donation
  links are hidden, because Google Play requires its own billing for digital goods.
- **Google Play Billing.** The site uses the Digital Goods API and Payment Request
  (`src/lib/play-billing.ts`). The server checks each purchase with Google, adds the credits
  once and consumes the purchase (`artifacts/api-server/src/lib/google-play.ts`). Refunds are
  read from Google every 6 hours and their credits taken back. The Play product IDs must be
  exactly the server's: `pack20`, `pack100`, `pack200`, `pack1000`, `attach20`, `attach100`,
  `voice30`, `voice120`, `voice300`.

## Upload key

| | |
|---|---|
| File | `iqra-upload.jks` (PKCS12), alias `upload` |
| SHA-256 | `28:09:2D:40:EB:AC:47:A7:D8:A3:96:20:46:DE:3B:36:94:59:94:82:6A:7A:35:6A:81:23:04:4D:C2:D5:FF:15` |
| Valid until | 9 May 2054 |

The key and its password are kept outside the repository. Play App Signing holds the real
signing key, so if the upload key is ever lost, Play Console can register a new one.

## Building

Needs JDK 17 or later and the Android SDK (platform 36, build-tools 36).

```
cd android
echo "sdk.dir=/path/to/Android/sdk" > local.properties
cp /path/to/keystore.properties .      # storeFile, storePassword, keyAlias, keyPassword
./gradlew bundleRelease                # app/build/outputs/bundle/release/app-release.aab, for Play Console
./gradlew assembleRelease              # app/build/outputs/apk/release/app-release.apk, to install by hand
```

On a build server, the four signing values can come from `IQRA_UPLOAD_STORE_FILE`,
`IQRA_UPLOAD_STORE_PASSWORD`, `IQRA_UPLOAD_KEY_ALIAS` and `IQRA_UPLOAD_KEY_PASSWORD`.

**Every upload to Play Console needs a higher `versionCode`.** Raise it by 1, and change
`versionName` (for example 1.0.1) so people can see the version.

## Testing on an emulator

```
adb install -r app/build/outputs/apk/release/app-release.apk
adb shell am start -n live.iqra.app/.LauncherActivity
```

Use an emulator image with Google Play, so Chrome and Play Billing are there. Until
assetlinks.json lists the upload key, the app shows an address bar. Play Billing works only
in a copy installed from Play (internal testing is enough), signed in with a licence tester
account.
