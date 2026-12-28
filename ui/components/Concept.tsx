// Concept: a loop, layers, a pyramid or a hub, each a list of titled items.
// The drawing takes BB's own ink (the accent, or an item's tone) and its
// numbered items are listed beside it, so a long title never has to fit a
// shape. Layers are only the list, stacked as one sliced body.
import { cn } from "@/lib/utils";
import type { Props } from "../values";
import { DRAW, TONE_STROKE } from "./chartKit";
import {
  DISC_RADIUS,
  DISC_SIZE,
  HUB_BASELINES,
  HUB_RADIUS,
  PYRAMID_LIMIT,
  RING,
  RING_CENTER,
  SPOKE_RADIUS,
  SPOKE_SIZE,
  arcPath,
  arcSpans,
  arrowHead,
  hubLines,
  loopArrow,
  loopGap,
  loopStroke,
  polar,
  pyramidSize,
  readItems,
  readType,
  tierDisc,
  tierDiscY,
  tierOpacity,
  tierPoints,
  type ConceptItem,
  type ConceptType,
} from "./conceptMath";
import { ErrorLine } from "./display";
import { RISE, useEntrance, type Entrance } from "./motion";

/** The accent unless the item carries a status. */
function ink(item: ConceptItem): string {
  return TONE_STROKE[item.tone];
}

/** What joins two arcs, appearing as its arc finishes drawing. */
const SHOW: Entrance = { keyframes: [{ opacity: 0 }, { opacity: 1 }], duration: 320, delay: 620 };
/** The tinted discs fade in with the list beside them. */
const SETTLE: Entrance = { ...RISE, keyframes: [{ opacity: 0 }, { opacity: 1 }], stagger: false };

function Arc({ d, color, width }: { d: string; color: string; width: number }) {
  const ref = useEntrance<SVGPathElement>(DRAW);
  // Cut at both ends: the arrow continues where the arc stops, and the start gets its round cap back.
  return <path ref={ref} d={d} pathLength={1} fill="none" stroke={color} strokeWidth={width} strokeLinecap="butt" />;
}

function Arrow({ d, fill }: { d: string; fill: string }) {
  const ref = useEntrance<SVGPathElement>(SHOW);
  return <path ref={ref} d={d} fill={fill} />;
}

/** The round cap an arc gives up at its start, drawn in its place. */
function Cap({ at, color, width }: { at: readonly [number, number]; color: string; width: number }) {
  return <circle cx={at[0]} cy={at[1]} r={width / 2} fill={color} />;
}

/** A number on a disc: outlined in its ink over the page, or solid with the page's ink on it. */
function Disc({
  x,
  y,
  r,
  color,
  text,
  solid = false,
}: {
  x: number;
  y: number;
  r: number;
  color: string;
  text: number | string;
  solid?: boolean;
}) {
  const ref = useEntrance<SVGGElement>(SETTLE);
  return (
    <g ref={ref}>
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={solid ? color : "var(--background)"}
        stroke={solid ? "none" : color}
        strokeWidth={1.5}
      />
      <text
        x={x}
        y={y + 3.5}
        textAnchor="middle"
        fontSize={10}
        fontWeight={600}
        fill={solid ? "var(--background)" : "var(--foreground)"}
        className="tabular-nums"
      >
        {text}
      </text>
    </g>
  );
}

const RING_BOX = { width: RING.size, height: RING.size, viewBox: `0 0 ${RING.size} ${RING.size}` } as const;

/** A ring of arcs, each ending in an arrow into the next, numbered outside it. */
function Loop({ items }: { readonly items: readonly ConceptItem[] }) {
  const spans = arcSpans(items.length);
  const width = loopStroke(loopGap(items.length));
  const arrow = loopArrow(RING.radius, loopGap(items.length));
  return (
    <svg {...RING_BOX} aria-hidden className="block shrink-0">
      {spans.map((span, index) => (
        <g key={index}>
          <Arc d={arcPath(RING_CENTER, RING_CENTER, RING.radius, span.from, span.to)} color={ink(items[index]!)} width={width} />
          <Cap at={polar(RING_CENTER, RING_CENTER, RING.radius, span.from)} color={ink(items[index]!)} width={width} />
        </g>
      ))}
      {items.length < 2
        ? null
        : spans.map((span, index) => (
            <Arrow
              key={`arrow-${index}`}
              d={arrowHead(RING_CENTER, RING_CENTER, RING.radius, span.to, arrow, width)}
              fill={ink(items[index]!)}
            />
          ))}
      {spans.map((span, index) => {
        const [x, y] = polar(RING_CENTER, RING_CENTER, DISC_RADIUS, (span.from + span.to) / 2);
        return <Disc key={`disc-${index}`} x={x} y={y} r={DISC_SIZE} color={ink(items[index]!)} text={index + 1} />;
      })}
      <text x={RING_CENTER} y={RING_CENTER + 4} textAnchor="middle" fontSize={10.5} className="fill-muted-foreground">
        {items.length === 1 ? "1 step" : `${items.length} steps`}
      </text>
    </svg>
  );
}

/** The first item at the centre, the rest around it on spokes, numbered in order. */
function Hub({ items }: { readonly items: readonly ConceptItem[] }) {
  const hub = items[0]!;
  const parts = items.slice(1);
  const lines = hubLines(hub.title);
  return (
    <svg {...RING_BOX} aria-hidden className="block shrink-0">
      {arcSpans(parts.length).map((span, index) => {
        if (index >= parts.length) return null;
        const degrees = (span.from + span.to) / 2;
        const [sx, sy] = polar(RING_CENTER, RING_CENTER, SPOKE_RADIUS, degrees);
        const [ex, ey] = polar(RING_CENTER, RING_CENTER, HUB_RADIUS + 3, degrees);
        return (
          <g key={index}>
            <line x1={ex} y1={ey} x2={sx} y2={sy} stroke="var(--border)" strokeWidth={1.5} />
            <Disc x={sx} y={sy} r={SPOKE_SIZE} color={ink(parts[index]!)} text={index + 1} />
          </g>
        );
      })}
      <circle cx={RING_CENTER} cy={RING_CENTER} r={HUB_RADIUS} fill={ink(hub)} fillOpacity={0.16} />
      {lines.map((line, index) => (
        <text
          key={index}
          x={RING_CENTER}
          y={RING_CENTER + HUB_BASELINES[lines.length]![index]!}
          textAnchor="middle"
          fontSize={10}
          fontWeight={600}
          fill={ink(hub)}
        >
          {line}
        </text>
      ))}
    </svg>
  );
}

function Tier({ points, fill, opacity }: { points: string; fill: string; opacity: number }) {
  const ref = useEntrance<SVGPathElement>(SETTLE);
  return <path ref={ref} d={`M${points.split(" ").join(" L")} Z`} fill={fill} fillOpacity={opacity} />;
}

/** Tiers under an apex, the first item at the top, each numbered at its base. */
function Pyramid({ items }: { readonly items: readonly ConceptItem[] }) {
  const [width, height] = pyramidSize(items.length);
  const disc = tierDisc(items.length);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="block shrink-0">
      {items.map((item, index) => (
        <Tier
          key={index}
          points={tierPoints(items.length, index, width, height)}
          fill={ink(item)}
          opacity={item.tone === "neutral" ? tierOpacity(index, items.length) : 0.55}
        />
      ))}
      {items.map((item, index) => (
        <Disc
          key={`disc-${index}`}
          x={width / 2}
          y={tierDiscY(items.length, index, height)}
          r={disc}
          color={ink(item)}
          text={index + 1}
          solid
        />
      ))}
    </svg>
  );
}

function Layer({ item, index, shaded }: { item: ConceptItem; index: number; shaded: boolean }) {
  const ref = useEntrance<HTMLDivElement>(RISE);
  return (
    <div
      ref={ref}
      role="listitem"
      className={cn(
        "flex items-start gap-3 px-3.5 py-2.5",
        index > 0 && "border-t border-border",
        shaded && "bg-surface-recessed/50",
      )}
    >
      <span className="mt-px w-4 shrink-0 text-right text-[10.5px] font-semibold leading-4 tabular-nums text-muted-foreground">
        {index + 1}
      </span>
      <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ink(item) }} />
      <span className="min-w-0 flex-1 text-sm leading-5">
        <span className="block break-words font-medium text-foreground">{item.title}</span>
        {item.detail === "" ? null : (
          <span className="block break-words text-xs leading-4 text-muted-foreground">{item.detail}</span>
        )}
      </span>
    </div>
  );
}

/** The items as one body sliced into layers, the first on top. */
function Layers({ items }: { readonly items: readonly ConceptItem[] }) {
  return (
    <div role="list" className="overflow-hidden rounded-xl border border-border bg-background">
      {items.map((item, index) => (
        <Layer key={index} item={item} index={index} shaded={index % 2 === 1} />
      ))}
    </div>
  );
}

function Row({ item, number, color, hub }: { item: ConceptItem; number: number | null; color: string; hub: boolean }) {
  const ref = useEntrance<HTMLLIElement>(RISE);
  return (
    <li ref={ref} className="flex min-w-0 items-start gap-2 text-xs leading-4">
      <span
        aria-hidden
        className="mt-px grid size-4 shrink-0 place-items-center rounded-full border text-[9.5px] font-semibold tabular-nums"
        style={number === null ? { borderColor: "transparent", background: color } : { borderColor: color, color }}
      >
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 break-words", hub ? "font-semibold text-foreground" : "font-medium text-foreground")}>
          {item.title}
        </span>
        {item.detail === "" ? null : <span className="line-clamp-2 block break-words text-muted-foreground">{item.detail}</span>}
      </span>
    </li>
  );
}

/** The drawing's items, numbered as on it; a hub's first row is the hub. */
function Legend({ items, hub }: { items: readonly ConceptItem[]; hub: boolean }) {
  return (
    <ol className="m-0 grid min-w-0 flex-1 list-none grid-cols-1 gap-x-4 gap-y-1.5 p-0 @sm:grid-cols-2">
      {items.map((item, index) => (
        <Row
          key={index}
          item={item}
          number={hub ? (index === 0 ? null : index) : index + 1}
          color={ink(item)}
          hub={hub && index === 0}
        />
      ))}
    </ol>
  );
}

/** One of the drawn layouts of a Concept; layers are only their list. */
function drawingOf(type: Exclude<ConceptType, "layers">, items: readonly ConceptItem[]) {
  switch (type) {
    case "cycle":
      return <Loop items={items} />;
    case "hub":
      return <Hub items={items} />;
    case "pyramid":
      return <Pyramid items={items} />;
    default: {
      const never: never = type;
      return never;
    }
  }
}

export function Concept({ props }: { props: Props }) {
  const items = readItems(props.items);
  const asked = readType(props.type);
  if (items.length === 0) return <ErrorLine message="Concept needs items: [{title, detail?, tone?}]" />;
  // More tiers than a pyramid can number still read as a stack.
  const type: ConceptType = asked === "pyramid" && items.length > PYRAMID_LIMIT ? "layers" : asked;
  if (type === "layers") return <Layers items={items} />;
  return (
    // A container for the row's own breakpoint; inside it the drawing and its list go side by side from 384 px.
    <div className="@container min-w-0">
      <div className="flex min-w-0 flex-col items-center gap-4 @sm:flex-row @sm:items-start">
        {drawingOf(type, items)}
        {/* Its own container: the list takes two columns only once it is wide enough itself. */}
        <div className="@container w-full min-w-0 @sm:w-auto @sm:flex-1">
          <Legend items={items} hub={type === "hub"} />
          {type === "cycle" ? (
            <p className="m-0 mt-2 text-[10.5px] leading-4 text-muted-foreground">Clockwise from the top</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
