"""python bench.py <dataset_dir> : latensi dan sebaran ELA per kelas."""
import pathlib
import statistics
import sys

from app import analyze

root = pathlib.Path(sys.argv[1])
ms = []
for label in ("legit", "fraud"):
    results = [analyze(p.read_bytes()) for p in sorted((root / label).glob("*.[jp][pn]g"))]
    ms += [r["elapsed_ms"] for r in results]
    ela = [r["ela_score"] for r in results]
    print(f"{label}: n={len(results)} ela_median={statistics.median(ela):.1f} min={min(ela):.1f} max={max(ela):.1f}")
ms.sort()
print(f"latency median_ms={ms[len(ms) // 2]} p95_ms={ms[int(len(ms) * 0.95)]}")
