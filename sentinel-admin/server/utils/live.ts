// Lecture directe (jamais stockée) des fichiers de battement de cœur : toujours la valeur la plus fraîche possible.
import { readFileSync } from 'node:fs'

const SENTINEL_DIR = process.env.SENTINEL_DIR || '/var/lib/deplay-sentinel'
const HONEYPOT_DIR = process.env.HONEYPOT_DIR || '/var/lib/deplay-honeypot'

function readJson<T>(path: string): T | null {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

export interface SentinelHeartbeat { at: string, version: number, pid: number, host: string, startedAt: string, counters: Record<string, number>, collectors: Record<string, { at: string, ms: number, error: string }> }
export interface HoneypotHeartbeat { at: string, startedAt: string, pid: number, port: number, active: number, counters: { connects: number, logins: number, commands: number } }
export interface PostureReport { at: string, checks: Array<{ id: string, status: string, title: string, detail: string, fix?: string }> }

export function readSentinelHeartbeat() { return readJson<SentinelHeartbeat>(`${SENTINEL_DIR}/heartbeat.json`) }
export function readPosture() { return readJson<PostureReport>(`${SENTINEL_DIR}/posture.json`) }
export function readHoneypotHeartbeat() { return readJson<HoneypotHeartbeat>(`${HONEYPOT_DIR}/heartbeat.json`) }

export function alive(at: string | undefined, maxAgeMs: number) {
  if (!at) return false
  return Date.now() - Date.parse(at) < maxAgeMs
}
