# Graph Editor

<p align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="Graph Editor logo" width="112" height="112" />
</p>

<p align="center">
  ブラウザ上でグラフ理論の図を作成・編集・配置・書き出しできるアプリです。
</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

Graph Editor は、グラフのアイデアをすばやく見える形にするための
local-first なブラウザアプリです。問題文の辺リストを貼り付ける、サンプルから始める、レイアウトを整える、テキスト形式や PNG として書き出す、という流れを一つの画面で扱えます。

公開URL: <https://graph-editor.daikusutora3.workers.dev>

使い方ガイド: <https://graph-editor.daikusutora3.workers.dev/guide>

## 特徴

- **すばやい入力**: 辺リスト、隣接リスト、隣接行列、TikZ のコードを貼り付けられます。よくある形式は自動検出します。
- **TikZ のコードでも編集**: 「書き出し」の「TikZを編集」で、今の図のコードを開けます。図で頂点を動かすとコードの座標が変わり、コードを書き換えると図が変わります。コメントや書式はそのまま残ります。
- **グラフ理論向けの設定**: 有向/無向、重み付き/重みなし、0-index/1-index、自己ループ、multi-edge を扱えます。
- **79種類のサンプル**: 基本的なグラフ族に加え、0–1 BFS、負閉路、マッチング、橋・関節点、Functional graph などをすぐ試せます。21種類でサイズや構成を調整でき、乱数シードから木・DAG・連結グラフを再現できます。アルゴリズム名での検索、カテゴリ絞り込み、競プロ用の辺リストコピーにも対応しています。
- **レイアウト機能**: 自動配置、BFS、木、DAG、二部、SCC、放射、円形、格子、直線、同心円、重なり解消レイアウトを使えます。
- **書き出し**: 辺リスト、隣接リスト、隣接行列、JSON、TikZ（TeX）、PNG 画像をコピーまたは保存できます。
- **多言語UI**: 日本語、英語、簡体字中国語に対応しています。

頂点ラベルと辺の重みは、それぞれ Unicode コードポイントで256文字まで使えます。
テキスト入力が超過した場合は対象と行番号を表示し、切り捨てずに入力全体を拒否します。
JSONの頂点座標は有限な ±1,000,000,000 の範囲に限ります。
範囲外のデータを読み込んでも、現在のグラフは変更しません。

## TikZ での編集

「書き出し → TikZ (TeX) → TikZを編集」（ショートカットは `T`）で、グラフを TikZ のコードで編集できます。
パソコンとタブレットではコードと図が並び、スマートフォンでは画面いっぱいにコードが開きます。
図とコードは同じグラフを表し、どちらの変更も「戻す」で取り消せます。

- 図の編集では、コードの必要な部分だけが変わります。自分で書いたスタイル、マクロ、コメント、改行は残ります。選んだ頂点や辺の行には色が付きます。
- コードの編集は、入力が少し止まると図に反映されます。書きかけの間は図をそのまま保ち、直すところを行番号で示します。
- 手元の図も編集できます。コードの欄に貼り付けるか、「読み込み」で `.tex`、`.tikz` ファイルを開いてください。`\foreach`、`\newcommand`、scope、スタイル、相対位置（`right=of a`）、`edge` などを読み取ります。
- `\fill`、`grid`、`child` で書いた木など、図に表示できない記述もコードには残り、コードの下に件数が出ます。破線や線の太さもコードに残りますが、図ではどの線も同じ見た目です。

図とコードをそろえる仕組みは [TikZ での編集](docs/tikz-view.md) にまとめています。

## TeX 文書への取り込み

「書き出し → TikZ (TeX)」でコピー、または `graph.tex` として保存できます。
プリアンブルに次を追加し、本文中に `\input{graph.tex}` を置いてください。

```tex
\usepackage{tikz}
\usetikzlibrary{arrows.meta,shapes.misc}
```

日本語ラベルを使う場合は LuaLaTeX と `\usepackage{luatexja}` が必要です。
`$x_1$` のようなラベルは TeX では数式になり、図には入力したとおりに表示します。ほかの TeX 特殊文字はエスケープします。
位置・表示中のラベル・色・矢印・重み・多重辺・自己ループ・曲げを出力します。
印刷向けの配色と TeX のフォントを使うため、文字幅や自動経路は画面と異なる場合があります。
大きい図は座標の範囲を最大 12 cm に縮めます。コードを編集したときは、その内容を書き出します。
保存した `.tex` は読み込んで続きを編集できます。非表示のラベルや番号の開始値などの設定は残らないため、控えには JSON を使ってください。

## クイックスタート

Node **26.15.1** と Bun **1.5.0** を
[開発環境の設定手順](docs/development.md#local-setup)に従って用意してください。
ランチャーは、このチェックアウト専用の `.local-bin/bun` にも対応しています。

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

Next.js が表示するローカルURLを開きます。通常は `http://localhost:3000` です。

## 技術スタック

- Next.js 16
- React 19
- TypeScript
- Cytoscape.js
- Jotai
- Tailwind CSS
- Bun

## 開発ドキュメント

`node scripts/toolchain.mjs --doctor` で、設定を変更せずに開発環境を診断できます。
[変更箇所とテストの対応表](docs/development.md#code-boundaries)か
`node scripts/toolchain.mjs run test --list` で、実行するテストを選べます。

[ドキュメント一覧](docs/README.md)から、[開発ガイド](docs/development.md)、
変更内容に応じた検証手順、ブラウザでの確認方法、UIの設計指針を参照できます。
公開ビルドの準備には `node scripts/toolchain.mjs run check:all` を実行してください。

## ライセンス

MIT License です。
