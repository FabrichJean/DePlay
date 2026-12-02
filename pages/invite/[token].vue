<script setup lang="ts">
// Page d'un lien d'invitation : montre le projet et le rôle proposés, puis fait entrer le compte connecté dans l'équipe.
// Sans compte connecté, la personne se connecte ou s'inscrit et revient ici (paramètre redirect_url de Clerk).
const route = useRoute()
const token = String(route.params.token)
const { isLoaded, isSignedIn } = useAuth()

interface Preview { project: string, type: string, role: 'viewer' | 'developer', invitedBy: string, expiresAt: string }

const { data: preview, error } = await useFetch<Preview>(`/api/invites/${token}`, { key: `invite:${token}` })
useHead({ title: () => `Invitation · ${preview.value?.project ?? 'Deplay'}`, meta: [{ name: 'robots', content: 'noindex' }] })

const back = encodeURIComponent(`/invite/${token}`)
const accepting = ref(false)
const failure = ref('')
const joined = ref<{ projectId: string } | null>(null)

const ROLE_TEXT = {
  viewer: 'You will be able to see the project, its versions, logs and uptime.',
  developer: 'You will be able to deploy, roll back, use the shell and edit files. The owner keeps control of settings, domains and the team.',
}

async function accept() {
  failure.value = ''
  accepting.value = true
  try {
    const result = await $fetch<{ projectId: string }>(`/api/invites/${token}/accept`, { method: 'POST' })
    joined.value = result
    await refreshNuxtData('projects')
    await navigateTo(`/projects/${result.projectId}`)
  } catch (cause) {
    const body = (cause as { data?: { statusMessage?: string, data?: { projectId?: string } } }).data
    // Déjà membre : on ouvre simplement le projet
    if (body?.data?.projectId) { await navigateTo(`/projects/${body.data.projectId}`); return }
    failure.value = body?.statusMessage ?? 'Could not accept the invitation. Please try again.'
  } finally {
    accepting.value = false
  }
}
</script>

<template>
  <main class="invite">
    <section class="card">
      <svg width="30" height="30" viewBox="12 26 103 108" fill="none" aria-hidden="true"><defs><linearGradient id="dpl-inv" x1="20" y1="20" x2="115" y2="135" gradientUnits="userSpaceOnUse"><stop stop-color="#3B82F6"/><stop offset="1" stop-color="#06B6D4"/></linearGradient></defs><path d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="url(#dpl-inv)"/><path d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="url(#dpl-inv)" opacity="0.92"/><path d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="url(#dpl-inv)"/></svg>

      <template v-if="error || !preview">
        <h1>{{ $t('This invitation is no longer valid') }}</h1>
        <p class="muted">{{ $t('The link was already used, has expired, or was cancelled. Ask the owner of the project for a new one.') }}</p>
        <NuxtLink to="/" class="btn">{{ $t('Go to Deplay') }}</NuxtLink>
      </template>

      <template v-else>
        <h1>{{ $t('Join {0}', [preview.project]) }}</h1>
        <p class="muted">
          {{ preview.invitedBy ? $t('{0} invited you to work on this project as', [preview.invitedBy]) : $t('You are invited to work on this project as') }}
          <strong>{{ $t(preview.role === 'developer' ? 'Developer' : 'Viewer') }}</strong>.
        </p>
        <p class="hint">{{ $t(ROLE_TEXT[preview.role]) }}</p>

        <div v-if="!isLoaded" class="muted">…</div>

        <template v-else-if="isSignedIn">
          <p v-if="failure" class="error" role="alert">{{ $t(failure) }}</p>
          <button type="button" class="btn btn-primary" :disabled="accepting || !!joined" @click="accept">{{ $t(accepting ? 'Joining…' : 'Accept the invitation') }}</button>
        </template>

        <template v-else>
          <p class="hint">{{ $t('Sign in to accept. If you have no account yet, create one: it takes a minute and the invitation waits for you.') }}</p>
          <div class="actions">
            <NuxtLink :to="`/sign-in?redirect_url=${back}`" class="btn btn-primary">{{ $t('Sign in') }}</NuxtLink>
            <NuxtLink :to="`/sign-up?redirect_url=${back}`" class="btn">{{ $t('Create an account') }}</NuxtLink>
          </div>
        </template>
      </template>
    </section>
  </main>
</template>

<style scoped>
.invite {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background: var(--bg);
}

.card {
  width: 100%;
  max-width: 460px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.muted {
  margin: 0;
  color: var(--muted);
}

.muted strong {
  color: var(--text);
}

.hint {
  margin: 0;
  font-size: 13px;
  color: var(--muted);
}

.error {
  margin: 0;
  font-size: 13px;
  color: var(--danger);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn {
  height: 38px;
  padding: 0 16px;
  font-size: 13px;
}
</style>
