import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Project as ProjectRow } from '@prisma/client'

// Supprime un projet et tout ce qui lui appartient : déploiements, fichiers, dossier de travail, bucket, liens de partage, billets de shell.
// Le worker retire ensuite le site publié, le conteneur et la route du service (il les voit disparaître de la base).
export async function deleteProjectCompletely(project: ProjectRow): Promise<void> {
  await prisma.deployment.deleteMany({ where: { projectId: project.id } })
  await prisma.bucketShare.deleteMany({ where: { projectId: project.id } })
  await prisma.shellTicket.deleteMany({ where: { projectId: project.id } })
  // Domaines, tâches planifiées, surveillance, livraisons de webhook : le worker retire la configuration nginx des domaines à sa prochaine passe
  await prisma.customDomain.deleteMany({ where: { projectId: project.id } })
  const jobs = await prisma.cronJob.findMany({ where: { projectId: project.id }, select: { id: true } })
  await prisma.cronRun.deleteMany({ where: { jobId: { in: jobs.map((job) => job.id) } } })
  await prisma.cronJob.deleteMany({ where: { projectId: project.id } })
  await prisma.projectHealth.deleteMany({ where: { projectId: project.id } })
  await prisma.healthHour.deleteMany({ where: { projectId: project.id } })
  await prisma.webhookDelivery.deleteMany({ where: { projectId: project.id } })
  await prisma.projectMember.deleteMany({ where: { projectId: project.id } })
  await prisma.projectInvite.deleteMany({ where: { projectId: project.id } })
  // Le worker fait une dernière sauvegarde de la base, puis retire son conteneur et ses données
  await prisma.database.updateMany({ where: { projectId: project.id }, data: { status: 'deleting' } })
  await prisma.project.delete({ where: { id: project.id } })
  await removeProjectFiles(project.name)
  await removeWorkspace(project.id)
  if (project.type === 'bucket') await removeBucket(project.id)
  // Les versions conservées pour le retour arrière (le worker supprime aussi celles qui resteraient, en tâche de fond)
  await rm(join(storageRoots().releases, project.id), { recursive: true, force: true }).catch(() => {})
  const thumbnails = resolve(process.env.THUMBNAILS_DIR ?? resolve(process.cwd(), 'storage/thumbnails'))
  await rm(join(thumbnails, `${project.id}.jpg`), { force: true }).catch(() => {})
}
