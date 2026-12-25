import type { EditorMode } from "@/features/graph-editor/shell/state/editor-state";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { getImportExample } from "@/features/graph-editor/io/import-examples";
import type { ImportFormatKind } from "@/features/graph-editor/io/import-types";
import type { CodeSample } from "@/components/content/CodeSamples";
import type { AppLocale } from "./site-metadata";

export type GuideSection = {
  id: string;
  navTitle: string;
  title: string;
  description?: string;
  subsections: GuideSubsection[];
};

type GuideSubsection = {
  id: string;
  title: string;
  navTitle?: string;
  text?: string;
  steps?: { title: string; description: string; mode?: EditorMode }[];
  items?: string[];
  formats?: CodeSample[];
  shortcuts?: true;
};

export type GuideCopy = {
  title: string;
  guideLink: string;
  description: string;
  heading: string;
  openApp: string;
  breadcrumbHome: string;
  languages: string;
  languageName: string;
  skipToContent: string;
  backToTop: string;
  footerTitle: string;
  footerDescription: string;
  githubLink: string;
  sections: GuideSection[];
  faqTitle: string;
  faq: { question: string; answer: string }[];
};

function formatRows(locale: AppLocale): CodeSample[] {
  const { formats, formatGuides } = messagesByLocale[locale].starter;
  const order: ImportFormatKind[] = [
    "contest-edge-list",
    "edge-pairs",
    "tree-edge-list",
    "parent-list",
    "weighted-parent-list",
    "adjacency-list",
    "adjacency-matrix",
    "json",
    "tikz",
  ];
  return order.map((format) => ({
    title: formats[format],
    note: formatGuides[format],
    code: getImportExample(format, 1),
  }));
}

export const guideCopy: Record<AppLocale, GuideCopy> = {
  ja: {
    title: "辺リスト・隣接行列からグラフを描画する方法 | Graph Editor",
    guideLink: "使い方ガイド",
    description:
      "Graph Editor の使い方。辺リストと隣接行列の入力例、手描き、自動配置、PNG と JSON の保存、キーボード操作、トラブルの対処を説明します。",
    heading: "使い方ガイド",
    openApp: "エディタに戻る",
    breadcrumbHome: "Graph Editor",
    languages: "ガイドの言語",
    languageName: "日本語",
    skipToContent: "ガイド本文へ移動",
    backToTop: "ページの先頭へ",
    footerTitle: "エディタで試す",
    footerDescription: "入力例かサンプルを読み込めば、すぐに試せます。",
    githubLink: "GitHub でソースコードを見る",
    sections: [
      {
        id: "import",
        navTitle: "データの読み込み",
        title: "テキストやファイルを読み込む",
        subsections: [
          {
            id: "steps",
            title: "読み込みの手順",
            steps: [
              {
                title: "「読み込み」を開く",
                description:
                  "テキストを貼り付けるか、「ファイルを開く」でテキスト、.tex、Graph Editor の JSON のどれかを選びます。",
              },
              {
                title: "形式とプレビューを確認する",
                description:
                  "N は頂点数、M は辺数です。数が合っていても、頂点番号が 0 から始まるか 1 から始まるかを確認します。読み方が複数あるときは「形式」で選びます。",
              },
              {
                title: "「グラフに反映」を押す",
                description:
                  "今の図がプレビューの図に置き換わります。間違えたら「戻す」を押します。",
              },
            ],
          },
          {
            id: "formats",
            title: "対応する入力形式",
            formats: formatRows("ja"),
          },
          {
            id: "weights",
            title: "重みと向き",
            text: "辺リストの 3 列目に数値や文字を書くと、重みとして読み込み、重みありに切り替わります。問題の先頭行が `N M K` で K が問題固有の値なら、`N M` だけを残します。有向グラフにするときは「設定」で「有向」を選びます。",
          },
        ],
      },
      {
        id: "draw",
        navTitle: "頂点と辺の編集",
        title: "頂点を置いて辺でつなぐ",
        description:
          "描画ツールはパソコンでは画面上部、スマートフォンでは画面下部にあります。",
        subsections: [
          {
            id: "tools",
            title: "頂点・辺・選択の使い方",
            navTitle: "頂点・辺・選択",
            steps: [
              {
                mode: "node",
                title: "頂点を置く",
                description:
                  "空いている場所を 2 か所クリックします。スマートフォンではタップします。",
              },
              {
                mode: "edge",
                title: "辺でつなぐ",
                description:
                  "始点、終点の順に選びます。始点を選び直すには、空白をクリックするか Esc を押します。",
              },
              {
                mode: "select",
                title: "選択して動かす",
                description:
                  "頂点をドラッグして移動します。辺をドラッグすると曲がります。編集や削除は画面下の操作バーからできます。",
              },
            ],
          },
          {
            id: "selection",
            title: "範囲選択",
            items: [
              "まとめて選ぶときは、選択モードで Shift を押しながらドラッグします。「選択」の横の ⌄ で、範囲選択の対象を「すべて」「頂点だけ」「辺だけ」から選べます。",
              "Ctrl（Mac は ⌘）+ Shift + ドラッグで頂点だけ、Ctrl（Mac は ⌘）+ Alt + ドラッグで辺だけを範囲選択します。",
            ],
          },
          {
            id: "labels",
            title: "ラベルと重みの編集",
            text: "頂点や辺をダブルクリックするか、1 つ選んで F2 を押します。書き換えたら Enter で確定、Esc で取り消せます。スマートフォンでは、選んだあとに操作バーの鉛筆アイコンをタップします。",
          },
        ],
      },
      {
        id: "appearance",
        navTitle: "色とグラフ設定",
        title: "色、ラベル、グラフの種類を変える",
        description:
          "色で一部を目立たせたり、有向・重み付きに切り替えたりします。",
        subsections: [
          {
            id: "colors",
            title: "頂点と辺の色",
            text: "頂点や辺を選び、画面下の操作バーで色を選びます。複数まとめて変更でき、C キーを押すたびに次の色になります。",
          },
          {
            id: "settings",
            title: "向き・重み・頂点番号",
            items: [
              "「設定」で辺の向きと重みの有無を選びます。頂点番号は「0-indexed」と「1-indexed」から選べます。矢印の大きさと頂点ラベルの表示もここで変えます。",
              "有向グラフでは、辺を選んで「向き反転」を押すと向きが逆になります。すべての辺を逆にするなら「設定」の「全辺を反転」を使います。",
            ],
          },
          {
            id: "bends",
            title: "辺の曲げ方",
            text: "手で曲げた辺は「曲げを戻す」で元の経路に戻ります。右クリックメニューの「左へ曲げる」「右へ曲げる」でも曲げられます。",
          },
          {
            id: "grid",
            title: "グリッドにそろえる",
            text: "「グリッドに吸着」をオンにすると、頂点を動かしたときに位置がそろいます。",
          },
        ],
      },
      {
        id: "layouts",
        navTitle: "サンプルと配置",
        title: "サンプルを試して配置を選ぶ",
        description: "つながりはそのままで、頂点の並べ方だけを変えます。",
        subsections: [
          {
            id: "samples",
            title: "サンプルを選ぶ",
            text: "「読み込み」から「サンプルを使う」を開き、「DAG」で検索します。「Random DAG」で頂点数を 6、辺数を 8 にしてみましょう。「作成」で今の図を置き換えます。入力データだけ欲しいときは「辺リストをコピー」を押すと、今の図を残せます。",
          },
          {
            id: "types",
            title: "配置の選び方",
            text: "頂点を 1 つ選んで「配置」→「木」を押すと、選んだ頂点が根になります。入力例の「重み付きの木」で、頂点 1 と頂点 3 をそれぞれ根にした結果です。",
            items: [
              "迷ったら「自動配置」を選びます。規則的に並べるには「円形」や「格子」、有向非巡回グラフには「DAG」、二部グラフには「二部」が使えます。選べない配置には理由が表示されます。",
              "「BFS層」は始点からの距離ごとに段に、「放射」は距離ごとに同心円状に並べます。先に頂点を 1 つ選んでおくと、その頂点が始点になります。",
              "「SCC」は有向グラフの頂点を強連結成分ごとにまとめます。ほかに「直線」「同心円」「重なり解消」があります。",
            ],
          },
          {
            id: "overlap",
            title: "辺の重なりを避ける",
            text: "「辺をずらして重なりを避ける」をオンにすると、頂点の上を通る辺などを自動で曲げます。それでも重なるときは、頂点を動かすか辺を手で曲げてください。",
          },
          {
            id: "undo",
            title: "元の配置に戻すには",
            text: "「戻す」で直前の配置に戻ります。大きなグラフでは使えない配置があります。",
          },
        ],
      },
      {
        id: "tikz",
        navTitle: "TikZ で編集",
        title: "図を TikZ のコードで編集する",
        description:
          "図は TikZ のコードとしても編集できます。片方を変えると、もう片方にも反映されます。",
        subsections: [
          {
            id: "switch",
            title: "コードを開いて編集する",
            navTitle: "開き方",
            steps: [
              {
                title: "コードを開く",
                description:
                  "「書き出し」で「TikZ (TeX)」を選び、「TikZを編集」を押します。T キーでも開きます。コードは、パソコンでは図の左に並び、スマートフォンでは図と入れ替わります。",
              },
              {
                title: "コードか図を変える",
                description:
                  "座標・ラベル・辺を書き換えると図が変わります。頂点を動かすと、コードの座標も変わります。選んだ頂点や辺の行には色が付きます。",
              },
              {
                title: "コードを閉じる",
                description:
                  "「×」か T キーで、図だけの画面に戻ります。コードに書いたコメントや書式は、図を編集しても残ります。どちらの変更も「戻す」で取り消せます。",
              },
            ],
          },
          {
            id: "paste",
            title: "手持ちの TikZ を開く",
            navTitle: "TikZ を開く",
            text: "「読み込み」か TikZ の欄に、`\\begin{tikzpicture}` から `\\end{tikzpicture}` までを貼り付けます。文書全体を貼り付けると、最初の図を読み取ります。`\\foreach` や `scope`、`right=of` のような相対位置、自分で決めたスタイルも読み取れます。",
          },
          {
            id: "mistakes",
            title: "書きかけや間違いがあるとき",
            navTitle: "間違いの直し方",
            text: "読み取れない行があると、行番号と直し方が出ます。図は直前のまま残り、行を直すと反映されます。直さずに閉じると、図の左上に「書きかけのTikZ」が出て、そこから続きを書けます。書き換えをやめるときは「図の状態に戻す」を押します。",
          },
          {
            id: "limits",
            title: "図に出ない記述",
            text: "`grid`、図形の塗りつぶし、破線、線の太さは図に出ませんが、コードにはそのまま残ります。`\\foreach` で並べた頂点の 1 つを図で動かすと、その部分は 1 行ずつの `\\node` に書き直されます。",
          },
        ],
      },
      {
        id: "export",
        navTitle: "書き出しと保存",
        title: "形式を選んで書き出す",
        description:
          "続きを編集するなら JSON、図として共有するなら PNG が基本です。",
        subsections: [
          {
            id: "json",
            title: "あとで編集するなら JSON",
            navTitle: "JSON",
            text: "「書き出し」で「JSON」を選び、.json ファイルとして保存します。頂点・辺・ラベル・位置・色・辺の曲げ・設定がすべて残り、続きは「読み込み」から開けます。",
          },
          {
            id: "png",
            title: "図を共有するなら PNG",
            navTitle: "PNG",
            text: "「PNG」で範囲（全体か表示範囲）、背景、長辺の長さを決め、プレビューを見てから保存かコピーをします。余白や、今の倍率・固定サイズでの出力は「詳細」で選べます。",
          },
          {
            id: "text",
            title: "つながりだけ書き出すならテキスト",
            navTitle: "テキスト",
            text: "「書き出し」で辺リスト・隣接リスト・隣接行列を選びます。位置・色・辺の曲げは含まれず、独自のラベルは番号に置き換わることがあります。その形式で表せない辺や重みがあるときは、JSON か対応する辺リストを使ってください。",
          },
          {
            id: "tikz",
            title: "TeX 文書に入れるなら TikZ",
            navTitle: "TikZ",
            text: "「TikZ (TeX)」を選び、コードをコピーするか .tex ファイルで保存します。保存したファイルは「読み込み」で開けます。必要なパッケージはコード冒頭のコメントに書いてあります。日本語のラベルは LuaLaTeX と luatexja で組版してください。",
          },
          {
            id: "autosave",
            title: "自動保存とバックアップ",
            text: "編集内容はこのブラウザのローカルストレージに自動で保存されます。保存に失敗したときや別のタブと内容がぶつかったときは、JSON に書き出して手元に残してください。JSON に操作履歴と表示倍率は含まれません。",
          },
        ],
      },
      {
        id: "shortcuts",
        navTitle: "キーボード操作",
        title: "キーボードで操作する",
        description: "Mac では Ctrl を ⌘、Alt を ⌥ に読み替えてください。",
        subsections: [
          {
            id: "keys",
            title: "ショートカット一覧",
            shortcuts: true,
          },
          {
            id: "clipboard",
            title: "コピーと貼り付けについて",
            navTitle: "コピーと貼り付け",
            text: "Ctrl / ⌘ + C・X・V は、エディタ内で選んだ頂点や辺のコピー・切り取り・貼り付けです。問題文などのテキストは「読み込み」に貼り付けます。",
          },
        ],
      },
      {
        id: "touch",
        navTitle: "画面移動とタッチ",
        title: "表示の移動とスマートフォンでの操作",
        description:
          "スマートフォンでは、右下のスライダーのアイコンを押すと「配置」と「設定」が開きます。",
        subsections: [
          {
            id: "pan",
            title: "表示の移動と拡大・縮小",
            navTitle: "移動と拡大・縮小",
            text: "キャンバスの空白をドラッグすると表示が動きます。スマートフォンでは 2 本指で拡大・縮小と移動ができます。",
          },
          {
            id: "edit",
            title: "タップとドラッグで編集",
            navTitle: "タップとドラッグ",
            items: [
              "頂点は「頂点」で空白をタップ、辺は「辺」で 2 つの頂点を順にタップして追加します。",
              "「選択」で頂点や辺をタップすると操作バーが出て、色・ラベル・削除を選べます。ドラッグすれば頂点の移動や辺の曲げもできます。",
            ],
          },
          {
            id: "fit",
            title: "グラフ全体を表示",
            text: "右下の「グラフを表示領域に戻す」か Shift+1 で全体を表示します。スマートフォンでは、グラフが画面の外に出ると右下にこのボタンが現れます。",
          },
        ],
      },
    ],
    faqTitle: "困ったときは",
    faq: [
      {
        question: "読み込み結果が思ったものと違うときは？",
        answer:
          "辺の本数が合わないときは、テストケース数や末尾のクエリを除きます。孤立した頂点が消えるときは、辺の前に「頂点数 辺数」の行を加えてください。",
      },
      {
        question: "データはどこに保存されますか？",
        answer:
          "このブラウザのローカルストレージに保存されます。サーバーには送られず、ほかのブラウザや端末とも同期しません。サイトデータを消すとグラフも消えるので、大事なものは JSON で書き出しておいてください。",
      },
      {
        question: "自動保存に失敗したり、別タブと競合したりしたときは？",
        answer:
          "作業中の内容は画面に残っています。まず「今のグラフを保存」で手元に保存してください。保存の失敗なら「再試行」、別タブとの競合なら内容を見比べて「別タブの内容を使う」を選べます。自動保存が使えない環境では、JSON で保存しながら作業してください。",
      },
      {
        question: "グラフの大きさに上限はありますか？",
        answer:
          "1,000 頂点、5,000 辺までです。ラベルなどの文字列は 256 文字、テキスト入力は 1,000,000 文字、JSON は 2,000,000 文字まで扱えます。大きなグラフでは一部の配置が使えず、辺の回避や重なり解消をしても重なりが残ることがあります。",
      },
      {
        question: "画像やテキストをコピーできないときは？",
        answer:
          "ブラウザのクリップボード権限によってはコピーできません。PNG は「保存」、テキストはファイルとして保存してください。選んだ形式でグラフを表せないときは、JSON など別の形式にします。",
      },
      {
        question: "グラフが表示されないときは？",
        answer:
          "画面の外にあるだけなら、全体表示で戻ります。表示エラーが出ているときは、JSON で保存してから「再試行」を押してください。サンプルの読み込みに失敗したときも再試行でき、貼り付け画面に戻って続けることもできます。",
      },
      {
        question: "利用に料金や登録は必要ですか？",
        answer:
          "無料で、登録もいりません。ソースコードは GitHub で公開しています。",
      },
    ],
  },
  en: {
    title: "Draw graphs from edge lists and adjacency matrices | Graph Editor",
    guideLink: "User guide",
    description:
      "Learn Graph Editor with edge-list and matrix examples, manual editing, automatic layouts, PNG and JSON exports, keyboard shortcuts, and troubleshooting.",
    heading: "User guide",
    openApp: "Back to editor",
    breadcrumbHome: "Graph Editor",
    languages: "Guide language",
    languageName: "English",
    skipToContent: "Skip to guide content",
    backToTop: "Back to top",
    footerTitle: "Try it in the editor",
    footerDescription: "Load an example or a sample to try it right away.",
    githubLink: "View source on GitHub",
    sections: [
      {
        id: "import",
        navTitle: "Load data",
        title: "Load text or a file",
        description:
          "Paste text or open a file, check the preview, then apply it.",
        subsections: [
          {
            id: "steps",
            title: "Loading a graph",
            steps: [
              {
                title: "Open Load",
                description:
                  "Paste text, or use Open file to pick a text file, a .tex file, or a Graph Editor JSON file.",
              },
              {
                title: "Check the format and preview",
                description:
                  "The format is detected for you. If the input fits more than one format, pick one in Format. Numbering from 0 or 1 is guessed too, so check the labels in the preview.",
              },
              {
                title: "Choose Apply to graph",
                description:
                  "Your current graph is replaced by the preview. If there are warnings, read them first. Undo brings the previous graph back.",
              },
            ],
          },
          {
            id: "formats",
            title: "All supported input formats",
            formats: formatRows("en"),
          },
          {
            id: "weights",
            title: "Weights and direction",
            text: "A third column in an edge list is read as a weight (a number or text) and turns weights on. If the header is `N M K` and K is a problem parameter, keep only `N M`. For a directed graph, choose Directed in Settings.",
          },
        ],
      },
      {
        id: "draw",
        navTitle: "Edit nodes and edges",
        title: "Place nodes and connect them",
        description:
          "The drawing tools are at the top on desktop and at the bottom on phones.",
        subsections: [
          {
            id: "tools",
            title: "Node, Edge and Select",
            steps: [
              {
                mode: "node",
                title: "Place nodes",
                description:
                  "Click or tap two empty spots on the canvas to place two nodes.",
              },
              {
                mode: "edge",
                title: "Draw an edge",
                description:
                  "Pick the source, then the target. In a directed graph the arrow points from source to target. Click empty space or press Esc to stop.",
              },
              {
                mode: "select",
                title: "Select and move",
                description:
                  "Drag a node to move it, or an edge to bend it. Selecting either shows the action bar at the bottom, where you can edit or delete it.",
              },
            ],
          },
          {
            id: "selection",
            title: "Box selection",
            items: [
              "To select several items, hold Shift and drag in Select mode. The ⌄ next to Select sets whether box selection picks everything, nodes only, or edges only.",
              "Ctrl (⌘ on Mac) + Shift + drag selects only nodes; Ctrl (⌘ on Mac) + Alt + drag selects only edges.",
            ],
          },
          {
            id: "labels",
            title: "Edit labels and weights",
            text: "Double-click a node or edge, or select one and press F2. Press Enter to save or Esc to cancel. On a phone, select the item and tap the pencil on the action bar.",
          },
        ],
      },
      {
        id: "appearance",
        navTitle: "Colors and settings",
        title: "Change colors, labels, and graph settings",
        description:
          "Color parts of the graph, or switch it to directed or weighted.",
        subsections: [
          {
            id: "colors",
            title: "Node and edge colors",
            text: "Select one or more nodes or edges and pick a color in the action bar, or press C to cycle through the colors.",
          },
          {
            id: "settings",
            title: "Direction, weights and numbering",
            items: [
              "In Settings, choose directed or undirected, weighted or unweighted, and `0-indexed` or `1-indexed`. Arrow size and node labels are set there too.",
              "In a directed graph, select an edge and choose Reverse to flip it. Reverse all edges in Settings flips every edge.",
            ],
          },
          {
            id: "bends",
            title: "Bending edges",
            text: "Reset curve undoes a manual bend. You can also bend an edge with Bend left and Bend right in the right-click menu.",
          },
          {
            id: "grid",
            title: "Snap to grid",
            text: "Turn on Snap to grid to line nodes up as you move them.",
          },
        ],
      },
      {
        id: "layouts",
        navTitle: "Samples and layouts",
        title: "Try a sample and choose a layout",
        description: "Rearrange nodes without changing how they connect.",
        subsections: [
          {
            id: "samples",
            title: "Choose a sample",
            text: "In Load, choose Use a sample and search for “DAG”. In Random DAG, set Nodes to 6 and Edges to 8. Create replaces the current graph. To keep your drawing and use just the data, choose Copy edge list.",
          },
          {
            id: "types",
            title: "Choose a layout",
            text: "Select one node and choose Layout → Tree to make it the root. Here is the weighted tree from the examples, first with node 1 as the root and then with node 3.",
            items: [
              "Start with Auto layout, or use Circle or Grid for regular spacing. Use DAG for directed acyclic graphs and Bipartite for bipartite graphs. Unavailable layouts show the reason.",
              "BFS layers puts nodes in rows by distance from a start node; Radial puts those rows on circles. Select a node first to make it the start.",
              "SCC groups a directed graph by strongly connected component. Line, Concentric, and Fix overlap are also available.",
            ],
          },
          {
            id: "overlap",
            title: "Avoid overlapping edges",
            text: "With Offset overlapping edges on, edges that would cross a node are bent around it where possible. If something still overlaps, move a node or bend the edge by hand.",
          },
          {
            id: "undo",
            title: "Going back",
            text: "Undo returns to the previous layout. Some layouts are unavailable for large graphs.",
          },
        ],
      },
      {
        id: "tikz",
        navTitle: "Edit as TikZ",
        title: "Edit the drawing as TikZ code",
        description:
          "You can also edit your graph as TikZ code. A change in one shows up in the other.",
        subsections: [
          {
            id: "switch",
            title: "Open and edit the code",
            navTitle: "Opening the code",
            steps: [
              {
                title: "Open the code",
                description:
                  "In Export, choose TikZ (TeX) and then Edit TikZ, or press T. On desktop the code sits beside the drawing; on phones it takes its place.",
              },
              {
                title: "Change the code or the drawing",
                description:
                  "Edit a coordinate, label, or edge, and the drawing follows. Move a node, and its coordinate in the code changes. The lines of selected nodes and edges are highlighted.",
              },
              {
                title: "Close the code",
                description:
                  "Press × or T to go back to the drawing alone. Your comments and formatting stay in the code while you draw. Undo takes back changes made on either side.",
              },
            ],
          },
          {
            id: "paste",
            title: "Open TikZ code you already have",
            navTitle: "Open TikZ code",
            text: "Paste everything from `\\begin{tikzpicture}` to `\\end{tikzpicture}` into Load or the TikZ panel. If you paste a whole document, its first picture is read. Loops with `\\foreach`, `scope`, relative positions such as `right=of`, and your own styles are supported.",
          },
          {
            id: "mistakes",
            title: "Unfinished lines and mistakes",
            navTitle: "Fixing mistakes",
            text: "If a line cannot be read, the editor shows its number and how to fix it. The drawing stays as it was and follows again once the line is fixed. If you close the code before that, Unfinished TikZ at the top left of the drawing takes you back to it. To give up your changes, choose Back to the drawing.",
          },
          {
            id: "limits",
            title: "What the drawing does not show",
            text: "Grids, filled shapes, dashes, and line widths do not appear in the drawing, but they stay in the code. If you move one of the nodes that a `\\foreach` places, that loop is written out as one `\\node` per line.",
          },
        ],
      },
      {
        id: "export",
        navTitle: "Export and save",
        title: "Export your graph",
        description:
          "Use JSON to keep editing later, and PNG to share a picture.",
        subsections: [
          {
            id: "json",
            title: "JSON to keep editing",
            navTitle: "JSON",
            text: "In Export, choose JSON and save the .json file. It keeps nodes, edges, labels, positions, colors, bends, and settings; open it with Load to continue.",
          },
          {
            id: "png",
            title: "PNG to share a picture",
            navTitle: "PNG",
            text: "In PNG, choose the whole graph or the current view, then the background and the length of the long edge. Check the preview, and save or copy it. More options has the padding, and sizing by the current zoom or a fixed canvas.",
          },
          {
            id: "text",
            title: "Text for the connections only",
            navTitle: "Text",
            text: "In Export, choose Edge list, Adjacency list, or Adjacency matrix. Positions, colors, and bends are left out, and custom labels may become numbers. If a format can't express your edges or weights, use JSON or a matching edge list.",
          },
          {
            id: "tikz",
            title: "TikZ for TeX documents",
            navTitle: "TikZ",
            text: "Choose TikZ (TeX), then copy the code or save a .tex file, which Load can open again. The packages you need are listed in the comments at the top. Japanese labels need LuaLaTeX with luatexja; other Unicode labels need a suitable engine and fonts.",
          },
          {
            id: "autosave",
            title: "Autosave and backups",
            text: "Your work is saved automatically in this browser's local storage. If saving fails or another tab changes the graph, export it as JSON to keep a copy. JSON does not include undo history or the current zoom.",
          },
        ],
      },
      {
        id: "shortcuts",
        navTitle: "Keyboard shortcuts",
        title: "Work with the keyboard",
        description:
          "Use these keys on the canvas. On Mac, use ⌘ for Ctrl and ⌥ for Alt.",
        subsections: [
          {
            id: "keys",
            title: "Keyboard shortcuts",
            shortcuts: true,
          },
          {
            id: "clipboard",
            title: "About copy and paste",
            text: "Ctrl / ⌘ + C, X, and V copy, cut, and paste nodes and edges inside the editor. To bring in text from elsewhere, paste it into Load.",
          },
        ],
      },
      {
        id: "touch",
        navTitle: "View and touch controls",
        title: "Move the view and work on a phone",
        description:
          "On a phone, tap the sliders at the bottom right to open Layout and Settings.",
        subsections: [
          {
            id: "pan",
            title: "Pan and zoom",
            text: "Drag empty canvas to pan. On a phone, use two fingers to zoom and pan.",
          },
          {
            id: "edit",
            title: "Tap and drag to edit",
            items: [
              "In Node, tap empty space to add a node; in Edge, tap two nodes in turn to connect them.",
              "In Select, tap a node or edge to bring up the action bar for color, label, and delete. Drag to move nodes or bend edges.",
            ],
          },
          {
            id: "fit",
            title: "Fit graph to view",
            text: "Choose Fit graph to view at the bottom right or press Shift+1. On phones, the button appears when the graph moves off screen.",
          },
        ],
      },
    ],
    faqTitle: "Troubleshooting",
    faq: [
      {
        question: "Why does my input produce a different graph?",
        answer:
          "Pick the format yourself, then check the counts on the first line, the number of columns, and whether numbering starts at 0 or 1. Look at the warnings and preview before applying. Directed or undirected is set in Settings.",
      },
      {
        question: "Where is my graph saved?",
        answer:
          "In this browser's local storage. Nothing is sent to a server, and it doesn't sync to other browsers or devices. Clearing this site's data deletes it, so export anything important as JSON.",
      },
      {
        question:
          "What should I do if autosave fails or another tab changes the graph?",
        answer:
          "Your work stays on screen. Choose Save my graph first to download a JSON copy. Then use Retry for a failed save, or compare and choose Use the other tab's graph for a conflict. Where autosave isn't available, save JSON files as you go.",
      },
      {
        question: "How large can a graph be?",
        answer:
          "Up to 1,000 nodes and 5,000 edges. Labels and other text fields hold up to 256 characters; pasted text up to 1,000,000 characters and JSON up to 2,000,000. Large graphs can't use some layouts, and a few overlaps may remain after automatic routing.",
      },
      {
        question: "What if copying an image or text fails?",
        answer:
          "Your browser's clipboard permissions may block it. Save the PNG, or download the text as a file instead. If the chosen format can't express the graph, switch to one that can, such as JSON.",
      },
      {
        question: "What if I cannot see the graph?",
        answer:
          "If it's just off screen, fit it to view. If a display error appears, save a JSON copy and choose Retry. A sample that fails to load can be retried too, or you can go back to pasting.",
      },
      {
        question: "Do I need to pay or create an account?",
        answer: "It's free and needs no account. The source code is on GitHub.",
      },
    ],
  },
  "zh-Hans": {
    title: "用边列表和邻接矩阵绘制图形 | Graph Editor",
    guideLink: "使用指南",
    description:
      "Graph Editor 使用方法：边列表和矩阵输入示例、手动编辑、自动布局、PNG 与 JSON 保存、键盘操作及常见问题处理。",
    heading: "使用指南",
    openApp: "返回编辑器",
    breadcrumbHome: "Graph Editor",
    languages: "指南语言",
    languageName: "简体中文",
    skipToContent: "跳转到指南正文",
    backToTop: "返回顶部",
    footerTitle: "在编辑器中试一试",
    footerDescription: "加载输入示例或预设示例，马上就能试用。",
    githubLink: "在 GitHub 查看源代码",
    sections: [
      {
        id: "import",
        navTitle: "加载数据",
        title: "加载文本或文件",
        description: "粘贴文本或打开文件，确认预览后再应用。",
        subsections: [
          {
            id: "steps",
            title: "加载步骤",
            steps: [
              {
                title: "打开“加载”",
                description:
                  "粘贴文本，或用“打开文件”选择文本文件、.tex 文件或 Graph Editor 的 JSON。",
              },
              {
                title: "检查格式和预览",
                description:
                  "格式会自动识别；如果输入符合多种格式，在“格式”中重新选择。编号从 0 还是 1 开始也会自动推断，请在预览里核对标签。",
              },
              {
                title: "点击“应用到图”",
                description:
                  "当前的图会被预览内容替换。有警告时先看清内容再应用；应用后也能用“撤销”恢复。",
              },
            ],
          },
          {
            id: "formats",
            title: "支持的输入格式",
            formats: formatRows("zh-Hans"),
          },
          {
            id: "weights",
            title: "权重与方向",
            text: "边列表第三列的数字或文字会作为权重读入，并自动切换为带权。如果首行是 `N M K`，且 K 是题目特有的参数，只保留 `N M`。需要有向图时，在“设置”中选“有向”。",
          },
        ],
      },
      {
        id: "draw",
        navTitle: "编辑顶点和边",
        title: "放置顶点，再用边连接",
        description: "绘图工具在电脑屏幕上方，手机屏幕下方。",
        subsections: [
          {
            id: "tools",
            title: "使用顶点、边和选择工具",
            steps: [
              {
                mode: "node",
                title: "放置顶点",
                description: "在画布空白处点击两个位置，分别放置两个顶点。",
              },
              {
                mode: "edge",
                title: "连接两个顶点",
                description:
                  "依次选择起点和终点，有向图会画出从起点指向终点的箭头。点空白处或按 Esc 可以取消。",
              },
              {
                mode: "select",
                title: "选中并移动",
                description:
                  "拖动顶点可以移动，拖动边可以弯曲。选中后，在屏幕下方的操作栏里编辑或删除。",
              },
            ],
          },
          {
            id: "selection",
            title: "框选",
            items: [
              "选择模式下按住 Shift 拖动即可框选多个元素。“选择”旁的 ⌄ 用来切换框选范围：全部、仅顶点或仅边。",
              "Ctrl（Mac 为 ⌘）+ Shift + 拖动仅选择顶点；Ctrl（Mac 为 ⌘）+ Alt + 拖动仅选择边。",
            ],
          },
          {
            id: "labels",
            title: "编辑标签和权重",
            text: "双击顶点或边，或选中一个后按 F2。按 Enter 确认，按 Esc 取消。在手机上，选中后点操作栏中的铅笔图标。",
          },
        ],
      },
      {
        id: "appearance",
        navTitle: "颜色与设置",
        title: "修改颜色、标签和图设置",
        description: "给部分元素上色，或切换成有向图、带权图。",
        subsections: [
          {
            id: "colors",
            title: "顶点和边的颜色",
            text: "选中一个或多个顶点或边，在下方操作栏中选择颜色。每按一次 C 换一种颜色。",
          },
          {
            id: "settings",
            title: "方向、权重和顶点编号",
            items: [
              "在“设置”中选择边的方向、是否带权，以及编号从 0 还是 1 开始。箭头大小和顶点标签也在这里设置。",
              "有向图中选中一条边即可反转方向；要反转所有边，用“设置”里的“反转全部边”。",
            ],
          },
          {
            id: "bends",
            title: "弯曲边",
            text: "“重置弯曲”可以撤销手动弯曲。右键菜单的“向左弯曲”“向右弯曲”也能弯曲边。",
          },
          {
            id: "grid",
            title: "对齐网格",
            text: "开启“吸附到网格”后，移动顶点时会自动对齐。",
          },
        ],
      },
      {
        id: "layouts",
        navTitle: "示例与布局",
        title: "试用示例并选择布局",
        description: "连接关系不变，只改变顶点的排列。",
        subsections: [
          {
            id: "samples",
            title: "选择示例",
            text: "在“加载”中点“使用示例”，试着搜索“DAG”。选“随机 DAG”，把顶点数设为 6、边数设为 8。点击“创建”会替换当前图。如果只需要输入数据，点“复制边列表”即可保留当前图。",
          },
          {
            id: "types",
            title: "选择布局",
            text: "选中一个顶点，点击“布局”→“树”，这个顶点就会成为根。下图是前面的带权树分别以顶点 1 和顶点 3 为根的结果。",
            items: [
              "可以先试“自动布局”，或用“圆形”“网格”规则排列。有向无环图用“DAG”，二分图用“二分图”。无法使用的布局会显示原因。",
              "“BFS 分层”按到起点的距离分层排列，“放射”把各层排成同心圆。先选中一个顶点，它就会作为起点。",
              "“SCC”把有向图按强连通分量分组。另外还有“直线”“同心圆”“消除重叠”。",
            ],
          },
          {
            id: "overlap",
            title: "避免边重叠",
            text: "开启“错开重叠的边”后，穿过顶点的边会尽量自动绕开。仍有重叠时，移动顶点或手动弯曲边即可。",
          },
          {
            id: "undo",
            title: "恢复原来的布局",
            text: "“撤销”可回到上一次的布局。大型图无法使用部分布局。",
          },
        ],
      },
      {
        id: "tikz",
        navTitle: "用 TikZ 编辑",
        title: "用 TikZ 代码编辑图",
        description: "图也可以用 TikZ 代码编辑。改动其中一方，另一方也会更新。",
        subsections: [
          {
            id: "switch",
            title: "打开并编辑代码",
            navTitle: "打开方法",
            steps: [
              {
                title: "打开代码",
                description:
                  "在“导出”中选择“TikZ (TeX)”，再点击“编辑 TikZ”，也可以按 T 键。在电脑上，代码显示在图的左侧；在手机上，代码会取代图。",
              },
              {
                title: "修改代码或图",
                description:
                  "改动坐标、标签或边，图会随之变化。移动顶点时，代码中的坐标也会改变。选中的顶点和边所在的行会高亮显示。",
              },
              {
                title: "关闭代码",
                description:
                  "点击“×”或按 T 键，回到只有图的画面。在图上编辑时，代码中的注释和格式会保留。两边的改动都可以用“撤销”取消。",
              },
            ],
          },
          {
            id: "paste",
            title: "打开已有的 TikZ 代码",
            navTitle: "打开 TikZ",
            text: "把从 `\\begin{tikzpicture}` 到 `\\end{tikzpicture}` 的内容粘贴到“加载”或 TikZ 面板。如果粘贴整篇文档，会读取其中的第一张图。`\\foreach`、`scope`、`right=of` 这样的相对位置以及自定义样式都能识别。",
          },
          {
            id: "mistakes",
            title: "有未写完或写错的行时",
            navTitle: "修改错误",
            text: "如果某一行无法识别，会显示行号和修改方法。图保持原样，改好后就会更新。如果没改完就关闭代码，图的左上角会出现“未完成的 TikZ”，点击它即可继续。想放弃这些改动时，点击“恢复为图的状态”。",
          },
          {
            id: "limits",
            title: "图中不显示的内容",
            text: "`grid`、填充的图形、虚线和线宽不会显示在图中，但会原样留在代码里。如果在图上移动用 `\\foreach` 排列的某个顶点，这部分会改写成每行一个 `\\node`。",
          },
        ],
      },
      {
        id: "export",
        navTitle: "导出与保存",
        title: "选择格式导出",
        description: "以后还要编辑就用 JSON，作为图片分享就用 PNG。",
        subsections: [
          {
            id: "json",
            title: "用 JSON 保存以便再编辑",
            navTitle: "JSON",
            text: "在“导出”中选择“JSON”，保存为 .json 文件。顶点、边、标签、位置、颜色、弯曲和设置都会保留，之后从“加载”打开即可继续。",
          },
          {
            id: "png",
            title: "用 PNG 分享图像",
            navTitle: "PNG",
            text: "在“PNG”中选择范围（整张图或当前视图）、背景和长边长度，看过预览后保存或复制。留白以及按当前缩放或固定画布输出，可在“更多选项”中设置。",
          },
          {
            id: "text",
            title: "只导出连接关系时用文本",
            navTitle: "文本",
            text: "在“导出”中选择边列表、邻接表或邻接矩阵。位置、颜色和弯曲不会导出，自定义标签可能变成编号。若该格式表示不了某些边或权重，请改用 JSON 或对应的边列表。",
          },
          {
            id: "tikz",
            title: "放进 TeX 文档时用 TikZ",
            navTitle: "TikZ",
            text: "选择“TikZ (TeX)”，复制代码或保存为 .tex 文件，之后可从“加载”打开。需要的宏包写在代码开头的注释里。中文等标签需要支持这些字符的引擎和字体。",
          },
          {
            id: "autosave",
            title: "自动保存和备份",
            text: "编辑内容会自动保存在当前浏览器的本地存储中。保存失败或与其他标签页冲突时，请导出 JSON 留一份副本。JSON 不包含撤销历史和缩放状态。",
          },
        ],
      },
      {
        id: "shortcuts",
        navTitle: "键盘快捷键",
        title: "使用键盘操作",
        description:
          "以下快捷键适用于画布。在 Mac 上，Ctrl 对应 ⌘，Alt 对应 ⌥。",
        subsections: [
          {
            id: "keys",
            title: "快捷键列表",
            shortcuts: true,
          },
          {
            id: "clipboard",
            title: "关于复制与粘贴",
            text: "Ctrl / ⌘ + C、X、V 用于在编辑器内复制、剪切、粘贴顶点和边。题目等外部文本请粘贴到“加载”。",
          },
        ],
      },
      {
        id: "touch",
        navTitle: "视图与触控",
        title: "移动视图并在手机上编辑",
        description: "在手机上，点右下角的滑块图标即可打开“布局”和“设置”。",
        subsections: [
          {
            id: "pan",
            title: "平移和缩放",
            text: "拖动画布空白处即可平移。手机上用双指缩放和平移。",
          },
          {
            id: "edit",
            title: "轻触和拖动编辑",
            items: [
              "“顶点”模式下轻触空白处添加顶点，“边”模式下依次轻触两个顶点来连接。",
              "“选择”模式下轻触顶点或边会出现操作栏，可以改颜色、改标签或删除。拖动可移动顶点或弯曲边。",
            ],
          },
          {
            id: "fit",
            title: "显示整张图",
            text: "点击右下角的“适应视图”或按 Shift+1 即可显示全图。在手机上，图移出屏幕时，右下角会出现此按钮。",
          },
        ],
      },
    ],
    faqTitle: "常见问题",
    faq: [
      {
        question: "为什么加载结果与预期不同？",
        answer:
          "先手动选定格式，再检查首行的顶点数和边数、每行的列数，以及编号从 0 还是 1 开始。应用前看一下警告和预览。有向或无向在“设置”中切换。",
      },
      {
        question: "图保存在哪里？",
        answer:
          "保存在当前浏览器的本地存储中。不会上传到服务器，也不会同步到其他浏览器或设备。清除本站数据会一并删除，重要的图请导出 JSON。",
      },
      {
        question: "自动保存失败或与另一个标签页冲突怎么办？",
        answer:
          "当前内容仍在屏幕上。先用“保存当前的图”下载一份。保存失败可点重试；与其他标签页冲突时，比较内容后再选“使用另一个标签页的图”。无法自动保存时，边编辑边保存 JSON 文件。",
      },
      {
        question: "图的大小有上限吗？",
        answer:
          "最多 1,000 个顶点、5,000 条边。标签等文本最多 256 个字符，粘贴的文本最多 1,000,000 个字符，JSON 最多 2,000,000 个字符。大型图无法使用部分布局，自动布线后也可能残留少量重叠。",
      },
      {
        question: "无法复制图像或文本怎么办？",
        answer:
          "可能是浏览器的剪贴板权限限制了复制。请改为保存 PNG，或把文本下载为文件。如果所选格式表示不了这张图，换成 JSON 等格式。",
      },
      {
        question: "看不到图怎么办？",
        answer:
          "只是跑出屏幕的话，用适应视图即可找回。出现显示错误时，先保存 JSON 再重试。示例加载失败也能重试，或回到粘贴界面继续。",
      },
      {
        question: "需要付费或注册吗？",
        answer: "免费，无需注册。源代码在 GitHub 上公开。",
      },
    ],
  },
};

export const guideExampleCopy: Record<
  AppLocale,
  {
    heading: string;
    navTitle: string;
    copy: string;
    rowHint: string;
    copySuccess: string;
    copyFailure: string;
    input: string;
    result: string;
    examples: readonly {
      navTitle: string;
      title: string;
      description: string;
      result: string;
    }[];
  }
> = {
  ja: {
    heading: "テキストからグラフを描く",
    navTitle: "入力例と図",
    copy: "入力例をコピー",
    rowHint: "行を選ぶと、対応する辺が太くなります。",
    copySuccess: "コピーしました",
    copyFailure: "コピーできません。入力例を選択してコピーしてください。",
    input: "入力例",
    result: "描画結果",
    examples: [
      {
        navTitle: "辺リスト",
        title: "辺リスト",
        description:
          "1 行目の `4 4` は「頂点が 4 個、辺が 4 本」。次の `1 2` は頂点 1 と 2 をつなぐ辺です。残りの 3 本で三角形ができます。",
        result: "4 頂点、4 辺のグラフです。1–2、2–3、2–4、3–4 を結びます。",
      },
      {
        navTitle: "隣接行列",
        title: "隣接行列",
        description:
          "図と同じ番号にするには、読み込む前に「設定」の「番号」を「1-indexed」にします。1 行目の `0 1 1` は、頂点 1 が 2 と 3 につながるという意味です。",
        result:
          "3 頂点、3 辺のグラフです。すべての頂点同士がつながる三角形になります。",
      },
      {
        navTitle: "重み付きの木",
        title: "重み付きの木",
        description:
          "`1 2 5` の最後の 5 が辺の重みです。図のように 1 を根にするには、読み込んだあと頂点 1 だけを選んで「配置」→「木」を押します。",
        result:
          "4 頂点、3 辺の木です。1–2 の重みが 5、1–3 が 2、3–4 が 7 です。",
      },
    ],
  },
  en: {
    heading: "Example inputs",
    navTitle: "Inputs and diagrams",
    copy: "Copy input",
    rowHint: "Select a row to highlight its edges.",
    copySuccess: "Input copied",
    copyFailure: "Could not copy. Select the input and copy it manually.",
    input: "Input",
    result: "Result",
    examples: [
      {
        navTitle: "Edge list",
        title: "Draw a graph from an edge list",
        description:
          "The first line, `4 4`, gives the number of vertices and edges; each line after that is one edge.",
        result: "4 vertices and 4 edges: 1–2, 2–3, 2–4, and 3–4.",
      },
      {
        navTitle: "Adjacency matrix",
        title: "Convert an adjacency matrix to a graph",
        description:
          "Choose 1-indexed in Settings before loading to match the diagram. The first row, `0 1 1`, connects vertex 1 to vertices 2 and 3.",
        result:
          "3 vertices and 3 edges form a triangle, with every pair connected.",
      },
      {
        navTitle: "Weighted tree",
        title: "Draw a weighted tree",
        description:
          "The third column gives the edge weight. Select vertex 1, then choose Layout → Tree to place it at the root.",
        result:
          "A tree with 4 vertices and 3 edges: 1–2 has weight 5, 1–3 has weight 2, and 3–4 has weight 7.",
      },
    ],
  },
  "zh-Hans": {
    heading: "输入示例",
    navTitle: "输入示例与图形",
    copy: "复制输入",
    rowHint: "选择一行可突出显示对应的边。",
    copySuccess: "已复制输入",
    copyFailure: "无法复制。请选中输入内容后手动复制。",
    input: "输入",
    result: "绘图结果",
    examples: [
      {
        navTitle: "边列表",
        title: "用边列表绘制图形",
        description:
          "格式为“带顶点数和边数的边列表”。第一行 `4 4` 是顶点数和边数，之后每行是一条边。",
        result: "4 个顶点、4 条边：1–2、2–3、2–4 和 3–4。",
      },
      {
        navTitle: "邻接矩阵",
        title: "将邻接矩阵转换为图形",
        description:
          "加载前在“设置”中选择“从 1 开始编号”，使编号和图中一致。第一行 `0 1 1` 表示顶点 1 与 2、3 相连。",
        result: "3 个顶点、3 条边组成三角形，每对顶点之间都有连接。",
      },
      {
        navTitle: "带权树",
        title: "绘制带权树",
        description:
          "格式为“带顶点数和边数的边列表”，第三列是权重。选中顶点 1，再选择“布局”→“树”，让它成为根节点。",
        result: "4 个顶点、3 条边的树：1–2 的权重为 5，1–3 为 2，3–4 为 7。",
      },
    ],
  },
};
