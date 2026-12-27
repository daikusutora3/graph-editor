"use client";

import {
  Component,
  lazy,
  Suspense,
  type ComponentType,
  type ReactNode,
} from "react";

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
    preload() {
      // Only successful imports are retained. Opening can retry a failed hint.
      if (!loaded) void request().catch(() => {});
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
