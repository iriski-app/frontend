import { useSyncExternalStore } from 'react'

const query = '(max-width: 700px), (max-width: 1000px) and (pointer: coarse)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.(query)
  media?.addEventListener('change', onChange)
  return () => media?.removeEventListener('change', onChange)
}

function getSnapshot() {
  return window.matchMedia?.(query).matches ?? false
}

export function useMobileLayout() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
