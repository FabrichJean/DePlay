export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: true })
  const job = await loadCronJob(event, project.id)
  await prisma.cronRun.deleteMany({ where: { jobId: job.id } })
  await prisma.cronJob.delete({ where: { id: job.id } })
  return { ok: true }
})
