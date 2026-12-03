<script setup lang="ts">
useHead({ title: 'Security · Administration · Deplay' })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/security', { key: 'admin-security' })

const order = { fail: 0, warn: 1, info: 2, ok: 3 } as const
const checks = computed(() => [...(data.value?.checks ?? [])].sort((a: any, b: any) => order[a.status as keyof typeof order] - order[b.status as keyof typeof order]))
const tone = (status: string) => (status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : status === 'fail' ? 'danger' : 'muted')
const label = (status: string) => (status === 'ok' ? 'OK' : status === 'warn' ? 'Warning' : status === 'fail' ? 'Problem' : 'Note')
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Security</h2>
        <p class="adm-sub">Checks computed right now from the running system. The written audit is kept privately by the maintainer.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" :disabled="pending" @click="refresh()"><AppIcon name="refresh" :size="13" /> Run again</button></div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <template v-if="data">
      <section class="adm-grid">
        <div class="adm-card adm-kpi"><span class="label">Problems</span><span class="v" :style="{ color: data.counts.fail ? 'var(--danger)' : '' }">{{ data.counts.fail }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Warnings</span><span class="v" :style="{ color: data.counts.warn ? 'var(--warn)' : '' }">{{ data.counts.warn }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Passed</span><span class="v" style="color: var(--ok)">{{ data.counts.ok }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Notes</span><span class="v">{{ data.counts.info }}</span></div>
      </section>

      <ul class="checks">
        <li v-for="check in checks" :key="check.id" class="adm-card">
          <AdminPill :tone="tone(check.status)" :label="label(check.status)" />
          <div class="body">
            <p class="title">{{ check.title }}</p>
            <p class="adm-muted">{{ check.detail }}</p>
          </div>
          <NuxtLink v-if="check.link" :to="check.link" class="btn btn-small">Open</NuxtLink>
        </li>
      </ul>
      <p class="adm-muted" style="font-size: 12px">Checked {{ adminAgo(data.checkedAt) }}.</p>
    </template>
  </div>
</template>

<style scoped>
.checks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.checks li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
}

.body {
  flex: 1;
  min-width: 0;
}

.title {
  font-weight: 600;
  font-size: 13.5px;
}

.body .adm-muted {
  font-size: 12.5px;
  overflow-wrap: anywhere;
}
</style>
