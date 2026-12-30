"""Command-line interface for validating BenchPlotCube JSON and rendering offline HTML reports."""

from __future__ import annotations

import argparse
import pathlib
import sys
from typing import Sequence

from benchplot import __version__
from benchplot.render import render_standalone_html
from benchplot.schema import BenchPlotCube


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="benchplot",
        description="Validate BenchPlotCube JSON files and render zero-dependency offline <bench-plot> HTML reports.",
    )
    parser.add_argument("-V", "--version", action="version", version=f"benchplot {__version__}")
    sub = parser.add_subparsers(dest="command")

    val_p = sub.add_parser("validate", help="Validate a BenchPlotCube JSON file strictly via Pydantic V2")
    val_p.add_argument("cube", type=pathlib.Path, help="Path to cube JSON file")

    ren_p = sub.add_parser("render", help="Render a standalone offline <bench-plot> HTML report from a cube JSON")
    ren_p.add_argument("cube", type=pathlib.Path, help="Path to cube JSON file")
    ren_p.add_argument("-o", "--output", type=pathlib.Path, required=True, help="Output HTML file path")

    args = parser.parse_args(argv)
    if args.command == "validate":
        cube = BenchPlotCube.model_validate_json(args.cube.read_text(encoding="utf-8"))
        cid = cube.meta.cube_id if cube.meta else "untagged"
        print(f"valid: {args.cube} (cube_id={cid}, records={len(cube.records)}, metrics={len(cube.metrics)})")
        return 0

    if args.command == "render":
        cube = BenchPlotCube.model_validate_json(args.cube.read_text(encoding="utf-8"))
        html_out = render_standalone_html(cube)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(html_out, encoding="utf-8")
        print(f"rendered: {args.output} ({len(html_out):,} bytes)")
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
