import type { ArticleContent } from "@/lib/article-content";

export type Example = Pick<
  ArticleContent["example"],
  "nodes" | "edges" | "result"
>;

export function ArticleDiagram({
  example,
  row = null,
  matrix = false,
  decorative = false,
  extraLoop,
}: {
  example: Example;
  row?: number | null;
  matrix?: boolean;
  decorative?: boolean;
  extraLoop?: string;
}) {
  return (
    <svg
      viewBox="0 0 300 190"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : (extraLoop ?? example.result)}
      aria-hidden={decorative ? true : undefined}
      className="h-auto max-h-64 w-full text-[var(--text-2)]"
    >
      <ArticleGraphDrawing example={example} row={row} matrix={matrix} />
      {extraLoop ? (
        <g
          opacity={row === null || row === 0 ? 1 : 0.25}
          stroke="var(--danger)"
          strokeWidth={row === 0 ? 4 : 2.5}
          fill="none"
        >
          <path d="M 250 140 C 296 116, 296 180, 249 153" />
          <text
            x="276"
            y="126"
            fontSize="16"
            stroke="none"
            textAnchor="middle"
            fill="var(--danger)"
          >
            2
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function ArticleGraphDrawing({
  example,
  row = null,
  matrix = false,
}: {
  example: Example;
  row?: number | null;
  matrix?: boolean;
}) {
  const nodes = new Map(example.nodes.map((node) => [String(node[0]), node]));
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {example.edges.map(([source, target, weight], index) => {
        const active =
          row !== null &&
          (matrix
            ? source === row + 1 || target === row + 1
            : index === row - 1);
        const from = nodes.get(String(source));
        const to = nodes.get(String(target));
        if (!from || !to) return null;
        const [, x1, y1] = from;
        const [, x2, y2] = to;
        const length = Math.hypot(x2 - x1, y2 - y1);

        const x = (x1 + x2) / 2 - ((y2 - y1) / length) * 15;
        const y = (y1 + y2) / 2 + ((x2 - x1) / length) * 15;
        return (
          <g
            color={active ? "var(--segment-text)" : undefined}
            opacity={row === null || active ? 1 : 0.25}
            key={`${source}-${target}`}
          >
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeWidth={active ? 4 : 1.8}
            />
            {weight !== undefined ? (
              <g>
                <rect
                  x={x - 11}
                  y={y - 11}
                  width="22"
                  height="22"
                  rx="7"
                  fill="var(--panel-solid)"
                />
                <text
                  x={x}
                  y={y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="currentColor"
                  fontSize="16"
                >
                  {weight}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
      {example.nodes.map(([id, x, y]) => (
        <g
          key={id}
          color={
            matrix && row !== null && row + 1 === id
              ? "var(--segment-text)"
              : undefined
          }
        >
          <circle
            cx={x}
            cy={y}
            r="16"
            fill="var(--panel-solid)"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <text
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="central"
            fill="currentColor"
            fontSize="16"
            fontWeight="500"
          >
            {id}
          </text>
        </g>
      ))}
    </g>
  );
}
