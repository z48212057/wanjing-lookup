"""Generate synthetic offline fixtures. This script never reads any game artwork."""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1] / "tmp" / "demo"
DATA = ROOT / "resources" / "lookup-data"
ART = DATA / "assets" / "wanjing"
MEDIA = DATA / "media" / "wanjing"
CATALOGUE = [
    ("depart", "离开"), ("move", "移动"), ("look", "查看"), ("engage", "接触"),
    ("help", "帮助"), ("take", "获取"), ("overpower", "压制"),
    ("world", "万境之书"), ("secrets", "秘密之书"),
]
CARDS = [2, 3, 4, 5, 6, 7, 100, 802]


def json_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def panel(size, heading, detail):
    w, h = size
    image = Image.new("RGB", size, "#173441")
    draw = ImageDraw.Draw(image)
    draw.rectangle((w * .04, h * .06, w * .96, h * .94), width=max(2, w // 160), outline="#dfbf85")
    draw.polygon([(w * .68, h * .16), (w * .91, h * .52),
                  (w * .68, h * .86), (w * .45, h * .52)], fill="#327765")
    draw.text((w * .085, h * .20), "OFFLINE DEMO", fill="#e3c285",
              font=ImageFont.load_default(size=max(12, min(w, h) // 11)))
    draw.text((w * .085, h * .42), heading, fill="#fcf5e3",
              font=ImageFont.load_default(size=max(12, min(w, h) // 7)))
    draw.text((w * .085, h * .68), detail, fill="#d9e7ea",
              font=ImageFont.load_default(size=max(9, min(w, h) // 14)))
    return image


def pdf(path, title, pages):
    """Use plain, locally generated test pages; no input PDF or images."""
    # PDF object numbering: catalog (1), page tree (2), font (3), then page/stream pairs.
    kids = " ".join(f"{4 + i * 2} 0 R" for i in range(pages))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {pages} >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    for i in range(pages):
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 720] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {5 + i * 2} 0 R >>".encode()
        )
        page = (
            "0.09 0.20 0.25 rg 0 0 500 720 re f\n"
            "0.15 0.37 0.34 rg 32 80 436 550 re f\n"
            "0.98 0.94 0.81 rg BT /F1 28 Tf 56 550 Td (OFFLINE DEMO) Tj\n"
            f"/F1 17 Tf 0 -40 Td ({title.upper()} / PAGE {i + 1}) Tj\n"
            "0 -36 Td (Generated test page. Not a game rule.) Tj ET"
        ).encode("ascii")
        objects.append(f"<< /Length {len(page)} >>\nstream\n".encode() + page + b"\nendstream")
    data = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, item in enumerate(objects, start=1):
        offsets.append(len(data))
        data += f"{i} 0 obj\n".encode() + item + b"\nendobj\n"
    index = len(data)
    data += f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n".encode()
    for offset in offsets:
        data += f"{offset:010} 00000 n \n".encode()
    data += f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{index}\n%%EOF\n".encode()
    path.write_bytes(data)


def main():
    ROOT.mkdir(parents=True, exist_ok=False)
    (ART / "cards").mkdir(parents=True)
    (ART / "book-icons").mkdir()
    (MEDIA / "1故事书PDF").mkdir(parents=True)
    (MEDIA / "demo").mkdir()
    panel((1440, 1440), "LOOKUP DESK", "Synthetic sample artwork").save(ART / "welcome-original-cover.webp")
    panel((1280, 600), "DEMO LANDSCAPE", "Synthetic sample artwork").save(ART / "lookup-horizon.webp")
    panel((128, 128), "D", "DEMO").save(ART / "wanjing-shortcut.ico")
    for number in CARDS:
        panel((960, 610), f"CARD {number:03}", "Sample card, not an actual map").save(ART / f"cards/{number:03}.png")
    data = {"mediaBase": "/media/wanjing", "books": [], "lookupBooks": [], "pdfs": [],
            "secretPageByNumber": {"1": 16, "85": 2}}
    catalogue = []
    for i, (book, name) in enumerate(CATALOGUE, start=1):
        icon = ART / "book-icons" / book
        if book in {"world", "secrets"}:
            icon.with_suffix(".svg").write_text(
                f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
                f'<circle cx="32" cy="32" r="29" fill="#173441" stroke="#dfbf85" stroke-width="3"/>'
                f'<text x="32" y="42" text-anchor="middle" font-size="28" fill="#fcf5e3">{i}</text></svg>\n',
                encoding="utf-8",
            )
        else:
            panel((128, 128), str(i), "DEMO").save(icon.with_suffix(".png"))
        filename = f"1故事书PDF/{book}.pdf"
        page_count = 50 if book == "world" else 16 if book == "secrets" else 2
        pdf(MEDIA / filename, book, page_count)
        data["pdfs"].append({"id": book, "name": name, "file": filename, "exists": True})
        entries = {}
        examples = {"depart": [(15, 1), (789, 2)], "look": [(138, 1)], "secrets": [(85, 1)]}
        for number, count in examples.get(book, []):
            entries[str(number)] = []
            for segment in range(1, count + 1):
                crop = f"demo/{book}-{number}-{segment}.png"
                panel((1000, 230), f"STORY {number} / {segment}", "Synthetic text-and-image fixture").save(MEDIA / crop)
                entries[str(number)].append(crop)
        count = sum(map(len, entries.values()))
        data["lookupBooks" if book in {"world", "secrets"} else "books"].append(
            {"id": book, "name": name, "pdf": filename, "count": count, "entries": entries})
        if book not in {"world", "secrets"}:
            catalogue.append({"id": book, "name": name, "recordCount": count,
                              "storyIds": [{"number": int(k), "records": len(v)} for k, v in entries.items()]})
    json_write(ART / "story-images.json", data)
    json_write(ART / "storybook-catalog.json", {"books": catalogue})
    json_write(ART / "cards.json", {str(card): "location" for card in CARDS})
    files = [p for p in DATA.rglob("*") if p.is_file()]
    json_write(ROOT / "lookup-package.json", {
        "sample": False, "demo": True, "maps": len(CARDS), "pdfs": len(data["pdfs"]),
        "assetFiles": len(files), "assetBytes": sum(p.stat().st_size for p in files),
    })
    print(f"Generated {len(files)} original demo files in {ROOT}")


if __name__ == "__main__":
    main()
