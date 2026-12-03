export const DEFAULT_CONTAINER_PORT: number
export const DATA_MOUNT: string
export const PUBLIC_REGISTRIES: string[]
export function normalizeDockerfilePath(value: unknown): string | null
export function normalizeContainerPort(value: unknown): number | null | undefined
export interface DockerInstruction { instruction: string, args: string, line: number }
export function parseDockerfile(text: string): DockerInstruction[]
export interface DockerStage { image: string, alias: string, platform: string, fromStage: boolean }
export interface DockerfileInfo {
  instructions: DockerInstruction[]
  stages: DockerStage[]
  baseImages: string[]
  finalImage: string
  exposed: (number | string)[]
  args: { name: string, hasDefault: boolean, stage: number }[]
  cmd: string | null
  entrypoint: string | null
  user: string | null
  volumes: string[]
  platforms: string[]
  copiesEverything: boolean
}
export function describeDockerfile(text: string): DockerfileInfo
export function registryOf(image: string): string
export function resolveContainerPort(configured: number | null | undefined, exposed?: (number | string)[]): { port: number, source: 'project' | 'image' | 'image-first' | 'default', candidates?: number[] }
export function parseHumanSize(text: string): number | null
