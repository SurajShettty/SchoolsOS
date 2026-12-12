"use client";

import { useEffect, useId, useRef, useState } from "react";
import { shortDate } from "./format";

export type ChartPoint = { date: string; value: number; detail?: Record<string, number> };

const H = 200; // whole chart, x-axis band included
const TOP = 14;
const BOTTOM = 26; // x-axis band
const LEFT = 34;
const RIGHT = 14;
// Colours as classes, so dark mode can swap them (see .dark in globals.css).
const INK = "fill-slate-500"; // axis text
const GRID = "stroke-slate-200"; // hairline grid
const BASE = "stroke-slate-300"; // baseline
const SERIES_FILL = "fill-brand-600 dark:fill-[#818cf8]"; // brand-600; indigo-400 on dark (validated against the dark surface)
const SERIES_STROKE = "stroke-brand-600 dark:stroke-[#818cf8]";
const SERIES_BG = "bg-brand-600 dark:bg-[#818cf8]";

/** Clean y-axis ticks from 0: steps of 1, 2 or 5 × 10ⁿ, about four of them. */
function ticks(max: number) {
  const rough = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? 10 * mag;
  const stepInt = Math.max(1, Math.round(step));
  const top = Math.max(stepInt, Math.ceil(max / stepInt) * stepInt);
  const out: number[] = [];
  for (let v = 0; v <= top; v += stepInt) out.push(v);
  return { top, values: out };
}

/** Column with a 4px rounded data end, square at the baseline. */
function columnPath(x: number, y: number, w: number, base: number) {
  const h = base - y;
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

/**
 * A daily series: an area line or columns. Hover (or focus and use the arrow keys) for each day's value.
 * Every value is also in the table view the page renders next to it.
 */
export function TimeChart({
  points, variant, seriesLabel, detailLabels, summary,
}: {
  points: ChartPoint[];
  variant: "area" | "column";
  /** What a value counts, e.g. "parents active". */
  seriesLabel: string;
  /** Names for the breakdown shown in the tooltip, e.g. { absent: "Away all day" }. */
  detailLabels?: Record<string, string>;
  /** Accessible summary of the whole chart. */
  summary: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  // Unknown until measured: drawing at a guessed width first would push a phone layout sideways.
  const [measured, setWidth] = useState<number | null>(null);
  const width = measured ?? 0;
  const [active, setActive] = useState<number | null>(null);
  const live = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = points.length;
  const plotW = width - LEFT - RIGHT;
  const base = H - BOTTOM;
  const plotH = base - TOP;
  const { top, values: yTicks } = ticks(Math.max(0, ...points.map((p) => p.value)));
  const y = (v: number) => base - (v / top) * plotH;
  const band = plotW / Math.max(1, n);
  const xAt = (i: number) => (variant === "column" ? LEFT + band * i + band / 2 : LEFT + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1)));
  const barW = Math.max(1, Math.min(24, band - 2)); // 2px surface gap between bars

  // About one x label per 70px, always including the last day.
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 70))));
  const xLabels = points.map((_, i) => i).filter((i) => (n - 1 - i) % every === 0);

  const indexAt = (clientX: number) => {
    const rect = wrap.current!.getBoundingClientRect();
    const x = clientX - rect.left;
    const i = variant === "column" ? Math.floor((x - LEFT) / band) : Math.round(((x - LEFT) / plotW) * (n - 1));
    return Math.min(n - 1, Math.max(0, i));
  };

  const line = points.map((p, i) => `${i ? "L" : "M"}${xAt(i)},${y(p.value)}`).join("");
  const area = n ? `${line}L${xAt(n - 1)},${base}L${xAt(0)},${base}Z` : "";
  const last = n - 1;
  const a = active !== null ? points[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(xAt(active), 80), width - 80) : 0;

  return (
    <div ref={wrap} className="relative w-full min-w-0 overflow-hidden select-none" style={measured === null ? { height: H } : undefined}>
      {measured !== null && (
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`${summary} Use the left and right arrow keys to read each day.`}
        aria-describedby={live}
        tabIndex={0}
        className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        onPointerMove={(e) => n && setActive(indexAt(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onFocus={() => n && setActive((i) => i ?? last)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (!n) return;
          const moves: Record<string, (i: number) => number> = {
            ArrowLeft: (i) => Math.max(0, i - 1), ArrowRight: (i) => Math.min(last, i + 1), Home: () => 0, End: () => last,
          };
          const move = moves[e.key];
          if (move) {
            e.preventDefault();
            setActive((i) => move(i ?? last));
          }
        }}
      >
        {/* Recessive grid and axis */}
        {yTicks.map((t) => (
          <g key={t}>
            {t > 0 && <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className={GRID} strokeWidth={1} />}
            <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} className={INK} style={{ fontVariantNumeric: "tabular-nums" }}>
              {t.toLocaleString()}
            </text>
          </g>
        ))}
        {xLabels.map((i) => (
          <text key={i} x={xAt(i)} y={H - 8} textAnchor={i === last && variant === "area" ? "end" : "middle"} fontSize={11} className={INK}>
            {shortDate(points[i]!.date)}
          </text>
        ))}

        {variant === "area" ? (
          <>
            <path d={area} className={SERIES_FILL} fillOpacity={0.12} />
            <path d={line} fill="none" className={SERIES_STROKE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </>
        ) : (
          points.map((p, i) => (
            <path
              key={p.date}
              d={columnPath(xAt(i) - barW / 2, y(p.value), barW, base)}
              className={SERIES_FILL}
              fillOpacity={active === null || active === i ? 1 : 0.55}
            />
          ))
        )}
        <line x1={LEFT} x2={width - RIGHT} y1={base} y2={base} className={BASE} strokeWidth={1} />

        {/* Crosshair on the hovered day (area) */}
        {variant === "area" && active !== null && (
          <line x1={xAt(active)} x2={xAt(active)} y1={TOP} y2={base} className="stroke-slate-500" strokeWidth={1} />
        )}
        {/* End dot with its value; the hovered point while reading */}
        {variant === "area" && n > 0 && (
          <>
            <circle cx={xAt(active ?? last)} cy={y(points[active ?? last]!.value)} r={4} className={SERIES_FILL} style={{ stroke: "var(--surface)" }} strokeWidth={2} />
            {active === null && (
              // Above the end dot, or below it when that would leave the chart.
              <text
                x={xAt(last) - 8}
                y={y(points[last]!.value) + (y(points[last]!.value) - 10 < 12 ? 18 : -10)}
                textAnchor="end" fontSize={12} fontWeight={600} className="fill-slate-900"
              >
                {points[last]!.value.toLocaleString()}
              </text>
            )}
          </>
        )}
      </svg>
      )}

      {a && (
        <div
          className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-xl bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200"
          style={{ left: tipLeft }}
        >
          <p className="text-slate-500">{shortDate(a.date, true)}</p>
          <p className="mt-0.5 flex items-center gap-2">
            <span className={`h-0.5 w-3 rounded-full ${SERIES_BG}`} aria-hidden />
            <span className="text-sm font-semibold text-slate-900">{a.value.toLocaleString()}</span>
            <span className="text-slate-500">{seriesLabel}</span>
          </p>
          {a.detail && detailLabels && a.value > 0 && (
            <ul className="mt-1 space-y-0.5 text-slate-500">
              {Object.entries(detailLabels).map(([k, label]) =>
                a.detail![k] ? (
                  <li key={k}>
                    <span className="font-medium text-slate-700">{a.detail![k]}</span> {label}
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </div>
      )}
      <p id={live} className="sr-only" aria-live="polite">
        {a ? `${shortDate(a.date, true)}: ${a.value} ${seriesLabel}` : ""}
      </p>
    </div>
  );
}
