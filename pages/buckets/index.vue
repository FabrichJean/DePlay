<script setup lang="ts">
import type { ListStat } from '~/types/list'
import limitsConfig from '~/config/limits.json'
import { isUnlimited, formatLimit } from '~/utils/limits-format.mjs'

const { data: platform } = usePlatform()
const maxBuckets = computed(() => platform.value?.limits.maxBuckets ?? limitsConfig.maxBucketsPerUser)
const quotaBytes = computed(() => platform.value?.limits.storageQuotaBytes ?? limitsConfig.storageQuotaBytes)

const { isLoaded, isSignedIn } = useAuth()
const { projects: projectsFetch } = useListExtras()
const { data } = await projectsFetch

useHead({ title: () => (isSignedIn.value ? 'Buckets · Deplay' : 'Deplay') })

// Seuls les buckets : sites, services et shells ont leurs pages
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'bucket'))
const totalBytes = computed(() => projects.value.reduce((sum, project) => sum + project.sizeBytes, 0))
const totalFiles = computed(() => projects.value.reduce((sum, project) => sum + project.fileCount, 0))
const share = computed(() => (isUnlimited(quotaBytes.value) ? 0 : quotaBytes.value ? Math.min(100, (totalBytes.value / quotaBytes.value) * 100) : 0))

const stats = computed<ListStat[]>(() => {
  if (!projects.value.length) return []
  const used = projects.value.filter((project) => project.role === 'owner').length
  return [
    { label: 'Buckets', value: `${used}/${formatLimit(maxBuckets.value)}`, percent: isUnlimited(maxBuckets.value) ? null : maxBuckets.value ? Math.round((used / maxBuckets.value) * 100) : null, note: isUnlimited(maxBuckets.value) ? 'unlimited' : used >= maxBuckets.value ? 'limit reached' : `${maxBuckets.value - used} left` },
    { label: 'Stored', value: formatSize(totalBytes.value), note: `${totalFiles.value.toLocaleString()} file${totalFiles.value === 1 ? '' : 's'}` },
    { label: 'Of your storage', value: isUnlimited(quotaBytes.value) ? '—' : `${share.value < 10 ? share.value.toFixed(1) : Math.round(share.value)}%`, percent: isUnlimited(quotaBytes.value) ? null : Math.round(share.value), note: `of ${formatSize(quotaBytes.value)}` },
  ]
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <ListHead
      :title="$t('Buckets')"
      subtitle="File storage with a file manager: upload, organise, preview and share files. Their content counts toward your storage limit."
      new-to="/new/bucket"
      new-label="New bucket"
      :stats="stats"
    />
    <ProjectBrowser
      :projects="projects"
      noun="buckets"
      :status-filters="false"
      :cards="false"
      new-to="/new/bucket"
      new-label="New bucket"
      empty-icon="database"
      empty-title="Create your first bucket"
      empty-text="Store files and browse them with a file manager: upload folders, preview images and documents, and share a file with a link."
    />
  </div>

  <LandingHero v-else-if="isLoaded" />
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
</style>
