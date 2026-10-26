<script setup lang="ts">
import type { PublicAnnouncement } from '~/types/announcement'

// Affiche aux utilisateurs connectés l'annonce en cours, et signale au serveur ce qu'ils en font : vue, fermeture, clic.
// Une annonce à la fois ; après une action, la suivante (s'il y en a) s'affiche, trois au plus par chargement de page.
const MAX_CHAIN = 3
const current = ref<PublicAnnouncement | null>(null)
let shown = 0
let alive = true

function send(id: string, body: Record<string, unknown>) {
  // keepalive : la requête part même si la page change juste après (clic sur un lien)
  return $fetch(`/api/announcements/${id}/event`, { method: 'POST', body, keepalive: true }).catch(() => {})
}

async function load() {
  if (!alive || shown >= MAX_CHAIN) return
  try {
    const result = await $fetch<{ announcement: PublicAnnouncement | null }>('/api/announcements/pending')
    if (!alive || !result.announcement) return
    shown++
    current.value = result.announcement
    send(result.announcement.id, { event: 'viewed' })
  } catch {
    // Compte suspendu, hors ligne… : pas d'annonce
  }
}

onMounted(() => { setTimeout(load, 1500) })
onBeforeUnmount(() => { alive = false })

function onClose(payload: { via: string, ms: number, slides: number }) {
  const item = current.value
  current.value = null
  if (!item) return
  send(item.id, { event: 'closed', via: payload.via, ms: payload.ms, slides: payload.slides })
  setTimeout(load, 700)
}

async function onLink(payload: { ms: number, slides: number }) {
  const item = current.value
  if (!item?.link) return
  current.value = null
  // Le clic est enregistré avant de quitter la page ; on n'attend pas plus d'une demi-seconde
  await Promise.race([send(item.id, { event: 'clicked', ms: payload.ms, slides: payload.slides }), new Promise((resolve) => setTimeout(resolve, 500))])
  const { url, newTab } = item.link
  if (url.startsWith('/')) {
    await navigateTo(url)
    setTimeout(load, 700)
  } else if (newTab) {
    window.open(url, '_blank', 'noopener')
    setTimeout(load, 700)
  } else {
    window.location.assign(url)
  }
}
</script>

<template>
  <AnnouncementModal v-if="current" :key="current.id" :announcement="current" @close="onClose" @link="onLink" />
</template>
