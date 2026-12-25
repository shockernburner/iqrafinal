# IQRA brand kit

Everything the web app, the Android build and the iOS build need to look like IQRA. The look is called **Majlis**: like sitting with someone wise who has time for you.

- **Name:** IQRA, always in capitals. Never "IQRA Assistant".
- **Tagline:** Classical wisdom for principled decisions.
- **Logo:** the IQRA.LIVE badge: an open book in gold on deep green, inside a round geometric frame (`logo/logo-source-2048.png`).

## Colours

| Name | Hex | Use |
|---|---|---|
| Sand | `#F5EDE2` | App background, splash |
| Card | `#FFFAF4` | Cards, sheets, text on terracotta or teal |
| Ink | `#33241C` | Main text |
| Ink muted | `#6B584B` | Secondary text |
| Terracotta | `#A9472A` | Primary buttons, links, app icon |
| Teal | `#2B6466` | Secondary accents, step numbers, bands |
| Clay | `#F3E4D3` | Muted panels |
| Line | `#E2D2C0` | Borders |
| Badge green | `#073833` | Behind the logo on full-square icons (stores, iOS, Android adaptive icon) |

Dark mode values are in `colors/tokens.json`. They are also in the Android `values-night` file and in the dark variant of each iOS colour set.

## Fonts

All three are under the SIL Open Font License, so they can ship inside the apps (licences in `fonts/licenses`).

| Role | Font | Files |
|---|---|---|
| Headings | Fraunces, 400 and 600 | `fonts/static/Fraunces-*.ttf` |
| Body and buttons | Nunito Sans, 400, 600 and 700 | `fonts/static/NunitoSans-*.ttf` |
| Qur'an Arabic | Amiri Quran | `fonts/static/AmiriQuran-Regular.ttf` |

`fonts/variable` has the full variable fonts for the web.

## What is where

| Folder | Contents |
|---|---|
| `logo/` | `logo-source-2048.png`, the master logo (transparent outside the badge). Every other logo image is made from it |
| `android/res/` | Copy into `app/src/main/res`: launcher icons for every density, adaptive icon XML, themed (monochrome) icon, `colors.xml` (light and night) and fonts with font-family XML |
| `ios/` | Copy `Assets.xcassets` into the Xcode project: app icon, launch logo and colour sets (light and dark). Fonts are in `ios/Fonts`; `Info-fonts.plist.txt` lists the Info.plist entries |
| `store/` | `icon-1024.png` (App Store), `play-store-icon-512.png`, `play-feature-graphic-1024x500.png`, `splash-2732.png` (hybrid apps such as Capacitor) |
| `colors/` | `tokens.json` (every colour, font and radius) and `brand.css` |

## Rules

- Keep space around the logo of at least a quarter of its width.
- Put the badge on sand, card or its own badge green. Do not recolour it, stretch it, crop it or put it on photos.
- Write "IQRA" in Fraunces SemiBold next to the badge.

## Rebuilding the images

The PNGs are made from `logo/logo-source-2048.png`. After replacing it, run from the repo root (needs Pillow):

```
python3 brand/scripts/build-images.py
```

This writes the brand kit, the web app's logo, favicon and PWA icons, and the Android app's launcher icons and splash.

It needs Playwright with Chromium. The web app's own icons (`artifacts/iqra-assistant/public/*.png` and `src/assets/logo.png`) come from the same SVGs.

## Still to make

- Store screenshots. These need real screens from the finished Android and iOS builds.
