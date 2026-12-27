import { mock } from "bun:test";
import * as React from "react";

// Import the hook under test after installing the mock. Each suite has its
// own Bun process. React elements and the JSX runtime remain real.
export function installHookHarness() {
  let currentHarness;
  let nextId = 0;
  mock.module("react", () => ({
    ...React,
    useId: () => currentHarness.memo(() => `test-${++nextId}`, []),
    useState: (initial) => currentHarness.state(initial),
    useRef: (initial) => currentHarness.ref(initial),
    useMemo: (create, deps) => currentHarness.memo(create, deps),
    useCallback: (callback, deps) => currentHarness.memo(() => callback, deps),
    useEffect: (effect, deps) => currentHarness.effect(effect, deps),
    useLayoutEffect: (effect, deps) => currentHarness.effect(effect, deps),
    useEffectEvent: (callback) => {
      const latest = currentHarness.ref(callback);
      latest.current = callback;
      return (...args) => latest.current(...args);
    },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }));

  return harness;

  function sameDeps(previous, next) {
    return (
      previous &&
      next &&
      previous.length === next.length &&
      next.every((value, index) => Object.is(value, previous[index]))
    );
  }
  function harness(renderHook) {
    const slots = [];
    const effects = new Map();
    let cursor = 0;
    let pendingEffects = [];
    let mounted = true;
    let dirty = false;
    let value;
    let lateUpdates = 0;
    const api = {
      state(initial) {
        const index = cursor++;
        if (!(index in slots)) {
          const slot = {
            value: typeof initial === "function" ? initial() : initial,
            set(next) {
              if (!mounted) {
                lateUpdates++;
                return;
              }
              const resolved =
                typeof next === "function" ? next(slot.value) : next;
              if (!Object.is(resolved, slot.value)) {
                slot.value = resolved;
                dirty = true;
              }
            },
          };
          slots[index] = slot;
        }
        return [slots[index].value, slots[index].set];
      },
      ref(initial) {
        const index = cursor++;
        return (slots[index] ??= { current: initial });
      },
      memo(create, deps) {
        const index = cursor++;
        if (!sameDeps(slots[index]?.deps, deps))
          slots[index] = { deps, value: create() };
        return slots[index].value;
      },
      effect(effect, deps) {
        const index = cursor++;
        const previous = effects.get(index);
        if (!sameDeps(previous?.deps, deps))
          pendingEffects.push(() => {
            previous?.cleanup?.();
            effects.set(index, { effect, deps, cleanup: effect() });
          });
      },
      render() {
        cursor = 0;
        dirty = false;
        pendingEffects = [];
        currentHarness = api;
        try {
          value = renderHook();
        } finally {
          currentHarness = null;
        }
        pendingEffects.forEach((effect) => effect());
        return value;
      },
      renderUntilSettled() {
        for (let pass = 0; pass < 40; pass++) {
          api.render();
          if (!dirty) return value;
        }
        throw new Error("Hook did not settle");
      },
      flushFrames(frames) {
        for (let step = 0; step < 10; step++) {
          const callbacks = [...frames.values()];
          frames.clear();
          callbacks.forEach((callback) => callback(step));
          if (dirty) api.render();
          if (!dirty && frames.size === 0) return value;
        }
        throw new Error("Animation frames did not settle");
      },
      async flush() {
        for (let turn = 0; turn < 20; turn++) {
          // Each microtask may resume a promise that schedules the next render.
          // oxlint-disable-next-line no-await-in-loop
          await Promise.resolve();
          if (mounted && dirty) api.render();
        }
        return value;
      },
      unmount() {
        mounted = false;
        effects.forEach(({ cleanup }) => cleanup?.());
      },
      replayEffects() {
        effects.forEach(({ cleanup }) => cleanup?.());
        effects.forEach((entry) => {
          entry.cleanup = entry.effect();
        });
      },
      get value() {
        return value;
      },
      get lateUpdates() {
        return lateUpdates;
      },
    };
    return api;
  }
}

export function findElement(tree, predicate) {
  if (!tree || typeof tree !== "object") return undefined;
  if (Array.isArray(tree)) {
    for (const child of tree) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return undefined;
  }
  if (predicate(tree)) return tree;
  return findElement(tree.props?.children, predicate);
}
