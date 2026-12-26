import { ArrowUp, Circle, MousePointer2, SplinePointer } from "lucide-react";
import { ArticleGraphDrawing } from "../shared/ExampleDiagram";
import { reading } from "../shared/reading";
import type { EditorMode } from "@/features/graph-editor/shell/state/editor-state";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import { guideVisualCopy } from "./guide-visual-content";
import type { AppLocale } from "@/lib/site-metadata";
import { cn } from "@/lib/utils";

const icons = { node: Circle, edge: SplinePointer, select: MousePointer2 };

export function DrawingIcon({ mode }: { mode: EditorMode }) {
  const Icon = icons[mode];
  return (
    <Icon
      aria-hidden="true"
      className="mr-2 inline size-icon-md align-[-0.15em] text-[var(--control-accent)]"
    />
  );
}

/** The same two nodes progress from placement to connection to movement. */
export function DrawingExample({ mode }: { mode: EditorMode }) {
  const moving = mode === "select";
  const connecting = mode === "edge";
  const targetY = moving ? 18 : 51;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={moving ? "-8 -8 164 92" : "-8 5 164 92"}
      className={cn(
        "order-last mt-1 w-44 @min-[32rem]/reading:float-right @min-[32rem]/reading:ml-6",
        reading.drawing,
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      {moving && (
        <>
          <circle
            cx="108"
            cy="56"
            r="13"
            stroke="var(--muted)"
            strokeDasharray="3 4"
          />
          <ArrowUp
            x="126"
            y="27"
            width="20"
            height="20"
            color="var(--control-accent)"
          />
        </>
      )}
      {mode !== "node" && (
        <line
          x1="28"
          y1="51"
          x2="108"
          y2={targetY}
          stroke={connecting ? "var(--control-accent)" : undefined}
          strokeDasharray={connecting ? "4 5" : undefined}
        />
      )}
      <Vertex x={28} y={51} active={connecting} label={1} />
      <Vertex x={108} y={targetY} active={moving} label={2} />
      {!moving && (
        <MousePointer2
          x="115"
          y="51"
          width="23"
          height="23"
          fill="var(--panel-solid)"
        />
      )}
    </svg>
  );
}

function Vertex({
  x,
  y,
  label,
  active,
}: {
  x: number;
  y: number;
  label: number;
  active: boolean;
}) {
  return (
    <g
      transform={`translate(${x},${y})`}
      color={active ? "var(--accent-text)" : undefined}
    >
      {active && (
        <circle r="16" stroke="var(--control-accent)" strokeWidth="1" />
      )}
      <circle
        r="13"
        fill={active ? "var(--accent-fill)" : "var(--panel-solid)"}
      />
      <text
        fontSize="14"
        fill="currentColor"
        stroke="none"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {label}
      </text>
    </g>
  );
}

export function TreeRootComparison({ locale }: { locale: AppLocale }) {
  const tree = guideExamples.find((example) => example.id === "weighted-tree")!;
  const copy = guideVisualCopy[locale];
  const examples = [
    { root: 1, nodes: tree.nodes },
    {
      root: 3,
      nodes: [
        [1, 65, 95],
        [2, 65, 165],
        [3, 150, 25],
        [4, 225, 95],
      ] as const,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 pt-1 sm:gap-4">
      {examples.map(({ root, nodes }) => (
        <figure key={root} className="min-w-0">
          <svg
            viewBox="0 -8 290 206"
            role="img"
            aria-label={copy.result(root)}
            className={cn("block w-full", reading.drawing)}
          >
            <ArticleGraphDrawing
              example={{ nodes, edges: tree.edges, result: copy.result(root) }}
            />
          </svg>
          <figcaption className={cn(reading.caption, "mt-2 text-center")}>
            {copy.root(root)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
