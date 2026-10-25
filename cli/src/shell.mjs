import { StringDecoder } from 'node:string_decoder'
import WebSocket from 'ws'
import { ApiError, createClient } from './api.mjs'
import { readLink } from './config.mjs'
import { c, confirm, interactive, log } from './ui.mjs'

const CLOSE_REASONS = {
  4401: 'The connection ticket was refused or expired. Run the command again.',
  4404: 'This project is no longer available.',
  4409: 'A shell is already open on another project of your account.',
  4429: 'The server has too many open shells right now. Try again in a few minutes.',
  4430: 'A session has at most 6 tabs.',
  4500: 'The shell could not be started.',
}

// Résultat de la vérification d'un lien, avant sa création : lignes à afficher et présence d'un blocage
export function describeCheck(result, request) {
  const lines = []
  let blocked = false
  const add = (good, text) => lines.push(`${good === true ? c.green('✔') : good === false ? c.red('✖') : c.yellow('!')} ${text}`)
  if (!result.portOk) { add(false, result.portError); blocked = true }
  if (!result.nameOk) { add(false, result.nameError); blocked = true }
  else add(true, result.name ? `${result.url} is available` : 'A random address will be used')
  if (!result.ttlOk) { add(false, 'Duration must be 15, 30, 60 or 120 minutes (or leave it out).'); blocked = true }
  if (result.alreadyShared) { add(false, `Port ${result.port} is already shared. Stop its link first.`); blocked = true }
  else if (result.full) { add(false, 'The session already has its maximum number of links. Stop one first.'); blocked = true }
  if (result.portOk && !blocked) {
    if (result.probe?.listening) add(true, `Your server answers on port ${result.port} (HTTP ${result.probe.status})`)
    else add(null, `Nothing answers on port ${result.port} yet. Start your server on 0.0.0.0:${result.port}; the link shows an error until then.`)
  }
  const summary = `${result.url ?? 'a random address'} · ${request.ttl ? `lasts ${request.ttl} min` : 'lasts while the shell is open'} · warning page ${request.warning === false ? 'off' : 'on'}`
  return { lines, blocked, summary }
}

// Une sortie de conteneur n'est pas de confiance : on retire l'écriture dans le presse-papiers (OSC 52) avant d'afficher.
// La fin d'une séquence peut arriver dans le morceau suivant : on garde le début en attente.
export function createOutputFilter() {
  let pending = ''
  const complete = /\x1b\]52;[^\x07\x1b]*(?:\x07|\x1b\\)/g
  const partialTail = /\x1b(?:\](?:5(?:2(?:;[^\x07\x1b]*)?)?)?)?$/
  return (chunk) => {
    let text = pending + chunk.toString('latin1')
    pending = ''
    text = text.replace(complete, '')
    const tail = text.match(partialTail)
    if (tail && tail[0].length > 1) {
      // Le début d'une séquence OSC 52 : on attend la suite, sans dépasser une taille raisonnable
      if (tail[0].length < 8192) {
        pending = tail[0]
        text = text.slice(0, -tail[0].length)
      } else {
        text = text.slice(0, -tail[0].length)
      }
    }
    return Buffer.from(text, 'latin1')
  }
}

// Projet demandé : par nom ou identifiant, sinon celui du dossier courant (.deplay/project.json)
async function resolveProject(client, target) {
  const { projects } = await client.projects()
  let wanted = target
  if (!wanted) {
    const link = await readLink(process.cwd()).catch(() => null)
    wanted = link?.projectId
  }
  if (!wanted) {
    const names = projects.map((project) => project.name).join(', ') || 'none yet'
    throw new Error(`Which project? Usage: deplay shell <project>\n    Your projects: ${names}`)
  }
  const project = projects.find((item) => item.name === wanted || item.id === wanted)
  if (!project) throw new Error(`No project named "${wanted}" in your account.`)
  return project
}

export async function shell(target, flags, config) {
  if (!config.token) throw new Error('Not logged in. Run `deplay login --token <token>` first.')
  if (!interactive) throw new Error('`deplay shell` needs an interactive terminal.')

  const client = createClient(config)
  const project = await resolveProject(client, target)

  let access
  try {
    access = await client.openShell(project.id)
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      throw new Error(`${error.message}`)
    }
    throw error
  }
  if (access.gitWarning) log(c.dim(access.gitWarning))
  log(c.dim(`Opening a shell on ${project.name}…`))

  const code = await new Promise((resolve, reject) => {
    const ws = new WebSocket(access.url)
    const filter = createOutputFilter()
    const decoder = new StringDecoder('utf8')
    let ready = false
    let finished = false
    let links = []
    let previewPorts = []

    // Mode commandes : Ctrl+] ou « ~c » en début de ligne (comme ssh) ouvrent une invite locale, sans rien envoyer au conteneur.
    // Utile quand un serveur occupe le terminal : on peut créer un lien public sans ouvrir un second terminal.
    let mode = 'pass'
    let line = ''
    let atLineStart = true
    let tilde = false
    let awaiting = null
    let checking = null // demande en cours de vérification
    let confirming = null // demande vérifiée, en attente du « oui » de l'utilisateur

    const send = (message) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)) }
    const size = () => ({ cols: process.stdout.columns || 80, rows: process.stdout.rows || 24 })
    const say = (text) => process.stdout.write(`\r\n  ${text}\r\n`)
    const show = (link) => `${c.green('✔')} ${link.url} ${c.dim(`(port ${link.port})`)}`

    function leaveCommands() {
      mode = 'pass'
      line = ''
      checking = null
      confirming = null
      clearTimeout(awaiting)
      awaiting = null
      process.stdout.write(`${c.dim('(back to the shell)')}\r\n`)
    }
    function prompt() { process.stdout.write(`\r\n  ${c.cyan('deplay>')} `) }
    function enterCommands() {
      mode = 'command'
      line = ''
      tilde = false
      checking = null
      confirming = null
      clearTimeout(awaiting)
      awaiting = null
      process.stdout.write(`\r\n  ${c.dim('deplay commands: share <port> · links · stop <port|all> · help · Enter to go back')}`)
      prompt()
    }
    function runCommand(text) {
      line = ''
      const [command, argument, ...options] = text.trim().split(/\s+/)
      process.stdout.write('\r\n')
      if (!command || ['q', 'quit', 'exit'].includes(command)) return leaveCommands()
      if (['share', 'link'].includes(command)) {
        const port = Number(argument)
        if (!Number.isInteger(port)) { say(`Usage: share <port> [name=my-demo] [ttl=60] [nowarn]${previewPorts.length ? `  (${previewPorts.join(', ')})` : ''}`); return prompt() }
        const request = { port, name: '', ttl: null, warning: true }
        for (const option of options) {
          if (/^(nowarn|no-warning)$/.test(option)) request.warning = false
          else if (option.startsWith('name=')) request.name = option.slice(5).toLowerCase()
          else if (option.startsWith('ttl=')) request.ttl = Number(option.slice(4)) || null
          else { say(`Unknown option "${option}". Options: name=<name> ttl=<minutes> nowarn`); return prompt() }
        }
        // Vérification avant création : nom libre, port partageable, serveur qui répond ; la création attend la confirmation
        checking = request
        send({ t: 'check', ...request })
      } else if (['stop', 'unshare'].includes(command)) {
        if (!argument) { say('Usage: stop <port|all>'); return prompt() }
        send({ t: 'unshare', slug: argument })
      } else if (['links', 'ls', 'list'].includes(command)) {
        say(links.length ? links.map(show).join('\r\n  ') : 'No public link.')
        return prompt()
      } else if (['help', '?', 'h'].includes(command)) {
        say(`share <port> [name=my-demo] [ttl=60] [nowarn]`)
        say(`                 checks the name and your server first, then asks to confirm. Ports: ${previewPorts.join(', ') || '—'}; ttl in minutes; nowarn skips the visitor warning page`)
        say('links          list the public links of this session')
        say('stop <port>    stop a link (or "all")')
        return prompt()
      } else {
        say(`Unknown command "${command}". Type help.`)
        return prompt()
      }
      // Réponse du serveur : affichée par le gestionnaire de messages, qui referme ensuite les commandes
      awaiting = setTimeout(() => { checking = null; leaveCommands() }, 4000)
    }
    function onCommandKey(text) {
      if (confirming) {
        const request = confirming
        for (const char of text) {
          if (char === 'y' || char === 'Y' || char === '\r' || char === '\n') {
            confirming = null
            process.stdout.write('yes\r\n')
            send({ t: 'share', ...request })
            awaiting = setTimeout(leaveCommands, 4000)
            return
          }
          if (char === 'n' || char === 'N' || char === '\x03' || char === '\x1b') {
            confirming = null
            process.stdout.write('no\r\n')
            return prompt()
          }
        }
        return
      }
      for (const char of text) {
        if (char === '\r' || char === '\n') return runCommand(line)
        if (char === '\x03' || char === '\x1b' || char === '\x1d') return leaveCommands()
        if (char === '\x7f' || char === '\b') {
          if (line) { line = line.slice(0, -1); process.stdout.write('\b \b') }
        } else if (char >= ' ' && line.length < 80) {
          line += char
          process.stdout.write(char)
        }
      }
    }

    function restore() {
      process.stdin.off('data', onInput)
      process.stdout.off('resize', onResize)
      if (process.stdin.isTTY) process.stdin.setRawMode(false)
      process.stdin.pause()
    }
    function finish(value, error) {
      if (finished) return
      finished = true
      clearTimeout(awaiting)
      if (ready) restore()
      if (error) reject(error)
      else resolve(value)
    }
    const forward = (text) => { if (text) send({ t: 'i', d: text }) }
    const onInput = (data) => {
      if (mode === 'command') {
        if (awaiting) return
        return onCommandKey(data.toString('utf8'))
      }
      if (data.length === 1) {
        const byte = data[0]
        if (byte === 0x1d) return enterCommands()
        if (tilde) {
          tilde = false
          if (data[0] === 0x63) return enterCommands() // ~c
          forward('~')
          if (byte === 0x7e) { atLineStart = false; return } // ~~ envoie un seul ~
        } else if (atLineStart && byte === 0x7e) {
          tilde = true
          return
        }
        atLineStart = byte === 0x0d
        return forward(decoder.write(data))
      }
      atLineStart = data[data.length - 1] === 0x0d
      forward(decoder.write(data))
    }
    const onResize = () => { const { cols, rows } = size(); send({ t: 'r', c: cols, r: rows }) }

    ws.on('open', () => send({ t: 'auth', ticket: access.ticket, ...size() }))
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        process.stdout.write(filter(data))
        return
      }
      const message = JSON.parse(data.toString())
      if (message.t === 'msg') {
        process.stdout.write(`\x1b[2m${String(message.text).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')}\x1b[0m\r\n`)
      } else if (message.t === 'links') {
        const known = new Set(links.map((link) => link.slug))
        const fresh = (message.links ?? []).filter((link) => !known.has(link.slug))
        const gone = links.filter((link) => !(message.links ?? []).some((item) => item.slug === link.slug))
        links = message.links ?? []
        if (mode === 'command' && awaiting) {
          if (fresh.length) say(`${c.green('✔')} Public link for port ${fresh[0].port}: ${c.cyan(fresh[0].url)}`)
          else if (gone.length) say(`${c.green('✔')} Stopped ${gone.map((link) => `:${link.port}`).join(', ')}.`)
          return leaveCommands()
        }
      } else if (message.t === 'check-result') {
        if (mode === 'command' && checking) {
          const request = checking
          checking = null
          clearTimeout(awaiting)
          awaiting = null
          const { lines, blocked, summary } = describeCheck(message, request)
          for (const text of lines) say(text)
          if (blocked) return prompt()
          say(c.dim(summary))
          confirming = request
          process.stdout.write(`  Create it? ${c.dim('[Y/n]')} `)
        }
      } else if (message.t === 'share-error') {
        if (mode === 'command') {
          say(`${c.yellow('!')} ${String(message.text).replace(/[\x00-\x1f\x7f]/g, '')}`)
          clearTimeout(awaiting)
          awaiting = null
          return prompt()
        }
      } else if (message.t === 'ready' && !ready) {
        ready = true
        links = message.links ?? []
        previewPorts = message.previewPorts ?? []
        process.stdin.setRawMode(true)
        process.stdin.resume()
        process.stdin.on('data', onInput)
        process.stdout.on('resize', onResize)
        process.stdout.write(`\x1b[2mCtrl+] (or ~c at the start of a line) opens deplay commands, e.g. share 3000 for a public link.\x1b[0m\r\n`)
      }
    })
    ws.on('unexpected-response', (_request, response) => {
      finish(0, new Error(response.statusCode === 429 ? 'Too many connections from this address. Try again in a minute.' : `The shell server answered HTTP ${response.statusCode}.`))
    })
    ws.on('close', (closeCode) => {
      if (CLOSE_REASONS[closeCode]) finish(0, new Error(CLOSE_REASONS[closeCode]))
      else finish(0)
    })
    ws.on('error', (error) => finish(0, new Error(`Cannot reach the shell server (${error.code || error.message})`)))
    process.once('SIGTERM', () => { ws.close(); finish(0) })
  })

  process.stdout.write('\r\n')
  log(c.dim('Shell closed.'))
  return code
}

// Une requête sur les liens d'une session ouverte : billet à usage unique, puis une connexion qui répond et se ferme
async function linksCall(client, projectId, payload) {
  const access = await client.openShell(projectId)
  return await new Promise((resolve, reject) => {
    const ws = new WebSocket(access.url)
    let result = null
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', ticket: access.ticket, mode: 'links', ...payload })))
    ws.on('message', (data, isBinary) => {
      if (isBinary) return
      const message = JSON.parse(data.toString())
      if (message.t === 'links' || message.t === 'share-error' || message.t === 'check-result') result = message
    })
    ws.on('unexpected-response', (_request, response) => reject(new Error(response.statusCode === 429 ? 'Too many connections from this address. Try again in a minute.' : `The shell server answered HTTP ${response.statusCode}.`)))
    ws.on('error', (error) => reject(new Error(`Cannot reach the shell server (${error.code || error.message})`)))
    ws.on('close', (closeCode) => {
      if (CLOSE_REASONS[closeCode]) reject(new Error(CLOSE_REASONS[closeCode]))
      else resolve(result ?? { t: 'share-error', text: 'No answer from the shell server.' })
    })
  })
}

// « deplay share » : gère les liens publics d'une session de shell déjà ouverte (depuis un autre terminal)
//   deplay share [project] <port> [--name my-demo] [--ttl 60] [--no-warning] [-y]
//       vérifie le nom et le serveur, puis demande confirmation (sauf avec -y ou sans terminal), puis crée le lien
//   deplay share [project] --list
//   deplay share [project] --stop <port|nom|all>
export async function share(args, flags, config) {
  if (!config.token) throw new Error('Not logged in. Run `deplay login --token <token>` first.')

  const port = args.find((arg) => /^\d+$/.test(arg))
  const target = args.find((arg) => arg !== port)
  const op = flags.list ? 'list' : flags.stop ? 'stop' : 'create'
  if (op === 'create' && !port) throw new Error('Usage: deplay share [project] <port> [--name my-demo] [--ttl 60] [--no-warning]   (or --list, or --stop <port|name|all>)')

  const client = createClient(config)
  const project = await resolveProject(client, target)
  const request = {
    port: Number(port),
    name: String(flags.name ?? '').toLowerCase(),
    ttl: flags.ttl ? Number(flags.ttl) : null,
    warning: !flags['no-warning'],
  }
  if (flags.ttl && !Number.isFinite(request.ttl)) throw new Error('--ttl must be a number of minutes (15, 30, 60 or 120).')

  if (op === 'create') {
    // Vérification avant création
    const checked = await linksCall(client, project.id, { op: 'check', ...request })
    if (checked.t === 'share-error') throw new Error(checked.text)
    const { lines, blocked, summary } = describeCheck(checked, request)
    log()
    for (const line of lines) log(line)
    if (blocked) { log(); throw new Error('Fix the points above, then run the command again.') }
    log(c.dim(summary))
    if (interactive && !flags.yes && !(await confirm('Create this link?', true))) {
      log(c.dim('Cancelled.'))
      log()
      return
    }
  }

  const answer = await linksCall(client, project.id, { op, ...request, selector: flags.stop })
  if (answer.t === 'share-error') throw new Error(answer.text)
  const links = answer.links ?? []
  log()
  if (op === 'stop') log(`${c.green('✔')} Stopped. ${links.length ? `${links.length} link${links.length > 1 ? 's' : ''} left.` : 'No public link left.'}`)
  else if (op === 'create') {
    const created = links.find((link) => link.slug === answer.created)
    log(`${c.green('✔')} Public link for port ${created?.port ?? port}: ${c.cyan(created?.url ?? '')}`)
    log(c.dim(`${created?.warning === false ? 'Visitors see your page directly (no warning page).' : 'Visitors first see a warning page.'} ${created?.expiresAt ? `The link lasts ${request.ttl} minutes.` : 'The link lasts while your shell stays open.'}`))
  } else if (!links.length) log('No public link. Create one with `deplay share <port>`.')
  else for (const link of links) log(`${c.cyan(link.url)} ${c.dim(`(port ${link.port})`)}`)
  log()
}
