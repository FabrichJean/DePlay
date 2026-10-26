import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { EnvVariable } from '../../utils/env-variables'

// Chiffrement au repos des variables d'environnement des projets (AES-256-GCM).
// Même format que worker/secrets.mjs (qui sert à les relire côté worker et serveur de shell) :
//   enc1:<base64url( iv 12 octets | étiquette 16 octets | texte chiffré )>
// La clé est DEPLAY_SECRETS_KEY (32 octets en base64, dans le .env du serveur). Sans clé, les valeurs restent en clair (développement).
const PREFIX = 'enc1:'
let warned = false

function secretsKey(): Buffer | null {
  const raw = process.env.DEPLAY_SECRETS_KEY
  if (!raw) {
    if (!warned) { warned = true; console.warn('DEPLAY_SECRETS_KEY is not set: project environment variables are stored unencrypted') }
    return null
  }
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) throw new Error('DEPLAY_SECRETS_KEY must be 32 bytes, base64 encoded')
  return key
}

export function sealSecret(plain: string): string {
  const key = secretsKey()
  if (!key) return plain
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

export function openSecret(stored: string | null | undefined): string {
  if (!stored || !stored.startsWith(PREFIX)) return stored || ''
  const key = secretsKey()
  if (!key) throw new Error('DEPLAY_SECRETS_KEY is required to read encrypted project variables')
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64url')
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
}

// Variables d'un projet : colonne envVars (chiffrée, ou JSON en clair hérité) <-> liste
export const readProjectEnv = (stored: string | null | undefined): EnvVariable[] => JSON.parse(openSecret(stored) || '[]')
export const sealProjectEnv = (variables: EnvVariable[]): string => sealSecret(JSON.stringify(variables))
