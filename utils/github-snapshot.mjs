// Instantané d'un dépôt GitHub pour l'analyse (utils/project-analysis.mjs) : fichiers de la branche et contenu des fichiers utiles.
// Quelques appels à l'API GitHub avec le jeton de l'utilisateur : dépôt, branche, arbre complet (un seul appel), puis les fichiers à lire.
// Le `fetch` est injectable pour les tests. Une panne de GitHub (réseau, 5xx, quota) lève une erreur `GithubUnavailable` :
// elle ne dit rien du projet, l'analyse n'est alors pas faite (et ne bloque pas).
import { wantedTexts, MAX_TEXT_BYTES } from './project-analysis.mjs'

export class GithubUnavailable extends Error {}

const REPO = /^[\w.-]+\/[\w.-]+$/
const encodeRef = (name) => String(name).split('/').map(encodeURIComponent).join('/')

export async function githubSnapshot({ repository, branch, config, token, fetchImpl = fetch, timeoutMs = 8000 }) {
  if (!REPO.test(repository)) throw new GithubUnavailable('invalid repository')

  async function api(path, { raw = false } = {}) {
    let response
    try {
      response = await fetchImpl(`https://api.github.com${path}`, {
        headers: {
          Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      throw new GithubUnavailable(`GitHub did not answer (${error.message})`)
    }
    if (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0') throw new GithubUnavailable('GitHub rate limit reached')
    if (response.status >= 500 || response.status === 429) throw new GithubUnavailable(`GitHub returned ${response.status}`)
    return response
  }
  const json = async (path) => {
    const response = await api(path)
    return { status: response.status, body: response.ok ? await response.json() : null, headers: response.headers }
  }

  // 1. Le dépôt
  const meta = await json(`/repos/${repository}`)
  if (!meta.body) {
    let reason = 'not-found'
    if (token) {
      // Un jeton sans le droit « repo » ne voit aucun dépôt privé : GitHub répond alors 404
      const user = await json('/user').catch(() => null)
      if (user && !(user.headers.get('x-oauth-scopes') ?? '').split(',').map((scope) => scope.trim()).includes('repo')) reason = 'private'
    } else reason = 'private'
    return { source: 'git', paths: [], texts: {}, repo: { reachable: false, reason } }
  }
  const info = meta.body
  branch = branch || info.default_branch || ''
  const repo = { reachable: true, private: Boolean(info.private), archived: Boolean(info.archived), defaultBranch: info.default_branch ?? '', sizeKb: Number(info.size) || 0, empty: false, branchExists: false, branches: [], analyzedBranch: '' }

  // 2. Les branches
  const list = await json(`/repos/${repository}/branches?per_page=30`)
  repo.branches = Array.isArray(list.body) ? list.body.map((item) => item.name) : []
  if (!repo.branches.length && list.status === 200) {
    repo.empty = true
    return { source: 'git', paths: [], texts: {}, repo }
  }
  let target = await json(`/repos/${repository}/branches/${encodeRef(branch)}`)
  repo.branchExists = Boolean(target.body)
  repo.analyzedBranch = branch
  if (!repo.branchExists) {
    // La branche demandée n'existe pas : on analyse la branche par défaut, comme le fera le déploiement
    const fallback = repo.defaultBranch || repo.branches[0]
    target = await json(`/repos/${repository}/branches/${encodeRef(fallback)}`)
    repo.analyzedBranch = fallback
    if (!target.body) return { source: 'git', paths: [], texts: {}, repo }
  }

  // 3. Tous les fichiers en un appel
  const treeSha = target.body.commit?.commit?.tree?.sha
  const tree = treeSha ? await json(`/repos/${repository}/git/trees/${treeSha}?recursive=1`) : null
  if (!tree?.body) return { source: 'git', paths: [], texts: {}, repo }
  const paths = []
  const sizes = {}
  const shas = {}
  const symlinks = []
  const submodules = []
  for (const entry of tree.body.tree ?? []) {
    if (entry.type === 'commit') submodules.push(entry.path)
    else if (entry.type === 'blob') {
      paths.push(entry.path)
      sizes[entry.path] = entry.size ?? 0
      shas[entry.path] = entry.sha
      if (entry.mode === '120000') symlinks.push(entry.path)
    }
  }

  // 4. Le contenu des fichiers utiles, par vagues (le point d'entrée dépend du package.json)
  const texts = {}
  for (let round = 0; round < 3; round++) {
    const wanted = wantedTexts(paths, config, texts, sizes).filter((path) => shas[path])
    if (!wanted.length) break
    await Promise.all(wanted.map(async (path) => {
      const response = await api(`/repos/${repository}/git/blobs/${shas[path]}`, { raw: true })
      texts[path] = response.ok ? (await response.text()).slice(0, MAX_TEXT_BYTES) : ''
    }))
  }
  for (const path of Object.keys(texts)) if (texts[path] === '') delete texts[path]

  return { source: 'git', paths, sizes, texts, symlinks, submodules, truncated: Boolean(tree.body.truncated), repo }
}
