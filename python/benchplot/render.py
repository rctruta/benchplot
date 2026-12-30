"""Bundled JS asset loader and zero-dependency offline HTML report renderer."""

from __future__ import annotations

import html
import importlib.resources
import json
import pathlib
from typing import Any

from benchplot.schema import BenchPlotCube


def _read_asset(filename: str, fallback_rel: tuple[str, ...]) -> str:
    try:
        ref = importlib.resources.files("benchplot").joinpath("_assets", filename)
        return ref.read_text(encoding="utf-8")
    except (FileNotFoundError, ModuleNotFoundError, OSError):
        repo_root = pathlib.Path(__file__).resolve().parent.parent.parent
        return repo_root.joinpath(*fallback_rel).read_text(encoding="utf-8")


def bundle_js() -> str:
    """Return the bundled zero-dependency <bench-plot> ES module source."""
    return _read_asset("benchplot.js", ("dist", "benchplot.js"))


def cube_schema() -> dict[str, Any]:
    """Return the JSON Schema Draft 2020-12 dictionary for BenchPlotCube."""
    return json.loads(_read_asset("cube.schema.json", ("schemas", "cube.schema.json")))


def catalog_schema() -> dict[str, Any]:
    """Return the JSON Schema Draft 2020-12 dictionary for BenchPlotCatalog."""
    return json.loads(_read_asset("catalog.schema.json", ("schemas", "catalog.schema.json")))


def render_standalone_html(
    cube: BenchPlotCube | dict[str, Any],
    *,
    page_title: str | None = None,
) -> str:
    """Render a self-contained, zero-server offline HTML page embedding <bench-plot> and the validated cube."""
    validated = cube if isinstance(cube, BenchPlotCube) else BenchPlotCube.model_validate(cube)
    title = html.escape(page_title or validated.title)
    cube_json = json.dumps(validated.model_dump(exclude_none=True), separators=(",", ":"), sort_keys=True)
    safe_cube_json = cube_json.replace("</", "<\\/")

    # Strip ES module `export ` prefixes for classic <script> execution over file:// without CORS errors
    raw_js = bundle_js()
    inline_lines = [
        line[7:] if line.startswith("export ") else line
        for line in raw_js.splitlines()
    ]
    safe_js = "\n".join(inline_lines).replace("</script", "<\\/script")

    return (
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8" />\n'
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />\n'
        f"  <title>{title}</title>\n"
        "  <style>\n"
        "    body { margin: 0; background: #f8fafc; color: #0f172a; "
        'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }\n'
        "    main { max-width: 980px; margin: 0 auto; padding: 24px 16px 56px; }\n"
        "  </style>\n"
        "</head>\n"
        "<body>\n"
        "  <main>\n"
        '    <bench-plot sync-hash>\n'
        f'      <script type="application/json">{safe_cube_json}</script>\n'
        "    </bench-plot>\n"
        "  </main>\n"
        f"  <script>\n{safe_js}\n  </script>\n"
        "</body>\n"
        "</html>\n"
    )
