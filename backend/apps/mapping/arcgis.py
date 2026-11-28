"""Checked ID paging and WGS84 polygon validation for the provincial services."""
from datetime import datetime, timezone
from math import isfinite

from .upstream import FeedError, iso, validate_ring


def esri_date(value):
    if value is None:
        return None
    if type(value) not in (float, int) or not isfinite(value):
        raise FeedError("Invalid ArcGIS date")
    try:
        return iso(datetime.fromtimestamp(value / 1000, timezone.utc))
    except (OSError, OverflowError, ValueError) as exc:
        raise FeedError("Invalid ArcGIS date") from exc


def validate_polygon(geometry):
    if not isinstance(geometry, dict) or geometry.get("type") not in ("Polygon", "MultiPolygon"):
        raise FeedError("Invalid polygon geometry")
    coords = geometry.get("coordinates")
    if not isinstance(coords, list) or not coords:
        raise FeedError("Missing polygon coordinates")
    for polygon in [coords] if geometry["type"] == "Polygon" else coords:
        if not isinstance(polygon, list) or not polygon:
            raise FeedError("Missing polygon rings")
        for ring in polygon:
            validate_ring(ring)


def read_page(reader, url, params, chunk, convert):
    page = reader.json(url, params)
    rows = page.get("features")
    if page.get("type") != "FeatureCollection" or not isinstance(rows, list) or page.get("exceededTransferLimit"):
        raise FeedError("Incomplete ArcGIS feature page")
    result, seen = [], set()
    for row in rows:
        if not isinstance(row, dict) or row.get("type") != "Feature" or not isinstance(row.get("properties"), dict):
            raise FeedError("Invalid ArcGIS record")
        oid = row["properties"].get("OBJECTID")
        if type(oid) is not int or oid != row.get("id", oid):
            raise FeedError("Invalid ArcGIS object ID")
        seen.add(oid)
        item = convert(row)
        if item is not None:
            result.append(item)
    if len(rows) != len(chunk) or seen != set(chunk):
        raise FeedError("Layer inventory changed during refresh")
    return result


def query_features(reader, url, fields, convert, *, where="1=1", page_size=50, simplify=False):
    index = reader.json(url, {"where": where, "returnIdsOnly": "true", "f": "json"})
    if index.get("objectIdFieldName") != "OBJECTID" or "objectIds" not in index or index.get("exceededTransferLimit"):
        raise FeedError("Incomplete layer inventory")
    ids = index["objectIds"]
    if ids is None or ids == []:
        # ArcGIS returns null for an empty active layer. Confirm with an independent count.
        count = reader.json(url, {"where": where, "returnCountOnly": "true", "f": "json"}).get("count")
        if type(count) is not int or count != 0:
            raise FeedError("Inconsistent empty layer")
        return []
    if not isinstance(ids, list) or not all(type(i) is int for i in ids) or len(set(ids)) != len(ids):
        raise FeedError("Invalid layer inventory")
    ids.sort()
    result = []
    for start in range(0, len(ids), page_size):
        chunk = ids[start:start + page_size]
        params = {"objectIds": ",".join(map(str, chunk)), "outFields": f"OBJECTID,{fields}",
                  "returnGeometry": "true", "outSR": 4326, "f": "geojson"}
        if simplify:
            try:
                result.extend(read_page(reader, url, {**params, "maxAllowableOffset": 0.00015}, chunk, convert))
                continue
            except FeedError:
                # A tiny polygon can collapse. Retry with the source resolution.
                pass
        result.extend(read_page(reader, url, params, chunk, convert))
    return result
