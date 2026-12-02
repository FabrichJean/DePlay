// Rôles d'un projet. Le propriétaire est celui du projet (Project.ownerId) ; les autres comptes sont des membres.
// viewer    : voit le projet, ses déploiements, ses journaux et sa disponibilité.
// developer : + déploie, redéploie, revient en arrière, ouvre un shell, gère l'espace de travail et les fichiers.
// owner     : + variables d'environnement, domaines, déploiement automatique, équipe, transfert et suppression.
export const ROLES = ['viewer', 'developer']
export const INVITE_TTL_DAYS = 7
export const MAX_MEMBERS_PER_PROJECT = 10

const RANK = { viewer: 1, developer: 2, owner: 3 }

export function isMemberRole(value) {
  return value === 'viewer' || value === 'developer'
}

// Le niveau `held` suffit-il pour une action qui demande `needed` ?
export function roleAtLeast(held, needed) {
  return Boolean(held) && (RANK[held] ?? 0) >= (RANK[needed] ?? Infinity)
}

// Rôle d'un compte sur un projet : « owner », le rôle de son adhésion, ou null (aucun accès)
export function roleOn(project, userId, membership) {
  if (!userId) return null
  if (project.ownerId === userId) return 'owner'
  return isMemberRole(membership?.role) ? membership.role : null
}
