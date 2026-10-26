<script setup lang="ts">
// Boîte de confirmation des actions d'administration. Une action destructrice demande de retaper un mot précis
// (le serveur le revérifie : la confirmation n'est pas qu'un décor de l'interface). Un motif peut être exigé.
const props = withDefaults(defineProps<{
  open: boolean
  title: string
  /** Texte d'explication : ce qui va se passer */
  message?: string
  confirmLabel?: string
  danger?: boolean
  /** Mot à retaper pour confirmer (nom du projet, adresse e-mail…) */
  confirmWord?: string
  /** Demande un motif (obligatoire) */
  reasonLabel?: string
  busy?: boolean
}>(), { message: '', confirmLabel: 'Confirm', danger: false, confirmWord: '', reasonLabel: '', busy: false })

const emit = defineEmits<{
  (event: 'confirm', payload: { reason: string, confirm: string }): void
  (event: 'cancel'): void
}>()

const typed = ref('')
const reason = ref('')
const firstField = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

const ready = computed(() => (!props.confirmWord || typed.value === props.confirmWord) && (!props.reasonLabel || reason.value.trim().length > 0))

watch(() => props.open, async (open) => {
  if (!open) return
  typed.value = ''
  reason.value = ''
  await nextTick()
  firstField.value?.focus()
})

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open && !props.busy) emit('cancel')
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))

function submit() {
  if (ready.value && !props.busy) emit('confirm', { reason: reason.value.trim(), confirm: typed.value })
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="adm-backdrop" @mousedown.self="!busy && emit('cancel')">
      <form class="adm-modal" role="dialog" aria-modal="true" :aria-label="title" @submit.prevent="submit">
        <h3>{{ title }}</h3>
        <p v-if="message" class="adm-muted">{{ message }}</p>
        <slot />
        <div v-if="reasonLabel" class="adm-field">
          <label for="adm-reason">{{ reasonLabel }}</label>
          <textarea id="adm-reason" ref="firstField" v-model="reason" class="adm-textarea" rows="2" maxlength="300" />
        </div>
        <div v-if="confirmWord" class="adm-field">
          <label for="adm-confirm">Type <strong class="adm-mono">{{ confirmWord }}</strong> to confirm</label>
          <input id="adm-confirm" :ref="reasonLabel ? undefined : 'firstField'" v-model="typed" class="adm-input" autocomplete="off" spellcheck="false">
        </div>
        <div class="foot">
          <button type="button" class="btn" :disabled="busy" @click="emit('cancel')">Cancel</button>
          <button type="submit" class="btn" :class="danger ? 'btn-danger' : 'btn-primary'" :disabled="!ready || busy">{{ busy ? 'Working…' : confirmLabel }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
