<script setup lang="ts">
// Retour de GitHub après la connexion d'un compte : Clerk termine la liaison, puis on revient à l'assistant
useHead({ title: 'Connecting · Deplay' })

const TIMEOUT_MS = 20000
const clerk = useClerk()
const { user } = useUser()
const error = ref('')
const stuck = ref(false)

// Codes Clerk quand l'adresse email du compte GitHub appartient déjà à un autre compte Deplay
const CLAIMED_CODES = ['oauth_identification_claimed', 'external_account_exists', 'identification_claimed']
const CLAIMED_MESSAGE = 'This GitHub account uses an email address that already belongs to another Deplay account. Sign in with that account, or use a GitHub account with a different email.'

// Garde une trace côté serveur : l'erreur n'existe sinon que dans le navigateur de l'utilisateur
function report(action: string, code = '', message = '') {
  $fetch('/api/activity/client', { method: 'POST', body: { action, code, message } }).catch(() => {})
}

function isClaimed(code?: string): boolean {
  return !!code && CLAIMED_CODES.includes(code)
}

function clerkMessage(cause: unknown): string {
  const code = (cause as { errors?: { code?: string }[] }).errors?.[0]?.code
  if (isClaimed(code)) return CLAIMED_MESSAGE
  // Clerk donne la raison précise (ex. compte déjà lié) dans errors[0].longMessage
  const first = (cause as { errors?: { longMessage?: string, message?: string }[] }).errors?.[0]
  return first?.longMessage || first?.message || (cause as Error).message || 'Could not connect GitHub. Please try again.'
}

onMounted(async () => {
  // Au bout de ce délai, on propose de reprendre à la main au lieu de rester sur cette page
  const timer = setTimeout(() => {
    stuck.value = true
  }, TIMEOUT_MS)

  try {
    // Clerk doit être chargé avant de traiter le retour
    for (let attempt = 0; attempt < 100 && !clerk.value?.loaded; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    // « Force » : l'adresse enregistrée au départ (souvent « / ») ne doit pas primer sur l'assistant
    // customNavigate remplace la redirection de Clerk (qui renvoyait vers « / ») par notre destination
    await clerk.value.handleRedirectCallback(
      {
        signInForceRedirectUrl: '/new/website',
        signUpForceRedirectUrl: '/new/website',
        signInFallbackRedirectUrl: '/new/website',
        signUpFallbackRedirectUrl: '/new/website',
      },
      async () => {
        await navigateTo('/new/website', { replace: true })
      },
    )
    // Recharge le compte pour voir la liaison GitHub, puis revient à l'assistant
    await user.value?.reload()
    clearTimeout(timer)
    // Clerk ne lève pas toujours d'erreur : la liaison reste « expired » avec la raison dans la vérification
    const failed = user.value?.externalAccounts?.find(
      (account) => account.provider === 'github' && account.verification?.status !== 'verified',
    )
    if (failed) {
      const code = failed.verification?.error?.code ?? failed.verification?.status ?? 'unknown'
      report('github.connect.failed', code, failed.verification?.error?.message)
      if (isClaimed(failed.verification?.error?.code)) {
        error.value = CLAIMED_MESSAGE
        return
      }
    } else {
      report('github.connect.completed')
    }
    await navigateTo('/new/website', { replace: true })
  } catch (cause) {
    clearTimeout(timer)
    console.error('GitHub connection failed:', cause)
    report('github.connect.failed', (cause as { errors?: { code?: string }[] }).errors?.[0]?.code ?? 'exception', (cause as Error).message)
    error.value = clerkMessage(cause)
  }
})
</script>

<template>
  <div class="callback">
    <p v-if="error" class="banner">{{ $t(error) }}</p>
    <p v-else-if="stuck" class="muted">This is taking longer than expected.</p>
    <p v-else class="muted">Connecting GitHub…</p>
    <NuxtLink v-if="error || stuck" to="/new/website" class="btn">Back to the import form</NuxtLink>
  </div>
</template>

<style scoped>
.callback {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
}

.muted {
  color: var(--muted);
}

.banner {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(248, 113, 113, 0.1);
  color: var(--danger);
  font-size: 13px;
}
</style>
