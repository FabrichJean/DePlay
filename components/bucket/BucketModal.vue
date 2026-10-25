<script setup lang="ts">
// Fenêtre modale des dialogues du bucket : se ferme avec Échap ou un clic sur le fond
const props = withDefaults(defineProps<{ title: string, width?: number, busy?: boolean }>(), { width: 460, busy: false })
const emit = defineEmits<{ close: [] }>()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.busy) {
    event.stopPropagation()
    emit('close')
  }
}

onMounted(() => document.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div class="backdrop" @mousedown.self="!busy && emit('close')">
      <section class="dialog" role="dialog" aria-modal="true" :aria-label="title" :style="{ width: `min(${width}px, 100%)` }">
        <header>
          <h2>{{ title }}</h2>
          <button type="button" class="close" aria-label="Close" :disabled="busy" @click="emit('close')">
            <AppIcon name="x" :size="16" />
          </button>
        </header>
        <div class="body"><slot /></div>
        <footer v-if="$slots.actions"><slot name="actions" /></footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.66);
}

.dialog {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 40px);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 0;
}

h2 {
  font-size: 15px;
  font-weight: 600;
}

.close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: var(--muted);
}

.close:hover:not(:disabled) {
  background: var(--card-hover);
  color: var(--text);
}

.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 18px;
  overflow-y: auto;
  font-size: 13px;
  color: var(--muted);
}

footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px 16px;
  border-top: 1px solid var(--border);
}
</style>
