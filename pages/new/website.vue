<script setup lang="ts">
import { PRESETS } from '~/constants/presets'
import type { CreatedProject, WebsiteProjectInput } from '~/types/website'
import { envVariablesError } from '~/utils/env-variables'
import { checkSignature } from '~/utils/upload-snapshot'
import type { CheckState } from '~/components/website/StepCheck.vue'

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024

const route = useRoute()
const isService = route.query.type === 'webservice'

useHead({ title: isService ? 'New web service · Deplay' : 'New website · Deplay' })

const form = reactive<WebsiteProjectInput>({
  name: '',
  type: isService ? 'webservice' : 'website',
  runtime: 'node',
  startCommand: '',
  dockerfile: 'Dockerfile',
  containerPort: '',
  source: 'git',
  repository: '',
  branch: 'main',
  preset: isService ? 'nuxt' : 'static',
  rootDirectory: './',
  installCommand: isService ? PRESETS[0].installCommand : '',
  buildCommand: '',
  outputDirectory: isService ? PRESETS[0].outputDirectory : '.',
  env: [],
})

const current = ref(0)
const uploadedFiles = ref<File[]>([])
const errors = ref<Partial<Record<keyof WebsiteProjectInput | 'files' | 'check', string>>>({})
// Résultat de l'étape « Check & optimize » : bloque l'étape suivante tant qu'un problème certain n'est pas corrigé
const check = ref<CheckState>({ status: 'idle', analysis: null, error: '', signature: '' })
const submitting = ref(false)
const submitError = ref('')
const uploadProgress = ref<UploadProgress | null>(null)
const { getToken } = useAuth()

const phaseLabel = computed(() => {
  const labels = {
    preparing: 'Preparing files…',
    sending: 'Uploading files…',
    processing: 'Processing on server…',
  }
  return uploadProgress.value ? labels[uploadProgress.value.phase] : ''
})

const progressDetail = computed(() => {
  const progress = uploadProgress.value
  if (!progress) return ''
  // Pendant la préparation, on compte les fichiers ; ensuite, les octets envoyés
  return progress.phase === 'preparing'
    ? `${progress.loaded} / ${progress.total} files`
    : `${formatBytes(progress.loaded)} / ${formatBytes(progress.total)}`
})
const created = ref<CreatedProject | null>(null)

// Résumé affiché sous chaque étape terminée
const steps = computed(() => {
  const presetLabel = PRESETS.find((item) => item.value === form.preset)?.label ?? form.preset
  return [
    {
      key: 'repository',
      label: 'Import repository',
      summary: sourceSummary(),
    },
    {
      key: 'configure',
      label: 'Configure',
      summary: `${form.name || '—'} · ${form.type === 'webservice' && form.runtime === 'docker' ? 'Docker' : presetLabel}`,
    },
    {
      key: 'environment',
      label: 'Environment variables',
      summary: form.env.length ? `${form.env.length} variable${form.env.length > 1 ? 's' : ''}` : 'None',
    },
    { key: 'check', label: 'Check & optimize', summary: checkSummary() },
    { key: 'review', label: 'Review & deploy' },
  ]
})

function checkSummary(): string {
  const summary = check.value.analysis?.summary
  if (!summary) return check.value.status === 'failed' ? 'Not checked' : ''
  if (summary.errors) return `${summary.errors} to fix`
  return summary.warnings ? `${summary.warnings} to review` : 'All good'
}

function sourceSummary(): string {
  if (form.source === 'upload') {
    const count = uploadedFiles.value.length
    return count ? `${count} uploaded file${count > 1 ? 's' : ''}` : ''
  }
  return form.repository ? `${form.repository} · ${form.branch}` : ''
}

// Le message « corrigez d'abord » disparaît dès que l'analyse change
watch(check, () => { if (errors.value.check) errors.value = { ...errors.value, check: undefined } })

// Un correctif de l'étape de vérification change plusieurs champs d'un coup, y compris le framework : ses commandes ne doivent pas être remplacées
let applyingFix = false
const PATCHABLE = new Set(['type', 'runtime', 'preset', 'rootDirectory', 'installCommand', 'buildCommand', 'outputDirectory', 'startCommand', 'branch', 'name', 'dockerfile', 'containerPort'])
async function applyFix(patch: Record<string, unknown>) {
  applyingFix = true
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'envAdd' && Array.isArray(value)) {
      const known = new Set(form.env.map((item) => item.key))
      for (const name of value) if (typeof name === 'string' && !known.has(name)) form.env.push({ key: name, value: '' })
    } else if (PATCHABLE.has(key) && typeof value === 'string') {
      ;(form as unknown as Record<string, string>)[key] = value
    }
  }
  await nextTick()
  applyingFix = false
}

// Changer de framework remplit les commandes par défaut
watch(
  () => form.preset,
  (preset) => {
    if (applyingFix) return
    const defaults = PRESETS.find((item) => item.value === preset)
    if (!defaults) return
    form.installCommand = defaults.installCommand
    form.buildCommand = defaults.buildCommand
    form.outputDirectory = defaults.outputDirectory
  },
)

// Runtime Docker : les commandes sont celles du Dockerfile. En quittant Docker, la commande d'installation du runtime revient.
watch(
  () => form.runtime,
  (runtime, previous) => {
    if (applyingFix) return
    if (runtime === 'docker') {
      form.installCommand = ''
      form.buildCommand = ''
    } else if (previous === 'docker') {
      form.installCommand = runtime === 'python' ? 'pip install -r requirements.txt' : 'npm install'
    }
  },
)

// Contrôle uniquement les champs de l'étape demandée
function validateStep(step: number): boolean {
  const result: typeof errors.value = {}

  if (step === 0) {
    if (form.source === 'upload') {
      const totalBytes = uploadedFiles.value.reduce((sum, file) => sum + file.size, 0)
      if (!uploadedFiles.value.length) result.files = 'Add at least one file or folder.'
      else if (totalBytes > MAX_UPLOAD_BYTES) result.files = 'Uploads are limited to 200 MB. Remove large files and try again.'
    } else {
      if (!form.repository) result.repository = 'Choose a repository to import.'
      if (!form.branch.trim()) result.branch = 'Branch is required.'
    }
  }

  if (step === 1) {
    if (!NAME_PATTERN.test(form.name)) result.name = 'Use 3–40 lowercase letters, digits or dashes.'
    const docker = form.type === 'webservice' && form.runtime === 'docker'
    if (form.type === 'webservice' && !docker && !form.startCommand.trim()) result.startCommand = 'Enter the command that starts the service.'
    if (docker) {
      const path = (form.dockerfile ?? '').trim()
      if (path && (path.startsWith('/') || path.split('/').includes('..') || /[^A-Za-z0-9._/-]/.test(path))) result.dockerfile = 'Use a path inside the project, for example Dockerfile or docker/Dockerfile.prod.'
      const port = (form.containerPort ?? '').trim()
      if (port && !(/^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) result.containerPort = 'Use a port between 1 and 65535, or leave it empty.'
    }
    if (!form.rootDirectory.trim()) result.rootDirectory = 'Root directory is required.'
    if (form.type === 'website' && !form.outputDirectory.trim()) result.outputDirectory = 'Output directory is required.'
  }

  if (step === 2) {
    const envError = envVariablesError(form.env)
    if (envError) result.env = envError
  }

  if (step === 3) {
    const state = check.value
    if (state.status === 'running' || (state.status === 'done' && state.signature !== checkSignature(form, uploadedFiles.value))) {
      result.check = 'The check is still running. Wait a moment.'
    } else if (state.status === 'done' && state.analysis && !state.analysis.ok) {
      const count = state.analysis.summary.errors
      result.check = `Fix the ${count} problem${count > 1 ? 's' : ''} marked in red: ${count > 1 ? 'they' : 'it'} would make the deployment fail.`
    }
    // Si l'analyse n'a pas pu avoir lieu (GitHub injoignable…), on ne bloque pas : le build dira ce qui ne va pas
  }

  errors.value = result
  return Object.keys(result).length === 0
}

function next() {
  if (!validateStep(current.value)) return
  current.value = Math.min(current.value + 1, steps.value.length - 1)
}

function back() {
  errors.value = {}
  current.value = Math.max(current.value - 1, 0)
}

// On ne peut revenir que vers une étape déjà atteinte
function goTo(step: number) {
  if (step > current.value) return
  errors.value = {}
  current.value = step
}

async function submit() {
  submitError.value = ''
  // Revalide tout le parcours avant l'envoi, au cas où une étape a été modifiée
  for (let step = 0; step < steps.value.length - 1; step++) {
    if (!validateStep(step)) {
      current.value = step
      return
    }
  }

  submitting.value = true
  try {
    if (form.source === 'upload') {
      // Multipart : la configuration en JSON + les fichiers, avec leur chemin relatif pour les dossiers
      // Étape 1 : optimisation des images et archive zip, dans le navigateur
      const total = uploadedFiles.value.length
      uploadProgress.value = { phase: 'preparing', loaded: 0, total, percent: 0 }
      const archive = await packProject(uploadedFiles.value, ({ done, total: count }) => {
        uploadProgress.value = {
          phase: 'preparing',
          loaded: done,
          total: count,
          percent: Math.round((done / count) * 100),
        }
      })

      // Étape 2 : envoi de la configuration et de l'archive
      const body = new FormData()
      body.append('config', JSON.stringify({ ...form }))
      body.append('archive', archive, 'project.zip')
      // Jeton frais juste avant l'envoi : la préparation peut durer plusieurs minutes
      // useAuth renvoie getToken sous forme réactive : on en extrait la fonction
      const token = await unref(getToken)()
      created.value = await postWithProgress<CreatedProject>(
        '/api/projects/website',
        body,
        (progress) => {
          uploadProgress.value = progress
        },
        token ? { Authorization: `Bearer ${token}` } : {},
      )
    } else {
      created.value = await $fetch<CreatedProject>('/api/projects/website', {
        method: 'POST',
        body: { ...form },
      })
    }

    // Une fois créé, on ouvre directement la page de détail : le build y apparaît en direct
    await navigateTo(`/projects/${created.value.id}`)
  } catch (error) {
    // Affiche le message renvoyé par l'API (ex. « Upload exceeds 200 MB »), sinon un message générique
    const body = (error as { data?: { statusMessage?: string; data?: { errors?: Record<string, string> } } }).data
    const fieldError = body?.data?.errors ? Object.values(body.data.errors)[0] : undefined
    // Erreur côté navigateur (préparation, jeton, réseau) : on affiche son vrai message
    console.error('Project creation failed:', error)
    const clientMessage = error instanceof Error ? error.message : undefined
    submitError.value = fieldError ?? body?.statusMessage ?? clientMessage ?? 'Could not create the project. Please try again.'
  } finally {
    submitting.value = false
    uploadProgress.value = null
  }
}
</script>

<template>
  <div class="page">
    <NuxtLink to="/websites" class="back-link">
      <AppIcon name="arrowLeft" :size="16" />
      {{ $t('Back to projects') }}
    </NuxtLink>

    <section v-if="created" class="card success">
      <span class="success-icon"><AppIcon name="check" :size="22" /></span>
      <h2>{{ $t('Project “{0}” created', [created.name]) }}</h2>
      <p class="muted">{{ $t('The first build will start shortly.') }}</p>
      <NuxtLink to="/websites" class="btn btn-primary">{{ $t('Go to websites') }}</NuxtLink>
    </section>

    <template v-else>
      <section class="card">
        <WizardStepper :steps="steps" :current="current" @go="goTo">
          <template #step-repository>
            <StepRepository
              :form="form"
              v-model:files="uploadedFiles"
              :error="errors.repository || errors.branch || errors.files"
            />
          </template>
          <template #step-configure>
            <StepConfigure :form="form" :errors="errors" />
          </template>
          <template #step-environment>
            <StepEnvironment :form="form" :files="uploadedFiles" :error="errors.env" />
          </template>
          <template #step-check>
            <StepCheck v-model:state="check" :form="form" :files="uploadedFiles" @apply="applyFix" @goto="goTo" />
            <p v-if="errors.check" class="banner" role="alert">{{ errors.check }}</p>
          </template>
          <template #step-review>
            <StepReview :form="form" @edit="goTo" />
          </template>
        </WizardStepper>
      </section>

      <div v-if="uploadProgress" class="progress" role="status" aria-live="polite">
        <div class="progress-head">
          <span>{{ phaseLabel }}</span>
          <span>{{ uploadProgress.percent }}%</span>
        </div>
        <div class="progress-bar" role="progressbar" :aria-valuenow="uploadProgress.percent" aria-valuemin="0" aria-valuemax="100">
          <span :style="{ width: `${uploadProgress.percent}%` }" />
        </div>
        <p class="muted">{{ progressDetail }}</p>
      </div>

      <p v-if="submitError" class="banner">{{ submitError }}</p>

      <footer class="actions">
        <NuxtLink v-if="current === 0" to="/websites" class="btn">{{ $t('Cancel') }}</NuxtLink>
        <button v-else type="button" class="btn" @click="back">{{ $t('Back') }}</button>

        <button
          v-if="current < steps.length - 1"
          type="button"
          class="btn btn-primary"
          @click="next"
        >
          {{ $t('Continue') }}
        </button>
        <button
          v-else
          type="button"
          class="btn btn-primary"
          :disabled="submitting"
          @click="submit"
        >
          {{ $t(submitting ? 'Deploying…' : 'Deploy') }}
        </button>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.page {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  color: var(--muted);
  font-size: 13px;
}

.back-link:hover {
  color: var(--text);
}

.head-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
}

.head-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: var(--radius);
  background: var(--primary-soft);
  color: var(--primary);
}

h1 {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.subtitle,
.muted {
  margin-top: 2px;
  color: var(--muted);
  font-size: 13px;
}

.card {
  padding: 20px 22px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

.progress {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--card);
}

.progress-head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
}

.progress-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}

.progress-bar span {
  display: block;
  height: 100%;
  background: var(--primary);
  transition: width 0.2s ease;
}

.banner {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(248, 113, 113, 0.1);
  color: var(--danger);
  font-size: 13px;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.actions .btn {
  height: 36px;
  padding: 0 14px;
  font-size: 13px;
}

.btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.success {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.success-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  margin-bottom: 6px;
}

.success h2 {
  font-size: 18px;
  font-weight: 600;
}

.success .btn {
  margin-top: 8px;
}
</style>
