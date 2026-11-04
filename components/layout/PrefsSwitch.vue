<script setup lang="ts">
// Thème (système → clair → sombre) et langue (EN / FR) : deux petits boutons
const { theme, lang, cycleTheme, toggleLang } = usePrefs()
const { $t } = useNuxtApp()
const themeIcon = computed(() => (theme.value === 'light' ? 'sun' : theme.value === 'dark' ? 'moon' : 'monitor'))
const themeLabel = computed(() => `${$t('Theme')}: ${theme.value === 'light' ? $t('Light') : theme.value === 'dark' ? $t('Dark') : $t('System')}`)
</script>

<template>
  <div class="prefs">
    <button type="button" class="icon-btn" :aria-label="themeLabel" :title="themeLabel" @click="cycleTheme">
      <AppIcon :name="themeIcon" :size="15" />
    </button>
    <button type="button" class="icon-btn lang" :aria-label="$t('Language')" :title="lang === 'fr' ? $t('Switch to English') : $t('Switch to French')" @click="toggleLang">
      <span :class="{ on: lang === 'en' }">EN</span><i>/</i><span :class="{ on: lang === 'fr' }">FR</span>
    </button>
  </div>
</template>

<style scoped>
.prefs { display: inline-flex; align-items: center; gap: 8px; }
.lang { display: inline-flex; flex-direction: row; white-space: nowrap; width: auto; padding: 0 10px; gap: 4px; font-size: 11.5px; font-weight: 600; letter-spacing: 0.04em; }
.lang span { color: var(--subtle); }
.lang span.on { color: var(--text); }
.lang i { color: var(--subtle); font-style: normal; }
</style>
