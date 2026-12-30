/**
 * Build a zero-CORS, double-clickable offline HTML playground at demo/standalone.html
 * with dist/benchplot.js + real Study 03 & Study 04 cubes inlined directly.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundleJs = fs
  .readFileSync(path.join(ROOT, "dist", "benchplot.js"), "utf8")
  .replace(/^export\s+/gm, "");
const clickbenchJson = fs.readFileSync(path.join(ROOT, "demo", "cubes", "clickbench_47cc581c.json"), "utf8");
const blueskyJson = fs.readFileSync(path.join(ROOT, "demo", "cubes", "bluesky_c928f745.json"), "utf8");

function safeScriptJson(jsonText) {
  return jsonText.replaceAll("</script", "<\\/script");
}

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>benchplot — Offline Standalone Playground</title>
  <style>
    :root { color-scheme: light; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      line-height: 1.5;
    }
    main {
      max-width: 980px;
      margin: 0 auto;
      padding: 28px 18px 64px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    header h1 { margin: 0; font-size: 23px; letter-spacing: -0.02em; }
    header p { margin: 6px 0 0; color: #475569; font-size: 14px; }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px 14px;
    }
    .toolbar button, .toolbar label {
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #0f172a;
      cursor: pointer;
    }
    .toolbar button.active {
      background: #1c5d99;
      border-color: #1c5d99;
      color: #ffffff;
    }
    .toolbar input[type="file"] { display: none; }
    .hint { font-size: 12px; color: #64748b; margin-left: auto; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1><code>&lt;bench-plot&gt;</code> Offline Playground (Zero Server Required)</h1>
      <p>Try switching <strong>Plot across</strong> (Scale ↔ Row Group ↔ Query ↔ Arm), toggling <strong>Metric</strong> (Duration ↔ Init ↔ Peak RSS), exporting SVG/CSV, or loading any local benchmark CSV.</p>
    </header>

    <div class="toolbar">
      <button type="button" id="btn-clickbench" class="active">Study 04: ClickBench (1,120 runs)</button>
      <button type="button" id="btn-bluesky">Study 03: Bluesky Variant (576 runs)</button>
      <label for="file-upload">Load Local CSV / JSON…</label>
      <input type="file" id="file-upload" accept=".csv,.json" />
      <span class="hint" id="status-hint">Offline standalone mode</span>
    </div>

    <bench-plot id="explorer" sync-hash></bench-plot>
  </main>

  <script id="cube-clickbench" type="application/json">${safeScriptJson(clickbenchJson)}</script>
  <script id="cube-bluesky" type="application/json">${safeScriptJson(blueskyJson)}</script>
  <script>
${bundleJs.replaceAll("</script", "<\\/script")}

  (function () {
    const explorer = document.getElementById("explorer");
    const statusHint = document.getElementById("status-hint");
    const btnClickbench = document.getElementById("btn-clickbench");
    const btnBluesky = document.getElementById("btn-bluesky");
    const fileInput = document.getElementById("file-upload");

    const cubes = {
      clickbench: JSON.parse(document.getElementById("cube-clickbench").textContent),
      bluesky: JSON.parse(document.getElementById("cube-bluesky").textContent),
    };
    const byId = {
      "47cc581c": "clickbench",
      "c928f745": "bluesky",
    };

    function setStatusLoaded(cube, fallbackLabel) {
      statusHint.replaceChildren();
      const cid = cube && cube.meta ? cube.meta.cube_id : fallbackLabel;
      const uri = cube && cube.meta ? cube.meta.source_uri : null;
      statusHint.appendChild(document.createTextNode("Loaded "));
      let validHref = null;
      if (uri) {
        try {
          const u = new URL(uri);
          if (u.protocol === "https:" || u.protocol === "http:") validHref = u.href;
        } catch {}
      }
      if (validHref) {
        const a = document.createElement("a");
        a.href = validHref;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = cid + " ↗";
        a.style.color = "#1c5d99";
        a.style.fontWeight = "700";
        statusHint.appendChild(a);
      } else {
        const s = document.createElement("strong");
        s.textContent = cid;
        statusHint.appendChild(s);
      }
      if (cube && cube.records) {
        statusHint.appendChild(document.createTextNode(" (" + cube.records.length + " cells)"));
      }
    }

    function activate(key) {
      btnClickbench.classList.toggle("active", key === "clickbench");
      btnBluesky.classList.toggle("active", key === "bluesky");
      explorer.setCube(cubes[key]);
      setStatusLoaded(cubes[key], key);
    }

    btnClickbench.addEventListener("click", () => activate("clickbench"));
    btnBluesky.addEventListener("click", () => activate("bluesky"));
    fileInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const text = await file.text();
      btnClickbench.classList.remove("active");
      btnBluesky.classList.remove("active");
      if (file.name.toLowerCase().endsWith(".json")) {
        explorer.setCube(JSON.parse(text));
      } else {
        explorer.loadCsv(text, { title: file.name });
      }
      statusHint.textContent = "Loaded " + file.name;
    });

    const hashId = extractCubeIdFromHash(window.location.hash);
    activate(byId[hashId] || "clickbench");
  })();
  </script>
</body>
</html>
`;

const outPath = path.join(ROOT, "demo", "standalone.html");
fs.writeFileSync(outPath, html, "utf8");
console.log(`Built ${path.relative(ROOT, outPath)} (${(Buffer.byteLength(html, "utf8") / 1024).toFixed(1)} KiB)`);
