"""Build the Alberta map's public research assets from the supplied local files.

Python 3.12; dependencies and exact invocation in docs/map/research.md.
Inputs are opened read-only. The original mutual-aid CSV is never copied.
"""
import argparse
import csv
import gzip
import hashlib
import json
import math
import re
import tempfile
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

import ijson
import shapely
from pyproj import Transformer
from shapely.geometry import Point, box, mapping, shape


ROOT = Path(__file__).resolve().parents[2]
MAP = ROOT / "frontend/public/map-data/alberta"
RELEASE = "2026-11-24"
VERSION = "2026-11-28.4"
EVENTS = {
    "ab_2023_spring": "Alberta spring evacuations",
    "ab_2024_fortmcmurray": "Fort McMurray evacuations",
    "ab_2024_jasper": "Jasper Wildfire Complex",
    "ab_2025_north": "Northern Alberta evacuations",
}
# Month precision is intentional: these are the study windows published on page 1
# of the supplied Data Sources PDF, not exact evacuation-order dates.
EVENT_WINDOWS = {"ab_2023_spring": "May–July 2023", "ab_2024_fortmcmurray": "May–June 2024",
                 "ab_2024_jasper": "July–October 2024", "ab_2025_north": "May–August 2025"}
AID_DIRECTIONS = {"offer", "request", "coordination", "reports_on_aid"}
OTHER_DIRECTIONS = {"both", "acknowledgement", "information_only", "not_mutual_aid"}
AID_GROUPS = {
    "shelter": ("Shelter and accommodation", {"accommodation"}),
    "food": ("Food and water", {"food_water"}),
    "supplies": ("Essential supplies", {"supplies_goods", "in_kind_donation", "equipment_tools"}),
    "transport": ("Transportation and accessible transportation", {"transportation", "accessible_transport"}),
    "medical": ("Medical and prescription assistance", {"medical_health", "chronic_care_medication"}),
    "mobility": ("Mobility and disability support", {"mobility_disability_support"}),
    "animals": ("Animal care", {"animal_care"}),
    "financial": ("Financial assistance", {"financial_donation"}),
    "volunteers": ("Volunteers", {"volunteer_labour"}),
    "information": ("Information and navigation", {"information_navigation"}),
    "childcare": ("Childcare", {"childcare"}),
    # These source codes describe historical patterns beyond the operational filters.
    "employment": ("Employment", {"employment"}),
    "social": ("Emotional and social support", {"emotional_social_support"}),
    "other": ("Other coded assistance", {"other"}),
}
PLACE_TYPES = {
    "CITY": "City", "TOWN": "Town", "VILG": "Village", "HAM": "Hamlet",
    "UNP": "Unincorporated place", "MUN1": "Municipality",
    "MUN2": "Administrative area", "IR": "Indian reserve", "PARK": "National park",
}
GOC = "Open Government Licence – Canada"
GOA = "Open Government Licence – Alberta"
TRENDS = "https://trends.google.com/trends/"
# CRS84 is longitude first. Project geographic data to metres for simplification.
TO_METRES = Transformer.from_crs("OGC:CRS84", "EPSG:3400", always_xy=True)
TO_GEO = Transformer.from_crs("EPSG:3400", "OGC:CRS84", always_xy=True)


def rows(path, required):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not set(required).issubset(reader.fieldnames or []):
            raise ValueError(f"{path.name}: missing required columns {required}")
        for number, row in enumerate(reader, 2):
            if None in row or any(row[k] is None for k in required):
                raise ValueError(f"{path.name}: malformed row {number}")
            yield {key: row[key] for key in required}


def as_point(lon, lat):
    x, y = float(lon), float(lat)
    if not (-180 <= x <= 180 and -90 <= y <= 90):
        raise ValueError("Coordinate outside geographic range")
    return Point(x, y)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def encode(data):
    return (json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n").encode()


def feature(key, geom, **props):
    return {"type": "Feature", "id": key, "properties": props, "geometry": mapping(geom)}


def year_for(event):
    return int(event.split("_")[1])


def write_asset(output, assets, filename, group, content, count, bounds=None, year=None):
    data = encode(content)
    (output / filename).write_bytes(data)
    meta = {"file": filename, "kind": group, "count": count, "bytes": len(data),
            "gzipBytes": len(gzip.compress(data, compresslevel=9, mtime=0)),
            "sha256": hashlib.sha256(data).hexdigest()}
    if bounds is not None:
        meta["bounds"] = bounds
    if year is not None:
        meta["year"] = year
    assets.append(meta)


def geo_asset(output, assets, filename, group, features, year=None):
    features.sort(key=lambda f: f["id"])
    if len(set(f["id"] for f in features)) != len(features):
        raise ValueError(f"{filename}: duplicate public identifier")
    geometries = [shape(f["geometry"]) for f in features]
    if not all(g.is_valid and not g.is_empty for g in geometries):
        raise ValueError(f"{filename}: invalid output geometry")
    bounds = [round(float(v), 7) for v in shapely.total_bounds(geometries)]
    write_asset(output, assets, filename, group,
                {"type": "FeatureCollection", "features": features}, len(features), bounds, year)


def build_places(ctx, boundary, audit):
    keys = ("event_id", "community")
    dist = {}
    for row in rows(ctx / "community_fire_distance.csv", (*keys, "lat", "lon", "distance_band", "point_type", "role")):
        key = tuple(row[k] for k in keys)
        if key in dist:
            raise ValueError(f"Repeated distance key: {key}")
        dist[key] = row
    counts = Counter()
    places, withheld = {}, []
    for r in rows(ctx / "communities.csv", (*keys, "province", "gazetteer_name", "feature_type", "matched_on", "lon", "lat", "role")):
        event, name = (r[k] for k in keys)
        counts["input"] += 1
        if event not in EVENTS:
            counts["otherEvents"] += 1
            continue
        geometry = as_point(r["lon"], r["lat"])
        obs = {"eventId": event, "year": year_for(event), "role": r["role"],
               "researchId": f"{event}:{name}"}
        kind = r["feature_type"]
        if kind not in PLACE_TYPES:
            reason = "Geocoded to a water feature"
        elif r["matched_on"] != name:
            reason = "Geocoded to a different place"
        elif not boundary.covers(geometry):
            reason = "Outside Alberta"
        else:
            reason = None
        if r["role"] not in {"evacuated", "host"}:
            raise ValueError(f"Unrecognized community role: {obs['researchId']}")
        measure = dist.get((event, name))
        if measure:
            if measure["point_type"] != kind or measure["role"] != r["role"] or not geometry.equals(as_point(measure["lon"], measure["lat"])):
                raise ValueError(f"Inconsistent research distance join: {obs['researchId']}")
            if measure["distance_band"] not in ("inside_or_adjacent", "0-25km", "25-100km", "100-200km"):
                raise ValueError(f"Unknown distance band: {measure['distance_band']}")
            if reason is None or reason == "Outside Alberta":
                obs["distanceBand"] = measure["distance_band"]
        if reason:
            withheld.append({**obs, "name": name, "reason": reason})
            counts[reason] += 1
            continue
        key = (name, geometry.x, geometry.y)
        if key not in places:
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
            places[key] = feature(f"research-place-{slug}", geometry, name=name, researchName=name,
                                  gazetteerName=r["gazetteer_name"], classification=PLACE_TYPES[kind],
                                  sourceType=kind, events=[])
        places[key]["properties"]["events"].append(obs)
        counts["includedObservations"] += 1
    audit["places"] = dict(counts)
    audit["inputDistanceRows"] = len(dist)
    return list(places.values()), withheld


def event_summaries(root, places, withheld, perimeters, audit):
    total, directions, patterns = Counter(), defaultdict(Counter), defaultdict(Counter)
    vocabulary = {code for _, codes in AID_GROUPS.values() for code in codes}
    row_count = province_count = 0
    for row in rows(root / "wildfire_mutual_aid_wcan_2021_2026.csv", ["event_id", "province", "direction", "aid_types"]):
        row_count += 1
        province_count += row["province"] == "AB"
        event, direction = row["event_id"], row["direction"]
        if event not in EVENTS:
            continue
        if direction not in AID_DIRECTIONS | OTHER_DIRECTIONS:
            raise ValueError(f"Unrecognized aid direction: {direction}")
        total[event] += 1
        if direction not in AID_DIRECTIONS:
            continue
        directions[event][direction] += 1
        codes = set(row["aid_types"].split("|"))
        if not codes <= vocabulary:
            raise ValueError(f"Unknown aid types for {event}: {codes - vocabulary}")
        patterns[event].update(group for group, (_, source_codes) in AID_GROUPS.items() if source_codes & codes)
    audit.update(inputAidRows=row_count, aidRowsLabelledAB=province_count, albertaEventRecords=sum(total.values()),
                 albertaAidBearingRecords=sum(sum(c.values()) for c in directions.values()))
    summaries = {}
    for key, name in EVENTS.items():
        mapped = [(f, o) for f in places for o in f["properties"]["events"] if o["eventId"] == key]
        omitted = [o for o in withheld if o["eventId"] == key]
        mapped_roles = Counter(o["role"] for _, o in mapped)
        roles = mapped_roles + Counter(o["role"] for o in omitted)
        coords = [f["geometry"]["coordinates"] for f, _ in mapped]
        west, south = map(min, zip(*coords))
        east, north = map(max, zip(*coords))
        burn_count = sum(key in f["properties"]["events"] for f in perimeters[year_for(key)])
        summaries[key] = {
            "eventId": key, "name": name, "year": year_for(key), "dateLabel": EVENT_WINDOWS[key],
            "dateSource": "Wildfire Mutual Aid Dataset — Data Sources, page 1 (study window)",
            "aidRecordCount": total[key], "aidBearingCount": sum(directions[key].values()),
            "directionCounts": {k: v for k, v in sorted(directions[key].items()) if v > 0},
            "assistancePatterns": [{"category": group, "label": AID_GROUPS[group][0], "count": n}
                                   for group, n in sorted(patterns[key].items(), key=lambda pair: (-pair[1], pair[0]))
                                   if n > 0],
            "patternMinimum": 1,
            "patternNote": "Counts describe types in eligible sampled records. A record may have several types. Small samples provide limited evidence, and individual aid labels were not independently validated.",
            "roleCounts": dict(roles), "mappedRoleCounts": dict(mapped_roles),
            "distanceBandCounts": dict(Counter(o["distanceBand"] for _, o in mapped if "distanceBand" in o)),
            "unmappedCommunities": [{k: o[k] for k in ("name", "role", "reason", "distanceBand") if k in o} for o in omitted],
            "bounds": [west, south, east, north], "perimeterCount": burn_count,
            "perimeterScope": "Alberta intersections of NBAC burned areas in this supplied event selection. Nearby fires can fall in the same selection.",
        }
    return summaries


def build_context(root, places, withheld, perimeters, audit):
    events = event_summaries(root, places, withheld, perimeters, audit)
    cols = ["Jasper wildfire", "Jasper Alberta", "Jasper evacuation"]
    ctx = root / "context"
    notes = json.loads((ctx / "SEARCH_NOTES.json").read_text())
    daily = list(rows(ctx / "jasper_search_attention.csv", ["date", "geo", *cols]))
    first, last = [date.fromisoformat(s) for s in notes["window"]]
    dates = [(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
    if [r["date"] for r in daily] != dates or any(r["geo"] != notes["geo"] for r in daily):
        raise ValueError("Search series window, order or geographic coverage changed")
    series = []
    for term in cols:
        values = [int(r[term]) for r in daily]
        if min(values) < 0 or max(values) > 100:
            raise ValueError("Search index outside published scale")
        peak = max(values)
        series.append({"term": term, "peak": peak, "peakDates": [d for d, v in zip(dates, values) if v == peak],
                       "daysWithSignal": sum(v > 0 for v in values), "values": values})
    terms = []
    for r in rows(ctx / "jasper_search_aid_term_coverage.csv", ["term", "has_data", "peak", "days_with_signal"]):
        if r["has_data"] not in ("True", "False"):
            raise ValueError("Unknown search-coverage flag")
        terms.append({"term": r["term"], "hasData": r["has_data"] == "True",
                      "peak": int(r["peak"]), "daysWithSignal": int(r["days_with_signal"])})
    return {
        "events": events,
        "aidSource": f"Wildfire Collective Hackathon mutual-aid dataset, {RELEASE}",
        "aidSummary": {"inputRecords": audit["inputAidRows"], "albertaEventRecords": audit["albertaEventRecords"],
                       "aidBearingRecords": audit["albertaAidBearingRecords"], "includedDirections": sorted(AID_DIRECTIONS)},
        "aidMethod": "Event IDs group the sampled posts, comments, videos and articles. Four coded directions qualify, including third-party reports. Each grouped aid type is counted once per eligible record. Coding of individual types was not independently validated. Facebook and private channels were outside the sample.",
        "withheldCommunityMatches": withheld,
        "jasperAttention": {"eventId": "ab_2024_jasper", "source": "Google Trends", "sourceUrl": TRENDS,
                            "geography": notes["geo"], "window": notes["window"], "days": len(dates),
                            "series": series, "aidTermCoverage": terms, "sourceGeneratedAt": notes["generated"],
                            "method": "Relative search interest across Alberta. Values range from 0 to 100 within the observation window. Low-volume queries can fall below the reporting threshold. These series cannot measure aid-seeking or count people."},
    }


def build_fire_points(ctx, boundary, audit):
    output = defaultdict(list)
    counts = Counter()
    fields = ["YEAR", "FIRE_NUMBER", "CURRENT_SIZE", "SIZE_CLASS", "FIRE_START_DATE", "GENERAL_CAUSE", "LATITUDE", "LONGITUDE"]
    for r in rows(ctx / "ab_wildfire_season_2021_2025.csv", fields):
        counts["input"] += 1
        geom = as_point(r["LONGITUDE"], r["LATITUDE"])
        if not boundary.covers(geom):
            raise ValueError(f"Fire outside expected Alberta footprint: {r['FIRE_NUMBER']}")
        year, number = int(r["YEAR"]), r["FIRE_NUMBER"]
        if not number or not 2021 <= year <= 2025:
            raise ValueError("Unexpected wildfire identifier or reporting year")
        size = float(r["CURRENT_SIZE"]) if r["CURRENT_SIZE"] else None
        if size is not None and (not math.isfinite(size) or size < 0):
            raise ValueError("Invalid fire size")
        start = None
        if r["FIRE_START_DATE"]:
            try:
                parsed = datetime.strptime(r["FIRE_START_DATE"].split()[0], "%Y-%m-%d").date()
                if not 1900 <= parsed.year <= year:
                    raise ValueError()
                start = parsed.isoformat()
            except ValueError:
                counts["unusableStartDates"] += 1
        else:
            counts["missingStartDates"] += 1
        output[year].append(feature(f"ab-fire-{year}-{number}", geom, name=number, year=year,
                                    fireNumber=number, sizeHa=size, sizeClass=r["SIZE_CLASS"] or None,
                                    startDate=start, cause=r["GENERAL_CAUSE"] or None,
                                    classification="Historical wildfire location"))
    audit["wildfirePoints"] = dict(counts)
    return output


def polygons(geom):
    if geom.geom_type in ("MultiPolygon", "Polygon"):
        return geom
    if geom.geom_type == "GeometryCollection":
        parts = [g for g in shapely.get_parts(geom) if g.geom_type in ("MultiPolygon", "Polygon")]
        return shapely.union_all(parts)
    return shapely.Polygon()


def cartographic_shape(geom):
    metres = shapely.transform(geom, TO_METRES.transform, interleaved=False)
    if not metres.is_valid:
        metres = polygons(shapely.make_valid(metres, method="structure"))
    if metres.is_empty or metres.area <= 0:
        raise ValueError("Perimeter has no polygon area")
    # Tiny burns need a smaller tolerance. Keep aggregate area change within 5%
    # through simplification and rounding, measured on the Alberta display area.
    tolerance = min(100, math.sqrt(metres.area) / 15)
    while tolerance >= 0.1:
        simplified = metres.simplify(tolerance, preserve_topology=False)
        if not simplified.is_empty and abs(simplified.area - metres.area) <= 0.05 * metres.area:
            break
        tolerance /= 2
    else:
        simplified = metres
    geographic = shapely.transform(simplified, TO_GEO.transform, interleaved=False)
    if not geographic.is_valid:
        geographic = polygons(shapely.make_valid(geographic, method="structure"))
    for precision in (0.00001, 0.000001, 0.0000001):
        snapped = shapely.set_precision(geographic, precision)
        if snapped.is_empty:
            continue
        check = shapely.transform(snapped, TO_METRES.transform, interleaved=False)
        if abs(check.area - metres.area) <= 0.05 * metres.area:
            return shapely.orient_polygons(snapped)
    fallback = shapely.transform(metres, TO_GEO.transform, interleaved=False)
    return shapely.orient_polygons(polygons(shapely.make_valid(fallback, method="structure")))


def build_perimeters(ctx, boundary, audit, expected_counts):
    by_piece, excluded, counts = {}, set(), Counter()
    all_gids = defaultdict(set)
    raw_counts = {}
    for path in sorted(ctx.glob("perimeters_*.geojson")):
        event = path.stem.removeprefix("perimeters_")
        count = 0
        with path.open("rb") as stream:
            if next(ijson.items(stream, "crs.properties.name"), None) != "urn:ogc:def:crs:OGC:1.3:CRS84":
                raise ValueError(f"Unexpected perimeter CRS: {path.name}")
            stream.seek(0)
            for row in ijson.items(stream, "features.item", use_float=True):
                count += 1
                props = row["properties"]
                gid = props["GID"]
                # NBAC can split the same national fire across administering
                # agencies. Two different polygons may legitimately share a GID.
                geom = shape(row["geometry"])
                signature = hashlib.sha256(shapely.to_wkb(geom, byte_order=1)).hexdigest()
                key = (gid, signature)
                all_gids[gid].add(signature)
                if key in by_piece:
                    events = by_piece[key]["properties"]["events"]
                    if event not in events:
                        events.append(event)
                    counts["duplicateIncluded"] += 1
                    continue
                if key in excluded:
                    counts["duplicateOutsideAlberta"] += 1
                    continue
                bounds = geom.bounds
                if geom.geom_type not in ("Polygon", "MultiPolygon") or geom.is_empty or not (
                        -180 <= bounds[0] <= bounds[2] <= 180 and -90 <= bounds[1] <= bounds[3] <= 90):
                    raise ValueError(f"Invalid input coordinates: {gid}")
                if not boundary.intersects(box(*bounds)) or not boundary.intersects(geom):
                    excluded.add(key)
                    continue
                if not geom.is_valid:
                    geom = polygons(shapely.make_valid(geom, method="structure"))
                    counts["repairedInput"] += 1
                clipped = not boundary.covers(geom)
                if clipped:
                    geom = polygons(geom.intersection(boundary))
                    if geom.is_empty or geom.area <= 0:
                        excluded.add(key)
                        counts["boundaryTouchOnly"] += 1
                        continue
                    counts["crossBorderIncluded"] += 1
                year = int(props["YEAR"])
                if year != year_for(event) or str(props["VERSION"]) != "20260513":
                    raise ValueError(f"Unexpected perimeter version or year: {gid}")
                simple = cartographic_shape(geom)
                if not simple.is_valid or simple.is_empty:
                    raise ValueError(f"Invalid display polygon: {gid}")
                by_piece[key] = feature(f"nbac-{gid}-{signature[:12]}", simple, name=f"NBAC {gid}", gid=gid, year=year,
                                      classification="Historical burned area", areaHa=props["POLY_HA"],
                                      captureDate=(props.get("CAPDATE") or "")[:10] or None,
                                      agency=props.get("ADMIN_NAME"), events=[event], clippedToAlberta=clipped)
        if expected_counts[path.name] != count:
            raise ValueError(f"{path.name}: metadata count {expected_counts[path.name]} differs from {count}")
        raw_counts[path.name] = count
    if set(raw_counts) != set(expected_counts):
        raise ValueError("Missing or unexpected perimeter input files")
    audit["perimeters"] = {**counts, "input": sum(raw_counts.values()), "uniqueIncluded": len(by_piece),
                           "distinctIncludedFireIds": len({gid for gid, _ in by_piece}),
                           "sourceFireIdsWithMultipleGeometries": sum(len(v) > 1 for v in all_gids.values()),
                           "uniqueOutsideAlberta": len(excluded), "files": raw_counts}
    result = defaultdict(list)
    for f in by_piece.values():
        result[f["properties"]["year"]].append(f)
    return result


def generate(root, boundary_path, output):
    ctx = root / "context"
    src = json.loads((ctx / "SOURCES.json").read_text())
    b = json.loads(boundary_path.read_text())["features"]
    if len(b) != 1 or b[0]["properties"]["name"] != "Alberta":
        raise ValueError("Expected one Alberta boundary feature")
    boundary = shape(b[0]["geometry"])
    if not boundary.is_valid:
        raise ValueError("Invalid Alberta boundary")
    audit, assets = {}, []
    places, withheld = build_places(ctx, boundary, audit)
    geo_asset(output, assets, "communities.geojson", "researchPlaces", places)
    perimeters = build_perimeters(ctx, boundary, audit, src["files"])
    context = build_context(root, places, withheld, perimeters, audit)
    write_asset(output, assets, "context.json", "historicalResearch", context, len(EVENTS))
    for year, features in build_fire_points(ctx, boundary, audit).items():
        geo_asset(output, assets, f"fires-{year}.geojson", "historicalFires", features, year)
    for year, features in perimeters.items():
        geo_asset(output, assets, f"perimeters-{year}.geojson", "historicalPerimeters", features, year)
    inputs = [{"file": p.relative_to(root).as_posix(), "bytes": p.stat().st_size, "sha256": digest(p)}
              for p in sorted(root.rglob("*")) if p.is_file() and p.suffix.lower() in (".json", ".csv", ".geojson", ".pdf")]
    metadata = {
        "version": VERSION, "researchRelease": RELEASE, "contextGeneratedAt": src["generated"],
        "receivedOn": "2026-11-28", "retrievalTimestamp": None, "crs": "OGC:CRS84",
        "bounds": list(boundary.bounds), "boundarySha256": digest(boundary_path), "assets": assets,
        "sources": {
            "historicalFires": {"organization": "Government of Alberta", "name": "Historical wildfire data, Forest Protection Area",
                                "version": "2006–2025 release, supplied 2021–2025 extract",
                                "url": src["alberta_wildfire"]["url"], "licence": GOA, "licenceUrl": "https://open.alberta.ca/licence",
                                "coverage": "Provincial Forest Protection Area records. The Jasper Complex in Jasper National Park is outside this collection."},
            "historicalPerimeters": {"organization": "Natural Resources Canada, Canadian Forest Service",
                                     "name": "National Burned Area Composite", "version": "20260513",
                                     "url": src["nbac"]["url_pattern"], "licence": GOC, "licenceUrl": "https://open.canada.ca/en/open-government-licence-canada",
                                     "coverage": "Supplied event-window extracts with Alberta intersections, including federal land. A selection window does not establish a fire's identity."},
            "researchPlaces": {"organization": "Natural Resources Canada / Wildfire Collective Hackathon",
                               "name": "Canadian Geographical Names Database with research event roles and proximity bands",
                               "url": src["geonames"]["api"], "licence": GOC, "licenceUrl": "https://open.canada.ca/en/open-government-licence-canada",
                               "coverage": "Verified representative-point matches for places in the supplied Alberta events. Distance bands use the source gazetteer point."},
            "historicalResearch": {"organization": "Wildfire Collective Hackathon, Ramneet Hunjan", "version": RELEASE,
                                   "name": "Wildfire Collective Hackathon mutual-aid dataset", "url": None,
                                   "licence": "Research use only. De-identified or aggregated findings may be shared. Only event-level counts are published here."},
            "searchAttention": {"organization": "Google Trends via pytrends 4.9.2 / Wildfire Collective Hackathon",
                                "name": "Alberta search attention and aid-term coverage for Jasper 2024",
                                "url": TRENDS, "licenceUrl": "https://support.google.com/trends/answer/4365538",
                                "licence": "Google Terms of Service, attribution to Google Trends",
                                "observation": context["jasperAttention"]["window"],
                                "sourceGeneratedAt": context["jasperAttention"]["sourceGeneratedAt"]},
        },
        "inputInventory": inputs, "audit": audit,
    }
    (output / "catalog.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Nov. 28 Hackathon Data folder")
    parser.add_argument("--boundary", type=Path, default=MAP / "base/boundary.geojson")
    parser.add_argument("--output", type=Path, default=MAP / "research")
    args = parser.parse_args()
    src, out = args.input.resolve(), args.output.resolve()
    if not src.is_dir() or src == out or src in out.parents or out in src.parents:
        parser.error("Input must exist and stay separate from the output folder")
    out.mkdir(parents=True, exist_ok=True)
    # Stage the complete build before updating any public file, manifest last.
    with tempfile.TemporaryDirectory(dir=out.parent) as staging:
        stage = Path(staging)
        generate(src, args.boundary, stage)
        for path in sorted(stage.iterdir(), key=lambda p: p.name == "catalog.json"):
            path.replace(out / path.name)


if __name__ == "__main__":
    main()
