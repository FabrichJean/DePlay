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

    const send = (message) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)) }
    const size = () => ({ cols: process.stdout.columns || 80, rows: process.stdout.rows || 24 })

    function restore() {
      process.stdin.off('data', onInput)
      process.stdout.off('resize', onResize)
      if (process.stdin.isTTY) process.stdin.setRawMode(false)
      process.stdin.pause()
    }
    function finish(value, error) {
      if (finished) return
      finished = true
      if (ready) restore()
      if (error) reject(error)
      else resolve(value)
    }
    const onInput = (data) => send({ t: 'i', d: decoder.write(data) })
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
      } else if (message.t === 'ready' && !ready) {
        ready = true
        process.stdin.setRawMode(true)
        process.stdin.resume()
        process.stdin.on('data', onInput)
        process.stdout.on('resize', onResize)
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
