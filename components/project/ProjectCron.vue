<script setup lang="ts">
import type { Project } from '~/types/project'
import { describeCron, minGapMinutes, nextRuns, parseCron } from '~~/worker/cron.mjs'

interface Job {
  id: string
  name: string
  schedule: string
  description: string
  method: 'GET' | 'POST'
  path: string
  timeoutSec: number
  enabled: boolean
  nextRunAt: string | null
  upcoming: string[]
  runRequested: boolean
  lastRunAt: string | null
  lastStatus: '' | 'ok' | 'failed' | 'skipped'
  lastCode: number | null
  failures: number
}
interface Run { id: string, startedAt: string, durationMs: number, status: 'ok' | 'failed' | 'skipped', httpStatus: number | null, detail: string, trigger: 'schedule' | 'manual' }

const props = defineProps<{ project: Project }>()
const base = `/api/projects/${props.project.id}/cron`

const { data, refresh } = await useFetch<{ jobs: Job[], max: number, minIntervalMinutes: number, secretSet: boolean, serviceLive: boolean }>(base, { key: `cron:${props.project.id}` })

const PRESETS = [
  { label: 'Every 5 minutes', value: '*/5 * * * *' },
  { label: 'Every hour', value: '0 * * * *' },
  { label: 'Every day at 03:00', value: '0 3 * * *' },
  { label: 'Every Monday at 08:00', value: '0 8 * * 1' },
]

const editing = ref<string | 'new' | null>(null)
const form = reactive({ name: '', schedule: '*/5 * * * *', method: 'POST' as 'GET' | 'POST', path: '/', timeoutSec: 30 })
const errors = reactive<Record<string, string>>({})
const busy = ref(false)
const failure = ref('')
const notice = ref('')
const expanded = ref('')
const runs = ref<Run[]>([])
const toDelete = ref<Job | null>(null)

const preview = computed(() => {
  try {
    parseCron(form.schedule)
    const gap = minGapMinutes(form.schedule)
    const min = data.value?.minIntervalMinutes ?? 1
    if (gap < min) return { error: `At most every ${min} minute${min > 1 ? 's' : ''}.`, text: '', runs: [] as Date[] }
    return { error: '', text: describeCron(form.schedule), runs: nextRuns(form.schedule, 3) }
  } catch (error) {
    return { error: (error as Error).message, text: '', runs: [] as Date[] }
  }
})

function startNew() {
  Object.assign(form, { name: '', schedule: '*/5 * * * *', method: 'POST', path: '/', timeoutSec: 30 })
  for (const key of Object.keys(errors)) delete errors[key]
  editing.value = 'new'
}

function startEdit(job: Job) {
  Object.assign(form, { name: job.name, schedule: job.schedule, method: job.method, path: job.path, timeoutSec: job.timeoutSec })
  for (const key of Object.keys(errors)) delete errors[key]
  editing.value = job.id
}

function apiError(error: unknown): string {
  const data = (error as { data?: { statusMessage?: string, data?: { errors?: Record<string, string> } } }).data
  for (const key of Object.keys(errors)) delete errors[key]
  Object.assign(errors, data?.data?.errors ?? {})
  return data?.statusMessage || 'Something went wrong. Please try again.'
}

async function save() {
  busy.value = true
  failure.value = ''
  try {
    if (editing.value === 'new') {
      const result = await $fetch<{ secretCreated: boolean }>(base, { method: 'POST', body: { ...form } })
      if (result.secretCreated) notice.value = 'The secret is created. Your service receives it as DEPLAY_CRON_SECRET after its next deployment or restart.'
    } else {
      await $fetch(`${base}/${editing.value}`, { method: 'PATCH', body: { ...form } })
    }
    editing.value = null
    await refresh()
  } catch (error) {
    failure.value = apiError(error)
  } finally {
    busy.value = false
  }
}

async function toggle(job: Job) {
  failure.value = ''
  try {
    await $fetch(`${base}/${job.id}`, { method: 'PATCH', body: { enabled: !job.enabled } })
    await refresh()
  } catch (error) {
    failure.value = apiError(error)
  }
}

async function runNow(job: Job) {
  failure.value = ''
  try {
    await $fetch(`${base}/${job.id}/run`, { method: 'POST' })
    await refresh()
    // Le worker prend la demande en quelques secondes : on relit le résultat
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise((done) => setTimeout(done, 2500))
      await refresh()
      if (expanded.value === job.id) await loadRuns(job.id)
      if (!data.value?.jobs.find((item) => item.id === job.id)?.runRequested) break
    }
  } catch (error) {
    failure.value = apiError(error)
  }
}

async function remove() {
  if (!toDelete.value) return
  busy.value = true
  try {
    await $fetch(`${base}/${toDelete.value.id}`, { method: 'DELETE' })
    toDelete.value = null
    await refresh()
  } catch (error) {
    failure.value = apiError(error)
  } finally {
    busy.value = false
  }
}

async function loadRuns(id: string) {
  runs.value = (await $fetch<{ runs: Run[] }>(`${base}/${id}/runs`)).runs
}

async function showRuns(job: Job) {
  if (expanded.value === job.id) { expanded.value = ''; return }
  expanded.value = job.id
  runs.value = []
  await loadRuns(job.id)
}

const dot = (job: Job) => (job.lastStatus === 'ok' ? 'ok' : job.lastStatus === 'failed' ? 'bad' : job.lastStatus === 'skipped' ? 'warn' : '')
const snippet = `app.post('/api/cleanup', (req, res) => {
  if (req.headers['x-deplay-cron-secret'] !== process.env.DEPLAY_CRON_SECRET) return res.status(401).end()
  // …your task…
  res.json({ ok: true })
})`
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Scheduled tasks') }}</h3>
        <p class="pp-muted">{{ $t('Call a path of your service on a schedule (cron, UTC): clean-ups, reports, syncs. At most {0} tasks per service.', [data?.max ?? 5]) }}</p>
      </div>
      <button v-if="editing === null && (data?.jobs.length ?? 0) < (data?.max ?? 5)" type="button" class="btn btn-primary btn-small" @click="startNew"><AppIcon name="plus" :size="13" /> {{ $t('Add a task') }}</button>
    </div>

    <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>
    <p v-if="notice" class="pp-note accent" role="status">{{ notice }}</p>
    <p v-if="data && !data.serviceLive" class="pp-note warn">{{ $t('The service is not live: tasks are skipped until it is.') }}</p>

    <form v-if="editing !== null" class="pp-form" @submit.prevent="save">
      <div class="pp-field">
        <label for="cron-name">{{ $t('Name') }}</label>
        <input id="cron-name" v-model="form.name" class="pp-input" maxlength="60" :placeholder="$t('Nightly clean-up')" required>
        <span v-if="errors.name" class="pp-err">{{ errors.name }}</span>
      </div>
      <div class="pp-field">
        <label for="cron-path">{{ $t('Request') }}</label>
        <div class="req">
          <select v-model="form.method" class="pp-select" :aria-label="$t('Method')"><option>{{ $t('POST') }}</option><option>{{ $t('GET') }}</option></select>
          <input id="cron-path" v-model="form.path" class="pp-input mono" maxlength="200" :placeholder="$t('/api/cleanup')" required>
        </div>
        <span v-if="errors.path" class="pp-err">{{ errors.path }}</span>
      </div>
      <div class="pp-field full">
        <label for="cron-schedule">{{ $t('Schedule (minute hour day month weekday, UTC)') }}</label>
        <input id="cron-schedule" v-model="form.schedule" class="pp-input mono" maxlength="100" required>
        <div class="pp-actions presets">
          <button v-for="preset in PRESETS" :key="preset.value" type="button" class="pp-chip" @click="form.schedule = preset.value">{{ $t(preset.label) }}</button>
        </div>
        <span v-if="preview.error || errors.schedule" class="pp-err">{{ errors.schedule || preview.error }}</span>
        <span v-else class="pp-sub">{{ preview.text || 'Custom schedule' }} · next: {{ preview.runs.map((date) => date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })).join(', ') }}</span>
      </div>
      <div class="pp-field">
        <label for="cron-timeout">{{ $t('Timeout (seconds)') }}</label>
        <input id="cron-timeout" v-model.number="form.timeoutSec" type="number" min="1" max="300" class="pp-input">
        <span v-if="errors.timeoutSec" class="pp-err">{{ errors.timeoutSec }}</span>
      </div>
      <div class="pp-actions full">
        <button type="submit" class="btn btn-primary" :disabled="busy || !!preview.error">{{ $t(busy ? 'Saving…' : editing === 'new' ? 'Create task' : 'Save changes') }}</button>
        <button type="button" class="btn" :disabled="busy" @click="editing = null">{{ $t('Cancel') }}</button>
      </div>
    </form>

    <ul v-if="data?.jobs.length" class="pp-list">
      <li v-for="job in data.jobs" :key="job.id" class="job">
        <div class="pp-row">
          <span class="pp-dot" :class="dot(job)" :title="job.lastStatus || 'never run'" />
          <div class="pp-grow">
            <p class="pp-title">{{ job.name }} <span v-if="!job.enabled" class="pp-chip">{{ $t('Paused') }}</span><span v-else-if="job.failures >= 3" class="pp-chip bad">{{ $t('{0} failures in a row', [job.failures]) }}</span></p>
            <p class="pp-sub"><span class="mono">{{ job.schedule }}</span> · {{ job.description || 'Custom schedule' }} · <span class="mono">{{ job.method }} {{ job.path }}</span></p>
            <p class="pp-sub">
              <template v-if="job.enabled && job.nextRunAt">{{ $t('Next {0} ·', [adminAgo(job.nextRunAt)]) }} </template>
              {{ job.lastRunAt ? `Last ${adminAgo(job.lastRunAt)}: ${job.lastStatus}${job.lastCode ? ` (HTTP ${job.lastCode})` : ''}` : 'Never ran' }}
            </p>
          </div>
          <button type="button" class="pp-switch" role="switch" :aria-checked="job.enabled" :aria-label="`${job.enabled ? 'Pause' : 'Enable'} ${job.name}`" @click="toggle(job)" />
        </div>
        <div class="pp-actions tools">
          <button type="button" class="btn btn-small" :disabled="!job.enabled || job.runRequested" @click="runNow(job)"><AppIcon name="play" :size="12" /> {{ $t(job.runRequested ? 'Queued…' : 'Run now') }}</button>
          <button type="button" class="btn btn-small" @click="showRuns(job)">{{ $t(expanded === job.id ? 'Hide history' : 'History') }}</button>
          <button type="button" class="btn btn-small" @click="startEdit(job)">{{ $t('Edit') }}</button>
          <button type="button" class="btn btn-small btn-danger" @click="toDelete = job">{{ $t('Delete') }}</button>
        </div>
        <ul v-if="expanded === job.id" class="runs">
          <li v-if="!runs.length" class="pp-sub">{{ $t('No run yet.') }}</li>
          <li v-for="run in runs" :key="run.id">
            <span class="pp-dot" :class="run.status === 'ok' ? 'ok' : run.status === 'failed' ? 'bad' : 'warn'" />
            <span class="when">{{ adminDate(run.startedAt) }}</span>
            <span>{{ run.status }}{{ run.httpStatus ? ` · HTTP ${run.httpStatus}` : '' }}{{ run.durationMs ? ` · ${run.durationMs} ms` : '' }}{{ run.trigger === 'manual' ? ' · manual' : '' }}</span>
            <span class="pp-sub detail">{{ $t(run.detail) }}</span>
          </li>
        </ul>
      </li>
    </ul>
    <p v-else-if="editing === null" class="pp-muted">{{ $t('No scheduled task yet.') }}</p>

    <details class="how">
      <summary>{{ $t('How your service recognises a scheduled call') }}</summary>
      <p class="pp-muted">{{ $t('The call comes from the server itself (127.0.0.1) with the header') }} <span class="mono">{{ $t('x-deplay-cron-secret') }}</span>{{ $t('. Compare it to the environment variable') }} <span class="mono">{{ $t('DEPLAY_CRON_SECRET') }}</span>{{ $t(', which Deplay gives your service once the first task exists (after its next deployment or restart). Anyone can reach your public address, so check the secret.') }}</p>
      <pre class="pp-code"><code>{{ snippet }}</code></pre>
    </details>

    <ConfirmDialog
      :open="!!toDelete"
      :title="$t('Delete this task?')"
      :message="toDelete ? `“${toDelete.name}” and its history will be removed.` : ''"
      confirm-label="Delete"
      danger
      :busy="busy"
      @confirm="remove"
      @cancel="toDelete = null"
    />
  </div>
</template>

<style scoped>
.req {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  gap: 8px;
}

.presets {
  margin-top: 6px;
}

.presets .pp-chip {
  cursor: pointer;
}

.presets .pp-chip:hover {
  color: var(--text);
  border-color: var(--border-strong);
}

.job {
  padding: 4px 0 12px;
  border-top: 1px solid var(--border);
}

.job:first-child {
  border-top: 0;
}

.job .pp-row {
  border-top: 0;
  padding-bottom: 6px;
}

.tools {
  padding-left: 23px;
}

.runs {
  margin: 10px 0 0 23px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}

.runs li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.when {
  color: var(--muted);
}

.detail {
  flex-basis: 100%;
  padding-left: 19px;
}

.how {
  font-size: 13px;
}

.how summary {
  cursor: pointer;
  color: var(--muted);
}

.how p,
.how pre {
  margin-top: 10px;
}

.how pre {
  display: block;
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
}
</style>
