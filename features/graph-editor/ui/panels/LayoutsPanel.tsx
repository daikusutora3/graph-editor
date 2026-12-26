"use client";

import { useId, useMemo } from "react";

import {
  ChoiceButton,
  OptionToggle,
  ControlGroup,
} from "@/components/ui/controls";

import { cn } from "@/lib/utils";

import type { GraphModel } from "../../core/graph/model";
import { useI18n } from "../../i18n/I18nProvider";
import {
  manualLayoutDisabledReasonCode,
  type LayoutKind,
} from "../../layouts/manual-layouts";
import { LayoutGlyph } from "./LayoutGlyph";

const layoutPanelOrder: readonly LayoutKind[] = [
  "force",
  "bfs",
  "spread",
  "tree",
  "dagLayer",
  "bipartite",
  "scc",
  "radial",
  "circle",
  "grid",
  "line",
  "concentric",
];

export function LayoutsPanel({
  graph,
  pending = false,
  showTitle = false,
  onApplyLayout,
  onToggleOffsetEdges,
}: {
  graph: GraphModel;
  pending?: boolean;

  showTitle?: boolean;
  onApplyLayout: (kind: LayoutKind) => void;
  onToggleOffsetEdges: () => void;
}) {
  const { messages } = useI18n();
  const reasonsId = useId();
  // Layouts with the same requirement share one line.
  const requirements = useMemo(() => {
    const groups = new Map<string, LayoutKind[]>();
    for (const kind of layoutPanelOrder) {
      const reason = manualLayoutDisabledReasonCode(kind, graph);
      if (!reason) continue;
      const text = messages.layouts.disabled[reason];
      groups.set(text, [...(groups.get(text) ?? []), kind]);
    }
    return [...groups];
  }, [graph, messages]);
  return (
    <ControlGroup label={showTitle ? messages.chrome.layouts : undefined}>
      <div className="grid grid-cols-3 gap-1.5">
        {layoutPanelOrder.map((kind, index) => {
          const requirement = requirements.findIndex(([, kinds]) =>
            kinds.includes(kind),
          );
          const disabled = requirement >= 0;
          const layout = messages.layouts[kind];

          return (
            <ChoiceButton
              key={kind}
              aria-label={`${layout.label}: ${layout.subtitle}`}
              aria-disabled={disabled ? true : undefined}
              aria-describedby={
                disabled ? `${reasonsId}-${requirement}` : undefined
              }
              variant={disabled ? "disabled" : "choice"}
              className={cn("flex-col", disabled && "bg-transparent")}
              data-tooltip={disabled ? undefined : layout.tooltip}
              data-tooltip-side={
                index % 3 === 0
                  ? "bottom-start"
                  : index % 3 === 2
                    ? "bottom-end"
                    : undefined
              }
              onClick={() => {
                if (!disabled) {
                  onApplyLayout(kind);
                }
              }}
            >
              <LayoutGlyph kind={kind} />
              {layout.label}
            </ChoiceButton>
          );
        })}
      </div>
      {requirements.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs leading-relaxed text-[var(--muted)]">
          {requirements.map(([text, kinds], index) => (
            <li key={text} id={`${reasonsId}-${index}`}>
              {kinds.length < layoutPanelOrder.length ? (
                <span className="font-semibold">
                  {kinds
                    .map((kind) => messages.layouts[kind].label)
                    .join(" / ")}
                  {": "}
                </span>
              ) : null}
              {text}
            </li>
          ))}
        </ul>
      ) : null}
      {pending ? (
        <p
          role="status"
          aria-live="polite"
          className="text-control text-[var(--muted)]"
        >
          {messages.chrome.layoutPending}
        </p>
      ) : null}
      <OptionToggle
        checked={graph.settings.autoEdgeRouting}
        label={messages.chrome.offsetEdges}
        onChange={() => onToggleOffsetEdges()}
      />
    </ControlGroup>
  );
}
