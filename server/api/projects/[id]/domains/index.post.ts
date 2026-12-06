// Ajoute un domaine personnalisé. Il reste « pending » jusqu'à ce que l'enregistrement TXT de preuve soit posé.
export default defineEventHandler(async (event) => {
  const project = await loadDomainProject(event, { write: true })
  const body = await readBody<{ domain?: unknown }>(event)
  const domain = normalizeDomain(body?.domain)

  const support = await domainSupport()
  if (!support.ready) throw createError({ statusCode: 503, statusMessage: 'Custom domains are not set up on this server yet. Ask the platform owner.' })

  const perProject = await prisma.customDomain.count({ where: { projectId: project.id } })
  if (perProject >= limits.maxCustomDomainsPerProject) {
    throw createError({ statusCode: 409, statusMessage: `A project can have ${limits.maxCustomDomainsPerProject} custom domains at most.`, data: { errors: { domain: `A project can have ${limits.maxCustomDomainsPerProject} custom domains at most.` } } })
  }
  const mine = await prisma.project.findMany({ where: { ownerId: project.ownerId }, select: { id: true } })
  const perAccount = await prisma.customDomain.count({ where: { projectId: { in: mine.map((row) => row.id) } } })
  if (perAccount >= limits.maxCustomDomainsPerAccount) {
    throw createError({ statusCode: 409, statusMessage: `An account can have ${limits.maxCustomDomainsPerAccount} custom domains at most.`, data: { errors: { domain: `An account can have ${limits.maxCustomDomainsPerAccount} custom domains at most.` } } })
  }

  try {
    const row = await prisma.customDomain.create({
      data: { projectId: project.id, domain, token: newDomainToken(), detail: 'Waiting for the TXT record. DNS changes can take a few minutes to spread.' },
    })
    activity(event, { action: 'domain.add', targetType: 'project', targetId: project.id, targetName: project.name, details: { domain } })
    setResponseStatus(event, 201)
    return { domain: domainView(row) }
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: 'This domain is already used on Deplay.', data: { errors: { domain: 'This domain is already used on Deplay.' } } })
    }
    throw error
  }
})
