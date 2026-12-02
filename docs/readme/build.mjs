// Builds the README illustrations (PNG stills and GIFs) from docs/readme/src/*.html.
//
//   node docs/readme/build.mjs              all scenes
//   node docs/readme/build.mjs shell cli    only these scenes
//
// Needs Playwright and ffmpeg (not project dependencies). Optional environment:
//   PLAYWRIGHT_FROM  a folder whose node_modules contains playwright (default: this repo)
//   CHROMIUM         path to a Chromium / headless shell binary (default: Playwright's own)
//   FFMPEG           path to ffmpeg (default: ffmpeg from PATH)
//
// Every scene defines window.scene = { duration, fps, still, render(t) } (see src/runtime.js): frames are rendered
// deterministically from the time t, never from real timers. Data on screen is invented demo data.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(resolve(process.env.PLAYWRIGHT_FROM ?? join(here, '..', '..'), 'package.json'))
const { chromium } = require('playwright')
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg'

const only = process.argv.slice(2)
const scenes = readdirSync(join(here, 'src')).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, '')).filter((n) => !only.length || only.includes(n))

// Scenes are served over http so a collage can embed other scenes in iframes and drive them (same origin).
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = createServer((req, res) => {
  const file = resolve(join(here, 'src', decodeURIComponent(new URL(req.url, 'http://x').pathname)))
  if (!file.startsWith(join(here, 'src'))) { res.writeHead(403).end(); return }
  try { const body = readFileSync(file); res.writeHead(200, { 'content-type': MIME[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream' }).end(body) } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
for (const name of scenes) {
  const url = `${origin}/${name}.html`
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.sceneReady)
  const meta = await page.evaluate(() => ({ duration: window.scene.duration, fps: window.scene.fps, still: window.scene.still, gif: window.scene.gif !== false, standalone: window.scene.standalone !== false, size: window.scene.size ?? { w: 1280, h: 720 } }))
  if (!meta.standalone && !only.includes(name)) { await page.close(); continue }
  await page.setViewportSize({ width: meta.size.w, height: meta.size.h })

  if (meta.still != null) {
    const still = await browser.newPage({ viewport: { width: meta.size.w, height: meta.size.h }, deviceScaleFactor: 1.5 })
    await still.goto(url)
    await still.evaluate(() => document.fonts.ready)
    await still.evaluate(() => window.sceneReady)
    await still.evaluate((t) => window.scene.render(t), meta.still)
    await still.screenshot({ path: join(here, `${name}.png`) })
    await still.close()
    console.log(`${name}.png`)
  }

  if (meta.fps && meta.gif) {
    const dir = mkdtempSync(join(tmpdir(), `readme-${name}-`))
    const frames = Math.round((meta.duration / 1000) * meta.fps)
    for (let i = 0; i < frames; i++) {
      await page.evaluate((t) => window.scene.render(t), (i * 1000) / meta.fps)
      await page.screenshot({ path: join(dir, `f${String(i).padStart(4, '0')}.png`) })
    }
    const out = join(here, `${name}.gif`)
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', String(meta.fps), '-i', join(dir, 'f%04d.png'),
      '-vf', 'scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=112:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
      '-loop', '0', out])
    rmSync(dir, { recursive: true, force: true })
    console.log(`${name}.gif  ${(statSync(out).size / 1048576).toFixed(2)} MB  (${frames} frames)`)
  }
  await page.close()
}
await browser.close()
server.close()
