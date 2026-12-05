"use client";

import { useState } from "react";
import type { WeekStat } from "@/lib/data/staff";

const SERIES = "#257de0"; // categorical slot 1 (validated reference palette)
const GRID = "#e4e4e7";

type Point = { key: string; label: string; value: number | null; details: string[] };

const weekLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** Single-series column chart with a hover/focus tooltip. Empty weeks show no bar. */
function ColumnChart({ points, max, ticks, format, title }: { points: Point[]; max: number; ticks: number[]; format: (v: number) => string; title: string }) {
  const [hover, setHover] = useState<number>();
  const W = 560;
  const H = 180;
  const pad = { top: 18, right: 8, bottom: 26, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const band = plotW / points.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => pad.top + plotH - (Math.min(v, max) / max) * plotH;
  const last = points.findLastIndex((p) => p.value != null);
  const active = hover != null ? points[hover] : undefined;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title} onPointerLeave={() => setHover(undefined)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-subtle text-[10px] tabular-nums">{format(t)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const cx = pad.left + band * i + band / 2;
          const v = p.value;
          const top = v != null ? y(v) : 0;
          const h = v != null ? pad.top + plotH - top : 0;
          const r = Math.min(4, h);
          return (
            <g key={p.key}>
              {v != null && h > 0 ? (
                <path
                  d={`M${cx - barW / 2},${pad.top + plotH} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${cx + barW / 2 - r} Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${pad.top + plotH} Z`}
                  fill={SERIES}
                  opacity={hover == null || hover === i ? 1 : 0.45}
                />
              ) : null}
              {i === last && v != null ? (
                <text x={cx} y={top - 6} textAnchor="middle" className="fill-ink text-[11px] font-medium tabular-nums">{format(v)}</text>
              ) : null}
              <text x={cx} y={H - 8} textAnchor="middle" className="fill-ink-subtle text-[10px]">{p.label}</text>
              <rect
                x={pad.left + band * i}
                y={pad.top}
                width={band}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                aria-label={`${p.label}: ${v == null ? "no data" : format(v)}. ${p.details.join(". ")}`}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(undefined)}
                className="outline-none focus-visible:stroke-brand-600"
              />
            </g>
          );
        })}
        <line x1={pad.left} x2={W - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#d4d4d8" strokeWidth={1} />
      </svg>
      {active && hover != null ? (
        <div
          className="pointer-events-none absolute top-0 z-10 w-48 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
          style={{ left: `clamp(0px, calc(${((pad.left + band * hover + band / 2) / W) * 100}% - 6rem), calc(100% - 12rem))` }}
        >
          <p className="font-semibold text-ink">Week of {active.label}</p>
          <p className="mt-1 flex items-center gap-2 text-ink">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES }} aria-hidden />
            <strong className="tabular-nums">{active.value == null ? "No data" : format(active.value)}</strong>
          </p>
          {active.details.map((d) => <p key={d} className="text-ink-muted">{d}</p>)}
        </div>
      ) : null}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-xs text-ink-subtle">{label}</p>
      <p className="text-xl font-semibold tabular-nums text-ink">{value}</p>
      {hint ? <p className="text-xs text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export function TaskPerformanceChart({ weeks }: { weeks: WeekStat[] }) {
  const total = weeks.reduce((a, w) => a + w.tasks_completed, 0);
  const onTime = weeks.reduce((a, w) => a + w.on_time_tasks, 0);
  const rating = avg(weeks.map((w) => w.avg_task_rating));
  const max = Math.max(4, ...weeks.map((w) => w.tasks_completed));
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * 4;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Tile label="Tasks completed" value={String(total)} hint={`last ${weeks.length} weeks`} />
        <Tile label="On time" value={total ? `${Math.round((onTime / total) * 100)}%` : "—"} hint="finished by the due date" />
        <Tile label="Average rating" value={rating == null ? "—" : `${rating.toFixed(1)} / 5`} hint="from seniors" />
      </div>
      <ColumnChart
        title="Tasks completed per week"
        max={top}
        ticks={[0, step, step * 2, step * 3, top]}
        format={(v) => String(Math.round(v))}
        points={weeks.map((w) => ({
          key: w.week_start,
          label: weekLabel(w.week_start),
          value: w.tasks_completed,
          details: [`${w.on_time_tasks} on time`, w.avg_task_rating == null ? "Not rated yet" : `Rating ${w.avg_task_rating.toFixed(1)} / 5`],
        }))}
      />
      <DataTable
        head={["Week", "Completed", "On time", "Avg rating"]}
        rows={weeks.map((w) => [weekLabel(w.week_start), w.tasks_completed, w.on_time_tasks, w.avg_task_rating?.toFixed(1) ?? "—"])}
      />
    </div>
  );
}

export function PunctualityChart({ weeks }: { weeks: WeekStat[] }) {
  const present = weeks.reduce((a, w) => a + w.days_present, 0);
  const onTime = weeks.reduce((a, w) => a + w.days_on_time, 0);
  const behaviour = avg(weeks.map((w) => w.avg_behaviour));
  const late = weeks.reduce((a, w) => a + w.late_minutes, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Tile label="Punctuality" value={present ? `${Math.round((onTime / present) * 100)}%` : "—"} hint={`${onTime} of ${present} days on time`} />
        <Tile label="Behaviour" value={behaviour == null ? "—" : `${behaviour.toFixed(1)} / 5`} hint="senior's daily rating" />
        <Tile label="Late in total" value={late ? `${late} min` : "0 min"} hint={`last ${weeks.length} weeks`} />
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-ink-muted">Days on time (%)</p>
        <ColumnChart
          title="Share of days checked in on time, per week"
          max={100}
          ticks={[0, 50, 100]}
          format={(v) => `${Math.round(v)}%`}
          points={weeks.map((w) => ({
            key: w.week_start,
            label: weekLabel(w.week_start),
            value: w.days_present ? (w.days_on_time / w.days_present) * 100 : null,
            details: [`${w.days_present} days present`, `${w.days_on_time} on time`, `${w.late_minutes} min late in total`],
          }))}
        />
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-ink-muted">Behaviour rating (1 to 5)</p>
        <ColumnChart
          title="Average behaviour rating per week"
          max={5}
          ticks={[0, 1, 2, 3, 4, 5]}
          format={(v) => v.toFixed(1)}
          points={weeks.map((w) => ({
            key: w.week_start,
            label: weekLabel(w.week_start),
            value: w.avg_behaviour,
            details: [w.avg_behaviour == null ? "No rated days" : `${w.days_present} days present`],
          }))}
        />
      </div>
      <DataTable
        head={["Week", "Days present", "On time", "Late (min)", "Behaviour"]}
        rows={weeks.map((w) => [weekLabel(w.week_start), w.days_present, w.days_on_time, w.late_minutes, w.avg_behaviour?.toFixed(1) ?? "—"])}
      />
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">Show as table</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-ink-subtle">
            <tr>{head.map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line text-ink">
            {rows.map((r) => (
              <tr key={String(r[0])}>{r.map((c, i) => <td key={i} className="py-1 pr-3 tabular-nums">{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
