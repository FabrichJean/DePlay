type Env = Record<string, string | undefined>
export const DEFAULT_SITE_DOMAIN: string
export const DEFAULT_APP_URL: string
export function siteDomain(env?: Env): string
export function appUrl(env?: Env): string
export function landingUrl(env?: Env): string
export function previewDomain(env?: Env): string
export function hostOf(url: string): string
export function projectUrl(name: string, env?: Env): string
export function docsUrl(env?: Env): string
export function mailFrom(env?: Env): string
