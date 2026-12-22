"""Turn the raw 1080x2400 emulator screenshots into Play phone screenshots.

Play refuses a screenshot whose long side is more than twice its short side,
so each one is framed on a 1080x1920 canvas with a caption above it.
05-prices.png is the app's Prices page rendered in a phone-sized browser
(prices from docs/PRICING.md), under the emulator's status bar.
Run from the repo root: python3 brand/scripts/frame-play-screenshots.py
"""
from PIL import Image, ImageDraw, ImageFont

RAW = "brand/store/play-screenshots/raw/"
OUT = "brand/store/play-screenshots/"
BG, INK, BAR = (245, 237, 226), (51, 36, 27), (169, 71, 42)
SERIF = "brand/fonts/static/Fraunces-SemiBold.ttf"
SHOTS = [
    ("01-landing.png", "Classical wisdom for\nprincipled decisions"),
    ("03-answer-sources.png", "Answers grounded in\nthe Qur'an and classical texts"),
    ("05-prices.png", "Packs paid once.\nNo subscription, no ads."),
]

W, H, TOP = 1080, 1920, 330
for i, (name, caption) in enumerate(SHOTS, 1):
    shot = Image.open(RAW + name).convert("RGB")
    # Hide notification icons beside the clock in the status bar.
    ImageDraw.Draw(shot).rectangle((95, 0, 200, 62), fill=BAR)
    h = H - TOP - 60
    w = round(shot.width * h / shot.height)
    shot = shot.resize((w, h), Image.LANCZOS)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=36, fill=255)
    canvas = Image.new("RGB", (W, H), BG)
    x = (W - w) // 2
    shadow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((0, 0, w - 1, h - 1), radius=36, fill=60)
    canvas.paste((210, 196, 180), (x + 6, TOP + 10), shadow)
    canvas.paste(shot, (x, TOP), mask)
    d = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(SERIF, 64)
    d.multiline_text((W // 2, TOP // 2 + 10), caption, font=font, fill=INK, anchor="mm", align="center", spacing=14)
    canvas.save(f"{OUT}phone-{i}.png")
    print(f"{OUT}phone-{i}.png", canvas.size)
