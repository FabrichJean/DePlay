import type { NewsEntry, PublicNews } from '../../types/news'
import { docsUrl } from '../../utils/platform-urls.mjs'

// Nouveautés de la barre latérale. Stockées dans PlatformSetting (clé « news ») ; tant que l'administration n'y a pas touché,
// les entrées d'origine ci-dessous s'affichent. La première modification enregistre la liste complète.
export const NEWS_ICONS = ['globe', 'rocket', 'bell', 'search', 'terminal', 'server', 'database', 'shield', 'box', 'layers', 'megaphone', 'key', 'activity', 'sliders', 'gitBranch', 'link', 'chart', 'book', 'calendar', 'clock', 'sun', 'users', 'lock', 'eye'] as const
export const NEWS_MAX_ENTRIES = 20
const DOCS = docsUrl()

export const DEFAULT_NEWS: NewsEntry[] = [
  { id: '2026-10-26-domains', title: 'Custom domains with free HTTPS', text: 'Serve a project on your own domain. The certificate is issued and renewed for you.', date: '2026-10-26', icon: 'globe', link: `${DOCS}#more`, newTab: true, action: 'none', published: true },
  { id: '2026-10-26-deploy-tools', title: 'Auto-deploy, rollback and scheduled tasks', text: 'Deploy on every push, go back to an earlier version in one click, run cron jobs on web services.', date: '2026-10-26', icon: 'rocket', link: `${DOCS}#more`, newTab: true, action: 'none', published: true },
  { id: '2026-10-26-alerts', title: 'Alerts when something breaks', text: 'Get an e-mail, a Slack or Discord message when a build fails or a site goes down.', date: '2026-10-26', icon: 'bell', link: '/settings?tab=notifications', newTab: false, action: 'none', published: true },
  { id: '2026-10-24-console', title: 'New console and command palette', text: 'Press ⌘K to jump to any page or project.', date: '2026-10-24', icon: 'search', link: '', newTab: false, action: 'palette', published: true },
  { id: '2026-10-07-cli', title: 'Deploy from your terminal', text: 'One command from any folder: npx deplay-cli deploy.', date: '2026-10-07', icon: 'terminal', link: `${DOCS}#cli`, newTab: true, action: 'none', published: true },
]

// Lecture-modification-écriture d'une liste stockée en un seul bloc : les changements passent un par un
let queue: Promise<unknown> = Promise.resolve()
export function withNews<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task)
  queue = next.catch(() => {})
  return next
}

export async function loadNews(): Promise<{ items: NewsEntry[], stored: boolean }> {
  const row = await prisma.platformSetting.findUnique({ where: { key: 'news' } })
  if (!row) return { items: DEFAULT_NEWS.map((item) => ({ ...item })), stored: false }
  try {
    const parsed = JSON.parse(row.value) as { items?: unknown }
    if (Array.isArray(parsed.items)) return { items: parsed.items.filter(isEntry), stored: true }
  } catch {}
  return { items: DEFAULT_NEWS.map((item) => ({ ...item })), stored: false }
}

function isEntry(value: unknown): value is NewsEntry {
  const item = value as NewsEntry
  return !!item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.date === 'string'
}

export async function saveNews(items: NewsEntry[], by: string): Promise<void> {
  const json = JSON.stringify({ items })
  await prisma.platformSetting.upsert({ where: { key: 'news' }, create: { key: 'news', value: json, updatedBy: by }, update: { value: json, updatedBy: by } })
}

// L'ordre de la liste est celui que l'administration a choisi (glisser-déposer) ; les nouvelles entrées sont ajoutées en tête.
// Ce que voient les utilisateurs : les entrées publiées dans cet ordre, sans le champ « published ».
export async function publicNews(): Promise<PublicNews[]> {
  const { items } = await loadNews()
  return items.filter((item) => item.published).map(({ published: _published, ...rest }) => rest)
}

// Nouvel ordre envoyé par l'administration : une permutation exacte des identifiants existants, sinon la liste a changé entre-temps
export function applyOrder<T extends { id: string }>(items: T[], ids: unknown): T[] {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) fail('ids must be a list of identifiers.')
  const wanted = ids as string[]
  const known = new Set(items.map((item) => item.id))
  if (wanted.length !== items.length || new Set(wanted).size !== wanted.length || wanted.some((id) => !known.has(id))) {
    throw createError({ statusCode: 409, statusMessage: 'The list changed in the meantime. Refresh the page and try again.' })
  }
  const byId = new Map(items.map((item) => [item.id, item]))
  return wanted.map((id) => byId.get(id) as T)
}

// ───────────── validation ─────────────

function fail(message: string): never {
  throw createError({ statusCode: 400, statusMessage: message })
}

export function validLink(value: string): boolean {
  if (!value) return true
  // Chemin interne (pas « // », qui désignerait un autre site) ou adresse https
  if (value.startsWith('/')) return !value.startsWith('//') && !/[\s\\]/.test(value)
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// Valide ce que l'administrateur envoie ; `partial` : une modification ne contient que les champs changés
export function parseNewsInput(body: Record<string, unknown>, partial: boolean): Partial<Omit<NewsEntry, 'id'>> {
  const data: Partial<Omit<NewsEntry, 'id'>> = {}
  if (!partial || body.title !== undefined) data.title = text(body.title, 'title', { max: 80, required: true })
  if (!partial || body.text !== undefined) data.text = text(body.text, 'text', { max: 200 })
  if (!partial || body.date !== undefined) {
    const date = body.date === undefined ? new Date().toISOString().slice(0, 10) : String(body.date)
    if (!validDate(date)) fail('date must be a real day written YYYY-MM-DD.')
    data.date = date
  }
  if (!partial || body.icon !== undefined) data.icon = oneOf(body.icon, 'icon', NEWS_ICONS, 'megaphone' as (typeof NEWS_ICONS)[number])
  if (!partial || body.action !== undefined) data.action = oneOf(body.action, 'action', ['none', 'palette'] as const, 'none')
  if (!partial || body.link !== undefined) {
    const link = text(body.link, 'link', { max: 300 })
    if (!validLink(link)) fail('link must be a path starting with “/” or an https address.')
    data.link = link
  }
  if (!partial || body.newTab !== undefined) data.newTab = optionalBool(body.newTab, 'newTab') ?? false
  if (!partial || body.published !== undefined) data.published = optionalBool(body.published, 'published') ?? true
  return data
}

// Une entrée ne peut pas à la fois ouvrir la palette et un lien : l'action l'emporte et le lien est vidé
export function normalise(entry: NewsEntry): NewsEntry {
  return entry.action === 'palette' ? { ...entry, link: '', newTab: false } : { ...entry, newTab: entry.link.startsWith('http') ? entry.newTab : false }
}
