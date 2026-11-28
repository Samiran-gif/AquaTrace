import { create } from 'zustand'

type PortalPhase = 'idle' | 'active'

interface PortalState {
  phase: PortalPhase
  onMidpoint: (() => void) | null
  startPortal: (onMidpoint: () => void) => boolean
  reset: () => void
}

export const usePortalStore = create<PortalState>((set, get) => ({
  phase: 'idle',
  onMidpoint: null,
  startPortal: (onMidpoint) => {
    if (get().phase !== 'idle') return false
    set({ phase: 'active', onMidpoint })
    return true
  },
  reset: () => set({ phase: 'idle', onMidpoint: null }),
}))
