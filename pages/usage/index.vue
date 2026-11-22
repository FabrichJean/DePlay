<script setup lang="ts">
import type { ListStat } from '~/types/list'
import type { OverviewResponse } from '~/types/overview'
import type { UsageResponse } from '~/types/usage'
import { isUnlimited } from '~/utils/limits-format.mjs'

const { isLoaded, isSignedIn } = useAuth()

useHead({
  title: () => (isSignedIn.value ? 'Usage · Deplay' : 'Deplay'),
})

interface ServicesResponse {
  available: boolean
  services: { id: string, name: string, state: string, memory: string | null, memoryLimit: string }[]
}

const REFRESH_MS = 30_000

const usage = ref<UsageResponse | null>(null)
const overview = ref<OverviewResponse | null>(null)
const services = ref<ServicesResponse | null>(null)
const loaded = ref(false)
const refreshing = ref(false)
const failed = ref<string[]>([])
const updatedAt = ref<Date | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

async function load() {
  if (!isSignedIn.value || refreshing.value) return
  refreshing.value = true
  // Sources indépendantes : une panne de l'une n'empêche pas d'afficher les autres
  const [usageResult, overviewResult, servicesResult] = await Promise.allSettled([
    $fetch<UsageResponse>('/api/usage'),
    $fetch<OverviewResponse>('/api/overview'),
    $fetch<ServicesResponse>('/api/services'),
  ])
  const errors: string[] = []
  if (usageResult.status === 'fulfilled') usage.value = usageResult.value
  else errors.push('storage')
  if (overviewResult.status === 'fulfilled') overview.value = overviewResult.value
  else errors.push('traffic')
  if (servicesResult.status === 'fulfilled') services.value = servicesResult.value
  else errors.push('services')
  failed.value = errors
  if (errors.length < 3) updatedAt.value = new Date()
  loaded.value = true
  refreshing.value = false
}

// La session Clerk peut arriver après le montage : on charge dès qu'elle est connue
watch(isSignedIn, (signedIn) => {
  if (signedIn) load()
})

onMounted(() => {
  load()
  timer = setInterval(() => { if (!document.hidden) load() }, REFRESH_MS)
})
onBeforeUnmount(() => clearInterval(timer))

const updatedLabel = computed(() => (updatedAt.value ? updatedAt.value.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''))

const stats = computed<ListStat[]>(() => {
  const list: ListStat[] = []
  if (usage.value) {
    const storage = usage.value.storage
    list.push({ label: 'Storage', value: isUnlimited(storage.quotaBytes) ? 'Unlimited' : `${storage.percent}%`, percent: isUnlimited(storage.quotaBytes) ? null : storage.percent, note: isUnlimited(storage.quotaBytes) ? formatSize(storage.usedBytes) + ' used' : `${formatSize(storage.usedBytes)} of ${formatSize(storage.quotaBytes)}` })
  }
  if (overview.value) {
    const traffic = overview.value.traffic
    const rate = traffic.requests ? (traffic.errors / traffic.requests) * 100 : 0
    list.push(
      { label: 'Visits · 14 d', value: traffic.visits.toLocaleString(), note: 'pages viewed' },
      { label: 'Requests · 14 d', value: traffic.requests.toLocaleString(), note: 'all files included' },
      { label: 'Data sent · 14 d', value: formatSize(traffic.bytes), note: 'to visitors' },
      { label: 'Server errors', value: traffic.errors.toLocaleString(), note: traffic.requests ? `${rate < 10 ? rate.toFixed(1) : Math.round(rate)}% of requests` : 'no traffic', tone: traffic.errors > 0 ? 'bad' : undefined },
      { label: 'Deployments · 14 d', value: String(overview.value.deployments.deployed + overview.value.deployments.failed), note: `${overview.value.deployments.failed} failed`, tone: overview.value.deployments.failed ? 'warn' : undefined },
    )
  }
  return list
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <ListHead :title="$t('Usage')" subtitle="What your account uses against its limits, and the traffic of your sites. Days are counted in UTC." :stats="stats" />

    <p v-if="loaded && failed.length" class="banner" role="status">
      <AppIcon name="alert" :size="14" />
      {{ $t('Could not load: {0}. The numbers below may be incomplete. Retrying every 30 seconds.', [failed.join(', ')]) }}
    </p>

    <div v-if="usage" class="grid wide">
      <UsageStorage :storage="usage.storage" :projects="usage.projects" />
      <OverviewResources :quotas="overview?.quotas ?? null" :usage="null" :storage="false" />
    </div>

    <div v-if="overview" class="grid two">
      <OverviewTraffic :days="overview.days" :traffic="overview.traffic" />
      <OverviewDeploys :days="overview.days" :deployments="overview.deployments" />
    </div>

    <UsageTable v-if="usage" :projects="usage.projects" />

    <UsageServices v-if="services && services.services.length" :services="services.services" :available="services.available" />

    <p v-if="loaded && updatedLabel" class="updated mono">{{ $t('Updated {0}', [updatedLabel]) }}</p>
  </div>

  <LandingHero v-else-if="isLoaded" />
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 1180px;
  margin: 0 auto;
}

.banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: var(--radius);
  background: rgba(245, 158, 11, 0.06);
  color: var(--warn);
  font-size: 13px;
}

.grid {
  display: grid;
  gap: 20px;
  align-items: stretch;
}

.grid.two {
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}

.grid.wide {
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
}

.updated {
  font-size: 11.5px;
  color: var(--subtle);
}

@media (max-width: 900px) {
  .grid.two,
  .grid.wide {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
