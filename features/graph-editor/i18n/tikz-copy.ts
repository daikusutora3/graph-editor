import type { TikzNotice, TikzProblem } from "../io/tikz/tikz-picture";
import type { Locale } from "@/lib/locale";

type TikzCopy = {
  title: string;
  view: string;
  graph: string;
  symbols: string;
  done: string;
  unapplied: string;
  /** Leads back to a text that the drawing cannot follow yet. */
  unfinished: string;
  unfinishedHint: string;
  sourceAria: string;
  copy: string;
  copyDraft: string;
  saveDraft: string;
  copyApplied: string;
  saveApplied: string;
  saveDocument: string;
  documentNote: string;
  fragmentNote: string;
  preamble: string;
  open: string;
  resize: string;
  showSetup: (lines: number) => string;
  hideSetup: (lines: number) => string;
  copyFailure: string;
  saveFailure: string;
  exportDrawing: string;
  wrap: string;
  applied: string;
  applying: string;
  draft: string;
  partial: string;
  next: string;
  notice: Record<TikzNotice["code"], string>;
  /** Opens the text from the export. */
  edit: string;
  emptyNote: string;
  /** For statements that TeX draws and the canvas cannot. */
  notShown: (count: number) => string;
  line: (line: number, text: string) => string;
  discard: string;
  discardHint: string;
  problem: Record<TikzProblem["code"], (detail: string) => string>;
};

const number = (value: string | number) =>
  Number(value).toLocaleString("en-US");

const CLOSING: Record<string, string> = { "[": "]", "{": "}", "(": ")" };

export const tikzCopy = {
  ja: {
    title: "TikZ",
    view: "編集表示",
    graph: "図",
    symbols: "TikZの記号を入力",
    done: "完了",
    unapplied: "図に未反映",
    unfinished: "書きかけのTikZ",
    unfinishedHint: "図に反映されていないTikZがあります",
    sourceAria: "TikZのコード",
    copy: "TikZをコピー",
    copyDraft: "下書きをコピー",
    saveDraft: "下書きを保存",
    copyApplied: "反映済みをコピー",
    saveApplied: "反映済みを保存",
    saveDocument: "原稿全体を保存",
    documentNote: "コピーは最初の図のみ、保存は原稿全体です。",
    fragmentNote:
      "図を原稿に貼り付けるときは、元のパッケージや定義も用意してください。",
    preamble: "プリアンブルをコピー",
    open: "図とコードを開く",
    resize: "TikZの幅を変更",
    showSetup: (lines) => `冒頭の設定を表示（1〜${lines}行）`,
    hideSetup: (lines) => `冒頭の設定を畳む（1〜${lines}行）`,
    copyFailure:
      "コピーできませんでした。コードを選択してコピーするか、.tex で保存してください。",
    saveFailure: "保存できませんでした。コードをコピーしてください。",
    exportDrawing:
      "ここでは図に反映済みのコードを書き出します。書きかけの内容は TikZ の編集画面で保存できます。",
    wrap: "折り返し",
    applied: "図に反映済み",
    applying: "反映中…",
    draft: "図に未反映。書きかけのまま保存できます。",
    partial: "一部の表示が TeX と異なります",
    next: "次の箇所へ",
    notice: {
      "not-drawn": "図に出ない記述です。コードには残ります。",
      "extra-label": "図に表示するラベルは辺ごとに1つです。",
      "mixed-arrows": "矢印の有無は図全体の設定に合わせています。",
      curve: "この線は近い形で表示しています。",
      "label-code": "ラベルの特殊文字を TeX で使える形にしてください。",
      "second-picture": "図に反映するのは最初の tikzpicture だけです。",
    },
    edit: "TikZを編集",
    emptyNote:
      "TikZのコードを貼り付けるか、\\node と \\draw を書くと図になります。",
    notShown: (count) =>
      `図に表示できない記述が${number(count)}か所あります。TikZにはそのまま残ります。`,
    line: (line, text) => `${number(line)}行目：${text}`,
    discard: "図の状態に戻す",
    discardHint: "まだ図に反映されていない変更を取り消します",
    problem: {
      "missing-semicolon": () => "文の終わりに ; を付けてください。",
      "missing-text": () =>
        "ラベルを { } で囲んで書いてください。空のラベルは {} です。",
      "missing-target": () => "線のつなぎ先を書いてください。",
      "missing-end": (name) =>
        `\\begin{${name}} に対応する \\end{${name}} がありません。`,
      unclosed: (open) => `${open} に対応する ${CLOSING[open]} がありません。`,
      unexpected: (word) => `ここにある ${word} を読み取れません。`,
      fullwidth: (character) => `全角の「${character}」を半角にしてください。`,
      "unknown-node": (name) => `「${name}」という名前の頂点がありません。`,
      "bad-position": (position) =>
        position
          ? `位置 ${position} を読み取れません。(1,2) のように書いてください。`
          : "at の後に、位置を (1,2) のように書いてください。",
      "label-too-long": () => "ラベルを256文字以内にしてください。",
      "too-many-nodes": (count) =>
        `頂点が${number(count)}個あります。1,000個以内にしてください。`,
      "too-many-edges": (count) =>
        `辺が${number(count)}本あります。5,000本以内にしてください。`,
      "too-large": () =>
        "大きすぎるため、図に反映できません。数や座標を小さくしてください。",
    },
  },
  en: {
    title: "TikZ",
    view: "Editing view",
    graph: "Graph",
    symbols: "Insert TikZ symbols",
    done: "Done",
    unapplied: "Not applied",
    unfinished: "Unfinished TikZ",
    unfinishedHint: "Some TikZ is not in the drawing yet",
    sourceAria: "TikZ code",
    copy: "Copy TikZ",
    copyDraft: "Copy draft",
    saveDraft: "Save draft",
    copyApplied: "Copy last applied",
    saveApplied: "Save last applied",
    saveDocument: "Save document",
    documentNote: "Copy just the first figure or save the entire document.",
    fragmentNote:
      "Keep the packages and definitions the original figure uses in your document.",
    preamble: "Copy preamble",
    open: "Open graph and code",
    resize: "Resize TikZ panel",
    showSetup: (lines) => `Show setup (lines 1–${lines})`,
    hideSetup: (lines) => `Hide setup (lines 1–${lines})`,
    copyFailure:
      "Could not copy. Select the code and copy it, or save it as a .tex file.",
    saveFailure: "Could not save. Copy the code instead.",
    exportDrawing:
      "This exports the code for the current drawing. Save your unfinished code in the TikZ editor.",
    wrap: "Wrap lines",
    applied: "In sync",
    applying: "Updating…",
    draft: "Not applied. You can save this draft.",
    partial: "Some details differ from TeX",
    next: "Go to next item",
    notice: {
      "not-drawn": "This stays in the code but is hidden in the drawing.",
      "extra-label": "The drawing shows one label per edge.",
      "mixed-arrows": "The drawing uses one arrow setting for all edges.",
      curve: "The drawing approximates this path.",
      "label-code":
        "Check the special characters in this label before running TeX.",
      "second-picture": "Only the first tikzpicture appears in the drawing.",
    },
    edit: "Edit TikZ",
    emptyNote:
      "Paste TikZ code, or write \\node and \\draw, to make a drawing.",
    notShown: (count) =>
      count === 1
        ? "1 command cannot be shown in the drawing. It stays in the TikZ code."
        : `${number(count)} commands cannot be shown in the drawing. They stay in the TikZ code.`,
    line: (line, text) => `Line ${number(line)}: ${text}`,
    discard: "Back to the drawing",
    discardHint: "Undo the changes that are not in the drawing yet",
    problem: {
      "missing-semicolon": () => "End the statement with a semicolon (;).",
      "missing-text": () =>
        "Write the label in braces { }. An empty label is {}.",
      "missing-target": () => "Write where the line goes to.",
      "missing-end": (name) =>
        `The \\begin{${name}} has no matching \\end{${name}}.`,
      unclosed: (open) => `The ${open} has no matching ${CLOSING[open]}.`,
      unexpected: (word) => `Cannot read ${word} here.`,
      fullwidth: (character) =>
        `Type the full-width “${character}” in half width.`,
      "unknown-node": (name) => `There is no node named “${name}”.`,
      "bad-position": (position) =>
        position
          ? `Cannot read the position ${position}. Write it like (1,2).`
          : "Write a position like (1,2) after at.",
      "label-too-long": () => "Keep labels within 256 characters.",
      "too-many-nodes": (count) =>
        `There are ${number(count)} nodes. Keep them within 1,000.`,
      "too-many-edges": (count) =>
        `There are ${number(count)} edges. Keep them within 5,000.`,
      "too-large": () =>
        "Too large to show in the drawing. Use fewer elements or smaller coordinates.",
    },
  },
  "zh-Hans": {
    title: "TikZ",
    view: "编辑视图",
    graph: "图",
    symbols: "插入 TikZ 符号",
    done: "完成",
    unapplied: "尚未同步",
    unfinished: "未完成的 TikZ",
    unfinishedHint: "有 TikZ 内容尚未反映到图中",
    sourceAria: "TikZ 代码",
    copy: "复制 TikZ",
    copyDraft: "复制草稿",
    saveDraft: "保存草稿",
    copyApplied: "复制已应用的代码",
    saveApplied: "保存已应用的代码",
    saveDocument: "保存整个文档",
    documentNote: "复制时只复制第一张图，保存时保留整个文档。",
    fragmentNote: "将图粘贴到文档时，请保留原图所需的宏包和定义。",
    preamble: "复制导言区代码",
    open: "打开图和代码",
    resize: "调整 TikZ 面板宽度",
    showSetup: (lines) => `显示开头的设置（第 1–${lines} 行）`,
    hideSetup: (lines) => `折叠开头的设置（第 1–${lines} 行）`,
    copyFailure: "无法复制。请选中代码后复制，或保存为 .tex 文件。",
    saveFailure: "无法保存。请复制代码。",
    exportDrawing:
      "此处导出的是当前图对应的代码。可在 TikZ 编辑器中保存未完成的内容。",
    wrap: "自动换行",
    applied: "已同步到图中",
    applying: "正在同步…",
    draft: "尚未同步到图中。可以保存草稿。",
    partial: "部分显示与 TeX 不同",
    next: "跳到下一处",
    notice: {
      "not-drawn": "此处内容不会显示在图中，但会保留在代码里。",
      "extra-label": "每条边只显示一个标签。",
      "mixed-arrows": "图中的所有边共用同一项箭头设置。",
      curve: "此处路径以近似形状显示。",
      "label-code": "请检查标签里的特殊字符是否符合 TeX 语法。",
      "second-picture": "图中只显示第一个 tikzpicture。",
    },
    edit: "编辑 TikZ",
    emptyNote: "粘贴 TikZ 代码，或编写 \\node 和 \\draw，即可生成图。",
    notShown: (count) =>
      `有 ${number(count)} 处内容无法显示在图中，但会保留在 TikZ 代码里。`,
    line: (line, text) => `第 ${number(line)} 行：${text}`,
    discard: "恢复为图的状态",
    discardHint: "撤销尚未反映到图中的更改",
    problem: {
      "missing-semicolon": () => "请在语句末尾加上 ;。",
      "missing-text": () => "请用 { } 写出标签，空标签写作 {}。",
      "missing-target": () => "请写出线段连接的目标。",
      "missing-end": (name) => `\\begin{${name}} 缺少对应的 \\end{${name}}。`,
      unclosed: (open) => `${open} 缺少对应的 ${CLOSING[open]}。`,
      unexpected: (word) => `无法识别此处的 ${word}。`,
      fullwidth: (character) => `请将全角的“${character}”改为半角。`,
      "unknown-node": (name) => `没有名为“${name}”的顶点。`,
      "bad-position": (position) =>
        position
          ? `无法识别位置 ${position}，请写成 (1,2) 的形式。`
          : "请在 at 之后以 (1,2) 的形式写出位置。",
      "label-too-long": () => "标签不能超过 256 个字符。",
      "too-many-nodes": (count) =>
        `共有 ${number(count)} 个顶点，请控制在 1,000 个以内。`,
      "too-many-edges": (count) =>
        `共有 ${number(count)} 条边，请控制在 5,000 条以内。`,
      "too-large": () => "内容过大，无法显示在图中。请减少数量或缩小坐标。",
    },
  },
} satisfies Record<Locale, TikzCopy>;
