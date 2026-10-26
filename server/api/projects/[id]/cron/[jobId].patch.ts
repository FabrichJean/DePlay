// Modifie une tâche : planning, chemin, méthode, délai, activation
export default defineEventHandler(async (event) => {
  const project = await loadCronProject(event, { write: true })
  const job = await loadCronJob(event, project.id)
  const input = parseCronInput(await readBody(event), true)
  if (!Object.keys(input).length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })

  const enabled = input.enabled ?? job.enabled
  const schedule = input.schedule ?? job.schedule
  const data: Record<string, unknown> = { ...input }
  // Nouveau planning ou réactivation : la prochaine exécution est recalculée, les échecs de suite repartent à zéro
  if (input.schedule !== undefined || input.enabled !== undefined) {
    data.nextRunAt = enabled ? nextRun(schedule) : null
    data.failures = 0
    if (!enabled) data.runRequested = false
  }
  const updated = await prisma.cronJob.update({ where: { id: job.id }, data })
  return { job: cronJobView(updated) }
})
