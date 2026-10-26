/* Scènes 8 à 10 : les domaines personnalisés, le déploiement par push avec retour arrière, la surveillance avec alertes.
   Les temps sont en battements depuis le début de chaque scène (1 mesure = 4 battements = 2 s).
   Les interfaces sont des maquettes animées : les libellés sont ceux de l'application, les noms, dates et durées sont d'exemple. */
const ICON_LOCK = ICON.lock
const ICON_MAIL = svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>')
const ICON_HOOK = svg('<path d="M10 14a3 3 0 1 1 4.2-4.2M14 10l4-7M8 16l-4 6M6 12a5 5 0 0 0 9 3h7"/>')
const ICON_CLOCK = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>')
const ICON_UNDO = svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>')

// cadre de fenêtre commun aux trois scènes (barre d'adresse comprise)
const winTop = (url) => `<div class="nw-top"><i class="r"></i><i class="y"></i><i class="g"></i><span class="nw-url">${url}</span></div>`
const titleBlock = (p, t1, t2) => `<div class="nw-title"><div id="${p}T1">${t1}</div><div id="${p}T2" class="grad">${t2}</div></div>`
const chipsBlock = (p, list) => `<div class="nw-chips">${list.map((c, i) => `<span id="${p}c${i}">${c}</span>`).join('')}</div>`

// titre, sous-titre et pastilles : même mise en scène pour les trois
function intro(sc, p, count) {
  sc.stag(sc.words(`#${p}T1`), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.stag(sc.words(`#${p}T2`), { y: [120, 0], o: [0, 1], b: [14, 0] }, { at: 0.9, dur: 0.7, gap: 0.2, ease: 'expo' })
  sc.sfx('hit', 0); sc.sfx('hit', 0.9)
  sc.T(`#${p}Win`, { o: [0, 1], y: [120, 0], rx: [14, 2], ry: [-24, -6], x: [90, 0] }, { at: 0.3, dur: 1.4, ease: 'expo' })
  sc.T(`#${p}Win`, { rx: [2, 1], ry: [-6, -2] }, { at: 1.7, dur: 14, ease: 'out' })
  sc.T(`#${p}Sub`, { o: [0, 1], y: [20, 0] }, { at: 2, dur: 0.6, ease: 'expo' })
  sc.stag(Array.from({ length: count }, (_, i) => `#${p}c${i}`), { s: [0.4, 1], o: [0, 1] }, { at: 2.8, dur: 0.5, gap: 0.45, ease: 'back' })
  for (let i = 0; i < count; i++) sc.sfx('tick', 2.8 + i * 0.45)
  sc.T('.ill', { o: [0, 1] }, { at: 2, dur: 0.5 })
}

const pop = (sc, sel, at, from = 0.6) => sc.T(sel, { o: [0, 1], s: [from, 1] }, { at, dur: 0.55, ease: 'back' })
const rise = (sc, sel, at, y = 30) => sc.T(sel, { o: [0, 1], y: [y, 0] }, { at, dur: 0.6, ease: 'expo' })
const slideIn = (sc, sel, at) => sc.T(sel, { o: [0, 1], x: [-14, 0] }, { at, dur: 0.3, ease: 'out' })

/* ───────────── 8. Votre domaine ───────────── */
D.scene('domain', 40, 4, (sc) => {
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    ${titleBlock('dm', t('dm.t1'), t('dm.t2'))}
    <div class="nw-sub" id="dmSub">${t('dm.sub')}</div>
    ${chipsBlock('dm', t('dm.chips'))}
    <div class="nw-persp"><div class="nw-win" id="dmWin">
      ${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="nw-h"><b>Custom domains</b><span>Serve this project on your own domain, with a free HTTPS certificate that renews by itself.</span></div>
        <div class="dm-form">
          <span class="dm-f"><label>Domain</label><i><span class="typing keep" id="dmIn"></span></i></span>
          <span class="dm-add" id="dmAdd">Add domain</span>
        </div>
        <div class="dm-row" id="dmRow">
          <i class="dm-dot" id="dmDot"></i>
          <div class="dm-name"><b>www.monsite.com</b><em id="dmCert">HTTPS certificate valid until Jan 24, 2027, renewed automatically.</em></div>
          <span class="dm-sts">
            <span class="chip3 warn" id="dmS1">Waiting for DNS</span>
            <span class="chip3 acc" id="dmS2">Setting up HTTPS</span>
            <span class="chip3 on" id="dmS3">Active</span>
          </span>
        </div>
        <div class="dm-dns" id="dmDns">
          <div class="dm-step" id="dmStep1"><p><b>1.</b> Prove you own it: add this TXT record at your DNS provider<span class="dm-ok" id="dmOk1">${ICON.check}</span></p>
            <div class="dm-kv"><span>Type</span><i>TXT</i><span>Name</span><i>_deplay-challenge.www.monsite.com</i><span>Value</span><i>deplay-verify=7f3a9c21e0b4</i></div></div>
          <div class="dm-step" id="dmStep2"><p><b>2.</b> Point the domain to Deplay<span class="dm-ok" id="dmOk2">${ICON.check}</span></p>
            <div class="dm-kv"><span>Type</span><i>CNAME</i><span>Name</span><i>www</i><span>Value</span><i>portfolio.fabrich.site</i></div></div>
        </div>
        <div class="dm-bar" id="dmBar"><i></i></div>
        <div class="dm-browser" id="dmBrowser">
          <span class="bw-lock">${ICON_LOCK}</span><span class="bw-url"><u>https://</u>www.monsite.com</span><em>Secure</em>
        </div>
      </div>
    </div></div>
    <div class="ill">${t('c.note')}</div>`

  intro(sc, 'dm', 3)
  sc.type('#dmIn', 'www.monsite.com', 3.2, 14)
  sc.T('#dmAdd', { s: [1, 0.93] }, { at: 5.5, dur: 0.1, ease: 'out' })
  sc.T('#dmAdd', { s: [0.93, 1] }, { at: 5.6, dur: 0.4, ease: 'back' })
  sc.sfx('hit', 5.55)
  rise(sc, '#dmRow', 6, 24)
  sc.T('#dmS1', { o: [0, 1] }, { at: 6.1, dur: 0.3 })
  rise(sc, '#dmDns', 6.5, 40)
  sc.sfx('whoosh', 6.4)
  sc.T('#dmStep1', { o: [0.35, 1] }, { at: 6.7, dur: 0.4 })
  sc.T('#dmStep2', { o: [0.35, 1] }, { at: 6.9, dur: 0.4 })
  pop(sc, '#dmOk1', 8.2, 0.2); sc.sfx('tick', 8.2)
  pop(sc, '#dmOk2', 9.2, 0.2); sc.sfx('tick', 9.2)
  // état : en attente → HTTPS en cours → actif
  sc.T('#dmS1', { o: [1, 0], y: [0, -10] }, { at: 9.8, dur: 0.25 })
  sc.T('#dmS2', { o: [0, 1], y: [10, 0] }, { at: 9.9, dur: 0.3, ease: 'out' })
  sc.T('#dmBar', { o: [0, 1] }, { at: 9.9, dur: 0.3 })
  sc.T('#dmBar', { p: [0, 100] }, { at: 10, dur: 3.2, ease: 'lin' })
  sc.T('#dmDot', { k: [0, 0] }, { at: 0, dur: 0.01 })
  sc.T('#dmS2', { o: [1, 0], y: [0, -10] }, { at: 13.3, dur: 0.25 })
  sc.T('#dmBar', { o: [1, 0] }, { at: 13.3, dur: 0.3 })
  sc.T('#dmS3', { o: [0, 1], s: [0.5, 1] }, { at: 13.4, dur: 0.6, ease: 'elastic' })
  sc.T('#dmDot', { k: [0, 1] }, { at: 13.4, dur: 0.3 })
  sc.sfx('hit', 13.4)
  sc.T('#dmCert', { o: [0, 1] }, { at: 13.8, dur: 0.5 })
  sc.T('#dmDns', { o: [1, 0], y: [0, 14] }, { at: 13.6, dur: 0.6, ease: 'io' })
  pop(sc, '#dmBrowser', 14, 0.8)
  sc.T('#dmBrowser', { hl: [0, 1] }, { at: 14.4, dur: 0.6, ease: 'out' })
  sc.sfx('hit', 14.1)
}, { label: t('lb.domain'), enter: 'wipe' })

/* ───────────── 9. Un push, et retour arrière ───────────── */
D.scene('auto', 44, 4, (sc) => {
  const rows = [
    ['e4f7d21', 'main', 'GitHub push', '38 s', 'just now'],
    ['a1c9e02', 'main', 'GitHub push', '41 s', '2 hours ago'],
    ['b7d41f0', 'main', 'Manual', '36 s', 'yesterday'],
    ['c93e1aa', 'main', 'Manual', '44 s', '3 days ago'],
  ]
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    ${titleBlock('au', t('au.t1'), t('au.t2'))}
    <div class="nw-sub" id="auSub">${t('au.sub')}</div>
    ${chipsBlock('au', t('au.chips'))}
    <div class="nw-persp"><div class="nw-win" id="auWin">
      ${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="au-git" id="auGit">
          <span class="gt-ic">${ICON_HOOK}</span>
          <div class="gt-l"><div><span class="pr">~/portfolio</span> <span class="ps">$</span> <span class="typing keep" id="auCmd"></span></div>
            <div class="gt-ping" id="auPing">${ICON.check} Webhook received · push on <b>main</b> · deployment queued</div></div>
        </div>
        <div class="nw-h au-h"><b>Versions</b><span>Put an earlier version back online in one click, without rebuilding.</span></div>
        <div class="au-list" id="auList">
          ${rows.map((r, i) => `<div class="au-row" id="auR${i}">
            <i class="au-dot" id="auD${i}"></i>
            <div class="au-main"><p><span class="au-t">${r[4]}</span>
              <span class="chip3 on" id="auLive${i}">Live</span>
              <span class="chip3 acc" id="auBld${i}">Building…</span>
              ${r[2] === 'Manual' ? '' : `<span class="chip3 mut">${r[2]}</span>`}<span class="chip3 acc" id="auRb${i}">Rollback</span></p>
              <p class="au-s"><span>${r[1]}</span> · <span>${r[0]}</span> · ${r[3]}</p></div>
            <span class="au-btn">Logs</span>
            <span class="au-btn rb" id="auBtn${i}">${ICON_UNDO} Roll back</span>
          </div>`).join('')}
        </div>
        <div class="au-toast" id="auToast"><span class="ico">${ICON.check}</span><div><b>Back online in 2 seconds</b><em>Nothing was rebuilt. Your current environment variables are used.</em></div></div>
        <svg class="cursor" id="auCur" width="34" height="34" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>
        <i class="rip" id="auRip"></i>
      </div>
    </div></div>
    <div class="ill">${t('c.note')}</div>`

  intro(sc, 'au', 3)
  // le dépôt existant : les trois versions plus anciennes sont déjà là, l'ancienne « Live » est la deuxième ligne
  for (let i = 1; i < 4; i++) { sc.T(`#auR${i}`, { o: [0, 1], y: [16, 0] }, { at: 2.6 + i * 0.3, dur: 0.5, ease: 'expo' }) }
  sc.hide('#auR0'); sc.hide('#auLive0'); sc.hide('#auBld0'); sc.hide('#auRb0'); sc.hide('#auLive2'); sc.hide('#auLive3'); sc.hide('#auBld1'); sc.hide('#auBld2'); sc.hide('#auBld3')
  sc.hide('#auRb1'); sc.hide('#auRb2'); sc.hide('#auRb3'); sc.hide('#auToast'); sc.hide('#auRip'); sc.hide('#auCur'); sc.hide('#auPing')
  sc.hide('#auBtn0'); sc.hide('#auBtn1')
  sc.T('#auBtn1', { o: [0, 1] }, { at: 9.5, dur: 0.4 })
  sc.T('#auLive1', { o: [0, 1] }, { at: 3.4, dur: 0.3 })

  // git push → webhook
  sc.T('#auGit', { o: [0, 1], y: [-20, 0] }, { at: 4, dur: 0.6, ease: 'expo' })
  sc.type('#auCmd', 'git push origin main', 4.6, 16)
  sc.T('#auPing', { o: [0, 1], x: [-14, 0] }, { at: 7, dur: 0.35, ease: 'out' })
  sc.sfx('hit', 7)
  // nouvelle version : Building → Live ; l'ancienne perd « Live »
  sc.T('#auR0', { o: [0, 1], y: [-24, 0] }, { at: 7.6, dur: 0.6, ease: 'expo' })
  sc.sfx('whoosh', 7.5)
  sc.T('#auBld0', { o: [0, 1] }, { at: 7.7, dur: 0.3 })
  sc.T('#auBld0', { o: [1, 0], y: [0, -8] }, { at: 9.2, dur: 0.25 })
  sc.T('#auLive0', { o: [0, 1], s: [0.5, 1] }, { at: 9.3, dur: 0.6, ease: 'elastic' })
  sc.T('#auLive1', { o: [1, 0] }, { at: 9.3, dur: 0.3 })
  sc.sfx('hit', 9.3)
  // retour arrière sur la ligne 3 (b7d41f0)
  sc.T('#auGit', { o: [1, 0.15], y: [0, -6] }, { at: 10, dur: 0.6, ease: 'io' })
  sc.T('#auCur', { o: [0, 1], x: [520, 520], y: [520, 520] }, { at: 10, dur: 0.3, ease: 'out' })
  sc.T('#auCur', { x: [520, 895], y: [520, 444] }, { at: 10.2, dur: 1.3, ease: 'io' })
  sc.T('#auBtn2', { br: [1, 1.5] }, { at: 11.4, dur: 0.2, ease: 'out' })
  sc.T('#auCur', { s: [1, 0.78] }, { at: 11.7, dur: 0.08, ease: 'lin' })
  sc.T('#auCur', { s: [0.78, 1] }, { at: 11.78, dur: 0.25, ease: 'back' })
  sc.T('#auRip', { o: [0.9, 0], s: [0.1, 2.4], x: [895, 895], y: [444, 444] }, { at: 11.7, dur: 0.7, ease: 'out' })
  sc.sfx('tick', 11.7)
  sc.T('#auCur', { o: [1, 0] }, { at: 12.2, dur: 0.3 })
  sc.T('#auLive0', { o: [1, 0] }, { at: 12.3, dur: 0.3 })
  sc.T('#auLive2', { o: [0, 1], s: [0.5, 1] }, { at: 12.4, dur: 0.6, ease: 'elastic' })
  sc.T('#auRb2', { o: [0, 1] }, { at: 12.5, dur: 0.3 })
  sc.sfx('hit', 12.4)
  sc.T('#auToast', { o: [0, 1], y: [30, 0], s: [0.92, 1] }, { at: 12.8, dur: 0.7, ease: 'expo' })
  sc.T('#auToast', { hl: [0, 1] }, { at: 13.2, dur: 0.5, ease: 'out' })
}, { label: t('lb.auto'), enter: 'push' })

/* ───────────── 10. Surveillance, alertes, tâches planifiées ───────────── */
D.scene('watch', 48, 4, (sc) => {
  // une barre par heure sur 24 h ; l'incident tombe sur les barres 19 à 21
  const bars = Array.from({ length: 24 }, (_, i) => `<i id="wtB${i}"></i>`).join('')
  sc.el.innerHTML = `
    <div class="grid-bg"></div>
    ${titleBlock('wt', t('wt.t1'), t('wt.t2'))}
    <div class="nw-sub" id="wtSub">${t('wt.sub')}</div>
    ${chipsBlock('wt', t('wt.chips'))}
    <div class="nw-persp"><div class="nw-win" id="wtWin">
      ${winTop('ondeplay.fabrich.site/projects/portfolio')}
      <div class="nw-body">
        <div class="wt-head"><div class="nw-h"><b>Uptime</b><span>Deplay requests your address every minute. After 3 failures in a row it counts as down.</span></div>
          <span class="wt-sts"><span class="chip3 on" id="wtUp">Up</span><span class="chip3 bad" id="wtDown">Down</span></span></div>
        <div class="wt-stats" id="wtStats">
          <div><span>Availability, 24 h</span><b id="wtAv">100%</b></div>
          <div><span>Average response</span><b>142 ms</b></div>
          <div><span>Last check</span><b>1 minute ago</b></div>
        </div>
        <div class="wt-bars" id="wtBars">${bars}</div>
        <p class="wt-scale"><span>24 h ago</span><span>now</span></p>
        <div class="wt-notes">
          <div class="wt-card" id="wtMail"><div class="wc-h"><span class="ico">${ICON_MAIL}</span><b>E-mail</b></div>
            <p class="wc-t bad" id="wtMailD">portfolio is down</p><p class="wc-s" id="wtMailS">It did not answer for 3 minutes in a row.</p>
            <p class="wc-t ok" id="wtMailR">${ICON.check} portfolio is back · down for 7 min</p></div>
          <div class="wt-card" id="wtHook"><div class="wc-h"><span class="ico">${ICON_HOOK}</span><b>Slack · Discord</b></div>
            <p class="wc-t bad" id="wtHookD">portfolio is down</p><p class="wc-s" id="wtHookS">https://portfolio.fabrich.site</p>
            <p class="wc-t ok" id="wtHookR">${ICON.check} portfolio is back · down for 7 min</p></div>
        </div>
        <div class="wt-cron" id="wtCron">
          <span class="ico cr-ic">${ICON_CLOCK}</span>
          <div class="cr-m"><b>Scheduled tasks</b><span>nightly-cleanup · <i>0 3 * * *</i> · GET /api/cleanup</span></div>
          <span class="chip3 on" id="wtRun">Last run OK · 03:00</span>
        </div>
      </div>
    </div></div>
    <div class="ill">${t('c.note')}</div>`

  intro(sc, 'wt', 4)
  for (let i = 0; i < 24; i++) sc.hide(`#wtB${i}`)
  sc.stag(Array.from({ length: 24 }, (_, i) => `#wtB${i}`), { o: [0, 1], sy: [0.05, 1] }, { at: 3.2, dur: 0.4, gap: 0.12, ease: 'out' })
  for (let i = 0; i < 24; i += 4) sc.sfx('tick', 3.2 + i * 0.12)
  sc.T('#wtStats', { o: [0, 1], y: [16, 0] }, { at: 2.8, dur: 0.6, ease: 'expo' })
  sc.hide('#wtDown'); sc.hide('#wtMail'); sc.hide('#wtHook'); sc.hide('#wtCron')
  sc.hide('#wtMailR'); sc.hide('#wtHookR')
  // incident : trois barres rouges, l'état passe à « Down », deux alertes partent
  for (const i of [19, 20, 21]) sc.T(`#wtB${i}`, { k: [0, 1] }, { at: 6.4 + (i - 19) * 0.25, dur: 0.25, ease: 'out' })
  sc.T('#wtUp', { o: [1, 0], y: [0, -10] }, { at: 7.2, dur: 0.25 })
  sc.T('#wtDown', { o: [0, 1], s: [0.5, 1] }, { at: 7.3, dur: 0.6, ease: 'elastic' })
  sc.T('#wtAv', { o: [1, 1] }, { at: 0, dur: 0.01 })
  sc.count('#wtAv', 100, 97.9, 7.3, 0.8, (n) => `${n.toFixed(1).replace('.0', '')}%`)
  sc.sfx('hit', 7.3)
  sc.T('#wtMail', { o: [0, 1], y: [30, 0] }, { at: 8, dur: 0.6, ease: 'expo' })
  sc.T('#wtHook', { o: [0, 1], y: [30, 0] }, { at: 8.5, dur: 0.6, ease: 'expo' })
  sc.sfx('whoosh', 7.9); sc.sfx('tick', 8.6)
  // retour à la normale
  sc.T('#wtDown', { o: [1, 0], y: [0, -10] }, { at: 10.4, dur: 0.25 })
  sc.T('#wtUp', { o: [0, 1], s: [0.5, 1] }, { at: 10.5, dur: 0.6, ease: 'elastic' })
  sc.sfx('hit', 10.5)
  for (const id of ['#wtMailR', '#wtHookR']) sc.T(id, { o: [0, 1], x: [-14, 0] }, { at: 10.9 + (id === '#wtHookR' ? 0.4 : 0), dur: 0.35, ease: 'out' })
  sc.T('#wtMail', { hl: [0, 1] }, { at: 10.9, dur: 0.5 })
  // tâche planifiée
  sc.T('#wtCron', { o: [0, 1], y: [30, 0] }, { at: 12.2, dur: 0.7, ease: 'expo' })
  sc.sfx('whoosh', 12.1)
  sc.T('#wtRun', { s: [0.6, 1] }, { at: 13.2, dur: 0.6, ease: 'back' })
  sc.sfx('tick', 13.2)
}, { label: t('lb.watch'), enter: 'zoom' })
