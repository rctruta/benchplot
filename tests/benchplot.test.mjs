/**
 * Contract, state, CSV, permalink, and multi-width mechanical SVG geometry gate tests.
 * Verifies Stop Rule #2: zero text collisions, zero label-vs-bar overlaps, and zero viewBox
 * clipping at 360px (mobile), 760px (article), and 1100px (wide) across real Study 03 & 04 cubes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildCanonicalArtifactName,
  buildPlotModel,
  createInitialState,
  decodeStateFromHash,
  encodeStateToHash,
  exportSliceCsv,
  extractCubeIdFromHash,
  parseCsvToCube,
  validateCube,
} from "../src/state.js";
import { computeLayout, estimateTextPx, renderSvgString } from "../src/renderers/vanilla_svg.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BLUESKY_CUBE = JSON.parse(
  fs.readFileSync(path.join(ROOT, "demo", "cubes", "bluesky_c928f745.json"), "utf8")
);
const CLICKBENCH_CUBE = JSON.parse(
  fs.readFileSync(path.join(ROOT, "demo", "cubes", "clickbench_47cc581c.json"), "utf8")
);

function textBBox(node) {
  const txt = String(node.text || "").trim();
  const a = node.attrs || {};
  const x = Number(a.x || 0);
  const y = Number(a.y || 0);
  const fsPx = Number(a["font-size"] || 11);
  const ff = String(a["font-family"] || "").toLowerCase();
  const mono = ff.includes("mono") || ff.includes("menlo");
  const w = estimateTextPx(txt, fsPx, { mono });
  const anchor = a["text-anchor"] || "start";
  let x0, x1;
  if (anchor === "middle") {
    x0 = x - w / 2;
    x1 = x + w / 2;
  } else if (anchor === "end") {
    x0 = x - w;
    x1 = x;
  } else {
    x0 = x;
    x1 = x + w;
  }
  return { x0, y0: y - fsPx * 0.82, x1, y1: y + fsPx * 0.18, text: txt };
}

function boxesOverlap(a, b) {
  return !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
}

function assertCleanGeometry(layout, label) {
  const texts = layout.nodes
    .filter((n) => n.tag === "text" && String(n.text || "").trim().length > 0)
    .map(textBBox);
  const bars = layout.nodes
    .filter((n) => n.tag === "rect" && String(n.attrs?.class || "").includes("data-bar"))
    .map((n) => {
      const rx = Number(n.attrs.x);
      const ry = Number(n.attrs.y);
      const rw = Number(n.attrs.width);
      const rh = Number(n.attrs.height);
      return { x0: rx, y0: ry, x1: rx + rw, y1: ry + rh };
    });

  // 1. Zero viewBox clipping
  for (const t of texts) {
    assert.ok(t.x0 >= -0.5, `${label}: text "${t.text}" clips left (x0=${t.x0.toFixed(1)})`);
    assert.ok(t.x1 <= layout.width + 1.0, `${label}: text "${t.text}" clips right (x1=${t.x1.toFixed(1)} > ${layout.width})`);
    assert.ok(t.y0 >= -0.5, `${label}: text "${t.text}" clips top (y0=${t.y0.toFixed(1)})`);
    assert.ok(t.y1 <= layout.height + 1.0, `${label}: text "${t.text}" clips bottom (y1=${t.y1.toFixed(1)} > ${layout.height})`);
  }

  // 2. Zero text-vs-text collisions
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      assert.equal(
        boxesOverlap(texts[i], texts[j]),
        false,
        `${label}: overlapping texts "${texts[i].text}" (${JSON.stringify(texts[i])}) and "${texts[j].text}" (${JSON.stringify(texts[j])})`
      );
    }
  }

  // 3. Zero text-vs-bar collisions
  for (const t of texts) {
    for (const b of bars) {
      assert.equal(
        boxesOverlap(t, b),
        false,
        `${label}: text "${t.text}" (${t.x0.toFixed(1)}..${t.x1.toFixed(1)}) runs into bar (${b.x0.toFixed(1)}..${b.x1.toFixed(1)})`
      );
    }
  }
}

test("validateCube accepts real Study 03 & Study 04 cubes and rejects malformed input", () => {
  validateCube(BLUESKY_CUBE);
  validateCube(CLICKBENCH_CUBE);

  assert.throws(() => validateCube({ schema_version: "2.0" }), /Unsupported schema_version/);
  assert.throws(
    () =>
      validateCube({
        ...BLUESKY_CUBE,
        series: [{ id: "dfv", label: "DFV", color: "not-hex" }],
      }),
    /invalid hex color/
  );
  assert.throws(
    () =>
      validateCube({
        ...BLUESKY_CUBE,
        default_x: "nonexistent_dim",
      }),
    /not a declared dimension/
  );
});

test("constant-series detection marks Lance constant across Row Group but variable across Scale", () => {
  const stRg = createInitialState(CLICKBENCH_CUBE, {
    xAxis: "rg",
    metric: "duration",
    dims: { arm: "s3_same_region", scale: "16m", query: "q20" },
  });
  const pmRg = buildPlotModel(CLICKBENCH_CUBE, stRg);
  const lanceRg = pmRg.series.find((s) => s.id === "lance");
  const dfRg = pmRg.series.find((s) => s.id === "datafusion");
  assert.equal(lanceRg.isConstant, true);
  assert.equal(dfRg.isConstant, false);
  assert.equal(lanceRg.points.length, 3);
  assert.equal(lanceRg.points[0].value, lanceRg.points[2].value);

  const stScale = createInitialState(CLICKBENCH_CUBE, {
    xAxis: "scale",
    metric: "duration",
    dims: { arm: "s3_same_region", rg: "rg1m", query: "q20" },
  });
  const pmScale = buildPlotModel(CLICKBENCH_CUBE, stScale);
  const lanceScale = pmScale.series.find((s) => s.id === "lance");
  assert.equal(lanceScale.isConstant, false);
  assert.ok(lanceScale.points[3].value > lanceScale.points[0].value * 3);
});

test("permalink hash includes cube_id, round-trips cleanly, and ignores foreign cube hashes", () => {
  const st = createInitialState(CLICKBENCH_CUBE, {
    xAxis: "query",
    metric: "rss",
    chartType: "bar",
    dims: { arm: "nvme_cold", scale: "8m", rg: "rg256k", query: "q23" },
  });
  const hash = encodeStateToHash(st, { cubeId: CLICKBENCH_CUBE.meta.cube_id });
  assert.equal(extractCubeIdFromHash(hash), "47cc581c");
  const decoded = decodeStateFromHash(hash, CLICKBENCH_CUBE);
  const restored = createInitialState(CLICKBENCH_CUBE, decoded);
  assert.deepEqual(restored, st);

  // Hash targeting 47cc581c must NOT corrupt c928f745 state
  assert.deepEqual(decodeStateFromHash(hash, BLUESKY_CUBE), {});

  const pm = buildPlotModel(CLICKBENCH_CUBE, st);
  const csv = exportSliceCsv(pm);
  assert.ok(csv.startsWith("query,series_id,series_label,rss,min,max,n,is_constant\n"));
  assert.ok(csv.includes("q23,duckdb_2_0,"));
});

test("canonical artifact naming prevents intra-study and cross-capsule collisions and embeds SVG metadata", () => {
  const pmQ1 = buildPlotModel(
    CLICKBENCH_CUBE,
    createInitialState(CLICKBENCH_CUBE, {
      xAxis: "rg",
      metric: "duration",
      chartType: "line",
      dims: { arm: "s3_same_region", scale: "16m", query: "q1" },
    })
  );
  const pmQ20 = buildPlotModel(
    CLICKBENCH_CUBE,
    createInitialState(CLICKBENCH_CUBE, {
      xAxis: "rg",
      metric: "duration",
      chartType: "line",
      dims: { arm: "s3_same_region", scale: "16m", query: "q20" },
    })
  );
  const pmBluesky = buildPlotModel(
    BLUESKY_CUBE,
    createInitialState(BLUESKY_CUBE, {
      xAxis: "rg",
      metric: "duration",
      chartType: "line",
      dims: { arm: "s3_same_region", scale: "16m", query: "q1" },
    })
  );

  const nameQ1 = buildCanonicalArtifactName(pmQ1, "svg");
  const nameQ20 = buildCanonicalArtifactName(pmQ20, "svg");
  const nameBluesky = buildCanonicalArtifactName(pmBluesky, "svg");

  assert.equal(
    nameQ1,
    "clickbench_hits_47cc581c__duration_by_rg__arm-s3_same_region__query-q1__scale-16m__line.svg"
  );
  assert.equal(
    nameQ20,
    "clickbench_hits_47cc581c__duration_by_rg__arm-s3_same_region__query-q20__scale-16m__line.svg"
  );
  assert.equal(
    nameBluesky,
    "bluesky_variant_c928f745__duration_by_rg__arm-s3_same_region__query-q1__scale-16m__line.svg"
  );
  assert.notEqual(nameQ1, nameQ20);
  assert.notEqual(nameQ1, nameBluesky);
  assert.notEqual(pmQ1.sliceId, pmQ20.sliceId);

  // Verify embedded <metadata> JSON inside downloaded SVG
  const svg = renderSvgString(pmQ20, { width: 760 });
  const start = svg.indexOf('<metadata data-benchplot="1">');
  const end = svg.indexOf("</metadata>");
  assert.ok(start > 0 && end > start, "SVG must contain <metadata data-benchplot=\"1\"> block");
  const rawMeta = svg
    .slice(start + '<metadata data-benchplot="1">'.length, end)
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
  const parsed = JSON.parse(rawMeta);
  assert.equal(parsed.cube_id, "47cc581c");
  assert.equal(parsed.slug, "clickbench_hits");
  assert.equal(parsed.metric, "duration");
  assert.equal(parsed.x_axis, "rg");
  assert.deepEqual(parsed.pinned_dims, { arm: "s3_same_region", query: "q20", scale: "16m" });
  assert.equal(parsed.slice_id, pmQ20.sliceId);
  assert.ok(parsed.seal_sha256 && parsed.seal_sha256.length >= 16);
});

test("parseCsvToCube ingests arbitrary tidy CSV and aggregates replicates", () => {
  const csv = [
    "Arm,Scale,Engine,Replication,Duration_Seconds,Peak_RSS_MB",
    "nvme,1m,Alpha,1,0.10,120",
    "nvme,1m,Alpha,2,0.14,124",
    "nvme,1m,Beta,1,0.20,250",
    "nvme,4m,Alpha,1,0.35,210",
    "nvme,4m,Beta,1,0.40,400",
  ].join("\n");
  const cube = parseCsvToCube(csv, { title: "Synthetic CSV Test" });
  assert.equal(cube.series.length, 2);
  assert.equal(cube.metrics.length, 2);
  const st = createInitialState(cube, { xAxis: "scale", metric: "duration_seconds" });
  const pm = buildPlotModel(cube, st);
  const alpha = pm.series.find((s) => s.id === "Alpha");
  assert.equal(alpha.points[0].value, 0.12); // median of 0.10, 0.14
  assert.equal(alpha.points[0].min, 0.10);
  assert.equal(alpha.points[0].max, 0.14);
});

test("Stop Rule #2: multi-width SVG geometry gate passes across 360px, 760px, and 1100px for ALL axes, metrics, and chart modes", () => {
  const widths = [360, 760, 1100];
  let checked = 0;

  for (const [cubeName, cube] of [
    ["bluesky", BLUESKY_CUBE],
    ["clickbench", CLICKBENCH_CUBE],
  ]) {
    for (const dim of cube.dimensions) {
      for (const metric of cube.metrics) {
        for (const chartType of ["line", "bar"]) {
          const st = createInitialState(cube, {
            xAxis: dim.key,
            metric: metric.key,
            chartType,
          });
          const pm = buildPlotModel(cube, st);
          for (const width of widths) {
            const layout = computeLayout(pm, { width });
            assertCleanGeometry(layout, `${cubeName}[x=${dim.key},m=${metric.key},${chartType},${width}px]`);
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked >= 144, `Expected >= 144 full geometry checks, ran ${checked}`);
});

test("adversarial edge cases: 8 tightly clustered series, zero values, and very long labels at 360px", () => {
  const series = Array.from({ length: 8 }, (_, i) => ({
    id: `s${i}`,
    label: `Engine Variant Long Name Number ${i + 1}`,
  }));
  const records = [];
  for (let i = 0; i < 8; i++) {
    for (const [x, v] of [
      ["a", 1.0 + i * 0.001],
      ["b", 1.005 + i * 0.001],
    ]) {
      records.push({
        dims: { step: x },
        series: `s${i}`,
        values: { latency: { value: v }, zeros: { value: 0 } },
      });
    }
  }
  const cube = validateCube({
    schema_version: "1.0",
    title: "Adversarial Eight Clustered Series With Extremely Long Chart Title For Mobile Wrapping",
    subtitle: "Stress test subtitle with lots of words to verify truncation and legend wrapping",
    dimensions: [{ key: "step", label: "Step", ordered: true, values: ["a", "b"] }],
    series,
    metrics: [
      { key: "latency", label: "Latency", unit: "s", decimals: 3, default: true },
      { key: "zeros", label: "Zero Metric", unit: "MB", decimals: 0 },
    ],
    records,
  });

  for (const metric of ["latency", "zeros"]) {
    for (const chartType of ["line", "bar"]) {
      const st = createInitialState(cube, { xAxis: "step", metric, chartType });
      const pm = buildPlotModel(cube, st);
      for (const width of [360, 760]) {
        assertCleanGeometry(computeLayout(pm, { width }), `adversarial[${metric},${chartType},${width}px]`);
      }
    }
  }
});

test("standalone SVG download output and bundled dist/benchplot.js are valid", async () => {
  const st = createInitialState(CLICKBENCH_CUBE, { xAxis: "rg", metric: "duration" });
  const pm = buildPlotModel(CLICKBENCH_CUBE, st);
  const svg = renderSvgString(pm, { width: 760 });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes("</svg>"));

  const bundlePath = path.join(ROOT, "dist", "benchplot.js");
  assert.ok(fs.existsSync(bundlePath), "dist/benchplot.js must exist after npm run build");
  const mod = await import(bundlePath);
  assert.equal(typeof mod.BenchPlotElement, "function");
  assert.equal(typeof mod.validateCube, "function");
  assert.equal(typeof mod.parseCsvToCube, "function");
});
