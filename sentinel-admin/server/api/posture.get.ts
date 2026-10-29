export default defineEventHandler(async () => {
  const posture = readPosture()
  const history = await prisma.postureSnapshot.findMany({ orderBy: { at: 'desc' }, take: 90 })
  return {
    at: posture?.at ?? null,
    checks: posture?.checks ?? [],
    history: history.reverse().map((p) => ({ at: p.at.toISOString(), ok: p.ok, warn: p.warn, fail: p.fail, failing: (() => { try { return JSON.parse(p.failing) } catch { return [] } })() })),
  }
})
