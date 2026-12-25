# Renders every logo PNG in the brand kit, the web app and the Android app
# from the master logo, brand/logo/logo-source-2048.png.
# Run from the repo root: python3 brand/scripts/build-images.py
# Needs Pillow.
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
KIT = ROOT / "brand"
WEB = ROOT / "artifacts/iqra-assistant"
ANDROID_RES = ROOT / "android/app/src/main/res"

SAND = (0xF5, 0xED, 0xE2)
GREEN = (0x07, 0x38, 0x33)  # the logo's own deep green, behind full-square icons
INK = (0x33, 0x24, 0x1C)
INK_MUTED = (0x6B, 0x58, 0x4B)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def load_badge() -> Image.Image:
    """The round badge, cropped to a square around its edge."""
    im = Image.open(KIT / "logo/logo-source-2048.png").convert("RGBA")
    left, top, right, bottom = im.getchannel("A").getbbox()
    side = max(right - left, bottom - top)
    cx, cy = (left + right) / 2, (top + bottom) / 2
    box = (round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2))
    return im.crop(box)


BADGE = load_badge()


def badge(px: int) -> Image.Image:
    return BADGE.resize((px, px), Image.LANCZOS)


def save(img: Image.Image, path: Path, opaque: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if opaque:
        img = img.convert("RGB")
    if path.suffix == ".jpg":
        img.convert("RGB").save(path, quality=90, optimize=True)
    else:
        img.save(path, optimize=True)


def on_canvas(size, logo_px: int, bg=None, center=None) -> Image.Image:
    w, h = (size, size) if isinstance(size, int) else size
    canvas = Image.new("RGBA", (w, h), bg + (255,) if bg else (0, 0, 0, 0))
    cx, cy = center or (w // 2, h // 2)
    canvas.alpha_composite(badge(logo_px), (cx - logo_px // 2, cy - logo_px // 2))
    return canvas


def monochrome(px: int, logo_px: int) -> Image.Image:
    """Android themed icon: the badge's gold lines as a white silhouette."""
    src = badge(logo_px)
    r, g, b, a = src.split()
    # Gold is bright and warm; the green field is dark and cool.
    mask = Image.eval(Image.merge("RGB", (r, g, b)).convert("L"), lambda v: 0 if v < 90 else min(255, (v - 90) * 3))
    mask = Image.composite(mask, Image.new("L", src.size, 0), a)
    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    white = Image.new("RGBA", src.size, (255, 255, 255, 255))
    white.putalpha(mask)
    out.alpha_composite(white, ((px - logo_px) // 2, (px - logo_px) // 2))
    return out


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(KIT / "fonts/static" / name), size)


def feature_graphic() -> Image.Image:
    img = on_canvas((1024, 500), 320, SAND, center=(96 + 160, 250))
    d = ImageDraw.Draw(img)
    d.text((96 + 320 + 56, 150), "IQRA", font=font("Fraunces-SemiBold.ttf", 104), fill=INK)
    d.multiline_text(
        (96 + 320 + 56, 290), "Classical wisdom for\nprincipled decisions",
        font=font("NunitoSans-Regular.ttf", 34), fill=INK_MUTED, spacing=10,
    )
    return img


def main() -> None:
    # Brand kit: Android launcher icons, also copied into the Android app.
    for res in (KIT / "android/res", ANDROID_RES):
        for d, k in DENSITIES.items():
            legacy, adaptive = round(48 * k), round(108 * k)
            save(badge(legacy), res / f"mipmap-{d}/ic_launcher.png")
            save(badge(legacy), res / f"mipmap-{d}/ic_launcher_round.png")
            # Adaptive icons: launchers show the middle 72 of 108 dp and keep
            # the middle 66 dp whatever the mask shape, so the badge fills that.
            save(on_canvas(adaptive, round(66 * k)), res / f"mipmap-{d}/ic_launcher_foreground.png")
            save(monochrome(adaptive, round(66 * k)), res / f"mipmap-{d}/ic_launcher_monochrome.png")

    # Android splash (shown while Chrome opens the site): 120 dp badge on sand.
    for d, k in {"mdpi": 1, "xhdpi": 2, "xxhdpi": 3}.items():
        save(badge(round(120 * k)), ANDROID_RES / f"drawable-{d}/splash.png")

    # Store listings and iOS: full squares, badge on its own green.
    square = lambda px: on_canvas(px, round(px * 0.9), GREEN)
    save(square(512), KIT / "store/play-store-icon-512.png", opaque=True)
    save(square(1024), KIT / "store/icon-1024.png", opaque=True)
    save(square(1024), KIT / "ios/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png", opaque=True)
    save(feature_graphic(), KIT / "store/play-feature-graphic-1024x500.png", opaque=True)
    for scale, px in (("", 120), ("@2x", 240), ("@3x", 360)):
        save(badge(px), KIT / f"ios/Assets.xcassets/LaunchLogo.imageset/LaunchLogo{scale}.png")
    save(on_canvas(2732, 520, SAND), KIT / "store/splash-2732.png", opaque=True)

    # Web app.
    save(badge(512), WEB / "src/assets/logo.png")
    save(badge(64), WEB / "public/favicon.png")
    save(badge(192), WEB / "public/pwa-192.png")
    save(badge(512), WEB / "public/pwa-512.png")
    # Maskable: the safe zone is the middle 80% circle.
    save(on_canvas(512, round(512 * 0.8), GREEN), WEB / "public/pwa-512-maskable.png", opaque=True)
    save(square(180), WEB / "public/apple-touch-icon.png", opaque=True)

    print("Brand images rendered.")


if __name__ == "__main__":
    main()
