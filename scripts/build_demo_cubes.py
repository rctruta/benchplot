"""Build validated real-data demo BenchPlotCube JSON files from sealed EC2 capsules."""

from __future__ import annotations

import csv
import json
import os
import pathlib
import statistics
import sys
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))

from benchplot.schema import (  # noqa: E402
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

SBD_RESULTS = pathlib.Path(
    os.environ.get(
        "SBD_RESULTS_DIR",
        str(ROOT.parent / "sql-benchmarks-dagster" / "sql_benchmarks" / "experiments" / "results"),
    )
)
OUT_DIR = ROOT / "demo" / "cubes"


def _read_seal_sha256(capsule_id: str) -> str | None:
    seal_path = SBD_RESULTS / capsule_id / "integrity.seal"
    try:
        raw = seal_path.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    if raw.startswith("SHA256="):
        return raw.split("=", 1)[1].strip()
    return raw.splitlines()[0].strip() if raw else None


def _agg(nums: list[float]) -> MetricPoint:
    return MetricPoint(
        value=round(statistics.median(nums), 4),
        min=round(min(nums), 4),
        max=round(max(nums), 4),
        n=len(nums),
    )


def build_bluesky_cube() -> BenchPlotCube:
    csv_path = SBD_RESULTS / "c928f745" / "raw_runs.csv"
    grouped: dict[tuple[str, str, str, str, str], dict[str, list[float]]] = defaultdict(
        lambda: {"duration": [], "init": [], "rss": []}
    )
    with csv_path.open(newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            key = (r["Arm"], r["Scale"], r["Row_Group"], r["Query"], r["Engine"])
            grouped[key]["duration"].append(float(r["Duration_Seconds"]))
            grouped[key]["init"].append(float(r["Init_Seconds"]))
            grouped[key]["rss"].append(float(r["Peak_RSS_MB"]))

    records = [
        CubeRecord(
            dims={"arm": arm, "scale": scale, "rg": rg, "query": query},
            series=engine,
            values={mk: _agg(vals) for mk, vals in buckets.items()},
        )
        for (arm, scale, rg, query, engine), buckets in sorted(grouped.items())
    ]

    return BenchPlotCube(
        meta=CubeMeta(
            cube_id="c928f745",
            slug="bluesky_variant",
            study_id="study-03",
            dataset="JSONBench Bluesky firehose (1M–16M rows)",
            host="AWS c7gd.2xlarge (8 vCPU Graviton3, 15.3 GiB RAM, us-east-1)",
            seal_sha256=_read_seal_sha256("c928f745"),
            source_uri="https://github.com/rctruta/sql-benchmarks-dagster/tree/main/sql_benchmarks/experiments/results/c928f745",
            tags=["parquet", "variant", "bluesky", "s3", "nvme", "ec2", "datafusion", "duckdb"],
        ),
        title="Study 03 — Bluesky Variant Row-Group Scaling (c928f745)",
        subtitle="Real Bluesky firehose (1M–16M rows) · c7gd.2xlarge (8 vCPU, 15.3 GiB) · 4 symmetric cold ABBA reps",
        default_x="scale",
        default_chart="auto",
        dimensions=[
            DimensionSpec(
                key="arm",
                label="Storage Arm",
                ordered=False,
                values=["nvme_cold", "s3_same_region"],
                labels={"nvme_cold": "Cold NVMe", "s3_same_region": "Same-Region S3"},
                default="s3_same_region",
            ),
            DimensionSpec(
                key="scale",
                label="Dataset Scale",
                ordered=True,
                values=["1m", "4m", "8m", "16m"],
                labels={"1m": "1M rows", "4m": "4M rows", "8m": "8M rows", "16m": "16M rows"},
                default="16m",
            ),
            DimensionSpec(
                key="rg",
                label="Row Group Size",
                ordered=True,
                values=["rg64k", "rg256k", "rg1m"],
                labels={"rg64k": "64K rows/RG", "rg256k": "256K rows/RG", "rg1m": "1M rows/RG"},
                default="rg1m",
            ),
            DimensionSpec(
                key="query",
                label="Query",
                ordered=False,
                values=["q1", "q3", "q4"],
                labels={
                    "q1": "Q1 (Group by collection)",
                    "q3": "Q3 (Filter + group)",
                    "q4": "Q4 (Top-10 active DIDs)",
                },
                default="q1",
            ),
        ],
        series=[
            SeriesSpec(id="dfv", label="DataFusion Variant (dfv)", color="#1c5d99", constant_over=[]),
            SeriesSpec(id="duckdb_2_0", label="DuckDB 2.0 (JSON)", color="#b45309", constant_over=[]),
        ],
        metrics=[
            MetricSpec(key="duration", label="Execution Time", unit="s", decimals=3, default=True),
            MetricSpec(key="init", label="Cold Open / Init", unit="s", decimals=3),
            MetricSpec(key="rss", label="Peak Memory (RSS)", unit="MB", decimals=0),
        ],
        records=records,
        context_notes={
            "query=q1": ContextNote(
                label="Q1 — Group by collection",
                note="Full-table aggregation on shredded commit.collection field.",
                code="SELECT data:commit.collection::VARCHAR AS event, COUNT(*) AS cnt FROM bluesky GROUP BY 1 ORDER BY 2 DESC;",
            ),
            "query=q3": ContextNote(
                label="Q3 — Filtered group-by",
                note="Selective predicate on kind='commit' plus collection aggregation.",
                code="SELECT data:commit.collection::VARCHAR AS event, COUNT(*) FROM bluesky WHERE data:kind::VARCHAR = 'commit' GROUP BY 1 ORDER BY 2 DESC;",
            ),
            "query=q4": ContextNote(
                label="Q4 — High-cardinality Top-10",
                note="Top-10 most active user DIDs (high-cardinality hash aggregation).",
                code="SELECT data:did::VARCHAR AS did, COUNT(*) AS cnt FROM bluesky GROUP BY 1 ORDER BY 2 DESC LIMIT 10;",
            ),
        },
    )


def build_clickbench_cube() -> BenchPlotCube:
    csv_path = SBD_RESULTS / "47cc581c" / "raw_runs.csv"
    grouped: dict[tuple[str, str, str, str, str], dict[str, list[float]]] = defaultdict(
        lambda: {"duration": [], "init": [], "rss": []}
    )
    with csv_path.open(newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            key = (r["Arm"], r["Scale"], r["Layout"], r["Query"], r["Engine"])
            grouped[key]["duration"].append(float(r["Duration_Seconds"]))
            grouped[key]["init"].append(float(r["Init_Seconds"]))
            grouped[key]["rss"].append(float(r["Peak_RSS_MB"]))

    records = []
    for (arm, scale, layout, query, engine), buckets in sorted(grouped.items()):
        dims = {"arm": arm, "scale": scale, "query": query}
        if layout != "lance_v2":
            dims["rg"] = layout
        records.append(
            CubeRecord(
                dims=dims,
                series=engine,
                values={mk: _agg(vals) for mk, vals in buckets.items()},
            )
        )

    return BenchPlotCube(
        meta=CubeMeta(
            cube_id="47cc581c",
            slug="clickbench_hits",
            study_id="study-04",
            dataset="ClickBench hits (1M–16M rows, 105 real columns)",
            host="AWS c7gd.2xlarge (8 vCPU Graviton3, 15.3 GiB RAM, us-east-1)",
            seal_sha256=_read_seal_sha256("47cc581c"),
            source_uri="https://github.com/rctruta/sql-benchmarks-dagster/tree/main/sql_benchmarks/experiments/results/47cc581c",
            tags=["parquet", "lance", "clickbench", "s3", "nvme", "ec2", "datafusion", "duckdb"],
        ),
        title="Study 04 — ClickBench hits (105 cols): Parquet RGs vs Lance v2.2 (47cc581c)",
        subtitle="Real ClickBench web logs (1M–16M rows, 105 cols) · c7gd.2xlarge · 4 cold ABBA reps",
        default_x="rg",
        default_chart="auto",
        dimensions=[
            DimensionSpec(
                key="arm",
                label="Storage Arm",
                ordered=False,
                values=["nvme_cold", "s3_same_region"],
                labels={"nvme_cold": "Cold NVMe", "s3_same_region": "Same-Region S3"},
                default="s3_same_region",
            ),
            DimensionSpec(
                key="scale",
                label="Dataset Scale",
                ordered=True,
                values=["1m", "4m", "8m", "16m"],
                labels={"1m": "1M rows", "4m": "4M rows", "8m": "8M rows", "16m": "16M rows"},
                default="16m",
            ),
            DimensionSpec(
                key="rg",
                label="Parquet Row Group",
                ordered=True,
                values=["rg64k", "rg256k", "rg1m"],
                labels={"rg64k": "64K rows/RG", "rg256k": "256K rows/RG", "rg1m": "1M rows/RG"},
                default="rg1m",
            ),
            DimensionSpec(
                key="query",
                label="Query",
                ordered=False,
                values=["q1", "q9", "q19", "q20", "q23"],
                labels={
                    "q1": "Q1 (1-col filter)",
                    "q9": "Q9 (4-col group + distinct)",
                    "q19": "Q19 (1-col needle)",
                    "q20": "Q20 (URL LIKE scan)",
                    "q23": "Q23 (SELECT * 105 cols)",
                },
                default="q20",
            ),
        ],
        series=[
            SeriesSpec(id="datafusion", label="DataFusion 56 (Parquet)", color="#1c5d99", constant_over=[]),
            SeriesSpec(id="duckdb_2_0", label="DuckDB 2.0 (Parquet)", color="#b45309", constant_over=[]),
            SeriesSpec(
                id="lance",
                label="Lance 15.0 (Lance v2.2)",
                color="#047857",
                constant_over=["rg"],
                constant_note="constant baseline — Lance v2.2 uses 1M-row fragments (no Parquet RG knob)",
            ),
        ],
        metrics=[
            MetricSpec(key="duration", label="Execution Time", unit="s", decimals=3, default=True),
            MetricSpec(key="init", label="Cold Open / Init", unit="s", decimals=3),
            MetricSpec(key="rss", label="Peak Memory (RSS)", unit="MB", decimals=0),
        ],
        records=records,
        context_notes={
            "query=q20": ContextNote(
                label="Q20 — Unindexed URL substring scan",
                note="Scans wide variable-length URL column (#13 of 105) with LIKE '%google%'.",
                code="SELECT COUNT(*) FROM hits WHERE URL LIKE '%google%';",
            ),
            "query=q23": ContextNote(
                label="Q23 — Full 105-column SELECT * + Top-10",
                note="Materializes all 105 columns for matching rows sorted by EventTime.",
                code="SELECT * FROM hits WHERE URL LIKE '%google%' ORDER BY EventTime LIMIT 10;",
            ),
        },
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    catalog_entries: list[CatalogEntry] = []
    for name, cube in [
        ("bluesky_c928f745.json", build_bluesky_cube()),
        ("clickbench_47cc581c.json", build_clickbench_cube()),
    ]:
        out = OUT_DIR / name
        out.write_text(json.dumps(cube.model_dump(exclude_none=True), indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {out.name} ({len(cube.records)} cells)")
        if cube.meta is None:
            raise ValueError(f"Expected CubeMeta on {name}")
        catalog_entries.append(
            CatalogEntry(
                cube_id=cube.meta.cube_id,
                slug=cube.meta.slug,
                title=cube.title,
                study_id=cube.meta.study_id,
                dataset=cube.meta.dataset,
                host=cube.meta.host,
                seal_sha256=cube.meta.seal_sha256,
                source_uri=cube.meta.source_uri,
                cube_path=f"cubes/{name}",
                dimensions=[d.key for d in cube.dimensions],
                series=[s.id for s in cube.series],
                metrics=[m.key for m in cube.metrics],
                record_count=len(cube.records),
                tags=cube.meta.tags,
            )
        )
    catalog = BenchPlotCatalog(cubes=catalog_entries)
    cat_path = ROOT / "demo" / "catalog.json"
    cat_path.write_text(json.dumps(catalog.model_dump(exclude_none=True), indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {cat_path.name} ({len(catalog.cubes)} catalog entries)")


if __name__ == "__main__":
    main()
