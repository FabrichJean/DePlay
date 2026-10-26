// Exécute la tâche tout de suite (le worker la prend en moins de 5 secondes). Ne décale pas la prochaine exécution prévue.
export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: true })
  const job = await loadCronJob(event, project.id)
  if (!job.enabled) throw createError({ statusCode: 409, statusMessage: 'Enable the task before running it.' })
  if (job.runRequested) return { ok: true, queued: true }
  await prisma.cronJob.update({ where: { id: job.id }, data: { runRequested: true } })
  setResponseStatus(event, 202)
  return { ok: true, queued: true }
})
