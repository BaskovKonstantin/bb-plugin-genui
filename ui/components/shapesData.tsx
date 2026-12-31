// Three of the Shapes that show amounts: Breakdown (parts of a total),
// WordCloud (words by weight) and Sankey (amounts flowing between stages).
// Same pixel-space drawing and entrance motion as the charts.
import { formatNumber, optionalText, TONE_TEXT, type Props } from "../values";
import { AXIS_TEXT, barPath, CHAR_WIDTH, ChartPath, clip, formatValue, GROW, sliceColor, TONE_STROKE, useWidth } from "./chartKit";
import { niceScale } from "./chartMath";
import { ErrorLine } from "./display";
import { FADE, useEntrance, type Entrance } from "./motion";
import { cloudLayout, readFalls, readFlows, readWords, sankeyLayout, spreadRows, type SankeyLink, type SankeyNode } from "./shapesMath";
import { textWidth, useFontFamily } from "./textWidth";

/** Room above the tallest bar for its value. */
const PAD_TOP = 18;
const PAD_BOTTOM = 22;
const PAD_RIGHT = 8;
/** Ribbons and stages settle in one after another. */
const SETTLE: Entrance = { ...FADE, duration: 420, stagger: true };

// ——— Breakdown ———

const FALL_HEIGHT = 170;
const INK = { up: TONE_STROKE.neutral, down: "var(--destructive)", total: "var(--primary)" } as const;

/** Parts of a total: each bar starts where the last ended; a total stands on the line. */
export function Breakdown({ props }: { props: Props }) {
  const [frame, width] = useWidth<HTMLDivElement>();
  const { items, problem } = readFalls(props.items);
  const unit = optionalText(props.unit)?.trim() === "" ? null : (optionalText(props.unit)?.trim() ?? null);
  if (problem !== null) return <ErrorLine message={problem} />;
  if (items.length === 0) return <ErrorLine message="Breakdown needs items: [{label, value}]" />;

  const levels = items.flatMap((item) => [item.from, item.to]);
  const scale = niceScale(Math.min(0, ...levels), Math.max(0, ...levels), 4);
  const tickText = scale.ticks.map((tick) => formatValue(tick, unit));
  const padLeft = Math.max(...tickText.map((label) => label.length)) * CHAR_WIDTH + 10;
  const plotWidth = Math.max(1, width - padLeft - PAD_RIGHT);
  const height = PAD_TOP + FALL_HEIGHT + PAD_BOTTOM;
  const y = (value: number): number => PAD_TOP + ((scale.max - value) / (scale.max - scale.min || 1)) * FALL_HEIGHT;
  const band = plotWidth / items.length;
  const barWidth = Math.max(6, Math.min(64, band * 0.62));
  const barX = (index: number): number => padLeft + index * band + (band - barWidth) / 2;
  const labelRoom = Math.floor(band / CHAR_WIDTH) - 1;

  return (
    <div
      ref={frame}
      role="img"
      aria-label={`Parts of a total: ${items.map((item) => `${item.label} ${formatValue(item.kind === "total" ? item.to : item.to - item.from, unit)}`).join(", ")}`}
      className="min-w-0"
      style={{ height }}
    >
      {width === 0 ? null : (
        <svg width={width} height={height} className="block">
          {scale.ticks.map((tick, index) => (
            <g key={index}>
              <line x1={padLeft} y1={y(tick)} x2={padLeft + plotWidth} y2={y(tick)} stroke="var(--border)" strokeWidth={1} strokeDasharray={tick === 0 ? undefined : "2 4"} />
              <text x={padLeft - 6} y={y(tick) + 3.5} textAnchor="end" className={AXIS_TEXT}>
                {tickText[index]}
              </text>
            </g>
          ))}
          {items.map((item, index) => {
            const top = Math.min(y(item.from), y(item.to));
            const bottom = Math.max(y(item.from), y(item.to));
            return (
              <g key={index}>
                {/* Where this bar ends, a guide runs on to the next one. */}
                {index === items.length - 1 ? null : (
                  <line x1={barX(index) + barWidth} y1={y(item.to)} x2={barX(index + 1)} y2={y(item.to)} stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="2 3" />
                )}
                <ChartPath d={barPath(barX(index), barWidth, top, bottom)} entrance={GROW} style={{ transformBox: "view-box", transformOrigin: `0px ${y(0)}px`, fill: INK[item.kind] }} />
                {band < 34 ? null : (
                  <text x={barX(index) + barWidth / 2} y={item.kind === "down" && bottom + 12 <= height - 16 ? bottom + 12 : top - 4} textAnchor="middle" className={AXIS_TEXT}>
                    {formatValue(item.kind === "total" ? item.to : item.to - item.from, unit)}
                  </text>
                )}
                <text x={barX(index) + barWidth / 2} y={height - 6} textAnchor="middle" className={AXIS_TEXT}>
                  {clip(item.label, labelRoom)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

// ——— WordCloud ———

const CLOUD_HEIGHT = 250;
const POP: Entrance = {
  keyframes: [
    { opacity: 0, transform: "translate(-50%, -50%) scale(0.6)" },
    { opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
  ],
  duration: 420,
  stagger: true,
};

function Word({ word, value, size, x, y, ink, opacity }: { word: string; value: number; size: number; x: number; y: number; ink: string; opacity: number }) {
  const ref = useEntrance<HTMLSpanElement>(POP);
  return (
    <span
      ref={ref}
      className="absolute leading-none whitespace-nowrap"
      style={{ left: x, top: y, fontSize: size, transform: "translate(-50%, -50%)", color: ink, opacity, fontWeight: 600 }}
      title={`${word}: ${formatNumber(value)}`}
    >
      {word}
    </span>
  );
}

/** Words sized by weight, the heaviest in the middle; on a narrow card fewer fit, never overlapping. */
export function WordCloud({ props }: { props: Props }) {
  const [frame, width] = useWidth<HTMLDivElement>();
  const [holder, family] = useFontFamily<HTMLDivElement>();
  const { items } = readWords(props.words);
  if (items.length === 0) return <ErrorLine message="WordCloud needs words: [{word, value}] or {word: value}" />;
  const placed = cloudLayout(
    items,
    { width: Math.max(0, width), height: CLOUD_HEIGHT },
    (word, size) => textWidth(word, `600 ${size}px ${family || "sans-serif"}`),
  );
  const heaviest = items[0]!.value;
  const summary = items.slice(0, 12).map((word) => `${word.word} ${formatNumber(word.value)}`).join(", ");
  return (
    <div
      ref={holder}
      role="img"
      aria-label={`Words by weight: ${summary}${items.length > 12 ? `, and ${items.length - 12} more` : ""}`}
      className="relative min-w-0"
      style={{ height: CLOUD_HEIGHT }}
    >
      <div ref={frame} className="absolute inset-0">
        {width === 0
          ? null
          : placed.map((word) => (
              <Word
                key={word.word}
                word={word.word}
                value={word.value}
                size={word.size}
                x={word.x}
                y={word.y}
                ink={TONE_TEXT[word.tone] || "var(--foreground)"}
                opacity={0.55 + 0.45 * Math.sqrt(word.value / heaviest)}
              />
            ))}
      </div>
    </div>
  );
}

// ——— Sankey ———

const FLOW_HEIGHT = 250;
const NODE_WIDTH = 10;

function Ribbon({ link }: { link: SankeyLink }) {
  const ref = useEntrance<SVGPathElement>(SETTLE);
  return (
    <path ref={ref} d={link.path} fill={sliceColor(link.color)} fillOpacity={0.3}>
      <title>{`${link.from} → ${link.to}: ${formatNumber(link.value)}`}</title>
    </path>
  );
}

function Stage({ node, labelY, amount }: { node: SankeyNode; labelY: number; amount: string }) {
  const ref = useEntrance<SVGGElement>(SETTLE);
  const first = node.column === 0;
  return (
    <g ref={ref}>
      <title>{`${node.name}: ${amount}`}</title>
      <rect x={node.x} y={node.y0} width={NODE_WIDTH} height={Math.max(1, node.y1 - node.y0)} rx={2} fill={sliceColor(node.index)} />
      <text
        x={first ? node.x - 5 : node.x + NODE_WIDTH + 5}
        y={labelY + 4}
        textAnchor={first ? "end" : "start"}
        fontSize={11.5}
        stroke="var(--background)"
        strokeWidth={3}
        strokeLinejoin="round"
        paintOrder="stroke"
        className="fill-foreground"
      >
        {clip(node.name, 22)}
      </text>
    </g>
  );
}

/** Amounts flowing between named stages: a ribbon a link, as thick as its value. */
export function Sankey({ props }: { props: Props }) {
  const [frame, width] = useWidth<HTMLDivElement>();
  const [holder, family] = useFontFamily<HTMLDivElement>();
  const { items, problem } = readFlows(props.links);
  const unitText = optionalText(props.unit)?.trim() ?? "";
  const unit = unitText === "" ? null : unitText;
  if (problem !== null) return <ErrorLine message={problem} />;
  if (items.length === 0) return <ErrorLine message="Sankey needs links: [{from, to, value}]" />;

  // The stages nothing feeds and nothing leaves name the two ends; their labels sit outside the flow.
  const measure = (name: string): number => textWidth(clip(name, 22), `500 11.5px ${family || "sans-serif"}`);
  const sources = [...new Set(items.map((flow) => flow.from))].filter((name) => !items.some((flow) => flow.to === name));
  const sinks = [...new Set(items.map((flow) => flow.to))].filter((name) => !items.some((flow) => flow.from === name));
  const left = Math.max(0, ...sources.map(measure)) + 10;
  const tail = Math.max(0, ...sinks.map(measure));
  const layout = sankeyLayout(items, { width: Math.max(1, width - left - tail - NODE_WIDTH - 15), height: FLOW_HEIGHT - 16 });
  // Labels of short neighbours would meet: each column's are spread to at least a line apart.
  const labelY = new Map<number, number>();
  for (let depth = 0; depth < layout.columns; depth++) {
    // In the order they stand on the screen, so a label is only pushed past the one above it.
    const nodes = layout.nodes.filter((node) => node.column === depth).sort((a, b) => a.y0 - b.y0);
    spreadRows(nodes.map((node) => (node.y0 + node.y1) / 2), 15).forEach((at, index) => labelY.set(nodes[index]!.index, at));
  }
  // What passes through a stage: the larger of what enters it and what leaves it.
  const amount = (name: string): string => {
    let enters = 0;
    let leaves = 0;
    for (const flow of items) {
      if (flow.from === name) leaves += flow.value;
      if (flow.to === name) enters += flow.value;
    }
    return formatValue(Math.max(enters, leaves), unit);
  };

  return (
    <div
      ref={holder}
      role="img"
      aria-label={`Flows: ${items.map((flow) => `${flow.from} to ${flow.to} ${formatValue(flow.value, unit)}`).join(", ")}`}
      className="relative min-w-0"
      style={{ height: FLOW_HEIGHT }}
    >
      <div ref={frame} className="absolute inset-0">
      {width === 0 ? null : (
        <svg width={width} height={FLOW_HEIGHT} className="block">
          <g transform={`translate(${left} 8)`}>
            {layout.links.map((link, index) => (
              <Ribbon key={index} link={link} />
            ))}
            {layout.nodes.map((node) => (
              <Stage key={node.name} node={node} labelY={labelY.get(node.index)!} amount={amount(node.name)} />
            ))}
          </g>
        </svg>
      )}
      </div>
    </div>
  );
}
