"""Extract the supplier's Crystal Reports price grid (PyMuPDF and Pillow)."""
import argparse
import io
import json
import re
from pathlib import Path

import pymupdf
from PIL import Image


def number(text):
    return float(text.rstrip("€%").replace(".", "").replace(",", "."))


def units(label):
    label = label.lower()
    if "barra" in label:
        length = re.search(r"(\d+(?:[.,]\d+)?)\s*(mm|m)", label)
        if length:
            return {"u": "barra", "b": float(length[1].replace(",", ".")) / (1000 if length[2] == "mm" else 1)}
        return {"u": "barra"}
    for pattern, unit in [(r"metro", "m"), (r"juego|jgo\.", "juego"), (r"\bkit\b", "kit"), (r"\bkg\b", "kg")]:
        if re.search(pattern, label):
            return {"u": unit}
    return {"u": "ud"}


def extract(doc):
    rows = []
    for page in doc:
        lines = [line.strip() for line in page.get_text().splitlines()]
        cells = [i for i, line in enumerate(lines) if line.endswith("%")]
        resources = {img[7].encode(): img[0] for img in page.get_images()}
        images = [resources[name] for name in re.findall(rb"/([^/\s]+)\s+Do\b", page.read_contents())]
        assert images.pop(0) == 11 and len(cells) == len(images)
        for i, image in zip(cells, images, strict=True):
            j = i + 1 if lines[i + 1].endswith("€") else i + 2
            label = "" if lines[j + 2] == "Página:" else lines[j + 2]
            k = j + (3 if label else 2)
            assert lines[k] == "Página:"
            row = dict(r=lines[j+1], g=lines[k+1], p=lines[i+1] if j == i+2 else "", f=label,
                       l=number(lines[j]), d=number(lines[i]), n=number(lines[i-1]), **units(label))
            assert 0 <= row["n"] and 0 <= row["l"] and row["d"] in (0,15,20,25,30,35)
            if image != 224:
                row["i"] = image
            rows.append(row)
    assert len(rows) == len({row["r"] for row in rows}) == 5371
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf")
    parser.add_argument("--images", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    with pymupdf.open(args.pdf) as doc:
        rows = extract(doc)
        image_ids = {row["i"] for row in rows if "i" in row}
        assert len(image_ids) == 2102
        if args.images:
            folder = root / "catalog-images/aramar"
            folder.mkdir(parents=True, exist_ok=True)
            for xref in sorted(image_ids):
                with Image.open(io.BytesIO(doc.extract_image(xref)["image"])) as original:
                    image = original.convert("RGB")
                    image.thumbnail((240, 240), Image.Resampling.LANCZOS)
                    image.save(folder / f"{xref}.webp", quality=75)
        (root / "data").mkdir(exist_ok=True)
        (root / "data/aramar-catalog.json").write_text(json.dumps(rows,ensure_ascii=False,separators=(",",":"))+"\n", encoding="utf-8")
        print(len(rows), "references,", len(image_ids), "unique images")
