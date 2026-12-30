"""Pytest suite for benchplot Python package, Pydantic V2 contracts, HTML renderer, CLI, and hook wiring."""

from __future__ import annotations

import pathlib
import subprocess

import pytest
from pydantic import ValidationError

from benchplot import (
    BenchPlotCatalog,
    BenchPlotCube,
    __version__,
    bundle_js,
    catalog_schema,
    cube_schema,
    render_standalone_html,
)
from benchplot.cli import main as cli_main

ROOT = pathlib.Path(__file__).resolve().parent.parent


def test_version_and_bundled_assets() -> None:
    assert __version__ == "0.1.0"
    js = bundle_js()
    assert "BenchPlotElement" in js
    assert "setCube(" in js
    assert cube_schema()["title"] == "BenchPlotCube"
    assert catalog_schema()["title"] == "BenchPlotCatalog"


def test_demo_cubes_and_catalog_validate_strictly() -> None:
    catalog = BenchPlotCatalog.model_validate_json((ROOT / "demo" / "catalog.json").read_text(encoding="utf-8"))
    assert len(catalog.cubes) >= 2
    for entry in catalog.cubes:
        cube = BenchPlotCube.model_validate_json(
            (ROOT / "demo" / entry.cube_path).read_text(encoding="utf-8")
        )
        assert cube.meta is not None
        assert cube.meta.cube_id == entry.cube_id

    with pytest.raises(ValidationError):
        BenchPlotCube.model_validate(
            {
                "schema_version": "1.0",
                "title": "bad",
                "dimensions": [],
                "series": [],
                "metrics": [],
                "records": [],
                "unexpected_extra": True,
            }
        )


def test_render_standalone_html_and_cli(tmp_path: pathlib.Path) -> None:
    cube_path = ROOT / "demo" / "cubes" / "clickbench_47cc581c.json"
    cube = BenchPlotCube.model_validate_json(cube_path.read_text(encoding="utf-8"))
    rendered = render_standalone_html(cube)
    assert "<bench-plot sync-hash>" in rendered
    assert "47cc581c" in rendered
    assert "customElements.define" in rendered

    assert cli_main(["validate", str(cube_path)]) == 0
    out_html = tmp_path / "report.html"
    assert cli_main(["render", str(cube_path), "-o", str(out_html)]) == 0
    assert out_html.is_file()
    assert "47cc581c" in out_html.read_text(encoding="utf-8")


def test_security_configs_and_hooks_present() -> None:
    r = subprocess.run(
        ["git", "config", "core.hooksPath"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.stdout.strip() == ".githooks"
    pc = (ROOT / ".pre-commit-config.yaml").read_text(encoding="utf-8")
    assert "ai-sec-gate" in pc
    assert "gitleaks" in pc
    assert (ROOT / "SECURITY.md").is_file()
    assert (ROOT / ".github" / "CODEOWNERS").is_file()
