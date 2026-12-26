import type { AppLocale } from "@/lib/site-metadata";

export type CopyLabels = {
  copy: string;
  copySuccess: string;
  copyFailure: string;
};

export type ExampleLabels = CopyLabels & { input: string; result: string };

type ReadingCopy = {
  backToTop: string;
  githubLink: string;
  copySample: string;
  rowHint: string;
  example: ExampleLabels;
};

export const readingCopy: Record<AppLocale, ReadingCopy> = {
  ja: {
    backToTop: "ページの先頭へ",
    githubLink: "GitHub でソースコードを見る",
    copySample: "コピー",
    rowHint: "行を選ぶと、対応する辺が太くなります。",
    example: {
      copy: "入力例をコピー",
      copySuccess: "コピーしました",
      copyFailure: "コピーできません。入力例を選択してコピーしてください。",
      input: "入力例",
      result: "描画結果",
    },
  },
  en: {
    backToTop: "Back to top",
    githubLink: "View source on GitHub",
    copySample: "Copy",
    rowHint: "Select a row to highlight its edges.",
    example: {
      copy: "Copy input",
      copySuccess: "Input copied",
      copyFailure: "Could not copy. Select the input and copy it manually.",
      input: "Input",
      result: "Result",
    },
  },
  "zh-Hans": {
    backToTop: "返回顶部",
    githubLink: "在 GitHub 查看源代码",
    copySample: "复制",
    rowHint: "选择一行可突出显示对应的边。",
    example: {
      copy: "复制输入",
      copySuccess: "已复制输入",
      copyFailure: "无法复制。请选中输入内容后手动复制。",
      input: "输入",
      result: "绘图结果",
    },
  },
};
