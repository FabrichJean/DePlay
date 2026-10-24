// Barre latérale repliée ou non, mémorisée dans un cookie
export function useSidebar() {
  const collapsed = useCookie<boolean>('deplay-sidebar-collapsed', { default: () => false, maxAge: 60 * 60 * 24 * 365 })
  return { collapsed, toggle: () => { collapsed.value = !collapsed.value } }
}
