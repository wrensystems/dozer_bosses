"""Resolve the public AEA Atom index to the issuing authorities' CAP bulletins."""
import hashlib
import math
import re
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

from .upstream import FeedError, iso, parse_time, validate_position, validate_ring

SOURCE_URL = "https://www.alberta.ca/alberta-emergency-alert.aspx"
ATOM_URL = "https://www.alberta.ca/data/aea/rss/feed-full.atom"
ATOM = "{http://www.w3.org/2005/Atom}"
CAP = {"{urn:oasis:names:tc:emergency:cap:1.1}alert", "{urn:oasis:names:tc:emergency:cap:1.2}alert"}
BULLETIN_PATH = re.compile(r"/(?:data/)?aea/cap/(\d{4}/\d{2}/\d{2}/[\w@+=.:-]+)\.(?:xml|html?|cap)", re.I)


def parse_xml(raw):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper() or b"\x00" in raw:
        raise FeedError("Unexpected XML declarations")
    try:
        return ET.fromstring(raw)
    except (ET.ParseError, UnicodeError, LookupError) as exc:
        raise FeedError("Invalid alert document") from exc


def cap_url(entry):
    links = [node.get("href", "") for node in entry.findall(f"{ATOM}link")]
    content = entry.find(f"{ATOM}content")
    if content is not None:
        links.append(content.get("src", ""))
    links.append(entry.findtext(f"{ATOM}id", ""))
    for link in links:
        try:
            part = urlsplit(urljoin(ATOM_URL, link))
        except ValueError:
            continue
        if part.scheme != "https" or part.netloc != "www.alberta.ca" or part.query:
            continue
        match = BULLETIN_PATH.fullmatch(unquote(part.path))
        if match:
            path = match[1]
            return (f"https://www.alberta.ca/data/aea/cap/{path}.xml",
                    f"https://www.alberta.ca/aea/cap/{path}.htm")
    return None


def text_field(element, name, required=True):
    value = (element.findtext(f"{{*}}{name}") or "").strip()
    if required and not value:
        raise FeedError(f"Missing CAP {name}")
    return value


def cap_position(value):
    try:
        lat, lon = (float(n) for n in value.split(","))
    except (TypeError, ValueError) as exc:
        raise FeedError("Invalid CAP coordinate pair") from exc
    position = [lon, lat]
    validate_position(position)
    return position


def circle_ring(value):
    # CAP specifies latitude,longitude and a radius in kilometres.
    parts = value.split()
    if len(parts) != 2:
        raise FeedError("Invalid CAP circle")
    lon, lat = map(math.radians, cap_position(parts[0]))
    try:
        radius = float(parts[1]) / 6371.0088
    except ValueError as exc:
        raise FeedError("Invalid CAP radius") from exc
    if not (0 < radius < math.pi):
        raise FeedError("Invalid CAP radius")
    ring = []
    for i in range(72):
        bearing = -i * math.tau / 72
        y = math.asin(math.sin(lat)*math.cos(radius) + math.cos(lat)*math.sin(radius)*math.cos(bearing))
        x = lon + math.atan2(math.sin(bearing)*math.sin(radius)*math.cos(lat),
                             math.cos(radius) - math.sin(lat)*math.sin(y))
        ring.append([(math.degrees(x) + 180) % 360 - 180, math.degrees(y)])
    return ring + [ring[0]]


def warning_areas(info):
    # CAP areaDesc is free-form and can contain addresses or warning narratives.
    # Use only published Canadian CAP geographic codes on the public map.
    codes, polygons, unmapped = set(), [], 0
    for area in info.findall("{*}area"):
        for code in area.findall("{*}geocode"):
            system = text_field(code, "valueName", False)
            value = text_field(code, "value", False)
            if system.startswith("profile:CAP-CP:Location:") and re.fullmatch(r"[0-9]{2,7}", value):
                codes.add(value)
        shapes = area.findall("{*}polygon") + area.findall("{*}circle")
        if not shapes:
            unmapped += 1
        for shape in shapes:
            value = shape.text or ""
            ring = (circle_ring(value) if shape.tag.endswith("}circle")
                    else [cap_position(pair) for pair in value.split()])
            validate_ring(ring)
            polygons.append([ring])
    geometry = None
    if polygons:
        geometry = ({"type": "Polygon", "coordinates": polygons[0]} if len(polygons) == 1
                    else {"type": "MultiPolygon", "coordinates": polygons})
    count = len(info.findall("{*}area"))
    area_label = f"{count} published warning area" + ("" if count == 1 else "s")
    if codes:
        area_label = "Alberta" if codes == {"48"} else "CAP-CP areas " + ", ".join(sorted(codes))
    return area_label, geometry, unmapped


def bulletin_rows(root, link, now):
    if root.tag not in CAP:
        raise FeedError("Missing CAP document")
    if text_field(root, "scope") != "Public" or text_field(root, "status") != "Actual":
        return [], set()
    key = (text_field(root, "sender"), text_field(root, "identifier"), iso(parse_time(text_field(root, "sent"))))
    message = text_field(root, "msgType")
    if message in ("Ack", "Error"):
        return [], set()
    if message not in ("Alert", "Update", "Cancel"):
        raise FeedError("Unrecognized CAP message type")
    references = set()
    for reference in text_field(root, "references", False).split():
        parts = reference.split(",")
        if len(parts) != 3:
            raise FeedError("Invalid CAP reference")
        references.add((parts[0], parts[1], iso(parse_time(parts[2]))))
    if message in ("Update", "Cancel") and not references:
        raise FeedError("Missing CAP references")
    if message == "Cancel":
        return [], references
    infos = root.findall("{*}info")
    if not infos:
        raise FeedError("Missing CAP info")
    english = [info for info in infos if (text_field(info, "language", False) or "en").lower().startswith("en")]
    selected = english or [info for info in infos if text_field(info, "language", False) == text_field(infos[0], "language", False)]
    rows = []
    for i, info in enumerate(selected):
        event = text_field(info, "event")
        codes = [text_field(code, "value", False).strip().lower() for code in info.findall("{*}eventCode")]
        if event.lower() in {"test", "test message", "practice/demo warning"} or "testmessage" in codes:
            continue
        expires = parse_time(text_field(info, "expires"))
        if expires <= now:
            continue
        effective = iso(parse_time(text_field(info, "effective", False) or key[2]))
        area, geometry, unmapped = warning_areas(info)
        feature_id = hashlib.sha256(repr((key, i)).encode()).hexdigest()[:24]
        row = {
            "type": "Feature", "id": f"aea-{feature_id}", "geometry": geometry,
            "properties": {
                "name": event, "status": text_field(info, "severity"), "area": area,
                "observed_at": effective, "updated_at": key[2], "expires_at": iso(expires),
                "source_url": link, "issuer": text_field(info, "senderName", False) or None,
                "unmapped_areas": unmapped, "area_role": "warning_coverage",
                "evacuation_type": {"evacuation order": "order", "evacuation alert": "alert"}.get(event.casefold()),
                "response_types": [node.text.strip() for node in info.findall("{*}responseType") if node.text],
            },
        }
        rows.append((key, row))
    return rows, references


def collect(reader, now):
    root = parse_xml(reader.read(ATOM_URL))
    if root.tag != f"{ATOM}feed" or root.find(f"{ATOM}link[@rel='next']") is not None:
        raise FeedError("Unrecognized or paginated alert index")
    source_updated = iso(parse_time(root.findtext(f"{ATOM}updated")))
    features, suppressed = {}, set()
    fetched = {}
    for entry in root.findall(f"{ATOM}entry"):
        urls = cap_url(entry)
        cap = next((e for e in entry.iter() if e.tag in CAP), None)
        if cap is None:
            if urls is None:
                raise FeedError("Missing official CAP bulletin link")
            if urls[0] not in fetched:
                fetched[urls[0]] = parse_xml(reader.read(urls[0]))
            cap = fetched[urls[0]]
        rows, references = bulletin_rows(cap, urls[1] if urls else SOURCE_URL, now)
        suppressed.update(references)
        for key, row in rows:
            if row["id"] in features and features[row["id"]] != (key, row):
                raise FeedError("Conflicting CAP entries")
            features[row["id"]] = (key, row)
    return [row for key, row in features.values() if key not in suppressed], source_updated
