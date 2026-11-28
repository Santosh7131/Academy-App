"""Makes the pictures of the phone app that the repository's README shows, and copies the web app's icon and the fonts to the
website.

    python tools/website-pictures.py

Needs Python with Pillow. Draw the screens first (in app/: SHOTS=1 flutter test test/shots/screens_test.dart);
they land in tools/out/shots. Each picture is the same screen in light and in dark, cut to 1080 x 2400 from the top and
scaled to 540 wide; the README shows the dark one when the reader's phone or computer is dark. They are kept in website/img,
but the website's pages do not use them.

The website's own pictures of the app (img/desk-*.png on a computer, since 25 Nov 2026, and img/phone-*.png on a phone,
since 26 Nov) are not made here: they are of the web app (web/), taken in a browser (see website/README.md). The icon is the
web app's (web/public), not the phone app's launcher icon.
"""
import shutil
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
shots = root / "tools" / "out" / "shots"
site = root / "website"
img = site / "img"
img.mkdir(parents=True, exist_ok=True)
(site / "fonts").mkdir(exist_ok=True)

# README picture -> app screen picture
PICK = {
    "tutor-home": "home-full",
    "paper-check": "paper-check",
    "student-test": "test-taking",
    "student-page": "tutor-student",
}
W, H = 1080, 2400

for out, src in PICK.items():
    for theme in ("light", "dark"):
        p = shots / f"{src}-{theme}.png"
        im = Image.open(p).convert("RGB")
        if im.width != W or im.height < H:
            raise SystemExit(f"{p.name} is {im.width} x {im.height}; expected {W} wide and at least {H} high")
        im.crop((0, 0, W, H)).resize((540, 1200), Image.LANCZOS).save(img / f"{out}-{theme}.png", optimize=True)
        print(f"img/{out}-{theme}.png")

for f in ("icon-32.png", "icon-192.png"):
    shutil.copy2(root / "web/public" / f, img / f)
for f in ("Geist.ttf", "GeistMono.ttf", "OFL.txt"):
    shutil.copy2(root / "app/assets/fonts" / f, site / "fonts" / f)
print("icon and fonts copied")
