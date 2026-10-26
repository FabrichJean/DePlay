import type { PrismaClient } from '@prisma/client'

export interface EventInfo { key: string, label: string, hint: string, default: boolean }
export const EVENTS: EventInfo[]
export function isEventKey(key: string): boolean
export function mailConfigured(): boolean
export function platformChannels(): { email: string, webhook: string }
export function compose(kind: string, ctx?: Record<string, unknown>): { level: string, link: string, title: string, body: string }
export function isPublicAddress(address: string): boolean
export function parseWebhookUrl(raw: string): URL
export function assertPublicHost(url: URL): Promise<void>
export function postJson(rawUrl: string, payload: unknown, options?: { timeoutMs?: number }): Promise<{ status: number }>
export function webhookBody(rawUrl: string, note: Record<string, unknown>): Record<string, unknown>
export function notify(prisma: PrismaClient, userId: string | null | undefined, kind: string, ctx?: Record<string, unknown>): Promise<boolean>
export function notifyPlatform(prisma: PrismaClient, kind: string, note: { level?: string, title: string, body?: string, link?: string }): Promise<boolean>
export function processQueue(prisma: PrismaClient, options?: { limit?: number }): Promise<number>
export function pruneNotifications(prisma: PrismaClient): Promise<void>
export function sendTest(options: { channel: 'email' | 'webhook', email?: string, webhookUrl?: string }): Promise<void>
