<script setup lang="ts">
// Checklist de démarrage : se coche toute seule d'après l'état réel du compte
const props = defineProps<{ projectCount: number }>()
const emit = defineEmits<{ done: [value: boolean] }>()

const { user } = useUser()
const tokenCount = ref<number | null>(null)

onMounted(async () => {
  try {
    tokenCount.value = (await $fetch<unknown[]>('/api/tokens')).length
  } catch {
    tokenCount.value = 0
  }
})

const { connection } = useGithubConnection()
const githubConnected = computed(() => connection.value.connected || (user.value?.externalAccounts ?? []).some((account) => account.provider === 'github'))

const steps = computed(() => [
  {
    key: 'github',
    done: githubConnected.value,
    title: 'Connect GitHub',
    text: githubConnected.value ? 'Connected. Your repositories are listed when you import.' : 'Optional: import private repositories and branches.',
    action: 'Connect',
    to: '/new/website',
  },
  {
    key: 'project',
    done: props.projectCount > 0,
    title: 'Publish your first project',
    text: props.projectCount > 0 ? `${props.projectCount} project${props.projectCount > 1 ? 's' : ''} created.` : 'Import a repository or upload a folder: you get a public address.',
    action: 'Create project',
    to: '/new/website',
  },
  {
    key: 'cli',
    done: (tokenCount.value ?? 0) > 0,
    title: 'Deploy from your terminal',
    text: (tokenCount.value ?? 0) > 0 ? 'A CLI token exists. Run npx deplay-cli deploy.' : 'Optional: create a token, then run one command from any folder.',
    action: 'Create token',
    to: '/settings',
    optional: true,
  },
])

const finished = computed(() => steps.value.every((step) => step.done))
watch(finished, (value) => emit('done', value), { immediate: true })
</script>

<template>
  <section v-if="!finished" class="gs">
    <p class="label"><AppIcon name="rocket" :size="13" /> {{ $t('Getting started') }}</p>
    <ul>
      <li v-for="step in steps" :key="step.key" :class="{ done: step.done }">
        <span class="mark"><AppIcon v-if="step.done" name="check" :size="13" /></span>
        <div class="txt">
          <strong>{{ $t(step.title) }}<em v-if="step.optional"> {{ $t('· optional') }}</em></strong>
          <span>{{ $t(step.text) }}</span>
        </div>
        <NuxtLink v-if="!step.done" :to="step.to" class="btn go">{{ $t(step.action) }}</NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.gs {
  padding: 22px 24px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, var(--card-top), var(--card));
}

.label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
}

li + li {
  border-top: 1px solid var(--border);
}

.mark {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
}

li.done .mark {
  border-color: var(--ok);
  background: rgba(34, 199, 138, 0.14);
  color: var(--ok);
}

.txt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.txt strong {
  font-size: 14.5px;
  font-weight: 600;
}

.txt em {
  font-style: normal;
  font-weight: 400;
  color: var(--subtle);
}

.txt span {
  font-size: 12.5px;
  color: var(--muted);
}

li.done .txt strong {
  color: var(--muted);
}

.go {
  height: 32px;
  flex-shrink: 0;
}
</style>
