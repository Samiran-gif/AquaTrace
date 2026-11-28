import { apiProvider } from './apiProvider'
import type { DataProvider } from './dataProvider'
import { mockProvider } from './mockProvider'

const mode = import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'mock'

/** Selected once at startup from VITE_DATA_MODE. Components never import providers directly. */
export const dataProvider: DataProvider = mode === 'api' ? apiProvider : mockProvider
export const isMockMode = dataProvider.mode === 'mock'
