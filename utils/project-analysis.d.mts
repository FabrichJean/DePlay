export type Level = 'error' | 'warn' | 'info' | 'ok'
export interface Fix { label: string, patch: Record<string, unknown> }
export interface Finding { id: string, level: Level, title: string, detail: string, fixes: Fix[], edit?: number }
export interface SettingChange { field: string, label: string, from: string, to: string }
export interface Analysis {
  ok: boolean
  summary: { errors: number, warnings: number, infos: number, passed: number }
  findings: Finding[]
  detected: { stack: string, label: string, packageManager: string | null, node?: { image: number, engines: string | null } | null }
  recommended: Record<string, unknown> | null
  changes: SettingChange[]
  partial: boolean
}
export const IMAGE_NODE_MAJOR: number
export const MAX_TEXT_BYTES: number
export function analyze(snapshot: Record<string, any>, config: Record<string, any>): Analysis
export function wantedTexts(paths: string[], config: { rootDirectory?: string }, loaded?: Record<string, string>, sizes?: Record<string, number>): string[]
export function candidateRoots(paths: string[], within?: string): string[]
export function diffSettings(config: Record<string, any>, recommended: Record<string, any>, scripts?: Record<string, string>): SettingChange[]
export function nodeMajors(input: unknown): { ranges: [number, number][], label: string } | null
export function referencedScripts(command: string): { pm: string, script: string, builtin?: boolean }[]
export function isDevServer(command: string): boolean
