<script setup lang="ts">
const route = useRoute()
const { data: me, refresh: refreshMe } = await useFetch('/api/me', { key: 'me' })

async function logout() {
  await $fetch('/api/logout', { method: 'POST' })
  await refreshMe()
  await navigateTo('/login')
}

const TABS = [
  { to: '/', label: 'Overview' },
  { to: '/events', label: 'Threats' },
  { to: '/honeypot', label: 'Honeypot' },
  { to: '/posture', label: 'Hardening' },
  { to: '/settings', label: 'Settings' },
]
</script>

<template>
  <div v-if="route.path === '/login'">
    <NuxtPage />
  </div>
  <div v-else>
    <header class="topbar">
      <div class="brand"><span class="dot" /> Sentinel · fabrich.site</div>
      <nav class="tabs">
        <NuxtLink v-for="tab in TABS" :key="tab.to" :to="tab.to" :class="{ active: route.path === tab.to }">{{ tab.label }}</NuxtLink>
      </nav>
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="muted-text" style="font-size:12.5px">{{ me?.name }}</span>
        <button type="button" class="btn" @click="logout">Sign out</button>
      </div>
    </header>
    <div class="page">
      <NuxtPage />
    </div>
  </div>
</template>
