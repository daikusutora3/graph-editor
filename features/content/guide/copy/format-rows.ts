import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { getImportExample } from "@/features/graph-editor/io/import-examples";
import type { ImportFormatKind } from "@/features/graph-editor/io/import-types";
import type { CodeSample } from "../../shared/CodeSamples";
import type { Locale } from "@/lib/locale";

export function formatRows(locale: Locale): CodeSample[] {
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
