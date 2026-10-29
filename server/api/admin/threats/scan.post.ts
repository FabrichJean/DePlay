// Demande au worker d'analyser tous les sites et services publiés (il le fait aussi chaque nuit). Le worker lit les dossiers ; l'application dépose la demande.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  await setSetting('security.scanRequest', { at: new Date().toISOString(), by: admin.userId }, admin.userId)
  await audit(event, { action: 'security.scan', targetType: 'platform', targetName: 'content scan requested' })
  return { requested: true }
})
