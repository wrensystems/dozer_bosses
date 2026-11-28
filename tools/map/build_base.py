"""Build Alberta overview layers. Requires pyshp 2.3, pyproj 3.6 and shapely 2.
From repository root: python tools/map/build_base.py --cache frontend/node_modules/.map-inputs
"""
import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import io
import json
import math
from pathlib import Path
import shutil
import subprocess
from urllib.parse import urlencode
from zipfile import ZipFile

import shapefile
from pyproj import CRS, Transformer
from shapely.geometry import shape
from shapely.ops import transform, linemerge
from shapely import to_geojson, set_precision

OUT = Path("frontend/public/map-data/alberta/base")
FTP = "https://ftp.maps.canada.ca/pub/nrcan_rncan/vector/canvec/shp/"
GOA = "https://geospatial.alberta.ca/titan/rest/services/"
PROVINCE = GOA + "boundary/goa_administrative_area/MapServer/0"
MUNICIPAL = GOA + "boundaries/municipal_boundary_public/FeatureServer"
CBMT = "https://maps-cartes.services.geo.ca/server2_serveur2/rest/services/BaseMaps/CBMT_CBCT_GEOM_3857/MapServer"


def download(url, dest):
    if not dest.exists():
        temp = dest.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "2", "--max-time", "120", url, "-o", str(temp)], check=True)
        temp.replace(dest)
    return dest


def request(url, **params):
    return json.loads(subprocess.check_output(["curl", "-fsSL", "--retry", "1", "--max-time", "50", url + "?" + urlencode(params)]))


def feature(key, geom, name, classification, **props):
    return dict(type="Feature", id=key, geometry=geom, properties=dict(name=name, classification=classification, **props))


def write(name, data):
    path = OUT / name
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n")
    return path


def shp_records(archive, layer):
    with ZipFile(archive) as z:
        stem = next(p[:-4] for p in z.namelist() if p.endswith("/" + layer + ".shp"))
        converter = Transformer.from_crs(CRS.from_wkt(z.read(stem + ".prj").decode()), 4326, always_xy=True)
        reader = shapefile.Reader(**{ext: io.BytesIO(z.read(stem + "." + ext)) for ext in ("dbf", "shx", "shp")})
        for row in reader.iterShapeRecords():
            yield row.record.as_dict(), row.shape, converter.transform


def normalized(geom, tolerance):
    return json.loads(to_geojson(set_precision(geom.simplify(tolerance, preserve_topology=True), 0.0001)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    cache = parser.parse_args().cache
    cache.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True, parents=True)
    assets = {}
    def collect(name, features, source, method, raw_bytes=None):
        path = write(name + ".geojson", dict(type="FeatureCollection", features=features))
        assets[path.name] = dict(count=len(features), bytes=path.stat().st_size, sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                                 source=source, method=method, rawBytes=raw_bytes)

    boundary_result = request(PROVINCE + "/query", where="1=1", outFields="OBJECTID", outSR=4326, maxAllowableOffset=.002, geometryPrecision=4, f="geojson")
    item, = boundary_result["features"]
    boundary = shape(item["geometry"])
    collect("boundary", [feature("AB", item["geometry"], "Alberta", "Provincial boundary")], PROVINCE, "ATS v4.1; geographic tolerance 0.002 degrees.")
    municipalities = []
    for layer in request(MUNICIPAL, f="json")["layers"]:
        url = MUNICIPAL + "/" + str(layer["id"])
        meta = request(url, f="json")
        field = next(f["name"] for f in meta["fields"] if f["name"].upper().endswith("_NAME"))
        ids = request(url + "/query", where="1=1", returnIdsOnly="true", f="json")["objectIds"]
        for start in range(0, len(ids), 30):
            page = ids[start:start+30]
            data = request(url + "/query", objectIds=",".join(map(str,page)), outFields="OBJECTID," + field, outSR=4326, maxAllowableOffset=.004, geometryPrecision=4, f="geojson")
            assert {x["properties"]["OBJECTID"] for x in data["features"]} == set(page), "incomplete boundary query"
            for f in data["features"]:
                municipalities.append(feature(f"district-{layer['id']}-{f['properties']['OBJECTID']}", f["geometry"], f["properties"][field], layer["name"]))
    collect("districts", municipalities, MUNICIPAL, "All four published rural/specialized municipal classes; tolerance 0.004 degrees. Urban municipal boundaries are outside this selection.")

    road_url = FTP + "Transport/canvec_250K_AB_Transport_shp.zip"
    roads_zip = download(road_url, cache / "transport.zip")
    routes = defaultdict(list)
    for row, geom, project in shp_records(roads_zip, "road_segment_1"):
        route = row["rtenum1"]
        if route:
            routes[route].append(shape(geom.__geo_interface__))
    roads = []
    for route, segments in sorted(routes.items()):
        merged = linemerge(segments)
        g = normalized(transform(project, merged), .0009)
        roads.append(feature("route-" + route, g, "Highway " + route, "Numbered road", segments=len(segments)))
    for row, geom, project in shp_records(roads_zip, "road_ferry_1"):
        roads.append(feature(row["feature_id"], normalized(transform(project, shape(geom.__geo_interface__)), .0009), "Road ferry crossing", "Road ferry"))
    collect("roads", roads, road_url, "All segments with a primary route number, including secondary routes; joined by that number. All road ferry lines. 1:250,000; generalized 0.0009 degrees. No travel status.", roads_zip.stat().st_size)

    hydro_url = FTP + "Hydro/canvec_5M_CA_Hydro_shp.zip"
    hydro_zip = download(hydro_url, cache / "hydro.zip")
    water = []
    for layer in ("watercourse_1", "waterbody_2"):
        for row, geom, project in shp_records(hydro_zip, layer):
            west, south, east, north = geom.bbox
            if west > -109.9 or east < -120.1 or south > 60.1 or north < 48.9:
                continue
            g = transform(project, shape(geom.__geo_interface__)).intersection(boundary)
            if g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon", "LineString", "MultiLineString"):
                continue
            name = row["name_en"] or row["name_fr"]
            cls = row["definit_en"]
            if not name or name.lower() == "not identified":
                name = cls
            water.append(feature(row["feature_id"], normalized(g, .001), name, cls))
    collect("hydro", water, hydro_url, "National 1:5 million watercourses and waterbodies intersected with provincial outline; tolerance 0.001 degree. Native shapefile CRS converted to WGS84.", hydro_zip.stat().st_size)

    meta_file = cache / "backdrop.json"
    raster = cache / "backdrop.jpg"
    if not meta_file.exists() or not raster.exists():
        response = request(CBMT + "/export", bbox="-129,47,-101,61.4", bboxSR=4326, imageSR=3857, size="2700,2200", format="jpg", f="json")
        fetched = download(response["href"], cache / response["href"].split("/")[-1])
        shutil.copyfile(fetched, raster)
        meta_file.write_text(json.dumps(response))
    image = OUT / "backdrop.jpg"
    shutil.copyfile(raster, image)
    extent = json.loads(meta_file.read_text())["extent"]
    bounds = [[math.degrees(2*math.atan(math.exp(extent["y"+k]/6378137)))-90, math.degrees(extent["x"+k]/6378137)] for k in ("min","max")]
    assets[image.name] = dict(bytes=image.stat().st_size, sha256=hashlib.sha256(image.read_bytes()).hexdigest(), bounds=bounds, source=CBMT, method="Single EPSG:3857 regional export; contextual cartography, not street navigation.")
    write("catalog.json", dict(version="2026-11-28.1", retrievedAt=datetime.now(timezone.utc).isoformat(), crs="EPSG:4326 longitude, latitude (vector); EPSG:3857 raster", licenses={"CanVec and CBMT":"Open Government Licence – Canada", "Government of Alberta boundaries":"Open Government Licence – Alberta"}, distribution="Redistribution with attribution under each source licence.", assets=assets))


if __name__ == "__main__":
    main()
