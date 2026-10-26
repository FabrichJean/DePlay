// Stockage : taille de chaque dossier, plus gros comptes, restes sans propriétaire
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const roots = storageRoots()

  const entries = Object.entries(roots) as [keyof typeof roots, string][]
  const [sizes, disks, perOwner, orphans] = await Promise.all([
    Promise.all(entries.map(async ([key, path]) => ({ key, path, bytes: await folderBytes(path) }))),
    Promise.all([...new Set(entries.map(([, path]) => path))].map((path) => diskOf(path))),
    prisma.project.groupBy({ by: ['ownerId'], where: { ownerId: { not: null } }, _sum: { sourceBytes: true, outputBytes: true }, _count: true }),
    findOrphans(),
  ])

  const top = perOwner
    .map((row) => ({ ownerId: row.ownerId as string, bytes: (row._sum.sourceBytes ?? 0) + (row._sum.outputBytes ?? 0), projects: row._count }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10)
  const owners = await getUserSummaries(event, top.map((row) => row.ownerId))
  const accounts = await prisma.account.findMany({ where: { userId: { in: top.map((row) => row.ownerId) } } })

  // Les volumes différents (le disque système et le volume des dossiers de travail) sont listés une fois
  const seen = new Set<string>()
  const volumes = disks.filter((disk): disk is DiskInfo => Boolean(disk)).filter((disk) => !seen.has(disk.mount) && seen.add(disk.mount))

  return {
    folders: sizes,
    volumes,
    top: top.map((row) => {
      const owner = owners.get(row.ownerId)
      const account = accounts.find((item) => item.userId === row.ownerId)
      const quota = effectiveLimits(account ?? null).storageQuotaBytes
      return { ...row, owner: owner ? { name: owner.name, email: owner.email } : null, quotaBytes: quota }
    }),
    orphans: orphans.map((orphan) => ({ kind: orphan.kind, name: orphan.name, bytes: orphan.bytes, modifiedAt: orphan.modifiedAt, reason: orphan.reason })),
  }
})
