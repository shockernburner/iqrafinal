# IQRA brand kit

Everything the web app, the Android build and the iOS build need to look like IQRA. The look is called **Majlis**: like sitting with someone wise who has time for you.

- **Name:** IQRA, always in capitals. Never "IQRA Assistant".
- **Tagline:** Classical wisdom for principled decisions.
- **Logo:** the lantern. It stands for light that guides a decision.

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
| Flame | `#F2C9A8` | The lantern's flame only |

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
| `logo/` | Master SVGs: `logo.svg` (rounded), `icon-square.svg` (full square for stores), `icon-maskable.svg` (PWA), `icon-foreground.svg` and `icon-monochrome.svg` (Android adaptive and themed icons), `icon-small.svg` (favicon), `mark-terracotta.svg` (lantern alone, for light backgrounds) |
| `android/res/` | Copy into `app/src/main/res`: launcher icons for every density, adaptive icon XML, themed (monochrome) icon, `colors.xml` (light and night) and fonts with font-family XML |
| `ios/` | Copy `Assets.xcassets` into the Xcode project: app icon, launch logo and colour sets (light and dark). Fonts are in `ios/Fonts`; `Info-fonts.plist.txt` lists the Info.plist entries |
| `store/` | `icon-1024.png` (App Store), `play-store-icon-512.png`, `play-feature-graphic-1024x500.png`, `splash-2732.png` (hybrid apps such as Capacitor) |
| `colors/` | `tokens.json` (every colour, font and radius) and `brand.css` |

## Rules

- Keep space around the logo of at least a quarter of its width.
- Put the lantern on terracotta or sand only. Do not recolour it, stretch it, add shadows or put it on photos.
- Use the small icon (`icon-small.svg`) below 64 px. Its lines are thicker so it stays clear.
- Write "IQRA" in Fraunces SemiBold next to the icon.

## Rebuilding the images

The PNGs are rendered from the SVGs. After changing a logo SVG, run from the repo root:

```
node brand/scripts/build-images.cjs
```

It needs Playwright with Chromium. The web app's own icons (`artifacts/iqra-assistant/public/*.png` and `src/assets/logo.png`) come from the same SVGs.

## Still to make

- Store screenshots. These need real screens from the finished Android and iOS builds.
