// Dernières exécutions d'une tâche (30 au plus)
export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: false })
  const job = await loadCronJob(event, project.id)
  const runs = await prisma.cronRun.findMany({ where: { jobId: job.id }, orderBy: { startedAt: 'desc' }, take: 30 })
  return {
    runs: runs.map((run) => ({ id: run.id, startedAt: run.startedAt.toISOString(), durationMs: run.durationMs, status: run.status, httpStatus: run.httpStatus, detail: run.detail, trigger: run.trigger })),
  }
})
