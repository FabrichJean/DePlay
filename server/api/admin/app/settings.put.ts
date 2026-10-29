// Règles du téléchargement : ouvert ou fermé, compte exigé, durée et usages d'un lien
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const current = await getAppSettings()

  const next = {
    enabled: optionalBool(body.enabled, 'enabled') ?? current.enabled,
    requireAccount: optionalBool(body.requireAccount, 'requireAccount') ?? current.requireAccount,
    linkMinutes: optionalInt(body.linkMinutes, 'linkMinutes', 1, 24 * 60) ?? current.linkMinutes,
    maxDownloadsPerLink: optionalInt(body.maxDownloadsPerLink, 'maxDownloadsPerLink', 1, 20) ?? current.maxDownloadsPerLink,
    linksPerIpPerHour: optionalInt(body.linksPerIpPerHour, 'linksPerIpPerHour', 1, 500) ?? current.linksPerIpPerHour,
  }
  await setSetting('appDownload', next, admin.userId)
  await audit(event, { action: 'app.settings', targetType: 'app', targetName: 'download settings', details: { from: current, to: next } })
  return { ok: true, settings: next }
})
