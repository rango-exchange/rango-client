# Dependency Resolutions

## `@hub3js/evm`

**Why:** `@hub3js/namespaces@0.8.1-next.1` depends on `@hub3js/evm@^0.8.1-next.1`, while our packages depend on `@hub3js/evm@^1.0.1`. Without the resolution, yarn installs two copies of `@hub3js/evm` (0.8.x and 1.x), which can break shared constants and type identity and increases bundle size. The resolution forces everything onto the single 1.x copy.

**When to remove:** once `@hub3js/namespaces` is upgraded to 1.x. It depends on `@hub3js/evm@^1.0.1` itself, so yarn will dedupe without help. After removing it, run `yarn` and check that `yarn.lock` contains only one `@hub3js/evm` entry.
