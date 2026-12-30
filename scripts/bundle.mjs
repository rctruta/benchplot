/**
 * Zero-dependency bundler: stitches src/state.js + src/renderers/vanilla_svg.js + src/bench-plot.js
 * into a single self-contained ES module at dist/benchplot.js.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");

function stripLocalImports(code) {
  return code.replace(/^import\s+\{[^}]*\}\s+from\s+["']\.[^"']+["'];?\n?/gm, "");
}

const stateCode = fs.readFileSync(path.join(SRC, "state.js"), "utf8");
const rendererCode = stripLocalImports(
  fs.readFileSync(path.join(SRC, "renderers", "vanilla_svg.js"), "utf8")
);
const componentCode = stripLocalImports(
  fs.readFileSync(path.join(SRC, "bench-plot.js"), "utf8")
);

const banner = `/* benchplot v0.1.0 | Apache-2.0 License | Zero-dependency <bench-plot> Web Component */\n`;
const bundle = `${banner}\n// --- state.js ---\n${stateCode.trimEnd()}\n\n// --- renderers/vanilla_svg.js ---\n${rendererCode.trimEnd()}\n\n// --- bench-plot.js ---\n${componentCode.trimEnd()}\n`;

fs.mkdirSync(DIST, { recursive: true });
const outPath = path.join(DIST, "benchplot.js");
fs.writeFileSync(outPath, bundle, "utf8");

const bytes = Buffer.byteLength(bundle, "utf8");
console.log(`Built ${path.relative(ROOT, outPath)} (${(bytes / 1024).toFixed(1)} KiB uncompressed)`);
