// Scheduling only records the callback. Tests decide when (and in what
// order) to deliver it, including callbacks already picked up before cancel.
export function createCallbackQueue() {
  let nextId = 0;
  const pending = new Map();
  return {
    pending,
    schedule(callback) {
      const id = ++nextId;
      pending.set(id, callback);
      return id;
    },
    cancel: (id) => pending.delete(id),
  };
}
