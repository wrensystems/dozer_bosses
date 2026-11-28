"""Read the active layers of Alberta's fire status map service as WGS84."""
from datetime import datetime
from math import isfinite
from zoneinfo import ZoneInfo

from .arcgis import esri_date, query_features, validate_polygon
from .upstream import FeedError, iso, validate_position

SOURCE_URL = "https://www.alberta.ca/wildfire-status"
SERVICE = "https://geospatial.alberta.ca/mimas/rest/services/wildfire/alberta_fire_status_by_category_group/MapServer"
LAYERS = {"wildfires": (0, 1, 8), "perimeters": (4, 5)}
POINT_FIELDS = "LABEL,FIRE_NUMBER,FIRE_TYPE,FIRE_STATUS,RESP_AREA,AREA_ESTIMATE,ASSESSMENT_ASSISTANCE_DATE,FIRE_STATUS_DATE"
PERIMETER_FIELDS = "FireNumber,IncdtName,FIRE_TYPE,FIRE_STATUS,RESP_AREA,AREA_ESTIMATE,CaptreDate,FIRE_STATUS_DATE,GISFeatureLastUpdated"
MUNICIPAL_FIELDS = "MRFireNumber,FireIncidentStatus,LocalGovernment,Hectares,EstimatedStartDate,GISFeatureLastUpdated_MT"
PAGE_SIZE = 50


def municipal_update(value):
    if not value:
        return None
    try:
        # This string field is explicitly labelled 'GIS Feature Last Updated (MT)'.
        local = datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
        return iso(local.replace(tzinfo=ZoneInfo("America/Edmonton")))
    except (ValueError, TypeError) as exc:
        raise FeedError("Invalid municipal update date") from exc


def feature(layer, row):
    props, geom = row.get("properties"), row.get("geometry")
    if row.get("type") != "Feature" or not isinstance(props, dict) or not isinstance(geom, dict):
        raise FeedError("Missing wildfire geometry or fields")
    oid = props.get("OBJECTID")
    if type(oid) is not int or oid != row.get("id", oid):
        raise FeedError("Invalid wildfire object ID")
    municipal = layer == 8
    perimeter = layer in LAYERS["perimeters"]
    coords = geom.get("coordinates")
    if perimeter:
        validate_polygon(geom)
    else:
        if geom.get("type") != "Point":
            raise FeedError("Invalid wildfire point")
        validate_position(coords)
    if municipal:
        incident, status = props.get("MRFireNumber"), props.get("FireIncidentStatus")
        observed, updated = esri_date(props.get("EstimatedStartDate")), municipal_update(props.get("GISFeatureLastUpdated_MT"))
    elif perimeter:
        incident, status = props.get("FireNumber"), props.get("FIRE_STATUS")
        observed, updated = esri_date(props.get("CaptreDate")), esri_date(props.get("GISFeatureLastUpdated"))
    else:
        incident, status = props.get("LABEL") or props.get("FIRE_NUMBER"), props.get("FIRE_STATUS")
        observed, updated = esri_date(props.get("ASSESSMENT_ASSISTANCE_DATE")), None
    if not all(isinstance(v, str) and v.strip() for v in (incident, status)):
        raise FeedError("Missing incident identifier or classification")
    if status.casefold() in {"extinguished", "turned over", "assistance ended", "inactive"}:
        return None
    size = props.get("Hectares" if municipal else "AREA_ESTIMATE")
    if size is not None and (type(size) not in (int, float) or not isfinite(size) or size < 0):
        raise FeedError("Invalid fire size")
    return {
        "type": "Feature", "id": f"ab-fire-{layer}-{oid}", "geometry": geom,
        "properties": {
            "name": props.get("IncdtName") or incident, "incident_id": incident,
            "fire_type": "Municipal" if municipal else props.get("FIRE_TYPE"),
            "responsible_area": props.get("LocalGovernment" if municipal else "RESP_AREA"),
            "status": status, "size_ha": size, "observed_at": observed, "updated_at": updated,
            "status_date_local": props.get("FIRE_STATUS_DATE"), "source_url": SOURCE_URL,
            "source_layer": layer, "observation_type": (
                "Perimeter capture" if perimeter else "Estimated start" if municipal else "Assessment or assistance"
            ),
        },
    }


def layer_features(reader, layer):
    fields = {4: PERIMETER_FIELDS, 5: PERIMETER_FIELDS, 8: MUNICIPAL_FIELDS}.get(layer, POINT_FIELDS)
    return query_features(reader, f"{SERVICE}/{layer}/query", fields, lambda row: feature(layer, row),
                          page_size=PAGE_SIZE, simplify=layer in LAYERS["perimeters"])
