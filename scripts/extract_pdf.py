#!/usr/bin/env python3
"""Extract text from downloaded PDFs for the local Prague 12 digest."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pymupdf


CZECH_MARKS = set("áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ")


def extract_one(path: Path) -> dict:
    try:
        doc = pymupdf.open(path)
    except Exception as error:  # noqa: BLE001
        return {"ok": False, "error": str(error), "text": "", "readable": False, "pages": 0}

    pages = []
    try:
        for page in doc:
            pages.append(page.get_text("text") or "")
    finally:
        doc.close()

    text = "\n".join(pages).strip()
    return {
        "ok": True,
        "error": "",
        "text": text,
        "readable": is_readable(text),
        "pages": len(pages),
        "chars": len(text),
    }


def is_readable(text: str) -> bool:
    if len(text) < 40:
        return False
    controls = sum(1 for char in text if ord(char) < 32 and char not in "\n\t\r")
    if controls / max(len(text), 1) > 0.008:
        return False
    marks = sum(1 for char in text if char in CZECH_MARKS)
    letters = sum(1 for char in text if char.isalpha())
    if letters < 30:
        return False
    # Official Czech documents almost always contain diacritics.
    if marks < 8 and len(text) > 250:
        return False
    return True


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python extract_pdf.py <batch.json>", file=sys.stderr)
        return 2
    batch_path = Path(sys.argv[1])
    paths = json.loads(batch_path.read_text(encoding="utf-8"))
    result = {}
    for raw in paths:
        path = Path(raw)
        result[str(path)] = extract_one(path)
    sys.stdout.reconfigure(encoding="utf-8")
    json.dump(result, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
