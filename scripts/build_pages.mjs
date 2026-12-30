/**
 * Assemble static GitHub Pages site at _site/ for the live benchplot playground.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "_site");

fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(path.join(SITE, "dist"), { recursive: true });
fs.mkdirSync(path.join(SITE, "cubes"), { recursive: true });
fs.mkdirSync(path.join(SITE, "schemas"), { recursive: true });

fs.copyFileSync(path.join(ROOT, "dist", "benchplot.js"), path.join(SITE, "dist", "benchplot.js"));
fs.copyFileSync(path.join(ROOT, "demo", "catalog.json"), path.join(SITE, "catalog.json"));
fs.copyFileSync(path.join(ROOT, "demo", "standalone.html"), path.join(SITE, "standalone.html"));

for (const name of fs.readdirSync(path.join(ROOT, "demo", "cubes"))) {
  if (name.endsWith(".json")) {
    fs.copyFileSync(path.join(ROOT, "demo", "cubes", name), path.join(SITE, "cubes", name));
  }
}
for (const name of fs.readdirSync(path.join(ROOT, "schemas"))) {
  if (name.endsWith(".json")) {
    fs.copyFileSync(path.join(ROOT, "schemas", name), path.join(SITE, "schemas", name));
  }
}

const indexHtml = fs
  .readFileSync(path.join(ROOT, "demo", "index.html"), "utf8")
  .replace("../dist/benchplot.js", "./dist/benchplot.js");
fs.writeFileSync(path.join(SITE, "index.html"), indexHtml, "utf8");
console.log("Assembled _site/ for GitHub Pages");
