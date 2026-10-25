/* Scènes 1 à 4 : accroche, constat, thèse, flux.
   Les temps sont en battements depuis le début de chaque scène (1 mesure = 4 battements = 2 s). */
const D = window.DEPLAY
const LANG = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'fr'
document.documentElement.lang = LANG
const t = (k) => window.COPY[LANG][k]

const svg = (body, o = '') => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${o}>${body}</svg>`
const ICON = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="3"'),
  cross: svg('<path d="M6 6l12 12M18 6L6 18"/>', 'stroke-width="3"'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  branch: svg('<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 7.2v9.6M18 11.2c0 4-6 3-11 6"/>'),
  folder: svg('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2.5h6.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>'),
  terminal: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>'),
  file: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  cube: svg('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5L12 12l8-4.5M12 12v9"/>'),
  cpu: svg('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
  bolt: svg('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
}
const LOGO = (size, cls = '', fill = 'url(#dg)') => `<svg class="logo ${cls}" width="${size}" height="${size * 1.05}" viewBox="12 26 103 108" fill="none"><path class="lg-a" d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="${fill}"/><path class="lg-b" d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="${fill}" opacity="0.92"/><path class="lg-c" d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="${fill}"/></svg>`
window.ICON = ICON
window.LOGO = LOGO
window.t = t

// petite aide : secousse courte de l'élément (x), posée à un battement donné
function shake(sc, target, at, amp = 14) {
  const seq = [amp, -amp * 0.8, amp * 0.5, -amp * 0.25, 0]
  let prev = 0
  seq.forEach((v, i) => {
    sc.T(target, { x: [prev, v] }, { at: at + i * 0.07, dur: 0.07, ease: 'lin' })
    prev = v
  })
}
// impact vertical : l'élément s'enfonce puis revient
function thud(sc, target, at, amp = 10) {
  sc.T(target, { y: [0, amp] }, { at, dur: 0.06, ease: 'lin' })
  sc.T(target, { y: [amp, 0] }, { at: at + 0.06, dur: 0.35, ease: 'out' })
}

/* ───────────── 0. Accroche ───────────── */
D.scene('hook', 0, 2, (sc) => {
  sc.el.innerHTML = `
    <div class="dots"></div>
    <div class="hk-term" id="hkTerm">
      <div class="hk-line"><span class="hk-path">~/projet</span><span class="hk-dollar">$</span><span class="typing keep" id="hkCmd"></span></div>
      <div class="hk-ok" id="hkOk"><span class="ico">${ICON.check}</span>${t('h.ok')}</div>
    </div>
    <div class="hk-big" id="hkBig">
      <div class="hk-l1">${t('h.l1')}</div>
      <div class="hk-l2"><span class="hk-l2a">${t('h.l2a')}</span> <span class="hk-bad" id="hkBad"><span class="hk-bad-t">${t('h.l2b')}</span></span></div>
    </div>`
  sc.type('#hkCmd', 'git push origin main', 0.6, 16)
  sc.T('#hkOk', { o: [0, 1], y: [12, 0] }, { at: 3.4, dur: 0.4 })
  sc.sfx('tick', 3.4)

  sc.T('#hkTerm', { y: [0, -330], o: [1, 0.2], s: [1, 0.7] }, { at: 4, dur: 1, ease: 'expo' })
  const l1 = sc.words('.hk-l1')
  sc.stag(l1, { y: [90, 0], o: [0, 1], b: [16, 0] }, { at: 4, dur: 0.7, gap: 0.25, ease: 'expo' })
  const l2a = sc.words('.hk-l2a')
  sc.stag(l2a, { y: [90, 0], o: [0, 1], b: [16, 0] }, { at: 5.7, dur: 0.6, gap: 0.2, ease: 'expo' })
  const l2b = sc.words('.hk-bad-t')
  sc.stag(l2b, { y: [90, 0], o: [0, 1], b: [16, 0] }, { at: 6.5, dur: 0.6, gap: 0.2, ease: 'expo' })
  sc.T('#hkBad', { w: [0, 100] }, { at: 7.2, dur: 0.3, ease: 'out' })
  shake(sc, '#hkBig', 7.2, 16)
  ;[4, 5.7, 6.5, 7.2].forEach((b) => sc.sfx('hit', b))
}, { hud: false })

/* ───────────── 1. Constat : la friction ───────────── */
D.scene('friction', 2, 4, (sc) => {
  const words = t('f.words')
  const pos = [[150, 190, -5], [790, 130, 3], [1330, 220, -3], [1400, 590, 4], [880, 780, -3], [200, 650, 3], [60, 420, -2], [1150, 860, 5]]
  const colors = ['#ff5a3c', '#f59e0b', '#ef4444', '#22d3ee', '#f59e0b', '#ff5a3c', '#8db4ff', '#ef4444']
  sc.el.innerHTML = `
    <div class="fr-glow"></div>
    <div class="fr-wrap" id="frWrap">
      ${words.map((w, i) => `<div class="fr-card" id="frc${i}" style="left:${pos[i][0]}px;top:${pos[i][1]}px"><i style="background:${colors[i]}"></i><span>${w}</span></div>`).join('')}
    </div>
    <div class="fr-scrim" id="frScrim"></div>
    <div class="fr-text"><div id="frL1">${t('f.l1')}</div><div id="frL2">${t('f.l2')}</div><div id="frL3">${t('f.l3')}</div></div>
    <div class="fr-folder" id="frFolder">
      <svg viewBox="0 0 320 250" width="400"><path d="M20 44a22 22 0 0 1 22-22h74l30 32h132a22 22 0 0 1 22 22v140a22 22 0 0 1-22 22H42a22 22 0 0 1-22-22z" fill="url(#dgf)" opacity=".5"/><path d="M20 96a22 22 0 0 1 22-22h236a22 22 0 0 1 22 22v104a22 22 0 0 1-22 22H42a22 22 0 0 1-22-22z" fill="url(#dgf)"/></svg>
      <div class="fr-flabel">mon-projet/</div>
    </div>
    <div class="fr-final" id="frFinal">${t('f.l4')}</div>`

  words.forEach((_, i) => {
    const [, , r0] = pos[i]
    sc.T(`#frc${i}`, { s: [0.35, 1], r: [r0 - 16, r0], o: [0, 1] }, { at: i, dur: 0.55, ease: 'back' })
    thud(sc, '#frWrap', i, 9)
    sc.sfx('hit', i)
    // chute, en cascade
    const dir = i % 2 ? 1 : -1
    sc.T(`#frc${i}`, { y: [0, 1400], r: [r0, r0 + dir * 38] }, { at: 12 + i * 0.09, dur: 0.9, ease: 'in' })
  })
  sc.T('#frScrim', { o: [0, 0.92] }, { at: 7.8, dur: 0.4 })
  ;[['#frL1', 8], ['#frL2', 9], ['#frL3', 10]].forEach(([sel, at]) => {
    sc.T(sel, { s: [1.6, 1], o: [0, 1], b: [22, 0] }, { at, dur: 0.5, ease: 'expo' })
    sc.sfx('hit', at)
    sc.T(sel, { o: [1, 0] }, { at: 12, dur: 0.3, ease: 'lin' })
  })
  sc.T('#frScrim', { o: [0.92, 0] }, { at: 12.4, dur: 1.2, ease: 'lin' })
  sc.T('#frFolder', { s: [0, 1], r: [-12, 0] }, { at: 13, dur: 1.2, ease: 'elastic' })
  sc.sfx('hit', 13)
  sc.T('#frFolder', { y: [0, -14] }, { at: 14.4, dur: 1.6, ease: 'io' })
  sc.T('#frFinal', { y: [34, 0], o: [0, 1] }, { at: 13.7, dur: 0.6, ease: 'expo' })
}, { label: t('lb.problem'), enter: 'cut' })

/* ───────────── 2. Thèse + logo ───────────── */
D.scene('thesis', 6, 4, (sc) => {
  sc.el.innerHTML = `
    <div class="th-a">
      <div class="th-orb o1"></div><div class="th-orb o2"></div>
      <div class="th-tag" id="thTag"><i></i>${t('th.tag')}</div>
      <div class="th-lines">
        <div class="th-l" id="thL1">${t('th.l1')}</div>
        <div class="th-l" id="thL2">${t('th.l2')}</div>
        <div class="th-l"><span class="th-pill"><b class="th-pill-bg" id="thPillBg"></b><span class="th-pill-t" id="thPillT">${t('th.l3')}</span></span></div>
      </div>
      <div class="th-sub" id="thSub">${t('th.sub')}</div>
    </div>
    <div class="th-b iris" id="thB">
      <div class="th-glow"></div>
      <div class="th-brand">
        <div class="th-logo" id="thLogo">${LOGO(250)}</div>
        <div class="th-word" id="thWord">Deplay</div>
        <div class="th-tagline" id="thTagline">${t('th.tagline')}</div>
        <div class="th-chips">
          <span class="chip" id="thC1">${ICON.globe}${t('th.c1')}</span>
          <span class="chip" id="thC2">${ICON.cube}${t('th.c2')}</span>
          <span class="chip" id="thC3">${ICON.terminal}${t('th.c3')}</span>
        </div>
      </div>
    </div>`

  sc.T('#thTag', { o: [0, 1], x: [-40, 0] }, { at: 0.2, dur: 0.6 })
  ;[['#thL1', 0.5], ['#thL2', 1.6], ['#thL3', 2.7]].forEach(([sel, at]) => {
    const el = sel === '#thL3' ? '#thPillT' : sel
    const parts = sc.words(el)
    sc.stag(parts, { y: [130, 0], o: [0, 1], b: [18, 0] }, { at, dur: 0.7, gap: 0.14, ease: 'expo' })
    sc.sfx('hit', at)
  })
  sc.T('#thPillBg', { sx: [0, 1] }, { at: 3.4, dur: 0.5, ease: 'expo' })
  sc.T('#thPillT', { c: [0, 1] }, { at: 3.5, dur: 0.25, ease: 'lin' })
  sc.T('#thSub', { o: [0, 1], y: [24, 0] }, { at: 4.8, dur: 0.6 })
  sc.T('.th-orb.o1', { s: [0.6, 1.1], o: [0, 1] }, { at: 0, dur: 6, ease: 'out' })
  sc.T('.th-orb.o2', { s: [0.4, 1], o: [0, 1] }, { at: 1, dur: 6, ease: 'out' })

  // iris vers le logo
  sc.T('#thB', { cr: [0, 150] }, { at: 7.6, dur: 1.2, ease: 'expo' })
  sc.sfx('whoosh', 7.5)
  sc.T('.lg-a', { x: [-420, 0], y: [-260, 0], r: [-50, 0], o: [0, 1] }, { at: 8.5, dur: 1, ease: 'expo' })
  sc.T('.lg-b', { x: [-420, 0], y: [320, 0], r: [40, 0], o: [0, 0.92] }, { at: 8.7, dur: 1, ease: 'expo' })
  sc.T('.lg-c', { x: [520, 0], s: [0.3, 1], o: [0, 1] }, { at: 8.9, dur: 1, ease: 'expo' })
  sc.sfx('hit', 9.4)
  sc.T('#thLogo', { s: [1, 1.07] }, { at: 9.5, dur: 0.3, ease: 'out' })
  sc.T('#thLogo', { s: [1.07, 1] }, { at: 9.8, dur: 0.8, ease: 'out' })
  const chars = sc.chars('#thWord')
  sc.stag(chars, { y: [170, 0], o: [0, 1], b: [14, 0] }, { at: 10, dur: 0.7, gap: 0.08, ease: 'expo' })
  sc.sfx('hit', 10)
  sc.T('#thTagline', { o: [0, 1], y: [24, 0] }, { at: 11.4, dur: 0.6 })
  sc.stag(['#thC1', '#thC2', '#thC3'], { s: [0.4, 1], o: [0, 1] }, { at: 12.6, dur: 0.5, gap: 0.3, ease: 'back' })
  ;[12.6, 12.9, 13.2].forEach((b) => sc.sfx('tick', b))
}, { label: t('lb.thesis'), enter: 'wipe' })

/* ───────────── 3. Le flux : importer, construire, publier ───────────── */
D.scene('flow', 10, 6, (sc) => {
  const chips = t('fl.1c')
  const lefts = [130, 710, 1290]
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    <div class="fl-title"><span id="flT1">${t('fl.t1')}</span> <span id="flT2" class="grad">${t('fl.t2')}</span></div>
    ${[0, 1, 2].map((i) => `<div class="fl-line" id="flLine${i}" style="left:${lefts[i] + 500}px"></div><div class="fl-dot" id="flDot${i}" style="left:${lefts[i] + 500}px"></div>`).slice(0, 2).join('')}
    <div class="fcard" id="fc1" style="left:${lefts[0]}px">
      <div class="fc-head"><span class="fc-num">01</span><span class="fc-ico">${ICON.branch}</span></div>
      <div class="fc-vis"><div class="fc-chips">${chips.map((c, i) => `<span class="fcc" id="fcc${i}">${[ICON.branch, ICON.folder, ICON.terminal][i]}${c}</span>`).join('')}</div></div>
      <h3>${t('fl.1')}</h3><p>${t('fl.1d')}</p>
    </div>
    <div class="fcard" id="fc2" style="left:${lefts[1]}px">
      <div class="fc-head"><span class="fc-num">02</span><span class="fc-ico">${ICON.cube}</span></div>
      <div class="fc-vis"><div class="fc-box">
        <div class="fc-lock">${ICON.lock}</div>
        <div class="fc-gauge"><em>CPU</em><b><i id="gCpu"></i></b><u>2 vCPU</u></div>
        <div class="fc-gauge"><em>RAM</em><b><i id="gRam"></i></b><u>2 ${LANG === 'fr' ? 'Go' : 'GB'}</u></div>
      </div></div>
      <h3>${t('fl.2')}</h3><p>${t('fl.2d')}</p>
    </div>
    <div class="fcard" id="fc3" style="left:${lefts[2]}px">
      <div class="fc-head"><span class="fc-num">03</span><span class="fc-ico">${ICON.globe}</span></div>
      <div class="fc-vis"><div class="fc-browser">
        <div class="fb-bar"><i></i><i></i><i></i><div class="fb-url"><span class="fb-lock">${ICON.lock}</span><span class="typing" id="fbUrl"></span></div></div>
        <div class="fb-body"><div class="fb-h"></div><div class="fb-p"></div><div class="fb-p s"></div><div class="fb-badge" id="fbBadge"><i></i>${t('fl.live')}</div></div>
      </div></div>
      <h3>${t('fl.3')}</h3><p>${t('fl.3d')}</p>
    </div>
    <div class="fl-foot" id="flFoot">${t('fl.foot')}</div>`

  sc.stag(sc.words('#flT1'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#flT2'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 2, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 2)

  const enter = (id, at) => {
    sc.T(id, { y: [150, 0], o: [0, 1], s: [0.92, 1], act: [0, 1] }, { at, dur: 1, ease: 'expo' })
    sc.sfx('hit', at)
  }
  const dim = (id, at) => sc.T(id, { o: [1, 0.5], act: [1, 0] }, { at, dur: 0.6, ease: 'out' })
  const all = (id, at) => sc.T(id, { o: [0.5, 1], act: [0, 1] }, { at, dur: 0.5, ease: 'out' })

  enter('#fc1', 4)
  sc.stag(['#fcc0', '#fcc1', '#fcc2'], { s: [0.5, 1], o: [0, 1] }, { at: 5.2, dur: 0.5, gap: 0.45, ease: 'back' })
  ;[5.2, 5.65, 6.1].forEach((b) => sc.sfx('tick', b))
  // liaison 1 → 2
  sc.T('#flLine0', { sx: [0, 1] }, { at: 8, dur: 1.6, ease: 'io' })
  sc.hide('#flDot0'); sc.hide('#flDot1')
  sc.T('#flDot0', { x: [0, 80], o: [1, 1] }, { at: 8, dur: 1.6, ease: 'io' })
  sc.T('#flDot0', { o: [1, 0] }, { at: 9.6, dur: 0.3, ease: 'lin' })
  dim('#fc1', 10)
  enter('#fc2', 10)
  sc.T('#gCpu', { g: [0, 100] }, { at: 11, dur: 2, ease: 'io' })
  sc.T('#gRam', { g: [0, 100] }, { at: 11.5, dur: 2, ease: 'io' })
  // liaison 2 → 3
  sc.T('#flLine1', { sx: [0, 1] }, { at: 14, dur: 1.6, ease: 'io' })
  sc.T('#flDot1', { x: [0, 80], o: [1, 1] }, { at: 14, dur: 1.6, ease: 'io' })
  sc.T('#flDot1', { o: [1, 0] }, { at: 15.6, dur: 0.3, ease: 'lin' })
  dim('#fc2', 16)
  enter('#fc3', 16)
  sc.type('#fbUrl', 'portfolio.fabrich.site', 17, 13)
  sc.T('#fbBadge', { s: [0, 1], o: [0, 1] }, { at: 20.4, dur: 0.6, ease: 'elastic' })
  sc.sfx('hit', 20.4)
  // vue d'ensemble
  all('#fc1', 21); all('#fc2', 21)
  sc.T('#flFoot', { o: [0, 1], y: [30, 0] }, { at: 21.4, dur: 0.6, ease: 'expo' })
}, { label: t('lb.flow'), enter: 'iris' })
