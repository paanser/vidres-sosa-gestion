"""Extract the supplier's Crystal Reports price grid and optional 6.0 catalog metadata (PyMuPDF and Pillow)."""
import argparse
import io
import json
import re
from pathlib import Path

import pymupdf
from PIL import Image

KEEP_UPPER = {
    "AISI", "TAF", "LED", "PVC", "DIN", "INOX", "CB", "IS", "NM", "BL",
    "AN", "NG", "OR", "BR", "CR", "UV", "USB", "IP", "CE", "RAL", "CNC",
    "EVA", "PVB", "SGP", "TPE", "EPDM", "HD", "XL", "XXL", "XS",
    "ABS", "PP", "PE", "PU", "PMMA", "PTFE", "MDF", "DM", "HPL",
    "Z", "U", "L", "T", "H", "C", "V",
}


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
            assert 0 <= row["n"] and 0 <= row["l"] and row["d"] in (0, 15, 20, 25, 30, 35)
            if image != 224:
                row["i"] = image
            rows.append(row)
    assert len(rows) == len({row["r"] for row in rows}) == 5371
    return rows


def clean_title(text):
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return ""
    letters = [c for c in text if c.isalpha()]
    if letters and sum(1 for c in letters if c.isupper()) / len(letters) > 0.7:
        out = []
        for idx, word in enumerate(text.split(" ")):
            core = re.sub(r"^[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+|[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+$", "", word)
            if core in KEEP_UPPER or re.fullmatch(r"[A-Z]{2,}\d+", core):
                out.append(word)
            elif core in ("MM", "CM", "M", "M2", "KG", "UDS", "UD", "GR"):
                out.append(word.lower())
            elif idx == 0:
                out.append(word[0].upper() + word[1:].lower() if len(word) > 1 else word.upper())
            else:
                out.append(word.lower())
        text = " ".join(out)
        for abbr in ("AISI", "TAF", "LED", "PVC"):
            text = re.sub(rf"\b{abbr}\b", abbr, text, flags=re.I)
    text = text.replace("ø", "Ø")
    if len(text) > 160:
        text = text[:160].rsplit(" ", 1)[0]
    return text.rstrip(" ,;:-")


def enrich_catalog(rows, catalog_doc):
    row_by_ref = {row["r"]: row for row in rows}
    ref_set = set(row_by_ref)
    candidates = {}
    for page in catalog_doc:
        width = page.rect.width
        halves = [(0, width / 2), (width / 2, width)] if width > 800 else [(0, width)]
        pdict = page.get_text("dict")
        for hx0, hx1 in halves:
            group_num = None
            cat_page = ""
            series_headers = []
            title_spans = []
            ref_hits = []
            for block in pdict["blocks"]:
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        text = span["text"].strip()
                        if not text:
                            continue
                        x0, y0, x1, y1 = span["bbox"]
                        if not (hx0 <= x0 < hx1):
                            continue
                        font, size, color = span["font"], span["size"], span["color"]
                        if text.startswith("GRUPO ") and size >= 12:
                            match = re.match(r"GRUPO\s+(\d+)", text)
                            if match:
                                group_num = int(match.group(1))
                        elif "HelveticaNeueLTStd-BdCn" in font and size >= 12 and y0 > 800 and text.isdigit():
                            cat_page = text
                        elif "HelveticaNeueLTStd-Cn" in font and 11.0 <= size <= 13.5 and y0 < 50 and not text.startswith("|"):
                            series_headers.append((y0, x0, text))
                        elif ("Roboto-Black" in font or "Roboto-Bold" in font or "Roboto-Heavy" in font) and size >= 8.5 and color != 0xFFFFFF:
                            if text.upper() in ("NEW", "NOVEDAD") or text in ref_set:
                                continue
                            title_spans.append((y0, x0, x1, y1, text))
                        elif "Roboto-Medium" in font and size >= 8.5 and color != 0xFFFFFF and len(text) <= 25:
                            for token in re.findall(r"[A-Za-z0-9.]+", text):
                                if token in ref_set:
                                    ref_hits.append((x0, y0, token))
            if not group_num or not ref_hits:
                continue
            title_spans.sort(key=lambda item: (round(item[0], 1), item[1]))
            title_blocks = []
            for y0, x0, x1, y1, text in title_spans:
                if title_blocks and abs(x0 - title_blocks[-1][0]) <= 25 and 0 <= y0 - title_blocks[-1][3] <= 14:
                    px0, py0, px1, py1, prev = title_blocks[-1]
                    title_blocks[-1] = (min(px0, x0), py0, max(px1, x1), max(py1, y1), prev + " " + text)
                else:
                    title_blocks.append((x0, y0, x1, y1, text))
            series_text = " ".join(text for _, _, text in sorted(series_headers))
            for rx0, ry0, ref in ref_hits:
                above = [tb for tb in title_blocks if tb[1] <= ry0 + 3]
                aligned = [tb for tb in above if tb[0] - 40 <= rx0 <= max(tb[2] + 120, tb[0] + 220)]
                pool = aligned or above
                chosen = max(pool, key=lambda tb: (round(tb[1], 1), -abs(rx0 - tb[0]))) if pool else None
                title = clean_title(chosen[4]) if chosen else clean_title(series_text)
                if not title:
                    continue
                matches_p = cat_page != "" and row_by_ref[ref].get("p") == cat_page
                candidates.setdefault(ref, []).append((matches_p, chosen is not None, group_num, title))
    enriched_count = 0
    for row in rows:
        row.pop("t", None)
        row.pop("c", None)
        cands = candidates.get(row["r"])
        if not cands:
            continue
        _, _, group_num, title = max(cands, key=lambda c: (c[0], c[1]))
        assert 0 < len(title) <= 160 and 1 <= group_num <= 10
        row["t"] = title
        row["c"] = group_num
        enriched_count += 1
    assert len(rows) == len({row["r"] for row in rows}) == 5371
    assert enriched_count >= 4500, f"Expected >= 4500 enriched rows, got {enriched_count}"
    return enriched_count


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", nargs="?")
    parser.add_argument("--images", action="store_true")
    parser.add_argument("--catalog")
    args = parser.parse_args()
    if not args.pdf and not args.catalog:
        parser.error("Provide the price-grid PDF, --catalog, or both.")
    root = Path(__file__).resolve().parents[1]
    catalog_json = root / "data/aramar-catalog.json"
    if args.pdf:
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
    else:
        rows = json.loads(catalog_json.read_text(encoding="utf-8"))
        image_ids = {row["i"] for row in rows if "i" in row}
        assert len(rows) == len({row["r"] for row in rows}) == 5371 and len(image_ids) == 2102
    enriched = 0
    if args.catalog:
        with pymupdf.open(args.catalog) as catalog_doc:
            enriched = enrich_catalog(rows, catalog_doc)
    (root / "data").mkdir(exist_ok=True)
    catalog_json.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(rows), "references,", len(image_ids), "unique images,", enriched, "enriched")
