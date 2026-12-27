import type { SampleMessages } from "./types";

export const jaSamples: SampleMessages = {
  searchAria: "名前・アルゴリズムで検索",
  clearSearch: "検索をクリア",
  empty: "該当するサンプルはありません",
  category: "カテゴリ",
  allCategories: "すべてのカテゴリ",
  clearFilters: "絞り込みをクリア",
  generationSettings: "生成設定",
  requiredSettings: "サンプルの特徴に必要な設定は優先されます。",
  fillParameters: "すべての値を入力してください。",
  integerParameters: "0以上の整数を入力してください（全角数字も使えます）。",
  updatingPreview: "プレビューを更新中…",
  adjustedParameters: (values: string) => `適用値: ${values}`,
  parameterLabels: {
    nodes: "頂点数",
    rows: "行",
    columns: "列",
    left: "左の頂点数",
    right: "右の頂点数",
    moveX: "移動 X",
    moveY: "移動 Y",
    rungs: "段数",
    rim: "外周の頂点数",
    path: "道の頂点数",
    triangles: "三角形の数",
    spine: "背骨の頂点数",
    dimension: "次元",
    parts: "部の数",
    outerNodes: "外周の頂点数",
    step: "ステップ",
    edges: "辺数",
    seed: "乱数シード",
  },
  resetParameters: "初期値に戻す",
  copyInput: "辺リストをコピー",
  copyInputHelp: (indexBase: number, weighted: boolean) =>
    `1行目に頂点数と辺数、以降に各辺の両端の頂点番号${weighted ? "と重み" : ""}をコピー（頂点番号は${indexBase}始まり）`,
  sizedCreate: "作成",
  group: {
    basics: {
      label: "基本的なグラフ族",
    },
    extremal: {
      label: "二部・多部・極値",
    },
    structural: {
      label: "構造的グラフクラス",
    },
    planar: { label: "平面・分解・構成" },
    algorithmic: {
      label: "アルゴリズムで使う構造",
    },
    geometric: {
      label: "交差グラフ・幾何表現",
    },
    regular: {
      label: "正則・対称・多面体",
    },
    algebraic: {
      label: "集合・代数的構成",
    },
    small: {
      label: "小さな名前付きグラフ・反例",
    },
  },
  item: {},
};
