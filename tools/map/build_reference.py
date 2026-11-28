#!/usr/bin/env python3
"""Build Alberta reference layers from complete, locally cached official sources.

Requires Python 3.9+, curl, pyproj and shapely. See docs/map/reference.md.
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import subprocess
from collections import Counter
from datetime import datetime, timezone
from email.parser import Parser
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "frontend/public/map-data/alberta"
OUTPUT = PUBLIC / "reference"
CACHE = ROOT / ".venv/map-reference"
CANADA = "https://open.canada.ca/en/open-government-licence-canada"
AB = "https://open.alberta.ca/licence"
CGN = "https://ftp.maps.canada.ca/pub/nrcan_rncan/vector/geobase_cgn_toponyme/prov_csv_eng/cgn_ab_csv_eng.zip"
ISC = ("https://data.sac-isc.gc.ca/geomatics/rest/directories/arcgisoutput/DonneesOuvertes_OpenData/"
       "Premiere_Nation_First_Nation/Premiere_Nation_First_Nation_CSV.zip")
ODHF = "https://www150.statcan.gc.ca/n1/pub/13-26-0001/2020001/zip/odhf_v2_geojson.zip"
METIS = ("https://geospatial.alberta.ca/titan/rest/services/boundaries/"
         "municipal_metis_settlement_public/FeatureServer/0/query")
CGN_PAGE = ("https://natural-resources.canada.ca/maps-tools-publications/maps/"
            "geographical-names-canada/download-geographical-names-data")
ISC_PAGE = "https://open.canada.ca/data/en/dataset/b6567c5c-8339-4055-99fa-63f92114d9e4"
METIS_PAGE = "https://open.alberta.ca/opendata/0a469551-8e68-41b8-8a00-20d708d5d3a2"
ODHF_PAGE = "https://www150.statcan.gc.ca/n1/pub/13-26-0001/132600012020001-eng.htm"
# These place-name classes describe former places or infrastructure. Current official
# Locality names are retained, without making claims about residential occupation.
EXCLUDED_CLASSES = {"Former Locality", "Former Post Office", "Railway Point", "Post Office", "Customs Point"}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def download(name, url, refresh):
    """Read a verified cache entry or download to a temporary path before replacing it."""
    path = CACHE / name
    receipt = CACHE / (name + ".receipt.json")
    if not refresh and path.is_file() and receipt.is_file():
        info = json.loads(receipt.read_text())
        if "httpLastModified" in info and info["downloadUrl"] == url and info["sha256"] == digest(path.read_bytes()):
            return path, info
    with TemporaryDirectory(dir=CACHE) as scratch:
        new = Path(scratch) / name
        headers_path = Path(scratch) / "headers"
        subprocess.run(["curl", "--fail", "--silent", "--show-error", "--location",
                        "--retry", "2", "--max-time", "90", "--dump-header", str(headers_path),
                        "--output", str(new), url], check=True)
        data = new.read_bytes()
        if name.endswith(".zip"):
            with ZipFile(new) as archive:
                if archive.testzip():
                    raise ValueError(f"Damaged archive: {name}")
        else:
            parsed = json.loads(data)
            if "error" in parsed or parsed.get("exceededTransferLimit"):
                raise ValueError(f"Incomplete service response: {name}")
        last_response = headers_path.read_text(encoding="latin-1").strip().split("\n\n")[-1]
        headers = Parser().parsestr(last_response.partition("\n")[2])
        info = {"downloadUrl": url, "bytes": len(data), "sha256": digest(data),
                "httpLastModified": headers.get("Last-Modified"),
                "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        new.replace(path)
        receipt.write_text(json.dumps(info))
    return path, info


def csv_rows(archive, filename):
    with archive.open(filename) as raw:
        return list(csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")))


def point(identifier, name, kind, coordinates, source, municipality=None, **fields):
    if not all(isinstance(s, str) and s.strip() for s in [identifier, name, kind]):
        raise ValueError(f"Missing label, ID or classification in {source}")
    lon, lat = coordinates
    if not all(math.isfinite(v) for v in coordinates) or not (-120.2 <= lon <= -109.8 and 48.95 <= lat <= 60.05):
        raise ValueError(f"Invalid Alberta position for {identifier}: {coordinates}")
    return {"type": "Feature", "id": identifier,
            "geometry": {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]},
            "properties": {"name": name, "classification": kind, "municipality": municipality,
                           "source": source, **fields}}


def counts(features):
    return dict(sorted(Counter(f["properties"]["classification"] for f in features).items()))


def metis_codes(path, count_path):
    records = json.loads(path.read_bytes())["features"]
    if len(records) != json.loads(count_path.read_bytes())["count"]:
        raise ValueError("Incomplete Métis Settlement response")
    codes = {}
    for feature in records:
        item = feature["attributes"]
        key, code = item["METIS_NAME"], item["METIS_CODE"]
        if codes.setdefault(key, code) != code:
            raise ValueError(f"Conflicting settlement codes for {key}")
    return codes, len(records)


def named_places(path, codes):
    # NAD83 to WGS84 uses the official no-shift continental operation in Alberta.
    transform = Transformer.from_crs("EPSG:4269", "EPSG:4326", always_xy=True)
    with ZipFile(path) as archive:
        name = "cgn_ab_csv_eng.csv"
        rows = csv_rows(archive, name)
        member_date = archive.getinfo(name).date_time
    places, matched_settlements = [], set()
    rejected = Counter()
    for row in rows:
        kind = row["Generic Term"]
        if row["Generic Category"] != "Populated Place":
            rejected["Other generic categories"] += 1
            continue
        if kind in EXCLUDED_CLASSES:
            rejected[kind] += 1
            continue
        if row["Province - Territory"] != "Alberta":
            raise ValueError("Unexpected province in Alberta populated places")
        name = row["Geographical Name"]
        extra = {"nameDecisionDate": row["Decision Date"] or None,
                 "relevanceAtScale": int(row["Relevance at Scale"]) if row["Relevance at Scale"] else None}
        if kind == "Metis Settlement":
            locality = name.removesuffix(" Metis Settlement")
            extra["settlementCode"] = codes[locality]
            matched_settlements.add(locality)
        coordinates = transform.transform(float(row["Longitude"]), float(row["Latitude"]), errcheck=True)
        places.append(point("cgn:" + row["CGNDB ID"], name, kind, coordinates, "NRCan CGNDB", **extra))
    if matched_settlements != codes.keys():
        raise ValueError("Provincial and federal Métis settlement lists differ; review before publishing")
    return places, {"rawRecords": len(rows), "included": len(places), "excluded": dict(rejected),
                    "archiveMemberDate": datetime(*member_date).date().isoformat()}


def first_nations(path, boundary):
    transform = Transformer.from_crs("EPSG:4617", "EPSG:4326", always_xy=True)
    with ZipFile(path) as archive:
        name = "Premiere_Nation_First_Nation.csv"
        rows = csv_rows(archive, name)
        member_date = archive.getinfo(name).date_time
    result = []
    for row in rows:
        if row["COORD_SYS"] != "GCS_North_American_1983_CSRS":
            raise ValueError("Unexpected ISC datum")
        lon, lat = transform.transform(float(row["LONGITUDE"]), float(row["LATITUDE"]), errcheck=True)
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError("Invalid ISC location")
        if boundary.covers(Point(lon, lat)):
            result.append(point("isc:" + row["BAND_NUMBER"], row["BAND_NAME"],
                                "First Nation administrative location", (lon, lat), "Indigenous Services Canada"))
    return result, {"rawRecords": len(rows), "included": len(result), "outsideProvince": len(rows) - len(result),
                    "archiveMemberDate": datetime(*member_date).date().isoformat()}


def facilities(path, boundary):
    transform = Transformer.from_crs("EPSG:3347", "EPSG:4326", always_xy=True)
    with ZipFile(path) as archive:
        collection = json.loads(archive.read("odhf_v2.geojson"))
        providers = csv_rows(archive, "odhf_v2_data_sources.csv")
    if collection["crs"]["properties"]["name"] != "urn:ogc:def:crs:EPSG::3347":
        raise ValueError("Unexpected ODHF projection")
    result, geometries, used = [], Counter(), set()
    missing_province = unassigned_in_province = 0
    for record in collection["features"]:
        props = record["properties"]
        province = props["prov_terr"]
        if province and province != "AB":
            continue
        if not province:
            missing_province += 1
        if not record.get("geometry") and not province:
            continue
        geometry = shape(record["geometry"])
        if geometry.is_empty or not geometry.is_valid or geometry.geom_type not in {"Point", "Polygon", "MultiPolygon"}:
            raise ValueError(f"Review geometry of ODHF record {props['id']}")
        # Work in the original metric CRS to get an interior point on facility footprints.
        position = geometry.representative_point()
        coords = transform.transform(position.x, position.y, errcheck=True)
        if not province:
            unassigned_in_province += int(boundary.covers(Point(*coords)))
            continue
        used.add(props["provider"])
        geometries[geometry.geom_type] += 1
        result.append(point("odhf:" + props["id"], props["name"], props["type"], coords,
                            "Statistics Canada ODHF v2.0", municipality=props["csdname"],
                            sourceClass=props["source_class"], provider=props["provider"]))
    attributions = [row for row in providers if row["Provider"] in used]
    if used != {row["Provider"] for row in attributions}:
        raise ValueError("Missing ODHF provider attribution")
    return result, {"rawRecords": len(collection["features"]), "included": len(result),
                    "rawGeometryTypesIncluded": dict(geometries), "missingProvince": missing_province,
                    "untaggedWithGeometryInAlberta": unassigned_in_province, "providers": attributions}


def hospital_reference(health):
    result = []
    for feature in health:
        p = feature["properties"]
        if p["classification"] == "Hospital" and (p["sourceClass"] or "").casefold() == "hospital":
            result.append(dict(feature, properties=dict(p, category="medical", subtype="Hospital",
                designation="public-infrastructure", community=p["municipality"], availability="unknown",
                sourceUpdatedAt="2026-09-24", sourceUrl=ODHF_PAGE)))
    return result


def encode(layer, features):
    features.sort(key=lambda feature: feature["id"])
    ids = {feature["id"] for feature in features}
    if len(ids) != len(features) or not ids:
        raise ValueError(f"Empty layer or duplicate identifiers: {layer}")
    xs, ys = zip(*(feature["geometry"]["coordinates"] for feature in features))
    bbox = [min(xs), min(ys), max(xs), max(ys)]
    data = json.dumps({"type": "FeatureCollection", "bbox": bbox, "features": features},
                      ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode() + b"\n"
    return data, {"file": layer + ".geojson", "featureCount": len(features), "bbox": bbox,
                  "bytes": len(data), "gzipBytes": len(gzip.compress(data, mtime=0)),
                  "sha256": digest(data), "classificationCounts": counts(features)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Re-fetch all sources and update the release.")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    urls = {"cgn.zip": CGN, "isc.zip": ISC, "odhf.zip": ODHF,
            "metis.json": METIS + "?where=1%3D1&outFields=METIS_NAME%2CMETIS_CODE&returnGeometry=false&f=json",
            "metis-count.json": METIS + "?where=1%3D1&returnCountOnly=true&f=json"}
    raw = {name: download(name, url, args.refresh) for name, url in urls.items()}
    boundary_bytes = (PUBLIC / "base/boundary.geojson").read_bytes()
    boundary = shape(json.loads(boundary_bytes)["features"][0]["geometry"])
    if not boundary.is_valid:
        raise ValueError("Invalid province geometry")
    codes, row_count = metis_codes(raw["metis.json"][0], raw["metis-count.json"][0])
    names, names_report = named_places(raw["cgn.zip"][0], codes)
    nations, nations_report = first_nations(raw["isc.zip"][0], boundary)
    health, health_report = facilities(raw["odhf.zip"][0], boundary)
    sources = {
        "cgn": {"name": "Canadian Geographical Names Database — Alberta", "organization": "Natural Resources Canada",
                "url": CGN_PAGE, "licence": CANADA, "sourceCRS": "EPSG:4269", "version": "Weekly extract",
                "observation": "Most recent naming decision, per record", **raw["cgn.zip"][1], **names_report},
        "isc": {"name": "First Nations Location", "organization": "Indigenous Services Canada",
                "url": ISC_PAGE, "licence": CANADA, "sourceCRS": "EPSG:4617",
                "publicationDate": "2015-05-01", "catalogueModified": "2026-04-14",
                "observation": "Office mapping snapshot. No individual observation date supplied.",
                "boundarySha256": digest(boundary_bytes), **raw["isc.zip"][1], **nations_report},
        "metis": {"name": "Metis Settlement", "organization": "Government of Alberta",
                  "url": METIS_PAGE, "licence": AB, "publicationDate": "2014-01-16",
                  "sourceCRS": "Attribute-only lookup from EPSG:3400 service", "rawRecords": row_count,
                  "distinctSettlements": len(codes), "observation": "Named polygons grouped by provincial code",
                  "countRequest": raw["metis-count.json"][1], **raw["metis.json"][1]},
        "odhf": {"name": "Open Database of Healthcare Facilities", "organization": "Statistics Canada",
                 "url": ODHF_PAGE, "licence": CANADA, "sourceCRS": "EPSG:3347",
                 "version": "2.0", "publicationDate": "2026-09-24", "observation": "Source collection 2025–2026",
                 **raw["odhf.zip"][1], **health_report},
    }
    datasets = {"communities": (names + nations, ["cgn", "isc", "metis"]), "healthcare": (health, ["odhf"]),
                "infrastructure": (hospital_reference(health), ["odhf"])}
    assets, outputs = {}, {}
    for layer, (features, origin) in datasets.items():
        contents, entry = encode(layer, features)
        assets[layer] = dict(entry, sources=origin)
        outputs[entry["file"]] = contents
    revision = digest("".join(asset["sha256"] for asset in assets.values()).encode())[:12]
    manifest = {"schemaVersion": 1, "version": "reference-v1-" + revision, "coverage": "Alberta, Canada",
                "crs": "OGC:CRS84 (WGS84 longitude, latitude)", "kind": "Static official reference",
                "attribution": ["Contains information licensed under the Open Government Licence – Canada.",
                                "Contains information licensed under the Open Government Licence – Alberta."],
                "assets": assets, "sources": sources}
    outputs["manifest.json"] = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    # Publish only after every source and layer has been validated.
    with TemporaryDirectory(dir=OUTPUT) as stage:
        for name, contents in outputs.items():
            (Path(stage) / name).write_bytes(contents)
        for name in outputs:
            (Path(stage) / name).replace(OUTPUT / name)
    print(json.dumps({layer: {k: entry[k] for k in ["featureCount", "bytes", "sha256"]}
                      for layer, entry in assets.items()}, indent=2))


if __name__ == "__main__":
    main()
