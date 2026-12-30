"use client";

import {
  Component,
  lazy,
  Suspense,
  type ComponentType,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/controls";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";

/** A warm panel can render synchronously, even after it has been unmounted. */
export function createPanelLoader<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
) {
  let loaded: ComponentType<Props> | undefined;
  const request = async () => {
    const Panel = await load();
    loaded = Panel;
    return { default: Panel };
  };
  return {
    create: () => loaded ?? lazy(request),
    async preload() {
      // Only successful imports are retained. Opening can retry a failed hint.
      if (!loaded) await request().catch(() => {});
    },
  };
}

/** A rejected lazy import needs a new component type on retry. */
export class LazyPanel<Props extends object> extends Component<
  {
    loader: ReturnType<typeof createPanelLoader<Props>>;
    panelProps: Props;
    fallback: ReactNode;
    renderError: (retry: () => void) => ReactNode;
  },
  { failed: boolean; Panel: ComponentType<Props> }
> {
  override state = { failed: false, Panel: this.props.loader.create() };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private retry = () => {
    this.setState({ failed: false, Panel: this.props.loader.create() });
  };

  override render() {
    const { renderError, fallback, panelProps } = this.props;
    if (this.state.failed) return renderError(this.retry);
    const Panel: ComponentType<Props> = this.state.Panel;
    return (
      <Suspense fallback={fallback}>
        <Panel {...panelProps} />
      </Suspense>
    );
  }
}

export function PanelLoadStatus({
  label,
  retry,
}: {
  label: string;
  retry?: () => void;
}) {
  const { messages, locale } = useI18n();
  return retry ? (
    <div role="alert" className="flex items-center gap-3">
      {messages.common.failed}
      <Button variant="secondary" onClick={retry}>
        {integrityCopy[locale].retry}
      </Button>
    </div>
  ) : (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="ge-skeleton h-9 rounded-lg"
    />
  );
}
