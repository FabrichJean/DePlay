<script setup lang="ts">
const { toasts } = useToasts()
</script>

<template>
  <div class="adm-toasts" aria-live="polite">
    <div v-for="toast in toasts" :key="toast.id" class="adm-toast" :class="toast.tone" :role="toast.tone === 'error' ? 'alert' : 'status'">{{ toast.text }}</div>
  </div>
</template>
