import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleMarker, MapContainer, Polygon, Polyline, TileLayer, Tooltip as MapTooltip, useMap } from "react-leaflet";
import { api } from "../api/client";
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  LoadingState,
  PriorityBadge,
  StatusBadge,
} from "../components/ui/States";
import type { AssetStatus, MapFeature, PriorityCategory } from "../types/api";

const STATUS_COLORS: Record<AssetStatus, string> = {
  operational: "#059669",
  maintenance: "#d97706",
  degraded: "#ea580c",
  offline: "#dc2626",
};

const PRIORITY_COLORS: Record<PriorityCategory, string> = {
  critical: "#dc2626",
  high: "#ea580c",
  moderate: "#d97706",
  low: "#0284c7",
  insufficient_evidence: "#64748b",
};

function FitBbox({ bbox }: { bbox: [number, number, number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (!bbox) return;
    const [minLon, minLat, maxLon, maxLat] = bbox;
    map.fitBounds(
      [
        [minLat, minLon],
        [maxLat, maxLon],
      ],
      { padding: [24, 24] },
    );
  }, [bbox, map]);
  return null;
}

export function NetworkMapPage() {
  const [zoneFilter, setZoneFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [colorBy, setColorBy] = useState<"status" | "priority">("status");
  const [selected, setSelected] = useState<MapFeature | null>(null);
  const [tileError, setTileError] = useState(false);

  const zonesQ = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones() });
  const mapQ = useQuery({
    queryKey: ["network", "map", zoneFilter, statusFilter],
    queryFn: () =>
      api.getMap({
        zone_id: zoneFilter || undefined,
        status: statusFilter || undefined,
      }),
  });
  const prioritiesQ = useQuery({
    queryKey: ["priorities", "all-for-map"],
    queryFn: () => api.listPriorities({ limit: 500 }),
  });

  const selectedAssetId =
    selected && selected.properties.kind !== "zone" ? selected.id : null;
  const assetPriorityQ = useQuery({
    queryKey: ["priority", selectedAssetId],
    queryFn: () => api.getPriority(selectedAssetId!),
    enabled: Boolean(selectedAssetId),
  });

  const priorityByAsset = useMemo(() => {
    const m = new Map<string, { category: PriorityCategory; score: number | null }>();
    for (const item of prioritiesQ.data?.items ?? []) {
      m.set(item.asset_id, { category: item.priority_category, score: item.priority_score });
    }
    return m;
  }, [prioritiesQ.data]);

  if (mapQ.isLoading || zonesQ.isLoading) {
    return <LoadingState label="Loading simulated network GeoJSON..." />;
  }
  if (mapQ.isError) return <ErrorState error={mapQ.error} onRetry={mapQ.refetch} />;
  if (zonesQ.isError) return <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />;

  const mapData = mapQ.data;
  const zonesList = zonesQ.data?.items ?? [];

  if (!mapData) return <EmptyState title="No map data available" />;

  const zoneFeatures = mapData.features.filter((f) => f.properties.kind === "zone");
  const pipeFeatures = mapData.features.filter((f) => f.properties.kind === "pipeline");
  const nodeFeatures = mapData.features.filter((f) => f.properties.kind === "node");

  const assetColor = (id: string, status: AssetStatus) => {
    if (colorBy === "priority") {
      const p = priorityByAsset.get(id);
      if (p) return PRIORITY_COLORS[p.category];
    }
    return STATUS_COLORS[status] ?? "#0284c7";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Network Map</h2>
          <p className="text-xs text-slate-500">{mapData.disclaimer}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter by zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All zones</option>
            {zonesList.map((z) => (
              <option key={z.id} value={z.id}>
                {z.id} — {z.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All statuses</option>
            <option value="operational">Operational</option>
            <option value="maintenance">Maintenance</option>
            <option value="degraded">Degraded</option>
            <option value="offline">Offline</option>
          </select>

          <select
            aria-label="Color assets by"
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value as "status" | "priority")}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="status">Color by Status</option>
            <option value="priority">Color by Priority</option>
          </select>
        </div>
      </div>

      {/* Counts + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs">
        <div className="flex items-center gap-4 font-medium text-slate-700">
          <span>Zones: {mapData.counts.zones}</span>
          <span>Pipelines: {mapData.counts.pipelines}</span>
          <span>Nodes: {mapData.counts.nodes}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          {colorBy === "priority" && prioritiesQ.isLoading && (
            <span className="text-sky-700">Loading priority colors…</span>
          )}
          {colorBy === "priority" && prioritiesQ.isError && (
            <button
              type="button"
              onClick={() => prioritiesQ.refetch()}
              className="text-amber-700 underline hover:text-amber-900"
            >
              Priority colors unavailable (retry)
            </button>
          )}
          {Object.entries(colorBy === "status" ? STATUS_COLORS : PRIORITY_COLORS).map(
            ([label, color]) => (
              <span key={label} className="inline-flex items-center gap-1.5 capitalize">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                {label.replace("_", " ")}
              </span>
            ),
          )}
        </div>
      </div>

      {tileError && (
        <div className="rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
          Base map tiles are unavailable offline; simulated GeoJSON layers remain interactive.
        </div>
      )}

      {mapData.features.length === 0 ? (
        <EmptyState title="No network features match the current filters" />
      ) : (
        <div className="h-[540px] w-full overflow-hidden rounded-lg border border-slate-200 bg-white">
          <MapContainer
            center={[0, 0]}
            zoom={13}
            scrollWheelZoom
            className="h-full w-full"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              eventHandlers={{ tileerror: () => setTileError(true) }}
            />
            <FitBbox bbox={mapData.bbox} />

            {zoneFeatures.map((f) => {
              const rings = f.geometry.coordinates as number[][][];
              const positions = rings.map((ring) =>
                ring.map(([lon, lat]) => [lat, lon] as [number, number]),
              );
              return (
                <Polygon
                  key={f.id}
                  positions={positions}
                  pathOptions={{
                    color: "#0284c7",
                    weight: 1.5,
                    fillColor: "#bae6fd",
                    fillOpacity: 0.2,
                  }}
                  eventHandlers={{ click: () => setSelected(f) }}
                >
                  <MapTooltip sticky>
                    {f.id} ({f.properties.name}) — {f.properties.status}
                  </MapTooltip>
                </Polygon>
              );
            })}

            {pipeFeatures.map((f) => {
              const coords = f.geometry.coordinates as [number, number][];
              const positions = coords.map(([lon, lat]) => [lat, lon] as [number, number]);
              return (
                <Polyline
                  key={f.id}
                  positions={positions}
                  pathOptions={{
                    color: assetColor(f.id, f.properties.status),
                    weight: 4,
                    opacity: 0.9,
                  }}
                  eventHandlers={{ click: () => setSelected(f) }}
                >
                  <MapTooltip sticky>
                    {f.id} ({f.properties.material}, {f.properties.diameter_mm}mm)
                  </MapTooltip>
                </Polyline>
              );
            })}

            {nodeFeatures.map((f) => {
              const [lon, lat] = f.geometry.coordinates as [number, number];
              return (
                <CircleMarker
                  key={f.id}
                  center={[lat, lon]}
                  radius={7}
                  pathOptions={{
                    color: "#0f172a",
                    weight: 1.5,
                    fillColor: assetColor(f.id, f.properties.status),
                    fillOpacity: 1,
                  }}
                  eventHandlers={{ click: () => setSelected(f) }}
                >
                  <MapTooltip>
                    {f.id} ({f.properties.node_type}) — {f.properties.status}
                  </MapTooltip>
                </CircleMarker>
              );
            })}
          </MapContainer>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.id} (${selected.properties.kind})` : ""}
        subtitle={selected ? `Zone ${selected.properties.zone_id} · Simulated Geometry` : ""}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-500">Status:</span>
              <StatusBadge status={selected.properties.status} />
            </div>

            {selected.properties.kind === "zone" && (
              <dl className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div>
                  <dt className="text-slate-500">Name</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.name}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Length</dt>
                  <dd className="font-medium text-slate-900">
                    {selected.properties.total_length_m?.toFixed(1)} m
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Nodes</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.node_count}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Pipelines</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.pipeline_count}</dd>
                </div>
              </dl>
            )}

            {selected.properties.kind === "pipeline" && (
              <dl className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div>
                  <dt className="text-slate-500">Endpoints</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {selected.properties.from_node_id} → {selected.properties.to_node_id}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Material</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.material}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Diameter / Length</dt>
                  <dd className="font-medium text-slate-900">
                    {selected.properties.diameter_mm} mm · {selected.properties.length_m?.toFixed(1)} m
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Installed</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.installation_year}</dd>
                </div>
              </dl>
            )}

            {selected.properties.kind === "node" && (
              <dl className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div>
                  <dt className="text-slate-500">Node Type</dt>
                  <dd className="font-medium capitalize text-slate-900">{selected.properties.node_type}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Elevation</dt>
                  <dd className="font-medium text-slate-900">{selected.properties.elevation_m} m</dd>
                </div>
              </dl>
            )}

            {selectedAssetId && (
              <div className="space-y-2 rounded-md border border-slate-200 p-3">
                <h4 className="font-semibold text-slate-800">Triage Priority Context</h4>
                {assetPriorityQ.isLoading && <p className="text-slate-500">Loading priority details…</p>}
                {assetPriorityQ.isError && <ErrorState error={assetPriorityQ.error} />}
                {assetPriorityQ.data && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <PriorityBadge category={assetPriorityQ.data.priority_category} />
                      <span className="font-mono font-semibold text-slate-900">
                        Score: {assetPriorityQ.data.priority_score ?? "N/A"}
                      </span>
                    </div>
                    <p className="text-slate-600">{assetPriorityQ.data.evidence_summary}</p>
                    <p className="text-slate-700">{assetPriorityQ.data.recommended_action}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
