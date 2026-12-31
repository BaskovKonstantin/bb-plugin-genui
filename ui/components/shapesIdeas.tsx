// Three of the Shapes: FourBox (a 2×2 of lists), MindMap (a tree left to
// right) and Fishbone (causes on a spine). Drawn in BB's ink; every label is
// read in full somewhere, so nothing has to be cut to fit a shape.
import { cn } from "@/lib/utils";
import { ACCENT, optionalText, TONE_DOT, type Props } from "../values";
import { sliceColor } from "./chartKit";
import { DRAW } from "./chartKit";
import { axisName } from "./quadrantMath";
import { FISH, fishbone, MIND_LIMITS, mindLayout, mindSize, readCells, readMind } from "./shapesMath";
import { ErrorLine } from "./display";
import { FADE, useEntrance, type Entrance } from "./motion";
import { textWidth, useFontFamily } from "./textWidth";

// ——— FourBox ———

/** A 2×2 of lists, read top-left, top-right, bottom-left, bottom-right. */
export function FourBox({ props }: { props: Props }) {
  const { items, problem } = readCells(props.cells);
  if (problem !== null) return <ErrorLine message={problem} />;
  if (items.length === 0) return <ErrorLine message="FourBox needs cells: [{title, items}]" />;
  const xName = axisName(optionalText(props.x) ?? "");
  const yName = axisName(optionalText(props.y) ?? "");
  return (
    <div className="@container min-w-0">
      {yName === "" ? null : <div className="mb-1 text-[10.5px] tabular-nums text-muted-foreground">↑ {yName}</div>}
      <div className="grid min-w-0 grid-cols-1 gap-2 @sm:grid-cols-2">
        {items.map((cell, index) => (
          <div key={index} role="group" aria-label={cell.title} className="min-w-0 rounded-xl border border-border p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold leading-4 text-foreground">
              <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[cell.tone])} />
              {cell.title}
            </div>
            {cell.items.length === 0 ? (
              <p className="m-0 text-xs leading-5 text-muted-foreground">Nothing listed</p>
            ) : (
              <ul className="m-0 list-none p-0 text-xs leading-5">
                {cell.items.map((item, at) => (
                  <li key={at} className="flex gap-1.5">
                    <span aria-hidden className="mt-[9px] size-0.5 shrink-0 rounded-full bg-muted-foreground/45" />
                    <span className="min-w-0 break-words text-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {xName === "" ? null : <div className="mt-1 text-right text-[10.5px] tabular-nums text-muted-foreground">{xName} →</div>}
    </div>
  );
}

// ——— MindMap ———

const MIND_FONT = ["13px", "12.5px", "12px", "12px", "12px"] as const;
const MIND_ROW = 30;

/** A branch's ink: the accent, then shades of it toward the muted ink, so no branch claims a status. */
export function branchInk(branch: number): string {
  return branch <= 0 ? ACCENT : `color-mix(in oklch, ${ACCENT} ${Math.max(20, 100 - branch * 16)}%, var(--muted-foreground))`;
}

/** The curve joining a parent's end to its child. */
function mindEdge(from: { x: number; y: number; width: number; root: boolean }, to: { x: number; y: number }): string {
  const x0 = from.x + from.width + (from.root ? 20 : 12);
  const middle = (x0 + to.x + 3) / 2;
  return `M${x0},${from.y} C${middle},${from.y} ${middle},${to.y} ${to.x + 3},${to.y}`;
}

function Branch({ d, color }: { d: string; color: string }) {
  const ref = useEntrance<SVGPathElement>(DRAW);
  return <path ref={ref} d={d} pathLength={1} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" />;
}

function Spot({ x, y, color }: { x: number; y: number; color: string }) {
  const ref = useEntrance<SVGCircleElement>(SETTLE);
  return <circle ref={ref} cx={x + 3} cy={y} r={3} fill={color} />;
}

const SETTLE: Entrance = { ...FADE, duration: 320, stagger: true };

/** A topic and its branches from left to right: a row per leaf, a column per depth. */
export function MindMap({ props }: { props: Props }) {
  const [holder, family] = useFontFamily<HTMLDivElement>();
  const roots = readMind(props.items);
  if (roots.length === 0) return <ErrorLine message={'MindMap needs items: [{label, children}] or paths like "Topic/Branch/Leaf"'} />;
  const size = mindSize(roots);
  if (size.nodes > MIND_LIMITS.nodes || size.depth > MIND_LIMITS.depth) {
    return <ErrorLine message={`MindMap draws up to ${MIND_LIMITS.nodes} items ${MIND_LIMITS.depth} levels deep; this has ${size.nodes} items in ${size.depth} levels`} />;
  }
  const layout = mindLayout(
    roots,
    (label, depth) => textWidth(label, `${depth === 0 ? 700 : 500} ${MIND_FONT[Math.min(depth, MIND_FONT.length - 1)]} ${family || "sans-serif"}`) + 4,
    MIND_ROW,
  );
  return (
    <div ref={holder} className="max-w-full overflow-x-auto">
      <svg width={layout.width + 24} height={Math.max(MIND_ROW, layout.height)} className="block" role="img" aria-label={`Mind map of ${roots.map((root) => root.label).join(", ")}`}>
        {layout.edges.map((edge, index) => (
          <Branch
            key={index}
            d={mindEdge({ x: edge.from.x, y: edge.from.y, width: edge.from.width, root: edge.from.depth === 0 }, edge.to)}
            color={branchInk(edge.to.branch)}
          />
        ))}
        {layout.nodes.map((node, index) => {
          const color = branchInk(node.branch);
          if (node.depth === 0) {
            return (
              <g key={index}>
                <rect x={node.x} y={node.y - 12} width={node.width + 20} height={24} rx={12} fill={ACCENT} fillOpacity={0.16} />
                <text x={node.x + 10} y={node.y + 4.5} fontSize={13} fontWeight={700} fill={ACCENT}>
                  {node.label}
                </text>
              </g>
            );
          }
          return (
            <g key={index}>
              <Spot x={node.x} y={node.y} color={color} />
              <text x={node.x + 12} y={node.y + 4} fontSize={MIND_FONT[Math.min(node.depth, MIND_FONT.length - 1)]} fontWeight={node.depth === 1 ? 600 : 500} fill="var(--foreground)">
                {node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ——— Fishbone ———

const BONE_STROKE = { stroke: "var(--muted-foreground)", vectorEffect: "non-scaling-stroke" } as const;

/** A problem at the head and its causes on bones, in hundredths of a 21:9 box, so nothing here needs measuring. */
export function Fishbone({ props }: { props: Props }) {
  const effect = optionalText(props.effect)?.trim() ?? "";
  const bones = fishbone(props.causes);
  if (effect === "" && bones.length === 0) return <ErrorLine message="Fishbone needs an effect and causes: [{label, causes}]" />;
  const headWidth = 100 - FISH.headX;
  const headHeight = FISH.headBottom - FISH.headTop;
  return (
    <div
      role="img"
      aria-label={`Causes of ${effect === "" ? "the problem" : effect}: ${bones.map((bone) => `${bone.label} (${bone.causes.join(", ")})`).join("; ")}`}
      className="relative w-full min-w-0 overflow-hidden rounded-lg text-foreground"
      style={{ aspectRatio: "21 / 9" }}
    >
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <line x1={FISH.spineFrom} y1={FISH.spineY} x2={FISH.headX - 0.8} y2={FISH.spineY} stroke="var(--foreground)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <polygon points={`${FISH.headX - 0.8},${FISH.spineY - 3} ${FISH.headX},${FISH.spineY} ${FISH.headX - 0.8},${FISH.spineY + 3}`} fill="var(--foreground)" />
        {bones.map((bone, index) => (
          <g key={index}>
            <line x1={bone.footX} y1={FISH.spineY} x2={bone.endX} y2={bone.endY} strokeWidth={1.25} {...BONE_STROKE} />
            {bone.ticks.map((tick, at) => (
              <line key={at} x1={tick.x} y1={tick.y} x2={tick.x + 1.1} y2={tick.y} strokeWidth={1} {...BONE_STROKE} />
            ))}
          </g>
        ))}
        <rect x={FISH.headX} y={FISH.headTop} width={headWidth} height={headHeight} rx={1.2} fill={sliceColor(0)} fillOpacity={0.14} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
      </svg>
      {bones.map((bone, index) => (
        <div key={index}>
          <div
            className="absolute truncate text-[11px] font-semibold leading-4"
            style={{ left: `${Math.max(0, bone.endX - 9)}%`, top: bone.above ? `${bone.endY - 7}%` : `${bone.endY + 1}%`, width: "18%", textAlign: "center" }}
            title={bone.label}
          >
            {bone.label}
          </div>
          {bone.causes.map((cause, at) => {
            const tick = bone.ticks[at]!;
            return (
              <div
                key={at}
                className="absolute truncate text-[11px] leading-4 text-muted-foreground"
                style={{ left: `${tick.x + 1.4}%`, top: `${tick.y - 2.3}%`, maxWidth: "14%" }}
                title={cause}
              >
                {cause}
              </div>
            );
          })}
        </div>
      ))}
      <div
        className="absolute grid place-items-center px-1.5 text-center text-xs font-semibold leading-4 text-foreground"
        style={{ left: `${FISH.headX}%`, top: `${FISH.headTop}%`, width: `${headWidth}%`, height: `${headHeight}%` }}
      >
        <span className="line-clamp-2">{effect === "" ? "Effect" : effect}</span>
      </div>
    </div>
  );
}
