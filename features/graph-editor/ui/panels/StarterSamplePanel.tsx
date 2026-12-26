"use client";

import { Component, lazy, Suspense, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/controls";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import { SAMPLE_GALLERY_GRID_CLASS } from "../samples/sample-gallery-layout";
import { surface } from "@/components/ui/surfaces";

function createSampleGallery() {
  return lazy(() =>
    import("../samples/SampleGalleryPane").then((module) => ({
      default: module.SampleGalleryPane,
    })),
  );
}

export function StarterSampleBody({
  onSampleApplied,
}: {
  onSampleApplied: () => void;
}) {
  const [attempt, setAttempt] = useState(() => ({
    id: 0,
    Gallery: createSampleGallery(),
  }));
  const retry = () =>
    setAttempt((current) => ({
      id: current.id + 1,
      Gallery: createSampleGallery(),
    }));
  const { Gallery } = attempt;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <SampleGalleryBoundary key={attempt.id} onRetry={retry}>
        <Suspense fallback={<SampleGalleryFallback />}>
          <Gallery onSampleApplied={onSampleApplied} />
        </Suspense>
      </SampleGalleryBoundary>
    </div>
  );
}

class SampleGalleryBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? (
      <SampleGalleryLoadError onRetry={this.props.onRetry} />
    ) : (
      this.props.children
    );
  }
}

function SampleGalleryLoadError({ onRetry }: { onRetry: () => void }) {
  const { locale, messages } = useI18n();
  return (
    <div
      role="alert"
      className="flex min-h-0 flex-1 flex-col items-start gap-3 p-4"
    >
      <p className="m-0 text-control leading-relaxed text-[var(--muted)]">
        {messages.starter.samplesLoadFailed}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        {integrityCopy[locale].retry}
      </Button>
    </div>
  );
}

function SampleGalleryFallback() {
  const { messages } = useI18n();

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-3">
        <div className="ge-skeleton h-9 flex-1 rounded-lg" />
        <div className="ge-skeleton h-4 w-14 rounded-full" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-hidden px-4 pb-4">
        <div className={SAMPLE_GALLERY_GRID_CLASS}>
          {Array.from({ length: 6 }, (_, index) => (
            // The same rows as a sample card, so nothing moves when it arrives.
            <div key={index} className={surface.card}>
              <div className="flex items-center gap-3 p-3">
                <div className="ge-skeleton h-[88px] w-[106px] shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="ge-skeleton h-4 w-2/3 rounded-full" />
                  <div className="ge-skeleton h-3 w-full rounded-full" />
                </div>
              </div>
              <div className="flex justify-between border-t border-[var(--hair)] px-3 py-2">
                <div className="ge-skeleton h-8 w-24 rounded-lg touch:h-11" />
                <div className="ge-skeleton h-8 w-14 rounded-lg touch:h-11" />
              </div>
            </div>
          ))}
        </div>
        <span className="sr-only">{messages.starter.loadingSamples}</span>
      </div>
    </div>
  );
}
