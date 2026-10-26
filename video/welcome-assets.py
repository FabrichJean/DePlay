#!/usr/bin/env python3
"""Images et GIFs de l'annonce de bienvenue (deploy/welcome/), tirés des scènes du film en anglais, sans bandeau ni grain.

  python3 welcome-assets.py        écrit deploy/welcome/*.jpg|gif et manifest.json

Les instants sont ceux du film actuel (voir README) : si le film change de montage, les ajuster ci-dessous.
Au démarrage de l'application, server/plugins/welcome-media.ts copie ces fichiers dans l'annonce `welcomedefault`, une seule fois.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ["LANG_VIDEO"] = "en"
import render  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "deploy" / "welcome"
render.URL = f"file://{ROOT}/index.html?render&lang=en&clean"

# (fichier, type, instants, description lue par les lecteurs d'écran)
SLIDES = [
    ("1-flow.jpg", "still", [31.5], "Three moves, one URL: import a GitHub repository, a folder or use the CLI; Deplay builds it in an isolated container and publishes it at a public HTTPS address."),
    ("2-import-and-deploy.gif", "gif", (34.0, 47.2, 6), "In the console: import a repository, check the settings Deplay detected, press Deploy and watch the build stream live until the site is online."),
    ("3-cli.gif", "gif", (49.5, 58.6, 6), "From a terminal, one command in your project folder: npx deplay-cli deploy detects the framework, uploads the folder, builds it and prints the public address."),
    ("4-shell.jpg", "still", [70.0], "A terminal in your browser: isolated, persistent, with several tabs, and public links to share a server you started."),
    ("5-buckets.jpg", "still", [78.5], "Buckets: upload, organise, preview and share files with public links."),
    ("6-your-domain.gif", "gif", (82.4, 87.6, 8), "Use your own domain: add it, prove ownership with a DNS record, and Deplay sets up a free HTTPS certificate that renews by itself."),
    ("7-deploy-on-push.jpg", "still", [94.9], "Deploy on every push with a GitHub webhook, and roll back to an earlier version in one click, without rebuilding."),
    ("8-monitoring.jpg", "still", [103.0], "Uptime checks every minute, alerts by e-mail or Slack and Discord when a site goes down, and scheduled tasks."),
]


def run(*cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*"):
        old.unlink()
    manifest = []
    with sync_playwright() as p:
        browser, page, errors = render.open_page(p)
        for name, kind, spec, alt in SLIDES:
            target = OUT / name
            with tempfile.TemporaryDirectory() as tmp:
                if kind == "still":
                    page.evaluate(f"seek({spec[0]})")
                    page.screenshot(path=f"{tmp}/s.png")
                    run("ffmpeg", "-y", "-i", f"{tmp}/s.png", "-vf", "scale=1600:-2:flags=lanczos", "-q:v", "3", str(target))
                else:
                    start, end, fps = spec
                    count = int((end - start) * fps)
                    for i in range(count):
                        page.evaluate(f"seek({start + i / fps})")
                        page.screenshot(path=f"{tmp}/f{i:04d}.png")
                    run("ffmpeg", "-y", "-framerate", str(fps), "-i", f"{tmp}/f%04d.png", "-vf",
                        f"scale=800:-2:flags=lanczos,tpad=stop_mode=clone:stop_duration=2.5,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
                        "-loop", "0", str(target))
            manifest.append({"file": name, "alt": alt})
            print(name, round(target.stat().st_size / 1024), "Ko")
        browser.close()
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    print("erreurs :", errors or "aucune")


if __name__ == "__main__":
    main()
