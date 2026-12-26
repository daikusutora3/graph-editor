import type {
  LayoutDisabledReason,
  LayoutKind,
} from "../../layouts/manual-layouts";
import type { InlineEditErrorCode } from "../../core/graph/edit-values";
import type { GraphExportFormat } from "../../io/export-graph";
import type { ImportFormatKind } from "../../io/import-types";
import type { SampleGraphKind } from "../../samples/sample-graphs";
import type { SampleParameterLabelKey } from "../../samples/sample-parameters";
import type { SampleGraphGroupKey } from "../../samples/registry";
import type { EditorMode } from "../../shell/state/editor-state";

export type Messages = {
  app: {
    title: string;
    authorPrefix: string;
    description: string;
    documentTitle: string;
    documentDescription: string;
  };
  common: {
    close: string;
    delete: string;
    failed: string;
    copied: string;
    copying: string;
    copy: string;
    switchLightMode: string;
    switchDarkMode: string;
  };
  appMenu: {
    label: string;
    open: string;
    github: string;
    reportIssue: string;
    guide: string;
    shareOnX: string;
  };
  toolbar: {
    modes: Record<EditorMode, { label: string; tooltip: string }>;
    undo: string;
    redo: string;
  };
  settings: {
    direction: string;
    undirected: string;
    directed: string;
    weight: string;
    unweighted: string;
    weighted: string;
    indexBase: string;
    arrowSize: string;
    arrows: string;
    arrowSmall: string;
    arrowNormal: string;
    arrowLarge: string;
    snapToGrid: string;
    showNodeLabels: string;
    reverseAllEdges: string;
    language: string;
  };
  starter: {
    paste: string;
    inputLabel: string;
    moreIssues: (count: number) => string;
    sample: string;
    loadingSamples: string;
    samplesLoadFailed: string;
    readingFile: string;
    checkingInput: string;
    fileReadFailed: string;
    fileTooLarge: (limit: number) => string;
    formatLabel: string;
    autoFormat: string;
    applyWithWarnings: string;
    ambiguousTitle: string;
    ambiguousHelp: string;
    needsReview: string;
    formats: Record<ImportFormatKind, string>;
    /** How to write each format; shown above the example in the empty input. */
    formatGuides: Record<ImportFormatKind | "auto", string>;
    exampleLabel: string;
    preview: string;
    previewEmpty: string;
    previewStats: (nodeCount: number, edgeCount: number) => string;
  };
  exportPanel: {
    title: string;
    formatAria: string;
    emptyPlaceholder: string;
    preparing: string;
    exportedAria: (label: string) => string;
    jsonNote: string;
    /** TeX needs more for labels beyond ASCII. */
    tikzNote: (hasUnicode: boolean) => string;
    formats: Record<GraphExportFormat, string>;
  };
  screenshot: {
    title: string;
    scope: string;
    natural: string;
    naturalFixed: string;
    canvasWidth: string;
    canvasHeight: string;
    canvasTooSmall: string;
    background: string;
    imageSize: string;
    details: string;
    fixedLongEdge: string;
    black: string;
    white: string;
    preview: string;
    previewAlt: string;
    previewEmpty: string;
    previewFailed: string;
    previewLoading: string;
    copyFallbackSaved: string;
    copyFailed: string;
    download: string;
    downloadFailed: string;
    emptyGraph: string;
  };
  canvas: {
    rangeSelection: {
      label: string;
      target: string;
      all: string;
      nodes: string;
      edges: string;
      hint: (modifier: string) => string;
    };
    fitGraphTitle: string;
    zoomOut: string;
    resetZoom: (zoomPercent: number) => string;
    zoomIn: string;
    editNodeLabel: string;
    editEdgeWeight: string;
    editEdgeLabel: string;
    nodeName: (label: string) => string;
    unlabeledNode: string;
    selectNode: (name: string) => string;
    /** `value` is the weight in weighted graphs and the label otherwise. */
    selectEdge: (
      source: string,
      target: string,
      value: string,
      weighted: boolean,
    ) => string;
    connectEdgeTo: (name: string) => string;
    sourceSelected: (name: string) => string;
    inlineEditErrors: Record<InlineEditErrorCode, string>;
    resetEdgeCurve: string;
    bendEdgeLeft: string;
    bendEdgeRight: string;
    reverseEdges: string;
    nodeColor: string;
    edgeColor: string;
    colorFor: (kind: "node" | "edge", color: string) => string;
    colors: Record<
      | "paper"
      | "white"
      | "black"
      | "red"
      | "yellow"
      | "blue"
      | "green"
      | "pink",
      string
    >;
  };
  layouts: Record<
    LayoutKind,
    { label: string; subtitle: string; tooltip: string }
  > & {
    disabled: Record<LayoutDisabledReason, string>;
  };
  chrome: {
    openStarter: string;
    load: string;
    toolbar: string;
    layouts: string;
    settings: string;
    menu: string;
    export: string;
    png: string;
    pngShort: string;
    theme: string;
    shortcuts: string;
    offsetEdges: string;
    layoutPending: string;
    clear: string;
    saveAs: (extension: string) => string;
    copy: string;
    copied: string;
    copyFailed: string;
    pngScopeFull: string;
    pngScopeView: string;
    pngTransparent: string;
    pngSize: string;
    pngPadding: string;
    pngSave: string;
    pngSaving: string;
    pngCopy: string;
    pngCopying: string;
    pngCopied: string;
    pngSaved: string;
    pngFailed: string;
    starterTitle: string;
    starterHelp: string;
    starterWaiting: string;
    starterMeta: (nodeCount: number, edgeCount: number) => string;
    starterUseSample: string;
    starterOpenFile: string;
    starterBackToPaste: string;
    starterApply: string;
    starterApplyHint: (keys: string) => string;
    starterSamplesTitle: string;
    emptyCards: Record<
      "paste" | "sample" | "draw",
      { title: string; body: string }
    >;
    nodeHintEmpty: string;
    nodeHintConnect: string;
    edgeHintEmpty: string;
    edgeHintStart: string;
    /** `cancelKey` is left out where there may be no keyboard. */
    edgeHintTarget: (label: string, cancelKey?: string) => string;
    selectHint: string;
    /** `shortcut` is left out where there may be no keyboard. */
    clearedToast: (shortcut?: string) => string;
    selection: {
      node: (label: string) => string;
      nodes: (count: number) => string;
      edge: (source: string, target: string) => string;
      edges: (count: number) => string;
      mixed: (nodeCount: number, edgeCount: number) => string;
      color: string;
      label: string;
      weight: string;
    };
    shortcutGroups: Record<"modes" | "edit" | "view", string>;
    /** The pointer half of a shortcut, as in "Shift + drag". */
    shortcutDrag: string;
    shortcutItems: Record<
      | "select"
      | "node"
      | "edge"
      | "escape"
      | "delete"
      | "undo"
      | "redo"
      | "selectAll"
      | "rangeAll"
      | "rangeNodes"
      | "rangeEdges"
      | "copy"
      | "cut"
      | "paste"
      | "color"
      | "nudge"
      | "nudgeLarge"
      | "editLabel"
      | "fit"
      | "resetZoom"
      | "layouts"
      | "settings"
      | "tikz"
      | "shortcuts",
      string
    >;
  };
  samples: {
    searchAria: string;
    clearSearch: string;
    empty: string;
    category: string;
    allCategories: string;
    clearFilters: string;
    generationSettings: string;
    requiredSettings: string;
    fillParameters: string;
    integerParameters: string;
    updatingPreview: string;
    adjustedParameters: (values: string) => string;
    parameterLabels: Record<SampleParameterLabelKey, string>;
    resetParameters: string;
    copyInput: string;
    copyInputHelp: (indexBase: number, weighted: boolean) => string;
    sizedCreate: string;
    group: Record<SampleGraphGroupKey, { label: string }>;
    item: Partial<
      Record<
        SampleGraphKind,
        {
          title?: string;
          subtitle: string;
        }
      >
    >;
  };
};
