#!/usr/bin/env python3
"""Rendu du film Deplay.

  python3 render.py still 3.5 12 40      images fixes dans out/stills/ (contrôle rapide)
  python3 render.py sfx                  écrit out/sfx.json (événements sonores, lus par music.py)
  python3 render.py frames [--workers 4] rend toutes les images dans out/frames-<lang>/
  python3 render.py check                parcourt la timeline et signale les erreurs de console

Variables : LANG_VIDEO=fr|en (défaut fr).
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
DURATION = 120.0
URL = f"file://{ROOT}/index.html?render&lang={LANG}"


def open_page(p):
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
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
        folder = OUT / "stills"
        folder.mkdir(exist_ok=True)
        times = [float(x) for x in sys.argv[2:]] or [1, 5, 13, 20, 30, 45, 60, 80, 100, 115]
        with sync_playwright() as p:
            browser, page, errors = open_page(p)
            for t in times:
                page.evaluate(f"seek({t})")
                page.screenshot(path=str(folder / f"{LANG}_{t:07.2f}.png"))
            browser.close()
        print("erreurs :", errors or "aucune")
    elif cmd == "sfx":
        with sync_playwright() as p:
            browser, page, errors = open_page(p)
            events = page.evaluate("sfxEvents()")
            browser.close()
        (OUT / "sfx.json").write_text(json.dumps(events))
        print(len(events), "événements ->", OUT / "sfx.json", "| erreurs :", errors or "aucune")
    elif cmd == "check":
        with sync_playwright() as p:
            browser, page, errors = open_page(p)
            for i in range(0, int(DURATION * FPS), 3):
                page.evaluate(f"seek({i / FPS})")
            browser.close()
        print("erreurs :", errors or "aucune")
    elif cmd == "frames":
        workers = int(sys.argv[sys.argv.index("--workers") + 1]) if "--workers" in sys.argv else 4
        folder = OUT / f"frames-{LANG}"
        folder.mkdir(exist_ok=True)
        total = int(DURATION * FPS)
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
