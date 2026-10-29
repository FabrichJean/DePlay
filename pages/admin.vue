<script setup lang="ts">
// Administration de la plateforme : réservée aux administrateurs désignés dans .env. Le serveur le vérifie à chaque requête ;
// cette page ne fait que renvoyer les autres comptes vers l'accueil.
import type { IconName } from '~/constants/icons'

definePageMeta({
  middleware: async () => {
    const platform = await $fetch<{ admin: boolean }>('/api/platform', { headers: useRequestHeaders(['cookie']) }).catch(() => null)
    if (!platform?.admin) return navigateTo('/')
  },
})

useHead({ title: 'Administration · Deplay', meta: [{ name: 'robots', content: 'noindex' }] })

const tabs: { label: string, to: string, icon: IconName }[] = [
  { label: 'Overview', to: '/admin', icon: 'grid' },
  { label: 'Users', to: '/admin/users', icon: 'users' },
  { label: 'Projects', to: '/admin/projects', icon: 'layers' },
  { label: 'Deployments', to: '/admin/deployments', icon: 'box' },
  { label: 'Containers', to: '/admin/containers', icon: 'server' },
  { label: 'Shells', to: '/admin/shells', icon: 'terminal' },
  { label: 'Buckets', to: '/admin/buckets', icon: 'database' },
  { label: 'Domains', to: '/admin/domains', icon: 'globe' },
  { label: 'Announcements', to: '/admin/announcements', icon: 'megaphone' },
  { label: 'News', to: '/admin/news', icon: 'rocket' },
  { label: 'Tokens', to: '/admin/tokens', icon: 'key' },
  { label: 'Android', to: '/admin/android', icon: 'download' },
  { label: 'Storage', to: '/admin/storage', icon: 'hardDrive' },
  { label: 'Audit', to: '/admin/audit', icon: 'fileText' },
  { label: 'Threats', to: '/admin/threats', icon: 'alert' },
  { label: 'Security', to: '/admin/security', icon: 'shield' },
  { label: 'System', to: '/admin/system', icon: 'cpu' },
  { label: 'Settings', to: '/admin/settings', icon: 'sliders' },
]
const route = useRoute()
// Pastille rouge sur l'onglet Threats : détections graves encore ouvertes
const { data: threatCount, refresh: refreshThreats } = useFetch<{ serious: number }>('/api/admin/threats/count', { key: 'admin-threat-count', server: false, default: () => ({ serious: 0 }) })
watch(() => route.path, () => { refreshThreats() })
// Les connexions font partie de l'audit : l'onglet Audit reste actif sur leur page
const isActive = (to: string) => (to === '/admin' ? route.path === '/admin' : route.path === to || route.path.startsWith(`${to}/`) || (to === '/admin/audit' && route.path === '/admin/sessions'))
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h1>Administration</h1>
        <p class="adm-sub">Every action here is recorded in the audit log.</p>
      </div>
    </header>
    <nav class="adm-tabs" aria-label="Administration">
      <NuxtLink v-for="tab in tabs" :key="tab.to" :to="tab.to" class="adm-tab" :class="{ 'is-active': isActive(tab.to) }">
        <AppIcon :name="tab.icon" :size="14" />
        {{ tab.label }}
        <span v-if="tab.to === '/admin/threats' && threatCount.serious" class="adm-badge" :title="`${threatCount.serious} serious detection(s) open`">{{ threatCount.serious }}</span>
      </NuxtLink>
    </nav>
    <NuxtPage />
    <ToastHost />
  </div>
</template>
