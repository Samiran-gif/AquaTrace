# AquaTrace Development Progress

Status legend: DONE (implemented and build-verified), PARTIAL, PENDING, BLOCKED.

## Environment notes

- Project location: `C:\Users\asus\OneDrive\Documents\Desktop\AquaTrace` (separate from the Acadova study app, which is untouched).
- Windows Application Control blocks native `.node` binaries inside `node_modules`. Vite 8 (rolldown) and Vite 7 (rollup) both fail to load natively.
- Workaround: `vite.config.ts` aliases `rollup` to `@rollup/wasm-node` when `AQUATRACE_ROLLUP_WASM=1` is set. Build with:
  `$env:AQUATRACE_ROLLUP_WASM="1"; npx vite build`
- Vite was downgraded to 7.x for the same reason. Revisit when the policy allows native binaries.
- `npx tsc -b` (type check) passes without the workaround.

## Phase status

| Phase | Status | Notes |
|---|---|---|
| 1. Inspection and foundation | DONE | Existing Acadova repo inspected; AquaTrace scaffolded as a new project. |
| 2. Design system and layout | DONE | Palette, Inter font, AppShell with sidebar, header, zone filter, mobile drawer, global search, notifications. |
| 3. Dashboard | DONE | Overview tiles, map preview, recent incidents, zone overview, intelligence summary, maintenance overview. |
| 4. City Network and MapLibre | DONE | Map, layers, legend, search, zone focus & feature filtering, asset/status filters, reset view, selection details, fullscreen toggle. |
| 5. Pipeline Intelligence | DONE | KPIs, charts, filterable table, details, related anomalies and incidents. Trend charts are generated from stored values and labeled mock. |
| 6. Building Wastage | DONE | Searchable, zone-filterable table, 14-day daily consumption chart vs average, potential wastage labels, related incidents. |
| 7. Supply Reliability | DONE | Demand vs supply chart, shortage risk distribution, zone supply detail table, 24h predicted shortfall (labeled mock). |
| 8. Waterlogging | DONE | Rainfall chart (mock), hotspots by risk pie chart, hotspot table, linked waterlogging/drainage incidents. |
| 9. Incident Management | DONE | List, search, filters, sort, detail drawer, status workflow, creation form with Zod validation. Mock mode only. |
| 10. Maintenance | DONE | Tasks table, active/completed tabs, workflow actions, notes, repair outcome, creation dialog. Mock mode only. |
| 11. Analytics | DONE | Date range & zone filters, KPIs, and 7 cross-module charts derived from shared query data. |
| 12. Backend integration prep | DONE | `DataProvider` interface, mock and API providers, `VITE_DATA_MODE` switch, `BACKEND_API_CONTRACT.md`, Zod response validation in `src/services/schemas.ts`. API provider awaits live server for end-to-end test. |
| 13. Testing and polish | DONE | Settings page, Vite `manualChunks`, MapLibre worker URL fix, `/network` responsive 3-column layout, TypeScript/lint/production build, and Chrome DevTools verification across all 10 routes (1280x800 desktop & 390x844 mobile) with 0 console errors. |
| 14. Cinematic Landing (Phase 1) | DONE | Public landing experience at `/` (dashboard moved to `/dashboard`) with scoped dark-teal palette, hero section, GSAP ScrollTrigger storytelling (Sections A–E), desktop vertical-to-horizontal sequence + mobile touch/button fallback, sample-labeled animated counters, `prefers-reduced-motion` support, and Chrome DevTools verification. |

## Known notes

- Incident drawer and maintenance workflow mutate in-memory state in `mock` mode and reset on reload.
- Pipeline trend charts, rainfall, and supply predictions use prototype/mock data until the ML/telemetry backend is connected.
- API provider (`VITE_DATA_MODE=api`) is schema-validated with Zod but untested against a live backend server.
