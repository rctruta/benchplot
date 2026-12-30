/**
 * <bench-plot> — Zero-dependency, Shadow-DOM Web Component for slicing, plotting,
 * and exporting multi-dimensional benchmark & experiment cubes.
 *
 * Strictly zero innerHTML (all DOM nodes created via createElement / createElementNS / textContent).
 * Supports pluggable renderers via `el.renderer = customRenderer` (defaults to vanillaSvgRenderer).
 */

import {
  buildCanonicalArtifactName,
  buildPlotModel,
  createInitialState,
  decodeStateFromHash,
  dimValueLabel,
  encodeStateToHash,
  exportSliceCsv,
  parseCsvToCube,
  resolveCubeMeta,
  validateCube,
} from "./state.js";
import { vanillaSvgRenderer } from "./renderers/vanilla_svg.js";

const COMPONENT_CSS = `
:host {
  display: block;
  font-family: var(--bp-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif);
  color: var(--bp-ink, #0f172a);
  --bp-accent-eff: var(--bp-accent, #1c5d99);
  --bp-bg-eff: var(--bp-bg, #ffffff);
  --bp-surface-eff: var(--bp-surface, #f8fafc);
  --bp-border-eff: var(--bp-border, #cbd5e1);
  --bp-muted-eff: var(--bp-muted, #475569);
  --bp-mono-eff: var(--bp-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
  --bp-radius-eff: var(--bp-radius, 12px);
}
* { box-sizing: border-box; }
.bp-card {
  background: var(--bp-bg-eff);
  border: 1px solid var(--bp-border-eff);
  border-radius: var(--bp-radius-eff);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bp-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px 16px;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 10px;
}
.bp-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.bp-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--bp-ink, #0f172a);
}
.bp-capsule-link {
  font-family: var(--bp-mono-eff);
  font-size: 11px;
  font-weight: 700;
  color: var(--bp-accent-eff);
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  padding: 2px 8px;
  text-decoration: none;
}
.bp-capsule-link:hover {
  background: #dbeafe;
  text-decoration: underline;
}
.bp-subtitle {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--bp-muted-eff);
  line-height: 1.4;
}
.bp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bp-btn {
  appearance: none;
  border: 1px solid var(--bp-border-eff);
  background: var(--bp-surface-eff);
  color: var(--bp-ink, #0f172a);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 7px;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.bp-btn:hover {
  background: #e2e8f0;
  border-color: #94a3b8;
}
.bp-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--bp-surface-eff);
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  padding: 10px 12px;
}
.bp-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}
.bp-row-label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--bp-muted-eff);
  min-width: 96px;
}
.bp-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.bp-pill {
  appearance: none;
  border: 1px solid var(--bp-border-eff);
  background: #ffffff;
  color: var(--bp-ink, #0f172a);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.bp-pill:hover {
  border-color: var(--bp-accent-eff);
}
.bp-pill[aria-pressed="true"] {
  background: var(--bp-accent-eff);
  border-color: var(--bp-accent-eff);
  color: #ffffff;
}
.bp-pill-subtle[aria-pressed="true"] {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}
.bp-divider {
  height: 1px;
  background: #e2e8f0;
  margin: 2px 0;
}
.bp-notice {
  font-size: 12px;
  color: #065f46;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  border-radius: 8px;
  padding: 7px 10px;
  line-height: 1.4;
}
.bp-stage {
  width: 100%;
  overflow: hidden;
}
.bp-svg {
  display: block;
  width: 100%;
  height: auto;
}
.bp-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 14px;
  font-size: 12px;
  color: var(--bp-muted-eff);
  background: var(--bp-surface-eff);
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 11px;
}
.bp-headline {
  font-weight: 700;
  color: var(--bp-ink, #0f172a);
}
.bp-readout {
  font-family: var(--bp-mono-eff);
  font-size: 11.5px;
}
.bp-note-box {
  background: var(--bp-surface-eff);
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 12px;
}
.bp-note-box pre {
  margin: 6px 0 0;
  padding: 8px 10px;
  background: #0f172a;
  color: #e2e8f0;
  border-radius: 6px;
  font-family: var(--bp-mono-eff);
  font-size: 11.5px;
  overflow-x: auto;
  white-space: pre-wrap;
}
.bp-error {
  color: #991b1b;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  font-family: var(--bp-mono-eff);
}
`;

function safeExternalHref(uri) {
  if (typeof uri !== "string" || !uri.trim()) return null;
  try {
    const parsed = new URL(uri.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const BaseHTMLElement = typeof HTMLElement !== "undefined" ? HTMLElement : class {};

export class BenchPlotElement extends BaseHTMLElement {
  static get observedAttributes() {
    return ["src", "sync-hash"];
  }

  constructor() {
    super();
    this._cube = null;
    this._state = null;
    this._renderer = vanillaSvgRenderer;
    this._width = 760;
    this._resizeObserver = null;
    this._hoverTip = "";
    this._shadow = this.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = COMPONENT_CSS;
    this._shadow.appendChild(style);

    this._root = document.createElement("div");
    this._root.className = "bp-card";
    this._shadow.appendChild(this._root);
  }

  get renderer() {
    return this._renderer;
  }

  set renderer(r) {
    if (!r || typeof r.renderSvgElement !== "function" || typeof r.renderSvgString !== "function") {
      throw new Error("Renderer must implement renderSvgElement() and renderSvgString()");
    }
    this._renderer = r;
    this._render();
  }

  get data() {
    return this._cube;
  }

  set data(cube) {
    this._loadCubeObject(cube);
  }

  setCube(cube) {
    this._loadCubeObject(cube);
  }

  get state() {
    return this._state ? { ...this._state, dims: { ...this._state.dims } } : null;
  }

  loadCsv(csvText, options = {}) {
    try {
      const cube = parseCsvToCube(csvText, options);
      this._loadCubeObject(cube);
    } catch (err) {
      this._renderError(err.message || String(err));
    }
  }

  connectedCallback() {
    if (typeof ResizeObserver !== "undefined") {
      this._resizeObserver = new ResizeObserver((entries) => {
        const w = Math.round(entries[0]?.contentRect?.width || 0);
        if (w >= 280 && Math.abs(w - this._width) >= 12) {
          this._width = Math.max(320, w - 34);
          this._renderChartOnly();
        }
      });
      this._resizeObserver.observe(this);
    }

    if (!this._cube) {
      const inlineScript = this.querySelector('script[type="application/json"]');
      if (inlineScript && inlineScript.textContent && inlineScript.textContent.trim()) {
        try {
          this._loadCubeObject(JSON.parse(inlineScript.textContent));
          return;
        } catch (err) {
          this._renderError(`Invalid embedded JSON cube: ${err.message}`);
          return;
        }
      }
      const src = this.getAttribute("src");
      if (src) {
        this._fetchCube(src);
      }
    }
  }

  disconnectedCallback() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (name === "src" && newVal && newVal !== oldVal && this.isConnected) {
      this._fetchCube(newVal);
    }
  }

  async _fetchCube(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching cube`);
      const json = await res.json();
      this._loadCubeObject(json);
    } catch (err) {
      this._renderError(`Failed to load cube: ${err.message}`);
    }
  }

  _loadCubeObject(cube) {
    try {
      this._cube = validateCube(cube);
      const useHash = this.hasAttribute("sync-hash");
      const hashOverrides =
        useHash && typeof window !== "undefined"
          ? decodeStateFromHash(window.location.hash, this._cube)
          : {};
      this._state = createInitialState(this._cube, hashOverrides);
      this._hoverTip = "";
      const rectW = Math.round(this.getBoundingClientRect().width || 0);
      if (rectW >= 320) this._width = Math.max(320, rectW - 34);
      this._render();
    } catch (err) {
      this._renderError(err.message || String(err));
    }
  }

  _emitChange(plotModel) {
    const meta = resolveCubeMeta(this._cube);
    if (this.hasAttribute("sync-hash") && typeof window !== "undefined" && window.history) {
      const hash = encodeStateToHash(this._state, { cubeId: meta.cube_id });
      window.history.replaceState(null, "", hash);
    }
    this.dispatchEvent(
      new CustomEvent("slice-change", {
        bubbles: true,
        composed: true,
        detail: {
          cubeId: meta.cube_id,
          sliceId: plotModel.sliceId,
          canonicalStem: plotModel.canonicalStem,
          state: this.state,
          plotModel,
        },
      })
    );
  }

  _renderError(msg) {
    const box = document.createElement("div");
    box.className = "bp-error";
    box.textContent = `bench-plot error: ${msg}`;
    this._root.replaceChildren(box);
  }

  _makePillRow(labelText, items, activeKey, onSelect, { subtle = false } = {}) {
    const row = document.createElement("div");
    row.className = "bp-row";
    const lbl = document.createElement("span");
    lbl.className = "bp-row-label";
    lbl.textContent = labelText;
    row.appendChild(lbl);

    const pills = document.createElement("div");
    pills.className = "bp-pills";
    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = subtle ? "bp-pill bp-pill-subtle" : "bp-pill";
      btn.setAttribute("aria-pressed", item.key === activeKey ? "true" : "false");
      btn.textContent = item.label;
      btn.addEventListener("click", () => onSelect(item.key));
      pills.appendChild(btn);
    }
    row.appendChild(pills);
    return row;
  }

  _renderChartOnly() {
    if (!this._cube || !this._state || !this._stageEl) return;
    const plotModel = buildPlotModel(this._cube, this._state);
    const svgEl = this._renderer.renderSvgElement(plotModel, {
      width: this._width,
      doc: document,
      onSelectX: (xv) => {
        this._state.dims[plotModel.xDim.key] = xv;
        this._hoverTip = "";
        this._render();
      },
      onHover: (tip) => {
        this._hoverTip = tip;
        if (this._readoutEl) this._readoutEl.textContent = tip;
      },
    });
    this._stageEl.replaceChildren(svgEl);
  }

  _render() {
    if (!this._cube || !this._state) return;
    const plotModel = buildPlotModel(this._cube, this._state);
    const frag = document.createDocumentFragment();

    // Header + utility actions
    const top = document.createElement("div");
    top.className = "bp-top";

    const titles = document.createElement("div");
    const titleRow = document.createElement("div");
    titleRow.className = "bp-title-row";
    const h = document.createElement("h3");
    h.className = "bp-title";
    h.textContent = this._cube.title;
    titleRow.appendChild(h);

    const safeHref = safeExternalHref(plotModel.meta.source_uri);
    if (safeHref) {
      const link = document.createElement("a");
      link.className = "bp-capsule-link";
      link.href = safeHref;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${plotModel.meta.cube_id} ↗`;
      link.title = `Open source capsule ${plotModel.meta.cube_id}`;
      titleRow.appendChild(link);
    }
    titles.appendChild(titleRow);
    if (this._cube.subtitle) {
      const sub = document.createElement("p");
      sub.className = "bp-subtitle";
      sub.textContent = this._cube.subtitle;
      titles.appendChild(sub);
    }
    top.appendChild(titles);

    const actions = document.createElement("div");
    actions.className = "bp-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "bp-btn";
    copyBtn.textContent = "Copy Link";
    copyBtn.addEventListener("click", async () => {
      const hash = encodeStateToHash(this._state, { cubeId: plotModel.meta.cube_id });
      const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
      if (window.history) window.history.replaceState(null, "", hash);
      try {
        if (navigator.clipboard) await navigator.clipboard.writeText(url);
        copyBtn.textContent = "Copied ✓";
        setTimeout(() => { copyBtn.textContent = "Copy Link"; }, 1400);
      } catch {
        copyBtn.textContent = "URL Updated";
        setTimeout(() => { copyBtn.textContent = "Copy Link"; }, 1400);
      }
    });
    actions.appendChild(copyBtn);

    const svgBtn = document.createElement("button");
    svgBtn.type = "button";
    svgBtn.className = "bp-btn";
    svgBtn.textContent = "Download SVG";
    svgBtn.addEventListener("click", () => {
      const svgStr = this._renderer.renderSvgString(plotModel, { width: Math.max(760, this._width) });
      const fname = buildCanonicalArtifactName(plotModel, "svg");
      triggerDownload(fname, svgStr, "image/svg+xml;charset=utf-8");
    });
    actions.appendChild(svgBtn);

    const csvBtn = document.createElement("button");
    csvBtn.type = "button";
    csvBtn.className = "bp-btn";
    csvBtn.textContent = "Download CSV";
    csvBtn.addEventListener("click", () => {
      const csvStr = exportSliceCsv(plotModel);
      const fname = buildCanonicalArtifactName(plotModel, "csv");
      triggerDownload(fname, csvStr, "text/csv;charset=utf-8");
    });
    actions.appendChild(csvBtn);

    top.appendChild(actions);
    frag.appendChild(top);

    // Controls block: Plot axes/metric/chart + pinned dimension filters
    const controls = document.createElement("div");
    controls.className = "bp-controls";

    const multiDims = this._cube.dimensions.filter((d) => d.values.length >= 2);
    if (multiDims.length > 1) {
      controls.appendChild(
        this._makePillRow(
          "Plot across",
          multiDims.map((d) => ({ key: d.key, label: d.label })),
          this._state.xAxis,
          (key) => {
            this._state.xAxis = key;
            this._hoverTip = "";
            this._render();
          },
          { subtle: true }
        )
      );
    }

    if (this._cube.metrics.length > 1) {
      controls.appendChild(
        this._makePillRow(
          "Metric",
          this._cube.metrics.map((m) => ({ key: m.key, label: m.unit ? `${m.label} (${m.unit})` : m.label })),
          this._state.metric,
          (key) => {
            this._state.metric = key;
            this._hoverTip = "";
            this._render();
          },
          { subtle: true }
        )
      );
    }

    controls.appendChild(
      this._makePillRow(
        "Chart type",
        [
          { key: "auto", label: `Auto (${plotModel.chartMode === "line" ? "Line" : "Bars"})` },
          { key: "line", label: "Line" },
          { key: "bar", label: "Grouped Bars" },
        ],
        this._state.chartType,
        (key) => {
          this._state.chartType = key;
          this._hoverTip = "";
          this._render();
        },
        { subtle: true }
      )
    );

    const pinnedDims = this._cube.dimensions.filter((d) => d.key !== plotModel.xDim.key && d.values.length > 1);
    if (pinnedDims.length > 0) {
      const div = document.createElement("div");
      div.className = "bp-divider";
      controls.appendChild(div);
      for (const d of pinnedDims) {
        controls.appendChild(
          this._makePillRow(
            d.label,
            d.values.map((v) => ({ key: v, label: dimValueLabel(d, v) })),
            this._state.dims[d.key],
            (val) => {
              this._state.dims[d.key] = val;
              this._hoverTip = "";
              this._render();
            }
          )
        );
      }
    }
    frag.appendChild(controls);

    // Constant-series explanation banner when applicable
    const constSeries = plotModel.series.filter((s) => s.isConstant);
    if (constSeries.length > 0) {
      const notice = document.createElement("div");
      notice.className = "bp-notice";
      notice.textContent = constSeries
        .map((s) => `${s.label}: ${s.constantNote}`)
        .join(" · ");
      frag.appendChild(notice);
    }

    // Responsive SVG chart stage
    const stage = document.createElement("div");
    stage.className = "bp-stage";
    this._stageEl = stage;
    frag.appendChild(stage);

    // Headline + live hover readout footer
    const footer = document.createElement("div");
    footer.className = "bp-footer";
    const headlineEl = document.createElement("span");
    headlineEl.className = "bp-headline";
    headlineEl.textContent = plotModel.headline || plotModel.pinnedSummary;
    const readoutEl = document.createElement("span");
    readoutEl.className = "bp-readout";
    readoutEl.textContent =
      this._hoverTip ||
      `Selected ${plotModel.xDim.label}: ${dimValueLabel(plotModel.xDim, plotModel.activeXValue)} (hover or click any point)`;
    this._readoutEl = readoutEl;
    footer.appendChild(headlineEl);
    footer.appendChild(readoutEl);
    frag.appendChild(footer);

    // Optional context notes / SQL block
    if (plotModel.activeNotes.length > 0) {
      for (const note of plotModel.activeNotes) {
        const box = document.createElement("div");
        box.className = "bp-note-box";
        const strong = document.createElement("strong");
        strong.textContent = note.label || `${note.dimKey} = ${note.dimValue}`;
        box.appendChild(strong);
        if (note.note) {
          const p = document.createElement("span");
          p.textContent = ` — ${note.note}`;
          box.appendChild(p);
        }
        if (note.code) {
          const pre = document.createElement("pre");
          pre.textContent = note.code;
          box.appendChild(pre);
        }
        frag.appendChild(box);
      }
    }

    this._root.replaceChildren(frag);
    this._renderChartOnly();
    this._emitChange(plotModel);
  }
}

export function registerBenchPlot(tagName = "bench-plot") {
  if (typeof customElements !== "undefined" && !customElements.get(tagName)) {
    customElements.define(tagName, BenchPlotElement);
  }
}

registerBenchPlot();
