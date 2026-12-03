import { wantedTexts, MAX_TEXT_BYTES } from './project-analysis.mjs'

// Ce que le navigateur envoie à l'analyse pour des fichiers déposés : la liste des chemins et le contenu des quelques fichiers qui comptent
// (package.json, .env.example, configuration du cadre de travail…). Le code du projet n'est pas envoyé.
export interface UploadSnapshot {
  paths: string[]
  texts: Record<string, string>
  totalBytes: number
}

// Un dossier déposé arrive avec son nom en racine (« mon-site/index.html ») : le worker remonte son contenu d'un niveau,
// donc l'analyse regarde les chemins sans ce dossier, comme le build.
export function relativePaths(files: File[]): { file: File, path: string }[] {
  let entries = files.map((file) => ({ file, path: (file.webkitRelativePath || file.name).replace(/^\/+/, '') }))
  for (;;) {
    const first = entries[0]?.path.split('/')
    if (!first || first.length < 2) break
    if (!entries.every((entry) => entry.path.startsWith(`${first[0]}/`))) break
    entries = entries.map((entry) => ({ file: entry.file, path: entry.path.slice(first[0].length + 1) }))
  }
  return entries
}

export async function uploadSnapshot(files: File[], rootDirectory: string, dockerfile?: string): Promise<UploadSnapshot> {
  const entries = relativePaths(files)
  const paths = entries.map((entry) => entry.path)
  const byPath = new Map(entries.map((entry) => [entry.path, entry.file]))
  const sizes = Object.fromEntries(entries.map((entry) => [entry.path, entry.file.size]))
  const texts: Record<string, string> = {}
  for (let round = 0; round < 3; round++) {
    const wanted = wantedTexts(paths, { rootDirectory, dockerfile }, texts, sizes)
    if (!wanted.length) break
    await Promise.all(wanted.map(async (path) => {
      texts[path] = (await byPath.get(path)!.text()).slice(0, MAX_TEXT_BYTES)
    }))
  }
  return { paths, texts, totalBytes: files.reduce((sum, file) => sum + file.size, 0) }
}

// Réglages dont dépend le résultat d'une analyse : s'ils changent, le résultat affiché est périmé
export function checkSignature(
  form: { source: string, repository: string, branch: string, type: string, runtime: string, preset: string, rootDirectory: string, installCommand: string, buildCommand: string, outputDirectory: string, startCommand: string, name: string, env: { key: string, value: string }[], dockerfile?: string, containerPort?: string },
  files: File[],
): string {
  return JSON.stringify([
    form.source, form.repository, form.branch, form.type, form.runtime, form.preset, form.rootDirectory,
    form.installCommand, form.buildCommand, form.outputDirectory, form.startCommand, form.name, form.dockerfile ?? '', form.containerPort ?? '',
    form.env.map((item) => [item.key, item.value === '']),
    form.source === 'upload' ? files.map((file) => [file.name, file.size, file.webkitRelativePath]) : null,
  ])
}
