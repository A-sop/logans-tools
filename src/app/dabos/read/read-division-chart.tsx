'use client';

import { useMemo, useState } from 'react';

import type { BoardChartPoint } from '@/lib/dabos/board-charts';
import {
  formatStatValue,
  READ_PALETTE,
  type ReadDivisionStatSeriesClient,
} from '@/app/dabos/read/read-live-types';
import { humanStatLabel, metricUnitFamily } from '@/app/dabos/read/read-metric-labels';

const COLORS = ['#73bf69', '#b7dbab', '#5794f2'] as const;

const MARGIN = { top: 12, right: 12, bottom: 40, left: 44 };
const PLOT_H = 120;
const LEGEND_H = 22;

function lineGeometry(
  points: BoardChartPoint[],
  width: number,
  height: number,
  min: number,
  max: number
): string | null {
  if (points.length < 2) return null;
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = height - MARGIN.top - MARGIN.bottom;
  const span = max - min || 1;
  const coords = points.map((p, i) => {
    const x = MARGIN.left + (i / (points.length - 1)) * innerW;
    const y = MARGIN.top + innerH - ((p.value - min) / span) * innerH;
    return `${x},${y}`;
  });
  return coords.join(' ');
}

function scaleFor(points: BoardChartPoint[]): { min: number; max: number } {
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return { min: min - 1, max: max + 1 };
  return { min, max };
}

function yTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const step = span / Math.max(count - 1, 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

function SinglePlot({
  seriesList,
  width,
  colorOffset,
}: {
  seriesList: ReadDivisionStatSeriesClient[];
  width: number;
  colorOffset: number;
}) {
  const height = MARGIN.top + PLOT_H + MARGIN.bottom;
  const allPoints = seriesList.flatMap((s) => s.chartPoints);
  const { min, max } = scaleFor(allPoints);
  const ticks = yTicks(min, max);
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = PLOT_H;
  const xLabels = seriesList[0]?.chartPoints ?? [];

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full min-w-[280px] max-w-3xl"
        role="img"
        aria-label="Division stat trend"
      >
        {ticks.map((t) => {
          const y = MARGIN.top + innerH - ((t - min) / (max - min || 1)) * innerH;
          return (
            <g key={t}>
              <line
                x1={MARGIN.left}
                y1={y}
                x2={width - MARGIN.right}
                y2={y}
                stroke="#2c3235"
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 6}
                y={y + 3}
                textAnchor="end"
                fill="#8e8e8e"
                fontSize={9}
              >
                {formatStatValue(t)}
              </text>
            </g>
          );
        })}
        {xLabels.map((p, i) => {
          const x =
            MARGIN.left +
            (i / Math.max(xLabels.length - 1, 1)) * (width - MARGIN.left - MARGIN.right);
          if (i % Math.ceil(xLabels.length / 5) !== 0 && i !== xLabels.length - 1) return null;
          return (
            <text
              key={`${p.week}-${i}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fill="#8e8e8e"
              fontSize={9}
            >
              {p.label}
            </text>
          );
        })}
        {seriesList.map((s, idx) => {
          const color = COLORS[(colorOffset + idx) % COLORS.length]!;
          const line = lineGeometry(s.chartPoints, width, height, min, max);
          return (
            <polyline
              key={s.metricKey}
              fill="none"
              stroke={color}
              strokeWidth={2}
              points={line ?? ''}
            />
          );
        })}
      </svg>
      <div
        className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-2"
        style={{ minHeight: LEGEND_H, color: READ_PALETTE.muted }}
      >
        {seriesList.map((s, idx) => {
          const color = COLORS[(colorOffset + idx) % COLORS.length]!;
          return (
            <span key={s.metricKey} className="flex items-center gap-1.5 text-xs">
              <span className="inline-block h-0.5 w-4 rounded" style={{ backgroundColor: color }} />
              {humanStatLabel(s.metricKey)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function ReadDivisionChart({ series }: { series: ReadDivisionStatSeriesClient[] }) {
  const plotSeries = series.filter((s) => s.chartPoints.length >= 2);
  const [active, setActive] = useState<Set<string>>(() => new Set(plotSeries.map((s) => s.metricKey)));

  const toggles = useMemo(() => {
    return series.map((s) => ({
      key: s.metricKey,
      label: humanStatLabel(s.metricKey),
      plottable: s.chartPoints.length >= 2,
    }));
  }, [series]);

  const visible = plotSeries.filter((s) => active.has(s.metricKey));
  const width = 640;

  const omitted = toggles.filter((t) => !t.plottable);
  const sharedUnit =
    visible.length > 0 &&
    visible.every((s) => metricUnitFamily(s.metricKey) === metricUnitFamily(visible[0]!.metricKey));

  return (
    <div className="mt-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: READ_PALETTE.muted }}>
        <span className="uppercase tracking-wide">Trend</span>
        {toggles.map((t, i) => {
          const color = COLORS[i % COLORS.length];
          const on = active.has(t.key);
          const disabled = !t.plottable;
          return (
            <button
              key={t.key}
              type="button"
              disabled={disabled}
              onClick={() => {
                setActive((prev) => {
                  const next = new Set(prev);
                  if (next.has(t.key)) next.delete(t.key);
                  else next.add(t.key);
                  return next;
                });
              }}
              className="rounded border px-2 py-0.5 disabled:opacity-40"
              style={{
                borderColor: READ_PALETTE.border,
                color: on && !disabled ? color : READ_PALETTE.muted,
                backgroundColor: on && !disabled ? '#1f2328' : 'transparent',
              }}
            >
              {t.label}
              {disabled ? ` (<2 pts)` : ''}
            </button>
          );
        })}
        {plotSeries.length > 0 ? (
          <button
            type="button"
            className="rounded border px-2 py-0.5"
            style={{ borderColor: READ_PALETTE.border, color: READ_PALETTE.muted }}
            onClick={() => setActive(new Set(plotSeries.map((s) => s.metricKey)))}
          >
            All
          </button>
        ) : null}
      </div>
      {omitted.length > 0 ? (
        <p className="text-xs" style={{ color: READ_PALETTE.muted }}>
          {omitted.map((o) => `${o.label}: fewer than 2 points — line omitted`).join(' · ')}
        </p>
      ) : null}
      {visible.length === 0 ? (
        <p className="text-sm" style={{ color: READ_PALETTE.muted }}>
          No lines to plot — select a stat with at least two weekly points.
        </p>
      ) : sharedUnit ? (
        <div className="overflow-x-auto">
          <SinglePlot seriesList={visible} width={width} colorOffset={0} />
        </div>
      ) : (
        <div className="space-y-4 overflow-x-auto">
          {visible.map((s, i) => (
            <SinglePlot key={s.metricKey} seriesList={[s]} width={width} colorOffset={i} />
          ))}
        </div>
      )}
    </div>
  );
}