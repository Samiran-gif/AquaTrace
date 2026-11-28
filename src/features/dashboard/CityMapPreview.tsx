import { useMemo } from 'react'
import { CityMap, DEFAULT_LAYERS, type MapData } from '../../components/maps/CityMap'
import { useAssets, useHotspots, useIncidents, usePipelines, useZones } from '../../hooks/useAquaData'
import { ErrorState, LoadingState, errorMessage } from '../../components/ui'
import { useSelection } from '../../store/zoneStore'

/** Compact non-interactive map preview used on the dashboard. */
export function CityMapPreview() {
  const zones = useZones()
  const pipelines = usePipelines()
  const assets = useAssets()
  const incidents = useIncidents()
  const hotspots = useHotspots()
  const selectedId = useSelection((state) => state.selectedId)
  const select = useSelection((state) => state.select)

  const data = useMemo<MapData | null>(() => {
    if (!zones.data || !pipelines.data || !assets.data || !incidents.data || !hotspots.data) return null
    return { zones: zones.data, pipelines: pipelines.data, assets: assets.data, incidents: incidents.data, hotspots: hotspots.data }
  }, [zones.data, pipelines.data, assets.data, incidents.data, hotspots.data])

  const failed = zones.error ?? pipelines.error ?? assets.error ?? incidents.error ?? hotspots.error
  if (failed) return <ErrorState message={errorMessage(failed)} />
  if (!data) return <LoadingState label="Loading map" />

  return <CityMap data={data} layers={DEFAULT_LAYERS} selectedId={selectedId} focusZoneId={null} onSelect={select} resetToken={0} interactive={false} className="h-[300px]" />
}
