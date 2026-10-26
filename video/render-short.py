#!/usr/bin/env python3
"""Rendu du film court vertical (1080×1920).

  python3 render-short.py still 3 12 30     images fixes dans out/stills-short/
  python3 render-short.py sfx               écrit out/sfx-short-<lang>.json
  python3 render-short.py frames [--workers 4]   toutes les images dans out/frames-short-<lang>/

Variables : LANG_VIDEO=fr|en (défaut fr). Prérequis : python3 voice.py <lang> (calendrier et voix).
"""
import json
import os
import sys
import time
from multiprocessing import Pool
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
LANG = os.environ.get("LANG_VIDEO", "fr")
FPS = 30
URL = f"file://{ROOT}/short.html?render&lang={LANG}"


def open_page(p):
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(300)
    return browser, page, errors


def render_range(args):
    start, end, folder = args
    with sync_playwright() as p:
        browser, page, errors = open_page(p)
        for i in range(start, end):
            page.evaluate(f"seek({i / FPS})")
            page.screenshot(path=str(folder / f"{i:05d}.jpg"), type="jpeg", quality=95)
        browser.close()
    return errors


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "still"
    OUT.mkdir(exist_ok=True)
    if cmd == "still":
        folder = OUT / "stills-short"
        folder.mkdir(exist_ok=True)
        with sync_playwright() as p:
            browser, page, errors = open_page(p)
            for t in [float(x) for x in sys.argv[2:]] or [1, 8, 14, 22, 30, 36, 42, 47]:
                page.evaluate(f"seek({t})")
                page.screenshot(path=str(folder / f"{LANG}_{t:07.2f}.png"))
            browser.close()
        print("erreurs :", errors or "aucune")
    elif cmd == "sfx":
        with sync_playwright() as p:
            browser, page, errors = open_page(p)
            events = page.evaluate("sfxEvents()")
            browser.close()
        (OUT / f"sfx-short-{LANG}.json").write_text(json.dumps(events))
        print(len(events), "événements | erreurs :", errors or "aucune")
    elif cmd == "frames":
        workers = int(sys.argv[sys.argv.index("--workers") + 1]) if "--workers" in sys.argv else 4
        with sync_playwright() as p:
            browser, page, _ = open_page(p)
            total = int(page.evaluate("shortDuration()") * FPS)
            browser.close()
        folder = OUT / f"frames-short-{LANG}"
        folder.mkdir(exist_ok=True)
        chunk = -(-total // workers)
        jobs = [(a, min(a + chunk, total), folder) for a in range(0, total, chunk)]
        started = time.time()
        with Pool(workers) as pool:
            results = pool.map(render_range, jobs)
        print(total, "images en", round(time.time() - started), "s | erreurs :", [e for r in results for e in r] or "aucune")
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
