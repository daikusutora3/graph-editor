import {
  getArticleExample,
  type ArticleExample as ArticleExampleSeed,
  type ArticleSlug,
} from "./article-examples";
import type { CodeSample } from "@/components/content/CodeSamples";
import { guideCopy, guideExampleCopy } from "./guide-content";
import { guideExamples } from "./guide-examples";
import { appLocalePaths, type AppLocale } from "./site-metadata";

export { articleSlugs, type ArticleSlug } from "./article-examples";
export type ArticleGuideAnchor =
  "guide-import" | "guide-layouts" | "guide-export";

/** A labelled block of input or code that readers can copy. */
export type ArticleSample = CodeSample;

export type ArticleSection = {
  id: string;
  title: string;
  paragraphs: readonly string[];
  samples?: readonly ArticleSample[];
  points?: readonly string[];
};

export type ArticleExample = ArticleExampleSeed & {
  result: string;
};

export type ArticleContent = {
  slug: ArticleSlug;
  category: string;
  title: string;
  description: string;
  introduction: string;
  sections: readonly ArticleSection[];
  example: ArticleExample;
  guide: {
    sectionId: ArticleGuideAnchor;
    label: string;
  };
  relatedSlugs: readonly ArticleSlug[];
};

export type ArticleCopy = {
  title: string;
  description: string;
  heading: string;
  indexIntro: string;
  articlesLink: string;
  skipToContent: string;
  input: string;
  result: string;
  copy: string;
  rowHint: string;
  copySuccess: string;
  copyFailure: string;
  /** Visible label of the copy button on code and format samples. */
  copySample: string;
  exampleTitle: string;
  operationGuideLabel: string;
  screenshotLabel: string;
  pdfLabel: string;
  downloadTree: string;
  headerLabel: string;
  spacingLabel: string;
  originalTree: string;
  spacedTree: string;
  extraEdge: string;
  relatedTitle: string;
  allArticles: string;
};

export const articleCopy: Record<AppLocale, ArticleCopy> = {
  ja: {
    title: "グラフの読み方と描き方 | Graph Editor",
    description:
      "競プロの入力を貼り付けてグラフにする方法と、TikZ で LaTeX 文書に図を入れる方法を、試せる例つきで説明します。",
    heading: "記事",
    indexIntro: "競プロの入力から図を描く例と、図を LaTeX に載せる例です。",
    articlesLink: "記事",
    skipToContent: "記事本文へ移動",
    input: guideExampleCopy.ja.input,
    result: guideExampleCopy.ja.result,
    copy: guideExampleCopy.ja.copy,
    rowHint: guideExampleCopy.ja.rowHint,
    copySuccess: guideExampleCopy.ja.copySuccess,
    copyFailure: guideExampleCopy.ja.copyFailure,
    copySample: "コピー",
    exampleTitle: "入力例と図",
    operationGuideLabel: "操作方法",
    screenshotLabel: "操作画面を見る",
    pdfLabel: "PDF での仕上がり",
    downloadTree: "この図の graph.tex を保存",
    headerLabel: "先頭行を切り替える",
    spacingLabel: "縦の間隔",
    originalTree: "書き出したままの設定です。",
    spacedTree: "文字の大きさはそのままで、7 の上下に余白ができます。",
    extraEdge: "N=4 M=5。頂点 4 に重み 2 の自己ループが 1 本増えます。",
    relatedTitle: "関連記事",
    allArticles: "すべての記事",
  },
  en: {
    title: "Reading and drawing graphs | Graph Editor",
    description:
      "How to draw a graph from competitive programming input, and how to put a graph diagram in a LaTeX document with TikZ, with examples you can try.",
    heading: "Articles",
    indexIntro:
      "From contest input to a graph, and from a graph to a typeset LaTeX figure.",
    articlesLink: "Articles",
    skipToContent: "Skip to article content",
    input: guideExampleCopy.en.input,
    result: guideExampleCopy.en.result,
    copy: guideExampleCopy.en.copy,
    rowHint: guideExampleCopy.en.rowHint,
    copySuccess: guideExampleCopy.en.copySuccess,
    copyFailure: guideExampleCopy.en.copyFailure,
    copySample: "Copy",
    exampleTitle: "Input and diagram",
    operationGuideLabel: "Editor steps",
    screenshotLabel: "Show the editor controls",
    pdfLabel: "Typeset PDF",
    downloadTree: "Download graph.tex",
    headerLabel: "Change the first line",
    spacingLabel: "Vertical spacing",
    originalTree: "Look at the weight 7 between vertices 3 and 4.",
    spacedTree: "More space above and below 7, with the same text size.",
    extraEdge: "N=4 M=5. Vertex 4 gains a self-loop of weight 2.",
    relatedTitle: "Related articles",
    allArticles: "All articles",
  },
  "zh-Hans": {
    title: "图的读法与画法 | Graph Editor",
    description:
      "介绍如何粘贴竞赛题的输入直接画出图，以及如何用 TikZ 把图放进 LaTeX 文档，并附有可以试用的示例。",
    heading: "文章",
    indexIntro: "从竞赛题输入画出图，再把图放进 LaTeX 文档。",
    articlesLink: "文章",
    skipToContent: "跳转到文章正文",
    input: guideExampleCopy["zh-Hans"].input,
    result: guideExampleCopy["zh-Hans"].result,
    copy: guideExampleCopy["zh-Hans"].copy,
    rowHint: guideExampleCopy["zh-Hans"].rowHint,
    copySuccess: guideExampleCopy["zh-Hans"].copySuccess,
    copyFailure: guideExampleCopy["zh-Hans"].copyFailure,
    copySample: "复制",
    exampleTitle: "输入示例与图",
    operationGuideLabel: "操作方法",
    screenshotLabel: "查看操作界面",
    pdfLabel: "PDF 排版效果",
    downloadTree: "下载这张图的 graph.tex",
    headerLabel: "切换首行",
    spacingLabel: "纵向间距",
    originalTree: "注意顶点 3 和 4 之间的边权 7。",
    spacedTree: "7 的上下有了更多空间，字号保持不变。",
    extraEdge: "N=4 M=5。顶点 4 多了一条权重为 2 的自环。",
    relatedTitle: "相关文章",
    allArticles: "全部文章",
  },
};

function localizedExample(
  locale: AppLocale,
  slug: ArticleSlug,
): ArticleExample {
  const example = getArticleExample(slug)!;
  const index = guideExamples.findIndex(
    (entry) => entry.id === example.guideExampleId,
  );
  return {
    ...example,
    result: guideExampleCopy[locale].examples[index]!.result,
  };
}

/** Same four edges as the guide, with a problem-specific third header value. */
const extraHeaderInput = guideExamples[0].input.replace("\n", " 2\n");

/** TeX snippets shown in the TikZ article. Every one is compiled in a test document. */
const texSamples = {
  preamble: "\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}",
  document:
    "\\documentclass{article}\n\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}\n\\begin{document}\n\\begin{figure}[htbp]\n  \\centering\n  \\input{graph.tex}\n\\end{figure}\n\\end{document}",
  standalone:
    "\\documentclass[tikz,border=2pt]{standalone}\n\\usetikzlibrary{arrows.meta,shapes.misc}\n\\begin{document}\n\\input{graph.tex}\n\\end{document}",
  spacing: "\\begin{tikzpicture}[x=1cm,y=1.6cm,",
  resize: "\\resizebox{0.6\\linewidth}{!}{\\input{graph.tex}}",
  styles:
    "\\begin{tikzpicture}[x=1cm,y=1cm,\n  ge vertex/.style={rounded rectangle,draw=ge-ink,fill=white,minimum size=0.6cm,line width=0.6pt,inner sep=2pt,outer sep=0.3pt,font=\\small},\n  ge edge/.style={draw=ge-ink,line width=0.6pt},\n  ge label/.style={fill=white,inner sep=1.5pt,font=\\small}]",
  japanese:
    "\\usepackage{luatexja}\n\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}",
} as const;

export const articleSamples = { extraHeaderInput, texSamples };

type ArticleText = Omit<ArticleContent, "example" | "guide">;

const articleText: Record<AppLocale, readonly ArticleText[]> = {
  ja: [
    {
      slug: "edge-list",
      category: "入力と描画",
      title: "競プロの入力を図にするとき、どの行を残す？",
      description:
        "辺が 4 本のはずなのにプレビューでは 5 本。先頭行の数字を一つ消すと、頂点 4 の輪が消えるのはなぜでしょうか。",
      introduction:
        "「読み込み」に貼り付けたら、まず問題文の辺数とプレビューの M を見比べます。下の例で先頭行を「4 4 2」に切り替えると、頂点 4 に見覚えのない輪ができます。",
      sections: [
        {
          id: "article-paste",
          title: "4 辺のはずが 5 辺になる理由",
          paragraphs: [
            "先頭行の `N M K` が「頂点数、辺数、クエリ数」を表す問題を考えます。`4 4 2` のまま貼ると、エディタはこの行も「頂点 4 から 4 へ、重み 2 の辺」と読めてしまいます。",
            "末尾の `2` だけを消すと、`4 4` が頂点数と辺数になり、輪が消えます。`N=4 M=4` に戻ったら「グラフに反映」を押します。",
          ],
        },
        {
          id: "article-formats",
          title: "クエリはどこから？",
          paragraphs: [
            "たとえば「頂点 1 から 3 に行けるか？」という質問も、入力では `1 3` の 1 行です。辺と区別がつかないので、`4 4` の下には辺の 4 行だけを残し、末尾の質問 2 行は貼り付けません。",
            "一方、辺の行の `1 2 5` は、頂点 1 と 2 を結ぶ重み 5 の辺です。重み付きの問題では、この 3 列目は残してください。",
          ],
        },
        {
          id: "article-settings",
          title: "孤立した頂点を残す",
          paragraphs: [
            "5 頂点のうち辺が `1 2` と `2 3` の 2 本だけなら、先頭に `5 2` を付けます。辺だけを貼ると、残りの 2 頂点が存在することは伝わりません。",
            "この例の辺には `0` も `5` も出てきません。孤立しているのが 4 と 5 なら「設定」の「番号」を「1-indexed」に、0 と 4 なら「0-indexed」にしてから読み込みます。",
          ],
        },
        {
          id: "article-troubleshooting",
          title: "矢印がない、木の形が違う",
          paragraphs: [
            "辺の向きは `1 2` だけでは決まりません。1 から 2 への移動だけが許される問題なら、「設定」で「有向」を選びます。",
            "先頭が頂点数だけで、続く各行に数字が 2 個ずつある場合は、問題文の入力欄を見ます。各行が「両端の頂点」なら「木の辺リスト」、「親と重み」なら「重み付き親配列」を「形式」で選びます。",
          ],
        },
      ],
      relatedSlugs: ["tikz-export"],
    },
    {
      slug: "tikz-export",
      category: "資料づくり",
      title: "Graph Editor の図を TikZ で LaTeX に載せる",
      description:
        "重み付きの木を graph.tex に保存し、本文から読み込みます。重みと頂点の間隔も、同じ図で調整してみます。",
      introduction:
        "頂点 3 と 4 の間の「7」が窮屈に見えたら、縦の間隔を変えてみてください。下の図は、同じ木を 2 通りの設定で実際に組版したものです。",
      sections: [
        {
          id: "article-tikz-export",
          title: "図を graph.tex に保存する",
          paragraphs: [
            "上の図から `graph.tex` を保存すれば、そのまま次の手順に進めます。自分の図を使うときは、エディタで「書き出し」→「TikZ (TeX)」→「.tex で保存」を選びます。",
            "`graph.tex` に入っているのは図のコードです。あとで直したくなったら、エディタの「読み込み」で開きます。図を見ながらコードも書き換えるなら、「書き出し」の「TikZを編集」を押します。",
          ],
        },
        {
          id: "article-tikz-document",
          title: "本文の main.tex をコンパイルする",
          paragraphs: [
            "次の内容を `main.tex` として `graph.tex` の隣に置き、`main.tex` をコンパイルします。すでに本文があるなら、プリアンブルに 2 行を足し、図を置きたい位置に `\\input{graph.tex}` を書きます。",
          ],
          samples: [
            { title: "main.tex", code: texSamples.document },
            {
              title: "図だけの PDF が欲しいときの main.tex",
              code: texSamples.standalone,
            },
          ],
        },
        {
          id: "article-tikz-size",
          title: "辺の重みと頂点の間を空ける",
          paragraphs: [
            "最初の図で「y=1cm」と「y=1.6cm」を見比べてください。`graph.tex` の `y=1cm` を `y=1.6cm` に変えると、文字の大きさはそのままで、縦の間隔だけが広がります。",
            "プリアンブルに `\\usepackage{graphicx}` を追加すると、図全体の幅も指定できます。本文幅の 6 割にするには `\\resizebox` で包みます。この方法では文字も一緒に縮むので、小さくしすぎないようにしてください。",
            "見た目はコード冒頭の 3 つのスタイルで決まっています。`ge vertex` が頂点、`ge edge` が辺、`ge label` が重みです。たとえば `ge vertex` の `font=\\small` を `font=\\footnotesize` にすると、すべての頂点の文字が小さくなります。",
          ],
          samples: [
            { title: "縦の間隔を広げる", code: texSamples.spacing },
            { title: "幅に合わせて縮める", code: texSamples.resize },
            { title: "冒頭のスタイル", code: texSamples.styles },
          ],
        },
        {
          id: "article-tikz-japanese",
          title: "日本語のラベルを使う",
          paragraphs: [
            "頂点や重みに日本語を使うときは、LuaLaTeX でコンパイルし、プリアンブルに `luatexja` を加えます。`ltjsarticle` など LuaTeX-ja 用のクラスなら、追加は要りません。",
            "ラベルを `$x_1$` のように `$` で囲むと、PDF では数式になります。それ以外の `\\` や `_` などの記号は自動でエスケープされ、書いたとおりの文字で出ます。",
          ],
          samples: [
            { title: "LuaLaTeX のプリアンブル", code: texSamples.japanese },
          ],
        },
        {
          id: "article-tikz-errors",
          title: "よくあるエラー",
          paragraphs: [
            "`File 'graph.tex' not found` と出たら、本文と同じフォルダに `graph.tex` があるか、保存したファイル名と `\\input` の指定が一致しているかを確認します。",
          ],
          points: [
            "`Unknown arrow tip kind 'Stealth'`：`\\usetikzlibrary` に `arrows.meta` がありません。有向グラフの矢印に使います。",
            "`I do not know the key '/tikz/rounded rectangle'`：`shapes.misc` がありません。頂点の形に使います。",
            "beamer で `\\usetikzlibrary` の行が `Undefined control sequence` になる：beamer は tikz を読み込まないので、`\\usepackage{tikz}` も書きます。",
            "`Unicode character … not set up for use with LaTeX`：pdfLaTeX で日本語をコンパイルしています。LuaLaTeX と `luatexja` を使ってください。",
          ],
        },
      ],
      relatedSlugs: ["edge-list"],
    },
  ],
  en: [
    {
      slug: "edge-list",
      category: "Input and drawing",
      title: "Which lines of a contest input describe the graph?",
      description:
        "Four edges in the problem, five in the preview. Change one number in the header to see where the extra edge comes from.",
      introduction:
        "Compare M in the preview with the number of edges in the problem. Switch the first line below to 4 4 2 and watch vertex 4.",
      sections: [
        {
          id: "article-paste",
          title: "Why four edges become five",
          paragraphs: [
            "The problem gives `N M K`. Here K is a problem parameter. With `4 4 2` on the first line, the editor can read that line as an edge from 4 to itself with weight 2.",
            "Remove the final `2`. Now `4 4` gives the counts and the loop disappears. Check for `N=4 M=4` in Load, then choose Apply to graph.",
          ],
        },
        {
          id: "article-formats",
          title: "Where do the queries start?",
          paragraphs: [
            "If `4 4 2` means four vertices, four edges and two queries, keep `4 4` and the next four lines. A query such as `1 3` looks just like another edge.",
            "On an edge line, keep the third value in `1 2 5` if it gives the weight of the edge from 1 to 2.",
          ],
        },
        {
          id: "article-settings",
          title: "Keep isolated vertices",
          paragraphs: [
            "For five vertices with just two edges, `1 2` and `2 3`, put `5 2` at the top. The two missing vertices cannot be inferred from the edges alone.",
            "Neither `0` nor `5` occurs in those edges. Set Index in Settings to 1 if the isolated vertices are 4 and 5, or to 0 if they are 0 and 4, before loading.",
          ],
        },
        {
          id: "article-troubleshooting",
          title: "Missing arrows or an unexpected tree",
          paragraphs: [
            "The pair `1 2` alone does not specify direction. If travel is only allowed from 1 to 2, choose Directed in Settings.",
            "If N is followed by pairs, check what each pair means. In Format, choose Tree edge list for two endpoints, or Weighted parent list for a parent and a weight.",
          ],
        },
      ],
      relatedSlugs: ["tikz-export"],
    },
    {
      slug: "tikz-export",
      category: "Reports and documents",
      title: "Include a Graph Editor diagram in LaTeX with TikZ",
      description:
        "Save a weighted tree as graph.tex, include it in a document and give the weights more room.",
      introduction:
        "Choose TikZ (TeX) in Export and save graph.tex next to your main document. Here is the weighted tree as it appears in the PDF.",
      sections: [
        {
          id: "article-tikz-export",
          title: "Save graph.tex",
          paragraphs: [
            "Download `graph.tex` from the example above, or choose Export → TikZ (TeX) to save your own diagram.",
            "The exported file contains the picture without a document class. To change it later, open it with Load in Graph Editor. To edit the code beside the drawing, choose Edit TikZ in Export.",
          ],
        },
        {
          id: "article-tikz-document",
          title: "Compile main.tex",
          paragraphs: [
            "Save this as `main.tex` beside `graph.tex` and compile `main.tex`. For an existing document, copy the two preamble lines and put `\\input{graph.tex}` in the body.",
          ],
          samples: [
            { title: "main.tex", code: texSamples.document },
            {
              title: "For a PDF containing just the diagram",
              code: texSamples.standalone,
            },
          ],
        },
        {
          id: "article-tikz-size",
          title: "Give the weights more room",
          paragraphs: [
            "Look at the 7 between vertices 3 and 4. Changing `y=1cm` to `y=1.6cm` in `graph.tex` adds vertical space without changing the text size.",
            "Add `\\usepackage{graphicx}` to the preamble. To fit the text width, wrap the diagram in `\\resizebox`. This scales the text too, so don't shrink it too far.",
            "The look comes from three styles at the start of the code: `ge vertex` for vertices, `ge edge` for edges, and `ge label` for weights. For example, changing `font=\\small` to `font=\\footnotesize` in `ge vertex` makes every vertex label smaller.",
          ],
          samples: [
            { title: "Increase vertical spacing", code: texSamples.spacing },
            { title: "Scale to a width", code: texSamples.resize },
            { title: "Styles at the start", code: texSamples.styles },
          ],
        },
        {
          id: "article-tikz-japanese",
          title: "Japanese labels",
          paragraphs: [
            "For Japanese vertex labels or weights, compile with LuaLaTeX and add `luatexja` to the preamble. LuaTeX-ja classes such as `ltjsarticle` need nothing extra.",
            "A label in dollar signs, such as `$x_1$`, is set as maths in the PDF. Other special characters, such as `\\` and `_`, are escaped automatically and print as you typed them.",
          ],
          samples: [{ title: "LuaLaTeX preamble", code: texSamples.japanese }],
        },
        {
          id: "article-tikz-errors",
          title: "Common errors",
          paragraphs: [
            "If compilation stops, first check that both preamble lines are there. These are the errors you are most likely to see.",
          ],
          points: [
            "`Unknown arrow tip kind 'Stealth'`: `arrows.meta` is missing from `\\usetikzlibrary`. It draws the arrows of directed graphs.",
            "`I do not know the key '/tikz/rounded rectangle'`: `shapes.misc` is missing. It draws the outline of the vertices.",
            "`Undefined control sequence` on the `\\usetikzlibrary` line in beamer: beamer doesn't load tikz, so add `\\usepackage{tikz}` as well.",
            "`Unicode character … not set up for use with LaTeX`: the document has Japanese text and is compiled with pdfLaTeX. Use LuaLaTeX with `luatexja`.",
          ],
        },
      ],
      relatedSlugs: ["edge-list"],
    },
  ],
  "zh-Hans": [
    {
      slug: "edge-list",
      category: "输入与绘图",
      title: "竞赛题的输入，哪些行要留？",
      description:
        "题目只有 4 条边，预览却有 5 条。改一下首行，看看多出来的边从哪里来。",
      introduction:
        "粘贴后，先把预览中的 M 和题目的边数对照一下。把下面的首行切换为 4 4 2，看看顶点 4 旁边多了什么。",
      sections: [
        {
          id: "article-paste",
          title: "4 条边怎么变成了 5 条？",
          paragraphs: [
            "题目首行是 `N M K`，其中 K 是题目特有的参数。直接粘贴 `4 4 2` 时，编辑器会把这一行也当成一条边，从 4 到 4，权重为 2。",
            "删掉最后的 `2`，`4 4` 就表示顶点数和边数，自环也随之消失。在“加载”中确认 `N=4 M=4`，再点“应用到图”。",
          ],
        },
        {
          id: "article-formats",
          title: "查询从哪一行开始？",
          paragraphs: [
            "如果 `4 4 2` 表示 4 个顶点、4 条边和 2 次查询，只保留 `4 4` 和随后的 4 行。像 `1 3` 这样的查询，看起来也像一条边。",
            "如果边的那一行是 `1 2 5`，而 5 表示顶点 1 和 2 之间的边权，就要保留这个值。",
          ],
        },
        {
          id: "article-settings",
          title: "保留孤立顶点",
          paragraphs: [
            "如果有 5 个顶点，只有 `1 2` 和 `2 3` 两条边，在首行加上 `5 2`。只粘贴边无法推断出另外两个顶点。",
            "这两条边中既没有 `0` 也没有 `5`。加载前，如果孤立的是 4 和 5，在“设置”中把“编号”设为 1。如果是 0 和 4，就设为 0。",
          ],
        },
        {
          id: "article-troubleshooting",
          title: "没有箭头，或树的形状不对",
          paragraphs: [
            "单看 `1 2` 无法确定方向。如果只能从 1 走到 2，在“设置”中选择“有向图”。",
            "如果第一行只有 N，后面每行有两个数，先看题目中这两个数的含义。在“格式”中，两端点选“树边列表”，父节点和权重选“带权父节点列表”。",
          ],
        },
      ],
      relatedSlugs: ["tikz-export"],
    },
    {
      slug: "tikz-export",
      category: "报告与文档",
      title: "用 TikZ 把图放进 LaTeX 文档",
      description:
        "把带权树保存为 graph.tex，在主文档中引用，并调整顶点间距，让边权更容易看清。",
      introduction:
        "把“导出”中的格式设为“TikZ (TeX)”，保存为 graph.tex，放在主文档旁边。下图是这棵树在 PDF 中的样子。",
      sections: [
        {
          id: "article-tikz-export",
          title: "保存 graph.tex",
          paragraphs: [
            "从上图下载 `graph.tex`，或在编辑器中选择“导出”→“TikZ (TeX)”来保存自己的图。",
            "导出的文件只有图的代码，没有文档头。以后想修改时，在编辑器的“加载”中打开它即可。想对照着图修改代码时，点击“导出”中的“编辑 TikZ”。",
          ],
        },
        {
          id: "article-tikz-document",
          title: "编译 main.tex",
          paragraphs: [
            "把下面的代码保存为 `main.tex`，和 `graph.tex` 放在同一目录。编译 `main.tex`。已有文档只需复制导言区的两行和正文中的 `\\input{graph.tex}`。",
          ],
          samples: [
            { title: "main.tex", code: texSamples.document },
            {
              title: "只需要图片时，编译这个文件",
              code: texSamples.standalone,
            },
          ],
        },
        {
          id: "article-tikz-size",
          title: "拉开顶点间距",
          paragraphs: [
            "看图中顶点 3 和 4 之间的 7。在 `graph.tex` 中把 `y=1cm` 改为 `y=1.6cm`，就能增加上下间距，同时保持文字大小不变。",
            "在导言区加入 `\\usepackage{graphicx}`。要适应正文宽度，可以用 `\\resizebox` 包起来。这种方法会连文字一起缩小，请不要缩得太小。",
            "外观由代码开头的三个样式决定：`ge vertex` 是顶点，`ge edge` 是边，`ge label` 是边权。例如把 `ge vertex` 中的 `font=\\small` 改为 `font=\\footnotesize`，所有顶点的文字都会变小。",
          ],
          samples: [
            { title: "增大纵向间距", code: texSamples.spacing },
            { title: "按宽度缩放", code: texSamples.resize },
            { title: "开头的样式", code: texSamples.styles },
          ],
        },
        {
          id: "article-tikz-japanese",
          title: "使用中日文标签",
          paragraphs: [
            "顶点或边权中有日文时，用 LuaLaTeX 编译，并在导言区加上 `luatexja`。使用 `ltjsarticle` 等 LuaTeX-ja 文档类时不需要另外添加。中文等其他字符同样需要支持它们的引擎和字体。",
            "用 `$` 括起来的标签（如 `$x_1$`）在 PDF 中会排成公式。其他 `\\`、`_` 等符号会自动转义，按输入的文字显示。",
          ],
          samples: [{ title: "LuaLaTeX 导言区", code: texSamples.japanese }],
        },
        {
          id: "article-tikz-errors",
          title: "常见错误",
          paragraphs: [
            "编译中断时，先确认导言区的两行是否都在。常见的错误和原因如下。",
          ],
          points: [
            "`Unknown arrow tip kind 'Stealth'`：`\\usetikzlibrary` 中缺少 `arrows.meta`。它用于有向图的箭头。",
            "`I do not know the key '/tikz/rounded rectangle'`：缺少 `shapes.misc`。它用于绘制顶点的外形。",
            "在 beamer 中 `\\usetikzlibrary` 那一行报 `Undefined control sequence`：beamer 不会加载 tikz，需要再写上 `\\usepackage{tikz}`。",
            "`Unicode character … not set up for use with LaTeX`：正在用 pdfLaTeX 编译含有中日文的文档。请改用 LuaLaTeX 等支持这些字符的引擎。",
          ],
        },
      ],
      relatedSlugs: ["edge-list"],
    },
  ],
};

const articleGuideAnchors: Record<ArticleSlug, ArticleGuideAnchor> = {
  "edge-list": "guide-import",
  "tikz-export": "guide-export",
};

function articlesForLocale(locale: AppLocale): readonly ArticleContent[] {
  return articleText[locale].map((text) => {
    const anchor = articleGuideAnchors[text.slug];
    const example = localizedExample(locale, text.slug);
    const guideSectionId = anchor.replace("guide-", "");
    const guideSection = guideCopy[locale].sections.find(
      (section) => section.id === guideSectionId,
    )!;
    return {
      ...text,
      example,
      guide: {
        sectionId: anchor,
        label: guideSection.navTitle,
      },
    };
  });
}

export const articlesByLocale: Record<AppLocale, readonly ArticleContent[]> = {
  ja: articlesForLocale("ja"),
  en: articlesForLocale("en"),
  "zh-Hans": articlesForLocale("zh-Hans"),
};

export function getArticles(locale: AppLocale): readonly ArticleContent[] {
  return articlesByLocale[locale];
}

export function getArticle(
  locale: AppLocale,
  slug: string,
): ArticleContent | undefined {
  return articlesByLocale[locale].find((article) => article.slug === slug);
}

export function articleIndexPath(locale: AppLocale): string {
  const prefix = appLocalePaths[locale].replace(/\/$/, "");
  return `${prefix}/articles`;
}

export function articlePath(locale: AppLocale, slug: ArticleSlug): string {
  return `${articleIndexPath(locale)}/${slug}`;
}

export function getArticlesForGuideSection(
  locale: AppLocale,
  sectionId: string,
): readonly ArticleContent[] {
  const anchor = sectionId.startsWith("guide-")
    ? sectionId
    : `guide-${sectionId}`;
  return getArticles(locale).filter(
    (article) => article.guide.sectionId === anchor,
  );
}
