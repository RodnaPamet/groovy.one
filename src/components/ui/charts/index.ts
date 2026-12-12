/** Shared charts and neutral host wrappers. */
export * from '@inflect/ui/components/ui/charts';

export * from './funnel-chart';

// ─── Roadmap-16 — ChartFrame wrapper ────────────────────────────────
//
// Responsive container + state-driven branch rendering. Every R16
// chart consumer mounts inside `<ChartFrame>` so loading / empty /
// error states share the same vocabulary across charts.

export { ChartFrame } from './chart-frame';

// ─── Roadmap-16 — LineChart primitive ───────────────────────────────
//
// Smooth single-series line + area-under-line gradient + on-mount
// path draw. Phase 3 of R16.

export { LineChart } from './line-chart';

// ─── Roadmap-16 — RadarChart primitive ──────────────────────────────
//
// Multi-axis radar chart with gradient polygon fill. Phase 4 of R16.

export { RadarChart } from './radar-chart';

export type { RadarAxisDatum } from './radar-chart';

// ─── Roadmap-16 — GanttChart primitive ──────────────────────────────
//
// Horizontal Gantt with gradient bars + dependency arrows. Phase 5.

export { GanttChart } from './gantt-chart';

export type { GanttRow } from './gantt-chart';
