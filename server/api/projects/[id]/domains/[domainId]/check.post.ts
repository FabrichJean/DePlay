// Relance la vérification tout de suite (le worker la prend en quelques secondes) ; sort aussi un domaine de l'état « error »
export default defineEventHandler(async (event) => {
  const project = await loadDomainProject(event, { write: true })
  const id = getRouterParam(event, 'domainId')
  const row = id ? await prisma.customDomain.findUnique({ where: { id } }) : null
  if (!row || row.projectId !== project.id) throw createError({ statusCode: 404, statusMessage: 'Domain not found' })
  if (row.status === 'active') return { domain: domainView(row) }
  const data = row.status === 'error'
    // Une erreur de vérification repart de zéro ; une erreur d'émission repart de l'émission (la preuve est déjà faite)
    ? { status: row.verifiedAt ? 'issuing' : 'pending', attempts: 0, detail: 'Checking again…', nextCheckAt: new Date() }
    : { nextCheckAt: new Date() }
  const updated = await prisma.customDomain.update({ where: { id: row.id }, data })
  setResponseStatus(event, 202)
  return { domain: domainView(updated) }
})
