/* Scènes 6 et 7 : le shell (terminal dans le navigateur, liens publics) et les buckets (explorateur de fichiers).
   Les temps sont en battements depuis le début de chaque scène (1 mesure = 4 battements = 2 s).
   Les interfaces sont des maquettes animées : les libellés sont ceux de l'application, les noms et tailles sont d'exemple. */
const ICON_IMG = svg('<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-4-4-9 9"/>')
const ICON_FILM = svg('<rect x="2.5" y="3" width="19" height="18" rx="2.5"/><path d="M7 3v18M17 3v18M2.5 12h19M2.5 7.5H7M2.5 16.5H7M17 7.5h4.5M17 16.5h4.5"/>')
const ICON_DOC = svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>')
const ICON_UP = svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>')
const ICON_DB = svg('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>')

/* ───────────── 6. Le shell ───────────── */
D.scene('shell', 30, 6, (sc) => {
  const ln = (id, html, cls = '') => `<div class="ln ${cls}" id="${id}">${html}</div>`
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    <div class="sh-title"><div id="shT1">${t('sh.t1')}</div><div id="shT2" class="grad">${t('sh.t2')}</div></div>
    <div class="sh-sub" id="shSub">${t('sh.sub')}</div>
    <div class="sh-chips">${t('sh.chips').map((c, i) => `<span id="shc${i}">${c}</span>`).join('')}</div>
    <div class="sh-persp"><div class="sh-win" id="shWin">
      <div class="sh-top"><i class="r"></i><i class="y"></i><i class="g"></i><span class="sh-url">ondeplay.fabrich.site/shell/my-project</span></div>
      <div class="sh-tabs" id="shTabs"><span class="tab on"><b></b>Shell 1<em>×</em></span><span class="tab" id="shTab2"><b></b>Shell 2<em>×</em></span><span class="plus">+</span></div>
      <div class="sh-term">
        <div class="ln"><span class="pr">/work</span> <span class="ps">$</span> <span class="typing keep" id="shCmd1"></span></div>
        ${ln('sh1', '<span class="gr">started web</span> (pid 21) <span class="dim">· logs: dpl logs web -f</span>')}
        <div class="ln" id="shL2"><span class="pr">/work</span> <span class="ps">$</span> <span class="typing keep" id="shCmd2"></span></div>
        ${ln('sh2', '<span class="dim">NAME   PID   STATE     UPTIME   COMMAND</span>')}
        ${ln('sh3', 'web    21    <span class="gr">running</span>   00:09    npm start')}
      </div>
      <div class="sh-links" id="shLinks">
        <div class="lk-head"><b>Public links</b><span>Put a server started in this shell online at a temporary https address.</span></div>
        <div class="lk-form">
          <span class="lk-f"><label>Port</label><i>3000</i></span>
          <span class="lk-f grow"><label>Address</label><i class="lk-addr"><u>https://</u><span class="typing keep" id="shName"></span><u>.fabrich.site</u></i></span>
          <span class="lk-f"><label>Lasts</label><i>1 hour</i></span>
        </div>
        <div class="lk-checks"><div id="lkc1">✓ my-demo.fabrich.site is available</div><div id="lkc2">✓ Your server answers on port 3000 (HTTP 200)</div></div>
        <div class="lk-row"><span class="lk-btn" id="lkBtn"><span class="ico">${ICON.globe}</span>Create public link</span><span class="lk-res" id="lkRes"><b id="lkUrl">https://my-demo.fabrich.site</b><em>1 hour</em></span></div>
      </div>
    </div></div>
    <div class="sh-cli" id="shCli">
      <div class="cl-bar"><i class="r"></i><i class="y"></i><i class="g"></i><span>~/my-project</span></div>
      <div class="cl-body">
        <div class="ln"><span class="pr">~</span> <span class="ps">$</span> <span class="typing keep" id="shCmd3"></span></div>
        ${ln('sc1', `<span class="gr">${ICON.check}</span> https://my-demo.fabrich.site is available`)}
        ${ln('sc2', `<span class="gr">${ICON.check}</span> Your server answers on port 3000 <span class="dim">(HTTP 200)</span>`)}
        ${ln('sc3', `<span class="gr">${ICON.check}</span> Public link: <b class="cy" id="scUrl">https://my-demo.fabrich.site</b>`)}
      </div>
    </div>
    <div class="ill">${t('c.note')}</div>`

  sc.stag(sc.words('#shT1'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#shT2'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0.9, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 0.9)
  sc.T('#shWin', { o: [0, 1], y: [120, 0], rx: [14, 2], ry: [-24, -6], x: [90, 0] }, { at: 0.3, dur: 1.4, ease: 'expo' })
  sc.T('#shWin', { rx: [2, 1], ry: [-6, -2] }, { at: 1.7, dur: 22, ease: 'out' })
  sc.T('#shSub', { o: [0, 1], y: [20, 0] }, { at: 2, dur: 0.6, ease: 'expo' })
  sc.stag(Array.from({ length: 4 }, (_, i) => `#shc${i}`), { s: [0.4, 1], o: [0, 1] }, { at: 2.8, dur: 0.5, gap: 0.45, ease: 'back' })
  ;[2.8, 3.25, 3.7, 4.15].forEach((b) => sc.sfx('tick', b))

  sc.type('#shCmd1', 'dpl start -n web npm start', 2.6, 22)
  ;[['#sh1', 5.2], ['#shL2', 6.2], ['#sh2', 7.8], ['#sh3', 8.1]].forEach(([sel, at]) => {
    sc.T(sel, { o: [0, 1], x: [-14, 0] }, { at, dur: 0.3, ease: 'out' })
    sc.sfx('tick', at)
  })
  sc.type('#shCmd2', 'dpl ps', 6.4, 18)
  sc.T('#shTab2', { s: [0.5, 1], o: [0, 1] }, { at: 8.8, dur: 0.5, ease: 'back' })
  sc.sfx('tick', 8.8)

  sc.T('#shLinks', { y: [60, 0], o: [0, 1] }, { at: 9.6, dur: 0.7, ease: 'expo' })
  sc.sfx('whoosh', 9.5)
  sc.type('#shName', 'my-demo', 10.8, 8)
  ;[['#lkc1', 12.8], ['#lkc2', 13.6]].forEach(([sel, at]) => {
    sc.T(sel, { o: [0, 1], x: [-12, 0] }, { at, dur: 0.3, ease: 'out' })
    sc.sfx('tick', at)
  })
  sc.T('#lkBtn', { s: [1, 0.93] }, { at: 14.6, dur: 0.1, ease: 'out' })
  sc.T('#lkBtn', { s: [0.93, 1] }, { at: 14.7, dur: 0.4, ease: 'back' })
  sc.sfx('hit', 14.65)
  sc.T('#lkRes', { s: [0.6, 1], o: [0, 1] }, { at: 15, dur: 0.6, ease: 'back' })
  sc.T('#lkUrl', { hl: [0, 1] }, { at: 15.4, dur: 0.5, ease: 'out' })
  sc.sfx('hit', 15.1)

  sc.T('#shCli', { x: [-90, 0], o: [0, 1] }, { at: 16.6, dur: 0.8, ease: 'expo' })
  sc.sfx('whoosh', 16.5)
  sc.type('#shCmd3', 'deplay share 3000 --name my-demo', 17.4, 20)
  ;[['#sc1', 20.6], ['#sc2', 21.3], ['#sc3', 22]].forEach(([sel, at]) => {
    sc.T(sel, { o: [0, 1], x: [-12, 0] }, { at, dur: 0.3, ease: 'out' })
    sc.sfx('tick', at)
  })
  sc.T('#scUrl', { hl: [0, 1] }, { at: 22, dur: 0.5, ease: 'out' })
  sc.sfx('hit', 22)
  sc.T('.ill', { o: [0, 1] }, { at: 2, dur: 0.5 })
}, { label: t('lb.shell'), enter: 'push' })

/* ───────────── 7. Les buckets ───────────── */
D.scene('bucket', 36, 4, (sc) => {
  const rows = [
    ['f', ICON.folder, 'images', '—', '2 h ago'],
    ['f', ICON.folder, 'docs', '—', '1 h ago'],
    ['i', ICON_IMG, 'logo.png', '48 KB', '12 min ago'],
    ['v', ICON_FILM, 'intro.mp4', '2.1 MB', '12 min ago'],
    ['', ICON_DOC, 'notes.md', '2.4 KB', '5 min ago'],
    ['', ICON_DOC, 'report.pdf', '394 KB', 'just now'],
  ]
  sc.el.innerHTML = `
    <div class="dots"></div>
    <div class="bk-title"><div id="bkT1">${t('bk.t1')}</div><div id="bkT2" class="grad">${t('bk.t2')}</div></div>
    <div class="bk-sub" id="bkSub">${t('bk.sub')}</div>
    <div class="bk-chips">${t('bk.chips').map((c, i) => `<span id="bkc${i}">${c}</span>`).join('')}</div>
    <div class="bk-persp"><div class="bk-win" id="bkWin">
      <div class="sh-top"><i class="r"></i><i class="y"></i><i class="g"></i><span class="sh-url">ondeplay.fabrich.site/buckets/assets</span></div>
      <div class="bk-body">
        <div class="bk-kick"><span class="ico">${ICON_DB}</span>Bucket</div>
        <div class="bk-name">assets</div>
        <div class="bk-usage"><span><b id="bkSize">6.0 MB</b> in <span id="bkFiles">5</span> files</span><span class="bk-meter"><i id="bkMeter"></i></span><span>files up to 100 MB</span></div>
        <div class="bk-btns"><span>New folder</span><span>Upload folder</span><span class="p">Upload files</span></div>
        <div class="bk-crumb">assets</div>
        <div class="bk-table">
          <div class="bk-row"><span></span><span>Name</span><span>Size</span><span>Modified</span></div>
          ${rows.map(([cls, icon, name, size, when], i) => `<div class="bk-row ${name === 'logo.png' ? 'sel' : ''}" id="bkr${i}"><span class="ic ${cls}">${icon}</span><span>${name}</span><span class="sz">${size}</span><span class="md">${when}</span></div>`).join('')}
        </div>
        <div class="bk-bar" id="bkBar"><span>1 selected</span><span class="b">Download</span><span class="b">Move</span><span class="b">Copy</span><span class="b">Share</span></div>
      </div>
      <div class="bk-up" id="bkUp">
        <h6><span class="ico">${ICON_UP}</span><span id="bkUpT">Uploading 2 files</span></h6>
        <div class="it"><div class="l"><span>report.pdf</span><em id="bkP1t">0%</em></div><div class="bar"><i id="bkP1"></i></div></div>
        <div class="it"><div class="l"><span>notes.md</span><em id="bkP2t">0%</em></div><div class="bar"><i id="bkP2"></i></div></div>
      </div>
      <div class="bk-dlg" id="bkDlg">
        <h6>Share “logo.png”</h6>
        <p>Anyone with a link can download this file, without signing in. Revoke a link at any time.</p>
        <div class="bk-link"><b id="bkUrl">https://ondeplay.fabrich.site/s/9fK2xQ7a…</b><em>expires in 24 h</em></div>
      </div>
    </div></div>
    <div class="ill">${t('c.note')}</div>`

  sc.stag(sc.words('#bkT1'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words('#bkT2'), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0.8, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 0.8)
  sc.T('#bkWin', { o: [0, 1], y: [120, 0], rx: [12, 2], ry: [-22, -6], x: [90, 0] }, { at: 0.3, dur: 1.3, ease: 'expo' })
  sc.T('#bkWin', { rx: [2, 1], ry: [-6, -2] }, { at: 1.6, dur: 14, ease: 'out' })
  sc.T('#bkSub', { o: [0, 1], y: [20, 0] }, { at: 1.6, dur: 0.6, ease: 'expo' })
  sc.stag(Array.from({ length: 4 }, (_, i) => `#bkc${i}`), { s: [0.4, 1], o: [0, 1] }, { at: 12.4, dur: 0.5, gap: 0.4, ease: 'back' })
  ;[12.4, 12.8, 13.2, 13.6].forEach((b) => sc.sfx('tick', b))

  sc.stag(Array.from({ length: 5 }, (_, i) => `#bkr${i}`), { x: [40, 0], o: [0, 1] }, { at: 1.8, dur: 0.4, gap: 0.3, ease: 'out' })
  ;[1.8, 2.1, 2.4, 2.7, 3].forEach((b) => sc.sfx('tick', b))
  sc.T('#bkMeter', { p: [0, 1] }, { at: 1.8, dur: 0.1, ease: 'lin' })
  sc.T('#bkr5', { x: [40, 0], o: [0, 1] }, { at: 7.8, dur: 0.4, ease: 'out' })
  sc.sfx('tick', 7.8)
  sc.count('#bkFiles', 5, 6, 7.8, 0.3, (n) => Math.round(n).toString(), 'lin')

  sc.T('#bkUp', { y: [60, 0], o: [0, 1] }, { at: 4.2, dur: 0.6, ease: 'expo' })
  sc.sfx('whoosh', 4.1)
  sc.T('#bkP1', { p: [0, 100] }, { at: 4.8, dur: 3, ease: 'io' })
  sc.T('#bkP2', { p: [0, 100] }, { at: 5.2, dur: 1.6, ease: 'io' })
  sc.count('#bkP1t', 0, 100, 4.8, 3, (n) => `${Math.round(n)}%`, 'io')
  sc.count('#bkP2t', 0, 100, 5.2, 1.6, (n) => `${Math.round(n)}%`, 'io')
  sc.T('#bkUp', { y: [0, 40], o: [1, 0] }, { at: 8.6, dur: 0.5, ease: 'in' })

  sc.T('#bkBar', { y: [20, 0], o: [0, 1] }, { at: 9.2, dur: 0.5, ease: 'expo' })
  sc.T('#bkr2', { hl: [0, 1] }, { at: 9.2, dur: 0.4, ease: 'out' })
  sc.sfx('hit', 9.2)

  sc.T('#bkDlg', { s: [0.85, 1], o: [0, 1], y: [30, 0] }, { at: 10.6, dur: 0.6, ease: 'back' })
  sc.sfx('hit', 10.6)
  sc.T('#bkUrl', { hl: [0, 1] }, { at: 11.6, dur: 0.5, ease: 'out' })
  sc.sfx('tick', 11.6)
  sc.T('.ill', { o: [0, 1] }, { at: 2, dur: 0.5 })
}, { label: t('lb.bucket'), enter: 'wipe' })
