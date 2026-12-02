// Tiny deterministic runtime for the README illustrations.
// A scene defines window.scene = { duration, fps, still, render(t) }; build.mjs calls render(t) for each frame, so the
// output never depends on real timers.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (t, from, to) => clamp((t - from) / (to - from))
const easeOut = (x) => 1 - Math.pow(1 - x, 3)
const easeInOut = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]

function ic(name, size = 16, sw = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[name] || ''}</svg>`
}

const LOGO = (id = 'g') => `<svg width="20" height="20" viewBox="12 26 103 108" fill="none"><defs><linearGradient id="${id}" x1="20" y1="20" x2="115" y2="135" gradientUnits="userSpaceOnUse"><stop stop-color="#3B82F6"/><stop offset="1" stop-color="#06B6D4"/></linearGradient></defs><path d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="url(#${id})"/><path d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="url(#${id})" opacity="0.92"/><path d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="url(#${id})"/></svg>`

// Browser window + console shell. `active` is the highlighted menu entry. Returns the .main element's id: "main".
function appShell({ url, active = 'Websites', storage = '212 MB / 700 MB', pct = 30, full = false } = {}) {
  const item = (icon, label, sub = false) => `<div class="nav${sub ? ' sub' : ''}${label === active ? ' on' : ''}">${ic(icon, sub ? 14 : 16)}${label}</div>`
  document.body.innerHTML = `
  <div class="stage"><div class="win${full ? ' full' : ''}">
    <div class="bar"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i>
      <div class="url">${ic('lock', 12, 2.4)}<span id="url">${url}</span></div></div>
    <div class="body">
      <aside class="side">
        <div class="ws">${LOGO('lg1')} Alex Demo</div>
        <div class="search">${ic('search', 14)} Search… <kbd>⌘ K</kbd></div>
        <div class="cap">Menu</div>
        ${item('grid', 'Overview')}${item('layers', 'Projects')}
        ${item('globe', 'Websites', true)}${item('server', 'Web services', true)}${item('terminal', 'Shells', true)}${item('database', 'Buckets', true)}
        ${item('box', 'Deployments')}${item('file', 'Logs')}${item('activity', 'Usage')}
        <div class="grow"></div>
        <div class="store"><div class="cap" style="padding:0">Storage</div><div class="v">${storage}</div><div class="bar2"><i style="width:${pct}%"></i></div></div>
        <div class="me"><div class="av">AD</div><div><b>Alex Demo</b><span>alex@example.com</span></div></div>
      </aside>
      <main class="main" id="main"></main>
    </div></div></div>
  <div class="ptr hide" id="ptr"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 9-6.5 1.6L9 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg></div>
  <div class="ripple" id="rip"></div>`
}

// Pointer: keys = [{ t, x, y, click }] ; moves with easing between keys and flashes a ripple on click keys.
function pointer(t, keys) {
  const p = $('#ptr'), r = $('#rip')
  if (!keys.length || t < keys[0].t) { p.classList.add('hide'); r.style.opacity = 0; return }
  p.classList.remove('hide')
  let x = keys[0].x, y = keys[0].y
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i]
    if (t >= a.t && t <= b.t) { const k = easeInOut(seg(t, a.t, b.t)); x = a.x + (b.x - a.x) * k; y = a.y + (b.y - a.y) * k; break }
    if (t > b.t) { x = b.x; y = b.y }
  }
  p.style.transform = `translate(${x - 4}px, ${y - 2}px)`
  let o = 0, s = .4
  for (const k of keys) if (k.click && t >= k.t && t <= k.t + 420) { const q = (t - k.t) / 420; o = 1 - q; s = .4 + q * 1.1; r.style.left = k.x + 'px'; r.style.top = k.y + 'px' }
  r.style.opacity = o; r.style.transform = `scale(${s})`
}

// Typing helper: text revealed at `cps` characters per second starting at `from` ms.
const typed = (text, t, from, cps = 22) => text.slice(0, Math.max(0, Math.floor(((t - from) / 1000) * cps)))
const fade = (el, a) => { el.style.opacity = a; el.style.transform = `translateY(${(1 - a) * 8}px)` }

for (const k of ['bare', 'nosidebar']) if (new RegExp('[?&]' + k + '(&|$)').test(location.search)) document.documentElement.classList.add(k)
