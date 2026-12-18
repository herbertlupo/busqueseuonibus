"""Download configured GTFS snapshots and validate before replacing project data."""
import csv
import io
import os
import pathlib
import tempfile
import urllib.parse
import urllib.request
import zipfile
import shutil
from regional_catalog import URL as PUBLIC_ARTESP_GTFS_URL

ROOT = pathlib.Path(__file__).resolve().parents[2]
MAX_ZIP = 90 * 1024 * 1024
MAX_UNPACKED = 1500 * 1024 * 1024
REQUIRED = {
    "routes.txt": {"route_id", "route_short_name", "route_type"},
    "stops.txt": {"stop_id", "stop_name", "stop_lat", "stop_lon"},
    "trips.txt": {"route_id", "trip_id", "service_id", "shape_id"},
    "stop_times.txt": {"trip_id", "stop_id", "stop_sequence", "arrival_time", "departure_time"},
    "shapes.txt": {"shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"},
}

def validate(path, municipal=True):
    if path.stat().st_size > MAX_ZIP:
        raise ValueError("GTFS exceeds Git-safe size limit")
    with zipfile.ZipFile(path) as z:
        files = [i for i in z.infolist() if not i.is_dir()]
        if sum(i.file_size for i in files) > MAX_UNPACKED:
            raise ValueError("GTFS expanded size exceeds limit")
        names = {}
        for info in files:
            p = pathlib.PurePosixPath(info.filename)
            if p.is_absolute() or ".." in p.parts or "\\" in info.filename or p.name in names:
                raise ValueError("invalid or ambiguous GTFS member")
            names[p.name] = info.filename
        if not REQUIRED.keys() <= names.keys() or not {"calendar.txt", "calendar_dates.txt"}.intersection(names):
            raise ValueError("GTFS missing required files")
        if municipal and any(names[k] != k for k in REQUIRED):
            raise ValueError("municipal GTFS must use flat filenames")
        counts = {}
        for name, fields in REQUIRED.items():
            with z.open(names[name]) as raw:
                reader = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
                if not fields <= set(reader.fieldnames or []):
                    raise ValueError("invalid GTFS columns")
                n = sum(1 for row in reader if name != "routes.txt" or row.get("route_type") == "3")
                if not n:
                    raise ValueError("empty GTFS table")
                counts[name] = n
        if z.testzip() is not None:
            raise ValueError("corrupt GTFS member")
        return counts

def download(url, path):
    if urllib.parse.urlparse(url).scheme != "https":
        raise ValueError("HTTPS required")
    request = urllib.request.Request(url, headers={"User-Agent": "BusqueSeuOnibus-GTFS/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response, path.open("wb") as out:
        if urllib.parse.urlparse(response.geturl()).scheme != "https":
            raise ValueError("HTTPS redirect required")
        size = 0
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_ZIP:
                raise ValueError("download size exceeds limit")
            out.write(chunk)

def main():
    feeds = [
        ("SPTrans", os.environ.get("SPTRANS_GTFS_URL", "").strip(), ROOT / "data/gtfs.zip", True),
        ("ARTESP", os.environ.get("ARTESP_GTFS_URL", "").strip() or os.environ.get("EMTU_GTFS_URL", "").strip() or PUBLIC_ARTESP_GTFS_URL, ROOT / "data/artesp.zip", False),
    ]
    selected = [f for f in feeds if f[1]]
    if not selected:
        print("No GTFS source configured; nothing changed.")
        return
    with tempfile.TemporaryDirectory(dir=ROOT / "data") as tmp:
        staged = []
        for name, url, dest, municipal in selected:
            candidate = pathlib.Path(tmp) / dest.name
            try:
                download(url, candidate)
                counts = validate(candidate, municipal)
                if dest.exists():
                    old = validate(dest, municipal)
                    for k in ("routes.txt", "stops.txt"):
                        if counts[k] < old[k] * .7:
                            raise ValueError("unexpected coverage reduction")
                if municipal:
                    from catalog import generate
                    generate(candidate, pathlib.Path(tmp) / "catalog.json")
                print(name + ": validated " + str(counts))
                staged.append((candidate, dest))
            except Exception as exc:
                raise SystemExit(name + ": GTFS update rejected (" + type(exc).__name__ + ")") from None
        for candidate, dest in staged:
            os.replace(candidate, dest)

if __name__ == "__main__":
    main()
