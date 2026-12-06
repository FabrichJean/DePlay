// Émet un lien de téléchargement neuf, lié à la session de navigateur qui le demande (voir server/utils/app-download.ts).
// Appelé par le site public ; chaque appel produit un lien différent.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const link = await issueDownloadLink(event)
  activity(event, { action: 'app.download-link', targetType: 'app', details: { version: link.version } })
  setResponseStatus(event, 201)
  return { url: link.url, expiresAt: link.expiresAt, fileName: link.fileName, version: link.version, bytes: link.bytes, sha256: link.sha256 }
})
