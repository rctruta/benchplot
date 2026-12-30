/**
 * Pluggable Path 1 Renderer: Zero-dependency, geometry-safe deterministic SVG engine.
 *
 * Interface contract (shared with any future Path 2 adapter, e.g. Observable Plot):
 *   - computeLayout(plotModel, { width }) -> pure geometry layout descriptor
 *   - renderSvgString(plotModel, { width }) -> standalone SVG string (for download & Node tests)
 *   - renderSvgElement(plotModel, { width, doc, onSelectX, onHover }) -> interactive DOM SVGElement (zero innerHTML)
 *
 * Mechanical invariants verified by tests/geometry.test.mjs at 360px, 760px, and 1100px:
 *   1. Zero text-vs-text collisions.
 *   2. Zero text-vs-bar collisions.
 *   3. Zero viewBox clipping (every text bbox stays strictly inside [0, width] x [0, height]).
 */

import { buildSliceMetadata } from "../state.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SANS_FONT = "-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif";
const MONO_FONT = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace";

export function estimateTextPx(text, fontSize, { mono = false } = {}) {
  // Conservative width estimate slightly wider than actual glyphs so rendered text never clips.
  const factor = mono ? 0.64 : 0.58;
  return String(text || "").length * fontSize * factor;
}

export function truncateToWidth(text, maxPx, fontSize, { mono = false } = {}) {
  const s = String(text || "");
  if (estimateTextPx(s, fontSize, { mono }) <= maxPx) return s;
  const charPx = fontSize * (mono ? 0.64 : 0.58);
  const maxChars = Math.max(3, Math.floor(maxPx / charPx) - 1);
  return `${s.slice(0, maxChars).trimEnd()}…`;
}

export function wrapLabelLines(text, maxChars = 20) {
  const clean = String(text || "").trim().split(/\s+/).join(" ");
  if (clean.length <= maxChars) return [clean];
  // Prefer splitting cleanly right before an opening parenthesis
  const parenIdx = clean.indexOf(" (");
  if (parenIdx > 0 && parenIdx <= maxChars) {
    return [clean.slice(0, parenIdx).trim(), clean.slice(parenIdx + 1).trim()];
  }
  const words = clean.split(" ");
  if (words.length === 1) return [clean];
  let bestSplit = 1;
  let bestMax = clean.length;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(" ");
    const l2 = words.slice(i).join(" ");
    const m = Math.max(l1.length, l2.length);
    if (m < bestMax) {
      bestMax = m;
      bestSplit = i;
    }
  }
  return [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
}

export function resolveVerticalCollisions(items, { minY, maxY, minGap = 15 }) {
  if (!items || items.length === 0) return new Map();
  const ordered = items.slice().sort((a, b) => a.desiredY - b.desiredY);
  const ys = ordered.map((it) => Math.max(minY, Math.min(maxY, it.desiredY)));

  for (let i = 1; i < ys.length; i++) {
    if (ys[i] - ys[i - 1] < minGap) {
      ys[i] = ys[i - 1] + minGap;
    }
  }
  if (ys[ys.length - 1] > maxY) {
    const overflow = ys[ys.length - 1] - maxY;
    ys[ys.length - 1] -= overflow;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i + 1] - ys[i] < minGap) {
        ys[i] = ys[i + 1] - minGap;
      }
    }
  }
  if (ys[0] < minY) {
    ys[0] = minY;
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] - ys[i - 1] < minGap) {
        ys[i] = ys[i - 1] + minGap;
      }
    }
  }
  const out = new Map();
  for (let i = 0; i < ordered.length; i++) {
    out.set(ordered[i].id, ys[i]);
  }
  return out;
}

function niceCeiling(maxVal) {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return 1;
  const padded = maxVal * 1.12;
  const exp = Math.floor(Math.log10(padded));
  const mag = 10 ** exp;
  const norm = padded / mag;
  let nice;
  if (norm <= 1.2) nice = 1.2;
  else if (norm <= 1.5) nice = 1.5;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 3) nice = 3;
  else if (norm <= 4) nice = 4;
  else if (norm <= 5) nice = 5;
  else if (norm <= 6) nice = 6;
  else if (norm <= 8) nice = 8;
  else nice = 10;
  return nice * mag;
}

function formatTickValue(val, metric) {
  const unit = metric && metric.unit ? metric.unit : "";
  let s;
  if (val === 0) s = "0";
  else if (Math.abs(val) >= 100) s = Math.round(val).toString();
  else if (Math.abs(val) >= 10) s = Number(val.toFixed(1)).toString();
  else if (Math.abs(val) >= 1) s = Number(val.toFixed(2)).toString();
  else s = Number(val.toFixed(3)).toString();
  return unit ? `${s}${unit}` : s;
}

function layoutHeaderAndLegend(plotModel, w) {
  const nodes = [];
  const padX = 18;
  const maxTextW = w - padX * 2;
  const titleFs = w < 440 ? 12.5 : 14;
  const titleMaxChars = Math.max(24, Math.floor(maxTextW / (titleFs * 0.58)));
  const titleLines = wrapLabelLines(plotModel.title, titleMaxChars).map((ln) =>
    truncateToWidth(ln, maxTextW, titleFs, { mono: false })
  );

  let cy = 24;
  for (const tl of titleLines) {
    nodes.push({
      tag: "text",
      attrs: { x: padX, y: cy, "font-family": SANS_FONT, "font-size": titleFs, "font-weight": "700", fill: "#0f172a" },
      text: tl,
    });
    cy += titleFs + 4;
  }

  if (plotModel.subtitle) {
    const subFs = w < 440 ? 10 : 11;
    const subTxt = truncateToWidth(plotModel.subtitle, maxTextW, subFs, { mono: false });
    nodes.push({
      tag: "text",
      attrs: { x: padX, y: cy + 1, "font-family": SANS_FONT, "font-size": subFs, fill: "#475569" },
      text: subTxt,
    });
    cy += subFs + 8;
  } else {
    cy += 4;
  }

  // Flow legend cleanly across 1..N rows inside [padX, w - padX]
  const legFs = w < 440 ? 10 : 11;
  const rowH = legFs + 8;
  let lx = padX;
  let ly = cy;
  const maxX = w - padX;

  for (const s of plotModel.series) {
    const suffix = s.isConstant ? " (constant)" : "";
    const fullLabel = truncateToWidth(`${s.label}${suffix}`, maxTextW - 22, legFs, { mono: false });
    const itemW = 16 + estimateTextPx(fullLabel, legFs, { mono: false }) + 18;
    if (lx > padX && lx + itemW > maxX) {
      lx = padX;
      ly += rowH;
    }
    if (s.isConstant) {
      nodes.push({
        tag: "line",
        attrs: {
          x1: lx,
          y1: ly + 5,
          x2: lx + 12,
          y2: ly + 5,
          stroke: s.color,
          "stroke-width": "2.2",
          "stroke-dasharray": "4,2",
        },
      });
    } else {
      nodes.push({
        tag: "rect",
        attrs: { x: lx, y: ly, width: 10, height: 10, rx: 2, fill: s.color },
      });
    }
    nodes.push({
      tag: "text",
      attrs: {
        x: lx + 15,
        y: ly + 9,
        "font-family": SANS_FONT,
        "font-size": legFs,
        "font-weight": "600",
        fill: "#0f172a",
      },
      text: fullLabel,
    });
    lx += itemW;
  }

  return { nodes, contentTop: ly + rowH + 8 };
}

function layoutLineChart(plotModel, w) {
  const { nodes: headNodes, contentTop } = layoutHeaderAndLegend(plotModel, w);
  const nodes = [...headNodes];

  let maxVal = 0;
  for (const s of plotModel.series) {
    for (const p of s.points) {
      if (!p) continue;
      maxVal = Math.max(maxVal, p.value, p.max ?? 0);
    }
  }
  const yCeil = niceCeiling(maxVal);
  const tickCount = 4;
  const ticks = [];
  for (let i = 0; i <= tickCount; i++) {
    ticks.push((yCeil * i) / tickCount);
  }
  const tickLabels = ticks.map((t) => formatTickValue(t, plotModel.metric));
  const tickFs = w < 440 ? 9.5 : 10;
  const maxTickPx = Math.max(...tickLabels.map((tl) => estimateTextPx(tl, tickFs, { mono: true })));
  const pl = Math.max(46, Math.ceil(16 + maxTickPx + 10));

  const endFs = w < 440 ? 9.5 : 10.5;
  const endDisplays = plotModel.series.map((s) => {
    const last = [...s.points].reverse().find(Boolean);
    return last ? last.display : "";
  });
  const maxEndPx = Math.max(36, ...endDisplays.map((d) => estimateTextPx(d, endFs, { mono: true })));
  const pr = Math.ceil(maxEndPx + 22);

  // Compute exact X coordinates first, then bound every X label strictly inside actual slot spacing
  const nX = plotModel.xValues.length;
  const plotW = Math.max(120, w - pl - pr);
  const edgePad = Math.min(22, Math.max(10, plotW * 0.08));
  const innerW = Math.max(80, plotW - edgePad * 2);
  const xs = plotModel.xValues.map((_, i) =>
    nX === 1 ? pl + plotW / 2 : pl + edgePad + (i / (nX - 1)) * innerW
  );
  const actualSlotW = nX > 1 ? xs[1] - xs[0] : plotW;
  const xFs = w < 440 ? 9.5 : 10.5;
  const maxXSlotPx = Math.max(24, actualSlotW - 8);
  const maxXChars = Math.max(4, Math.floor(maxXSlotPx / (xFs * 0.64)));

  const wrappedX = plotModel.xLabels.map((lbl) =>
    wrapLabelLines(lbl, maxXChars).map((ln) => truncateToWidth(ln, maxXSlotPx, xFs, { mono: true }))
  );
  const maxXLines = Math.max(...wrappedX.map((ls) => ls.length));
  const pb = maxXLines > 1 ? 46 : 32;

  const minPlotH = Math.max(175, plotModel.series.length * 24 + 40);
  const plotH = w < 440 ? Math.max(minPlotH, 190) : Math.max(minPlotH, 224);
  const pt = contentTop + 8;
  const h = Math.ceil(pt + plotH + pb);

  // Y gridlines & labels
  for (let i = 0; i <= tickCount; i++) {
    const ty = pt + plotH - (ticks[i] / yCeil) * plotH;
    nodes.push({
      tag: "line",
      attrs: {
        x1: pl.toFixed(1),
        y1: ty.toFixed(1),
        x2: (pl + plotW).toFixed(1),
        y2: ty.toFixed(1),
        stroke: i === 0 ? "#94a3b8" : "#e2e8f0",
        ...(i > 0 ? { "stroke-dasharray": "3,3" } : {}),
      },
    });
    nodes.push({
      tag: "text",
      attrs: {
        x: (pl - 8).toFixed(1),
        y: (ty + 3.5).toFixed(1),
        "text-anchor": "end",
        "font-family": MONO_FONT,
        "font-size": tickFs,
        fill: "#64748b",
      },
      text: tickLabels[i],
    });
  }

  // Ensure leftmost/rightmost X labels stay strictly inside [6, w - 6] without encroaching on neighbor slots
  for (let i = 0; i < nX; i++) {
    const isCur = plotModel.xValues[i] === plotModel.activeXValue;
    if (isCur) {
      nodes.push({
        tag: "line",
        attrs: {
          x1: xs[i].toFixed(1),
          y1: pt.toFixed(1),
          x2: xs[i].toFixed(1),
          y2: (pt + plotH).toFixed(1),
          stroke: "#1c5d99",
          "stroke-opacity": "0.22",
          "stroke-width": "2",
        },
      });
    }
    const lines = wrappedX[i];
    const baseY = pt + plotH + 17;
    for (let li = 0; li < lines.length; li++) {
      // Compute safe anchor/x so extreme left/right labels never clip past viewBox
      let anchor = "middle";
      let lx = xs[i];
      const halfW = estimateTextPx(lines[li], xFs, { mono: true }) / 2;
      if (lx - halfW < 6) {
        anchor = "start";
        lx = 6;
      } else if (lx + halfW > w - 6) {
        anchor = "end";
        lx = w - 6;
      }
      nodes.push({
        tag: "text",
        attrs: {
          x: lx.toFixed(1),
          y: (baseY + li * (xFs + 3)).toFixed(1),
          "text-anchor": anchor,
          "font-family": MONO_FONT,
          "font-size": xFs,
          "font-weight": isCur ? "700" : "600",
          fill: isCur ? "#1c5d99" : "#334155",
        },
        text: lines[li],
      });
    }
  }

  // Series lines, min-max whiskers, and interactive dots
  const endTargets = [];
  const endMeta = new Map();

  for (const s of plotModel.series) {
    const coords = [];
    for (let i = 0; i < nX; i++) {
      const p = s.points[i];
      if (!p) continue;
      const cy = pt + plotH - (p.value / yCeil) * plotH;
      const yMin = p.min !== null ? pt + plotH - (p.min / yCeil) * plotH : null;
      const yMax = p.max !== null ? pt + plotH - (p.max / yCeil) * plotH : null;
      coords.push({ x: xs[i], y: cy, yMin, yMax, point: p, xIndex: i });
    }
    if (coords.length === 0) continue;

    if (coords.length >= 2) {
      const ptsStr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
      nodes.push({
        tag: "polyline",
        attrs: {
          fill: "none",
          stroke: s.color,
          "stroke-width": s.isConstant ? "2.0" : "2.5",
          ...(s.isConstant ? { "stroke-dasharray": "6,4", "stroke-opacity": "0.85" } : {}),
          points: ptsStr,
        },
      });
    }

    for (const c of coords) {
      // Min-max error whisker when spread is visible (> 1.5px)
      if (c.yMin !== null && c.yMax !== null && Math.abs(c.yMin - c.yMax) > 1.5) {
        nodes.push({
          tag: "line",
          attrs: {
            x1: c.x.toFixed(1),
            y1: c.yMax.toFixed(1),
            x2: c.x.toFixed(1),
            y2: c.yMin.toFixed(1),
            stroke: s.color,
            "stroke-width": "1.3",
            "stroke-opacity": "0.45",
          },
        });
      }
      const isCur = c.point.xValue === plotModel.activeXValue;
      const rangeStr =
        c.point.min !== null && c.point.max !== null
          ? ` (min–max ${formatTickValue(c.point.min, plotModel.metric)}–${formatTickValue(c.point.max, plotModel.metric)})`
          : "";
      const constStr = s.isConstant ? ` [${s.constantNote}]` : "";
      const tip = `${s.label} @ ${c.point.xLabel}: ${c.point.display}${rangeStr}${constStr}`;
      nodes.push({
        tag: "circle",
        attrs: {
          cx: c.x.toFixed(1),
          cy: c.y.toFixed(1),
          r: isCur ? "5.2" : "4.2",
          fill: s.isConstant ? "#ffffff" : s.color,
          stroke: s.isConstant ? s.color : "#ffffff",
          "stroke-width": isCur ? "2.2" : "1.5",
          class: "bp-point",
        },
        title: tip,
        interactive: { xValue: c.point.xValue, tip },
      });
    }

    const last = coords[coords.length - 1];
    endTargets.push({ id: s.id, desiredY: last.y });
    endMeta.set(s.id, { dotX: last.x, dotY: last.y, display: last.point.display, color: s.color });
  }

  // Collision-free right-margin endpoint callouts
  const placedEnd = resolveVerticalCollisions(endTargets, {
    minY: pt + 8,
    maxY: pt + plotH - 4,
    minGap: Math.max(14, endFs + 4.5),
  });
  const calloutX = pl + plotW + 10;
  for (const [sid, ly] of placedEnd.entries()) {
    const meta = endMeta.get(sid);
    if (Math.abs(ly - meta.dotY) > 2 || calloutX - meta.dotX > 12) {
      nodes.push({
        tag: "line",
        attrs: {
          x1: (meta.dotX + 5).toFixed(1),
          y1: meta.dotY.toFixed(1),
          x2: (calloutX - 3).toFixed(1),
          y2: (ly - 2).toFixed(1),
          stroke: meta.color,
          "stroke-width": "1",
          "stroke-opacity": "0.45",
        },
      });
    }
    nodes.push({
      tag: "text",
      attrs: {
        x: calloutX.toFixed(1),
        y: (ly + 3.5).toFixed(1),
        "font-family": MONO_FONT,
        "font-size": endFs,
        "font-weight": "700",
        fill: meta.color,
      },
      text: meta.display,
    });
  }

  return { width: w, height: h, nodes };
}

function layoutGroupedBarChart(plotModel, w) {
  const { nodes: headNodes, contentTop } = layoutHeaderAndLegend(plotModel, w);
  const nodes = [...headNodes];

  const labelFs = w < 440 ? 10 : 11;
  const valFs = w < 440 ? 9.5 : 10.5;
  const maxLeftBudget = Math.floor(w * (w < 440 ? 0.34 : 0.28));
  const maxLabelChars = Math.max(10, Math.floor((maxLeftBudget - 26) / (labelFs * 0.64)));

  const wrappedLabels = plotModel.xLabels.map((lbl) =>
    wrapLabelLines(lbl, maxLabelChars).map((ln) =>
      truncateToWidth(ln, maxLeftBudget - 26, labelFs, { mono: true })
    )
  );
  const maxLabelPx = Math.max(
    40,
    ...wrappedLabels.flatMap((ls) => ls.map((ln) => estimateTextPx(ln, labelFs, { mono: true })))
  );
  const left = Math.ceil(18 + maxLabelPx + 14);

  let maxVal = 0;
  let maxValPx = 40;
  for (const s of plotModel.series) {
    for (const p of s.points) {
      if (!p) continue;
      maxVal = Math.max(maxVal, p.value, p.max ?? 0);
      maxValPx = Math.max(maxValPx, estimateTextPx(p.display, valFs, { mono: true }));
    }
  }
  if (maxVal <= 0) maxVal = 0.1;
  const right = Math.ceil(maxValPx + 22);
  const plotW = Math.max(80, w - left - right);

  const barH = 12;
  const barGap = 4;
  const step = barH + barGap;
  const barsPerGroup = Math.max(1, plotModel.series.length);
  const rowH = Math.max(48, barsPerGroup * step + 18);
  const top = contentTop + 4;
  const h = Math.ceil(top + plotModel.xValues.length * rowH + 12);

  for (let gi = 0; gi < plotModel.xValues.length; gi++) {
    const xv = plotModel.xValues[gi];
    const isCur = xv === plotModel.activeXValue;
    const y = top + gi * rowH;

    if (isCur) {
      nodes.push({
        tag: "rect",
        attrs: {
          x: "10",
          y: (y + 2).toFixed(1),
          width: (w - 20).toFixed(1),
          height: (rowH - 4).toFixed(1),
          rx: "6",
          fill: "#f1f5f9",
        },
      });
    }
    nodes.push({
      tag: "line",
      attrs: { x1: "18", y1: y.toFixed(1), x2: (w - 18).toFixed(1), y2: y.toFixed(1), stroke: "#e2e8f0" },
    });

    const lines = wrappedLabels[gi];
    const midY = y + rowH / 2;
    if (lines.length === 1) {
      nodes.push({
        tag: "text",
        attrs: {
          x: "18",
          y: (midY + 4).toFixed(1),
          "font-family": MONO_FONT,
          "font-size": labelFs,
          "font-weight": "700",
          fill: isCur ? "#1c5d99" : "#0f172a",
        },
        text: lines[0],
      });
    } else {
      nodes.push({
        tag: "text",
        attrs: {
          x: "18",
          y: (midY - 3).toFixed(1),
          "font-family": MONO_FONT,
          "font-size": labelFs,
          "font-weight": "700",
          fill: isCur ? "#1c5d99" : "#0f172a",
        },
        text: lines[0],
      });
      nodes.push({
        tag: "text",
        attrs: {
          x: "18",
          y: (midY + 12).toFixed(1),
          "font-family": MONO_FONT,
          "font-size": Math.max(9, labelFs - 1),
          "font-weight": "600",
          fill: "#475569",
        },
        text: lines[1],
      });
    }

    const groupPoints = plotModel.series
      .map((s) => ({ series: s, point: s.points[gi] }))
      .filter((item) => item.point !== null);
    const blockH = groupPoints.length * step - barGap;
    const startBy = y + (rowH - blockH) / 2;

    for (let bi = 0; bi < groupPoints.length; bi++) {
      const { series: s, point: p } = groupPoints[bi];
      const by = startBy + bi * step;
      const bw = Math.max(4, (p.value / maxVal) * plotW);
      const constStr = s.isConstant ? ` [${s.constantNote}]` : "";
      const tip = `${s.label} @ ${p.xLabel}: ${p.display}${constStr}`;

      nodes.push({
        tag: "rect",
        attrs: {
          class: "data-bar bp-bar",
          x: left.toFixed(1),
          y: by.toFixed(1),
          width: bw.toFixed(1),
          height: barH,
          rx: "2.5",
          fill: s.color,
          ...(s.isConstant ? { "fill-opacity": "0.68", stroke: s.color, "stroke-dasharray": "4,2" } : {}),
        },
        title: tip,
        interactive: { xValue: xv, tip },
      });

      // Min-max whisker overlay if range exists
      if (p.min !== null && p.max !== null && p.max > p.min) {
        const wx0 = left + (p.min / maxVal) * plotW;
        const wx1 = left + (p.max / maxVal) * plotW;
        if (wx1 - wx0 > 2) {
          const wy = by + barH / 2;
          nodes.push({
            tag: "line",
            attrs: {
              x1: wx0.toFixed(1),
              y1: wy.toFixed(1),
              x2: wx1.toFixed(1),
              y2: wy.toFixed(1),
              stroke: "#0f172a",
              "stroke-width": "1.2",
              "stroke-opacity": "0.55",
            },
          });
        }
      }

      const labelX = Math.max(
        left + bw + 7,
        p.max !== null ? left + (p.max / maxVal) * plotW + 7 : left + bw + 7
      );
      nodes.push({
        tag: "text",
        attrs: {
          x: labelX.toFixed(1),
          y: (by + barH - 2).toFixed(1),
          "font-family": MONO_FONT,
          "font-size": valFs,
          "font-weight": "700",
          fill: "#0f172a",
        },
        text: p.display,
      });
    }
  }

  return { width: w, height: h, nodes };
}

export function computeLayout(plotModel, { width = 760 } = {}) {
  const w = Math.max(320, Math.min(1200, Math.round(width || 760)));
  const inner =
    plotModel.chartMode === "line" && plotModel.xValues.length >= 2
      ? layoutLineChart(plotModel, w)
      : layoutGroupedBarChart(plotModel, w);
  const bg = {
    tag: "rect",
    attrs: { width: inner.width, height: inner.height, rx: "10", fill: "#ffffff", stroke: "#cbd5e1" },
  };
  return {
    width: inner.width,
    height: inner.height,
    ariaLabel: `${plotModel.title} — ${plotModel.subtitle}`,
    nodes: [bg, ...inner.nodes],
  };
}

function escapeXml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderSvgString(plotModel, opts = {}) {
  const layout = computeLayout(plotModel, opts);
  const metaJson = JSON.stringify(buildSliceMetadata(plotModel));
  const lines = [
    `<svg xmlns="${SVG_NS}" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" role="img" aria-label="${escapeXml(layout.ariaLabel)}">`,
    `  <metadata data-benchplot="1">${escapeXml(metaJson)}</metadata>`,
  ];
  for (const n of layout.nodes) {
    const attrStr = Object.entries(n.attrs || {})
      .map(([k, v]) => `${k}="${escapeXml(v)}"`)
      .join(" ");
    if (n.text !== undefined) {
      lines.push(`  <${n.tag} ${attrStr}>${escapeXml(n.text)}</${n.tag}>`);
    } else if (n.title !== undefined) {
      lines.push(`  <${n.tag} ${attrStr}><title>${escapeXml(n.title)}</title></${n.tag}>`);
    } else {
      lines.push(`  <${n.tag} ${attrStr}/>`);
    }
  }
  lines.push("</svg>");
  return `${lines.join("\n")}\n`;
}

export function renderSvgElement(plotModel, { width = 760, doc = document, onSelectX, onHover } = {}) {
  const layout = computeLayout(plotModel, { width });
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", layout.ariaLabel);
  svg.classList.add("bp-svg");

  for (const n of layout.nodes) {
    const el = doc.createElementNS(SVG_NS, n.tag);
    for (const [k, v] of Object.entries(n.attrs || {})) {
      el.setAttribute(k, String(v));
    }
    if (n.text !== undefined) {
      el.textContent = n.text;
    }
    if (n.title !== undefined) {
      const titleEl = doc.createElementNS(SVG_NS, "title");
      titleEl.textContent = n.title;
      el.appendChild(titleEl);
    }
    if (n.interactive) {
      el.style.cursor = "pointer";
      if (onHover) {
        el.addEventListener("mouseenter", () => onHover(n.interactive.tip));
      }
      if (onSelectX) {
        el.addEventListener("click", () => onSelectX(n.interactive.xValue));
      }
    }
    svg.appendChild(el);
  }
  return svg;
}

export const vanillaSvgRenderer = {
  id: "vanilla-svg",
  computeLayout,
  renderSvgString,
  renderSvgElement,
};
