// Annonce telle que la voit un utilisateur (fenêtre) ; voir server/utils/announcements.ts
export interface PublicAnnouncement {
  id: string
  title: string
  body: string
  link: { url: string, label: string, newTab: boolean } | null
  media: { id: string, kind: 'image' | 'video', alt: string, url: string }[]
}
