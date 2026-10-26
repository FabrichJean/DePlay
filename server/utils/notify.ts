import type { H3Event } from 'h3'
import { clerkClient } from '@clerk/nuxt/server'

// Adresse e-mail où envoyer les notifications d'un compte : son adresse principale, à condition qu'elle soit vérifiée chez Clerk
export async function verifiedPrimaryEmail(event: H3Event, userId: string): Promise<string | null> {
  const user = await clerkClient(event).users.getUser(userId)
  const primary = user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId)
  return primary && primary.verification?.status === 'verified' ? primary.emailAddress : null
}
