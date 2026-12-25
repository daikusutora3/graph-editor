import type { TikzProblem } from "../io/tikz/tikz-picture";
import type { Locale } from "./locale";

type TikzCopy = {
  viewLabel: string;
  views: { visual: string; tikz: string };
  /** On the tab, while the drawing lacks something that was typed. */
  waiting: string;
  sourceAria: string;
  copy: string;
  copyFailure: string;
  /** Goes from the export to the TikZ tab. */
  edit: string;
  note: string;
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
    viewLabel: "編集方法",
    views: { visual: "ビジュアル", tikz: "TikZ" },
    waiting: "図に反映されていないTikZがあります",
    sourceAria: "TikZのコード",
    copy: "TikZをコピー",
    copyFailure:
      "コピーできませんでした。コードを選択してコピーするか、「書き出し」からファイルに保存してください。",
    edit: "TikZを編集",
    note: "図とTikZのどちらを編集しても、もう一方に反映されます。",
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
    viewLabel: "Editing view",
    views: { visual: "Visual", tikz: "TikZ" },
    waiting: "Some TikZ is not in the drawing yet",
    sourceAria: "TikZ code",
    copy: "Copy TikZ",
    copyFailure:
      "Could not copy. Select the code and copy it, or save it as a file under Export.",
    edit: "Edit TikZ",
    note: "Edit the drawing or the TikZ code. Each follows the other.",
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
    viewLabel: "编辑方式",
    views: { visual: "可视化", tikz: "TikZ" },
    waiting: "有 TikZ 内容尚未反映到图中",
    sourceAria: "TikZ 代码",
    copy: "复制 TikZ",
    copyFailure: "无法复制。请选中代码后复制，或在“导出”中保存为文件。",
    edit: "编辑 TikZ",
    note: "编辑图或 TikZ 代码，另一方都会同步更新。",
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
