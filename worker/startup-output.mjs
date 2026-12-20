// Sortie d'un service qui n'a pas démarré : les lignes à recopier dans le journal, et le résumé placé dans le message d'erreur.
// Le message utile (« Error: … ») précède la pile d'appels : les toutes dernières lignes seules ne le contiennent pas.
const ERROR_LINE = /^\s*(?:[\w.]*(?:Error|Exception)\b[^:]*:|(?:error|fatal|panic):)/i

export function startupOutput(raw) {
  const lines = String(raw).split('\n').map((line) => line.trimEnd().slice(0, 500)).filter(Boolean)
  const cause = lines.findLast((line) => ERROR_LINE.test(line))
  const summary = (cause ? cause.trim() : lines.slice(-4).join(' | ')).slice(0, 400)
  return { lines: lines.slice(-40), summary }
}
