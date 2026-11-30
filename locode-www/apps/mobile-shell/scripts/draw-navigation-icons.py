"""Build the shell's 24 pt navigation glyphs (requires Pillow; no runtime dependency)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUTPUT = Path(__file__).resolve().parent.parent / "assets" / "navigation"
OUTPUT.mkdir(exist_ok=True)
SCALE = 16
INK = (0, 0, 0, 255)
CLEAR = (0, 0, 0, 0)


def glyph(kind, selected):
    image = Image.new("RGBA", (24 * SCALE, 24 * SCALE))
    draw = ImageDraw.Draw(image)

    def box(bounds, radius, fill=None, outline=None, width=1.7):
        draw.rounded_rectangle(tuple(round(n * SCALE) for n in bounds), round(radius * SCALE),
                               fill=fill, outline=outline, width=round(width * SCALE))

    def line(points, width=1.7):
        points = [(round(x * SCALE), round(y * SCALE)) for x, y in points]
        draw.line(points, fill=INK, width=round(width * SCALE), joint="curve")
        r = width * SCALE / 2
        for x, y in (points[0], points[-1]):
            draw.ellipse((x-r, y-r, x+r, y+r), fill=INK)

    def polygon(points, fill):
        draw.polygon([(round(x * SCALE), round(y * SCALE)) for x, y in points], fill=fill)

    if kind == "home":
        roof = [(3, 10), (12, 2.8), (21, 10)]
        if selected:
            polygon(roof + [(19.5, 10), (19.5, 21), (4.5, 21), (4.5, 10)], INK)
            box((9.2, 13, 14.8, 21.1), 1.2, fill=CLEAR)
        else:
            line(roof)
            line([(5, 10.5), (5, 20.5), (19, 20.5), (19, 10.5)])
            line([(9.5, 20), (9.5, 14), (14.5, 14), (14.5, 20)], 1.5)
    elif kind == "chat":
        box((2.5, 3.5, 21.5, 18.5), 5, fill=INK if selected else None, outline=INK)
        polygon([(5, 16.8), (5, 22), (10.5, 18)], INK)
        if not selected:
            polygon([(6.6, 16), (6.6, 19.1), (11, 16)], CLEAR)
        for x in (7.2, 12, 16.8):
            box((x-1, 10, x+1, 12), 1, fill=CLEAR if selected else INK)
    elif kind == "profile":
        box((8, 2.8, 16, 10.8), 4, fill=INK if selected else None, outline=INK)
        bounds = tuple(round(n * SCALE) for n in (3.5, 13, 20.5, 29))
        if selected:
            draw.pieslice(bounds, 180, 360, fill=INK)
        else:
            draw.arc(bounds, 180, 360, fill=INK, width=round(1.7 * SCALE))
            line([(4.3, 21), (19.7, 21)])
    elif kind == "more":
        for x in (5.5, 12, 18.5):
            box((x-1.5, 10.5, x+1.5, 13.5), 1.5, fill=INK)
    else:
        for x, y in ((3.5, 3.5), (14, 3.5), (3.5, 14), (14, 14)):
            box((x, y, x+6.5, y+6.5), 1.8, fill=INK if selected else None, outline=INK)
    image.resize((72, 72), Image.Resampling.LANCZOS).save(OUTPUT / f"{kind}{'-active' if selected else ''}.png")


for name in ("home", "chat", "profile", "menu", "more"):
    for active in (False, True):
        glyph(name, active)
