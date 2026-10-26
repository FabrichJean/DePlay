import { mailConfigured, sendTest } from '../../../worker/notify.mjs'

// Envoie un message d'essai tout de suite sur un canal, pour vérifier qu'il arrive. Cinq essais par minute et par compte au plus.
const recent = new Map<string, number[]>()

export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const body = await readBody<{ channel?: unknown }>(event)
  const channel = body?.channel
  if (channel !== 'email' && channel !== 'webhook') throw createError({ statusCode: 400, statusMessage: 'Choose email or webhook.' })

  const now = Date.now()
  const times = (recent.get(userId) ?? []).filter((time) => now - time < 60_000)
  if (times.length >= 5) throw createError({ statusCode: 429, statusMessage: 'Too many tests. Wait a minute.' })
  recent.set(userId, [...times, now])

  const pref = await prisma.notificationPref.findUnique({ where: { userId } })
  try {
    if (channel === 'email') {
      if (!mailConfigured()) throw new Error('E-mail delivery is not set up on this server yet.')
      const address = (await verifiedPrimaryEmail(event, userId).catch(() => null)) ?? ''
      if (!address) throw new Error('Your account has no verified primary e-mail address.')
      await sendTest({ channel, email: address })
    } else {
      if (!pref?.webhookUrl) throw new Error('Save a webhook address first.')
      await sendTest({ channel, webhookUrl: openSecret(pref.webhookUrl) })
    }
  } catch (error) {
    throw createError({ statusCode: 502, statusMessage: `The test could not be delivered: ${(error as Error).message}`.replace(/[^\x20-\x7e]+/g, ' ').slice(0, 200) })
  }
  return { ok: true }
})
