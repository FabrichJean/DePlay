import { StringDecoder } from 'node:string_decoder'
import WebSocket from 'ws'
import { ApiError, createClient } from './api.mjs'
import { readLink } from './config.mjs'
import { c, interactive, log } from './ui.mjs'

const CLOSE_REASONS = {
  4401: 'The connection ticket was refused or expired. Run the command again.',
  4404: 'This project is no longer available.',
  4409: 'A shell is already open on another project of your account.',
  4429: 'The server has too many open shells right now. Try again in a few minutes.',
  4430: 'A session has at most 6 tabs.',
  4500: 'The shell could not be started.',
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

    const send = (message) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)) }
    const size = () => ({ cols: process.stdout.columns || 80, rows: process.stdout.rows || 24 })
    const say = (text) => process.stdout.write(`\r\n  ${text}\r\n`)
    const show = (link) => `${c.green('✔')} ${link.url} ${c.dim(`(port ${link.port})`)}`

    function leaveCommands() {
      mode = 'pass'
      line = ''
      clearTimeout(awaiting)
      awaiting = null
      process.stdout.write(`${c.dim('(back to the shell)')}\r\n`)
    }
    function prompt() { process.stdout.write(`\r\n  ${c.cyan('deplay>')} `) }
    function enterCommands() {
      mode = 'command'
      line = ''
      tilde = false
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
        if (!Number.isInteger(port)) { say(`Usage: share <port> [nowarn]${previewPorts.length ? `  (${previewPorts.join(', ')})` : ''}`); return prompt() }
        send({ t: 'share', port, warning: !/^(nowarn|no-warning)$/.test(options[0] ?? '') })
      } else if (['stop', 'unshare'].includes(command)) {
        if (!argument) { say('Usage: stop <port|all>'); return prompt() }
        send({ t: 'unshare', slug: argument })
      } else if (['links', 'ls', 'list'].includes(command)) {
        say(links.length ? links.map(show).join('\r\n  ') : 'No public link.')
        return prompt()
      } else if (['help', '?', 'h'].includes(command)) {
        say(`share <port> [nowarn]   create a public link for a server listening on 0.0.0.0:<port>${previewPorts.length ? ` (${previewPorts.join(', ')})` : ''}; nowarn skips the visitor warning page`)
        say('links          list the public links of this session')
        say('stop <port>    stop a link (or "all")')
        return prompt()
      } else {
        say(`Unknown command "${command}". Type help.`)
        return prompt()
      }
      // Réponse du serveur : affichée par le gestionnaire de messages, qui referme ensuite les commandes
      awaiting = setTimeout(leaveCommands, 4000)
    }
    function onCommandKey(text) {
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

// « deplay share » : gère les liens publics d'une session de shell déjà ouverte (depuis un autre terminal)
//   deplay share [project] <port> [--no-warning]   crée un lien (sans page d'avertissement avec --no-warning)
//   deplay share [project] --list          liste les liens
//   deplay share [project] --stop <port|all>   ferme des liens
export async function share(args, flags, config) {
  if (!config.token) throw new Error('Not logged in. Run `deplay login --token <token>` first.')

  const port = args.find((arg) => /^\d+$/.test(arg))
  const target = args.find((arg) => arg !== port)
  const op = flags.list ? 'list' : flags.stop ? 'stop' : 'create'
  if (op === 'create' && !port) throw new Error('Usage: deplay share [project] <port>   (or --list, or --stop <port|all>)')

  const client = createClient(config)
  const project = await resolveProject(client, target)
  const access = await client.openShell(project.id)

  const answer = await new Promise((resolve, reject) => {
    const ws = new WebSocket(access.url)
    let result = null
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', ticket: access.ticket, mode: 'links', op, port: Number(port), selector: flags.stop, warning: !flags['no-warning'] })))
    ws.on('message', (data, isBinary) => {
      if (isBinary) return
      const message = JSON.parse(data.toString())
      if (message.t === 'links' || message.t === 'share-error') result = message
    })
    ws.on('unexpected-response', (_request, response) => reject(new Error(response.statusCode === 429 ? 'Too many connections from this address. Try again in a minute.' : `The shell server answered HTTP ${response.statusCode}.`)))
    ws.on('error', (error) => reject(new Error(`Cannot reach the shell server (${error.code || error.message})`)))
    ws.on('close', (closeCode) => {
      if (CLOSE_REASONS[closeCode]) reject(new Error(CLOSE_REASONS[closeCode]))
      else resolve(result ?? { t: 'share-error', text: 'No answer from the shell server.' })
    })
  })

  if (answer.t === 'share-error') throw new Error(answer.text)
  const links = answer.links ?? []
  log()
  if (op === 'stop') log(`${c.green('✔')} Stopped. ${links.length ? `${links.length} link${links.length > 1 ? 's' : ''} left.` : 'No public link left.'}`)
  else if (op === 'create') {
    const created = links.find((link) => link.slug === answer.created)
    log(`${c.green('✔')} Public link for port ${created?.port ?? port}: ${c.cyan(created?.url ?? '')}`)
    log(c.dim(created?.warning === false ? 'Visitors see your page directly (no warning page). The link lasts while your shell stays open.' : 'Visitors first see a warning page. The link lasts while your shell stays open.'))
  } else if (!links.length) log('No public link. Create one with `deplay share <port>`.')
  else for (const link of links) log(`${c.cyan(link.url)} ${c.dim(`(port ${link.port})`)}`)
  log()
}
