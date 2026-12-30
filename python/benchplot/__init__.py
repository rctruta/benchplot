"""benchplot — Zero-dependency <bench-plot> Web Component & Pydantic V2 cube contract."""

from benchplot.render import bundle_js, catalog_schema, cube_schema, render_standalone_html
from benchplot.schema import (
    BenchPlotCatalog,
    BenchPlotCube,
    CatalogEntry,
    ContextNote,
    CubeMeta,
    CubeRecord,
    DimensionSpec,
    MetricPoint,
    MetricSpec,
    SeriesSpec,
)

__version__ = "0.1.0"

__all__ = [
    "BenchPlotCatalog",
    "BenchPlotCube",
    "CatalogEntry",
    "ContextNote",
    "CubeMeta",
    "CubeRecord",
    "DimensionSpec",
    "MetricPoint",
    "MetricSpec",
    "SeriesSpec",
    "__version__",
    "bundle_js",
    "catalog_schema",
    "cube_schema",
    "render_standalone_html",
]
