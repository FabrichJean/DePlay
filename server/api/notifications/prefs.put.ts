import { EVENTS, assertPublicHost, isEventKey, mailConfigured, parseWebhookUrl } from '../../../worker/notify.mjs'

// Enregistre les préférences : canaux (e-mail, webhook) et événements voulus. Chaque champ est facultatif ; seuls ceux envoyés changent.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const body = await readBody<{ emailEnabled?: unknown, webhookEnabled?: unknown, webhookUrl?: unknown, events?: unknown }>(event)
  if (!body || typeof body !== 'object') throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  const existing = await prisma.notificationPref.findUnique({ where: { userId } })
  const data: { emailEnabled?: boolean, email?: string, webhookEnabled?: boolean, webhookUrl?: string, events?: string } = {}

  if (body.emailEnabled !== undefined) {
    if (typeof body.emailEnabled !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'emailEnabled must be true or false' })
    if (body.emailEnabled) {
      if (!mailConfigured()) throw createError({ statusCode: 400, statusMessage: 'E-mail delivery is not set up on this server yet.' })
      const address = await verifiedPrimaryEmail(event, userId).catch(() => null)
      if (!address) throw createError({ statusCode: 400, statusMessage: 'Your account has no verified primary e-mail address.' })
      data.email = address
    }
    data.emailEnabled = body.emailEnabled
  }

  if (body.webhookUrl !== undefined) {
    if (typeof body.webhookUrl !== 'string') throw createError({ statusCode: 400, statusMessage: 'webhookUrl must be text' })
    const raw = body.webhookUrl.trim()
    if (raw) {
      try {
        const url = parseWebhookUrl(raw)
        await assertPublicHost(url)
      } catch (error) {
        throw createError({ statusCode: 400, statusMessage: (error as Error).message, data: { errors: { webhookUrl: (error as Error).message } } })
      }
      data.webhookUrl = sealSecret(raw)
    } else {
      data.webhookUrl = ''
      data.webhookEnabled = false
    }
  }
  if (body.webhookEnabled !== undefined) {
    if (typeof body.webhookEnabled !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'webhookEnabled must be true or false' })
    if (body.webhookEnabled && !(data.webhookUrl ?? existing?.webhookUrl)) {
      throw createError({ statusCode: 400, statusMessage: 'Enter a webhook address first.', data: { errors: { webhookUrl: 'Enter a webhook address first.' } } })
    }
    if (data.webhookEnabled === undefined) data.webhookEnabled = body.webhookEnabled
  }

  if (body.events !== undefined) {
    if (!Array.isArray(body.events) || body.events.some((key) => typeof key !== 'string' || !isEventKey(key))) {
      throw createError({ statusCode: 400, statusMessage: 'Unknown event in the list.' })
    }
    data.events = JSON.stringify([...new Set(body.events as string[])])
  } else if (!existing) {
    data.events = JSON.stringify(EVENTS.filter((item) => item.default).map((item) => item.key))
  }

  const saved = await prisma.notificationPref.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  return { ok: true, emailEnabled: saved.emailEnabled, webhookEnabled: saved.webhookEnabled }
})
