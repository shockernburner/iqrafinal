// Renders every PNG in the brand kit from the SVGs in ../logo.
// Run from the repo root: node brand/scripts/build-images.cjs
// Needs Playwright with Chromium installed.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const KIT = path.resolve(__dirname, "..");
const svg = (name) => fs.readFileSync(path.join(KIT, "logo", name), "utf8");
const font = (file) => fs.readFileSync(path.join(KIT, "fonts/static", file)).toString("base64");
const out = (rel) => {
  const p = path.join(KIT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
};
const sized = (s, w, h = w) => s.replace("<svg ", `<svg width="${w}" height="${h}" `);

const SAND = "#F5EDE2";
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

async function render(page, html, file, w, h = w, transparent = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:Fraunces;font-weight:600;src:url(data:font/ttf;base64,${font("Fraunces-SemiBold.ttf")})}
    @font-face{font-family:"Nunito Sans";font-weight:400;src:url(data:font/ttf;base64,${font("NunitoSans-Regular.ttf")})}
    html,body{margin:0;background:${transparent ? "transparent" : SAND}}
  </style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out(file), omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // Android launcher icons
  for (const [d, k] of Object.entries(DENSITIES)) {
    const legacy = Math.round(48 * k);
    const adaptive = Math.round(108 * k);
    await render(page, sized(svg("logo.svg"), legacy), `android/res/mipmap-${d}/ic_launcher.png`, legacy, legacy, true);
    await render(page, `<div style="width:${legacy}px;height:${legacy}px;border-radius:50%;overflow:hidden">${sized(svg("icon-square.svg"), legacy)}</div>`, `android/res/mipmap-${d}/ic_launcher_round.png`, legacy, legacy, true);
    await render(page, sized(svg("icon-foreground.svg"), adaptive), `android/res/mipmap-${d}/ic_launcher_foreground.png`, adaptive, adaptive, true);
    await render(page, sized(svg("icon-monochrome.svg"), adaptive), `android/res/mipmap-${d}/ic_launcher_monochrome.png`, adaptive, adaptive, true);
  }

  // Store listings
  await render(page, sized(svg("icon-square.svg"), 512), "store/play-store-icon-512.png", 512);
  await render(page, sized(svg("icon-square.svg"), 1024), "store/icon-1024.png", 1024);
  await render(page, `<div style="width:1024px;height:500px;box-sizing:border-box;padding:0 96px;display:flex;align-items:center;gap:56px;background:${SAND};color:#33241C">
      ${sized(svg("logo.svg"), 220)}
      <div><div style="font-family:Fraunces;font-weight:600;font-size:104px;line-height:1">IQRA</div>
      <div style="margin-top:22px;font-family:'Nunito Sans';font-size:34px;line-height:1.3;color:#6B584B">Classical wisdom for<br>principled decisions</div></div>
    </div>`, "store/play-feature-graphic-1024x500.png", 1024, 500);

  // iOS app icon (one 1024 image; Xcode makes the other sizes)
  await render(page, sized(svg("icon-square.svg"), 1024), "ios/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png", 1024);
  // iOS launch screen logo
  for (const [scale, px] of [["", 120], ["@2x", 240], ["@3x", 360]]) {
    await render(page, sized(svg("mark-terracotta.svg"), px), `ios/Assets.xcassets/LaunchLogo.imageset/LaunchLogo${scale}.png`, px, px, true);
  }

  // Splash for hybrid builds (Capacitor and similar): lantern on sand
  await render(page, `<div style="width:2732px;height:2732px;display:flex;align-items:center;justify-content:center">${sized(svg("mark-terracotta.svg"), 520)}</div>`, "store/splash-2732.png", 2732);

  await browser.close();
  console.log("Brand images rendered.");
})();
