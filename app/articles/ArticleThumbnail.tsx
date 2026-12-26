import {
  ArticleGraphDrawing,
  ExtraLoop,
} from "@/components/content/ExampleDiagram";
import { articleSamples, type ArticleContent } from "@/lib/article-content";

/** What the article starts from on the left, and what comes out on the right. */
export function ArticleThumbnail({ article }: { article: ArticleContent }) {
  return (
    <svg
      viewBox="0 0 400 220"
      aria-hidden="true"
      className="block h-auto w-full text-[var(--text-2)]"
    >
      {article.slug === "edge-list" ? (
        <InputToGraph article={article} />
      ) : (
        <GraphInDocument article={article} />
      )}
    </svg>
  );
}

function Sheet(props: { x: number; y: number; width: number; height: number }) {
  return (
    <rect {...props} rx="10" fill="var(--panel-solid)" stroke="var(--line)" />
  );
}

function Arrow({ x }: { x: number }) {
  return (
    <path
      d={`M${x} 110h20m-6-6 6 6-6 6`}
      fill="none"
      stroke="var(--control-accent)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** The first line has one number too many, and it turns into a loop. */
function InputToGraph({ article }: { article: ArticleContent }) {
  const [header = "", ...lines] = articleSamples.extraHeaderInput.split("\n");
  const extra = header.slice(-1);
  return (
    <>
      <Sheet x={28} y={24} width={112} height={172} />
      <rect
        x="94"
        y="38"
        width="22"
        height="26"
        rx="6"
        fill="var(--danger-fill)"
      />
      <g fontFamily="var(--font-mono)" fontSize="18" fill="currentColor">
        <text x="56" y="57" xmlSpace="preserve">
          {header.slice(0, -1)}
          <tspan fill="var(--danger)" fontWeight="600">
            {extra}
          </tspan>
        </text>
        {lines.map((line, index) => (
          <text key={line} x="56" y={57 + (index + 1) * 29}>
            {line}
          </text>
        ))}
      </g>
      <Arrow x={156} />
      <svg x="188" y="24" width="200" height="172" viewBox="22 -8 268 206">
        <ArticleGraphDrawing example={article.example} />
        <ExtraLoop />
      </svg>
    </>
  );
}

/** One line in the document puts the drawing on the page. */
function GraphInDocument({ article }: { article: ArticleContent }) {
  const lines = articleSamples.texSamples.document.split("\n");
  const code = lines.slice(
    lines.findIndex((line) => line.startsWith("\\begin{figure}")),
    lines.findIndex((line) => line.startsWith("\\end{figure}")) + 1,
  );
  const input = code.findIndex((line) => line.includes("\\input"));
  return (
    <>
      <Sheet x={16} y={58} width={176} height={104} />
      <rect
        x="22"
        y={74 + input * 21}
        width="164"
        height="20"
        rx="5"
        fill="var(--accent-fill)"
      />
      <g fontFamily="var(--font-mono)" fontSize="12" fill="currentColor">
        {code.map((line, index) => (
          <text
            key={line}
            x="30"
            y={88 + index * 21}
            xmlSpace="preserve"
            fill={index === input ? "var(--accent-text)" : undefined}
          >
            {line}
          </text>
        ))}
      </g>
      <Arrow x={203} />
      <Sheet x={238} y={20} width={146} height={240} />
      <path
        d="M256 42h110M256 54h84"
        stroke="var(--line)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g fontFamily="serif">
        <svg x="246" y="66" width="130" height="112" viewBox="38 0 214 186">
          <ArticleGraphDrawing example={article.example} />
        </svg>
      </g>
      <path
        d="M256 196h110M256 208h110"
        stroke="var(--line)"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </>
  );
}
