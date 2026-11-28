#!/usr/bin/env python3
"""Index published map assets or export a deterministic static ZIP (Shapely 2)."""
import argparse
import gzip
import hashlib
import json
import os
import tempfile
import zipfile
from pathlib import Path

from shapely import make_valid
from shapely.geometry import MultiLineString, MultiPoint, MultiPolygon, box, mapping, shape
from shapely.ops import unary_union

DATA = Path(__file__).resolve().parents[2] / "frontend/public/map-data"
MANIFEST = DATA / "alberta/manifest.json"
CATALOGS = {
    "alberta/base": "catalog.json",
    "alberta/reference": "manifest.json",
    "alberta/emergency-base": "manifest.json",
    "alberta/research": "catalog.json",
    "fort-mcmurray": "manifest.json",
}
DYNAMIC = {
    "wildfires": "/api/map/feeds/wildfires/", "perimeters": "/api/map/feeds/perimeters/",
    "alerts": "/api/map/feeds/alerts/", "orders": "/api/map/feeds/orders/",
}


def compact(value):
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


def properties(raw):
    return {"bytes": len(raw), "gzipBytes": len(gzip.compress(raw, compresslevel=9, mtime=0)),
            "sha256": hashlib.sha256(raw).hexdigest()}


def vector_metadata(raw):
    collection = json.loads(raw)
    if collection.get("type") != "FeatureCollection":
        raise ValueError("Expected FeatureCollection")
    features = collection["features"]
    if len({f["id"] for f in features}) != len(features):
        raise ValueError("Duplicate feature IDs")
    extents = [shape(f["geometry"]).bounds for f in features]
    bounds = ([min(b[0] for b in extents), min(b[1] for b in extents),
               max(b[2] for b in extents), max(b[3] for b in extents)] if extents else None)
    if bounds and not (-180 <= bounds[0] <= bounds[2] <= 180 and -90 <= bounds[1] <= bounds[3] <= 90):
        raise ValueError("Invalid geographic bounds")
    return {"count": len(features), "bounds": bounds}


def catalog_entries(group, catalog):
    if group.endswith("/base"):
        return {name: dict(record, kind=name.split(".")[0]) for name, record in catalog["assets"].items()}
    if group.endswith("/emergency-base"):
        terrain = catalog["terrain"]
        entries = {terrain["file"]: dict(terrain, kind="emergencyTerrain")}
        entries.update({v["file"]: dict(v, kind="localArterials") for v in catalog["roads"]})
        return entries
    if group.endswith("/reference"):
        return {v["file"]: dict(v, kind=k) for k, v in catalog["assets"].items()}
    if group.endswith("/research"):
        return {v["file"]: v for v in catalog["assets"]}
    scenario = {v["file"]: {"kind": v["kind"]} for v in catalog["layers"].values()}
    scenario[catalog["basemap"]["file"]] = dict(catalog["basemap"], kind="scenarioBackdrop")
    return scenario


def inventory():
    assets = []
    for group, catalog_name in CATALOGS.items():
        folder = DATA / group
        source = f"{group}/{catalog_name}"
        catalog = json.loads((DATA / source).read_bytes())
        entries = catalog_entries(group, catalog)
        entries[catalog_name] = {"kind": "sourceCatalog"}
        files = sorted(file.name for file in folder.iterdir() if file.is_file() and not file.name.startswith("."))
        if set(files) != set(entries):
            raise ValueError(f"Catalogue inventory mismatch in {group}: {set(files) ^ set(entries)}")
        for name in files:
            raw = (folder / name).read_bytes()
            record = entries[name]
            path = f"{group}/{name}"
            item = {"path": path, "url": "/map-data/" + path, "catalog": source, "kind": record["kind"],
                    "count": record.get("count"), "bounds": None, **properties(raw)}
            if name.endswith(".geojson"):
                item.update(vector_metadata(raw))
            elif name.endswith(".jpg"):
                south_west, north_east = record["bounds"]
                item["bounds"] = [south_west[1], south_west[0], north_east[1], north_east[0]]
            for field in ("year", "ways"):
                if field in record:
                    item[field] = record[field]
            for field in ("bytes", "sha256", "count", "featureCount"):
                actual = item["count" if field == "featureCount" else field]
                if field in record and record[field] != actual:
                    raise ValueError(f"{field} mismatch in {path}. Rebuild the source catalogue.")
            assets.append(item)
    return assets


def pack_summary(items):
    return {"assets": [i["path"] for i in items], "bytes": sum(i["bytes"] for i in items),
            "gzipBytes": sum(i["gzipBytes"] for i in items)}


def manifest():
    items = inventory()
    essentials = [a for a in items if a["path"].startswith(
        ("alberta/base/", "alberta/reference/", "alberta/emergency-base/")
    ) and a["kind"] != "localArterials"]
    full = [a for a in items if a["path"].startswith("alberta/")]
    scenario = [a for a in items if a["path"].startswith("fort-mcmurray/")]
    boundary = next(a for a in items if a["path"] == "alberta/base/boundary.geojson")
    result = {
        "schemaVersion": 1, "crs": "OGC:CRS84", "bounds": boundary["bounds"],
        "pathBase": "/map-data/", "assets": items,
        "packs": {"essentials": pack_summary(essentials), "full": pack_summary(full),
                  "scenario": pack_summary(scenario)},
        "dynamicEndpoints": DYNAMIC,
    }
    result["version"] = "map-03-" + hashlib.sha256(compact(result)).hexdigest()[:16]
    return result


def components(geometry, simple):
    if geometry.is_empty:
        return []
    if geometry.geom_type == simple:
        return [geometry]
    return [part for child in getattr(geometry, "geoms", ()) for part in components(child, simple)]


def clipped(collection, region):
    result = []
    for feature in collection["features"]:
        original = shape(feature["geometry"])
        if not original.is_valid:
            original = make_valid(original)
        if not original.intersects(region):
            continue
        simple = feature["geometry"]["type"].removeprefix("Multi")
        geometry = original.intersection(region)
        # A boundary-only touch can reduce a polygon to a line. Keep only parts
        # matching the dimension of the source feature.
        parts = components(geometry, simple)
        if not parts:
            continue
        if len(parts) > 1:
            constructor = {"Polygon": MultiPolygon, "LineString": MultiLineString, "Point": MultiPoint}[simple]
            geometry = constructor(parts)
            if not geometry.is_valid:
                geometry = unary_union(parts)
        else:
            geometry = parts[0]
        result.append(dict(feature, geometry=mapping(geometry)))
    return dict(collection, features=result)


def write_archive(output, index, selection, bbox, years):
    if output.suffix.lower() != ".zip":
        raise ValueError("Use a .zip output path")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False, suffix=".zip") as temporary:
        temp = Path(temporary.name)
    try:
        with zipfile.ZipFile(temp, "w") as archive:
            def put(path, data):
                info = zipfile.ZipInfo(path)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, data, compresslevel=9)

            rows = []
            region = box(*bbox) if bbox else None
            paths = set(index["packs"]["full" if region is not None else selection]["assets"])
            for item in index["assets"]:
                if item["path"] not in paths:
                    continue
                if region is not None and item["path"].endswith(".geojson"):
                    if item["bounds"] is None or not region.intersects(box(*item["bounds"])):
                        continue
                raw = (DATA / item["path"]).read_bytes()
                if hashlib.sha256(raw).hexdigest() != item["sha256"]:
                    raise ValueError(f"Asset changed during export: {item['path']}")
                if region is None:
                    path = item["path"]
                    record = dict(item)
                elif item["kind"] == "sourceCatalog":
                    path = "source/" + item["path"]
                    record = dict(item, path=path)
                elif item["path"].endswith(".geojson") and (not years or "year" not in item or item["year"] in years):
                    collection = clipped(json.loads(raw), region)
                    if not collection["features"]:
                        continue
                    raw = compact(collection)
                    path = item["path"]
                    record = {**item, "parentSha256": item["sha256"], **properties(raw), **vector_metadata(raw)}
                    # Whole-source way counts no longer describe a clipped road class.
                    record.pop("ways", None)
                else:
                    continue
                put(path, raw)
                if region is not None:
                    record["catalog"] = "source/" + item["catalog"]
                record.pop("url", None)
                rows.append(record)
            package = {"schemaVersion": 1, "parentVersion": index["version"],
                       "pack": "regional" if bbox else selection, "bounds": bbox or index["bounds"],
                       "years": years, "crs": index["crs"], "assets": rows}
            if selection == "scenario" and not bbox:
                package["bounds"] = next(i["bounds"] for i in rows if i["kind"] == "scenarioBackdrop")
            package["version"] = hashlib.sha256(compact(package)).hexdigest()[:24]
            put("pack.json", compact(package))
        with zipfile.ZipFile(temp) as archive:
            if archive.testzip() is not None:
                raise ValueError("ZIP integrity check failed")
            for row in rows:
                if hashlib.sha256(archive.read(row["path"])).hexdigest() != row["sha256"]:
                    raise ValueError(f"ZIP checksum mismatch: {row['path']}")
        os.replace(temp, output)
    finally:
        temp.unlink(missing_ok=True)
    print(f"{output}: {output.stat().st_size:,} ZIP bytes; {len(rows)} assets; "
          f"{sum(i.get('count') or 0 for i in rows if i['path'].endswith('.geojson')):,} vector features")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify the committed index without rewriting it")
    parser.add_argument("--pack", choices=("essentials", "full", "scenario"))
    parser.add_argument("--bbox", type=float, nargs=4, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    parser.add_argument("--years", nargs="+", type=int, help="historical years included in a regional export")
    parser.add_argument("--output", type=Path, help="destination ZIP for --pack or --bbox")
    args = parser.parse_args()
    if bool(args.pack or args.bbox) != bool(args.output) or (args.pack and args.bbox) or (args.years and not args.bbox):
        parser.error("Supply either --pack or --bbox with --output. Use --years with --bbox.")
    data = manifest()
    if args.bbox:
        w, s, e, n = args.bbox
        if not (-180 <= w < e <= 180 and -90 <= s < n <= 90 and box(*args.bbox).intersects(box(*data["bounds"]))):
            parser.error("Bounds must intersect Alberta's extent and use west, south, east, north order.")
    years = sorted(set(args.years or []))
    if not set(years) <= {a["year"] for a in data["assets"] if "year" in a}:
        parser.error("One or more historical years are unavailable.")
    output = (json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()
    if args.check:
        if not MANIFEST.exists() or MANIFEST.read_bytes() != output:
            raise SystemExit("Published map manifest is missing or out of date.")
    elif not args.output:
        with tempfile.NamedTemporaryFile(dir=MANIFEST.parent, delete=False) as temp:
            temp.write(output)
        os.chmod(temp.name, 0o644)
        os.replace(temp.name, MANIFEST)
    if args.output:
        write_archive(args.output, data, args.pack, args.bbox, years)
    print(f"{data['version']}: {len(data['assets'])} indexed assets")


if __name__ == "__main__":
    main()
