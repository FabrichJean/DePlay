// Un chiffre de la ligne de synthèse d'une page de liste (components/projects/ListHead.vue)
export interface ListStat {
  label: string
  value: string
  /** Petit texte sous le chiffre */
  note?: string
  tone?: 'bad' | 'warn'
  /** Jauge sous le chiffre (0 à 100) */
  percent?: number | null
}
