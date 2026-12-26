"use client";

import { useStore } from "jotai";
import { Search, X } from "lucide-react";
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { GraphModel } from "../../core/graph/model";
import { useI18n } from "../../i18n/I18nProvider";
import { messagesByLocale } from "../../i18n/messages";
import { matchesSampleQuery } from "../../samples/sample-search";
import {
  sampleGraphCount,
  sampleGraphGroups,
  type SampleGraphGroupKey,
} from "../../samples/registry";
import type { SampleGraphKind } from "../../samples/sample-graphs";
import { graphSettingsAtom } from "../../shell/state/graph-atoms";
import { useApplyGraphModel } from "../../workflows/starter/use-apply-graph-model";
import {
  Button,
  ControlRow,
  Disclosure,
  IconButton,
  Select,
  fieldLabel,
  fieldFocusWithin,
  fieldSurface,
} from "@/components/ui/controls";
import { SAMPLE_GALLERY_GRID_CLASS } from "./sample-gallery-layout";
import { focusAfterContentSwitch } from "../primitives/focus-after-content-switch";
import { surface, textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";
import { type SampleValues, SampleCard } from "./SampleCard";

export function SampleGalleryPane({
  onSampleApplied,
}: {
  onSampleApplied: () => void;
}) {
  const store = useStore();
  const { messages } = useI18n();
  const applyGraphModel = useApplyGraphModel();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const searchId = useId();
  const categoryId = useId();
  useLayoutEffect(() => focusAfterContentSwitch(searchRef.current), []);
  const [sampleQuery, setSampleQuery] = useState("");
  const [category, setCategory] = useState<SampleGraphGroupKey | "all">("all");

  const [settings, setSettings] = useState(() => store.get(graphSettingsAtom));

  const [configurations, setConfigurations] = useState<
    Partial<Record<SampleGraphKind, SampleValues>>
  >({});
  const filteredSampleGroups = useMemo(
    () =>
      sampleGraphGroups
        .filter((group) => category === "all" || group.key === category)
        .map((group) => ({
          ...group,
          samples: group.samples.filter((sample) =>
            matchesSampleQuery(sampleQuery, [
              sample.kind,
              sample.label,
              sample.subtitle,
              sample.searchTerms ?? "",
              ...Object.values(messagesByLocale).flatMap((copy) => [
                copy.samples.group[group.key].label,
                copy.samples.item[sample.kind]?.title ?? "",
                copy.samples.item[sample.kind]?.subtitle ?? "",
              ]),
            ]),
          ),
        }))
        .filter((group) => group.samples.length > 0),
    [category, sampleQuery],
  );
  const filteredSampleCount = filteredSampleGroups.reduce(
    (count, group) => count + group.samples.length,
    0,
  );
  const clearSearch = () => {
    searchRef.current?.focus();
    setSampleQuery("");
  };
  const clearFilters = () => {
    clearSearch();
    setCategory("all");
  };
  const applyModel = useCallback(
    (model: GraphModel) => {
      if (applyGraphModel(model)) onSampleApplied();
    },
    [applyGraphModel, onSampleApplied],
  );
  const updateValues = useCallback(
    (kind: SampleGraphKind, values: SampleValues) => {
      setConfigurations((current) => ({ ...current, [kind]: values }));
    },
    [],
  );

  return (
    <div className="ge-fade-in flex min-h-0 flex-1 flex-col">
      <div className="@container/sample-filters shrink-0 px-4 pt-3.5 pb-3">
        <div className="grid min-w-0 gap-2 @min-[30rem]/sample-filters:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
          <ControlRow
            htmlFor={searchId}
            label={messages.samples.searchAria}
            layout="stacked"
          >
            <div
              className={cn(
                fieldSurface,
                fieldFocusWithin,
                "flex h-8 min-w-0 items-center gap-2 rounded-lg pr-1 pl-2.5 text-[var(--muted)] touch:h-11",
              )}
            >
              <Search className="size-3.5 shrink-0" aria-hidden="true" />
              <input
                ref={searchRef}
                id={searchId}
                type="search"
                name="sample-search"
                value={sampleQuery}
                autoComplete="off"
                onChange={(event) => setSampleQuery(event.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent text-control font-medium text-[var(--text)] outline-none [&::-webkit-search-cancel-button]:appearance-none"
              />
              <output
                className={cn(textStyle.meta, "shrink-0 px-1")}
                aria-live="polite"
              >
                {filteredSampleCount}/{sampleGraphCount}
              </output>
              {sampleQuery ? (
                <IconButton
                  label={messages.samples.clearSearch}
                  size="xs"
                  className="text-[var(--muted)]"
                  onClick={clearSearch}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </IconButton>
              ) : null}
            </div>
          </ControlRow>
          <ControlRow
            htmlFor={categoryId}
            label={messages.samples.category}
            layout="stacked"
          >
            <Select
              id={categoryId}
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as SampleGraphGroupKey | "all")
              }
            >
              <option value="all">{messages.samples.allCategories}</option>
              {sampleGraphGroups.map((group) => (
                <option key={group.key} value={group.key}>
                  {messages.samples.group[group.key].label}
                </option>
              ))}
            </Select>
          </ControlRow>
        </div>
      </div>
      <div
        data-sample-scroll
        tabIndex={0}
        className="ge-scrollbar ge-focus ge-focus-inset flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        <Disclosure label={messages.samples.generationSettings}>
          <div className="flex flex-wrap gap-2">
            <label className="flex min-w-0 flex-[1_1_9rem] flex-col gap-1">
              <span className={fieldLabel}>{messages.settings.direction}</span>
              <Select
                aria-label={messages.settings.direction}
                value={String(settings.directed)}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    directed: event.target.value === "true",
                  })
                }
              >
                <option value="false">{messages.settings.undirected}</option>
                <option value="true">{messages.settings.directed}</option>
              </Select>
            </label>
            <label className="flex min-w-0 flex-[1_1_9rem] flex-col gap-1">
              <span className={fieldLabel}>{messages.settings.weight}</span>
              <Select
                aria-label={messages.settings.weight}
                value={String(settings.weighted)}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    weighted: event.target.value === "true",
                    weightKind: "number",
                  })
                }
              >
                <option value="false">{messages.settings.unweighted}</option>
                <option value="true">{messages.settings.weighted}</option>
              </Select>
            </label>
            <label className="flex min-w-0 flex-[1_1_9rem] flex-col gap-1">
              <span className={fieldLabel}>{messages.settings.indexBase}</span>
              <Select
                aria-label={messages.settings.indexBase}
                value={settings.indexBase}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    indexBase: event.target.value === "1" ? 1 : 0,
                  })
                }
              >
                <option value="0">0-indexed</option>
                <option value="1">1-indexed</option>
              </Select>
            </label>
          </div>
          <p className={textStyle.note}>{messages.samples.requiredSettings}</p>
        </Disclosure>
        {filteredSampleGroups.length > 0 ? (
          filteredSampleGroups.map((group) => (
            <section key={group.key} className="flex shrink-0 flex-col gap-2.5">
              <h3 className="px-0.5 text-control font-semibold text-[var(--text)]">
                {messages.samples.group[group.key].label}
              </h3>
              <div className={SAMPLE_GALLERY_GRID_CLASS}>
                {group.samples.map((sample) => (
                  <SampleCard
                    key={sample.kind}
                    sample={sample}
                    settings={settings}
                    values={configurations[sample.kind]}
                    onValuesChange={updateValues}
                    onApply={applyModel}
                  />
                ))}
              </div>
            </section>
          ))
        ) : (
          <div
            className={cn(
              surface.card,
              "flex flex-col items-center gap-3 px-5 py-8 text-center",
            )}
          >
            <div className="text-sm font-semibold text-[var(--text)]">
              {messages.samples.empty}
            </div>
            <Button variant="secondary" onClick={clearFilters}>
              {messages.samples.clearFilters}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
