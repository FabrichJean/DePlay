// Même seuil que server/utils/limits.ts (UNLIMITED) : un administrateur reçoit cette valeur à la place d'une vraie
// limite, affichée comme illimitée plutôt que comme un très grand nombre.
export const UNLIMITED = Number.MAX_SAFE_INTEGER

export function isUnlimited(value) {
  return value >= UNLIMITED
}

export function formatLimit(value) {
  return isUnlimited(value) ? '∞' : String(value)
}
