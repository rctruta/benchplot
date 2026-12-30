# `benchplot`

Zero-dependency, schema-driven `<bench-plot>` Web Component for slicing, plotting, and exporting multi-dimensional benchmark and experiment cubes.

## Why `benchplot`?

- **Zero runtime dependencies, zero CDN calls, strict-CSP safe** (no `innerHTML`, no `eval`, no WASM).
- **Schema-first data contract:** Formal JSON Schema ([`schemas/cube.schema.json`](schemas/cube.schema.json)) + matching frozen Pydantic V2 contract ([`python/benchplot_schema.py`](python/benchplot_schema.py)).
- **Dynamic slice & plot controls:** Switch **Plot across** (X-axis), **Metric** (Duration / Init / Peak RSS / custom), **Chart type** (`Auto` / `Line` / `Grouped Bars`), and pin any remaining dimensions.
- **Constant-baseline awareness:** Automatically marks series independent of the active X-axis (e.g., a row-group-less format swept across Parquet Row Group sizes) with a dashed baseline and clear notice.
- **Pluggable renderer architecture:** Ships with a deterministic geometry-safe vanilla SVG renderer (`src/renderers/vanilla_svg.js`) verified mechanically at `360px`, `760px`, and `1100px`. Swap in another renderer (e.g., Observable Plot) via `el.renderer = customRenderer` without touching schemas, controls, or tests.
- **Built-in export & sharing:** One-click **Copy Link** (URL hash), **Download SVG**, **Download CSV**, and raw tidy CSV ingestion (`el.loadCsv(csvText)`).

## Quick Start

```html
<script type="module" src="./dist/benchplot.js"></script>

<bench-plot sync-hash>
  <script type="application/json">
    { "schema_version": "1.0", "title": "...", "dimensions": [...], "series": [...], "metrics": [...], "records": [...] }
  </script>
</bench-plot>
```

## Build & Verify

```bash
npm run check
node scripts/build_standalone_demo.mjs
```

Open `demo/standalone.html` directly in any browser (no server required) to test Study 03 (Bluesky Variant), Study 04 (ClickBench), or your own local CSV/JSON files.
