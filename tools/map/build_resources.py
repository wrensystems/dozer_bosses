#!/usr/bin/env python3
"""Build the public resource inventory. Requires osmium 4.3.2 and Shapely 2."""
import gzip
import hashlib
import json
import math
import re
import subprocess
import tempfile
import unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit, urlunsplit

import osmium
from shapely import from_wkb
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "frontend/public/map-data/alberta"
CACHE = ROOT / ".venv/map-resources"
OUT = CACHE / "archived-directory"
PBF_NAME = "alberta-261127.osm.pbf"
DOWNLOAD = "https://download.geofabrik.de/north-america/canada/alberta/" + PBF_NAME
EXPECTED_MD5 = "73ff2b57d869f53456dce10522d6d62c"
OSM = "OpenStreetMap contributors"
ODHF = "Statistics Canada ODHF v2.0"
ODBL = "https://opendatacommons.org/licenses/odbl/1-0/"
OGL = "https://open.canada.ca/en/open-government-licence-canada"
CATEGORIES = ("shelter", "food", "fuel", "medical", "transport", "pets", "other")
# Sorted by specificity. Each matched object receives one primary category.
TAGS = {
    "healthcare": {"urgent_care": ("medical", "Urgent care"), "hospital": ("medical", "Hospital"),
                   "clinic": ("medical", "Clinic"), "doctor": ("medical", "Medical practice"),
                   "pharmacy": ("medical", "Pharmacy")},
    "amenity": {"veterinary": ("pets", "Veterinary clinic"), "animal_shelter": ("pets", "Animal shelter"),
                "food_bank": ("food", "Food bank"), "drinking_water": ("food", "Drinking water"),
                "fuel": ("fuel", "Fuel station"), "charging_station": ("fuel", "EV charging"),
                "bus_station": ("transport", "Bus station"), "ferry_terminal": ("transport", "Ferry terminal"),
                "hospital": ("medical", "Hospital"), "clinic": ("medical", "Clinic"),
                "doctors": ("medical", "Medical practice"), "pharmacy": ("medical", "Pharmacy"),
                "library": ("other", "Library"), "toilets": ("other", "Public washroom")},
    "social_facility": {"food_bank": ("food", "Food bank"), "food_pantry": ("food", "Food pantry"),
                        "soup_kitchen": ("food", "Community meal service")},
    "shop": {"supermarket": ("food", "Supermarket"), "grocery": ("food", "Grocery store"),
             "convenience": ("food", "Convenience store"), "greengrocer": ("food", "Produce market")},
    "tourism": {"hotel": ("shelter", "Hotel"), "motel": ("shelter", "Motel"), "hostel": ("shelter", "Hostel")},
    "railway": {"station": ("transport", "Rail station"), "halt": ("transport", "Rail halt")},
}
TAG_PAIRS = [(key, value) for key, values in TAGS.items() for value in values]
ALLOWED_ACCESS = {"yes", "public", "permissive", "designated", "customers"}
RESIDENTIAL = {"house", "detached", "residential", "apartments", "semidetached_house", "farm", "farm_auxiliary"}
DETAIL_KEYS = {"name", "name:en", "brand", "access", "opening_hours", "building", "station", "passenger",
               "drinking_water", "motorcar", "motor_vehicle", "boat", "aircraft", "bicycle", "disused", "abandoned", "construction", "military",
               "animal_shelter", "wheelchair", "addr:city", "addr:place", "addr:housenumber", "addr:street",
               "phone", "contact:phone", "website", "contact:website", "internet_access", "fee",
               "check_date", "survey:date", "toilets:wheelchair", "fuel:diesel", "fuel:octane_87",
               "socket:type1", "socket:type2", "socket:type1_combo", "socket:chademo", "socket:nacs"}
DETAIL_KEYS.update(TAGS)


def hashfile(path, algorithm):
    digest = hashlib.new(algorithm)
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(2**20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sources():
    CACHE.mkdir(parents=True, exist_ok=True)
    tempfile.tempdir = str(CACHE)
    pbf = CACHE / PBF_NAME
    if not pbf.exists():
        temp = CACHE / (PBF_NAME + ".part")
        subprocess.run(["curl", "-fsSL", "--retry", "2", "--max-time", "600", "-o", str(temp), DOWNLOAD], check=True)
        if hashfile(temp, "md5") != EXPECTED_MD5:
            raise ValueError("Incomplete Geofabrik download")
        temp.replace(pbf)
    if hashfile(pbf, "md5") != EXPECTED_MD5:
        raise ValueError("Unexpected regional extract checksum")
    return pbf


def classify(tags):
    for key, codes in TAGS.items():
        found = codes.get(tags.get(key))
        if found:
            return found
    return None


def reduce_pbf(pbf):
    # Keep only tagged resources plus all geometry dependencies, including relation members.
    signature = hashlib.sha256(repr(sorted(TAG_PAIRS)).encode()).hexdigest()[:12]
    out = CACHE / (PBF_NAME + "." + signature + ".filtered.pbf")
    if out.exists():
        return out
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        stage = Path(tmp) / "resources.osm.pbf"
        with osmium.BackReferenceWriter(stage, pbf, remove_tags=True, relation_depth=2) as writer:
            for item in osmium.FileProcessor(pbf).with_filter(osmium.filter.TagFilter(*TAG_PAIRS)):
                writer.add(item)
        stage.replace(out)
    return out


def clean(value, limit=180):
    if not value:
        return None
    value = " ".join(str(value).split())
    if not value or len(value) > limit or any(c in value for c in "<>"):
        return None
    return value


def phone_number(value):
    for part in (value or "").split(";"):
        if not re.fullmatch(r"[+()0-9 .-]+", part):
            continue
        digits = re.sub(r"\D", "", part)
        if len(digits) == 10:
            digits = "1" + digits
        if re.fullmatch(r"1[2-9]\d{2}[2-9]\d{6}", digits):
            return "+" + digits
    return None


def website_url(value):
    value = clean(value, 450)
    if not value or any(c.isspace() for c in value) or "\\" in value:
        return None
    try:
        url = urlsplit(value)
        if re.search(r"https?://", unquote(url.path + "?" + url.query), re.I):
            return None
        if (url.scheme in {"http", "https"} and url.hostname and not url.username and not url.password
                and re.fullmatch(r"([\w-]+\.)+[a-zA-Z]{2,}", url.hostname)
                and not url.hostname.endswith((".local", ".internal", ".localhost"))):
            query = parse_qsl(url.query, keep_blank_values=True)
            if any(re.search(r"token|secret|password|session|api.?key|^user$", k, re.I) for k, _ in query):
                return None
            query = [(k, v) for k, v in query if not re.match(r"utm_|fbclid|gclid", k, re.I)]
            return urlunsplit((url.scheme, url.netloc, url.path, urlencode(query), ""))
    except ValueError:
        pass
    return None


def observation_date(tags):
    for key in ("survey:date", "check_date"):
        value = tags.get(key, "")
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            try:
                if date.fromisoformat(value) <= date(2026, 11, 27):
                    return value
            except ValueError:
                pass
    return None


def eligibility(tags, subtype):
    access = tags.get("access")
    if access and access not in ALLOWED_ACCESS:
        return "restricted access"
    if tags.get("building") in RESIDENTIAL or tags.get("military"):
        return "residential or military site"
    if (any(tags.get(key) == "yes" for key in ("disused", "abandoned", "construction"))
            or tags.get("opening_hours", "").lower() in {"closed", "off", "24/7 off"}):
        return "mapped out of service"
    if subtype == "Fuel station":
        label = " ".join(tags.get(k, "") for k in ("name", "brand")).lower()
        if (re.search(r"card[ -]?lock|aviation|aircraft|fleet fuell?ing|marine fuel", label)
                and access not in {"yes", "public", "permissive"}):
            return "fleet/cardlock or non-road fuel without public road access"
        if tags.get("motor_vehicle") == "no" or tags.get("motorcar") == "no":
            return "non-road fuel"
    if subtype == "EV charging" and (access not in ALLOWED_ACCESS or tags.get("motorcar") == "no"):
        return "charging without affirmative public/customer access or car access"
    if subtype in {"Bus station", "Rail station", "Rail halt"} and (
            tags.get("station") in {"freight", "cargo", "yard"} or tags.get("passenger") == "no"):
        return "non-passenger transport"
    if subtype == "Drinking water" and tags.get("drinking_water") in {"no", "untreated", "conditional"}:
        return "non-potable or conditional water"
    if subtype == "Animal shelter" and any(term in (tags.get("name", "") + " " + tags.get("animal_shelter", "")).lower()
                                           for term in ("foster home", "foster_home")):
        return "foster home"
    return None


def services(tags, subtype):
    values = []
    if tags.get("access") == "customers":
        values.append("Customer access")
    if tags.get("fee") == "yes":
        values.append("Fee tagged")
    if subtype == "Fuel station":
        for key, label in [("fuel:diesel", "Diesel"), ("fuel:octane_87", "87 octane")]:
            if tags.get(key) == "yes":
                values.append(label)
    if subtype == "EV charging":
        for key, label in [("socket:type1", "Type 1 connector"), ("socket:type2", "Type 2 connector"),
                           ("socket:type1_combo", "CCS1 connector"), ("socket:chademo", "CHAdeMO connector"),
                           ("socket:nacs", "NACS connector")]:
            if tags.get(key) == "yes" or re.fullmatch(r"[1-9]\d*", tags.get(key, "")):
                values.append(label)
    if subtype == "Library" and tags.get("internet_access") in {"wlan", "yes", "terminal"}:
        values.append({"wlan": "Wi-Fi", "yes": "Internet access", "terminal": "Internet terminal"}[tags["internet_access"]])
    return values


def feature(identifier, xy, category, subtype, name, source, **fields):
    defaults = {"community": None, "address": None, "phone": None, "website": None,
                "observedAt": None, "verifiedAt": None, "expiresAt": None,
                "accessibility": None, "services": []}
    return {"type": "Feature", "id": identifier, "geometry": {"type": "Point", "coordinates": list(xy)},
            "properties": {"name": name, "category": category, "subtype": subtype, "source": source,
                           "designation": "public-listing", "availability": "unknown", **defaults, **fields}}


def osm_record(item, ident, position, tags, category, subtype):
    name = clean(tags.get("name")) or clean(tags.get("name:en"))
    brand = clean(tags.get("brand"))
    address, website, phone = None, None, None
    if name or brand:
        number, street = clean(tags.get("addr:housenumber"), 16), clean(tags.get("addr:street"))
        if number and street:
            address = number + " " + street
        website = website_url(tags.get("contact:website")) or website_url(tags.get("website"))
        phone = phone_number(tags.get("contact:phone")) or phone_number(tags.get("phone"))
    wheelchair = {"yes": "Wheelchair accessible", "limited": "Limited wheelchair access",
                  "no": "No wheelchair access"}.get(tags.get("wheelchair"))
    if not wheelchair and subtype == "Public washroom" and tags.get("toilets:wheelchair") == "yes":
        wheelchair = "Wheelchair-accessible washroom"
    timestamp = item.timestamp.isoformat().replace("+00:00", "Z")
    return feature("osm:" + ident, (round(position.x, 6), round(position.y, 6)), category, subtype,
                   name or brand or subtype, OSM, nameKind="name" if name else "brand" if brand else "type-label",
                   community=clean(tags.get("addr:city")), address=address, phone=phone, website=website,
                   accessibility=wheelchair, services=services(tags, subtype), observedAt=observation_date(tags),
                   sourceUpdatedAt=timestamp, sourceUrl="https://www.openstreetmap.org/" + ident)


def osm_features(filtered, boundary):
    source_kinds, discarded = Counter(), Counter()
    relations, assembled = set(), set()
    rows = []
    factory = osmium.geom.WKBFactory()
    stream = osmium.FileProcessor(filtered).with_locations().with_areas().with_filter(osmium.filter.KeyFilter(*TAGS))
    for item in stream:
        tags = {t.k: t.v for t in item.tags if t.k in DETAIL_KEYS}
        classification = classify(tags)
        if not classification:
            continue
        category, subtype = classification
        if item.is_area():
            if item.from_way():
                continue  # Already processed as a closed way.
            assembled.add(item.orig_id())
            ident = "relation/" + str(item.orig_id())
        else:
            typ = {"n": "node", "w": "way", "r": "relation"}[item.type_str()]
            source_kinds[typ] += 1
            if item.is_relation():
                if item.tags.get("type") in {"multipolygon", "boundary"}:
                    relations.add(item.id)
                else:
                    discarded["non-area relation"] += 1
                continue
            ident = typ + "/" + str(item.id)
        reason = eligibility(tags, subtype)
        if reason:
            discarded[reason] += 1
            continue
        try:
            if item.is_node():
                pos = Point(item.location.lon, item.location.lat)
            elif item.is_way():
                coords = [(node.lon, node.lat) for node in item.nodes]
                if len(coords) >= 4 and coords[0] == coords[-1]:
                    geom = Polygon(coords)
                    if not geom.is_valid:
                        discarded["invalid polygon"] += 1
                        continue
                    pos = geom.representative_point()
                else:
                    pos = LineString(coords).interpolate(0.5, normalized=True)
            else:
                geom = from_wkb(factory.create_multipolygon(item))
                if not geom.is_valid:
                    discarded["invalid polygon"] += 1
                    continue
                pos = geom.representative_point()
        except (osmium.InvalidLocationError, RuntimeError, ValueError):
            discarded["unresolved geometry"] += 1
            continue
        if pos.is_empty or not boundary.covers(pos):
            discarded["outside Alberta or empty"] += 1
            continue
        rows.append(osm_record(item, ident, pos, tags, category, subtype))
    discarded["unassembled area relation"] += len(relations - assembled)
    if sum(source_kinds.values()) != sum(discarded.values()) + len(rows):
        raise ValueError("Mismatch in OSM candidate accounting")
    return rows, dict(source_kinds), dict(discarded)


def official_features():
    # The existing release remains intact; the response directory selects clinical destinations.
    from build_reference import ODHF as odhf_url, download
    from zipfile import ZipFile
    raw_file, _ = download("odhf.zip", odhf_url, False)
    original = json.loads((BASE / "reference/healthcare.geojson").read_bytes())["features"]
    manifest = json.loads((BASE / "reference/manifest.json").read_bytes())
    if hashfile(raw_file, "sha256") != manifest["sources"]["odhf"]["sha256"]:
        raise ValueError("ODHF archive differs from the released reference inventory")
    with ZipFile(raw_file) as archive:
        raw = json.loads(archive.read("odhf_v2.geojson"))["features"]
    attr = {"odhf:" + row["properties"]["id"]: row["properties"] for row in raw if row["properties"]["prov_terr"] == "AB"}
    kept, excluded = [], Counter()
    for f in original:
        p = f["properties"]
        kind, specific = p["classification"], p.get("sourceClass")
        if kind in {"Hospital", "Health Centre", "Clinic", "Pharmacy", "Mental Health"}:
            subtype = kind
        elif specific == "Community Based Naloxone Walk-in Clinics":
            subtype = "Clinic"
        else:
            excluded[specific or kind] += 1
            continue
        kept.append(feature(f["id"], f["geometry"]["coordinates"], "medical", subtype, p["name"], ODHF,
                            nameKind="name", sourceClassification=kind, sourceClass=specific, provider=p["provider"],
                            community=p.get("municipality"), address=clean(attr[f["id"]].get("address")),
                            sourceUpdatedAt=manifest["sources"]["odhf"]["publicationDate"],
                            sourceUrl=manifest["sources"]["odhf"]["url"]))
    return kept, dict(excluded), manifest["sources"]["odhf"]


def canonical(name):
    text = "".join(c for c in unicodedata.normalize("NFKD", name.casefold()) if not unicodedata.combining(c))
    text = re.sub(r"\s*#\s*\d+\b.*$|\s+(?:ltd|inc)\.?$", "", text)
    return re.sub(r"[^a-z0-9]+", "", text)


def distance(a, b):
    x, y = a["geometry"]["coordinates"]
    xx, yy = b["geometry"]["coordinates"]
    return math.hypot((xx - x) * 111320 * math.cos(math.radians((y + yy) / 2)), (yy - y) * 111320)


def consolidate(osm, official):
    # Facility type and exact normalized name plus proximity are required. Distinct,
    # closely spaced same-name branches remain when the match is ambiguous.
    by_identity = defaultdict(list)
    result = list(official)
    for f in official:
        p = f["properties"]
        by_identity[p["subtype"], canonical(p["name"])].append(f)
    stats = Counter()
    for f in sorted(osm, key=lambda r: (r["properties"]["nameKind"] == "type-label",
                                         -sum(bool(r["properties"][k]) for k in ("address", "phone", "website")),
                                         r["id"])):
        p = f["properties"]
        key = p["subtype"], canonical(p["name"])
        matches = []
        if p["nameKind"] != "type-label":
            for other in by_identity[key]:
                is_official = other["properties"]["source"] == ODHF
                cross_representation = other["id"].partition("/")[0] != f["id"].partition("/")[0]
                if (is_official or cross_representation) and distance(f, other) <= (90 if is_official else 35):
                    matches.append(other)
        if len(matches) != 1:
            if len(matches) > 1:
                stats["ambiguous retained"] += 1
            result.append(f)
            if p["nameKind"] != "type-label":
                by_identity[key].append(f)
            continue
        other = matches[0]["properties"]
        other.setdefault("matchedOsmIds", []).append(f["id"])
        if other["source"] == ODHF:
            stats["osm matched to ODHF"] += 1
        else:
            stats["duplicate OSM representations"] += 1
        # Preserve original source and geometry. Additional OSM-derived fields stay traceable
        # to exact element IDs, including contact details, if the preferred record lacks them.
        for field in ("phone", "website", "address", "community", "accessibility"):
            if not other[field] and p[field]:
                other[field] = p[field]
                other.setdefault("osmSupplementedFields", []).append(field)
        if not other["services"] and p["services"]:
            other["services"] = p["services"]
            other.setdefault("osmSupplementedFields", []).append("services")
    return result, dict(stats)


def write_outputs(records, catalog):
    OUT.mkdir(parents=True, exist_ok=True)
    seen = set()
    for f in records:
        p = f["properties"]
        if f["id"] in seen or p["category"] not in CATEGORIES or not p["name"]:
            raise ValueError("Missing or duplicate resource identity")
        seen.add(f["id"])
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        stage = Path(tmp)
        for category in CATEGORIES:
            features = sorted((f for f in records if f["properties"]["category"] == category), key=lambda f: f["id"])
            xs, ys = zip(*(f["geometry"]["coordinates"] for f in features))
            bbox = [min(xs), min(ys), max(xs), max(ys)]
            license_note = {"attribution": "© OpenStreetMap contributors", "licence": ODBL}
            if category == "medical":
                license_note["additionalAttribution"] = "Contains information licensed under the Open Government Licence – Canada."
                license_note["providerAttributions"] = "../reference/manifest.json"
            data = {"type": "FeatureCollection", **license_note, "bbox": bbox, "features": features}
            content = (json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()
            name = category + ".geojson"
            (stage / name).write_bytes(content)
            fields = ("address", "community", "phone", "website", "observedAt", "accessibility", "services")
            catalog["assets"][category] = {
                "file": name, "featureCount": len(features), "bbox": bbox, "bytes": len(content),
                "gzipBytes": len(gzip.compress(content, mtime=0)), "sha256": hashlib.sha256(content).hexdigest(),
                "subtypeCounts": dict(sorted(Counter(f["properties"]["subtype"] for f in features).items())),
                "sourceCounts": dict(Counter(f["properties"]["source"] for f in features)),
                "knownFields": {k: sum(bool(f["properties"][k]) for f in features) for k in fields},
            }
        h = hashlib.sha256("".join(a["sha256"] for a in catalog["assets"].values()).encode()).hexdigest()
        catalog["version"] = "resources-v1-" + h[:12]
        (stage / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
        for entry in sorted(stage.iterdir(), key=lambda p: p.name == "catalog.json"):
            entry.replace(OUT / entry.name)


def main():
    pbf = sources()
    header = osmium.FileProcessor(pbf).header
    filtered = reduce_pbf(pbf)
    boundary_path = BASE / "base/boundary.geojson"
    boundary = prep(shape(json.loads(boundary_path.read_bytes())["features"][0]["geometry"]))
    osm, scanned, excluded = osm_features(filtered, boundary)
    official, official_excluded, reference = official_features()
    records, duplicates = consolidate(osm, official)
    catalog = {"schemaVersion": 1, "crs": "OGC:CRS84 (WGS84 longitude, latitude)", "coverage": "Alberta, Canada",
               "designationCounts": {"public-listing": len(records), "confirmed-emergency": 0},
               "sources": {
                   "osm": {"organization": OSM, "attribution": "© OpenStreetMap contributors",
                           "url": "https://www.openstreetmap.org/copyright", "provider": "Geofabrik GmbH",
                           "downloadUrl": DOWNLOAD, "snapshotAt": header.get("osmosis_replication_timestamp"),
                           "localDownloadAt": datetime.fromtimestamp(pbf.stat().st_mtime, timezone.utc).isoformat(timespec="seconds"),
                           "bytes": pbf.stat().st_size, "sha256": hashfile(pbf, "sha256"), "sourceMd5": EXPECTED_MD5,
                           "candidateObjects": scanned, "exclusions": excluded, "eligibleBeforeDeduplication": len(osm),
                           "licence": ODBL, "boundarySha256": hashfile(boundary_path, "sha256")},
                   "odhf": {"organization": "Statistics Canada", "name": reference["name"], "version": reference["version"],
                            "url": reference["url"], "publicationDate": reference["publicationDate"],
                            "retrievedAt": reference["retrievedAt"], "bytes": reference["bytes"], "sha256": reference["sha256"],
                            "licence": OGL, "originalRecords": reference["included"], "clinicalRecords": len(official),
                            "providerAttributions": "../reference/manifest.json", "providers": reference["providers"],
                            "excludedFromEmergencyDirectory": official_excluded}},
               "licences": {"database": ODBL, "osmCredit": "© OpenStreetMap contributors",
                            "medicalAdditionalCredit": "Contains information licensed under the Open Government Licence – Canada.",
                            "rights": "The downloadable adapted resource database is available under ODbL 1.0. The original Statistics Canada directory remains available separately under OGL Canada."},
               "freshness": "OSM sourceUpdatedAt is an object edit time. ODHF sourceUpdatedAt is its release date. observedAt requires a full source survey/check date. No record has operational verification.",
               "method": "Category partitions. Private/restricted access and residential buildings removed. Full province boundary filter; points on surface for footprints, halfway along open ways. Deterministic same-name and type proximity reconciliation.",
               "deduplication": duplicates, "assets": {}}
    write_outputs(records, catalog)
    for category, asset in catalog["assets"].items():
        print(category, asset["featureCount"], asset["bytes"])
    print("OSM candidates", scanned, "excluded", excluded, "deduplication", duplicates)


if __name__ == "__main__":
    main()
