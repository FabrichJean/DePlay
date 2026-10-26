// Conteneurs de la plateforme (builds, web services, sessions de shell), vus par podman
export interface ContainerRow {
  name: string
  kind: 'service' | 'shell' | 'build' | 'other'
  state: string
  status: string
  image: string
  createdAt: string
  /** Identifiant du projet quand le nom le contient */
  projectId: string | null
  cpu: string | null
  memory: string | null
  pids: string | null
}

const PATTERN = /^deplay-(svc|shell|build)-[A-Za-z0-9_-]+$/

export function isManagedContainer(name: string): boolean {
  return PATTERN.test(name)
}

export async function listContainers(): Promise<{ containers: ContainerRow[], available: boolean }> {
  const result = await podman(['ps', '-a', '--filter', 'name=deplay-', '--format', '{{.Names}}|{{.State}}|{{.Status}}|{{.Image}}|{{.Created}}'], 15_000)
  if (result.code !== 0) return { containers: [], available: false }

  const containers: ContainerRow[] = result.stdout.split('\n').filter(Boolean).map((line) => {
    const [name, state, status, image, created] = line.split('|')
    const match = /^deplay-(svc|shell|build)-(.+)$/.exec(name)
    const kind = match ? ({ svc: 'service', shell: 'shell', build: 'build' } as const)[match[1] as 'svc' | 'shell' | 'build'] : 'other'
    const seconds = Number(created)
    return {
      name,
      kind,
      state,
      status,
      image: image.split('/').pop() ?? image,
      createdAt: Number.isFinite(seconds) && seconds > 1e9 ? new Date(seconds * 1000).toISOString() : '',
      projectId: match && match[1] !== 'build' ? match[2] : null,
      cpu: null,
      memory: null,
      pids: null,
    }
  })

  const running = containers.filter((container) => container.state === 'running').map((container) => container.name)
  if (running.length) {
    const stats = await podman(['stats', '--no-stream', '--format', '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.PIDs}}', ...running], 20_000)
    if (stats.code === 0) {
      for (const line of stats.stdout.split('\n').filter(Boolean)) {
        const [name, cpu, memory, pids] = line.split('|')
        const row = containers.find((container) => container.name === name)
        if (row) { row.cpu = cpu; row.memory = memory?.split(' / ')[0] ?? memory; row.pids = pids }
      }
    }
  }
  return { containers, available: true }
}
