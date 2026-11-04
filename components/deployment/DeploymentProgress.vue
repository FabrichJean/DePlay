<script setup lang="ts">
import type { DeploymentStep } from '~/types/deployment'

defineProps<{
  steps: DeploymentStep[]
}>()
</script>

<template>
  <ol class="pipeline" :aria-label="$t('Deployment progress')">
    <li v-for="step in steps" :key="step.key" class="step" :class="`is-${step.status}`">
      <span class="mark">
        <AppIcon v-if="step.status === 'done'" name="check" :size="12" />
      </span>
      <span class="step-label">{{ $t(step.label) }}</span>
      <span class="step-duration">{{ step.duration }}</span>
    </li>
  </ol>
</template>

<style scoped>
.pipeline {
  display: flex;
  align-items: center;
  margin: 0;
  padding: 14px 18px;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.step {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}

/* Filet entre deux étapes ; il prend la couleur de l'étape qui précède */
.step + .step::before {
  content: '';
  width: clamp(24px, 6vw, 80px);
  height: 1px;
  margin: 0 6px 0 4px;
  background: var(--border-strong);
}

.step.is-done + .step::before {
  background: var(--ok);
}

.mark {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  color: #04130d;
}

.is-done .mark {
  background: var(--ok);
  border-color: var(--ok);
}

.is-running .mark {
  border-color: var(--primary);
  background: var(--primary-soft);
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.12);
  animation: breathe 1.6s ease-in-out infinite;
}

@keyframes breathe {
  50% {
    box-shadow: 0 0 0 7px rgba(59, 130, 246, 0);
  }
}

.step-label {
  font-size: 13px;
  font-weight: 600;
}

.is-pending .step-label {
  color: var(--subtle);
  font-weight: 500;
}

.step-duration {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--subtle);
}

@media (max-width: 560px) {
  .pipeline {
    flex-wrap: wrap;
    row-gap: 12px;
  }

  .step + .step::before {
    display: none;
  }

  .step {
    flex: 1 1 40%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-running .mark {
    animation: none;
  }
}
</style>
