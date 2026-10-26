// Crée une tâche planifiée. La première crée aussi le secret envoyé en en-tête (x-deplay-cron-secret) et donné au service dans DEPLAY_CRON_SECRET.
export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: true })
  const input = parseCronInput(await readBody(event), false)

  const count = await prisma.cronJob.count({ where: { projectId: project.id } })
  if (count >= limits.maxCronJobsPerService) {
    throw createError({ statusCode: 409, statusMessage: `A web service can have ${limits.maxCronJobsPerService} scheduled tasks at most.` })
  }

  let secretCreated = false
  if (!project.cronSecret) {
    await prisma.project.update({ where: { id: project.id }, data: { cronSecret: sealSecret(newWebhookSecret()) } })
    secretCreated = true
  }
  const job = await prisma.cronJob.create({
    data: {
      projectId: project.id,
      name: input.name!,
      schedule: input.schedule!,
      method: input.method ?? 'POST',
      path: input.path!,
      timeoutSec: input.timeoutSec ?? 30,
      enabled: input.enabled ?? true,
      nextRunAt: input.enabled === false ? null : nextRun(input.schedule!),
    },
  })
  setResponseStatus(event, 201)
  return { job: cronJobView(job), secretCreated }
})
