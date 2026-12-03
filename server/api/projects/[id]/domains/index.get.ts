import { siteDomain } from '../../../../../utils/platform-urls.mjs'
// Domaines personnalisés d'un projet : état, enregistrements DNS à poser, adresses du serveur
export default defineEventHandler(async (event) => {
  const project = await loadDomainProject(event, { write: false })
  const [rows, support] = await Promise.all([prisma.customDomain.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } }), domainSupport()])
  return {
    available: support.ready,
    unavailableReason: support.ready ? '' : support.detail,
    serverIps: support.ips,
    // Pour un sous-domaine (www.monsite.com), un CNAME vers l'adresse du projet suffit
    cnameTarget: `${project.name}.${siteDomain()}`,
    max: limits.maxCustomDomainsPerProject,
    domains: rows.map(domainView),
  }
})
