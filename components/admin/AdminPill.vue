<script setup lang="ts">
// Étiquette d'état : le texte porte toujours le sens, la couleur ne fait que le souligner
defineProps<{ tone?: 'ok' | 'warn' | 'danger' | 'info' | 'muted', label: string }>()
</script>

<template>
  <span class="adm-pill" :class="tone ?? 'muted'">{{ label }}</span>
</template>
