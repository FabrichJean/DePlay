<script setup lang="ts">
import type { Analysis, Finding, Level } from '~/utils/project-analysis.mjs'
import type { WebsiteProjectInput } from '~/types/website'
import { checkSignature, uploadSnapshot } from '~/utils/upload-snapshot'

// Étape « Check & optimize » : Deplay lit le projet (dépôt GitHub ou fichiers déposés), le compare aux réglages saisis et dit ce qui ferait
// échouer le déploiement, avec un correctif en un clic. L'analyse est refaite à chaque modification des réglages.
export interface CheckState {
  status: 'idle' | 'running' | 'done' | 'failed'
  analysis: Analysis | null
  error: string
  /** Réglages analysés : si le formulaire change, le résultat est périmé */
  signature: string
}

const props = defineProps<{
  form: WebsiteProjectInput
  files: File[]
}>()
const state = defineModel<CheckState>('state', { required: true })
const emit = defineEmits<{
  apply: [patch: Record<string, unknown>, label: string]
  goto: [step: number]
}>()

const signature = computed(() => checkSignature(props.form, props.files))

let sequence = 0
let timer: ReturnType<typeof setTimeout> | undefined
const applied = ref('')

async function run() {
  const id = ++sequence
  const sig = signature.value
  state.value = { ...state.value, status: 'running', error: '' }
  try {
    const form = props.form
    const config = {
      name: form.name, type: form.type, source: form.source, runtime: form.runtime, repository: form.repository, branch: form.branch,
      preset: form.preset, rootDirectory: form.rootDirectory, installCommand: form.installCommand, buildCommand: form.buildCommand,
      outputDirectory: form.outputDirectory, startCommand: form.startCommand,
      dockerfile: form.dockerfile ?? '', containerPort: form.containerPort ?? '',
      // Les noms seulement : les valeurs des variables ne quittent pas le formulaire
      envKeys: form.env.map((item) => item.key).filter(Boolean),
      emptyEnvKeys: form.env.filter((item) => item.key && item.value === '').map((item) => item.key),
    }
    const upload = form.source === 'upload' ? await uploadSnapshot(props.files, form.rootDirectory, form.dockerfile) : undefined
    const result = await $fetch<{ analysis: Analysis }>('/api/projects/analyze', { method: 'POST', body: { config, upload } })
    if (id !== sequence) return
    state.value = { status: 'done', analysis: result.analysis, error: '', signature: sig }
  } catch (error) {
    if (id !== sequence) return
    const message = (error as { data?: { statusMessage?: string } }).data?.statusMessage || (error instanceof Error ? error.message : '')
    state.value = { status: 'failed', analysis: null, error: message || 'The project could not be checked.', signature: sig }
  }
}

function schedule(delay = 350) {
  clearTimeout(timer)
  timer = setTimeout(run, delay)
}

onMounted(() => { if (state.value.status === 'idle' || state.value.signature !== signature.value) run() })
watch(signature, () => { if (state.value.signature !== signature.value) schedule() })
onBeforeUnmount(() => { clearTimeout(timer); sequence++ })

const analysis = computed(() => state.value.analysis)
const running = computed(() => state.value.status === 'running')
const stale = computed(() => state.value.signature !== signature.value)

const GROUPS: { level: Level, title: string }[] = [
  { level: 'error', title: 'To fix before deploying' },
  { level: 'warn', title: 'To review' },
  { level: 'info', title: 'Good to know' },
]
const grouped = computed(() => GROUPS.map((group) => ({ ...group, items: (analysis.value?.findings ?? []).filter((item) => item.level === group.level) })).filter((group) => group.items.length))
const passed = computed(() => (analysis.value?.findings ?? []).filter((item) => item.level === 'ok'))
const showPassed = ref(false)

const ICONS = { error: 'xCircle', warn: 'alert', info: 'info', ok: 'checkCircle' } as const

const headline = computed(() => {
  const summary = analysis.value?.summary
  if (!summary) return null
  if (summary.errors) return { tone: 'bad', icon: 'xCircle', text: `${summary.errors} problem${summary.errors > 1 ? 's' : ''} would make this deployment fail`, hint: 'Apply the suggested fixes, or edit the settings: the check runs again by itself.' }
  if (summary.warnings) return { tone: 'warn', icon: 'alert', text: `Ready to deploy, with ${summary.warnings} thing${summary.warnings > 1 ? 's' : ''} to review`, hint: 'None of them stops the deployment.' }
  return { tone: 'ok', icon: 'checkCircle', text: 'Everything looks good', hint: `${summary.passed} check${summary.passed > 1 ? 's' : ''} passed.` }
})

function apply(patch: Record<string, unknown>, label: string) {
  applied.value = label
  emit('apply', patch, label)
}

function applyAll() {
  const changes = analysis.value?.changes ?? []
  if (!changes.length) return
  apply(Object.fromEntries(changes.map((change) => [change.field, change.to])), 'Recommended settings')
}

const FIELD_LABEL: Record<string, string> = { type: 'Project type', runtime: 'Runtime', preset: 'Framework', installCommand: 'Install command', buildCommand: 'Build command', outputDirectory: 'Output directory', startCommand: 'Start command', dockerfile: 'Dockerfile', containerPort: 'Container port' }
const RUNTIME_LABEL: Record<string, string> = { node: 'Node.js', python: 'Python', docker: 'Docker' }
const display = (field: string, value: string) => {
  if (field === 'type') return value === 'webservice' ? 'Web service' : 'Website'
  if (field === 'runtime') return RUNTIME_LABEL[value] ?? value
  return value || '—'
}

function firstFix(item: Finding) {
  return item.fixes?.[0]
}
</script>

<template>
  <div class="step-body">
    <header class="step-head">
      <div>
        <h2>{{ $t('Check your project') }}</h2>
        <p class="muted">{{ $t('Deplay reads your project, compares it with these settings and tells you what would make the deployment fail.') }}</p>
      </div>
      <button type="button" class="btn btn-small" :disabled="running" @click="run">
        <AppIcon name="refresh" :size="13" />
        {{ $t('Check again') }}
      </button>
    </header>

    <div v-if="running || (!analysis && state.status !== 'failed')" class="working" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true" />
      <div>
        <strong>{{ $t('Checking your project…') }}</strong>
        <p class="muted">{{ form.source === 'upload' ? $t('Reading your files') : $t('Reading {0} ({1})', [form.repository, form.branch || $t('default branch')]) }}{{ $t(', then comparing with your settings.') }}</p>
      </div>
    </div>

    <p v-else-if="state.status === 'failed'" class="notice warn" role="alert">
      <AppIcon name="alert" :size="16" />
      <span><strong>{{ $t('The check could not run.') }}</strong> {{ $t('{0} You can still continue, but problems will only show up in the build log.', [state.error]) }}</span>
    </p>

    <template v-if="analysis">
      <div v-if="headline" class="headline" :class="headline.tone" role="status">
        <AppIcon :name="(headline.icon as any)" :size="20" />
        <div>
          <strong>{{ $t(headline.text) }}</strong>
          <p>{{ $t(headline.hint) }}</p>
        </div>
      </div>

      <p v-if="stale && !running" class="muted small">{{ $t('Settings changed: checking again…') }}</p>
      <p v-if="applied && !running && !stale" class="applied"><AppIcon name="check" :size="13" /> {{ $t('Applied: {0}', [applied]) }}</p>

      <dl class="detected">
        <div><dt>{{ $t('Detected') }}</dt><dd>{{ $t(analysis.detected.label) }}</dd></div>
        <div v-if="analysis.detected.packageManager"><dt>{{ $t('Package manager') }}</dt><dd>{{ analysis.detected.packageManager }}</dd></div>
        <div v-if="analysis.detected.node"><dt>{{ $t('Build image') }}</dt><dd>{{ $t('Node.js {0}', [analysis.detected.node.image]) }}<template v-if="analysis.detected.node.engines"> {{ $t('· project asks {0}', [analysis.detected.node.engines]) }}</template></dd></div>
        <div v-if="form.source === 'upload'"><dt>{{ $t('Files') }}</dt><dd>{{ files.length }}</dd></div>
      </dl>

      <p v-if="analysis.partial" class="muted small">{{ $t('This repository is very large: the file list is partial, so some checks may be incomplete.') }}</p>

      <section v-for="group in grouped" :key="group.level" class="group">
        <h3 class="group-title" :class="group.level">{{ $t(group.title) }} <span>{{ group.items.length }}</span></h3>
        <ul class="findings">
          <li v-for="item in group.items" :key="item.id" class="finding" :class="item.level">
            <AppIcon :name="ICONS[item.level]" :size="17" class="finding-icon" />
            <div class="finding-body">
              <p class="finding-title">{{ $t(item.title) }}</p>
              <p v-if="item.detail" class="finding-detail">{{ $t(item.detail) }}</p>
              <div v-if="item.fixes?.length || item.edit !== undefined" class="finding-actions">
                <button
                  v-for="(fix, index) in item.fixes"
                  :key="fix.label"
                  type="button"
                  class="btn btn-small"
                  :class="{ 'btn-primary': index === 0 && item.level === 'error' }"
                  :disabled="running"
                  @click="apply(fix.patch, fix.label)"
                >
                  {{ $t(fix.label) }}
                </button>
                <button v-if="item.edit !== undefined && !firstFix(item)" type="button" class="link-btn" @click="emit('goto', item.edit)">{{ $t('Edit settings') }}</button>
                <button v-else-if="item.edit !== undefined" type="button" class="link-btn" @click="emit('goto', item.edit)">{{ $t('or edit manually') }}</button>
              </div>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="analysis.changes.length" class="group">
        <h3 class="group-title">{{ $t('Recommended settings') }} <span>{{ analysis.changes.length }}</span></h3>
        <p class="muted small">{{ $t('What Deplay suggests for {0}. Optional: your own values are kept unless you apply a change.', [analysis.detected.label]) }}</p>
        <table class="changes">
          <thead><tr><th>{{ $t('Setting') }}</th><th>{{ $t('Now') }}</th><th>{{ $t('Recommended') }}</th><th /></tr></thead>
          <tbody>
            <tr v-for="change in analysis.changes" :key="change.field">
              <td>{{ FIELD_LABEL[change.field] ?? change.label }}</td>
              <td class="mono now">{{ display(change.field, change.from) }}</td>
              <td class="mono rec">{{ display(change.field, change.to) }}</td>
              <td><button type="button" class="link-btn" :disabled="running" @click="apply({ [change.field]: change.to }, change.label)">{{ $t('Apply') }}</button></td>
            </tr>
          </tbody>
        </table>
        <button type="button" class="btn btn-small" :disabled="running" @click="applyAll">{{ $t('Apply all recommended settings') }}</button>
      </section>
      <p v-else-if="analysis.recommended" class="match"><AppIcon name="checkCircle" :size="14" /> {{ $t('Your settings match what Deplay recommends for this project.') }}</p>

      <section v-if="passed.length" class="group">
        <button type="button" class="passed-toggle" :aria-expanded="showPassed" @click="showPassed = !showPassed">
          <AppIcon name="chevronRight" :size="13" :class="{ open: showPassed }" />
          {{ passed.length }} check{{ passed.length > 1 ? 's' : '' }} passed
        </button>
        <ul v-if="showPassed" class="findings passed">
          <li v-for="item in passed" :key="item.id" class="finding ok">
            <AppIcon name="checkCircle" :size="15" class="finding-icon" />
            <div class="finding-body"><p class="finding-title">{{ $t(item.title) }}</p><p v-if="item.detail" class="finding-detail">{{ $t(item.detail) }}</p></div>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.step-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.step-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.step-head h2 {
  font-size: 18px;
  font-weight: 600;
}

.muted {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.small {
  font-size: 12px;
}

.working {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.spinner {
  width: 20px;
  height: 20px;
  border: 2px solid var(--border-strong);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  flex-shrink: 0;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.notice {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  line-height: 1.5;
}

.notice.warn {
  background: rgba(245, 158, 11, 0.1);
  color: var(--warn-text);
}

.headline {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 14px 16px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
}

.headline strong {
  font-size: 14px;
}

.headline p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--muted);
}

.headline.bad {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(248, 113, 113, 0.08);
  color: var(--danger);
}

.headline.warn {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.08);
  color: var(--warn-text);
}

.headline.ok {
  border-color: rgba(34, 199, 138, 0.4);
  background: rgba(34, 199, 138, 0.08);
  color: var(--ok);
}

.headline strong {
  color: var(--text);
}

.applied {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--ok);
}

.detected {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.detected dt {
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--subtle);
}

.detected dd {
  margin: 2px 0 0;
  font-size: 13.5px;
  font-weight: 600;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--muted);
}

.group-title span {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--border);
  font-size: 11px;
  letter-spacing: 0;
}

.group-title.error {
  color: var(--danger);
}

.group-title.warn {
  color: var(--warn-text);
}

.findings {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.finding {
  display: flex;
  gap: 11px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-left-width: 3px;
  border-radius: var(--radius-sm);
  background: var(--bg);
}

.finding.error {
  border-left-color: var(--danger);
}

.finding.warn {
  border-left-color: var(--warn);
}

.finding.info {
  border-left-color: var(--primary);
}

.finding.ok {
  border-left-color: var(--ok);
  padding: 8px 12px;
}

.finding-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

.finding.error .finding-icon {
  color: var(--danger);
}

.finding.warn .finding-icon {
  color: var(--warn);
}

.finding.info .finding-icon {
  color: var(--primary);
}

.finding.ok .finding-icon {
  color: var(--ok);
}

.finding-body {
  min-width: 0;
  flex: 1;
}

.finding-title {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.finding-detail {
  margin-top: 3px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.finding-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.link-btn {
  white-space: nowrap;
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.link-btn:hover:not(:disabled) {
  text-decoration: underline;
}

.link-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.changes {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}

.changes th {
  text-align: left;
  padding: 6px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--subtle);
}

.changes td {
  padding: 8px;
  border-top: 1px solid var(--border);
  vertical-align: top;
  overflow-wrap: anywhere;
}

.changes td:last-child {
  white-space: nowrap;
  text-align: right;
}

.changes .now {
  color: var(--muted);
}

.changes .rec {
  color: var(--text);
}

.mono {
  font-family: var(--font-mono);
  font-size: 12px;
}

.match {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ok);
}

.passed-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.passed-toggle:hover {
  color: var(--text);
}

.passed-toggle svg {
  transition: transform 0.15s;
}

.passed-toggle svg.open {
  transform: rotate(90deg);
}

.findings.passed {
  gap: 4px;
}

@media (max-width: 640px) {
  .step-head {
    flex-direction: column;
  }

  .changes th:nth-child(2),
  .changes td:nth-child(2) {
    display: none;
  }
}
</style>
