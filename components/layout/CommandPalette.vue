<script setup lang="ts">
import type { IconName } from '~/constants/icons'
import type { Project, ProjectsResponse } from '~/types/project'

interface Command {
  id: string
  group: string
  label: string
  hint?: string
  icon: IconName
  keywords?: string
  run: () => void | Promise<void>
}

const { isOpen, close, toggle } = useCommandPalette()
const clerk = useClerk()

const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const projects = ref<Project[]>([])
const copied = ref(false)

const CLI_COMMAND = 'npx deplay-cli deploy'

async function go(path: string) {
  close()
  await navigateTo(path)
}

async function copyCli() {
  try { await navigator.clipboard.writeText(CLI_COMMAND) } catch {}
  copied.value = true
  setTimeout(() => { copied.value = false; close() }, 700)
}

const commands = computed<Command[]>(() => {
  const nav: Command[] = [
    { id: 'go-overview', group: 'Go to', label: 'Overview', icon: 'grid', run: () => go('/') },
    { id: 'go-websites', group: 'Go to', label: 'Websites', icon: 'globe', run: () => go('/websites') },
    { id: 'go-services', group: 'Go to', label: 'Web services', icon: 'layers', keywords: 'webservices', run: () => go('/webservices') },
    { id: 'go-shells', group: 'Go to', label: 'Shells', icon: 'terminal', keywords: 'terminal workspace', run: () => go('/shells') },
    { id: 'go-buckets', group: 'Go to', label: 'Buckets', icon: 'database', keywords: 'files storage', run: () => go('/buckets') },
    { id: 'go-deployments', group: 'Go to', label: 'Deployments', icon: 'box', run: () => go('/deployments') },
    { id: 'go-logs', group: 'Go to', label: 'Logs', icon: 'file', run: () => go('/logs') },
    { id: 'go-usage', group: 'Go to', label: 'Usage', icon: 'activity', keywords: 'storage quota', run: () => go('/usage') },
    { id: 'go-settings', group: 'Go to', label: 'Settings', icon: 'settings', keywords: 'token cli account', run: () => go('/settings') },
  ]

  const create: Command[] = [
    { id: 'new-site', group: 'Create', label: 'New website', icon: 'plus', keywords: 'deploy import', run: () => go('/new/website') },
    { id: 'new-service', group: 'Create', label: 'New web service', icon: 'plus', keywords: 'api node python', run: () => go('/new/website?type=webservice') },
    { id: 'new-bucket', group: 'Create', label: 'New bucket', icon: 'plus', keywords: 'files storage', run: () => go('/new/bucket') },
    { id: 'new-shell', group: 'Create', label: 'New shell', icon: 'plus', keywords: 'terminal workspace', run: () => go('/new/shell') },
  ]

  const projectCommands: Command[] = projects.value.flatMap((project) => {
    const base: Command = {
      id: `p-${project.id}`,
      group: 'Projects',
      label: project.name,
      hint: project.type === 'webservice' ? 'web service' : project.type === 'shell' ? 'shell' : project.type === 'bucket' ? 'bucket' : 'website',
      icon: project.type === 'webservice' ? 'layers' : project.type === 'shell' ? 'terminal' : project.type === 'bucket' ? 'database' : 'globe',
      keywords: project.url,
      run: () => go(project.type === 'shell' ? `/shell/${project.id}` : project.type === 'bucket' ? `/buckets/${project.id}` : `/projects/${project.id}`),
    }
    const visit: Command[] = project.url && project.status === 'live'
      ? [{
          id: `v-${project.id}`,
          group: 'Projects',
          label: `Visit ${project.name}`,
          hint: project.url,
          icon: 'externalLink',
          run: () => { window.open(absoluteUrl(project.url), '_blank', 'noopener'); close() },
        }]
      : []
    return [base, ...visit]
  })

  const actions: Command[] = [
    {
      id: 'copy-cli',
      group: 'Actions',
      label: copied.value ? 'Copied' : 'Copy the CLI deploy command',
      hint: CLI_COMMAND,
      icon: copied.value ? 'check' : 'terminal',
      keywords: 'terminal npx command line',
      run: copyCli,
    },
    {
      id: 'sign-out',
      group: 'Actions',
      label: 'Sign out',
      icon: 'logout',
      run: async () => { close(); await clerk.value?.signOut({ redirectUrl: '/sign-in' }) },
    },
  ]

  return [...create, ...nav, ...projectCommands, ...actions]
})

// Recherche tolérante : tous les mots de la saisie doivent apparaître dans le libellé, l'aide ou les mots-clés
const results = computed(() => {
  const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return commands.value.filter((item) => item.group !== 'Projects' || projects.value.length <= 6)
  return commands.value.filter((item) => {
    const haystack = `${item.label} ${item.hint ?? ''} ${item.keywords ?? ''} ${item.group}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
})

const grouped = computed(() => {
  const groups: { title: string, items: (Command & { index: number })[] }[] = []
  results.value.forEach((item, index) => {
    let group = groups.find((entry) => entry.title === item.group)
    if (!group) groups.push((group = { title: item.group, items: [] }))
    group.items.push({ ...item, index })
  })
  return groups
})

watch(query, () => { active.value = 0 })

watch(isOpen, async (open) => {
  if (!open) return
  query.value = ''
  active.value = 0
  copied.value = false
  await nextTick()
  input.value?.focus()
  try {
    const data = await $fetch<ProjectsResponse>('/api/projects')
    projects.value = data.projects
  } catch {
    // sans la liste des projets, la palette reste utilisable pour la navigation
  }
})

function scrollActiveIntoView() {
  nextTick(() => list.value?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }))
}

function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    toggle()
    return
  }
  if (!isOpen.value) return

  if (event.key === 'Escape') {
    close()
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = (active.value + 1) % Math.max(results.value.length, 1)
    scrollActiveIntoView()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = (active.value - 1 + results.value.length) % Math.max(results.value.length, 1)
    scrollActiveIntoView()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    results.value[active.value]?.run()
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="palette">
      <div v-if="isOpen" class="overlay" @mousedown.self="close">
        <div class="panel" role="dialog" aria-modal="true" :aria-label="$t('Command palette')">
          <div class="search">
            <AppIcon name="search" :size="16" />
            <input
              ref="input"
              v-model="query"
              type="text"
              :placeholder="$t('Type a command or search a project…')"
              autocomplete="off"
              spellcheck="false"
              :aria-label="$t('Search')"
            >
            <kbd>{{ $t('esc') }}</kbd>
          </div>

          <div ref="list" class="results" role="listbox">
            <p v-if="!results.length" class="none">{{ $t('No result for “{0}”.', [query]) }}</p>

            <section v-for="group in grouped" :key="group.title" class="group">
              <p class="label group-title">{{ $t(group.title) }}</p>
              <button
                v-for="item in group.items"
                :key="item.id"
                type="button"
                class="item"
                role="option"
                :class="{ 'is-active': item.index === active }"
                :data-active="item.index === active"
                :aria-selected="item.index === active"
                @mousemove="active = item.index"
                @click="item.run()"
              >
                <AppIcon :name="item.icon" :size="15" />
                <span class="item-label">{{ $t(item.label) }}</span>
                <span v-if="item.hint" class="item-hint">{{ $t(item.hint) }}</span>
                <AppIcon v-if="item.index === active" name="arrowRight" :size="13" class="item-go" />
              </button>
            </section>
          </div>

          <footer class="foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> {{ $t('move') }}</span>
            <span><kbd>↵</kbd> {{ $t('open') }}</span>
            <span><kbd>{{ $t('esc') }}</kbd> {{ $t('close') }}</span>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 14vh 16px 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(6px);
}

.panel {
  width: min(600px, 100%);
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: #0a0a0c;
  box-shadow: 0 40px 90px -30px rgba(0, 0, 0, 0.9);
}

.search {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  height: 52px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
}

.search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: none;
  font-size: 15px;
  color: var(--text);
}

.search input::placeholder {
  color: var(--subtle);
}

kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--subtle);
  padding: 1px 5px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
}

.results {
  overflow-y: auto;
  padding: 6px 6px 8px;
}

.none {
  padding: 28px 12px;
  text-align: center;
  color: var(--muted);
  font-size: 13px;
}

.group + .group {
  margin-top: 6px;
}

.group-title {
  padding: 8px 10px 4px;
  font-size: 10px;
  color: var(--subtle);
}

.item {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  text-align: left;
  font-size: 13.5px;
}

.item.is-active {
  background: var(--card-hover);
  color: var(--text);
}

.item.is-active > svg:first-child {
  color: var(--primary);
}

.item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-hint {
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--subtle);
}

.item-go {
  color: var(--subtle);
}

.foot {
  display: flex;
  gap: 18px;
  padding: 9px 16px;
  border-top: 1px solid var(--border);
  font-size: 11px;
  color: var(--subtle);
}

.foot kbd {
  margin-right: 4px;
}

.palette-enter-active,
.palette-leave-active {
  transition: opacity 0.12s ease;
}

.palette-enter-active .panel,
.palette-leave-active .panel {
  transition: transform 0.12s ease;
}

.palette-enter-from,
.palette-leave-to {
  opacity: 0;
}

.palette-enter-from .panel,
.palette-leave-to .panel {
  transform: translateY(-6px) scale(0.985);
}
</style>
