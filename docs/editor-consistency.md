# Editor consistency and responsiveness

## Graph, history and storage

- An applied command returns the committed graph. A no-op keeps the existing
  graph reference. Rejected layouts leave the panel open and preserve the view.
- Changing the index base uses exact integer arithmetic. Integer labels such as
  `0007` normalize on increment to `8`. Non-integer labels stay unchanged.
  An oversized label rejects the whole transaction.
- Conflict actions operate on the displayed raw storage snapshot. Cancel
  scheduled writes before changing the baseline. Loading another version is
  undoable and must not immediately save over that version.
- Replacing a file, editing input or closing the starter invalidates a pending
  read. A failed read leaves the previous input intact. Apply stays disabled
  until the current input is ready.

Run `bun run test @core @state @io`. Check a real conflict before changing
how a user chooses between the local draft and an external save.

## Rendering and interaction

- The canvas has one replaceable fit request. A no-op import can request a fit.
  Keep pending work across a missing canvas and discard superseded or expired
  requests. Fitting must preserve a visible canvas.
- Retry recreates the renderer and transient interactions while retaining the
  graph and history. Start the initialization timeout on mount.
- Begin a bend at the committed manual route or the displayed control point.
  Preserve both distance and weight. Committed bends take precedence over cached
  automatic routes, including immediately after a drag.
- Routing and overlap resolution retain progress between slices. Discard
  superseded results and commit overlap resolution once.
- A preview includes the full curve, stroke and arrow tip. Clip the last
  segment of directed edges at the node boundary. Check long labels, loops,
  coincident endpoints and both editor and gallery previews.

Run `bun run test @canvas @routing @layout sample-preview`. For worker changes
see [Rust/Wasm computation](rust-compute.md). For renderer failures, keyboard
focus and real drag behavior use the [browser checks](../scripts/audit/README.md).
