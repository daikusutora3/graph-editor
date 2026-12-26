<h1 align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="" width="36" height="36" />
  Graph Editor
</h1>

<p align="center">
  <strong>競技プログラミングの辺リストを、解説に使える図に。</strong><br />
  ブラウザで頂点を動かし、スライド用の PNG や論文用の TikZ に書き出せます。
</p>

<p align="center">
  <strong><a href="https://graph-editor.daikusutora3.workers.dev/">エディタを開く</a></strong> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/?example=tikz-export">下の木を編集する</a> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/guide">使い方ガイド</a>
</p>

[![重み付きの木をエディタで開く。入力の最終行「3 4 7」と、頂点3と4を結ぶ重み7の辺を青で表示](docs/weighted-tree.svg)](https://graph-editor.daikusutora3.workers.dev/?example=tikz-export)

<p align="center">
  <a href="./README.md">English</a> · <strong>日本語</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

## 木の根を変えてみる

上の図をクリックすると、作業中のグラフを上書きせずに例を編集できます。
パソコンで、図と TikZ のコードの両方から編集してみましょう。

1. 頂点 **3** だけを選び、**配置 → 木** を押します。3 が一番上に移り、1 と 4 がその下に並びます。
2. **T** キーで TikZ を開き、頂点 **4** をドラッグします。コードの `\node` の座標も変わります。
3. コードで辺の重みを `{7}` から `{9}` に変えると、図の数字も変わります。

自分で入力する場合は、**読み込み** に次の4行を貼り付けます。
先頭の `4 3` は頂点数と辺数、続く各行は両端の頂点番号と重みです。
プレビューで **N=4、M=3** を確認して **グラフに反映** を押します。

```text
4 3
1 2 5
1 3 2
3 4 7
```

[問題文のどこまでを貼り付ける？](https://graph-editor.daikusutora3.workers.dev/articles/edge-list) ·
[この木を LaTeX に載せる](https://graph-editor.daikusutora3.workers.dev/articles/tikz-export)

## グラフを描く・調べる

Graph Editor は無料で使えるグラフ理論向けのエディタです。グラフのデータはブラウザ内で処理し、サーバーには送信しません。

- **テストケースを作る** — 79種類のサンプルから、0–1 BFS、負閉路、マッチング、橋・関節点などを検索し、辺リストをコピーできます。21種類はサイズなどを調整でき、木・DAG・連結グラフは同じ乱数シードで再現できます。
- **構造を見せる** — BFS で始点からの距離ごとに並べたり、二部グラフの頂点を左右に分けたりできます。木、DAG、強連結成分（SCC）、円形など、配置は全12種類です。
- **経路を強調する** — 頂点や辺を色分けし、重なる辺はドラッグして曲げられます。有向・無向、重みの有無、0始まり・1始まりを切り替えられ、自己ループや多重辺も扱えます。

## 入力と書き出し

「読み込み」では形式を自動判定します。複数の解釈ができる場合は、形式を指定してプレビューを確認してください。

| 目的                 | 書き出し形式                       | 保存できる内容                                     |
| -------------------- | ---------------------------------- | -------------------------------------------------- |
| 後で編集を続ける     | **JSON**                           | 頂点の位置、色、辺の曲げ、設定を含むグラフ全体     |
| 解説やスライドに貼る | **PNG**                            | 図全体または表示範囲。背景、サイズ、余白を指定可能 |
| LaTeX に組み込む     | **TikZ** (`.tex`)                  | 位置、表示中のラベル、色、矢印、重み、辺の曲げ     |
| プログラムに渡す     | **辺リスト・隣接リスト・隣接行列** | グラフの接続関係と重み                             |

<details>
<summary>読み込める9形式と入力の上限</summary>

例の `/` は改行を表します。

| 形式                         | 入力例・ファイル                                               |
| ---------------------------- | -------------------------------------------------------------- |
| 辺リスト（頂点数と辺数付き） | `4 3` / `1 2 5` / `1 3 2` / `3 4 7`                            |
| 辺の組（ヘッダーなし）       | `1 2` / `2 3`                                                  |
| 木の辺リスト                 | `4` / `1 2` / `1 3` / `3 4`                                    |
| 親配列                       | `4` / `1 1 3`                                                  |
| 重み付き親配列               | `4` / `1 5` / `1 2` / `3 7`                                    |
| 隣接リスト                   | `1: 2 3` / `3: 4`                                              |
| 隣接行列                     | `0 1 1` / `1 0 1` / `1 1 0`                                    |
| Graph Editor JSON            | 「書き出し」で保存した `.json`                                 |
| TikZ                         | `tikzpicture` または [TeX ファイル](public/articles/graph.tex) |

上限は頂点1,000個、辺5,000本です。頂点ラベルと辺の重みはそれぞれ Unicode コードポイントで256文字までです。
文字数を超えたテキスト入力は、該当箇所と行番号を示し、切り詰めずに入力全体を拒否します。
JSON の頂点座標には ±1,000,000,000 以内の有限の数値を指定してください。範囲外の入力で現在のグラフが変わることはありません。

</details>

## TikZ での編集

**書き出し → TikZ (TeX) → TikZを編集**（`T`）で、図とコードを並べて編集できます。
スマートフォンではコードが全画面で開きます。図とコードは「元に戻す」の履歴を共有します。

- 頂点や辺を選ぶと、対応する行が強調されます。図を動かすと必要な箇所だけが更新され、コメントや改行、マクロは残ります。
- コードの入力が少し止まると図が更新されます。書きかけの間は直前の図を保ち、修正が必要な行を示します。

<details>
<summary>手元の TikZ ファイルを開く・LaTeX 文書に取り込む</summary>

「読み込み」で `.tex` や `.tikz` を開くか、コードを貼り付けます。
`\foreach`、`\newcommand`、scope、スタイル、相対位置（`right=of a`）、`edge` などを読み取れます。
`\fill`、`grid`、`child` で描いた木などはコードに残り、図に表示できない命令の件数が出ます。
破線や線の太さもコードに残りますが、画面では同じ線で描画します。[図とコードを同期する仕組み](docs/tikz-view.md)

「書き出し → TikZ (TeX)」で `graph.tex` を保存し、プリアンブルに次の2行を追加します。本文の図を置きたい位置に `\input{graph.tex}` と書きます。

```tex
\usepackage{tikz}
\usetikzlibrary{arrows.meta,shapes.misc}
```

日本語ラベルには LuaLaTeX と `\usepackage{luatexja}` を使います。
`$x_1$` などのラベルは画面には入力どおりに表示し、TeX では数式として組版します。ほかの TeX 特殊文字はエスケープします。
自動生成した図の座標幅は最大 12 cm です。印刷向けの配色と TeX のフォントを使うため、文字幅や辺の経路は画面と異なる場合があります。

編集したコードはそのまま書き出せます。非表示のラベルや番号の開始値なども復元するには、別途 **JSON** を保存してください。

</details>

## ローカルで開発する

[環境構築の手順](docs/development.md#local-setup)に従って Node **26.15.1** と Bun **1.5.0** を用意してください。
このリポジトリ専用の `.local-bin/bun` も使えます。

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

Next.js が表示する URL（通常は `http://localhost:3000`）を開きます。

- 環境診断は `node scripts/toolchain.mjs --doctor`、テスト一覧は `node scripts/toolchain.mjs run test --list` で確認できます。
- 公開ビルドの準備には `node scripts/toolchain.mjs run check:all` を実行してください。

[開発ガイド](docs/development.md) · [変更箇所とテストの対応表](docs/development.md#code-boundaries) · [ドキュメント一覧](docs/README.md) · [llms.txt](public/llms.txt)

Next.js 16 · React 19 · TypeScript · Cytoscape.js · Jotai · Tailwind CSS · Bun

## ライセンス

[MIT](LICENSE)
