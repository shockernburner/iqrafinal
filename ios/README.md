# IQRA for iOS

The App Store app is a small native Swift app that shows https://iqra.live full screen in a
web view, like the Android app does. Everything people read is the website, so a change to the
site reaches the app as soon as it is published, without a new app release. Three things are
native, because Apple and Google require it:

- **In-App Purchase (StoreKit 2).** Apple lets the app sell packs only through the App Store.
- **Sign in with Apple**, with Apple's own sheet.
- **Google sign-in**, in a secure system browser sheet. Google blocks its sign-in page inside web views.

| | |
|---|---|
| Bundle ID | `live.iqra.app` (permanent once uploaded) |
| Team | Vantward Solutions Pte. Ltd. (`4AQ9YQPD6G`) |
| Version | `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` in the target's build settings |
| iOS | 17.0 and later, iPhone only, portrait |
| Icons and colours | from `brand/ios/Assets.xcassets` |

## How the app and the site work together

- **"Inside the app" signal.** The web view adds `IQRAiOS/<version>` to its user agent and a
  message handler named `iqra`. The site checks both (`artifacts/iqra-assistant/src/lib/ios-app.ts`).
  Inside the app, packs are bought with the App Store, sign-in buttons are native, and Stripe,
  gifts, donation links, the Google Play badge and the install prompt are hidden.
- **The bridge** (`IQRA/Bridge.swift`) answers `appleSignIn`, `googleSignIn`, `products`,
  `purchase`, `unfinished` and `finish`, only for pages on iqra.live.
- **Purchases.** The app buys with StoreKit, with the signed-in user's id as the transaction's
  `appAccountToken`. The site sends the signed transaction to `POST /api/billing/apple/purchase`.
  The server checks Apple's signature up to Apple Root CA G3, the bundle ID and the product, and
  adds the credits once per transaction (`artifacts/api-server/src/lib/app-store.ts`). Only then
  does the app finish the transaction, so a purchase is never lost: until then StoreKit keeps it,
  and Prices sends it again. Refunds arrive as App Store Server Notifications at
  `POST /api/billing/apple/notifications` and take the credits back.
- **Product IDs** must be exactly the server's, all **Consumable**: `pack20`, `pack100`,
  `pack200`, `pack1000`, `attach20`, `attach100`, `voice30`, `voice120`, `voice300`.
- **Sign-in.** Native Sign in with Apple gives a token for the bundle ID, which the server always
  accepts. Google uses IQRA's iOS OAuth client, whose ID the server hands out as
  `googleIosClientId` from `GOOGLE_IOS_CLIENT_ID`; without it the Google button is hidden in the app.

## Server settings (Replit Secrets)

| Secret | Value |
|---|---|
| `APPLE_APP_ID` | The app's numeric Apple ID: App Store Connect → the app → App Information → Apple ID. Without it the app shows "Not available yet" on every pack. |
| `GOOGLE_IOS_CLIENT_ID` | Google Cloud → APIs & Services → Credentials → Create OAuth client ID → **iOS**, bundle ID `live.iqra.app`. Optional. |
| `IOS_BUNDLE_ID` | Only if the bundle ID ever changes. Defaults to `live.iqra.app`. |

## Building

Open `ios/IQRA.xcodeproj` in Xcode (Xcode 16 or later). There are no packages to fetch.

- **Simulator:** choose an iPhone and press Run. The scheme uses `IQRA.storekit`, so the packs
  show test prices and test purchases work in the simulator. Test purchases are signed by Xcode,
  not Apple, so the live server refuses them; that is expected.
- **App Store:** Product → Archive, then Distribute App → App Store Connect → Upload. Xcode needs
  to be signed in with an Apple Account in the Vantward team (Xcode → Settings → Accounts) to make
  the distribution certificate and profile.

**Every upload needs a higher build number.** Raise `CURRENT_PROJECT_VERSION` by 1, and change
`MARKETING_VERSION` (for example 1.0.1) for a release people can see.

## Testing a real purchase

App Store purchases work in TestFlight, signed in with a sandbox account (App Store Connect →
Users and Access → Sandbox). Sandbox purchases are accepted by the live server, because App Review
buys in the sandbox too, so they add real credits to the account that bought them.
