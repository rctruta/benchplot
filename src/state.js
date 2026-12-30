/**
 * Pure, zero-dependency state, contract validation, slicing, permalink, and CSV engine
 * for <bench-plot>. Runs identically in browsers and Node tests.
 */

export const DEFAULT_PALETTE = [
  "#1c5d99",
  "#b45309",
  "#047857",
  "#4f46e5",
  "#be123c",
  "#0f766e",
  "#6d28d9",
  "#475569",
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const CUBE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SEAL_RE = /^[a-fA-F0-9]{16,64}$/;
export const BENCHPLOT_VERSION = "0.1.0";

/**
 * Deterministic, synchronous 8-hex-char FNV-1a hash (works identically in browser & Node).
 */
export function computeShortHash(input) {
  const s = String(input ?? "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function sanitizeToken(val, fallback = "item") {
  const clean = String(val ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+/, "")
    .replace(/_+$/, "");
  return clean || fallback;
}

export function resolveCubeMeta(cube) {
  if (cube && cube.meta && typeof cube.meta === "object") {
    return {
      cube_id: cube.meta.cube_id,
      slug: cube.meta.slug,
      study_id: cube.meta.study_id || null,
      dataset: cube.meta.dataset || null,
      host: cube.meta.host || null,
      seal_sha256: cube.meta.seal_sha256 || null,
      source_uri: cube.meta.source_uri || null,
      tags: Array.isArray(cube.meta.tags) ? cube.meta.tags.slice() : [],
    };
  }
  const slug = sanitizeToken(cube?.title || "benchplot", "benchplot").slice(0, 32);
  const fingerprint = JSON.stringify({
    title: cube?.title,
    dims: (cube?.dimensions || []).map((d) => [d.key, d.values]),
    series: (cube?.series || []).map((s) => s.id),
    metrics: (cube?.metrics || []).map((m) => m.key),
    n: (cube?.records || []).length,
  });
  return {
    cube_id: computeShortHash(fingerprint),
    slug,
    study_id: null,
    dataset: null,
    host: null,
    seal_sha256: null,
    source_uri: null,
    tags: [],
  };
}

/**
 * Validate a BenchPlotCube object strictly against cube.schema.json invariants.
 * Throws an Error with a clear diagnostic on any contract violation.
 */
export function validateCube(cube) {
  if (!cube || typeof cube !== "object" || Array.isArray(cube)) {
    throw new Error("BenchPlotCube must be a JSON object");
  }
  if (cube.schema_version !== "1.0") {
    throw new Error(`Unsupported schema_version: ${String(cube.schema_version)} (expected "1.0")`);
  }
  if (typeof cube.title !== "string" || !cube.title.trim()) {
    throw new Error("BenchPlotCube.title must be a non-empty string");
  }
  if (cube.meta !== undefined) {
    if (!cube.meta || typeof cube.meta !== "object" || Array.isArray(cube.meta)) {
      throw new Error("BenchPlotCube.meta must be an object");
    }
    if (typeof cube.meta.cube_id !== "string" || !CUBE_ID_RE.test(cube.meta.cube_id)) {
      throw new Error(`Invalid meta.cube_id: ${String(cube.meta.cube_id)}`);
    }
    if (typeof cube.meta.slug !== "string" || !SLUG_RE.test(cube.meta.slug)) {
      throw new Error(`Invalid meta.slug: ${String(cube.meta.slug)}`);
    }
    if (cube.meta.seal_sha256 !== undefined && !SEAL_RE.test(String(cube.meta.seal_sha256))) {
      throw new Error(`Invalid meta.seal_sha256: ${String(cube.meta.seal_sha256)}`);
    }
  }
  if (!Array.isArray(cube.dimensions) || cube.dimensions.length === 0) {
    throw new Error("BenchPlotCube.dimensions must be a non-empty array");
  }
  if (!Array.isArray(cube.series) || cube.series.length === 0) {
    throw new Error("BenchPlotCube.series must be a non-empty array");
  }
  if (!Array.isArray(cube.metrics) || cube.metrics.length === 0) {
    throw new Error("BenchPlotCube.metrics must be a non-empty array");
  }
  if (!Array.isArray(cube.records) || cube.records.length === 0) {
    throw new Error("BenchPlotCube.records must be a non-empty array");
  }

  const dimKeys = new Set();
  for (const d of cube.dimensions) {
    if (!d || typeof d.key !== "string" || !d.key) {
      throw new Error("Each dimension requires a non-empty string 'key'");
    }
    if (dimKeys.has(d.key)) {
      throw new Error(`Duplicate dimension key: ${d.key}`);
    }
    dimKeys.add(d.key);
    if (typeof d.label !== "string" || !d.label) {
      throw new Error(`Dimension ${d.key} requires a non-empty 'label'`);
    }
    if (!Array.isArray(d.values) || d.values.length === 0) {
      throw new Error(`Dimension ${d.key} requires a non-empty 'values' array`);
    }
    if (d.default !== undefined && !d.values.includes(d.default)) {
      throw new Error(`Dimension ${d.key} default "${d.default}" is not in values`);
    }
  }

  const seriesIds = new Set();
  for (const s of cube.series) {
    if (!s || typeof s.id !== "string" || !s.id) {
      throw new Error("Each series requires a non-empty string 'id'");
    }
    if (seriesIds.has(s.id)) {
      throw new Error(`Duplicate series id: ${s.id}`);
    }
    seriesIds.add(s.id);
    if (s.color !== undefined && !HEX_COLOR_RE.test(s.color)) {
      throw new Error(`Series ${s.id} has invalid hex color: ${s.color}`);
    }
    if (Array.isArray(s.constant_over)) {
      for (const ck of s.constant_over) {
        if (!dimKeys.has(ck)) {
          throw new Error(`Series ${s.id} constant_over references unknown dimension: ${ck}`);
        }
      }
    }
  }

  const metricKeys = new Set();
  for (const m of cube.metrics) {
    if (!m || typeof m.key !== "string" || !m.key) {
      throw new Error("Each metric requires a non-empty string 'key'");
    }
    if (metricKeys.has(m.key)) {
      throw new Error(`Duplicate metric key: ${m.key}`);
    }
    metricKeys.add(m.key);
  }

  if (cube.default_x !== undefined && !dimKeys.has(cube.default_x)) {
    throw new Error(`default_x "${cube.default_x}" is not a declared dimension`);
  }

  for (let i = 0; i < cube.records.length; i++) {
    const rec = cube.records[i];
    if (!rec || typeof rec !== "object") {
      throw new Error(`Record #${i} must be an object`);
    }
    if (!seriesIds.has(rec.series)) {
      throw new Error(`Record #${i} references unknown series "${rec.series}"`);
    }
    if (!rec.dims || typeof rec.dims !== "object") {
      throw new Error(`Record #${i} missing 'dims' object`);
    }
    for (const dk of Object.keys(rec.dims)) {
      if (!dimKeys.has(dk)) {
        throw new Error(`Record #${i} references unknown dimension "${dk}"`);
      }
    }
    if (!rec.values || typeof rec.values !== "object" || Object.keys(rec.values).length === 0) {
      throw new Error(`Record #${i} must have at least one metric value`);
    }
    for (const [mk, pt] of Object.entries(rec.values)) {
      if (!metricKeys.has(mk)) {
        throw new Error(`Record #${i} references unknown metric "${mk}"`);
      }
      if (!pt || typeof pt.value !== "number" || !Number.isFinite(pt.value)) {
        throw new Error(`Record #${i} metric "${mk}" requires a finite numeric 'value'`);
      }
    }
  }

  return cube;
}

export function dimValueLabel(dim, val) {
  if (!dim) return String(val ?? "");
  return (dim.labels && dim.labels[val]) || String(val ?? "");
}

export function formatMetricValue(val, metric) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const unit = metric && metric.unit ? metric.unit : "";
  const dec = metric && typeof metric.decimals === "number" ? metric.decimals : 3;
  let formatted;
  if (dec === 0) {
    formatted = Math.round(val).toLocaleString("en-US");
  } else if (unit === "s") {
    if (val >= 10) formatted = val.toFixed(Math.min(2, dec));
    else if (val >= 1) formatted = val.toFixed(Math.min(2, dec));
    else formatted = val.toFixed(dec);
  } else {
    formatted = val.toFixed(dec);
  }
  return unit ? `${formatted} ${unit}` : formatted;
}

export function createInitialState(cube, overrides = {}) {
  const dims = {};
  for (const d of cube.dimensions) {
    dims[d.key] = d.default && d.values.includes(d.default) ? d.default : d.values[0];
  }
  if (overrides.dims && typeof overrides.dims === "object") {
    for (const d of cube.dimensions) {
      const ov = overrides.dims[d.key];
      if (ov !== undefined && d.values.includes(ov)) {
        dims[d.key] = ov;
      }
    }
  }

  const orderedMulti = cube.dimensions.find((d) => d.ordered && d.values.length >= 2);
  const anyMulti = cube.dimensions.find((d) => d.values.length >= 2);
  let xAxis = cube.default_x || (orderedMulti && orderedMulti.key) || (anyMulti && anyMulti.key) || cube.dimensions[0].key;
  if (overrides.xAxis && cube.dimensions.some((d) => d.key === overrides.xAxis)) {
    xAxis = overrides.xAxis;
  }

  const defaultMetric = cube.metrics.find((m) => m.default) || cube.metrics[0];
  let metric = defaultMetric.key;
  if (overrides.metric && cube.metrics.some((m) => m.key === overrides.metric)) {
    metric = overrides.metric;
  }

  let chartType = cube.default_chart || "auto";
  if (overrides.chartType && ["auto", "line", "bar"].includes(overrides.chartType)) {
    chartType = overrides.chartType;
  }

  return { dims, xAxis, metric, chartType };
}

export function encodeStateToHash(state, { prefix = "bp", cubeId = null } = {}) {
  const params = new URLSearchParams();
  if (cubeId) params.set(`${prefix}_id`, cubeId);
  params.set(`${prefix}_x`, state.xAxis);
  params.set(`${prefix}_m`, state.metric);
  params.set(`${prefix}_c`, state.chartType);
  for (const k of Object.keys(state.dims).sort()) {
    params.set(`${prefix}_d_${k}`, state.dims[k]);
  }
  return `#${params.toString()}`;
}

export function extractCubeIdFromHash(hash, prefix = "bp") {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  return params.get(`${prefix}_id`) || null;
}

export function decodeStateFromHash(hash, cube, prefix = "bp") {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return {};
  const params = new URLSearchParams(raw);
  const hashCubeId = params.get(`${prefix}_id`);
  const resolvedMeta = resolveCubeMeta(cube);
  if (hashCubeId && hashCubeId !== resolvedMeta.cube_id) {
    return {};
  }
  const overrides = { dims: {} };
  const x = params.get(`${prefix}_x`);
  if (x) overrides.xAxis = x;
  const m = params.get(`${prefix}_m`);
  if (m) overrides.metric = m;
  const c = params.get(`${prefix}_c`);
  if (c) overrides.chartType = c;
  for (const d of cube.dimensions) {
    const dv = params.get(`${prefix}_d_${d.key}`);
    if (dv !== null) overrides.dims[d.key] = dv;
  }
  return overrides;
}

/**
 * Resolve the active slice into a renderer-agnostic PlotModel.
 */
export function buildPlotModel(cube, state) {
  const xDim = cube.dimensions.find((d) => d.key === state.xAxis) || cube.dimensions[0];
  const metric = cube.metrics.find((m) => m.key === state.metric) || cube.metrics[0];
  const chartMode =
    state.chartType === "auto"
      ? xDim.ordered && xDim.values.length >= 2
        ? "line"
        : "bar"
      : state.chartType;

  // Build fast lookup: seriesId -> matching records filtered by all pinned non-X dimensions
  const pinnedDims = cube.dimensions.filter((d) => d.key !== xDim.key);
  const xValues = xDim.values.slice();
  const xLabels = xValues.map((v) => dimValueLabel(xDim, v));

  const seriesModels = cube.series.map((s, idx) => {
    const color = s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
    const explicitConstOver = Array.isArray(s.constant_over) ? s.constant_over : null;
    const isDeclaredConstant = Boolean(explicitConstOver && explicitConstOver.includes(xDim.key));

    const points = xValues.map((xv) => {
      // Exact match on all pinned dims + xDim (allowing series that omit constant_over dims)
      let match = null;
      for (const rec of cube.records) {
        if (rec.series !== s.id) continue;
        let ok = true;
        for (const pd of pinnedDims) {
          const recVal = rec.dims[pd.key];
          if (recVal === undefined) {
            if (!(explicitConstOver && explicitConstOver.includes(pd.key))) {
              ok = false;
              break;
            }
          } else if (recVal !== state.dims[pd.key]) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        const recX = rec.dims[xDim.key];
        if (recX === xv || (recX === undefined && isDeclaredConstant)) {
          match = rec;
          break;
        }
      }
      if (!match || !match.values[metric.key]) return null;
      const pt = match.values[metric.key];
      return {
        xValue: xv,
        xLabel: dimValueLabel(xDim, xv),
        value: pt.value,
        min: typeof pt.min === "number" ? pt.min : null,
        max: typeof pt.max === "number" ? pt.max : null,
        n: typeof pt.n === "number" ? pt.n : null,
        display: formatMetricValue(pt.value, metric),
      };
    });

    const present = points.filter(Boolean);
    let isInferredConstant = false;
    if (explicitConstOver === null && present.length >= 2) {
      const first = present[0];
      isInferredConstant = present.every(
        (p) =>
          Math.abs(p.value - first.value) <= 1e-12 &&
          p.min === first.min &&
          p.max === first.max
      );
    }

    const isConstant = isDeclaredConstant || isInferredConstant;
    const constantNote = isConstant
      ? s.constant_note || `constant — independent of ${xDim.label}`
      : null;

    return {
      id: s.id,
      label: s.label,
      color,
      isConstant,
      constantNote,
      points,
    };
  }).filter((s) => s.points.some(Boolean));

  const pinnedSummary = pinnedDims
    .map((d) => `${d.label}: ${dimValueLabel(d, state.dims[d.key])}`)
    .join(" · ");

  // Active point summary at the currently selected X value
  const activeXVal = state.dims[xDim.key];
  const activeXIdx = Math.max(0, xValues.indexOf(activeXVal));
  const activeSliceRows = seriesModels
    .map((s) => {
      const p = s.points[activeXIdx];
      return p ? { id: s.id, label: s.label, color: s.color, isConstant: s.isConstant, ...p } : null;
    })
    .filter(Boolean);

  let headline = "";
  if (activeSliceRows.length >= 2 && metric.direction !== "neutral") {
    const sorted = activeSliceRows
      .slice()
      .sort((a, b) => (metric.direction === "higher_is_better" ? b.value - a.value : a.value - b.value));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const ratio =
      metric.direction === "higher_is_better"
        ? worst.value > 0 ? best.value / worst.value : null
        : best.value > 0 ? worst.value / best.value : null;
    const ratioText = ratio && Number.isFinite(ratio) && ratio >= 1.02 ? ` (${ratio.toFixed(2)}× spread)` : "";
    headline = `${best.label} leads at ${dimValueLabel(xDim, activeXVal)} (${best.display})${ratioText}`;
  } else if (activeSliceRows.length === 1) {
    headline = `${activeSliceRows[0].label}: ${activeSliceRows[0].display}`;
  }

  // Collect matching context_notes for any currently selected dimension value
  const activeNotes = [];
  if (cube.context_notes && typeof cube.context_notes === "object") {
    for (const d of cube.dimensions) {
      const key = `${d.key}=${state.dims[d.key]}`;
      if (cube.context_notes[key]) {
        activeNotes.push({ dimKey: d.key, dimValue: state.dims[d.key], ...cube.context_notes[key] });
      }
    }
  }

  const meta = resolveCubeMeta(cube);
  const pinnedDimsSorted = pinnedDims
    .slice()
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((d) => ({ key: d.key, value: state.dims[d.key] }));
  const pinnedDimsObj = {};
  for (const p of pinnedDimsSorted) {
    pinnedDimsObj[p.key] = p.value;
  }

  const canonicalParts = [
    `${sanitizeToken(meta.slug, "cube")}_${sanitizeToken(meta.cube_id, "00000000")}`,
    `${sanitizeToken(metric.key, "metric")}_by_${sanitizeToken(xDim.key, "x")}`,
    ...pinnedDimsSorted.map((p) => `${sanitizeToken(p.key)}-${sanitizeToken(p.value)}`),
    chartMode,
  ];
  const canonicalStem = canonicalParts.join("__");
  const sliceId = computeShortHash(canonicalStem);

  return {
    meta,
    sliceId,
    canonicalStem,
    pinnedDims: pinnedDimsObj,
    title: `${metric.label} across ${xDim.label}`,
    subtitle: pinnedSummary || cube.subtitle || cube.title,
    cubeTitle: cube.title,
    chartMode,
    xDim,
    xValues,
    xLabels,
    activeXValue: activeXVal,
    activeXIndex: activeXIdx,
    metric,
    series: seriesModels,
    activeSliceRows,
    headline,
    pinnedSummary,
    activeNotes,
  };
}

export function buildCanonicalArtifactName(plotModel, ext = "svg") {
  const cleanExt = sanitizeToken(ext, "svg");
  return `${plotModel.canonicalStem}.${cleanExt}`;
}

export function buildSliceMetadata(plotModel) {
  return {
    generator: `benchplot@${BENCHPLOT_VERSION}`,
    schema_version: "1.0",
    cube_id: plotModel.meta.cube_id,
    slug: plotModel.meta.slug,
    study_id: plotModel.meta.study_id,
    seal_sha256: plotModel.meta.seal_sha256,
    slice_id: plotModel.sliceId,
    canonical_stem: plotModel.canonicalStem,
    metric: plotModel.metric.key,
    x_axis: plotModel.xDim.key,
    pinned_dims: plotModel.pinnedDims,
    chart_mode: plotModel.chartMode,
    series: plotModel.series.map((s) => s.id),
  };
}

function escapeCsvCell(val) {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function exportSliceCsv(plotModel) {
  const header = [
    plotModel.xDim.key,
    "series_id",
    "series_label",
    plotModel.metric.key,
    "min",
    "max",
    "n",
    "is_constant",
  ];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (let i = 0; i < plotModel.xValues.length; i++) {
    const xv = plotModel.xValues[i];
    for (const s of plotModel.series) {
      const p = s.points[i];
      if (!p) continue;
      lines.push(
        [
          xv,
          s.id,
          s.label,
          p.value,
          p.min ?? "",
          p.max ?? "",
          p.n ?? "",
          s.isConstant ? "true" : "false",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

/**
 * RFC-4180 CSV parser (zero regexes, linear time).
 */
export function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const text = String(csvText || "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) {
    rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = (r[i] ?? "").trim();
    }
    return obj;
  });
}

function median(nums) {
  const s = nums.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const SKIP_METRIC_COLS = new Set([
  "replication",
  "rep",
  "run",
  "trial",
  "iteration",
  "seed",
  "row_count",
  "num_rows",
  "num_row_groups",
  "num_rgs_or_frags",
  "file_bytes",
  "size_bytes",
  "footer_bytes",
]);

const PREFERRED_SERIES_COLS = ["engine", "series", "system", "model", "variant", "tool", "framework"];

/**
 * Convert an arbitrary tidy benchmark CSV into a validated BenchPlotCube.
 * Automatically infers series column, categorical/ordered dimensions, and numeric metrics
 * (aggregating replicates via median + min/max).
 */
export function parseCsvToCube(csvText, options = {}) {
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) {
    throw new Error("CSV contains no data rows");
  }
  const headers = Object.keys(rawRows[0]);
  const numericCols = [];
  const catCols = [];

  for (const col of headers) {
    const vals = rawRows.map((r) => r[col]).filter((v) => v !== "");
    if (vals.length === 0) continue;
    const allNum = vals.every((v) => Number.isFinite(Number(v)));
    if (allNum) {
      if (!SKIP_METRIC_COLS.has(col.toLowerCase())) {
        numericCols.push(col);
      }
    } else {
      catCols.push(col);
    }
  }

  if (numericCols.length === 0) {
    throw new Error("No plottable numeric metric columns detected in CSV");
  }

  let seriesCol = options.seriesCol;
  if (!seriesCol) {
    seriesCol =
      catCols.find((c) => PREFERRED_SERIES_COLS.includes(c.toLowerCase())) ||
      catCols[0];
  }
  if (!seriesCol) {
    throw new Error("CSV needs at least one categorical column for series");
  }

  const dimCols = (options.dimCols || catCols.filter((c) => c !== seriesCol)).filter(Boolean);
  if (dimCols.length === 0) {
    throw new Error("CSV needs at least one dimension column besides the series column");
  }

  const uniqueOrdered = (col) => {
    const seen = new Set();
    const out = [];
    for (const r of rawRows) {
      const v = r[col];
      if (v && !seen.has(v)) {
        seen.add(v);
        out.push(v);
      }
    }
    return out;
  };

  const dimensions = dimCols.map((col) => {
    const vals = uniqueOrdered(col);
    const ordered = /scale|size|rg|row_group|rows|threads|cores|batch|width/i.test(col);
    return {
      key: col.toLowerCase(),
      label: col.replaceAll("_", " "),
      ordered,
      values: vals,
    };
  });

  const seriesVals = uniqueOrdered(seriesCol);
  const series = seriesVals.map((sv, idx) => ({
    id: sv,
    label: sv,
    color: DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length],
  }));

  const metricCols = (options.metricCols || numericCols).slice(0, 8);
  const metrics = metricCols.map((col, idx) => {
    const lower = col.toLowerCase();
    let unit = "";
    let decimals = 3;
    if (lower.includes("second") || lower.endsWith("_s")) unit = "s";
    else if (lower.includes("ms")) { unit = "ms"; decimals = 1; }
    else if (lower.includes("rss") || lower.includes("_mb")) { unit = "MB"; decimals = 0; }
    else if (lower.includes("gb")) { unit = "GB"; decimals = 2; }
    else if (lower.includes("pct") || lower.includes("percent")) { unit = "%"; decimals = 1; }
    return {
      key: lower,
      label: col.replaceAll("_", " "),
      unit,
      direction: lower.includes("throughput") || lower.includes("qps") || lower.includes("score")
        ? "higher_is_better"
        : "lower_is_better",
      decimals,
      default: idx === 0,
    };
  });

  // Group replicates by (dim tuple, series)
  const grouped = new Map();
  for (const r of rawRows) {
    const sv = r[seriesCol];
    if (!sv) continue;
    const dimsObj = {};
    const parts = [sv];
    for (let i = 0; i < dimCols.length; i++) {
      const val = r[dimCols[i]];
      dimsObj[dimensions[i].key] = val;
      parts.push(val);
    }
    const key = parts.join("\u001f");
    if (!grouped.has(key)) {
      grouped.set(key, { dims: dimsObj, series: sv, buckets: {} });
    }
    const entry = grouped.get(key);
    for (let j = 0; j < metricCols.length; j++) {
      const num = Number(r[metricCols[j]]);
      if (!Number.isFinite(num)) continue;
      const mk = metrics[j].key;
      if (!entry.buckets[mk]) entry.buckets[mk] = [];
      entry.buckets[mk].push(num);
    }
  }

  const records = [];
  for (const entry of grouped.values()) {
    const values = {};
    for (const [mk, nums] of Object.entries(entry.buckets)) {
      if (nums.length === 0) continue;
      values[mk] = {
        value: Number(median(nums).toFixed(6)),
        min: Number(Math.min(...nums).toFixed(6)),
        max: Number(Math.max(...nums).toFixed(6)),
        n: nums.length,
      };
    }
    if (Object.keys(values).length > 0) {
      records.push({ dims: entry.dims, series: entry.series, values });
    }
  }

  return validateCube({
    schema_version: "1.0",
    title: options.title || "Uploaded Benchmark CSV",
    subtitle: `${rawRows.length} rows · ${records.length} aggregated cells`,
    dimensions,
    series,
    metrics,
    records,
  });
}
