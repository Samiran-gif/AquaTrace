import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  QualityBadge,
  StatusBadge,
  formatUtc,
} from "../components/ui/States";

export function SensorsPage() {
  const [zoneFilter, setZoneFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [selectedSensorId, setSelectedSensorId] = useState<string>("");
  const [qualityFilter, setQualityFilter] = useState("");

  const zonesQ = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones() });
  const sensorsQ = useQuery({
    queryKey: ["sensors", zoneFilter, typeFilter],
    queryFn: () =>
      api.listSensors({
        zone_id: zoneFilter || undefined,
        sensor_type: typeFilter || undefined,
      }),
  });

  const sensors = sensorsQ.data?.items ?? [];

  useEffect(() => {
    if (sensors.length > 0 && !sensors.some((s) => s.sensor_id === selectedSensorId)) {
      setSelectedSensorId(sensors[0].sensor_id);
    }
  }, [sensors, selectedSensorId]);

  const sensorDetailQ = useQuery({
    queryKey: ["sensor", selectedSensorId],
    queryFn: () => api.getSensor(selectedSensorId),
    enabled: Boolean(selectedSensorId),
  });

  const readingsQ = useQuery({
    queryKey: ["sensor", selectedSensorId, "readings", qualityFilter],
    queryFn: () =>
      api.getSensorReadings(selectedSensorId, {
        quality: qualityFilter || undefined,
        sort: "desc",
        limit: 120,
      }),
    enabled: Boolean(selectedSensorId),
  });

  const latestZoneQ = useQuery({
    queryKey: ["zone-latest", zoneFilter || "ZN-01", typeFilter],
    queryFn: () =>
      api.getLatestZoneReadings(zoneFilter || "ZN-01", {
        sensor_type: typeFilter || undefined,
      }),
  });

  if (sensorsQ.isLoading || zonesQ.isLoading) {
    return <LoadingState label="Loading sensor directory..." />;
  }
  if (sensorsQ.isError) return <ErrorState error={sensorsQ.error} onRetry={sensorsQ.refetch} />;
  if (zonesQ.isError) return <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />;

  const chartData = [...(readingsQ.data?.items ?? [])]
    .reverse()
    .map((r) => ({
      time: r.timestamp.slice(11, 16),
      timestamp: r.timestamp,
      value: r.value,
      quality: r.quality,
    }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Sensors & Telemetry</h2>
          <p className="text-xs text-slate-500">
            15-minute simulated pressure (kPa) and flow (L/s) telemetry across network assets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter sensors by zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All zones</option>
            {(zonesQ.data?.items ?? []).map((z) => (
              <option key={z.id} value={z.id}>
                {z.id}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter sensors by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All types</option>
            <option value="pressure">Pressure</option>
            <option value="flow">Flow</option>
          </select>
        </div>
      </div>

      {sensors.length === 0 ? (
        <EmptyState title="No sensors match the active filters" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Sensor Directory */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700">
              Sensor Directory ({sensors.length})
            </div>
            <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100">
              {sensors.map((s) => {
                const active = s.sensor_id === selectedSensorId;
                return (
                  <button
                    key={s.sensor_id}
                    type="button"
                    onClick={() => setSelectedSensorId(s.sensor_id)}
                    className={`w-full px-4 py-2.5 text-left text-xs transition-colors ${
                      active ? "bg-sky-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-900">{s.sensor_id}</span>
                      <StatusBadge status={s.status} />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-slate-500">
                      <span>
                        {s.sensor_type} ({s.unit}) · {s.asset_id}
                      </span>
                      <span className="font-mono">{s.zone_id}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sensor Details + Chart */}
          <div className="lg:col-span-7 space-y-4">
            {sensorDetailQ.data && (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-base font-semibold text-slate-900">
                      {sensorDetailQ.data.sensor_id}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Attached to {sensorDetailQ.data.asset_type} {sensorDetailQ.data.asset_id} in{" "}
                      {sensorDetailQ.data.zone_id}
                    </p>
                  </div>
                  <StatusBadge status={sensorDetailQ.data.status} />
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3 rounded border border-slate-100 bg-slate-50 p-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">Model</dt>
                    <dd className="font-medium text-slate-800">
                      {sensorDetailQ.data.installation.model}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Installed On</dt>
                    <dd className="font-medium text-slate-800">
                      {sensorDetailQ.data.installation.installed_on}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Calibration Due</dt>
                    <dd className="font-medium text-slate-800">
                      {sensorDetailQ.data.installation.calibration_due}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800">
                  Recent Reading History ({readingsQ.data?.total ?? 0} matching)
                </h3>
                <select
                  aria-label="Filter readings by quality"
                  value={qualityFilter}
                  onChange={(e) => setQualityFilter(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">All qualities</option>
                  <option value="good">Good</option>
                  <option value="suspect">Suspect</option>
                  <option value="bad">Bad</option>
                  <option value="missing">Missing</option>
                </select>
              </div>

              {readingsQ.isLoading ? (
                <LoadingState label="Loading readings..." />
              ) : readingsQ.isError ? (
                <ErrorState error={readingsQ.error} onRetry={readingsQ.refetch} />
              ) : chartData.length === 0 ? (
                <EmptyState title="No readings match this quality filter" />
              ) : (
                <>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="time" tick={{ fontSize: 10, fill: "#475569" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="value"
                          name={sensorDetailQ.data?.unit ?? "Value"}
                          stroke="#0369a1"
                          strokeWidth={1.75}
                          dot={false}
                          connectNulls={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-4 max-h-52 overflow-y-auto border-t border-slate-200 pt-2">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-1.5 pr-3 font-medium">Timestamp</th>
                          <th className="py-1.5 pr-3 font-medium">Value</th>
                          <th className="py-1.5 font-medium">Quality</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(readingsQ.data?.items ?? []).slice(0, 25).map((r) => (
                          <tr key={r.reading_id}>
                            <td className="py-1.5 pr-3 font-mono text-slate-600">
                              {formatUtc(r.timestamp)}
                            </td>
                            <td className="py-1.5 pr-3 tabular-nums font-medium text-slate-900">
                              {r.value !== null ? `${r.value} ${r.unit}` : "null"}
                            </td>
                            <td className="py-1.5">
                              <QualityBadge quality={r.quality} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Latest Zone Readings */}
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-800">
          Latest Readings Snapshot — {zoneFilter || "ZN-01"}{" "}
          {latestZoneQ.data?.as_of ? `(${formatUtc(latestZoneQ.data.as_of)})` : ""}
        </h3>
        {latestZoneQ.isLoading ? (
          <LoadingState label="Loading latest zone readings..." />
        ) : latestZoneQ.isError ? (
          <ErrorState error={latestZoneQ.error} />
        ) : (latestZoneQ.data?.items ?? []).length === 0 ? (
          <EmptyState title="No latest readings available" />
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
            {latestZoneQ.data!.items.map((r) => (
              <div key={r.reading_id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-800">{r.sensor_id}</span>
                  <QualityBadge quality={r.quality} />
                </div>
                <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
                  {r.value !== null ? `${r.value} ${r.unit}` : "Missing"}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500">{r.asset_id}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
