import runtimes from '../../config/runtimes.json'
import { normalizeContainerPort, normalizeDockerfilePath } from '../../utils/docker-service.mjs'

// Runtimes autorisés pour les web services : seule une image de cette liste peut être utilisée (ou, pour « docker », l'image
// construite depuis le Dockerfile du projet)
export type RuntimeName = keyof typeof runtimes

export const RUNTIME_NAMES = Object.keys(runtimes) as RuntimeName[]

export function isRuntime(value: unknown): value is RuntimeName {
  return typeof value === 'string' && (RUNTIME_NAMES as string[]).includes(value)
}

// Runtime qui construit l'image du projet depuis son Dockerfile
export function isDockerRuntime(value: unknown): boolean {
  return value === 'docker'
}

// Runtimes disponibles pour un shell : ceux qui ont une image de shell (pas « docker »)
export function isShellRuntime(value: unknown): value is RuntimeName {
  return isRuntime(value) && Boolean((runtimes as Record<string, { shellImage?: string }>)[value].shellImage)
}

// Réglages d'un web service Docker (création, « Deploy a folder ») : chemin du Dockerfile et port du conteneur.
// Les erreurs sont ajoutées à `errors` ; les valeurs renvoyées sont celles à enregistrer (défauts pour un autre runtime).
export function readDockerSettings(input: { dockerfile?: unknown, containerPort?: unknown }, docker: boolean, errors: Record<string, string>) {
  if (!docker) return { dockerfile: 'Dockerfile', containerPort: null }
  const dockerfile = normalizeDockerfilePath(input.dockerfile)
  if (dockerfile === null) errors.dockerfile = 'Use a path inside the project, for example Dockerfile or docker/Dockerfile.prod.'
  const containerPort = normalizeContainerPort(input.containerPort)
  if (containerPort === undefined) errors.containerPort = 'Use a port between 1 and 65535, or leave it empty.'
  return { dockerfile: dockerfile ?? 'Dockerfile', containerPort: containerPort ?? null }
}
