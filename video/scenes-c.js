/* Scènes 7 à 13 : les quatre arguments, l'architecture, les preuves, le périmètre, la conclusion. */

/* ───────────── 6. Arguments ───────────── */
function pillar(name, startBar, num, opts, visual, motion) {
  const theme = opts.theme || 'dark'
  D.scene(name, startBar, 2, (sc) => {
    sc.el.innerHTML = `
      <div class="pl-bg ${opts.bg || ''}"></div>
      <div class="pl-left">
        <div class="pl-num" id="plNum">${num}</div>
        <h2 class="pl-title" id="plT">${opts.title}</h2>
        <p class="pl-desc" id="plD">${opts.desc}</p>
        ${opts.extra || ''}
      </div>
      <div class="pl-right">${visual}</div>`
    sc.T('#plNum', { x: [-60, 0], o: [0, 1] }, { at: 0, dur: 0.7, ease: 'expo' })
    sc.stag(sc.words('#plT'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 0.25, dur: 0.7, gap: 0.2, ease: 'expo' })
    sc.T('#plD', { y: [26, 0], o: [0, 1] }, { at: 1.1, dur: 0.6, ease: 'expo' })
    sc.sfx('hit', 0.25)
    motion(sc)
  }, { label: t('lb.args'), theme, enter: opts.enter || 'push' })
}

pillar('p-isolation', 30, '01', {
  title: t('p1.t'),
  desc: t('p1.d'),
  enter: 'zoom',
  extra: `<ul class="pl-specs">${t('p1.s').map((s, i) => `<li id="spec${i}"><span class="ico">${ICON.check}</span>${s}</li>`).join('')}</ul>`,
}, `<div class="cgrid">${Array.from({ length: 12 }, (_, i) => `<div class="cc ${i === 5 ? 'on' : ''}" id="cc${i}"><span class="cc-cube">${ICON.cube}</span><span class="cc-lock">${ICON.lock}</span>${i === 5 ? '<i class="cc-ring"></i><em>build</em>' : ''}</div>`).join('')}</div>`, (sc) => {
  sc.stag(Array.from({ length: 12 }, (_, i) => `#cc${i}`), { s: [0.5, 1], o: [0, 1], y: [30, 0] }, { at: 0.6, dur: 0.5, gap: 0.14, ease: 'back' })
  sc.T('.cc-ring', { r: [0, 360] }, { at: 0, dur: 8, ease: 'lin' })
  sc.T('#cc5', { s: [1, 1.08], act: [0, 1] }, { at: 3, dur: 0.4, ease: 'back' })
  sc.sfx('hit', 3)
  sc.stag(['#spec0', '#spec1', '#spec2'], { x: [-30, 0], o: [0, 1] }, { at: 3.2, dur: 0.5, gap: 1.2, ease: 'expo' })
  ;[3.2, 4.4, 5.6].forEach((b) => sc.sfx('tick', b))
})

pillar('p-zero', 32, '02', {
  title: t('p2.t'),
  desc: t('p2.d'),
  theme: 'light',
}, `<div class="zcard">
      <div class="scan" id="scan"></div>
      <div class="ztree">${['package.json', 'nuxt.config.ts', 'app.vue', 'pages/', 'public/'].map((f, i) => `<div class="zf ${i === 0 ? 'hit' : ''}" id="zf${i}">${i > 2 ? ICON.folder : ICON.file}<span>${f}</span></div>`).join('')}</div>
      <div class="zbadge" id="zbadge"><i></i>${t('p2.badge')}</div>
      <div class="zflds">
        <div class="zfl" id="zfl0"><label>Install</label><code>npm install</code></div>
        <div class="zfl" id="zfl1"><label>Build</label><code>npx nuxt generate</code></div>
        <div class="zfl" id="zfl2"><label>Output</label><code>.output/public</code></div>
      </div>
    </div>`, (sc) => {
  sc.T('.zcard', { x: [120, 0], o: [0, 1] }, { at: 0.2, dur: 0.9, ease: 'expo' })
  sc.stag(Array.from({ length: 5 }, (_, i) => `#zf${i}`), { x: [30, 0], o: [0, 1] }, { at: 0.9, dur: 0.4, gap: 0.2, ease: 'out' })
  sc.hide('#scan')
  sc.T('#scan', { y: [0, 330], o: [1, 1] }, { at: 1.8, dur: 1.6, ease: 'io' })
  sc.T('#scan', { o: [1, 0] }, { at: 3.4, dur: 0.3, ease: 'lin' })
  sc.T('#zf0', { hl: [0, 1] }, { at: 2.6, dur: 0.3 })
  sc.T('#zbadge', { s: [0, 1], o: [0, 1] }, { at: 3.4, dur: 0.6, ease: 'elastic' })
  sc.sfx('hit', 3.4)
  sc.stag(['#zfl0', '#zfl1', '#zfl2'], { y: [24, 0], o: [0, 1] }, { at: 4.4, dur: 0.5, gap: 0.5, ease: 'expo' })
  ;[4.4, 4.9, 5.4].forEach((b) => sc.sfx('tick', b))
})

pillar('p-services', 34, '03', {
  title: t('p3.t'),
  desc: t('p3.d'),
}, `<div class="scards">
      <div class="sv" id="sv0"><span class="sv-i">${ICON.globe}</span><div><h4>${t('p3.a')}</h4><p>nom.fabrich.site</p></div><span class="sv-t ok">Live</span></div>
      <div class="sv" id="sv1"><span class="sv-i">${ICON.cube}</span><div><h4>${t('p3.b')}</h4><p>Node.js · Python</p></div><span class="sv-t ok">Live</span></div>
      <div class="sv ghost" id="sv2"><span class="sv-i">${ICON.cube}</span><div><h4>${t('p3.c')}</h4><p>Docker</p></div><span class="sv-t">${t('p3.soon')}</span></div>
    </div>`, (sc) => {
  sc.stag(['#sv0', '#sv1', '#sv2'], { x: [160, 0], o: [0, 1] }, { at: 0.6, dur: 0.8, gap: 0.9, ease: 'expo' })
  ;[0.6, 1.5, 2.4].forEach((b) => sc.sfx('hit', b))
  sc.T('#sv1 .sv-t', { s: [1, 1.15] }, { at: 3.4, dur: 0.15, ease: 'out' })
  sc.T('#sv1 .sv-t', { s: [1.15, 1] }, { at: 3.55, dur: 0.4, ease: 'out' })
  sc.T('#sv2', { x: [0, 0], o: [1, 1], pulse: [0, 1] }, { at: 4, dur: 4, ease: 'lin' })
})

pillar('p-visible', 36, '04', {
  title: t('p4.t'),
  desc: t('p4.d'),
  bg: 'blue',
  enter: 'wipe',
}, `<div class="vdash">
      <div class="vp logs"><h5>${t('p4.l')}</h5>${['Cloning you/portfolio (main)', '$ npm install', '$ npx nuxt generate', 'Published static site', 'Live'].map((l, i) => `<div class="vl ${i === 4 ? 'ok' : ''}" id="vl${i}">${l}</div>`).join('')}</div>
      <div class="vp usage"><h5>${t('p4.u')}</h5>
        <div class="ub"><span>Storage</span><b><i id="ub0"></i></b></div>
        <div class="ub"><span>Traffic</span><b><i id="ub1"></i></b></div></div>
      <div class="vp envs"><h5>${t('p4.e')}</h5>
        ${['API_URL', 'NODE_ENV', 'SECRET'].map((k, i) => `<div class="ve" id="ve${i}"><code>${k}</code><span>••••••••</span></div>`).join('')}</div>
    </div>`, (sc) => {
  sc.T('.vdash', { y: [120, 0], o: [0, 1], s: [0.94, 1] }, { at: 0.3, dur: 1, ease: 'expo' })
  sc.stag(Array.from({ length: 5 }, (_, i) => `#vl${i}`), { x: [-20, 0], o: [0, 1] }, { at: 1.2, dur: 0.3, gap: 0.45, ease: 'out' })
  sc.T('#ub0', { p: [0, 22] }, { at: 2.4, dur: 1.4, ease: 'expo' })
  sc.T('#ub1', { p: [0, 48] }, { at: 2.7, dur: 1.4, ease: 'expo' })
  sc.stag(['#ve0', '#ve1', '#ve2'], { x: [30, 0], o: [0, 1] }, { at: 3.6, dur: 0.4, gap: 0.4, ease: 'out' })
  ;[1.2, 1.65, 2.1, 2.55, 3].forEach((b) => sc.sfx('tick', b))
})

/* ───────────── 7. Architecture ───────────── */
D.scene('arch', 38, 3, (sc) => {
  const names = t('a.n')
  const kinds = t('a.k')
  const pos = [[140, 380], [590, 380], [1040, 380], [1490, 380], [1490, 690], [1040, 690], [590, 690]]
  const nodeCls = ['', '', 'db', 'wk', 'ct', '', 'site']
  const links = [
    'M480 455H590', 'M930 455H1040', 'M1490 455H1380', 'M1660 530V690', 'M1490 765H1380', 'M1040 765H930',
  ]
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    <div class="ar-title" id="arT">${t('a.t')}</div>
    <svg class="ar-links" viewBox="0 0 1920 1080">
      <defs><marker id="arw" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#8db4ff" stroke-width="2" stroke-linecap="round"/></marker></defs>
      ${links.map((d, i) => `<path id="ak${i}" d="${d}" pathLength="1" marker-end="url(#arw)"/>`).join('')}
    </svg>
    ${pos.map(([x, y], i) => `<div class="an ${nodeCls[i]}" id="an${i}" style="left:${x}px;top:${y}px"><em>${kinds[i]}</em><b>${names[i]}</b></div>`).join('')}
    <div class="ar-pkt" id="pkt"></div>
    <div class="ar-sub" id="arS">${t('a.sub')}</div>`
  sc.stag(sc.words('#arT'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0)
  pos.forEach((_, i) => {
    const at = 1 + i * 0.75
    sc.T(`#an${i}`, { s: [0.7, 1], o: [0, 1], y: [30, 0] }, { at, dur: 0.6, ease: 'back' })
    sc.sfx('tick', at)
    if (i > 0) sc.T(`#ak${i - 1}`, { d: [1, 0], o: [0, 1] }, { at: at - 0.35, dur: 0.5, ease: 'out' })
  })
  sc.T('#arS', { o: [0, 1], y: [20, 0] }, { at: 6.4, dur: 0.6, ease: 'expo' })
  // un paquet suit le chemin d'un déploiement : navigateur → app → base → worker → conteneur → nginx → site
  const way = [[310, 455], [760, 455], [1210, 455], [1660, 455], [1660, 765], [1210, 765], [760, 765]]
  const seg = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1]))
  const total = seg.reduce((a, b) => a + b, 0)
  sc.on((local) => {
    const p = D.clamp((local - 7.4 * D.BEAT) / (3.8 * D.BEAT))
    const e = D.EASE.io(p)
    let d = e * total
    let i = 0
    while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++ }
    const f = d / seg[i]
    const x = way[i][0] + (way[i + 1][0] - way[i][0]) * f
    const y = way[i][1] + (way[i + 1][1] - way[i][1]) * f
    const pk = sc.q('#pkt')
    pk.style.transform = `translate(${x - 14}px,${y - 14}px)`
    pk.style.opacity = p > 0 && p < 1 ? 1 : 0
  })
}, { label: t('lb.arch'), enter: 'up' })

/* ───────────── 8. Preuves : des limites affichées ───────────── */
D.scene('proof', 41, 6, (sc) => {
  const tiles = t('pr.tiles')
  sc.el.innerHTML = `
    <div class="grid-bg dim"></div>
    <div class="pr-title"><div id="prT1">${t('pr.t1')}</div><div id="prT2" class="grad">${t('pr.t2')}</div></div>
    ${tiles.map((tl, i) => `<div class="tile" id="tile${i}" style="left:${130 + (i % 3) * 580}px;top:${i < 3 ? 420 : 715}px">
      <div class="tn"><span class="num" id="num${i}">${tl.n}</span>${tl.u ? `<span class="tu">${tl.u}</span>` : ''}</div>
      <div class="td">${tl.d}</div></div>`).join('')}
    <div class="pr-src" id="prSrc">${ICON.file}${t('pr.src')}</div>`
  sc.stag(sc.words('#prT1'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#prT2'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 1.4, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 1.4)
  tiles.forEach((tl, i) => {
    const at = 3.5 + i * 2.5 * 0.8
    sc.T(`#tile${i}`, { s: [0.6, 1], o: [0, 1], y: [60, 0] }, { at, dur: 0.7, ease: 'back' })
    sc.sfx('hit', at)
    const m = /^(\d+)(.*)$/.exec(tl.n)
    if (m) sc.count(`#num${i}`, 0, parseInt(m[1], 10), at, 1.4, (n) => Math.round(n) + m[2], 'out')
  })
  sc.T('#prSrc', { o: [0, 1], y: [20, 0] }, { at: 20, dur: 0.6, ease: 'expo' })
}, { label: t('lb.proof'), enter: 'zoom' })

/* ───────────── 9. Périmètre ───────────── */
D.scene('scope', 47, 6, (sc) => {
  const yes = t('ho.is')
  const no = t('ho.not')
  sc.el.innerHTML = `
    <div class="sc-title"><div id="scT1">${t('ho.t1')}</div><div id="scT2" class="muted">${t('ho.t2')}</div></div>
    <div class="sc-col yes"><h5>${t('ho.h1')}</h5>${yes.map((s, i) => `<div class="sc-it" id="sy${i}"><span class="ic ok">${ICON.check}</span>${s}</div>`).join('')}</div>
    <div class="sc-col no"><h5>${t('ho.h2')}</h5>${no.map((s, i) => `<div class="sc-it" id="sn${i}"><span class="ic bad">${ICON.cross}</span>${s}</div>`).join('')}
      <div class="sc-soon" id="scSoon"><span class="dot"></span>${t('ho.soon')}</div></div>`
  sc.stag(sc.words('#scT1'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#scT2'), { y: [110, 0], o: [0, 1], b: [14, 0] }, { at: 1.4, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 1.4)
  sc.T('.sc-col.yes', { o: [0, 1] }, { at: 3.2, dur: 0.4 })
  sc.T('.sc-col.no', { o: [0, 1] }, { at: 3.2, dur: 0.4 })
  yes.forEach((_, i) => {
    sc.T(`#sy${i}`, { x: [-70, 0], o: [0, 1] }, { at: 3.5 + i * 1.2, dur: 0.6, ease: 'expo' })
    sc.sfx('tick', 3.5 + i * 1.2)
  })
  no.forEach((_, i) => {
    sc.T(`#sn${i}`, { x: [70, 0], o: [0, 1] }, { at: 4.4 + i * 2.2, dur: 0.6, ease: 'expo' })
    sc.sfx('tick', 4.4 + i * 2.2)
  })
  sc.T('#scSoon', { s: [0.5, 1], o: [0, 1] }, { at: 14, dur: 0.7, ease: 'back' })
  sc.sfx('hit', 14)
}, { label: t('lb.scope'), theme: 'light', enter: 'wipe-up' })

/* ───────────── 10. Conclusion ───────────── */
D.scene('end', 53, 7, (sc) => {
  sc.el.innerHTML = `
    <div class="en-a">
      <div class="dots"></div>
      <div class="en-lines" id="enLines">
        <div class="en-l" id="enL1">${t('z.1')}</div>
        <div class="en-l" id="enL2">${t('z.2')}</div>
        <div class="en-l" id="enL3">${t('z.3')}</div>
      </div>
      <div class="en-stamp" id="enStamp"><div class="st-ring"><b>${t('z.cqfd')}</b></div><span>${t('z.cqfdsub')}</span></div>
    </div>
    <div class="en-b iris" id="enB">
      <div class="th-glow"></div>
      <div class="en-brand">
        <div class="th-logo" id="enLogo">${LOGO(190)}</div>
        <div class="en-cta" id="enCta">${t('z.cta')}</div>
        <div class="en-links">
          <span class="en-url" id="enUrl">${ICON.globe}deplay.fabrich.site</span>
          <span class="en-cmd" id="enCmd"><i>$</i> npx deplay-cli deploy</span>
        </div>
        <div class="en-thanks" id="enThanks">${t('z.thanks')}</div>
      </div>
    </div>`
  ;[['#enL1', 0], ['#enL2', 2], ['#enL3', 4]].forEach(([sel, at]) => {
    const parts = sc.words(sel)
    sc.stag(parts, { y: [150, 0], o: [0, 1], b: [20, 0] }, { at, dur: 0.7, gap: 0.2, ease: 'expo' })
    sc.sfx('hit', at)
    thud(sc, sel, at + 0.25, 8)
  })
  // tampon CQFD
  sc.T('#enLines', { o: [1, 0.18], b: [0, 6] }, { at: 6.6, dur: 0.4 })
  sc.T('#enStamp', { s: [3.2, 1], o: [0, 1], r: [-22, -9] }, { at: 7, dur: 0.45, ease: 'bounce' })
  sc.sfx('hit', 7.35); sc.sfx('hit', 7.35)
  shake(sc, '#enStamp', 7.35, 18)
  // iris vers le logo
  sc.T('#enB', { cr: [0, 150] }, { at: 11, dur: 1.2, ease: 'expo' })
  sc.sfx('whoosh', 10.9)
  sc.T('.lg-a', { x: [-420, 0], y: [-260, 0], r: [-50, 0], o: [0, 1] }, { at: 11.8, dur: 1, ease: 'expo' })
  sc.T('.lg-b', { x: [-420, 0], y: [320, 0], r: [40, 0], o: [0, 0.92] }, { at: 12, dur: 1, ease: 'expo' })
  sc.T('.lg-c', { x: [520, 0], s: [0.3, 1], o: [0, 1] }, { at: 12.2, dur: 1, ease: 'expo' })
  sc.sfx('hit', 12.7)
  sc.stag(sc.words('#enCta'), { y: [100, 0], o: [0, 1], b: [14, 0] }, { at: 13.4, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 13.4)
  sc.T('#enUrl', { s: [0.5, 1], o: [0, 1] }, { at: 15, dur: 0.6, ease: 'back' })
  sc.T('#enCmd', { s: [0.5, 1], o: [0, 1] }, { at: 15.4, dur: 0.6, ease: 'back' })
  sc.sfx('tick', 15); sc.sfx('tick', 15.4)
  sc.T('#enThanks', { o: [0, 1], y: [20, 0] }, { at: 17.2, dur: 0.8, ease: 'expo' })
}, { label: t('lb.end'), hud: false, enter: 'flash' })
