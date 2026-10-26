/* Film court vertical (1080×1920) : une scène par phrase de la voix off. Le calendrier (début, voix, fin) vient de out/short-timing-<lang>.js,
   écrit par voice.py ; les textes de short.json. Les temps sont en battements depuis le début de chaque scène (1 temps = 0,5 s).
   Les interfaces sont les mêmes maquettes que dans le film (libellés de l'application, noms et durées d'exemple). */
const D = window.DEPLAY
const LANG = window.LANG
const SEGS = window.SHORT.segs
const BEAT = D.BEAT

const svg = (body, o = '') => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${o}>${body}</svg>`
const ICON = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="3"'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  terminal: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>'),
  folder: svg('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2.5h6.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-4-4-9 9"/>'),
  film: svg('<rect x="2.5" y="3" width="19" height="18" rx="2.5"/><path d="M7 3v18M17 3v18M2.5 12h19"/>'),
  doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'),
  hook: svg('<path d="M10 14a3 3 0 1 1 4.2-4.2M14 10l4-7M8 16l-4 6M6 12a5 5 0 0 0 9 3h7"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
  undo: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>'),
  up: svg('<path d="M12 19V5M5 12l7-7 7 7"/>', 'stroke-width="2.6"'),
}
const LOGO = (size) => `<svg class="logo" width="${size}" height="${size * 1.05}" viewBox="12 26 103 108" fill="none"><path d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="url(#dg)"/><path d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="url(#dg)" opacity="0.92"/><path d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="url(#dg)"/></svg>`

// titres : deux lignes par scène (la seconde en dégradé), taille réglée pour tenir dans 960 px
const HEAD = {
  fr: { hook: ['Ton site est codé.', 'Pas en ligne.', 92], deploy: ['Un dépôt.', 'Une commande.', 112], live: ['Build en direct.', 'Site en ligne.', 102], domain: ['Ton domaine.', 'Ton HTTPS.', 118],
        auto: ['Un push.', 'En ligne.', 124], watch: ['Il te', 'prévient.', 124], extras: ['Un terminal.', 'Des buckets.', 114] },
  en: { hook: ['Your site is built.', 'Not online.', 92], deploy: ['One repo.', 'One command.', 112], live: ['Live build.', 'Live site.', 118], domain: ['Your domain.', 'Your HTTPS.', 118],
        auto: ['One push.', 'Live.', 124], watch: ['It tells', 'you first.', 124], extras: ['A terminal.', 'And buckets.', 114] },
}[LANG]
const TXT = {
  fr: { chips: ['GitHub', 'Dossier · zip', 'CLI'], cta1: 'Publie sans', cta2: 'DevOps.', bio: 'Lien dans la bio' },
  en: { chips: ['GitHub', 'Folder · zip', 'CLI'], cta1: 'Ship without', cta2: 'DevOps.', bio: 'Link in bio' },
}[LANG]

const headBlock = (name, bad = false) => {
  const [a, b, size] = HEAD[name]
  return `<div class="sv-head" style="font-size:${size}px"><div id="svH1">${a}</div><div id="svH2" class="${bad ? 'hk-bad' : 'grad'}">${bad ? `<span class="hk-bad-t">${b}</span>` : b}</div></div>`
}
const headIn = (sc, at = 0) => {
  sc.stag(sc.words('#svH1'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at, dur: 0.6, gap: 0.14, ease: 'expo' })
  sc.stag(sc.words('#svH2'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at: at + 0.7, dur: 0.6, gap: 0.14, ease: 'expo' })
  sc.sfx('hit', at); sc.sfx('hit', at + 0.7)
}

// sous-titres : la phrase est découpée en groupes de mots, chacun affiché pendant la part de voix qui lui revient (au prorata des lettres)
function captions(sc, seg) {
  const sentences = seg.show.match(/[^.?!]+[.?!]+|[^.?!]+$/g).map((s) => s.trim()).filter(Boolean)
  const chunks = []
  for (const s of sentences) {
    const comma = s.indexOf(', ')
    if (s.length > 46 && comma > 12 && comma < s.length - 12) { chunks.push(s.slice(0, comma + 1), s.slice(comma + 2)) } else chunks.push(s)
  }
  const el = document.createElement('div')
  el.className = 'sv-caps'
  el.innerHTML = chunks.map((c, i) => `<div class="sv-c" id="svC${i}">${c}</div>`).join('')
  sc.el.appendChild(el)
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const from = (seg.voiceAt - seg.start) / BEAT
  const span = seg.voice / BEAT
  let done = 0
  chunks.forEach((c, i) => {
    const a = from + (done / total) * span
    done += c.length
    const b = from + (done / total) * span
    const last = i === chunks.length - 1
    sc.T(`#svC${i}`, { o: [0, 1], y: [26, 0] }, { at: a + (i ? 0.1 : -0.1), dur: 0.35, ease: 'expo' })
    if (!last) sc.T(`#svC${i}`, { o: [1, 0], y: [0, -16] }, { at: b - 0.2, dur: 0.25, ease: 'out' })
  })
}

const pop = (sc, sel, at, from = 0.6) => sc.T(sel, { o: [0, 1], s: [from, 1] }, { at, dur: 0.55, ease: 'back' })
const rise = (sc, sel, at, y = 30) => sc.T(sel, { o: [0, 1], y: [y, 0] }, { at, dur: 0.6, ease: 'expo' })
const lineIn = (sc, sel, at) => { sc.T(sel, { o: [0, 1], x: [-14, 0] }, { at, dur: 0.3, ease: 'out' }); sc.sfx('tick', at) }
const winTop = (url) => `<div class="nw-top"><i class="r"></i><i class="y"></i><i class="g"></i><span class="nw-url">${url}</span></div>`

const BUILD = {
  /* 0 · accroche */
  hook(sc) {
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('hook', true)}
      <div class="sv-card" id="svCard" style="top:560px">
        <div class="sv-bar"><i class="r"></i><i class="y"></i><i class="g"></i><span>~/mon-site</span></div>
        <div class="sv-body"><div class="ln"><span class="pr">~</span><span class="ps">$</span><span class="typing keep" id="svCmd"></span></div>
          <div class="ln gr" id="svOk">${ICON.check} ${LANG === 'fr' ? 'Code poussé.' : 'Code pushed.'}</div></div>
      </div>`
    sc.stag(sc.words('#svH1'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at: 0, dur: 0.6, gap: 0.14, ease: 'expo' })
    sc.sfx('hit', 0)
    rise(sc, '#svCard', 1.2, 40)
    sc.type('#svCmd', 'git push origin main', 2, 18)
    sc.T('#svOk', { o: [0, 1] }, { at: 4.3, dur: 0.3 }); sc.sfx('tick', 4.3)
    sc.stag(sc.words('#svH2'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at: 4.9, dur: 0.5, gap: 0.12, ease: 'expo' })
    sc.sfx('hit', 4.9)
    sc.T('.hk-bad', { w: [0, 100] }, { at: 5.7, dur: 0.5, ease: 'out' })
  },

  /* 1 · importer ou une commande */
  deploy(sc) {
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('deploy')}
      <div class="sv-chips" style="top:530px">${TXT.chips.map((c, i) => `<span id="svc${i}">${c}</span>`).join('')}</div>
      <div class="sv-card" id="svCard" style="top:660px">
        <div class="sv-bar"><i class="r"></i><i class="y"></i><i class="g"></i><span>~/portfolio</span></div>
        <div class="sv-body"><div class="ln"><span class="pr">~/portfolio</span><span class="ps">$</span><span class="typing keep" id="svCmd"></span></div>
          <div class="ln" id="d1"><b>portfolio</b> <span class="dim">· Nuxt · new project</span></div>
          <div class="ln" id="d2"><span class="gr">${ICON.check}</span> Packing 12 files <span class="dim">(1.4 MB)</span></div>
          <div class="ln" id="d3"><span class="gr">${ICON.check}</span> Uploading 410 KB</div>
          <div class="ln" id="d4"><span class="gr">${ICON.check}</span> Project <b>portfolio</b> created and linked</div></div>
      </div>`
    headIn(sc)
    sc.stag(['#svc0', '#svc1', '#svc2'], { s: [0.4, 1], o: [0, 1] }, { at: 1.6, dur: 0.5, gap: 0.35, ease: 'back' })
    ;[1.6, 1.95, 2.3].forEach((b) => sc.sfx('tick', b))
    rise(sc, '#svCard', 2.4, 40); sc.sfx('whoosh', 2.3)
    sc.type('#svCmd', 'npx deplay-cli deploy', 3.4, 20)
    lineIn(sc, '#d1', 5.6); lineIn(sc, '#d2', 6.4); lineIn(sc, '#d3', 7.2); lineIn(sc, '#d4', 8.2)
  },

  /* 2 · build en direct, site en ligne */
  live(sc) {
    const logs = [['12:04:11', 'Cloning you/portfolio (main)'], ['12:04:13', 'Isolation: Docker (node:22-slim)'], ['12:04:13', '$ npm install'], ['12:04:31', '$ npx nuxt generate'], ['12:04:49', 'Published static site']]
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('live')}
      <div class="sv-card" id="svCard" style="top:520px">
        <div class="sv-bar"><i class="r"></i><i class="y"></i><i class="g"></i><span>Build logs</span></div>
        <div class="sv-prog" id="svProg" style="margin-top:22px"><i></i></div>
        <div class="sv-body" style="padding-top:18px;font-size:32px">${logs.map((l, i) => `<div class="ln" id="lg${i}"><span class="dim">${l[0]}</span>  ${l[1]}</div>`).join('')}</div>
      </div>
      <div class="sv-live" id="svLive"><span class="lk">${ICON.lock}</span><span><u>https://</u><b>portfolio.fabrich.site</b></span><em>Live</em></div>
      ${Array.from({ length: 12 }, (_, i) => `<i class="sv-bp" id="bp${i}"></i>`).join('')}`
    headIn(sc)
    rise(sc, '#svCard', 1.6, 40); sc.sfx('whoosh', 1.5)
    ;[3.2, 4.4, 5.4, 6.6, 8.4].forEach((at, i) => lineIn(sc, `#lg${i}`, at))
    sc.T('#svProg', { p: [0, 100] }, { at: 3, dur: 7, ease: 'lin' })
    sc.hide('#svLive')
    for (let i = 0; i < 12; i++) sc.hide(`#bp${i}`)
    pop(sc, '#svLive', 10.2, 0.85); sc.sfx('hit', 10.2)
    sc.T('#svLive', { hl: [0, 1] }, { at: 10.5, dur: 0.6, ease: 'out' })
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, d = 200 + (i % 3) * 70
      sc.T(`#bp${i}`, { x: [0, Math.cos(a) * d], y: [0, Math.sin(a) * d * 0.5], o: [1, 0], s: [1, 0.2] }, { at: 10.2, dur: 0.9, ease: 'out' })
    }
  },

  /* 3 · domaine personnalisé */
  domain(sc) {
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('domain')}
      <div class="sv-fit"><div class="nw-win" id="dmWin">${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="nw-h"><b>Custom domains</b><span>Serve this project on your own domain, with a free HTTPS certificate that renews by itself.</span></div>
        <div class="dm-form"><span class="dm-f"><label>Domain</label><i><span class="typing keep" id="dmIn"></span></i></span><span class="dm-add" id="dmAdd">Add domain</span></div>
        <div class="dm-row" id="dmRow"><i class="dm-dot" id="dmDot"></i>
          <div class="dm-name"><b>www.monsite.com</b><em id="dmCert">HTTPS certificate valid until Jan 24, 2027, renewed automatically.</em></div>
          <span class="dm-sts"><span class="chip3 warn" id="dmS1">Waiting for DNS</span><span class="chip3 acc" id="dmS2">Setting up HTTPS</span><span class="chip3 on" id="dmS3">Active</span></span></div>
        <div class="dm-dns" id="dmDns">
          <div class="dm-step" id="dmStep1"><p><b>1.</b> Prove you own it: add this TXT record at your DNS provider<span class="dm-ok" id="dmOk1">${ICON.check}</span></p>
            <div class="dm-kv"><span>Type</span><i>TXT</i><span>Name</span><i>_deplay-challenge.www.monsite.com</i><span>Value</span><i>deplay-verify=7f3a9c21e0b4</i></div></div>
          <div class="dm-step" id="dmStep2"><p><b>2.</b> Point the domain to Deplay<span class="dm-ok" id="dmOk2">${ICON.check}</span></p>
            <div class="dm-kv"><span>Type</span><i>CNAME</i><span>Name</span><i>www</i><span>Value</span><i>portfolio.fabrich.site</i></div></div>
        </div>
        <div class="dm-bar" id="dmBar"><i></i></div>
        <div class="dm-browser" id="dmBrowser"><span class="bw-lock">${ICON.lock}</span><span class="bw-url"><u>https://</u>www.monsite.com</span><em>Secure</em></div>
      </div></div></div>`
    headIn(sc)
    sc.T('#dmWin', { o: [0, 1], y: [80, 0] }, { at: 1.2, dur: 0.9, ease: 'expo' }); sc.sfx('whoosh', 1.1)
    sc.type('#dmIn', 'www.monsite.com', 2.6, 14)
    sc.T('#dmAdd', { s: [1, 0.93] }, { at: 5, dur: 0.1, ease: 'out' }); sc.T('#dmAdd', { s: [0.93, 1] }, { at: 5.1, dur: 0.4, ease: 'back' }); sc.sfx('hit', 5.05)
    rise(sc, '#dmRow', 5.5, 24)
    sc.T('#dmS1', { o: [0, 1] }, { at: 5.6, dur: 0.3 })
    rise(sc, '#dmDns', 6, 40); sc.sfx('whoosh', 5.9)
    sc.T('#dmStep1', { o: [0.35, 1] }, { at: 6.2, dur: 0.4 }); sc.T('#dmStep2', { o: [0.35, 1] }, { at: 6.4, dur: 0.4 })
    pop(sc, '#dmOk1', 7.6, 0.2); sc.sfx('tick', 7.6)
    pop(sc, '#dmOk2', 8.8, 0.2); sc.sfx('tick', 8.8)
    sc.T('#dmS1', { o: [1, 0], y: [0, -10] }, { at: 9.8, dur: 0.25 })
    sc.T('#dmS2', { o: [0, 1], y: [10, 0] }, { at: 9.9, dur: 0.3, ease: 'out' })
    sc.T('#dmBar', { o: [0, 1] }, { at: 9.9, dur: 0.3 }); sc.T('#dmBar', { p: [0, 100] }, { at: 10, dur: 2.6, ease: 'lin' })
    sc.T('#dmS2', { o: [1, 0], y: [0, -10] }, { at: 12.7, dur: 0.25 }); sc.T('#dmBar', { o: [1, 0] }, { at: 12.7, dur: 0.3 })
    sc.T('#dmS3', { o: [0, 1], s: [0.5, 1] }, { at: 12.8, dur: 0.6, ease: 'elastic' }); sc.T('#dmDot', { k: [0, 1] }, { at: 12.8, dur: 0.3 }); sc.sfx('hit', 12.8)
    sc.T('#dmCert', { o: [0, 1] }, { at: 13.2, dur: 0.5 })
    sc.T('#dmDns', { o: [1, 0], y: [0, 14] }, { at: 13.4, dur: 0.6, ease: 'io' })
    pop(sc, '#dmBrowser', 13.8, 0.8); sc.T('#dmBrowser', { hl: [0, 1] }, { at: 14.4, dur: 0.6, ease: 'out' }); sc.sfx('hit', 13.9)
  },

  /* 4 · déploiement par push et retour arrière */
  auto(sc) {
    const rows = [['e4f7d21', 'GitHub push', '38 s', 'just now'], ['a1c9e02', 'GitHub push', '41 s', '2 hours ago'], ['b7d41f0', '', '36 s', 'yesterday'], ['c93e1aa', '', '44 s', '3 days ago']]
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('auto')}
      <div class="sv-fit"><div class="nw-win" id="auWin">${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="au-git" id="auGit"><span class="gt-ic">${ICON.hook}</span>
          <div class="gt-l"><div><span class="pr">~/portfolio</span> <span class="ps">$</span> <span class="typing keep" id="auCmd"></span></div>
            <div class="gt-ping" id="auPing">${ICON.check} Webhook received · push on <b>main</b> · deployment queued</div></div></div>
        <div class="nw-h au-h"><b>Versions</b><span>Put an earlier version back online in one click, without rebuilding.</span></div>
        <div class="au-list" id="auList">${rows.map((r, i) => `<div class="au-row" id="auR${i}"><i class="au-dot"></i>
          <div class="au-main"><p><span class="au-t">${r[3]}</span><span class="au-slot"><span class="chip3 on" id="auLive${i}">Live</span><span class="chip3 acc" id="auBld${i}">Building…</span></span>${r[1] ? `<span class="chip3 mut">${r[1]}</span>` : ''}<span class="chip3 acc" id="auRb${i}">Rollback</span></p>
            <p class="au-s"><span>main</span> · <span>${r[0]}</span> · ${r[2]}</p></div>
          <span class="au-btn">Logs</span><span class="au-btn rb" id="auBtn${i}">${ICON.undo} Roll back</span></div>`).join('')}</div>
        <div class="au-toast" id="auToast"><span class="ico">${ICON.check}</span><div><b>Back online in 2 seconds</b><em>Nothing was rebuilt. Your current environment variables are used.</em></div></div>
        <svg class="cursor" id="auCur" width="34" height="34" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg><i class="rip" id="auRip"></i>
      </div></div></div>`
    headIn(sc)
    sc.T('#auWin', { o: [0, 1], y: [80, 0] }, { at: 1, dur: 0.9, ease: 'expo' }); sc.sfx('whoosh', 0.9)
    for (const id of ['#auR0', '#auLive0', '#auBld0', '#auRb0', '#auLive2', '#auLive3', '#auBld1', '#auBld2', '#auBld3', '#auRb1', '#auRb2', '#auRb3', '#auToast', '#auRip', '#auCur', '#auPing', '#auBtn0', '#auBtn1']) sc.hide(id)
    sc.stag(['#auR1', '#auR2', '#auR3'], { o: [0, 1], y: [16, 0] }, { at: 2, dur: 0.5, gap: 0.2, ease: 'expo' })
    sc.T('#auLive1', { o: [0, 1] }, { at: 2.6, dur: 0.3 })
    sc.type('#auCmd', 'git push origin main', 2.4, 18)
    sc.T('#auPing', { o: [0, 1], x: [-14, 0] }, { at: 4.6, dur: 0.35, ease: 'out' }); sc.sfx('hit', 4.6)
    sc.T('#auR0', { o: [0, 1], y: [-24, 0] }, { at: 5, dur: 0.6, ease: 'expo' }); sc.sfx('whoosh', 4.9)
    sc.T('#auBld0', { o: [0, 1] }, { at: 5.1, dur: 0.3 })
    sc.T('#auBld0', { o: [1, 0], y: [0, -8] }, { at: 6.2, dur: 0.25 })
    sc.T('#auLive0', { o: [0, 1], s: [0.5, 1] }, { at: 6.3, dur: 0.6, ease: 'elastic' }); sc.T('#auLive1', { o: [1, 0] }, { at: 6.3, dur: 0.3 }); sc.sfx('hit', 6.3)
    sc.T('#auBtn1', { o: [0, 1] }, { at: 6.6, dur: 0.4 })
    sc.T('#auGit', { o: [1, 0.15] }, { at: 7, dur: 0.5, ease: 'io' })
    sc.T('#auCur', { o: [0, 1], x: [520, 520], y: [520, 520] }, { at: 7, dur: 0.3, ease: 'out' })
    sc.T('#auCur', { x: [520, 895], y: [520, 444] }, { at: 7.2, dur: 1.1, ease: 'io' })
    sc.T('#auBtn2', { br: [1, 1.5] }, { at: 8.2, dur: 0.2, ease: 'out' })
    sc.T('#auCur', { s: [1, 0.78] }, { at: 8.5, dur: 0.08, ease: 'lin' }); sc.T('#auCur', { s: [0.78, 1] }, { at: 8.58, dur: 0.25, ease: 'back' })
    sc.T('#auRip', { o: [0.9, 0], s: [0.1, 2.4], x: [895, 895], y: [444, 444] }, { at: 8.5, dur: 0.7, ease: 'out' }); sc.sfx('tick', 8.5)
    sc.T('#auCur', { o: [1, 0] }, { at: 8.9, dur: 0.3 })
    sc.T('#auLive0', { o: [1, 0] }, { at: 9, dur: 0.3 }); sc.T('#auLive2', { o: [0, 1], s: [0.5, 1] }, { at: 9.1, dur: 0.6, ease: 'elastic' }); sc.T('#auRb2', { o: [0, 1] }, { at: 9.2, dur: 0.3 }); sc.sfx('hit', 9.1)
    sc.T('#auToast', { o: [0, 1], y: [30, 0], s: [0.92, 1] }, { at: 9.6, dur: 0.7, ease: 'expo' }); sc.T('#auToast', { hl: [0, 1] }, { at: 10, dur: 0.5, ease: 'out' })
  },

  /* 5 · surveillance et alertes */
  watch(sc) {
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('watch')}
      <div class="sv-fit"><div class="nw-win" id="wtWin">${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="wt-head"><div class="nw-h"><b>Uptime</b><span>Deplay requests your address every minute. After 3 failures in a row it counts as down.</span></div>
          <span class="wt-sts"><span class="chip3 on" id="wtUp">Up</span><span class="chip3 bad" id="wtDown">Down</span></span></div>
        <div class="wt-stats" id="wtStats"><div><span>Availability, 24 h</span><b id="wtAv">100%</b></div><div><span>Average response</span><b>142 ms</b></div><div><span>Last check</span><b>1 minute ago</b></div></div>
        <div class="wt-bars">${Array.from({ length: 24 }, (_, i) => `<i id="wtB${i}"></i>`).join('')}</div>
        <p class="wt-scale"><span>24 h ago</span><span>now</span></p>
        <div class="wt-notes">
          <div class="wt-card" id="wtMail"><div class="wc-h"><span class="ico">${ICON.mail}</span><b>E-mail</b></div><p class="wc-t bad">portfolio is down</p><p class="wc-s">It did not answer for 3 minutes in a row.</p><p class="wc-t ok" id="wtMailR">${ICON.check} portfolio is back · down for 7 min</p></div>
          <div class="wt-card" id="wtHook"><div class="wc-h"><span class="ico">${ICON.hook}</span><b>Slack · Discord</b></div><p class="wc-t bad">portfolio is down</p><p class="wc-s">https://portfolio.fabrich.site</p><p class="wc-t ok" id="wtHookR">${ICON.check} portfolio is back · down for 7 min</p></div>
        </div>
        <div class="wt-cron" id="wtCron"><span class="ico cr-ic">${ICON.clock}</span><div class="cr-m"><b>Scheduled tasks</b><span>nightly-cleanup · <i>0 3 * * *</i> · GET /api/cleanup</span></div><span class="chip3 on" id="wtRun">Last run OK · 03:00</span></div>
      </div></div></div>`
    headIn(sc)
    sc.T('#wtWin', { o: [0, 1], y: [80, 0] }, { at: 1, dur: 0.9, ease: 'expo' }); sc.sfx('whoosh', 0.9)
    for (let i = 0; i < 24; i++) sc.hide(`#wtB${i}`)
    for (const id of ['#wtDown', '#wtMail', '#wtHook', '#wtCron', '#wtMailR', '#wtHookR']) sc.hide(id)
    sc.T('#wtStats', { o: [0, 1], y: [16, 0] }, { at: 1.6, dur: 0.6, ease: 'expo' })
    sc.stag(Array.from({ length: 24 }, (_, i) => `#wtB${i}`), { o: [0, 1], sy: [0.05, 1] }, { at: 2, dur: 0.35, gap: 0.06, ease: 'out' })
    for (const i of [19, 20, 21]) sc.T(`#wtB${i}`, { k: [0, 1] }, { at: 4 + (i - 19) * 0.2, dur: 0.25, ease: 'out' })
    sc.T('#wtUp', { o: [1, 0], y: [0, -10] }, { at: 4.6, dur: 0.25 }); sc.T('#wtDown', { o: [0, 1], s: [0.5, 1] }, { at: 4.7, dur: 0.6, ease: 'elastic' })
    sc.count('#wtAv', 100, 97.9, 4.7, 0.8, (n) => `${n.toFixed(1).replace('.0', '')}%`); sc.sfx('hit', 4.7)
    sc.T('#wtMail', { o: [0, 1], y: [30, 0] }, { at: 5.2, dur: 0.6, ease: 'expo' }); sc.T('#wtHook', { o: [0, 1], y: [30, 0] }, { at: 5.6, dur: 0.6, ease: 'expo' }); sc.sfx('whoosh', 5.1)
    sc.T('#wtDown', { o: [1, 0], y: [0, -10] }, { at: 7.4, dur: 0.25 }); sc.T('#wtUp', { o: [0, 1], s: [0.5, 1] }, { at: 7.5, dur: 0.6, ease: 'elastic' }); sc.sfx('hit', 7.5)
    sc.T('#wtMailR', { o: [0, 1], x: [-14, 0] }, { at: 7.9, dur: 0.35, ease: 'out' }); sc.T('#wtHookR', { o: [0, 1], x: [-14, 0] }, { at: 8.3, dur: 0.35, ease: 'out' })
    sc.T('#wtMail', { hl: [0, 1] }, { at: 7.9, dur: 0.5 })
    sc.T('#wtCron', { o: [0, 1], y: [30, 0] }, { at: 9, dur: 0.7, ease: 'expo' }); sc.sfx('whoosh', 8.9)
  },

  /* 6 · terminal du navigateur et buckets */
  extras(sc) {
    sc.el.innerHTML = `<div class="grid-bg"></div>${headBlock('extras')}
      <div class="sv-mini" id="svM1" style="top:520px"><h4>${ICON.terminal} Shell</h4>
        <div class="m"><span class="dim">/work</span> <span style="color:var(--accent)">$</span> <span class="typing keep" id="svCmd"></span><br><span class="gr" id="m1">started web</span> <span class="dim" id="m2">(pid 21) · running</span></div></div>
      <div class="sv-mini" id="svM2" style="top:870px"><h4>${ICON.folder} Buckets</h4>
        <div class="sv-files">${[[ICON.folder, 'images'], [ICON.image, 'logo.png'], [ICON.film, 'intro.mp4'], [ICON.doc, 'notes.md']].map((f, i) => `<span id="fl${i}">${f[0]}${f[1]}</span>`).join('')}</div>
        <div class="sv-share" id="svShare">${ICON.lock.replace('<svg', '<svg width="28" height="28"')}<b>https://ondeplay.fabrich.site/s/Yf4k…</b><em>Public link</em></div></div>`
    headIn(sc)
    rise(sc, '#svM1', 1.4, 50); sc.sfx('whoosh', 1.3)
    sc.type('#svCmd', 'dpl start -n web npm start', 2.2, 20)
    sc.T('#m1', { o: [0, 1] }, { at: 4.2, dur: 0.3 }); sc.T('#m2', { o: [0, 1] }, { at: 4.4, dur: 0.3 }); sc.sfx('tick', 4.2)
    rise(sc, '#svM2', 4.8, 50); sc.sfx('whoosh', 4.7)
    sc.stag(['#fl0', '#fl1', '#fl2', '#fl3'], { s: [0.5, 1], o: [0, 1] }, { at: 5.6, dur: 0.4, gap: 0.2, ease: 'back' })
    ;[5.6, 5.8, 6, 6.2].forEach((b) => sc.sfx('tick', b))
    pop(sc, '#svShare', 7.2, 0.9); sc.sfx('hit', 7.2)
  },

  /* 7 · conclusion */
  cta(sc, seg) {
    const bars = (seg.end - seg.start) / BEAT
    sc.el.innerHTML = `<div class="grid-bg"></div><div class="sv-end">
      <div id="svLogo">${LOGO(190)}</div>
      <h2><div id="svE1">${TXT.cta1}</div><div id="svE2" class="grad">${TXT.cta2}</div></h2>
      <div class="url" id="svUrl">ondeplay.fabrich.site</div>
      <div class="sv-bio" id="svBio">${TXT.bio} ${ICON.up}</div></div><div class="sv-black" id="svBlack"></div>`
    pop(sc, '#svLogo', 0.2, 0.3); sc.sfx('hit', 0.2)
    sc.stag(sc.words('#svE1'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at: 0.8, dur: 0.6, gap: 0.14, ease: 'expo' })
    sc.stag(sc.words('#svE2'), { y: [100, 0], o: [0, 1], b: [12, 0] }, { at: 1.5, dur: 0.6, gap: 0.14, ease: 'expo' }); sc.sfx('hit', 1.5)
    sc.T('#svUrl', { o: [0, 1], y: [20, 0] }, { at: 3, dur: 0.5, ease: 'expo' })
    pop(sc, '#svBio', 4, 0.7); sc.sfx('hit', 4)
    sc.T('#svBio', { y: [0, -12] }, { at: 5, dur: 0.5, ease: 'out' }); sc.T('#svBio', { y: [-12, 0] }, { at: 5.5, dur: 0.5, ease: 'io' })
    sc.T('#svBlack', { o: [0, 1] }, { at: bars - 2.2, dur: 2, ease: 'lin' })
  },
}

const ENTER = { hook: 'cut', deploy: 'push', live: 'wipe', domain: 'push', auto: 'wipe-up', watch: 'push', extras: 'zoom', cta: 'flash' }
SEGS.forEach((seg) => {
  D.scene(seg.scene, seg.start / (BEAT * 4), (seg.end - seg.start) / (BEAT * 4), (sc) => {
    BUILD[seg.scene](sc, seg)
    if (seg.scene !== 'cta') captions(sc, seg)
  }, { enter: ENTER[seg.scene] || 'cut', hud: false })
})
