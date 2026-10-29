// Analyse du contenu publié par les utilisateurs : sites statiques (hameçonnage, mineurs de cryptomonnaie dans les pages, exécutables
// déguisés, redirections) et sources des web services (mineurs, shells inversés, outils d'attaque). Heuristiques : un constat est une
// raison de regarder, jamais une preuve ; l'administrateur décide (suspension) depuis la page Threats.
// Module sans dépendance : testé seul (tests/content-scan.test.mjs), utilisé par le worker.
import { readdir, readFile, stat, open } from 'node:fs/promises'
import { join, extname, relative } from 'node:path'

const MAX_FILES = 4000
const MAX_TEXT = 1_500_000
const MAX_TOTAL = 300 * 1024 * 1024

const MINER_SCRIPT = /(?:coinhive|coin-hive|cryptoloot|crypto-loot|webminerpool|jsecoin|authedmine|minero\.cc|deepminer|coinimp|cryptonight|monerominer|new\s+CoinHive|CoinHive\.Anonymous|miner\.start\(|webmr\.js|ppoi\.org|stratum\+(?:tcp|ssl))/i
const MINER_BINARY = /(?:xmrig|stratum\+(?:tcp|ssl)|--donate-level|cryptonight|randomx|minerd|nicehash|minexmr|supportxmr|moneroocean)/i
const REVERSE_SHELL = /(?:\/dev\/tcp\/\d|bash\s+-i\s*>&|\bnc(?:at)?\s+-[a-z]*e\s+\/bin\/(?:ba)?sh|socat\s+\S*exec:|pty\.spawn\(["']\/bin\/(?:ba)?sh|mkfifo\s+\S+\s*;\s*nc)/i
const ATTACK_TOOL = /(?:\bslowloris\b|\bhping3?\b|\bmasscan\b|\bUDP[\s_-]?flood|\bSYN[\s_-]?flood|\bddos\b|\bbotnet\b|\bbooter\b|\bstresser\b|\bmsfvenom\b|\bmetasploit\b|\bhydra\s+-[lLpP]|\bsqlmap\b|\bLOIC\b|\bHOIC\b)/i
const OBFUSCATED = [/eval\s*\(\s*(?:atob|unescape|decodeURIComponent)\s*\(/, /document\.write\s*\(\s*unescape\s*\(/, /new\s+Function\s*\(\s*atob\s*\(/, /String\.fromCharCode\s*\((?:\s*\d+\s*,){40,}/, /[A-Za-z0-9+/=]{6000,}/]
const WEBSHELL = /(?:eval\s*\(\s*base64_decode|FilesMan|c99shell|r57shell|WSO\s*\d|b374k|\$_(?:POST|REQUEST|GET)\s*\[[^\]]+\]\s*\)\s*;?\s*(?:system|passthru|shell_exec|exec)\s*\()/i

const BRANDS = ['paypal', 'apple id', 'icloud', 'microsoft', 'office 365', 'outlook', 'google', 'gmail', 'facebook', 'instagram', 'netflix', 'amazon', 'binance', 'coinbase', 'metamask', 'trust wallet', 'blockchain.com', 'chase', 'wells fargo', 'bank of america', 'hsbc', 'dhl', 'fedex', 'orange money', 'mvola', 'airtel money', 'airtel', 'telma', 'whatsapp', 'telegram', 'steam', 'roblox', 'linkedin', 'dropbox', 'docusign', 'impots.gouv', 'ameli', 'la poste', 'crédit agricole', 'bnp paribas', 'société générale', 'banque postale', 'caf.fr', 'github', 'webmail', 'cpanel', 'sign in to your account']
const PHISH_PHRASES = [/verify (?:your|the) (?:account|identity)/i, /account (?:has been |is |was )?(?:suspended|limited|locked|disabled|on hold)/i, /unusual (?:sign[- ]?in )?activity/i, /confirm your (?:identity|account|password|payment)/i, /update your (?:payment|billing|account) (?:information|details)/i, /your password (?:will )?expires?/i, /v[ée]rifi(?:ez|cation) (?:de )?(?:votre|vos)/i, /compte (?:a été )?(?:suspendu|bloqu[ée]|limit[ée])/i, /mettez à jour vos (?:informations|coordonn[ée]es)/i, /security (?:alert|warning|check)/i]
const EXFIL = /(?:api\.telegram\.org\/bot|discord(?:app)?\.com\/api\/webhooks|formsubmit\.co|formspree\.io|web3forms\.com|getform\.io|submit-form\.com|webhook\.site|requestbin|pipedream\.net|ngrok\.io)/i
const EXEC_EXT = new Set(['.exe', '.scr', '.bat', '.cmd', '.ps1', '.vbs', '.msi', '.jar', '.com', '.pif', '.hta', '.lnk'])
const SKIP_DIRS = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache', '.npm'])
const TEXT_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.json', '.txt', '.md', '.php', '.py', '.sh', '.ts', '.jsx', '.tsx', '.vue', '.svg', '.xml', '.yml', '.yaml', '.env', '.rb', '.pl', '.bash', '.cfg', '.conf', '.ini', ''])

/** Octets de tête d'un fichier → format exécutable, ou '' */
export function binaryKind(head) {
  if (head.length >= 4 && head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) return 'ELF'
  if (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) return 'Windows PE'
  if (head.length >= 4 && ((head[0] === 0xcf && head[1] === 0xfa && head[2] === 0xed && head[3] === 0xfe) || (head[0] === 0xca && head[1] === 0xfe && head[2] === 0xba && head[3] === 0xbe))) return 'Mach-O'
  return ''
}

/** Score d'hameçonnage d'une page HTML : { score, reasons } */
export function phishingScore(html) {
  const text = html.toLowerCase()
  const reasons = []
  let score = 0
  const password = /<input[^>]+type\s*=\s*["']?password/i.test(html)
  // Un formulaire qui poste vers Formspree, Telegram, etc. est en soi un schéma légitime très courant (contact d'un site
  // statique sans serveur) : seul le vol d'un mot de passe est un signal fort à lui seul. Les deux ensemble (connexion
  // qui part vers un relais externe) restent le schéma classique de l'hameçonnage.
  const exfil = EXFIL.test(html)
  if (password) { score += 4; reasons.push('password field') }
  if (exfil) { score += 2; reasons.push('sends data to a messaging bot or form-relay service') }
  if (!password && !exfil) return { score: 0, reasons: [] }
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.toLowerCase() ?? ''
  const brand = BRANDS.find((name) => title.includes(name))
  // Les mentions d'une marque ne comptent que dans le texte visible : une balise <link> ou <script> vers
  // fonts.googleapis.com ou gtag.js cite "google" dans son URL sans rapport avec une usurpation.
  const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase()
  if (brand) { score += 3; reasons.push(`“${brand}” in the page title`) }
  else {
    const mentioned = BRANDS.filter((name) => visible.split(name).length - 1 >= 3)
    if (mentioned.length) { score += 1; reasons.push(`mentions ${mentioned[0]} repeatedly`) }
  }
  const phrases = PHISH_PHRASES.filter((re) => re.test(html))
  if (phrases.length) { score += Math.min(3, phrases.length * 2); reasons.push('urgent account-verification wording') }
  const action = /<form[^>]+action\s*=\s*["']?(https?:\/\/[^"'\s>]+)/i.exec(html)?.[1]
  if (action) { score += 2; reasons.push(`form posts to ${action.slice(0, 60)}`) }
  return { score, reasons }
}

function scanText(path, text, mode, out) {
  const ext = extname(path).toLowerCase()
  const add = (rule, severity, label) => {
    const entry = out.get(rule) ?? { rule, severity, label, files: [] }
    if (entry.files.length < 8) entry.files.push(path)
    out.set(rule, entry)
  }
  if (MINER_SCRIPT.test(text) && (ext === '.js' || ext === '.html' || ext === '.htm' || ext === '.mjs' || mode === 'service')) add('miner', 'high', 'Crypto-mining code')
  if (mode === 'service') {
    if (MINER_BINARY.test(text) && !MINER_SCRIPT.test(text)) add('miner', 'high', 'Crypto-mining code')
    if (REVERSE_SHELL.test(text)) add('reverse-shell', 'medium', 'Reverse-shell code')
    if (ATTACK_TOOL.test(text)) add('attack-tool', 'medium', 'Attack tooling (flooding, scanning, brute force)')
  }
  if (WEBSHELL.test(text)) add('webshell', 'medium', 'Web-shell signature')
  if (ext === '.html' || ext === '.htm') {
    const phish = phishingScore(text)
    if (phish.score >= 5) {
      add('phishing', phish.score >= 7 ? 'high' : 'medium', `Looks like a phishing page (${phish.reasons.join('; ')})`)
      out.get('phishing').score = Math.max(out.get('phishing').score ?? 0, phish.score)
    }
    const stripped = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    if (stripped.length < 200 && (/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]+url\s*=\s*https?:\/\//i.test(text) || /(?:window|document|top)\.location(?:\.href|\.replace)?\s*(?:=|\()\s*["']https?:\/\//i.test(text))) {
      add('redirector', 'medium', 'Empty page that redirects visitors elsewhere')
    }
  }
  if ((ext === '.js' || ext === '.html' || ext === '.htm' || ext === '.mjs') && OBFUSCATED.filter((re) => re.test(text)).length >= 2) add('obfuscated', 'medium', 'Heavily obfuscated script loader')
}

/**
 * Analyse un dossier. `mode` : « site » (fichiers publiés) ou « service » (sources d'un web service).
 * Renvoie { findings: [{ rule, severity, label, files, score? }], scanned, skipped }.
 */
export async function scanDirectory(dir, { mode = 'site', maxFiles = MAX_FILES } = {}) {
  const found = new Map()
  let scanned = 0
  let skipped = 0
  let total = 0
  const queue = [dir]
  while (queue.length && scanned < maxFiles && total < MAX_TOTAL) {
    const current = queue.shift()
    let entries
    try { entries = await readdir(current, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const full = join(current, entry.name)
      const path = relative(dir, full)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) queue.push(full)
        continue
      }
      if (!entry.isFile()) continue
      if (scanned >= maxFiles) { skipped++; continue }
      scanned++
      const ext = extname(entry.name).toLowerCase()
      let info
      try { info = await stat(full) } catch { continue }
      total += info.size
      let head = Buffer.alloc(0)
      try {
        const handle = await open(full, 'r')
        try {
          const buffer = Buffer.alloc(Math.min(8, info.size))
          if (buffer.length) await handle.read(buffer, 0, buffer.length, 0)
          head = buffer
        } finally { await handle.close() }
      } catch { continue }
      const kind = binaryKind(head)
      if (kind) {
        if (!['.exe', '.dll', '.so', '.bin', '.o', '.node', '.wasm', '.dylib', '.apk', '.jar', '.msi', ''].includes(ext) && mode === 'site') {
          const entryDisguised = found.get('disguised-binary') ?? { rule: 'disguised-binary', severity: 'high', label: `A ${kind} program disguised with another extension`, files: [] }
          if (entryDisguised.files.length < 8) entryDisguised.files.push(path)
          found.set('disguised-binary', entryDisguised)
        } else if (mode === 'site' && (ext === '.exe' || ext === '.msi' || kind === 'ELF' || kind === 'Windows PE')) {
          const executable = found.get('executable') ?? { rule: 'executable', severity: 'medium', label: 'Executable programs are hosted for download', files: [] }
          if (executable.files.length < 8) executable.files.push(path)
          found.set('executable', executable)
        }
        if (mode === 'service' && info.size < 8 * 1024 * 1024) {
          try {
            const raw = await readFile(full)
            if (MINER_BINARY.test(raw.toString('latin1'))) {
              const miner = found.get('miner') ?? { rule: 'miner', severity: 'high', label: 'Crypto-mining program', files: [] }
              if (miner.files.length < 8) miner.files.push(path)
              found.set('miner', miner)
            }
          } catch { /* illisible */ }
        }
        continue
      }
      if (mode === 'site' && EXEC_EXT.has(ext)) {
        const executable = found.get('executable') ?? { rule: 'executable', severity: 'medium', label: 'Executable programs are hosted for download', files: [] }
        if (executable.files.length < 8) executable.files.push(path)
        found.set('executable', executable)
        continue
      }
      if (!TEXT_EXT.has(ext) || info.size === 0) continue
      try {
        const handle = await open(full, 'r')
        try {
          const buffer = Buffer.alloc(Math.min(info.size, MAX_TEXT))
          await handle.read(buffer, 0, buffer.length, 0)
          scanText(path, buffer.toString('utf8'), mode, found)
        } finally { await handle.close() }
      } catch { skipped++ }
    }
  }
  return { findings: [...found.values()], scanned, skipped }
}

const TITLES = {
  miner: 'Crypto-mining code', phishing: 'Possible phishing page', executable: 'Executable files hosted', 'disguised-binary': 'Executable disguised as another file',
  redirector: 'Page that only redirects', obfuscated: 'Obfuscated script', webshell: 'Web-shell signature', 'reverse-shell': 'Reverse-shell code', 'attack-tool': 'Attack tooling',
}

/** Constats d'analyse → lignes de constats de sécurité (une par règle et par projet) */
export function toSecurityEvents(project, result, { mode = 'site' } = {}) {
  return result.findings.map((finding) => ({
    source: 'content',
    kind: `content.${finding.rule}`,
    severity: finding.severity,
    title: `${TITLES[finding.rule] ?? finding.rule} in ${mode === 'service' ? 'service' : 'site'} “${project.name}”`,
    detail: `${finding.label}. Files: ${finding.files.slice(0, 5).join(', ')}${finding.files.length > 5 ? '…' : ''}. This is an automatic heuristic: open the project, look at the files, and suspend it if it is abusive.`,
    subject: project.name,
    fingerprint: `content.${finding.rule}:${project.id}:${mode}`,
    count: 1,
    data: { projectId: project.id, project: project.name, owner: project.ownerId ?? '', files: finding.files, score: finding.score ?? null, mode },
  }))
}
