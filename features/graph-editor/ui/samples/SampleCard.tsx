"use client";

import { Copy, RotateCcw } from "lucide-react";
import {
  type FocusEvent,
  memo,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { copyTextToClipboard } from "../../adapters/browser/file-actions";
import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { useI18n } from "../../i18n/I18nProvider";
import { exportEdgeList } from "../../io/export-edge-list";
import {
  getSampleParameters,
  normalizeSampleParameterInput,
  normalizeSampleParameters,
  type SampleParameter,
} from "../../samples/sample-parameters";
import type { SampleGraphItem } from "../../samples/registry";
import {
  createParameterizedSampleGraph,
  type SampleGraphKind,
} from "../../samples/sample-graphs";
import {
  Button,
  IconButton,
  TextInput,
  fieldLabel,
} from "@/components/ui/controls";
import { SampleGraphPreview } from "./SampleGraphPreview";
import { surface } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

export type SampleValues = Record<string, string>;

export const SampleCard = memo(function SampleCard({
  sample,
  settings,
  values,
  onValuesChange,
  onApply,
}: {
  sample: SampleGraphItem;
  settings: GraphSettings;
  values?: SampleValues;
  onValuesChange: (kind: SampleGraphKind, values: SampleValues) => void;
  onApply: (model: GraphModel) => void;
}) {
  const { locale, messages } = useI18n();
  const title = messages.samples.item[sample.kind]?.title ?? sample.label;
  const subtitle =
    messages.samples.item[sample.kind]?.subtitle ??
    (locale === "ja" ? sample.subtitle : sample.label);
  const parameters = useMemo(
    () => getSampleParameters(sample.kind),
    [sample.kind],
  );
  const defaults = useMemo(
    () =>
      Object.fromEntries(
        parameters.map((parameter) => [
          parameter.key,
          String(parameter.defaultValue),
        ]),
      ),
    [parameters],
  );
  const rawValues = values ?? defaults;
  const parametersChanged = parameters.some(
    (parameter) => rawValues[parameter.key] !== defaults[parameter.key],
  );
  const normalized = useMemo(
    () => normalizeSampleParameters(sample.kind, rawValues),
    [sample.kind, rawValues],
  );
  const deferredValues = useDeferredValue(normalized);
  const previewUpdating = deferredValues !== normalized;
  const missingValue = parameters.some(
    (parameter) => !rawValues[parameter.key]?.trim(),
  );
  const invalidValue = parameters.some((parameter) => {
    const value = normalizeSampleParameterInput(rawValues[parameter.key] ?? "");
    return value !== "" && !/^\d+$/.test(value);
  });
  const adjustments = parameters
    .filter(
      (parameter) =>
        Number(
          normalizeSampleParameterInput(rawValues[parameter.key] ?? ""),
        ) !== normalized[parameter.key],
    )
    .map(
      (parameter) =>
        `${messages.samples.parameterLabels[parameter.key]} = ${normalized[parameter.key]}`,
    );
  const previewRef = useRef<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [copyStatus, setCopyStatus] = useState<
    "idle" | "copying" | "copied" | "failed"
  >("idle");
  const copyVersion = useRef(0);
  const isComposingRef = useRef(false);
  const noticeId = useId();
  const adjustmentsId = useId();
  useEffect(() => {
    const element = previewRef.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      {
        root: element.closest("[data-sample-scroll]"),
        rootMargin: "320px 0px",
      },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);
  const model = useMemo(
    () =>
      visible
        ? createParameterizedSampleGraph(sample.kind, deferredValues, settings)
        : null,
    [visible, sample.kind, deferredValues, settings],
  );
  useEffect(() => {
    copyVersion.current += 1;
    setCopyStatus("idle");
  }, [rawValues, settings]);
  useEffect(() => {
    if (copyStatus !== "copied" && copyStatus !== "failed") return;
    const timeout = window.setTimeout(() => setCopyStatus("idle"), 2400);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);
  const currentModel = () =>
    createParameterizedSampleGraph(sample.kind, normalized, settings);
  const copyHelp = model
    ? messages.samples.copyInputHelp(
        model.settings.indexBase,
        model.settings.weighted,
      )
    : undefined;
  const copyInput = async () => {
    const version = ++copyVersion.current;
    setCopyStatus("copying");
    const copied = await copyTextToClipboard(exportEdgeList(currentModel()));
    if (version === copyVersion.current) {
      setCopyStatus(copied ? "copied" : "failed");
    }
  };

  return (
    <form
      data-sample-kind={sample.kind}
      aria-label={title}
      noValidate
      className={cn(
        surface.card,
        "@container/sample-card relative flex flex-col overflow-hidden",
      )}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          (isComposingRef.current ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229)
        ) {
          event.preventDefault();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (
          !isComposingRef.current &&
          !missingValue &&
          !invalidValue &&
          !previewUpdating
        )
          onApply(currentModel());
      }}
    >
      <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 p-2.5 @min-[300px]/sample-card:grid-cols-[106px_minmax(0,1fr)] @min-[300px]/sample-card:gap-3 @min-[300px]/sample-card:p-3">
        <span
          ref={previewRef}
          className={cn(
            surface.drawing,
            "grid h-[76px] w-[88px] place-items-center overflow-hidden rounded-lg @min-[300px]/sample-card:h-[88px] @min-[300px]/sample-card:w-[106px]",
          )}
        >
          {model && !missingValue && !invalidValue && !previewUpdating ? (
            <SampleGraphPreview
              model={model}
              sampleKind={sample.kind}
              width={98}
              height={76}
              className="h-auto w-[80px] @min-[300px]/sample-card:w-[98px]"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span
            className={cn(
              "text-control leading-tight font-semibold break-words text-[var(--text)] @min-[300px]/sample-card:text-sm",
              parametersChanged && "pr-6 touch:pr-8",
            )}
          >
            {title}
          </span>
          <span className="text-xs leading-snug [overflow-wrap:anywhere] text-[var(--muted)]">
            {subtitle}
          </span>
          <span
            id={noticeId}
            aria-live="polite"
            className="text-xs leading-snug text-[var(--muted)] tabular-nums"
          >
            {missingValue ? (
              messages.samples.fillParameters
            ) : invalidValue ? (
              messages.samples.integerParameters
            ) : previewUpdating ? (
              messages.samples.updatingPreview
            ) : model ? (
              <span data-sample-stats>
                {messages.starter.previewStats(
                  model.nodes.length,
                  model.edges.length,
                )}
                {model.settings.directed
                  ? ` · ${messages.settings.directed}`
                  : ""}
                {model.settings.weighted
                  ? ` · ${messages.settings.weighted}`
                  : ""}
              </span>
            ) : null}
          </span>
        </span>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--hair)] px-3 py-2">
        {parameters.map((parameter) => (
          <CardNumberInput
            key={parameter.key}
            parameter={parameter}
            label={messages.samples.parameterLabels[parameter.key]}
            value={rawValues[parameter.key] ?? ""}
            describedBy={`${noticeId} ${adjustmentsId}`}
            onChange={(value) =>
              onValuesChange(sample.kind, {
                ...rawValues,
                [parameter.key]: value,
              })
            }
          />
        ))}
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="sm"
            disabled={
              missingValue ||
              invalidValue ||
              previewUpdating ||
              copyStatus === "copying"
            }
            aria-label={`${title}: ${messages.samples.copyInput}`}
            aria-description={copyHelp}
            tooltip={copyHelp}
            tooltipSide="top-start"
            onClick={() => {
              void copyInput();
            }}
          >
            <Copy className="size-3.5" aria-hidden="true" />
            <span role="status">
              {copyStatus === "copied"
                ? messages.common.copied
                : copyStatus === "failed"
                  ? messages.common.failed
                  : copyStatus === "copying"
                    ? messages.common.copying
                    : messages.samples.copyInput}
            </span>
          </Button>
          {parametersChanged ? (
            // Shown in the card's corner, so this row keeps its place.
            <IconButton
              size="sm"
              className="absolute top-1.5 right-1.5"
              label={`${title}: ${messages.samples.resetParameters}`}
              tooltip={messages.samples.resetParameters}
              tooltipSide="top"
              onClick={(event) => {
                // This button disappears, so keep focus on the card.
                event.currentTarget.form
                  ?.querySelector<HTMLButtonElement>("[type='submit']")
                  ?.focus({ preventScroll: true });
                onValuesChange(sample.kind, defaults);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
            </IconButton>
          ) : null}
          <Button
            type="submit"
            disabled={missingValue || invalidValue || previewUpdating}
            aria-label={`${title}: ${messages.samples.sizedCreate}`}
            size="sm"
            variant="secondary"
            className="px-3"
          >
            {messages.samples.sizedCreate}
          </Button>
        </div>
        <div
          id={adjustmentsId}
          className="w-full text-xs leading-snug text-[var(--muted)] empty:hidden"
          aria-live="polite"
        >
          {adjustments.length > 0 &&
          !missingValue &&
          !invalidValue &&
          !previewUpdating ? (
            <p data-sample-adjustments>
              {messages.samples.adjustedParameters(adjustments.join(", "))}
            </p>
          ) : null}
        </div>
      </div>
    </form>
  );
});

function CardNumberInput({
  parameter,
  label,
  value,
  describedBy,
  onChange,
}: {
  parameter: SampleParameter;
  label: string;
  value: string;
  describedBy: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 items-center gap-2">
      <span className={fieldLabel}>{label}</span>
      <span className="w-14 shrink-0 touch:w-16">
        <TextInput
          type="text"
          inputMode="numeric"
          value={value}
          aria-label={label}
          aria-describedby={describedBy}
          aria-invalid={!/^\d+$/.test(normalizeSampleParameterInput(value))}
          title={`${parameter.min}–${parameter.max}${parameter.step > 1 ? ` (step ${parameter.step})` : ""}`}
          onFocus={selectInputValueOnFocus}
          onChange={(event) => onChange(event.target.value)}
          className="font-mono tabular-nums"
        />
      </span>
    </label>
  );
}

function selectInputValueOnFocus(event: FocusEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const valueOnFocus = input.value;
  window.requestAnimationFrame(() => {
    if (document.activeElement === input && input.value === valueOnFocus)
      input.select();
  });
}
