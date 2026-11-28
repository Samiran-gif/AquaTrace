import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  fetchRealWaterInfrastructure,
  requestBrowserLocation,
  reverseGeocodeLocation,
  searchLocations,
  type GeocodePlace,
  type GeolocationStatus,
} from '../services/geoService'

export interface ActiveLocation {
  lat: number
  lon: number
  label: string
  city?: string
  locality?: string
  postcode?: string
  accuracyM?: number
  isUserLocation: boolean
}

export function useGeoTwin() {
  const [geoStatus, setGeoStatus] = useState<GeolocationStatus>('idle')
  const [geoMessage, setGeoMessage] = useState<string | null>(null)
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number; accuracyM?: number } | null>(null)
  const [activeLocation, setActiveLocation] = useState<ActiveLocation | null>(null)
  const [infraReady, setInfraReady] = useState(false)
  const [searchResults, setSearchResults] = useState<GeocodePlace[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const detectingRef = useRef(false)
  const revGeoAbortRef = useRef<AbortController | null>(null)

  const detectLocation = useCallback(async () => {
    if (detectingRef.current) return
    detectingRef.current = true
    setGeoStatus('requesting')
    setGeoMessage(null)

    try {
      const res = await requestBrowserLocation()
      setGeoStatus(res.status)

      if (res.status !== 'granted' || res.lat === undefined || res.lon === undefined) {
        setGeoMessage(res.message ?? 'Location unavailable. Use manual location search.')
        return
      }

      const lat = res.lat
      const lon = res.lon
      setUserCoords({ lat, lon, accuracyM: res.accuracyM })
      // Immediately center map and show coordinates without waiting for reverse geocoding.
      setActiveLocation({
        lat,
        lon,
        label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        accuracyM: res.accuracyM,
        isUserLocation: true,
      })

      // Run reverse geocoding separately and asynchronously with abort support.
      revGeoAbortRef.current?.abort()
      const controller = new AbortController()
      revGeoAbortRef.current = controller
      void reverseGeocodeLocation(lat, lon, controller.signal).then((place) => {
        if (!place || controller.signal.aborted) return
        setActiveLocation((prev) =>
          prev && prev.isUserLocation
            ? {
                ...prev,
                label: place.displayName,
                city: place.city,
                locality: place.locality,
                postcode: place.postcode,
              }
            : prev,
        )
      })
    } finally {
      detectingRef.current = false
    }
  }, [])

  // Request browser geolocation once on mount; never fabricate coordinates if denied.
  useEffect(() => {
    void detectLocation()
    return () => {
      revGeoAbortRef.current?.abort()
    }
  }, [detectLocation])

  // Defer heavy Overpass infrastructure load until ~900ms after location stabilizes (after map flyTo).
  useEffect(() => {
    if (!activeLocation) {
      setInfraReady(false)
      return
    }
    setInfraReady(false)
    const timer = window.setTimeout(() => setInfraReady(true), 900)
    return () => window.clearTimeout(timer)
  }, [activeLocation?.lat, activeLocation?.lon])

  const runLocationSearch = useCallback(async (query: string) => {
    const clean = query.trim()
    if (clean.length < 2) {
      setSearchResults([])
      setSearchError(null)
      return
    }
    setSearching(true)
    setSearchError(null)
    try {
      const results = await searchLocations(clean)
      setSearchResults(results)
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Location search unavailable.')
      setSearchResults([])
    } finally {
      setSearching(false)
    }
  }, [])

  const selectSearchedPlace = useCallback((place: GeocodePlace) => {
    setActiveLocation({
      lat: place.lat,
      lon: place.lon,
      label: place.displayName,
      city: place.city,
      locality: place.locality,
      postcode: place.postcode,
      isUserLocation: false,
    })
    setSearchResults([])
  }, [])

  const recenterToUser = useCallback(() => {
    if (!userCoords) {
      void detectLocation()
      return
    }
    setActiveLocation((prev) => ({
      lat: userCoords.lat,
      lon: userCoords.lon,
      label: prev?.isUserLocation ? prev.label : `${userCoords.lat.toFixed(4)}, ${userCoords.lon.toFixed(4)}`,
      city: prev?.isUserLocation ? prev.city : undefined,
      locality: prev?.isUserLocation ? prev.locality : undefined,
      postcode: prev?.isUserLocation ? prev.postcode : undefined,
      accuracyM: userCoords.accuracyM,
      isUserLocation: true,
    }))
  }, [userCoords, detectLocation])

  // Real-world OSM water infrastructure around activeLocation; cached 5m and NEVER polled every 4s.
  const realInfrastructure = useQuery({
    queryKey: [
      'geo-real-infra',
      activeLocation ? activeLocation.lat.toFixed(2) : null,
      activeLocation ? activeLocation.lon.toFixed(2) : null,
    ],
    queryFn: ({ signal }) => {
      if (!activeLocation) throw new Error('No active location')
      return fetchRealWaterInfrastructure(activeLocation.lat, activeLocation.lon, 4000, signal)
    },
    enabled: Boolean(activeLocation) && infraReady,
    staleTime: 5 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  })

  return {
    geoStatus,
    geoMessage,
    userCoords,
    activeLocation,
    detectLocation,
    recenterToUser,
    runLocationSearch,
    selectSearchedPlace,
    searchResults,
    searching,
    searchError,
    realInfrastructure,
  }
}
