import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

// Webhook GitHub d'un projet : GitHub signe chaque livraison avec le secret du projet (HMAC SHA-256 du corps brut, en-tête
// X-Hub-Signature-256). On ne fait confiance à rien d'autre : sans signature valide, la livraison est refusée.
export const newWebhookSecret = (): string => randomBytes(32).toString('hex')

export function verifyGithubSignature(secret: string, body: Buffer, header: string | undefined): boolean {
  if (!secret || !header?.startsWith('sha256=')) return false
  const expected = createHmac('sha256', secret).update(body).digest()
  const given = Buffer.from(header.slice(7), 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

// Adresse publique de la plateforme, pour l'afficher à l'utilisateur (à coller dans GitHub)
export function appOrigin(event: H3Event): string {
  const configured = process.env.DEPLAY_APP_URL
  if (configured) return configured.replace(/\/$/, '')
  const host = getRequestHost(event, { xForwardedHost: true })
  const proto = getRequestProtocol(event, { xForwardedProto: true })
  return `${proto}://${host}`
}

export const webhookUrl = (event: H3Event, projectId: string): string => `${appOrigin(event)}/api/hooks/github/${projectId}`

// Texte venu de GitHub (message de commit, nom) : une ligne, sans caractère de contrôle, courte
export const plainLine = (value: unknown, length = 120): string =>
  String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, length)
