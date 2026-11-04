<script setup lang="ts">
// Annonce de l'administration et pauses en cours, affichées en haut de chaque page
const { data: platform, refresh } = usePlatform()

// L'état change rarement : on le relit chaque minute, et quand l'onglet redevient visible
let timer: ReturnType<typeof setInterval> | undefined
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}
onMounted(() => {
  timer = setInterval(() => refresh(), 60_000)
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
})

const pauses = computed(() => {
  const paused = platform.value?.paused
  if (!paused) return ''
  const items = [paused.builds && 'deployments', paused.shells && 'shells', paused.uploads && 'uploads'].filter(Boolean)
  if (!items.length) return ''
  return paused.message || `Maintenance: ${items.join(', ')} ${items.length > 1 ? 'are' : 'is'} paused. Try again later.`
})
</script>

<template>
  <div v-if="platform?.announcement || pauses" class="notices">
    <p v-if="platform?.announcement" class="notice" :class="`is-${platform.announcement.level}`" role="status">
      <AppIcon :name="platform.announcement.level === 'info' ? 'info' : 'alert'" :size="15" />
      <span>{{ $t(platform.announcement.text) }}</span>
    </p>
    <p v-if="pauses" class="notice is-warning" role="status">
      <AppIcon name="wrench" :size="15" />
      <span>{{ pauses }}</span>
    </p>
  </div>
</template>

<style scoped>
.notices {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.notice {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 36px;
  font-size: 13px;
  border-bottom: 1px solid var(--border);
}

.is-info {
  background: var(--primary-soft);
  color: #9cc2ff;
}

.is-warning {
  background: rgba(245, 158, 11, 0.09);
  color: #f5b94b;
}

.is-danger {
  background: rgba(248, 113, 113, 0.1);
  color: var(--danger);
}

@media (max-width: 900px) {
  .notice {
    padding: 9px 16px;
  }
}
</style>
