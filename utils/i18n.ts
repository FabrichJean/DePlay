// Traduction : les textes de l'interface sont écrits en anglais et servent de clé.
// En français, on cherche d'abord la phrase exacte, puis des règles pour les textes générés (« 5m ago »…).
import FR from '~/constants/i18n-fr.json'

const DICTIONARY = FR as Record<string, string>

const RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^just now$/, () => 'à l’instant'],
  [/^(\d+)\s?m(?:in)? ago$/, (m) => `il y a ${m[1]} min`],
  [/^(\d+)\s?h ago$/, (m) => `il y a ${m[1]} h`],
  [/^(\d+)\s?d ago$/, (m) => `il y a ${m[1]} j`],
  [/^(.+) ago$/, (m) => `il y a ${m[1]}`],
  [/^in (.+)$/, (m) => `dans ${m[1]}`],
  [/^(\d+) files?$/, (m) => `${m[1]} fichier${m[1] === '1' ? '' : 's'}`],
  [/^never$/, () => 'jamais'],
]

export function translate(lang: string, key: unknown, args?: unknown[]): any {
  if (typeof key !== 'string') return key
  let out = key
  if (lang === 'fr') {
    const direct = DICTIONARY[key]
    if (direct !== undefined) out = direct
    else {
      for (const [pattern, build] of RULES) {
        const match = key.match(pattern)
        if (match) { out = build(match); break }
      }
    }
  }
  return args?.length ? out.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)] ?? '')) : out
}
