"""Generates Concept A (Orbital Arc G) PNG assets for Web PWA, Android, and iOS.
Preserves the exact pixel dimensions of every existing icon and splash screen.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
EMERALD = (15, 92, 71, 255)      # #0F5C47
MINT = (92, 224, 179, 255)       # #5CE0B3
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)


def draw_mark(size: int, bg=EMERALD, rounded=False, round_mask=False, pad_ratio=0.0) -> Image.Image:
    scale = 4
    S = size * scale
    img = Image.new("RGBA", (S, S), CLEAR)
    d = ImageDraw.Draw(img)

    if round_mask:
        d.ellipse([0, 0, S - 1, S - 1], fill=bg)
    elif rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.25), fill=bg)
    elif bg[3] > 0:
        d.rectangle([0, 0, S - 1, S - 1], fill=bg)

    # Map SVG 40x40 coordinate system into padded box
    pad = S * pad_ratio
    inner = S - 2 * pad
    def px(v): return pad + (v / 40.0) * inner

    stroke = max(1, int(round(inner * (3.2 / 40.0))))
    # Orbital Arc G (open arc from ~33deg through 360deg)
    bbox = [px(9), px(9), px(31), px(31)]
    d.arc(bbox, start=0, end=312, fill=WHITE, width=stroke)
    # Round caps at ends + horizontal bar of the G
    d.line([px(21), px(20), px(31), px(20)], fill=WHITE, width=stroke)
    r_cap = stroke / 2
    for cx, cy in [(px(21), px(20)), (px(31), px(20))]:
        d.ellipse([cx - r_cap, cy - r_cap, cx + r_cap, cy + r_cap], fill=WHITE)

    # Ascending momentum spark dot at (29.5, 11.5), r=3
    dot_x, dot_y, dot_r = px(29.5), px(11.5), inner * (3.0 / 40.0)
    d.ellipse([dot_x - dot_r, dot_y - dot_r, dot_x + dot_r, dot_y + dot_r], fill=MINT)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def draw_splash(width: int, height: int) -> Image.Image:
    img = Image.new("RGBA", (width, height), EMERALD)
    mark_size = max(96, int(min(width, height) * 0.24))
    mark = draw_mark(mark_size, bg=CLEAR, pad_ratio=0.05)
    img.alpha_composite(mark, ((width - mark_size) // 2, (height - mark_size) // 2))
    return img.convert("RGB")


def update_png(path: Path, kind: str):
    with Image.open(path) as existing:
        w, h = existing.size
    if kind == "round":
        out = draw_mark(w, bg=EMERALD, round_mask=True, pad_ratio=0.08)
    elif kind == "foreground":
        out = draw_mark(w, bg=CLEAR, pad_ratio=0.18)
    elif kind == "splash":
        out = draw_splash(w, h)
    elif kind == "ios_icon":
        out = draw_mark(w, bg=EMERALD, rounded=False, pad_ratio=0.08).convert("RGB")
    else:
        out = draw_mark(w, bg=EMERALD, rounded=True, pad_ratio=0.06)
    out.save(path, "PNG")
    print(f"Updated {path.relative_to(ROOT)} ({w}x{h}, {kind})")


def main():
    # PWA icons
    update_png(ROOT / "public" / "icon-192.png", "pwa")
    update_png(ROOT / "public" / "icon-512.png", "pwa")

    # Android launcher & splash assets
    android_res = ROOT / "mobile" / "android" / "app" / "src" / "main" / "res"
    for p in sorted(android_res.rglob("*.png")):
        if p.name == "ic_launcher_round.png":
            update_png(p, "round")
        elif p.name == "ic_launcher_foreground.png":
            update_png(p, "foreground")
        elif p.name == "ic_launcher.png":
            update_png(p, "launcher")
        elif p.name == "splash.png":
            update_png(p, "splash")

    # iOS AppIcon & Splash
    ios_assets = ROOT / "mobile" / "ios" / "App" / "App" / "Assets.xcassets"
    for p in sorted(ios_assets.rglob("*.png")):
        if "AppIcon" in str(p):
            update_png(p, "ios_icon")
        elif "Splash" in str(p):
            update_png(p, "splash")


if __name__ == "__main__":
    main()
