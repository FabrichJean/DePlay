<script setup lang="ts">
import type { Project } from '~/types/project'

interface Version {
  id: string
  status: 'deployed' | 'failed' | 'building'
  createdAt: string
  deployedAt: string
  duration: string
  commit: string
  branch: string
  url: string
  trigger: 'manual' | 'webhook' | 'rollback'
  rollbackOf: string
  current: boolean
  canRollback: boolean
}

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ (event: 'changed'): void }>()

const { data, refresh, error } = await useFetch<{ kept: number, deployments: Version[] }>(`/api/projects/${props.project.id}/history`, { key: `history:${props.project.id}` })
const target = ref<Version | null>(null)
const busy = ref(false)
const failure = ref('')

const TRIGGERS = { manual: 'Manual', webhook: 'Push', rollback: 'Rollback' } as const
const busyProject = computed(() => props.project.status === 'building' || (data.value?.deployments ?? []).some((row) => row.status === 'building'))

async function rollback() {
  if (!target.value) return
  busy.value = true
  failure.value = ''
  try {
    await $fetch(`/api/projects/${props.project.id}/rollback`, { method: 'POST', body: { deploymentId: target.value.id } })
    target.value = null
    await refresh()
    emit('changed')
  } catch (err) {
    failure.value = (err as { data?: { statusMessage?: string } }).data?.statusMessage || 'The rollback could not start.'
    target.value = null
  } finally {
    busy.value = false
  }
}

// La liste suit les déploiements en cours
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (busyProject.value) refresh() }, 4000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Versions') }}</h3>
        <p class="pp-muted">Put an earlier version back online in one click, without rebuilding. Deplay keeps the last {{ data?.kept ?? 3 }} previous version{{ (data?.kept ?? 3) > 1 ? 's' : '' }}.</p>
      </div>
    </div>

    <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>
    <p v-if="error" class="pp-note bad" role="alert">{{ $t('The versions could not be loaded.') }}</p>

    <ul v-if="data?.deployments.length" class="pp-list">
      <li v-for="row in data.deployments" :key="row.id" class="pp-row">
        <span class="pp-dot" :class="row.status === 'deployed' ? 'ok' : row.status === 'failed' ? 'bad' : 'run'" :title="row.status" />
        <div class="pp-grow">
          <p class="pp-title">
            {{ row.deployedAt && row.deployedAt !== 'In progress' ? row.deployedAt : adminAgo(row.createdAt) }}
            <span v-if="row.current" class="pp-chip on">{{ $t('Live') }}</span>
            <span v-if="row.trigger !== 'manual'" class="pp-chip" :class="{ accent: row.trigger === 'rollback' }">{{ TRIGGERS[row.trigger] }}</span>
            <span v-if="row.status === 'failed'" class="pp-chip bad">{{ $t('Failed') }}</span>
            <span v-if="row.status === 'building'" class="pp-chip accent">{{ $t('Building…') }}</span>
          </p>
          <p class="pp-sub">
            <span v-if="row.branch" class="mono">{{ row.branch }}</span><span v-if="row.commit" class="mono"> · {{ row.commit }}</span>
            <span v-if="row.duration && row.duration !== '—'"> · {{ row.duration }}</span>
            <span> · {{ adminAgo(row.createdAt) }}</span>
          </p>
        </div>
        <NuxtLink :to="`/deployments/${row.id}`" class="btn btn-small">{{ $t('Logs') }}</NuxtLink>
        <button v-if="row.canRollback && project.role !== 'viewer'" type="button" class="btn btn-small" :disabled="busy || busyProject" @click="target = row">
          <AppIcon name="refresh" :size="13" />
          {{ $t('Roll back') }}
        </button>
      </li>
    </ul>
    <p v-else class="pp-muted">{{ $t('No deployment yet.') }}</p>

    <ConfirmDialog
      :open="!!target"
      :title="$t('Roll back to this version?')"
      :message="target ? `The version deployed on ${target.deployedAt}${target.commit ? ` (commit ${target.commit})` : ''} goes back online. Nothing is rebuilt. Your current environment variables are used.` : ''"
      confirm-label="Roll back"
      :busy="busy"
      @confirm="rollback"
      @cancel="target = null"
    />
  </div>
</template>
