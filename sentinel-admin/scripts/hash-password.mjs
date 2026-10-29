#!/usr/bin/env node
// Génère la valeur à mettre dans SENTINEL_ADMIN_PASSWORD_HASH (.env) : node scripts/hash-password.mjs "mot de passe"
// Fichier autonome (pas d'import de server/utils/auth.ts, qui dépend du runtime Nitro) : exécutable avec un simple « node ».
import { scryptSync, randomBytes } from 'node:crypto'

const password = process.argv[2]
if (!password || password.length < 8) {
  console.error('Usage : node scripts/hash-password.mjs "un mot de passe d\'au moins 8 caractères"')
  process.exit(1)
}
const salt = randomBytes(16)
const hash = scryptSync(password, salt, 64)
console.log(`scrypt:${salt.toString('hex')}:${hash.toString('hex')}`)
