import { Activity, AlertTriangle, CloudRain, Droplets, Gauge, Layers, ShieldCheck, Wrench } from 'lucide-react'
import type { StorySectionData } from './landingData'

interface StoryVisualProps {
  variant: StorySectionData['visualVariant']
}

export function StoryVisual({ variant }: StoryVisualProps) {
  switch (variant) {
    case 'challenge':
      return (
        <div className="relative overflow-hidden rounded-2xl border border-[#69C6C3]/20 bg-[#142D30]/80 p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] tracking-widest text-[#A3B4AF] uppercase">
            <span>Subsurface Blind Spots</span>
            <span className="rounded border border-[#d69a3b]/40 bg-[#d69a3b]/15 px-2 py-0.5 text-[#f0c272]">Sample Scenario</span>
          </div>
          <svg viewBox="0 0 420 230" className="w-full" aria-hidden="true">
            <defs>
              <linearGradient id="lt-pipe-fade" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#258A91" stopOpacity="0.25" />
                <stop offset="50%" stopColor="#69C6C3" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#d45b50" stopOpacity="0.9" />
              </linearGradient>
            </defs>
            <g data-parallax>
              <path d="M20 70 H170 L215 115 H395" fill="none" stroke="url(#lt-pipe-fade)" strokeWidth="4" strokeLinecap="round" />
              <path d="M20 155 H140 L185 115" fill="none" stroke="#258A91" strokeOpacity="0.45" strokeWidth="3" strokeDasharray="6 6" />
              <path d="M250 115 L295 170 H395" fill="none" stroke="#69C6C3" strokeOpacity="0.4" strokeWidth="3" />
            </g>
            <circle cx="215" cy="115" r="24" fill="#d45b50" fillOpacity="0.18" className="lt-animate-ring" />
            <circle cx="215" cy="115" r="7" fill="#d45b50" />
            <circle cx="170" cy="70" r="5" fill="#69C6C3" />
            <circle cx="295" cy="170" r="5" fill="#69C6C3" />
          </svg>
          <div className="mt-4 grid grid-cols-2 gap-3 text-[12px]">
            <div className="rounded-lg border border-white/10 bg-[#0B1719]/70 p-3">
              <p className="text-[#A3B4AF]">Unobserved drop</p>
              <p className="mt-1 font-semibold text-[#F5F8F6]">Delayed field discovery</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#0B1719]/70 p-3">
              <p className="text-[#A3B4AF]">Fragmented logs</p>
              <p className="mt-1 font-semibold text-[#F5F8F6]">Siloed zone context</p>
            </div>
          </div>
        </div>
      )

    case 'network':
      return (
        <div className="relative overflow-hidden rounded-2xl border border-[#69C6C3]/20 bg-[#142D30]/80 p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] tracking-widest text-[#A3B4AF] uppercase">
            <span>Geospatial Network Twin</span>
            <span className="flex items-center gap-1.5 text-[#69C6C3]">
              <Layers className="size-3.5" aria-hidden /> 5 Asset Layers
            </span>
          </div>
          <svg viewBox="0 0 420 230" className="w-full" aria-hidden="true">
            <g data-parallax>
              <polygon points="35,45 205,30 225,135 50,155" fill="#258A91" fillOpacity="0.12" stroke="#69C6C3" strokeOpacity="0.35" strokeWidth="1.5" />
              <polygon points="225,40 385,55 375,180 230,155" fill="#1E4143" fillOpacity="0.4" stroke="#69C6C3" strokeOpacity="0.35" strokeWidth="1.5" />
              <path d="M55 95 L140 85 L225 105 L325 90 L365 135" fill="none" stroke="#69C6C3" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M140 85 L155 170 L285 175" fill="none" stroke="#258A91" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            {[
              { x: 55, y: 95, c: '#26966d' },
              { x: 140, y: 85, c: '#69C6C3' },
              { x: 225, y: 105, c: '#d69a3b' },
              { x: 325, y: 90, c: '#69C6C3' },
              { x: 155, y: 170, c: '#26966d' },
            ].map((node, i) => (
              <g key={i}>
                <circle cx={node.x} cy={node.y} r="9" fill={node.c} fillOpacity="0.22" />
                <circle cx={node.x} cy={node.y} r="4.5" fill={node.c} />
              </g>
            ))}
          </svg>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-[#A3B4AF]">
            {['Junctions', 'Isolation Valves', 'Pump Stations', 'Reservoirs', 'Flow Sensors'].map((tag) => (
              <span key={tag} className="rounded-full border border-[#69C6C3]/25 bg-[#0B1719]/60 px-3 py-1 text-[#F5F8F6]">
                {tag}
              </span>
            ))}
          </div>
        </div>
      )

    case 'detection':
      return (
        <div className="relative overflow-hidden rounded-2xl border border-[#69C6C3]/20 bg-[#142D30]/80 p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] tracking-widest text-[#A3B4AF] uppercase">
            <span>Early Anomaly Detection</span>
            <span className="flex items-center gap-1.5 text-[#f0c272]">
              <AlertTriangle className="size-3.5" aria-hidden /> Pressure Drop Signal
            </span>
          </div>
          <svg viewBox="0 0 420 200" className="w-full" aria-hidden="true">
            <g data-parallax>
              <path d="M20 75 Q95 70 165 78 T285 135 T400 142" fill="none" stroke="#69C6C3" strokeWidth="3" />
              <path d="M20 120 Q110 118 190 122 T310 92 T400 88" fill="none" stroke="#d45b50" strokeWidth="2.5" strokeDasharray="5 5" />
            </g>
            <line x1="230" y1="25" x2="230" y2="180" stroke="#69C6C3" strokeOpacity="0.25" strokeDasharray="4 4" />
            <circle cx="230" cy="108" r="6" fill="#d45b50" />
          </svg>
          <div className="mt-4 flex items-center justify-between rounded-lg border border-[#d45b50]/35 bg-[#d45b50]/10 px-4 py-3 text-[12px]">
            <div className="flex items-center gap-2.5">
              <Activity className="size-4 text-[#f28b82]" aria-hidden />
              <div>
                <p className="font-medium text-[#F5F8F6]">Corridor deviation flagged</p>
                <p className="text-[#A3B4AF]">Linked directly to incident triage</p>
              </div>
            </div>
            <span className="rounded border border-[#69C6C3]/30 px-2 py-0.5 text-[11px] text-[#69C6C3]">Verify on site</span>
          </div>
        </div>
      )

    case 'management':
      return (
        <div className="relative overflow-hidden rounded-2xl border border-[#69C6C3]/20 bg-[#142D30]/80 p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] tracking-widest text-[#A3B4AF] uppercase">
            <span>Citywide Operational Balance</span>
            <span className="text-[#69C6C3]">3 Intelligence Pillars</span>
          </div>
          <div className="grid gap-3" data-parallax>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B1719]/70 p-4">
              <Gauge className="mt-0.5 size-5 shrink-0 text-[#69C6C3]" aria-hidden />
              <div>
                <p className="font-medium text-[#F5F8F6]">Supply Reliability</p>
                <p className="mt-0.5 text-[12px] text-[#A3B4AF]">Zone-by-zone MLD supply versus demand and shortfall outlook.</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B1719]/70 p-4">
              <Droplets className="mt-0.5 size-5 shrink-0 text-[#258A91]" aria-hidden />
              <div>
                <p className="font-medium text-[#F5F8F6]">Building Wastage</p>
                <p className="mt-0.5 text-[12px] text-[#A3B4AF]">14-day consumption baselines flagging unusual spikes early.</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B1719]/70 p-4">
              <CloudRain className="mt-0.5 size-5 shrink-0 text-[#468db5]" aria-hidden />
              <div>
                <p className="font-medium text-[#F5F8F6]">Waterlogging Monitoring</p>
                <p className="mt-0.5 text-[12px] text-[#A3B4AF]">Rainfall trends, drainage overflow markers, and hotspot risk.</p>
              </div>
            </div>
          </div>
        </div>
      )

    case 'unified':
      return (
        <div className="relative overflow-hidden rounded-2xl border border-[#69C6C3]/25 bg-gradient-to-br from-[#142D30] to-[#0B1719] p-6 shadow-2xl">
          <div className="mb-4 flex items-center justify-between text-[11px] tracking-widest text-[#A3B4AF] uppercase">
            <span>Unified Control Loop</span>
            <span className="flex items-center gap-1.5 text-[#69C6C3]">
              <ShieldCheck className="size-3.5" aria-hidden /> End-to-End Traceability
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3" data-parallax>
            {[
              { icon: Layers, title: 'GIS Network', desc: 'MapLibre topology & layers' },
              { icon: Activity, title: 'Diagnostics', desc: 'Flow & pressure telemetry' },
              { icon: AlertTriangle, title: 'Incidents', desc: 'Structured triage & history' },
              { icon: Wrench, title: 'Maintenance', desc: 'Dispatch & verified repair' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-xl border border-[#69C6C3]/15 bg-[#0B1719]/75 p-4">
                <Icon className="size-4 text-[#69C6C3]" aria-hidden />
                <p className="mt-2 font-medium text-[#F5F8F6]">{title}</p>
                <p className="mt-0.5 text-[11px] text-[#A3B4AF]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      )
  }
}
