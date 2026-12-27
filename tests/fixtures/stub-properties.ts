// Some browser APIs are inherited or are accessors. Restore the descriptor,
// including the absence of an own property, without invoking the getter.
export function stubProperties(
  target: object,
  values: Record<string, unknown>,
) {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  function restore() {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(target, name, descriptor);
      else Reflect.deleteProperty(target, name);
    }
  }
  try {
    for (const [name, value] of Object.entries(values)) {
      originals.set(name, Object.getOwnPropertyDescriptor(target, name));
      Object.defineProperty(target, name, { configurable: true, value });
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}
