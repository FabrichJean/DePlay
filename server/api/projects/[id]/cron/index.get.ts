// Tâches planifiées d'un web service
export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: false })
  const jobs = await prisma.cronJob.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } })
  return {
    jobs: jobs.map(cronJobView),
    max: limits.maxCronJobsPerService,
    minIntervalMinutes: limits.cronMinIntervalMinutes,
    secretSet: Boolean(project.cronSecret),
    serviceLive: project.status === 'live',
  }
})
