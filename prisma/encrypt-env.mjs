// Chiffre les variables d'environnement encore en clair en base (une seule fois, sans danger à répéter).
//   node --env-file=.env prisma/encrypt-env.mjs
import { PrismaClient } from '@prisma/client'
import { isSealed, sealSecret } from '../worker/secrets.mjs'

if (!process.env.DEPLAY_SECRETS_KEY) {
  console.log('DEPLAY_SECRETS_KEY is not set: nothing to do')
  process.exit(0)
}
const prisma = new PrismaClient()
let sealed = 0
for (const project of await prisma.project.findMany({ select: { id: true, envVars: true } })) {
  if (!project.envVars || project.envVars === '[]' || isSealed(project.envVars)) continue
  await prisma.project.update({ where: { id: project.id }, data: { envVars: sealSecret(project.envVars) } })
  sealed++
}
console.log(`${sealed} project${sealed === 1 ? '' : 's'} encrypted`)
await prisma.$disconnect()
