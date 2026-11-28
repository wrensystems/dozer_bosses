"""AEMA municipal evacuation orders. Preserve the exact published order boundary."""
from urllib.parse import urlsplit

from .arcgis import esri_date, query_features, validate_polygon
from .upstream import FeedError

SOURCE_URL = "https://geospatial.alberta.ca/mimas/rest/services/PSES/alberta_evacuation_orders_public/FeatureServer/0"
FIELDS = "name,evacuationorder,evacuationdateissued,evacuationdateexpired,link_to_alert,issuing_agency,type,GlobalID"


def bulletin_url(value):
    if isinstance(value, str):
        try:
            target = urlsplit(value.strip())
            if target.scheme == "https" and target.hostname and not target.username and not target.password:
                return value.strip()
        except ValueError:
            pass
    return SOURCE_URL


def feature(row):
    props = row["properties"]
    status = props.get("evacuationorder")
    if status == "Expired":
        return None
    if status != "Active":
        raise FeedError("Missing recognized evacuation order status")
    geometry = row["geometry"] if "geometry" in row else None
    validate_polygon(geometry)
    name = props.get("name") or "Evacuation order"
    if not isinstance(name, str):
        raise FeedError("Invalid evacuation area name")
    return {
        "type": "Feature", "id": f"ab-order-{props.get('GlobalID') or props['OBJECTID']}", "geometry": geometry,
        "properties": {
            "name": name, "status": status, "evacuation_type": "order", "area_role": "order_boundary",
            "area": props.get("name"), "issuer": props.get("issuing_agency"), "hazard_type": props.get("type"),
            "observed_at": esri_date(props.get("evacuationdateissued")), "updated_at": None,
            "expires_at": esri_date(props.get("evacuationdateexpired")), "source_url": bulletin_url(props.get("link_to_alert")),
        },
    }


def collect(reader):
    return query_features(reader, f"{SOURCE_URL}/query", FIELDS, feature, where="evacuationorder='Active'"), None
