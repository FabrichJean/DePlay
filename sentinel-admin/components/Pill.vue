<script setup lang="ts">
defineProps<{ tone: string, label: string }>()
</script>

<template><span class="pill" :class="tone">{{ label }}</span></template>
