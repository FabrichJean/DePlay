<script setup lang="ts">
import limitsConfig from '~/config/limits.json'
import { formatLimit } from '~/utils/limits-format.mjs'

const { data: platform } = usePlatform()
const maxShells = computed(() => platform.value?.limits.maxShellProjects ?? limitsConfig.maxShellProjectsPerUser)
import runtimeConfig from '~/config/runtimes.json'
import type { RepositoryOption } from '~/types/website'

// Nouveau projet de type shell : un dossier de travail permanent avec son terminal, sans build ni déploiement
useHead({ title: 'New shell · Deplay' })

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/
const { isSignedIn } = useAuth()

// Un shell tourne sur une image de shell : le runtime Docker (image construite par projet) n'en a pas
const runtimes = Object.fromEntries(Object.entries(runtimeConfig).filter(([, value]) => 'shellImage' in value && value.shellImage)) as Record<string, { label: string }>
const form = reactive({ name: '', runtime: 'node', repository: '', branch: 'main' })
const submitting = ref(false)
const error = ref('')

// Dépôts GitHub du compte, pour démarrer depuis un clone (facultatif)
const { data: github, status: githubStatus } = useFetch<{ connected: boolean, privateAccess: boolean, repositories: RepositoryOption[] }>(
  '/api/github/repositories',
  { server: false, lazy: true },
)
const repositories = computed(() => github.value?.repositories ?? [])

watch(() => form.repository, (fullName) => {
  const repo = repositories.value.find((item) => item.fullName === fullName)
  if (repo) {
    form.branch = repo.defaultBranch
    if (!form.name) form.name = fullName.split('/')[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  }
})

const nameError = computed(() => (form.name && !NAME_PATTERN.test(form.name) ? 'Use 3–40 lowercase letters, digits or dashes.' : ''))
const canSubmit = computed(() => NAME_PATTERN.test(form.name) && !submitting.value && isSignedIn.value)

async function submit() {
  if (!canSubmit.value) return
  error.value = ''
  submitting.value = true
  try {
    const created = await $fetch<{ id: string }>('/api/projects/shell', {
      method: 'POST',
      body: { name: form.name, runtime: form.runtime, repository: form.repository, branch: form.branch },
    })
    await refreshNuxtData('projects')
    await navigateTo(`/shell/${created.id}`)
  } catch (cause) {
    error.value = (cause as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Could not create the shell.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page">
    <NuxtLink to="/shells" class="back-link">
      <AppIcon name="arrowLeft" :size="16" />
      {{ $t('Back to shells') }}
    </NuxtLink>

    <form class="card" @submit.prevent="submit">
      <header>
        <h1>{{ $t('New shell') }}</h1>
        <p class="muted">
          {{ $t('A terminal in an isolated container, on a workspace that stays between sessions. Nothing is built or deployed: prepare your code here, then deploy a folder of it as a web service. {0} shells per account.', [formatLimit(maxShells)]) }}
        </p>
      </header>

      <label class="field">
        <span>{{ $t('Name') }}</span>
        <input v-model="form.name" type="text" autocomplete="off" spellcheck="false" maxlength="40" :placeholder="$t('my-playground')" required>
        <small v-if="nameError" class="bad">{{ nameError }}</small>
      </label>

      <fieldset class="field">
        <legend>{{ $t('Environment') }}</legend>
        <div class="choices">
          <label v-for="(runtime, key) in runtimes" :key="key" class="choice" :class="{ 'is-active': form.runtime === key }">
            <input v-model="form.runtime" type="radio" name="runtime" :value="key">
            {{ $t(runtime.label) }}
          </label>
        </div>
      </fieldset>

      <label class="field">
        <span>{{ $t('Start from') }}</span>
        <select v-model="form.repository">
          <option value="">{{ $t('An empty workspace') }}</option>
          <option v-for="repo in repositories" :key="repo.fullName" :value="repo.fullName">{{ $t('Clone {0}', [repo.fullName]) }}{{ repo.private ? ` (${$t('private')})` : '' }}</option>
        </select>
        <small v-if="githubStatus === 'pending'" class="muted">{{ $t('Loading your GitHub repositories…') }}</small>
        <small v-else-if="github && !github.connected" class="muted">{{ $t('Connect GitHub from “New website” to clone one of your repositories.') }}</small>
      </label>

      <label v-if="form.repository" class="field">
        <span>{{ $t('Branch') }}</span>
        <input v-model="form.branch" type="text" autocomplete="off" spellcheck="false">
      </label>

      <p v-if="error" class="bad">{{ error }}</p>

      <div class="actions">
        <NuxtLink to="/shells" class="btn">{{ $t('Cancel') }}</NuxtLink>
        <button type="submit" class="btn btn-primary" :disabled="!canSubmit">
          <AppIcon name="terminal" :size="14" />
          {{ $t(submitting ? 'Creating…' : 'Create and open shell') }}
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
  border: 0;
  padding: 0;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--soft);
}

.field input[type='text'],
.field select {
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: 14px;
  color: var(--text);
}

.field small {
  font-weight: 400;
}

.choices {
  display: flex;
  gap: 10px;
}

.choice {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  font-size: 13.5px;
  color: var(--soft);
  cursor: pointer;
}

.choice.is-active {
  border-color: var(--primary-border);
  background: var(--primary-soft);
  color: var(--primary);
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

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
