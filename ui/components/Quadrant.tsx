// Quadrant: items placed on two axes and split by a crosshair at the middle
// of a round range, so a reader sees at once what is high on both. Drawn in
// the chart style: a fixed height, a width that follows the card, and a
// readout on a bubble that is pointed at or focused.
import { useState } from "react";
import type { Props } from "../values";
import { formatNumber, optionalText } from "../values";
import { ChartTooltip, TONE_STROKE, TooltipRow, mouseLeave, useWidth } from "./chartKit";
import { ErrorLine } from "./display";
import { useEntrance, type Entrance } from "./motion";
import { axisName, bubbleRadius, domain, LABEL_HEIGHT, placeLabels, readPoints } from "./quadrantMath";

const PAD = { left: 36, top: 24, right: 16, bottom: 38 } as const;
const PLOT_HEIGHT = 236;
const HEIGHT = PAD.top + PLOT_HEIGHT + PAD.bottom;
const AXIS_TEXT = "fill-muted-foreground text-[10.5px] tabular-nums";

/** Bubbles grow out of their centres, one after another. */
const POP: Entrance = { keyframes: [{ transform: "scale(0)" }, { transform: "scale(1)" }], duration: 420, stagger: true };

function Bubble({
  cx,
  cy,
  r,
  color,
  name,
  active,
  onEnter,
  onLeave,
  onPoint,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
  name: string;
  active: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onPoint: () => void;
}) {
  const ref = useEntrance<SVGCircleElement>(POP);
  return (
    <circle
      ref={ref}
      cx={cx}
      cy={cy}
      r={r}
      tabIndex={0}
      role="img"
      aria-label={name}
      fill={color}
      fillOpacity={active ? 0.85 : 0.55}
      stroke={color}
      strokeWidth={active ? 2.5 : 1.5}
      className="cursor-default outline-none transition-[fill-opacity,stroke-width] duration-150 motion-reduce:transition-none"
      style={{ transformBox: "fill-box", transformOrigin: "center" }}
      onPointerEnter={onEnter}
      // A tap opens the readout and must not close it at once as the finger leaves.
      onPointerLeave={mouseLeave(onPoint)}
      onFocus={onEnter}
      onBlur={onLeave}
    />
  );
}

export function Quadrant({ props }: { props: Props }) {
  const [frame, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const { points, problem } = readPoints(props.items);
  // What grows to the right and upward, as the caller names them (the drawing adds the arrows).
  const xName = axisName(optionalText(props.x) ?? "");
  const yName = axisName(optionalText(props.y) ?? "");
  if (problem !== null) return <ErrorLine message={problem} />;
  if (points.length === 0) return <ErrorLine message="Quadrant needs items: [{label, x, y, size?, tone?}]" />;

  const across = domain(points.map((point) => point.x));
  const up = domain(points.map((point) => point.y));
  const plot = { x: PAD.left, y: PAD.top, w: Math.max(1, width - PAD.left - PAD.right), h: PLOT_HEIGHT };
  const px = (value: number): number => plot.x + ((value - across.low) / (across.high - across.low)) * plot.w;
  const py = (value: number): number => plot.y + plot.h - ((value - up.low) / (up.high - up.low)) * plot.h;
  const midX = px((across.low + across.high) / 2);
  const midY = py((up.low + up.high) / 2);
  const largest = Math.max(0, ...points.map((point) => point.size ?? 0));
  const bubbles = points.map((point) => ({ x: px(point.x), y: py(point.y), r: bubbleRadius(point.size, largest), label: point.label }));
  const labels = placeLabels(bubbles, plot);
  // The item a pointer or a focus rests on, and where its bubble is. The list may have
  // grown shorter since it came to rest there, so the item is looked up, not assumed.
  const rested = active === null ? undefined : { point: points[active], bubble: bubbles[active] };
  const focus = rested?.point === undefined || rested.bubble === undefined ? null : rested;
  const xEnd = plot.x + plot.w;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        ref={frame}
        role="group"
        aria-label={`${xName === "" ? "x" : xName} against ${yName === "" ? "y" : yName}, ${points.length} items on a 2×2`}
        className="relative min-w-0"
        style={{ height: HEIGHT }}
      >
        {width === 0 ? null : (
          <svg width={width} height={HEIGHT} className="block">
            {/* The four quarters: their edges and the crosshair between them. */}
            <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} rx={6} fill="var(--muted)" fillOpacity={0.25} />
            <line x1={midX} y1={plot.y} x2={midX} y2={plot.y + plot.h} stroke="var(--border)" strokeWidth={1} strokeDasharray="3 4" />
            <line x1={plot.x} y1={midY} x2={xEnd} y2={midY} stroke="var(--border)" strokeWidth={1} strokeDasharray="3 4" />
            <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} rx={6} fill="none" stroke="var(--border)" />
            <text x={plot.x} y={plot.y + plot.h + 14} className={AXIS_TEXT}>
              {formatNumber(across.low)}
            </text>
            <text x={xEnd} y={plot.y + plot.h + 14} textAnchor="end" className={AXIS_TEXT}>
              {formatNumber(across.high)}
            </text>
            <text x={plot.x - 6} y={plot.y + 8} textAnchor="end" className={AXIS_TEXT}>
              {formatNumber(up.high)}
            </text>
            <text x={plot.x - 6} y={plot.y + plot.h} textAnchor="end" className={AXIS_TEXT}>
              {formatNumber(up.low)}
            </text>
            {xName === "" ? null : (
              <text x={xEnd} y={HEIGHT - 6} textAnchor="end" className={AXIS_TEXT}>
                {xName} →
              </text>
            )}
            {yName === "" ? null : (
              <text x={plot.x} y={12} className={AXIS_TEXT}>
                ↑ {yName}
              </text>
            )}
            {points.map((point, index) => (
              <Bubble
                key={index}
                cx={bubbles[index]!.x}
                cy={bubbles[index]!.y}
                r={bubbles[index]!.r}
                color={TONE_STROKE[point.tone]}
                name={`${point.label}: ${xName === "" ? "x" : xName} ${formatNumber(point.x)}, ${yName === "" ? "y" : yName} ${formatNumber(point.y)}${point.size === null ? "" : `, size ${formatNumber(point.size)}`}`}
                active={active === index}
                onEnter={() => setActive(index)}
                onLeave={() => setActive((current) => (current === index ? null : current))}
                onPoint={() => setActive(null)}
              />
            ))}
            {points.map((point, index) => {
              const label = labels[index]!;
              return (
                <text
                  key={index}
                  x={label.anchor === "start" ? label.x : label.anchor === "end" ? label.x + label.w : label.x + label.w / 2}
                  y={label.y + LABEL_HEIGHT - 3}
                  textAnchor={label.anchor}
                  fontSize={11.5}
                  stroke="var(--background)"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  className="fill-foreground"
                >
                  {point.label}
                </text>
              );
            })}
          </svg>
        )}
        {focus === null || width === 0 ? null : (
          <ChartTooltip x={focus.bubble.x} top={focus.bubble.y - focus.bubble.r} bottom={focus.bubble.y + focus.bubble.r} width={width}>
            <div className="mb-1 font-medium text-foreground">{focus.point.label}</div>
            <TooltipRow name={xName === "" ? "x" : xName} value={formatNumber(focus.point.x)} />
            <TooltipRow name={yName === "" ? "y" : yName} value={formatNumber(focus.point.y)} />
            {focus.point.size === null ? null : <TooltipRow name="Size" value={formatNumber(focus.point.size)} />}
          </ChartTooltip>
        )}
      </div>
    </div>
  );
}
