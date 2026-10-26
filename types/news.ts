// Nouveautés montrées dans la barre latérale (gérées dans l'administration, onglet News)
export interface NewsEntry {
  id: string
  title: string
  text: string
  /** Jour de publication, « 2026-10-26 » */
  date: string
  /** Nom d'une icône de constants/icons.ts, parmi NEWS_ICONS */
  icon: string
  /** Chemin interne (« /settings ») ou adresse https ; vide si l'entrée n'a pas de lien */
  link: string
  /** Ouvre le lien dans un nouvel onglet */
  newTab: boolean
  /** Ouvre la palette de commandes au clic (à la place d'un lien) */
  action: 'none' | 'palette'
  /** Brouillon tant que c'est faux : les utilisateurs ne le voient pas */
  published: boolean
}

// Ce que voient les utilisateurs
export type PublicNews = Omit<NewsEntry, 'published'>
