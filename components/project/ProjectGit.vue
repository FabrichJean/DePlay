<script setup lang="ts">
import type { Project } from '~/types/project'

interface Git {
  supported: boolean
  autoDeploy: boolean
  repository: string
  branch: string
  webhookUrl: string
  secretSet: boolean
  deliveries: { id: string, event: string, ref: string, commit: string, outcome: 'queued' | 'ignored' | 'refused', detail: string, createdAt: string }[]
}

const props = defineProps<{ project: Project, isGit: boolean }>()

const { data, refresh } = await useFetch<Git>(`/api/projects/${props.project.id}/git`, { key: `git:${props.project.id}` })
const busy = ref(false)
const failure = ref('')
// Le secret n'est montré qu'une fois, juste après sa création
const revealed = ref<{ url: string, secret: string } | null>(null)
const copied = ref('')
const confirmOff = ref(false)

async function setAuto(on: boolean) {
  busy.value = true
  failure.value = ''
  try {
    const result = await $fetch<{ webhookUrl: string, secret: string }>(`/api/projects/${props.project.id}/git`, { method: 'PUT', body: { autoDeploy: on } })
    revealed.value = on && result.secret ? { url: result.webhookUrl, secret: result.secret } : null
    confirmOff.value = false
    await refresh()
  } catch (err) {
    failure.value = (err as { data?: { statusMessage?: string } }).data?.statusMessage || 'Could not change this setting.'
  } finally {
    busy.value = false
  }
}

// Branche déployée : modifiable (une branche inexistante fait échouer le clone)
const branchInput = ref('')
const branchSaved = ref(false)
watch(() => data.value?.branch, (value) => { branchInput.value = value ?? props.project.branch }, { immediate: true })
async function saveBranch() {
  busy.value = true
  failure.value = ''
  try {
    await $fetch(`/api/projects/${props.project.id}/branch`, { method: 'PUT', body: { branch: branchInput.value } })
    await refresh()
    branchSaved.value = true
    setTimeout(() => { branchSaved.value = false }, 2500)
  } catch (err) {
    failure.value = (err as { data?: { statusMessage?: string } }).data?.statusMessage || 'Could not change the branch.'
  } finally {
    busy.value = false
  }
}

async function regenerate() {
  busy.value = true
  failure.value = ''
  try {
    const result = await $fetch<{ webhookUrl: string, secret: string }>(`/api/projects/${props.project.id}/git-secret`, { method: 'POST' })
    revealed.value = { url: result.webhookUrl, secret: result.secret }
    await refresh()
  } catch (err) {
    failure.value = (err as { data?: { statusMessage?: string } }).data?.statusMessage || 'Could not create a new secret.'
  } finally {
    busy.value = false
  }
}

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text) } catch { return }
  copied.value = what
  setTimeout(() => { if (copied.value === what) copied.value = '' }, 1500)
}

const hookPage = computed(() => `https://github.com/${data.value?.repository ?? ''}/settings/hooks/new`)
const OUTCOMES = { queued: { label: 'Deployed', css: 'on' }, ignored: { label: 'Ignored', css: '' }, refused: { label: 'Refused', css: 'bad' } } as const
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Automatic deployment') }}</h3>
        <p class="pp-muted">{{ $t('Deploy this project every time you push to') }} <span class="mono">{{ data?.branch || project.branch }}</span> {{ $t('on GitHub. It is off until you turn it on.') }}</p>
      </div>
      <span v-if="data?.supported" class="pp-chip" :class="{ on: data.autoDeploy }">{{ $t(data.autoDeploy ? 'On' : 'Off') }}</span>
    </div>

    <p v-if="!isGit || !data?.supported" class="pp-note">{{ $t('Automatic deployment is available for projects imported from a GitHub repository. This project was created from uploaded files.') }}</p>

    <template v-else>
      <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>

      <form class="branch" @submit.prevent="saveBranch">
        <label for="git-branch">{{ $t('Branch to deploy') }}</label>
        <div class="branch-row">
          <input id="git-branch" v-model="branchInput" class="pp-input mono" maxlength="100" autocomplete="off" spellcheck="false">
          <button type="submit" class="btn btn-small" :disabled="busy || !branchInput.trim() || branchInput.trim() === data.branch">{{ $t('Save') }}</button>
          <span v-if="branchSaved" class="pp-chip on">{{ $t('Saved') }}</span>
        </div>
        <p class="pp-sub">{{ $t('If a deployment fails with “Remote branch … not found”, set the branch your repository really uses (often') }} <span class="mono">{{ $t('master') }}</span>{{ $t('), then redeploy.') }}</p>
      </form>

      <div v-if="!data.autoDeploy" class="pp-actions">
        <button type="button" class="btn btn-primary" :disabled="busy" @click="setAuto(true)">
          <AppIcon name="gitBranch" :size="14" />
          {{ $t(busy ? 'Turning on…' : 'Turn on automatic deployment') }}
        </button>
      </div>

      <template v-else>
        <div v-if="revealed" class="pp-note accent" role="status">
          <AppIcon name="key" :size="16" />
          <span>{{ $t('Copy the secret now: it is shown only once. If you lose it, create a new one and update GitHub.') }}</span>
        </div>

        <ol class="steps">
          <li>
            <p class="pp-title">{{ $t('Open the webhook page of your repository') }}</p>
            <a class="btn btn-small" :href="hookPage" target="_blank" rel="noopener">{{ $t('Open on GitHub') }} <AppIcon name="externalLink" :size="12" /></a>
          </li>
          <li>
            <p class="pp-title">{{ $t('Payload URL') }}</p>
            <div class="pp-code"><code>{{ data.webhookUrl }}</code><button type="button" class="btn btn-small" @click="copy(data.webhookUrl, 'url')">{{ $t(copied === 'url' ? 'Copied' : 'Copy') }}</button></div>
          </li>
          <li>
            <p class="pp-title">{{ $t('Content type:') }} <span class="mono">{{ $t('application/json') }}</span></p>
          </li>
          <li>
            <p class="pp-title">{{ $t('Secret') }}</p>
            <div v-if="revealed" class="pp-code"><code>{{ revealed.secret }}</code><button type="button" class="btn btn-small" @click="copy(revealed.secret, 'secret')">{{ $t(copied === 'secret' ? 'Copied' : 'Copy') }}</button></div>
            <p v-else class="pp-muted">{{ $t('Set when you turned it on, and hidden since.') }} <button type="button" class="linkish" :disabled="busy" @click="regenerate">{{ $t('Create a new secret') }}</button> {{ $t('if you need it again.') }}</p>
          </li>
          <li>
            <p class="pp-title">{{ $t('Events: “Just the push event”, then Add webhook') }}</p>
            <p class="pp-muted">{{ $t('GitHub sends a test (ping): it appears below within seconds.') }}</p>
          </li>
        </ol>

        <div class="pp-actions">
          <button type="button" class="btn" :disabled="busy" @click="regenerate"><AppIcon name="refresh" :size="13" /> {{ $t('New secret') }}</button>
          <button type="button" class="btn btn-danger" :disabled="busy" @click="confirmOff = true">{{ $t('Turn off') }}</button>
        </div>
      </template>

      <div>
        <h3 class="sub">{{ $t('Recent deliveries') }}</h3>
        <ul v-if="data.deliveries.length" class="pp-list">
          <li v-for="row in data.deliveries" :key="row.id" class="pp-row">
            <span class="pp-chip" :class="OUTCOMES[row.outcome].css">{{ OUTCOMES[row.outcome].label }}</span>
            <div class="pp-grow">
              <p class="pp-title">{{ row.event }}<span v-if="row.commit" class="mono"> · {{ row.commit }}</span></p>
              <p class="pp-sub">{{ $t(row.detail) }}</p>
            </div>
            <span class="pp-sub">{{ adminAgo(row.createdAt) }}</span>
          </li>
        </ul>
        <p v-else class="pp-muted">{{ $t('Nothing received yet.') }}</p>
      </div>
    </template>

    <ConfirmDialog
      :open="confirmOff"
      :title="$t('Turn off automatic deployment?')"
      message="Pushes to GitHub will no longer deploy this project. You can turn it on again later; the secret is kept."
      confirm-label="Turn off"
      danger
      :busy="busy"
      @confirm="setAuto(false)"
      @cancel="confirmOff = false"
    />
  </div>
</template>

<style scoped>
.branch {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}

.branch label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}

.branch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 460px;
}

.branch-row .pp-input {
  flex: 1;
}

.steps {
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.steps li {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding-left: 34px;
  counter-increment: step;
}

.steps li::before {
  content: counter(step);
  position: absolute;
  left: 0;
  top: -1px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--border-strong);
  border-radius: 50%;
  color: var(--muted);
  font-size: 12px;
}

.steps .pp-code {
  align-self: stretch;
}

.sub {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
}

.linkish {
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary);
  font: inherit;
  cursor: pointer;
}
</style>
