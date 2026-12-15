import type { AppLocale } from "./site-metadata";

export const guideVisualCopy: Record<
  AppLocale,
  {
    intro: string;
    drag: string;
    nudgeLarge: string;
    root: (vertex: number) => string;
    result: (vertex: number) => string;
  }
> = {
  ja: {
    drag: "ドラッグ",
    nudgeLarge: "頂点を大きく移動",
    intro:
      "「読み込み」に下の例を貼り付けて、頂点数と辺数を確認します。「グラフに反映」を押すと今の図が置き換わります。",
    root: (vertex) => `頂点 ${vertex} を根にした木`,
    result: (vertex) =>
      vertex === 1
        ? "頂点 1 の子は 2 と 3。3 の子は 4。"
        : "頂点 3 の子は 1 と 4。1 の子は 2。",
  },
  en: {
    drag: "Drag",
    nudgeLarge: "Move nodes further",
    intro:
      "Paste an example into Load and check the vertex and edge counts. Apply to graph replaces your current graph with the preview.",
    root: (vertex) => `Root at node ${vertex}`,
    result: (vertex) =>
      vertex === 1
        ? "Node 1 has children 2 and 3. Node 3 has child 4."
        : "Node 3 has children 1 and 4. Node 1 has child 2.",
  },
  "zh-Hans": {
    drag: "拖动",
    nudgeLarge: "大步移动顶点",
    intro:
      "把下面的示例粘贴到“加载”中，核对顶点数和边数。点击“应用到图”会用预览中的图替换当前的图。",
    root: (vertex) => `以顶点 ${vertex} 为根`,
    result: (vertex) =>
      vertex === 1
        ? "顶点 1 的子节点是 2 和 3，3 的子节点是 4。"
        : "顶点 3 的子节点是 1 和 4，1 的子节点是 2。",
  },
};
