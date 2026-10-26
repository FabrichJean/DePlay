import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Project as ProjectRow } from '@prisma/client'

// Supprime un projet et tout ce qui lui appartient : déploiements, fichiers, dossier de travail, bucket, liens de partage, billets de shell.
// Le worker retire ensuite le site publié, le conteneur et la route du service (il les voit disparaître de la base).
export async function deleteProjectCompletely(project: ProjectRow): Promise<void> {
  await prisma.deployment.deleteMany({ where: { projectId: project.id } })
  await prisma.bucketShare.deleteMany({ where: { projectId: project.id } })
  await prisma.shellTicket.deleteMany({ where: { projectId: project.id } })
  await prisma.project.delete({ where: { id: project.id } })
  await removeProjectFiles(project.name)
  await removeWorkspace(project.id)
  if (project.type === 'bucket') await removeBucket(project.id)
  const thumbnails = resolve(process.env.THUMBNAILS_DIR ?? resolve(process.cwd(), 'storage/thumbnails'))
  await rm(join(thumbnails, `${project.id}.jpg`), { force: true }).catch(() => {})
}
