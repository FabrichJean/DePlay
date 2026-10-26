/* Moteur d'animation déterministe : seek(t) dessine l'image exacte à l'instant t (secondes).
   Aucune animation CSS : tout est calculé à partir du temps, ce qui permet de rendre image par image.
   Les durées des scènes s'écrivent en temps musical (1 temps = 0,5 s à 120 BPM, 1 mesure = 4 temps). */
(() => {
  const FPS = 30
  const BPM = 120
  const BEAT = 60 / BPM
  const BAR = BEAT * 4
  const TOTAL_BARS = 82
  const DUR = TOTAL_BARS * BAR
  const TAIL = BEAT * 1.4 // une scène reste affichée sous la suivante pendant la transition

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const lerp = (a, b, p) => a + (b - a) * p

  const EASE = {
    lin: (x) => x,
    in: (x) => x * x * x,
    out: (x) => 1 - Math.pow(1 - x, 3),
    io: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    expo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
    snap: (x) => 1 - Math.pow(1 - x, 5),
    back: (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2) },
    elastic: (x) => (x === 0 ? 0 : x === 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
    bounce: (x) => {
      const n1 = 7.5625, d1 = 2.75
      if (x < 1 / d1) return n1 * x * x
      if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75
      if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375
      return n1 * (x -= 2.625 / d1) * x + 0.984375
    },
  }

  // ---------- état global ----------
  const scenes = []
  const globalTracks = new Map() // éléments hors scène (HUD, transitions)
  const SFX = [] // { t, kind } : lu par music.py pour caler les bruitages
  const stage = document.getElementById('stage')
  const cam = document.getElementById('cam')

  function resolve(sc, target) {
    if (typeof target === 'string') return [...(sc ? sc.el : document).querySelectorAll(target)]
    if (target instanceof Element) return [target]
    return [...target]
  }

  // une piste = tweens triés d'une propriété d'un élément
  function addTween(store, el, prop, tween) {
    let props = store.get(el)
    if (!props) store.set(el, (props = {}))
    ;(props[prop] || (props[prop] = [])).push(tween)
    props[prop].sort((a, b) => a.at - b.at)
  }

  function valueAt(list, t) {
    if (t < list[0].at) return list[0].from
    let last = list[0]
    for (const tw of list) if (tw.at <= t) last = tw
    const p = clamp((t - last.at) / last.dur)
    return lerp(last.from, last.to, last.ease(p))
  }

  function applyEl(el, props, t) {
    const v = {}
    for (const k in props) v[k] = valueAt(props[k], t)
    const g = (k, d) => (v[k] !== undefined ? v[k] : d)
    let tf = ''
    if ('xp' in v || 'yp' in v) tf += `translate(${g('xp', 0)}%,${g('yp', 0)}%) `
    if ('x' in v || 'y' in v || 'z' in v) tf += `translate3d(${g('x', 0)}px,${g('y', 0)}px,${g('z', 0)}px) `
    if ('rx' in v) tf += `rotateX(${v.rx}deg) `
    if ('ry' in v) tf += `rotateY(${v.ry}deg) `
    if ('r' in v) tf += `rotate(${v.r}deg) `
    if ('s' in v || 'sx' in v || 'sy' in v) tf += `scale(${g('s', 1) * g('sx', 1)},${g('s', 1) * g('sy', 1)}) `
    if (tf) el.style.transform = tf
    if ('o' in v) el.style.opacity = v.o
    if ('b' in v || 'br' in v) el.style.filter = `blur(${g('b', 0)}px) brightness(${g('br', 1)})`
    for (const k in v) {
      if (['x', 'y', 'z', 'xp', 'yp', 'rx', 'ry', 'r', 's', 'sx', 'sy', 'o', 'b', 'br'].includes(k)) continue
      el.style.setProperty('--' + k, v[k])
    }
  }

  // ---------- utilitaires de texte ----------
  function splitText(el, mode = 'chars') {
    const text = el.textContent
    el.textContent = ''
    const parts = mode === 'words' ? text.split(' ') : [...text]
    return parts.map((part, i) => {
      const span = document.createElement('span')
      span.className = 'sp'
      span.textContent = part
      el.appendChild(span)
      if (mode === 'words' && i < parts.length - 1) el.appendChild(document.createTextNode(' '))
      return span
    })
  }

  // ---------- scènes ----------
  function scene(name, startBar, bars, build, opts = {}) {
    const el = document.createElement('div')
    el.className = 'scene ' + (opts.theme === 'light' ? 'is-light' : 'is-dark')
    el.dataset.name = name
    el.style.zIndex = scenes.length + 1
    cam.appendChild(el)

    const sc = {
      name,
      el,
      label: opts.label || '',
      theme: opts.theme || 'dark',
      hud: opts.hud !== false,
      t0: startBar * BAR,
      dur: bars * BAR,
      tracks: new Map(),
      texts: [],
      counters: [],
      hooks: [],
      enter: opts.enter || 'cut',
      q: (sel) => el.querySelector(sel),
      qa: (sel) => [...el.querySelectorAll(sel)],
      // T('.sel' | el | [els], { y:[60,0], o:[0,1] }, { at, dur, ease }) : temps en battements depuis le début de la scène
      T(target, props, o = {}) {
        const at = sc.t0 + (o.at || 0) * BEAT
        const dur = Math.max(1e-4, (o.dur === undefined ? 0.5 : o.dur) * BEAT)
        const ease = typeof o.ease === 'function' ? o.ease : EASE[o.ease || 'out']
        for (const node of resolve(sc, target)) {
          for (const k in props) addTween(sc.tracks, node, k, { at, dur, ease, from: props[k][0], to: props[k][1] })
        }
      },
      stag(targets, props, o = {}) {
        const list = resolve(sc, targets)
        list.forEach((node, i) => sc.T(node, props, { ...o, at: (o.at || 0) + i * (o.gap === undefined ? 0.12 : o.gap) }))
      },
      type(target, str, atBeat, cps = 22) {
        for (const node of resolve(sc, target)) sc.texts.push({ el: node, str, at: sc.t0 + atBeat * BEAT, cps })
      },
      count(target, from, to, atBeat, durBeats, fmt = (n) => Math.round(n).toString(), ease = 'out') {
        for (const node of resolve(sc, target)) {
          sc.counters.push({ el: node, from, to, at: sc.t0 + atBeat * BEAT, dur: durBeats * BEAT, fmt, ease: EASE[ease] })
        }
      },
      on(fn) { sc.hooks.push(fn) },
      // masque l'élément jusqu'à sa première apparition (une piste démarre à sa valeur « from »)
      hide(target) { sc.T(target, { o: [0, 0] }, { at: 0, dur: 0.001 }) },
      sfx(kind, atBeat) { SFX.push({ t: sc.t0 + atBeat * BEAT, kind }) },
      chars: (sel) => splitText(typeof sel === 'string' ? sc.q(sel) : sel, 'chars'),
      words: (sel) => splitText(typeof sel === 'string' ? sc.q(sel) : sel, 'words'),
    }
    build(sc)
    scenes.push(sc)
    return sc
  }

  // transitions entre scènes : posées après la construction de toutes les scènes
  function wireTransitions() {
    const wipeA = document.getElementById('wipeA')
    const wipeB = document.getElementById('wipeB')
    const flash = document.getElementById('flash')
    scenes.forEach((sc, i) => {
      if (i === 0) return
      const prev = scenes[i - 1]
      const t = sc.t0
      const G = (el, props, at, dur, ease = 'io') => {
        for (const k in props) addTween(globalTracks, el, k, { at, dur: dur * BEAT, ease: EASE[ease], from: props[k][0], to: props[k][1] })
      }
      const kind = sc.enter
      if (kind === 'wipe' || kind === 'wipe-up') {
        const axis = kind === 'wipe' ? 'xp' : 'yp'
        const other = axis === 'xp' ? 'yp' : 'xp'
        for (const el of [wipeA, wipeB]) G(el, { [other]: [0, 0] }, t - 0.6 * BEAT, 0.01, 'lin')
        G(wipeA, { [axis]: [-101, 0] }, t - 0.55 * BEAT, 0.55, 'in')
        G(wipeA, { [axis]: [0, 101] }, t, 0.7, 'out')
        G(wipeB, { [axis]: [-101, 0] }, t - 0.4 * BEAT, 0.4, 'in')
        G(wipeB, { [axis]: [0, 101] }, t + 0.1 * BEAT, 0.7, 'out')
        SFX.push({ t: t - 0.4 * BEAT, kind: 'whoosh' })
      } else if (kind === 'iris') {
        sc.T(sc.el, { cr: [0, 150] }, { at: 0, dur: 1.1, ease: 'expo' })
        SFX.push({ t: t - 0.1, kind: 'whoosh' })
      } else if (kind === 'push') {
        sc.T(sc.el, { xp: [100, 0] }, { at: 0, dur: 0.9, ease: 'expo' })
        prev.T(prev.el, { xp: [0, -28], br: [1, 0.45] }, { at: sc.t0 / BEAT - prev.t0 / BEAT, dur: 0.9, ease: 'expo' })
        SFX.push({ t: t - 0.05, kind: 'whoosh' })
      } else if (kind === 'up') {
        sc.T(sc.el, { yp: [100, 0] }, { at: 0, dur: 0.9, ease: 'expo' })
        SFX.push({ t: t - 0.05, kind: 'whoosh' })
      } else if (kind === 'zoom') {
        sc.T(sc.el, { s: [1.35, 1], o: [0, 1], b: [24, 0] }, { at: 0, dur: 0.8, ease: 'expo' })
        prev.T(prev.el, { s: [1, 0.85] }, { at: sc.t0 / BEAT - prev.t0 / BEAT, dur: 0.8, ease: 'out' })
        SFX.push({ t: t - 0.05, kind: 'whoosh' })
      } else if (kind === 'flash') {
        G(flash, { o: [0, 0] }, 0, 0.001, 'lin')
        G(flash, { o: [1, 0] }, t, 0.9, 'out')
        SFX.push({ t, kind: 'hit' })
      } else {
        SFX.push({ t, kind: 'hit' })
      }
    })
    for (const [el, props] of globalTracks) applyEl(el, props, -1)
  }

  // ---------- HUD, grain, pulsation ----------
  const hudLabel = document.getElementById('hudLabel')
  const hudTime = document.getElementById('hudTime')
  const hudBar = document.getElementById('hudBar')
  const hud = document.getElementById('hud')
  const grain = document.getElementById('grain')
  const gctx = grain.getContext('2d')
  const gimg = gctx.createImageData(grain.width, grain.height)
  function noise(frame) {
    let s = (frame * 2654435761) >>> 0
    const d = gimg.data
    for (let i = 0; i < d.length; i += 4) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5
      const v = (s >>> 0) & 255
      d[i] = d[i + 1] = d[i + 2] = v
      d[i + 3] = 255
    }
    gctx.putImageData(gimg, 0, 0)
  }

  // intensité de la pulsation caméra par mesure (calée sur la musique)
  const PULSE = [[0, 2, 0], [2, 10, 1], [10, 16, 0.8], [16, 24, 0.5], [24, 30, 0.9], [30, 38, 1], [38, 40, 0.3], [40, 52, 1], [52, 59, 1.2], [59, 65, 0.4], [65, 72, 1]]
  function pulseAt(t) {
    const bar = t / BAR
    let amp = 0
    for (const [a, b, v] of PULSE) if (bar >= a && bar < b) amp = v
    const ph = (t % BEAT) / BEAT
    return amp * Math.exp(-ph * 6.5)
  }

  // Titres des scènes à deux colonnes : jamais de retour à la ligne (il chevaucherait le sous-titre), et jamais plus larges que
  // la colonne de texte (la fenêtre commence à droite). Un titre trop large est réduit ; la mesure se fait une fois la scène visible.
  const FIT = '.cl-title,.sh-title,.bk-title,.nw-title'
  const FIT_WIDTH = 670
  function fitTitles(root) {
    for (const el of root.querySelectorAll(FIT)) {
      el.style.whiteSpace = 'nowrap'
      el.style.width = 'auto'
      el.style.fontSize = ''
      const base = parseFloat(getComputedStyle(el).fontSize)
      let widest = 0
      for (const line of el.children) {
        const range = document.createRange()
        range.selectNodeContents(line)
        widest = Math.max(widest, range.getBoundingClientRect().width)
      }
      if (widest > FIT_WIDTH) el.style.fontSize = `${Math.floor(base * FIT_WIDTH / widest)}px`
    }
  }
  document.fonts.ready.then(() => scenes.forEach((sc) => { sc.fitted = false }))

  const fade = document.getElementById('fade')
  let lastFrame = -1

  function seek(t) {
    const frame = Math.round(t * FPS)
    let current = scenes[0]
    for (const sc of scenes) {
      const visible = t >= sc.t0 && t < sc.t0 + sc.dur + TAIL
      sc.el.style.display = visible ? 'block' : 'none'
      if (t >= sc.t0) current = sc
      if (!visible) continue
      if (!sc.fitted) { sc.fitted = true; fitTitles(sc.el) }
      for (const [el, props] of sc.tracks) applyEl(el, props, t)
      for (const tx of sc.texts) {
        const n = clamp(Math.floor((t - tx.at) * tx.cps), 0, tx.str.length)
        if (tx.el.dataset.n !== String(n)) { tx.el.textContent = tx.str.slice(0, n); tx.el.dataset.n = n }
        const typing = t >= tx.at && n < tx.str.length
        tx.el.style.setProperty('--caret', typing || (t >= tx.at && Math.floor(t * 2) % 2 === 0 && tx.el.classList.contains('keep')) ? 1 : 0)
      }
      for (const c of sc.counters) {
        const p = clamp((t - c.at) / c.dur)
        c.el.textContent = c.fmt(lerp(c.from, c.to, c.ease(p)))
      }
      for (const fn of sc.hooks) fn(t - sc.t0, t)
    }
    for (const [el, props] of globalTracks) applyEl(el, props, t)

    // pulsation : léger zoom caméra et variable --kick utilisable par les décors
    const k = pulseAt(t)
    document.documentElement.style.setProperty('--kick', k.toFixed(3))
    cam.style.transform = `scale(${1 + 0.006 * k})`

    // HUD
    hud.dataset.theme = current.theme
    hud.style.opacity = current.hud ? 1 : 0
    const local = t - current.t0
    const p = EASE.out(clamp(local / (BEAT * 0.8)))
    hudLabel.textContent = current.label
    hudLabel.style.transform = `translateY(${(1 - p) * 14}px)`
    hudLabel.style.opacity = p
    const s = Math.floor(clamp(t, 0, DUR))
    hudTime.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    hudBar.style.setProperty('--p', clamp(t / DUR))

    // fondu final
    fade.style.opacity = clamp((t - (DUR - 1.4)) / 1.2)

    if (frame !== lastFrame) { noise(frame); lastFrame = frame }
  }

  window.DEPLAY = { FPS, BPM, BEAT, BAR, DUR, TOTAL_BARS, EASE, scene, seek, wireTransitions, SFX, clamp, lerp }
})()
