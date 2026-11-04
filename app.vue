<script setup lang="ts">
const { lang, applyTheme, theme } = usePrefs()

// Langue de la page, et thème posé avant le premier affichage (cookie, sinon préférence du système) : pas d'éclair
useHead({
  htmlAttrs: { lang: computed(() => lang.value) },
  script: [{
    tagPosition: 'head',
    innerHTML: "(function(){try{var m=document.cookie.match(/(?:^|; )deplay-theme=(\\w+)/);var p=m?m[1]:'system';var t=p==='light'||p==='dark'?p:(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');document.documentElement.setAttribute('data-theme',t)}catch(e){}})()",
  }],
})

onMounted(() => {
  applyTheme()
  // En mode « système », suit le réglage de l'appareil en direct
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (theme.value === 'system') applyTheme() })
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
