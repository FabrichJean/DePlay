// Collage helper: embeds other scenes (served over http, ?bare) as scaled tiles and drives their timelines together.
// tile = { src, w, h, s, x, y, z, offset } : the scene is laid out at w x h pixels, then scaled by s and placed at x, y.
function collage(tiles, { duration, fps = 10, size } = {}) {
  const frames = tiles.map((t) => {
    const box = document.createElement('div')
    box.className = 'tile'
    box.style.cssText = `left:${t.x}px;top:${t.y}px;width:${t.w * t.s}px;height:${t.h * t.s}px;z-index:${t.z ?? 1};border-radius:${12 * t.s}px`
    const f = document.createElement('iframe')
    f.src = `${t.src}.html?bare${t.nosidebar === false ? '' : '&nosidebar'}`
    f.style.cssText = `width:${t.w}px;height:${t.h}px;transform:scale(${t.s})`
    box.appendChild(f)
    document.body.appendChild(box)
    return { t, f }
  })
  window.sceneReady = Promise.all(frames.map(({ f }) => new Promise((ok) => f.addEventListener('load', ok))))
    .then(() => Promise.all(frames.map(({ f }) => f.contentWindow.document.fonts.ready)))
  window.scene = {
    duration, fps, still: null, size,
    render(t) { for (const { t: tile, f } of frames) f.contentWindow.scene.render(t + (tile.offset ?? 0)) },
  }
}
