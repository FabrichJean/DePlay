<script setup lang="ts" generic="T extends Record<string, any>">
import type { Ref } from 'vue'

// Liste réordonnable par glisser-déposer, sans dépendance.
//  • Souris et tactile : on attrape la poignée, la ligne suit le pointeur, les autres s'écartent pour lui faire de la place,
//    la page défile toute seule près des bords, et la ligne se pose en douceur dans son emplacement.
//  • Clavier : Espace ou Entrée sur la poignée soulève la ligne, ↑ ↓ la déplacent, Espace ou Entrée la posent, Échap annule.
//  • Le parent reçoit `reorder` avec les identifiants dans leur nouvel ordre, une seule fois, quand la ligne est posée.
const props = withDefaults(defineProps<{
  items: T[]
  /** Champ qui identifie chaque élément */
  itemKey?: string
  /** Nom lu par les lecteurs d'écran (« Déplacer … ») */
  label?: (item: T) => string
  disabled?: boolean
}>(), { itemKey: 'id', label: (item: T) => String(item.title ?? item.name ?? item.id ?? ''), disabled: false })

const emit = defineEmits<{ (event: 'reorder', ids: string[]): void }>()

const idOf = (item: T) => String(item[props.itemKey])
const order = ref<T[]>([...props.items]) as Ref<T[]>
watch(() => props.items, (items) => { if (!drag.value && !keyboard.value) order.value = [...items] })

const elements = new Map<string, HTMLElement>()
const handles = new Map<string, HTMLElement>()
function setElement(id: string, element: unknown) { if (element) elements.set(id, element as HTMLElement); else elements.delete(id) }
function setHandle(id: string, element: unknown) { if (element) handles.set(id, element as HTMLElement); else handles.delete(id) }

const hintId = `sortable-hint-${useId()}`
const live = ref('')
const reduceMotion = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ───────────── glisser à la souris ou au doigt ─────────────

interface Drag {
  id: string
  index: number
  startY: number
  startScroll: number
  /** Décalage vertical de la ligne attrapée, en pixels */
  dy: number
  tops: number[]
  heights: number[]
  gap: number
  target: number
  settling: boolean
}

const drag = ref<Drag | null>(null)
const shifts = ref<Record<string, number>>({})
// Pendant la remise en place, aucune animation : les lignes sont déjà au bon endroit
const still = ref(false)
let pointerY = 0
let frame = 0

function measure(): { tops: number[], heights: number[], gap: number } {
  const rects = order.value.map((item) => elements.get(idOf(item))?.getBoundingClientRect() ?? new DOMRect())
  const tops = rects.map((rect) => rect.top + window.scrollY)
  const heights = rects.map((rect) => rect.height)
  const gap = rects.length > 1 ? Math.max(0, tops[1] - (tops[0] + heights[0])) : 0
  return { tops, heights, gap }
}

function start(event: PointerEvent, item: T, index: number) {
  if (props.disabled || order.value.length < 2 || drag.value || keyboard.value || (event.pointerType === 'mouse' && event.button !== 0)) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  const { tops, heights, gap } = measure()
  pointerY = event.clientY
  drag.value = { id: idOf(item), index, startY: event.clientY, startScroll: window.scrollY, dy: 0, tops, heights, gap, target: index, settling: false }
  document.body.classList.add('is-sorting')
  live.value = `${props.label(item)} picked up. Position ${index + 1} of ${order.value.length}.`
  frame = requestAnimationFrame(autoScroll)
}

function update() {
  const state = drag.value
  if (!state || state.settling) return
  const { tops, heights, gap, index } = state
  const last = order.value.length - 1
  // La ligne reste dans la liste : elle ne dépasse ni le haut de la première ni le bas de la dernière
  const min = tops[0] - tops[index]
  const max = tops[last] + heights[last] - (tops[index] + heights[index])
  state.dy = Math.min(max, Math.max(min, pointerY - state.startY + (window.scrollY - state.startScroll)))

  const center = tops[index] + state.dy + heights[index] / 2
  let target = 0
  for (let other = 0; other < order.value.length; other++) {
    if (other !== index && tops[other] + heights[other] / 2 < center) target++
  }
  if (target !== state.target) {
    state.target = target
    const next: Record<string, number> = {}
    const step = heights[index] + gap
    order.value.forEach((item, position) => {
      if (position > index && position <= target) next[idOf(item)] = -step
      else if (position < index && position >= target) next[idOf(item)] = step
    })
    shifts.value = next
    live.value = `Position ${target + 1} of ${order.value.length}.`
  }
}

function move(event: PointerEvent) {
  if (!drag.value || event.pointerId === undefined) return
  pointerY = event.clientY
  update()
}

// Défilement automatique près des bords de l'écran
function autoScroll() {
  const state = drag.value
  if (!state) return
  const zone = 72
  const speed = pointerY < zone ? -((zone - pointerY) / zone) * 18 : pointerY > window.innerHeight - zone ? ((pointerY - (window.innerHeight - zone)) / zone) * 18 : 0
  if (speed && !state.settling) {
    window.scrollBy(0, speed)
    update()
  }
  frame = requestAnimationFrame(autoScroll)
}

function end(event: PointerEvent, cancelled = false) {
  const state = drag.value
  if (!state || state.settling) return
  try { (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId) } catch {}
  cancelAnimationFrame(frame)
  const target = cancelled ? state.index : state.target
  // Position finale de la ligne attrapée : le haut de l'emplacement qu'elle va occuper
  const heights = [...state.heights]
  const [moved] = heights.splice(state.index, 1)
  heights.splice(target, 0, moved)
  let top = state.tops[0]
  for (let position = 0; position < target; position++) top += heights[position] + state.gap
  state.settling = true
  state.dy = top - state.tops[state.index]
  if (cancelled) shifts.value = {}
  // Un simple clic sur la poignée ne déplace rien : pas d'animation à attendre
  const idle = target === state.index && Math.abs(state.dy) < 2
  setTimeout(() => commit(state, target), reduceMotion || idle ? 0 : 190)
}

async function commit(state: Drag, target: number) {
  const items = [...order.value]
  const [moved] = items.splice(state.index, 1)
  items.splice(target, 0, moved)
  still.value = true
  order.value = items
  drag.value = null
  shifts.value = {}
  document.body.classList.remove('is-sorting')
  await nextTick()
  still.value = false
  if (target !== state.index) {
    live.value = `${props.label(moved)} dropped at position ${target + 1} of ${items.length}.`
    emit('reorder', items.map(idOf))
  } else {
    live.value = `${props.label(moved)} dropped, order unchanged.`
  }
}

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  document.body.classList.remove('is-sorting')
})

// ───────────── clavier ─────────────

const keyboard = ref<{ id: string, snapshot: T[] } | null>(null)
let moving = false

async function refocus(id: string) {
  moving = true
  await nextTick()
  handles.get(id)?.focus()
  moving = false
}

function onKey(event: KeyboardEvent, item: T) {
  const id = idOf(item)
  const lifted = keyboard.value?.id === id
  const position = order.value.findIndex((entry) => idOf(entry) === id)

  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault()
    if (drag.value || props.disabled || order.value.length < 2) return
    if (!lifted) {
      keyboard.value = { id, snapshot: [...order.value] }
      live.value = `${props.label(item)} picked up. Position ${position + 1} of ${order.value.length}. Use the arrow keys to move it, space to drop, escape to cancel.`
      return
    }
    const before = keyboard.value!.snapshot.findIndex((entry) => idOf(entry) === id)
    keyboard.value = null
    live.value = `${props.label(item)} dropped at position ${position + 1} of ${order.value.length}.`
    if (position !== before) emit('reorder', order.value.map(idOf))
    return
  }
  if (!lifted) return

  if (event.key === 'Escape') {
    event.preventDefault()
    order.value = [...keyboard.value!.snapshot]
    keyboard.value = null
    live.value = `Move cancelled. ${props.label(item)} is back at position ${order.value.findIndex((entry) => idOf(entry) === id) + 1}.`
    refocus(id)
    return
  }
  const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
  if (!step) return
  event.preventDefault()
  const next = position + step
  if (next < 0 || next >= order.value.length) return
  const items = [...order.value]
  items.splice(next, 0, ...items.splice(position, 1))
  order.value = items
  live.value = `Position ${next + 1} of ${items.length}.`
  refocus(id)
}

// Quitter la poignée sans avoir posé la ligne annule le déplacement
function onBlur(item: T) {
  if (moving || keyboard.value?.id !== idOf(item)) return
  order.value = [...keyboard.value.snapshot]
  keyboard.value = null
}

function styleOf(item: T) {
  const id = idOf(item)
  const state = drag.value
  if (state?.id === id) return { transform: `translate3d(0, ${state.dy}px, 0)${state.settling ? '' : ' scale(1.012)'}` }
  const shift = shifts.value[id]
  return shift ? { transform: `translate3d(0, ${shift}px, 0)` } : undefined
}
</script>

<template>
  <div class="sortable-wrap">
    <ul class="sortable" :class="{ sorting: !!drag, still }" role="list">
      <li
        v-for="(item, index) in order"
        :key="idOf(item)"
        :ref="(element) => setElement(idOf(item), element)"
        class="srow"
        :class="{ lifted: drag?.id === idOf(item) || keyboard?.id === idOf(item), settling: drag?.id === idOf(item) && drag?.settling }"
        :style="styleOf(item)"
      >
        <button
          :ref="(element) => setHandle(idOf(item), element)"
          type="button"
          class="grip"
          :aria-label="`Move ${label(item)}. Position ${index + 1} of ${order.length}`"
          :aria-describedby="hintId"
          :aria-pressed="keyboard?.id === idOf(item)"
          :disabled="disabled || order.length < 2"
          @pointerdown="start($event, item, index)"
          @pointermove="move"
          @pointerup="end($event)"
          @pointercancel="end($event, true)"
          @keydown="onKey($event, item)"
          @blur="onBlur(item)"
        >
          <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true">
            <circle cx="4" cy="3" r="1.6" /><circle cx="10" cy="3" r="1.6" />
            <circle cx="4" cy="9" r="1.6" /><circle cx="10" cy="9" r="1.6" />
            <circle cx="4" cy="15" r="1.6" /><circle cx="10" cy="15" r="1.6" />
          </svg>
        </button>
        <div class="scell"><slot :item="item" :index="index" :dragging="drag?.id === idOf(item)" /></div>
      </li>
    </ul>
    <p :id="hintId" class="sr">Press space to pick up, the arrow keys to move, space to drop, escape to cancel.</p>
    <div class="sr" aria-live="assertive" aria-atomic="true">{{ live }}</div>
  </div>
</template>

<style scoped>
.sortable {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.srow {
  position: relative;
  display: flex;
  align-items: stretch;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.18s, border-color 0.18s, background 0.18s;
}

.still .srow {
  transition: none;
}

/* Pendant qu'une ligne est attrapée, les autres glissent ; celle qu'on tient suit le pointeur sans retard */
.sorting .srow.lifted:not(.settling) {
  transition: box-shadow 0.18s, border-color 0.18s, background 0.18s;
}

.srow.lifted {
  z-index: 5;
  border-color: var(--primary-border);
  background: var(--card-hover);
  box-shadow: 0 18px 40px -12px rgba(0, 0, 0, 0.85), 0 0 0 1px var(--primary-border);
}

.grip {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--radius) 0 0 var(--radius);
  background: transparent;
  color: var(--subtle);
  cursor: grab;
  touch-action: none;
  transition: color 0.15s, background 0.15s;
}

.grip svg {
  fill: currentColor;
}

.srow:hover .grip,
.grip:focus-visible {
  color: var(--muted);
}

.grip:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.05);
  color: var(--text);
}

.grip:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}

.grip:disabled {
  cursor: default;
  opacity: 0.35;
}

.lifted .grip,
.sorting .grip {
  cursor: grabbing;
}

.lifted .grip {
  color: var(--primary);
}

.scell {
  flex: 1;
  min-width: 0;
  padding: 12px 14px 12px 4px;
}

.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .srow {
    transition: none;
  }
}
</style>

<style>
/* Pendant un glisser, le texte de la page ne se sélectionne pas */
body.is-sorting {
  user-select: none;
  -webkit-user-select: none;
  cursor: grabbing;
}
</style>
