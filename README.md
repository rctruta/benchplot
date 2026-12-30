# benchplot

[![CI](https://github.com/rctruta/benchplot/actions/workflows/ci.yml/badge.svg)](https://github.com/rctruta/benchplot/actions/workflows/ci.yml)
[![Security Posture](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/rctruta/benchplot/badges/sec-posture.json&cacheSeconds=300)](https://github.com/rctruta/benchplot/actions/workflows/ci.yml)
[![Live Playground](https://img.shields.io/badge/Playground-ramonactruta.com%2Fbenchplot-1c5d99.svg)](https://ramonactruta.com/benchplot/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Docs: CC BY 4.0](https://img.shields.io/badge/Docs-CC_BY_4.0-8b5cf6.svg)](https://creativecommons.org/licenses/by/4.0/)

Zero-dependency, schema-driven `<bench-plot>` Web Component for slicing, plotting, and exporting multi-dimensional benchmark and experiment cubes.

<!-- Evergreen dynamic release badges — uncomment once releases are published (no hardcoded versions):
[![Release](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/rctruta/benchplot/badges/release.json&cacheSeconds=300)](https://github.com/rctruta/benchplot/releases/latest)
[![Pinned SHA](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/rctruta/benchplot/badges/sha.json&cacheSeconds=300)](https://raw.githubusercontent.com/rctruta/benchplot/badges/latest.json)
[![npm](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/rctruta/benchplot/badges/npm.json&cacheSeconds=300)](https://www.npmjs.com/package/benchplot)
-->

## Why `benchplot`?

- **Zero runtime dependencies, zero CDN calls, strict-CSP safe** (no `innerHTML`, no `eval`, no WASM).
- **Schema-first data contract:** Formal JSON Schema ([`schemas/cube.schema.json`](schemas/cube.schema.json) + [`schemas/catalog.schema.json`](schemas/catalog.schema.json)) with matching frozen Pydantic V2 models ([`python/benchplot_schema.py`](python/benchplot_schema.py)).
- **Dynamic slice & plot controls:** Switch **Plot across** (X-axis), **Metric** (Duration / Init / Peak RSS / custom), **Chart type** (`Auto` / `Line` / `Grouped Bars`), and pin any remaining dimensions.
- **Constant-baseline awareness:** Automatically marks series independent of the active X-axis (e.g., a row-group-less format swept across Parquet Row Group sizes) with a dashed baseline and notice.
- **Pluggable renderer architecture:** Ships with a deterministic geometry-safe vanilla SVG renderer (`src/renderers/vanilla_svg.js`) verified mechanically at `360px`, `760px`, and `1100px`. Swap in another renderer (e.g., Observable Plot) via `el.renderer = customRenderer` without touching schemas, controls, or tests.
- **Built-in export & provenance:** One-click **Copy Link** (capsule-aware `#bp_id=...` URL hash), **Download SVG** (collision-free canonical filename + embedded `<metadata>` provenance JSON), **Download CSV**, and raw tidy CSV ingestion (`el.loadCsv(csvText)`).

## Quick Start

```html
<script type="module" src="./dist/benchplot.js"></script>

<bench-plot sync-hash>
  <script type="application/json">
    { "schema_version": "1.0", "title": "...", "dimensions": [...], "series": [...], "metrics": [...], "records": [...] }
  </script>
</bench-plot>
```

## Guardrails

- **Commit time:** `.githooks/pre-commit` runs SHA-pinned `ruff` (`E9/F/B/S`), `gitleaks`, and `ai-sec-gate`.
- **Push time:** `.githooks/pre-push` refuses dirty working trees (including untracked files) and red test suites (`npm test`).
- **CI & evolution:** PR jobs run with `contents: read` and `persist-credentials: false`; weekly CI, CodeQL, and Dependabot checks catch CVE and action-pin drift; `.github/CODEOWNERS` guards security/CI surfaces.

## Getting Started

- **Fresh clone? Hooks do NOT clone.** Activate them once per clone:
  ```bash
  git config core.hooksPath .githooks
  ```
- Build & verify:
  ```bash
  npm run check
  node scripts/build_standalone_demo.mjs
  ```
- Open `demo/standalone.html` directly in any browser (no server required) or visit the [Live Playground](https://ramonactruta.com/benchplot/).

## License

Copyright 2026 Ramona C. Truta. Code is licensed under the [MIT License](LICENSE). Documentation is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

---

<sub>Workspace bootstrapped and hardened with <a href="https://github.com/rctruta/ai-agent-utils"><code>ai-agent-utils</code></a> (<a href="https://pypi.org/project/ai-agent-utils/">PyPI</a>).</sub>
