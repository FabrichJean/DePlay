<script setup lang="ts">
// Mémoire des web services : valeur lue sur le conteneur (podman stats), limite fixée par la plateforme
defineProps<{ services: { id: string, name: string, state: string, memory: string | null, memoryLimit: string }[], available: boolean }>()
</script>

<template>
  <section class="card ov-panel">
    <header><p class="label">{{ $t('Web service memory') }}</p></header>
    <p v-if="!available" class="empty">{{ $t('The state of the containers cannot be read right now.') }}</p>
    <ul v-else-if="services.length" class="list">
      <li v-for="service in services" :key="service.id">
        <NuxtLink :to="`/projects/${service.id}`" class="row">
          <span class="state" :class="service.state === 'running' ? 'up' : ''" :title="service.state" />
          <strong>{{ service.name }}</strong>
          <span class="mono muted">{{ service.state === 'running' ? (service.memory ?? '—') : service.state }}</span>
        </NuxtLink>
      </li>
    </ul>
    <p v-else class="empty">{{ $t('No web service yet.') }}</p>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.list { margin: 0; padding: 0; list-style: none; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.list li + li { border-top: 1px solid var(--border); }
.row { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px 14px; }
.row:hover { background: var(--card-hover); }
.row strong { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.state { width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
.state.up { background: var(--ok); box-shadow: 0 0 8px rgba(34, 199, 138, 0.5); }
.mono { font-family: var(--font-mono); font-size: 12px; }
.muted { color: var(--muted); }
.empty { font-size: 13px; color: var(--muted); }
</style>
