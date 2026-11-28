import { create } from 'zustand'

interface ZoneFilterState {
  /** null means all zones. */
  zoneId: string | null
  setZone: (zoneId: string | null) => void
}

/** Global zone filter shared by all modules. */
export const useZoneFilter = create<ZoneFilterState>((set) => ({
  zoneId: null,
  setZone: (zoneId) => set({ zoneId }),
}))

interface SelectionState {
  /** Currently selected asset, pipeline or incident ID shared by map and tables. */
  selectedId: string | null
  select: (id: string | null) => void
}

export const useSelection = create<SelectionState>((set) => ({
  selectedId: null,
  select: (selectedId) => set({ selectedId }),
}))
