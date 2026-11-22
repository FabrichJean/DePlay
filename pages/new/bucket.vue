<script setup lang="ts">
import limitsConfig from '~/config/limits.json'
import { formatLimit } from '~/utils/limits-format.mjs'

const { data: platform } = usePlatform()
const maxBuckets = computed(() => platform.value?.limits.maxBuckets ?? limitsConfig.maxBucketsPerUser)

// Nouveau bucket : un espace de fichiers géré par un explorateur, sans build ni déploiement
useHead({ title: 'New bucket · Deplay' })

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/
const { isSignedIn, getToken } = useAuth()

const name = ref('')
const submitting = ref(false)
const error = ref('')

const nameError = computed(() => (name.value && !NAME_PATTERN.test(name.value) ? 'Use 3–40 lowercase letters, digits or dashes.' : ''))
const canSubmit = computed(() => NAME_PATTERN.test(name.value) && !submitting.value && isSignedIn.value)

async function submit() {
  if (!canSubmit.value) return
  error.value = ''
  submitting.value = true
  try {
    const token = await unref(getToken)().catch(() => null)
    const created = await $fetch<{ id: string }>('/api/buckets', {
      method: 'POST',
      body: { name: name.value },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    await refreshNuxtData('projects')
    await navigateTo(`/buckets/${created.id}`)
  } catch (cause) {
    error.value = (cause as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Could not create the bucket.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page">
    <NuxtLink to="/buckets" class="back-link">
      <AppIcon name="arrowLeft" :size="16" />
      {{ $t('Back to buckets') }}
    </NuxtLink>

    <form class="card" @submit.prevent="submit">
      <header>
        <h1>{{ $t('New bucket') }}</h1>
        <p class="muted">
          {{ $t('A place to keep files, with a file manager to upload (files, folders, drag and drop), organise, preview, download as zip and share by link.') }}
          {{ $t('Files up to {0} MB, {1} buckets per account. What you store counts toward your account’s storage limit.', [Math.round(limitsConfig.maxBucketFileBytes / 1024 / 1024), formatLimit(maxBuckets)]) }}
        </p>
      </header>

      <label class="field">
        <span>{{ $t('Name') }}</span>
        <input v-model="name" type="text" autocomplete="off" spellcheck="false" maxlength="40" :placeholder="$t('my-files')" required autofocus>
        <small v-if="nameError" class="bad">{{ nameError }}</small>
      </label>

      <p v-if="error" class="bad">{{ error }}</p>

      <div class="actions">
        <NuxtLink to="/buckets" class="btn">{{ $t('Cancel') }}</NuxtLink>
        <button type="submit" class="btn btn-primary" :disabled="!canSubmit">
          <AppIcon name="database" :size="14" />
          {{ $t(submitting ? 'Creating…' : 'Create bucket') }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 640px;
  margin: 0 auto;
  width: 100%;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}

.back-link:hover {
  color: var(--text);
}

.card {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
}

h1 {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.muted {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--soft, var(--muted));
}

.field input {
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: 14px;
  color: var(--text);
}

.bad {
  color: var(--danger);
  font-size: 13px;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.actions .btn {
  height: 38px;
  padding: 0 16px;
}
</style>
