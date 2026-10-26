// Vérifie la chaîne d'empreintes du journal d'audit
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return await verifyAuditChain()
})
