// État partagé de la palette de commandes (⌘K / Ctrl+K)
export function useCommandPalette() {
  const isOpen = useState('command-palette-open', () => false)

  return {
    isOpen,
    open: () => { isOpen.value = true },
    close: () => { isOpen.value = false },
    toggle: () => { isOpen.value = !isOpen.value },
  }
}
