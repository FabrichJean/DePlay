// Suspend un compte : plus d'accès à l'API, projets mis hors ligne, shell fermé
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const reason = text(body.reason, 'reason', { required: true, max: 300 })

  if (id === admin.userId) throw createError({ statusCode: 409, statusMessage: 'You cannot suspend your own account.' })
  await assertNotAdminTarget(event, id, 'Suspension')

  const user = await getUserSummary(event, id).catch(() => null)
  const now = new Date()
  await prisma.account.upsert({
    where: { userId: id },
    create: { userId: id, suspendedAt: now, suspendedReason: reason },
    update: { suspendedAt: now, suspendedReason: reason },
  })
  markSuspended(id, reason)

  // Les projets déjà suspendus à titre individuel gardent leur motif ; les autres passent « suspendus par le compte »
  const projects = await prisma.project.updateMany({
    where: { ownerId: id, NOT: { status: 'suspended', suspendedAt: { not: null } } },
    data: { status: 'suspended', suspendedAt: now, suspendedReason: reason, suspendedBy: 'account' },
  })
  await queueCommand('shell', 'kill-owner', { ownerId: id }, admin.userId)
  const revoked = body.signOut === false ? 0 : await revokeSessions(event, id).catch(() => 0)

  await audit(event, { action: 'user.suspend', targetType: 'user', targetId: id, targetName: user?.email || id, details: { reason, projects: projects.count, sessionsRevoked: revoked } })
  return { ok: true, projects: projects.count, sessionsRevoked: revoked }
})
