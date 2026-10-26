<script setup lang="ts">
import type { PublicAnnouncement } from '~/types/announcement'

// Fenêtre d'annonce : texte, lien, et une ou plusieurs images / GIF / vidéos en diaporama.
// Ne parle pas au serveur : elle signale ce que fait l'utilisateur (fermer, suivre le lien) à son parent.
const props = defineProps<{ announcement: PublicAnnouncement, preview?: boolean }>()
const emit = defineEmits<{
  (event: 'close', payload: { via: 'button' | 'escape' | 'backdrop', ms: number, slides: number }): void
  (event: 'link', payload: { ms: number, slides: number }): void
}>()

const dialog = ref<HTMLElement | null>(null)
const index = ref(0)
const reached = ref(1)
const openedAt = Date.now()
const slides = computed(() => props.announcement.media)
const titleId = `announcement-title-${props.announcement.id}`

watch(index, (value) => { reached.value = Math.max(reached.value, value + 1) })

function go(step: number) {
  if (slides.value.length < 2) return
  index.value = (index.value + step + slides.value.length) % slides.value.length
}

const elapsed = () => Date.now() - openedAt
const seen = () => (slides.value.length ? reached.value : 0)

function close(via: 'button' | 'escape' | 'backdrop') {
  emit('close', { via, ms: elapsed(), slides: seen() })
}

function follow() {
  emit('link', { ms: elapsed(), slides: seen() })
}

// Clavier : Échap ferme, flèches changent de diapositive, Tab reste dans la fenêtre
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); close('escape'); return }
  if (event.key === 'ArrowRight') go(1)
  if (event.key === 'ArrowLeft') go(-1)
  if (event.key !== 'Tab' || !dialog.value) return
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>('button, a[href], video[controls]')].filter((item) => !item.hasAttribute('disabled'))
  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}

// Glisser horizontalement change de diapositive
let startX = 0
function onPointerDown(event: PointerEvent) { startX = event.clientX }
function onPointerUp(event: PointerEvent) {
  const delta = event.clientX - startX
  if (Math.abs(delta) > 50) go(delta < 0 ? 1 : -1)
}

let previousFocus: HTMLElement | null = null
onMounted(() => {
  previousFocus = document.activeElement as HTMLElement | null
  document.addEventListener('keydown', onKeydown)
  document.body.style.overflow = 'hidden'
  nextTick(() => dialog.value?.focus())
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
  previousFocus?.focus?.()
})
</script>

<template>
  <Teleport to="body">
    <div class="backdrop" @pointerdown.self="close('backdrop')">
      <div ref="dialog" class="modal" :class="{ wide: announcement.media.length > 0 }" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
        <button type="button" class="x" aria-label="Close" @click="close('button')"><AppIcon name="x" :size="16" /></button>

        <div v-if="slides.length" class="stage" @pointerdown="onPointerDown" @pointerup="onPointerUp">
          <template v-for="(item, position) in slides" :key="item.id">
            <img v-if="item.kind === 'image'" v-show="position === index" :src="item.url" :alt="item.alt" class="media" draggable="false" loading="lazy" decoding="async">
            <video v-else-if="position === index" :key="`v-${item.id}`" :src="item.url" class="media" controls playsinline muted loop autoplay preload="metadata" :aria-label="item.alt || 'Video'" />
          </template>
          <template v-if="slides.length > 1">
            <button type="button" class="nav prev" aria-label="Previous" @click="go(-1)"><AppIcon name="chevronRight" :size="18" style="transform: rotate(180deg)" /></button>
            <button type="button" class="nav next" aria-label="Next" @click="go(1)"><AppIcon name="chevronRight" :size="18" /></button>
            <div class="dots" role="group" aria-label="Slides">
              <button v-for="(item, position) in slides" :key="item.id" type="button" class="dot" :class="{ on: position === index }" :aria-label="`Slide ${position + 1} of ${slides.length}`" :aria-current="position === index" @click="index = position" />
            </div>
          </template>
        </div>

        <div class="content">
          <h2 :id="titleId">{{ announcement.title }}</h2>
          <p v-if="announcement.body" class="body">{{ announcement.body }}</p>
          <div class="actions">
            <button v-if="announcement.link" type="button" class="btn btn-primary" @click="follow">
              {{ announcement.link.label }}
              <AppIcon v-if="announcement.link.newTab" name="externalLink" :size="14" />
            </button>
            <button type="button" class="btn" @click="close('button')">{{ announcement.link ? 'Not now' : 'Got it' }}</button>
          </div>
          <p v-if="preview" class="preview">Preview: nothing is recorded.</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.66);
  backdrop-filter: blur(6px);
  animation: fade 0.18s ease-out;
}

.modal {
  position: relative;
  width: min(560px, 100%);
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  border: 1px solid var(--border-strong);
  border-radius: 16px;
  background: #0c0c0f;
  box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  outline: none;
  animation: rise 0.22s ease-out;
}

/* Avec des images : plus large, pour que les captures restent lisibles */
.modal.wide {
  width: min(760px, 100%);
}

.x {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  cursor: pointer;
}

.x:hover {
  background: rgba(0, 0, 0, 0.8);
}

.stage {
  position: relative;
  aspect-ratio: 16 / 9;
  background: #050506;
  border-bottom: 1px solid var(--border);
  overflow: hidden;
  touch-action: pan-y;
}

.media {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  user-select: none;
}

.nav {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  margin-top: -16px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  cursor: pointer;
}

.nav:hover {
  background: rgba(0, 0, 0, 0.8);
}

.prev { left: 10px; }
.next { right: 10px; }

.dots {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 10px;
  z-index: 2;
  display: flex;
  justify-content: center;
  gap: 6px;
}

.dot {
  width: 7px;
  height: 7px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.4);
  cursor: pointer;
}

.dot.on {
  width: 18px;
  border-radius: 4px;
  background: #fff;
}

.content {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px 22px 22px;
}

h2 {
  padding-right: 28px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.body {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.55;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}

.preview {
  font-size: 11.5px;
  color: var(--subtle);
  font-family: var(--font-mono);
}

@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(10px) scale(0.985); } }

@media (prefers-reduced-motion: reduce) {
  .backdrop, .modal { animation: none; }
}

@media (max-width: 560px) {
  .backdrop { align-items: end; padding: 0; }
  .modal { width: 100%; max-height: 92vh; border-radius: 16px 16px 0 0; }
}
</style>
