# Rust/Wasm computation

The [TypeScript compute layer](../features/graph-editor/compute/) owns worker
messages and conversion of graph data. The [Rust kernels](../rust/graph-kernels/src/)
batch numeric work for layout, collision and obstacle checks, interactive routing
and import. Keep graph IDs, history, DOM measurement and rendering in TypeScript.
The [routing entry points](../rust/graph-kernels/src/routing.rs) handle scoring.
[RoutingNodes](../rust/graph-kernels/src/nodes.rs) pairs each three-value row
with its measured half-height before filtering out edge endpoints. The third
value is the horizontal spine span for interactive rerouting and the node's
half-width for collision scoring and obstacle projection.
The [geometry module](../rust/graph-kernels/src/routing/geometry.rs)
subdivides curves for candidate and final routes. The [numeric module](../rust/graph-kernels/src/numeric.rs)
computes distances to node shapes for both interactive and final routing.

The [buffer contract](../rust/graph-kernels/src/lib.rs) applies to every
kernel. Match the lengths in each function's `# Safety` section to the
arrays and output size passed to `runRustKernel`. Read fixed-width rows as
arrays so the row width is defined once at the Wasm boundary.

The [worker](../features/graph-editor/compute/graph-compute.worker.ts) receives a
snapshot including measured node sizes. It yields between routing stages so
cancellation can arrive. Check revision and request identity before applying
a command or route map. Discard replies superseded by newer edits.

If workers or Wasm cannot load, keep the sliced JavaScript path available.
During force and overlap fallback, suppress Rust only for each synchronous
generator step. This keeps the fallback interruptible even if the main window
already loaded the kernel.

## Numeric behavior

Use the same scaled Euclidean norm for force relaxation in both backends.
Small differences can accumulate across iterations. Test exact coordinates on
the force fixtures. Overlap coordinates and routing scores have bounded
floating-point tolerances. Statuses, work accounting, snapped coordinates and
route choices must agree exactly.

Keep the [collision reference](../rust/graph-kernels/src/routing/collision_tests.rs)
and [loop reference](../rust/graph-kernels/src/routing/loop_tests.rs) independent
of the distance and pruning optimizations they verify. Share the input fixtures
and buffer handling when adding cases.

## Rebuild after Rust changes

Install the [pinned toolchain](../rust/graph-kernels/rust-toolchain.toml) with
the listed target and components. The [Cargo launcher](../scripts/rust-toolchain.ts)
uses `.local-bin/rust/cargo/bin/cargo` when present and otherwise uses Cargo
on `PATH`. Both native tests and Wasm builds run offline with the lockfile
enforced. Run these commands from the repository root.

```sh
bun run test:rust
bun run build:wasm
bun run check:wasm
bun run test @compute
```

Commit the generated [manifest](../features/graph-editor/compute/kernel-asset.ts)
and [content-addressed binary](../public/wasm/) together. The
[build script](../scripts/build-wasm.ts) replaces the previous binary.
It hashes the Cargo manifest and lockfile, the pinned toolchain and every Rust
file under `src/`, including nested modules and tests.
The build verifies the recorded source hash, the content hash in the filename
and Wasm validity. See [verification options](development.md#choose-checks-for-the-change)
for native tests and release checks.

## Verification and measurement

`bun run test @compute` exercises compiled kernels, memory growth, copied
results, traps and retries. Worker tests cover message transport, cancellation,
stale replies, fallbacks and history.

- `bun run benchmark:wasm` compares numeric layouts and routing against JavaScript.
- `bun run benchmark:wasm-import` checks the JavaScript and Wasm import results
  for equality before reporting timings. Add `--baseline-root <checkout>` to
  include the importer from another checkout.
- `bun run benchmark:wasm-routing-distances` and `bun run benchmark:wasm-routing-optimizations` isolate routing geometry.
  The optimization benchmark reports the first pass per fixture separately.
  It warms up for at least five passes and measures at least 11 more.
  Each phase targets 100 ms of routing time per backend, with a limit of
  64 passes. Both backends run the same number of passes in alternating order.
- `bun run benchmark:loop-preparation` and `bun run benchmark:wasm-loop-obstacles` cover self-loops.

Compare warmed runs with the same fixtures. Measure download, initialization,
message transport and painting separately in the editor.
