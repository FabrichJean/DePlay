import { EVENTS, mailConfigured, parseWebhookUrl } from '../../../worker/notify.mjs'

// Préférences de notification du compte. L'adresse du webhook n'est jamais renvoyée en entier (elle contient souvent un secret) : seulement son hôte.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const pref = await prisma.notificationPref.findUnique({ where: { userId } })
  let webhookHost = ''
  if (pref?.webhookUrl) { try { webhookHost = parseWebhookUrl(openSecret(pref.webhookUrl)).hostname } catch { webhookHost = '' } }
  const accountEmail = mailConfigured() ? await verifiedPrimaryEmail(event, userId).catch(() => null) : null

  let events: string[] = EVENTS.filter((item) => item.default).map((item) => item.key)
  if (pref) { try { events = JSON.parse(pref.events) } catch { events = [] } }

  return {
    emailAvailable: mailConfigured(),
    accountEmail,
    emailEnabled: pref?.emailEnabled ?? false,
    emailTo: pref?.email ?? '',
    webhookEnabled: pref?.webhookEnabled ?? false,
    webhookSet: Boolean(pref?.webhookUrl),
    webhookHost,
    events,
    catalog: EVENTS,
  }
})
