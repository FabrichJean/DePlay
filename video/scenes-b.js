/* Scènes 5 et 6 : la console (maquette animée) et la CLI. */

/* ───────────── 4. La console ───────────── */
D.scene('console', 16, 8, (sc) => {
  const logs = [
    ['12:04:11', 'Cloning you/portfolio (main)', ''],
    ['12:04:13', 'Isolation: Docker (node:22-slim, 2g RAM, 2 CPU for build, 2 for install)', 'muted'],
    ['12:04:13', '$ npm install', ''],
    ['12:04:31', '$ npx nuxt generate', ''],
    ['12:04:49', 'Published static site at https://portfolio.fabrich.site', 'success'],
    ['12:04:50', 'Captured a preview image', 'muted'],
    ['12:04:50', 'Live at https://portfolio.fabrich.site', 'success'],
  ]
  const logAt = [14, 15, 16, 19, 22.2, 23, 23.6]
  const ic = (body) => svg(body)
  const I = {
    grid: ic('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
    layers: ic('<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>'),
    globe: ic('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'),
    server: ic('<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>'),
    terminal: ic('<path d="m4 17 6-6-6-6M12 19h8"/>'),
    database: ic('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'),
    box: ic('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>'),
    file: ic('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'),
    activity: ic('<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>'),
    search: ic('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    updown: ic('<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>'),
    down: ic('<path d="m6 9 6 6 6-6"/>'),
    x: ic('<path d="M18 6 6 18M6 6l12 12"/>'),
    arrow: ic('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    up: ic('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  }
  const nav = (icon, label, cls = '') => `<div class="ap-nav ${cls}"><span class="ap-ic">${icon}</span>${label}${cls === 'is-group' ? `<span class="ap-ic sm ap-caret">${I.down}</span>` : ''}</div>`

  sc.el.innerHTML = `
    <div class="grid-bg dim"></div>
    <div class="app" id="app">
      <aside class="ap-side">
        <div class="ap-wsrow">
          <div class="ap-ws"><span class="ap-wslogo">${LOGO(20)}</span><span class="ap-wsname">Ada Lovelace</span><span class="ap-ic sm">${I.updown}</span></div>
          <span class="ap-gear"><span class="ap-ic">${I.gear}</span></span>
        </div>
        <div class="ap-search"><span class="ap-ic sm">${I.search}</span><span class="ap-sl">Search…</span><kbd>⌘ K</kbd></div>
        <div class="ap-rule"></div>
        <div class="ap-menu">Menu</div>
        ${nav(I.grid, 'Overview')}
        ${nav(I.layers, 'Projects', 'is-group')}
        <div class="ap-sub">
          <div class="ap-subl is-act"><span class="ap-ic sm">${I.globe}</span>Websites</div>
          <div class="ap-subl"><span class="ap-ic sm">${I.server}</span>Web services</div>
          <div class="ap-subl"><span class="ap-ic sm">${I.terminal}</span>Shells</div>
          <div class="ap-subl"><span class="ap-ic sm">${I.database}</span>Buckets</div>
        </div>
        ${nav(I.box, 'Deployments')}
        ${nav(I.file, 'Logs')}
        ${nav(I.activity, 'Usage')}
        <div class="ap-grow"></div>
        <div class="ap-wn">
          <div class="wn-top"><span>What's new</span><i class="wn-dots"><b class="on"></b><b></b><b></b><b></b><b></b></i><span class="ap-ic sm wn-x">${I.x}</span></div>
          <div class="wn-item"><span class="wn-chip"><span class="ap-ic sm">${I.globe}</span></span>
            <div class="wn-txt"><em><u>New</u>Oct 26</em><strong>Custom domains with free HTTPS</strong></div></div>
          <div class="wn-next">Next <span>1/5</span> <span class="ap-ic xs">${I.arrow}</span></div>
        </div>
        <div class="ap-store"><div class="ap-st-l">Storage</div><div class="ap-st-v">140.2 MB / 700.0 MB</div><div class="ap-st-b"><i></i></div></div>
        <div class="ap-foot"><span>Docs</span><span>Terms</span><span>Privacy</span></div>
        <div class="ap-user"><span class="ap-av">AL</span><div><b>Ada Lovelace</b><em>ada@example.com</em></div><span class="ap-ic sm">${I.up}</span></div>
      </aside>
      <section class="ap-main">
        <div class="ap-top"><span class="ap-bc"><span id="bcA">Projects</span> / <b id="bcB">Import</b></span></div>
        <div class="ap-pages">
          <div class="pg" id="pg1">
            <h2>Import a Git repository</h2><p>Select a repository to deploy.</p>
            ${['you/portfolio', 'you/docs-site', 'you/landing'].map((r, i) => `<div class="repo" id="repo${i}" style="top:${150 + i * 112}px"><span class="ri">${ICON.branch}</span><span class="rn">${r}</span><span class="rb">main</span><span class="rbtn" id="rbtn${i}">Import</span></div>`).join('')}
          </div>
          <div class="pg" id="pg2">
            <h2>Configure project</h2><p>Detected from the repository. You can change everything.</p>
            <div class="form">
              <div class="fld" id="fld0"><label>Project name</label><div class="fv"><span class="typing" id="fv0"></span></div></div>
              <div class="fld" id="fld1"><label>Framework</label><div class="fv"><span>Nuxt</span><em class="det">detected</em></div></div>
              <div class="fld" id="fld2"><label>Install command</label><div class="fv mono"><span class="typing" id="fv2"></span></div></div>
              <div class="fld" id="fld3"><label>Build command</label><div class="fv mono"><span class="typing" id="fv3"></span></div></div>
              <div class="fld" id="fld4"><label>Output directory</label><div class="fv mono"><span class="typing" id="fv4"></span></div></div>
            </div>
            <div class="sum" id="sum"><div class="sum-l">Address</div><div class="sum-u"><span class="typing" id="fvU"></span></div><div class="sum-m">Static site · Nuxt</div><div class="dbtn" id="dbtn">Deploy</div></div>
          </div>
          <div class="pg" id="pg3">
            <div class="ph"><span class="pn">portfolio</span>
              <span class="stw"><span class="chip2 building" id="stB"><i></i>Building</span><span class="chip2 live" id="stL"><i></i>Live</span></span>
              <div class="pu" id="pUrl">portfolio.fabrich.site</div></div>
            <div class="bcard" id="bcard">
              <div class="bhead"><span>Build logs</span><b class="bprog"><i id="bprog"></i></b></div>
              <div class="blogs">${logs.map((l, i) => `<div class="bl ${l[2]}" id="bl${i}"><time>${l[0]}</time><span>${l[1]}</span></div>`).join('')}</div>
            </div>
            <div class="dcard" id="dcard"><div class="dc-t">Deployment</div>
              <div class="dc-r"><span>Source</span><b>GitHub · main</b></div><div class="dc-r"><span>Runtime</span><b>Static site</b></div><div class="dc-r"><span>Isolation</span><b>Docker</b></div></div>
            <div class="pcard" id="pcard"><div class="pv"><div class="pv-h"></div><div class="pv-p"></div><div class="pv-p s"></div><div class="pv-b"></div></div></div>
            ${Array.from({ length: 14 }, (_, i) => `<i class="bp" id="bp${i}"></i>`).join('')}
          </div>
        </div>
        <i class="rip" id="rip1"></i><i class="rip" id="rip2"></i>
        <svg class="cursor" id="cursor" width="34" height="34" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>
      </section>
    </div>
    <div class="cap" id="cap1">${t('c.cap1')}</div><div class="cap" id="cap2">${t('c.cap2')}</div>
    <div class="cap" id="cap3">${t('c.cap3')}</div><div class="cap" id="cap4">${t('c.cap4')}</div>
    <div class="ill">${t('c.note')}</div>`

  // entrée de la fenêtre
  sc.T('#app', { y: [180, 0], o: [0, 1], s: [0.9, 1] }, { at: 0, dur: 1.6, ease: 'expo' })
  sc.sfx('hit', 0)
  sc.T('.ill', { o: [0, 1] }, { at: 1.5, dur: 0.5 })

  // légendes
  const cap = (id, a, b) => {
    sc.T(id, { o: [0, 1], y: [24, 0] }, { at: a, dur: 0.5, ease: 'expo' })
    sc.T(id, { o: [1, 0], y: [0, -16] }, { at: b, dur: 0.35, ease: 'out' })
  }
  cap('#cap1', 0.6, 6.7); cap('#cap2', 7.2, 12.7); cap('#cap3', 13.4, 23.6)
  sc.T('#cap4', { o: [0, 1], y: [24, 0] }, { at: 24.3, dur: 0.5, ease: 'expo' })

  // curseur (coordonnées dans la zone principale : sidebar 250 px déjà retirée)
  let at0 = { x: 760, y: 640 }
  const cur = (x, y, at, dur) => {
    sc.T('#cursor', { x: [at0.x, x], y: [at0.y, y] }, { at, dur, ease: 'io' })
    at0 = { x, y }
  }
  sc.T('#cursor', { o: [0, 1], x: [760, 760], y: [640, 640] }, { at: 1.2, dur: 0.3, ease: 'out' })
  cur(1118, 262, 3.2, 2.4)
  sc.hide('#rip1'); sc.hide('#rip2')
  for (let i = 0; i < 14; i++) sc.hide(`#bp${i}`)
  const click = (x, y, at, rip) => {
    sc.T('#cursor', { s: [1, 0.78] }, { at, dur: 0.08, ease: 'lin' })
    sc.T('#cursor', { s: [0.78, 1] }, { at: at + 0.08, dur: 0.25, ease: 'back' })
    sc.T(rip, { o: [0.9, 0], s: [0.1, 2.4], x: [x, x], y: [y, y] }, { at, dur: 0.7, ease: 'out' })
    sc.sfx('tick', at)
  }
  sc.T('#rbtn0', { br: [1, 1.5] }, { at: 5.7, dur: 0.2, ease: 'out' })
  click(1118, 262, 6.0, '#rip1')
  // page 1 → page 2
  sc.T('#repo0', { br: [1, 1.5] }, { at: 5.6, dur: 0.3 })
  sc.T('#pg1', { xp: [0, -8], o: [1, 0] }, { at: 6.8, dur: 0.6, ease: 'io' })
  sc.T('#pg2', { xp: [8, 0], o: [0, 1] }, { at: 7, dur: 0.6, ease: 'expo' })
  sc.stag(['#fld0', '#fld1', '#fld2', '#fld3', '#fld4'], { y: [26, 0], o: [0, 1] }, { at: 7.4, dur: 0.5, gap: 0.2, ease: 'expo' })
  sc.T('#sum', { y: [30, 0], o: [0, 1] }, { at: 7.6, dur: 0.6, ease: 'expo' })
  sc.type('#fv0', 'portfolio', 8.2, 22)
  sc.type('#fv2', 'npm install', 8.7, 30)
  sc.type('#fv3', 'npx nuxt generate', 9.2, 30)
  sc.type('#fv4', '.output/public', 9.9, 30)
  sc.type('#fvU', 'portfolio.fabrich.site', 8.3, 24)
  cur(1000, 560, 10.3, 2)
  sc.T('#dbtn', { br: [1, 1.25] }, { at: 12.2, dur: 0.2 })
  click(1000, 560, 12.5, '#rip2')
  // page 2 → page 3
  sc.T('#pg2', { xp: [0, -8], o: [1, 0] }, { at: 13, dur: 0.6, ease: 'io' })
  sc.T('#pg3', { xp: [8, 0], o: [0, 1] }, { at: 13.2, dur: 0.6, ease: 'expo' })
  sc.T('#cursor', { o: [1, 0] }, { at: 13.4, dur: 0.4 })
  sc.sfx('hit', 13.2)

  // journal de build en direct
  logAt.forEach((at, i) => {
    sc.T(`#bl${i}`, { o: [0, 1], x: [-24, 0] }, { at, dur: 0.35, ease: 'out' })
    sc.sfx('tick', at)
  })
  sc.T('#bprog', { p: [0, 100] }, { at: 14, dur: 9.6, ease: 'lin' })
  sc.T('#stB', { o: [1, 0], y: [0, -10] }, { at: 23.8, dur: 0.25 })
  sc.T('#stL', { o: [0, 1], s: [0.5, 1] }, { at: 23.8, dur: 0.6, ease: 'elastic' })
  sc.T('#pUrl', { o: [0.35, 1] }, { at: 23.8, dur: 0.4 })
  sc.sfx('hit', 23.8)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    const d = 120 + (i % 3) * 40
    sc.T(`#bp${i}`, { x: [0, Math.cos(a) * d], y: [0, Math.sin(a) * d], o: [1, 0], s: [1, 0.2], r: [0, i * 40] }, { at: 23.8, dur: 0.9, ease: 'out' })
  }
  sc.T('#dcard', { o: [0, 1], y: [24, 0] }, { at: 14, dur: 0.6, ease: 'expo' })
  sc.T('#pcard', { s: [0.6, 1], o: [0, 1], y: [30, 0] }, { at: 24.3, dur: 0.8, ease: 'back' })
  sc.T('#bcard', { o: [0, 1], y: [30, 0] }, { at: 13.4, dur: 0.6, ease: 'expo' })
  sc.T('.ph', { o: [0, 1], y: [20, 0] }, { at: 13.3, dur: 0.6, ease: 'expo' })

  // zoom caméra sur le journal puis retour
  sc.T('#app', { s: [1, 1.25] }, { at: 14.4, dur: 1.4, ease: 'expo' })
  sc.T('#app', { s: [1.25, 1] }, { at: 24, dur: 1, ease: 'io' })
}, { label: t('lb.console'), enter: 'wipe' })

/* ───────────── 5. La CLI ───────────── */
D.scene('cli', 24, 6, (sc) => {
  const ln = (id, html, cls = '') => `<div class="ln ${cls}" id="${id}">${html}</div>`
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    <div class="cl-title"><div id="clT1">${t('cl.t1')}</div><div id="clT2" class="grad">${t('cl.t2')}</div></div>
    <div class="cl-detect" id="clDetect"><div class="lbl">${t('cl.detect')}</div>
      <div class="cl-pills"><span id="clp0">Nuxt</span><span id="clp1">Next.js</span><span id="clp2">Vite</span><span id="clp3">HTML</span></div></div>
    <div class="cl-persp"><div class="cl-term" id="clTerm">
      <div class="cl-bar"><i class="r"></i><i class="y"></i><i class="g"></i><span>~/portfolio</span></div>
      <div class="cl-body">
        <div class="ln"><span class="pr">~/portfolio</span> <span class="ps">$</span> <span class="typing keep" id="clCmd"></span></div>
        ${ln('cl1', '<b>portfolio</b> <span class="dim">· Nuxt · new project</span>')}
        ${ln('cl2', '<span class="cy">›</span> Packing 12 files <span class="dim">(1.4 MB)</span>')}
        ${ln('cl3', '<span class="cy">›</span> Uploading <span class="dim">410 KB</span>')}
        ${ln('cl4', `<span class="gr">${ICON.check}</span> Project <b>portfolio</b> created and linked <span class="dim">(.deplay/project.json)</span>`)}
        ${ln('cl5', 'Following the build — Ctrl+C stops following, the deployment keeps going.', 'dim')}
        ${ln('cl6', '<span class="dim">12:04:11</span>  Copying uploaded files')}
        ${ln('cl7', '<span class="dim">12:04:12</span>  <span class="dim">Isolation: Docker (node:22-slim, 2g RAM, 2 CPU…)</span>')}
        ${ln('cl8', '<span class="dim">12:04:12</span>  $ npm install')}
        ${ln('cl9', '<span class="dim">12:04:30</span>  $ npx nuxt generate')}
        ${ln('cl10', '<span class="dim">12:04:49</span>  <span class="gr">Published static site at https://portfolio.fabrich.site</span>')}
        ${ln('cl11', `<span class="gr">${ICON.check}</span> Live at <b class="cy" id="clUrl">https://portfolio.fabrich.site</b>`, 'last')}
      </div></div></div>
    <div class="ill">${t('cl.note')}</div>`

  sc.stag(sc.words('#clT1'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#clT2'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0.8, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 0.8)
  sc.T('#clTerm', { o: [0, 1], y: [120, 0], rx: [14, 3], ry: [-26, -8], x: [80, 0] }, { at: 0.2, dur: 1.4, ease: 'expo' })
  sc.T('#clTerm', { rx: [3, 1.5], ry: [-8, -3] }, { at: 1.6, dur: 20, ease: 'out' })
  sc.type('#clCmd', 'npx deplay-cli deploy', 1.6, 20)
  const times = [3.8, 4.6, 5.4, 6.2, 7.2, 8.4, 9, 9.8, 12, 15, 15.8]
  times.forEach((at, i) => {
    sc.T(`#cl${i + 1}`, { o: [0, 1], x: [-14, 0] }, { at, dur: 0.3, ease: 'out' })
    sc.sfx('tick', at)
  })
  sc.T('#clUrl', { hl: [0, 1] }, { at: 15.8, dur: 0.5, ease: 'out' })
  sc.sfx('hit', 15.8)
  sc.T('#clTerm', { s: [1, 1.03] }, { at: 15.8, dur: 0.12, ease: 'out' })
  sc.T('#clTerm', { s: [1.03, 1] }, { at: 15.92, dur: 0.5, ease: 'out' })
  sc.T('#clDetect', { o: [0, 1], y: [30, 0] }, { at: 17.2, dur: 0.6, ease: 'expo' })
  sc.stag(['#clp0', '#clp1', '#clp2', '#clp3'], { s: [0.4, 1], o: [0, 1] }, { at: 18, dur: 0.5, gap: 0.5, ease: 'back' })
  ;[18, 18.5, 19, 19.5].forEach((b) => sc.sfx('tick', b))
  sc.T('.ill', { o: [0, 1] }, { at: 2, dur: 0.5 })
}, { label: t('lb.cli'), enter: 'push' })
