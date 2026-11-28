"""Produce local terrain and viewport-sized OSM road geometry for the emergency map.

Python 3, pyosmium, Shapely 2. Supply the checksum-verified dated Geofabrik PBF.
No tiles or live transport conditions are used.
"""
import argparse
import collections
import hashlib
import json
import math
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlencode

import osmium
from shapely.geometry import LineString

DATA = Path(__file__).resolve().parents[2] / "frontend/public/map-data/alberta/emergency-base"
RELIEF = "https://geoappext.nrcan.gc.ca/arcgis/rest/services/NRCAN/Digital_Relief_EN/MapServer"
# Squared pixels in Web Mercator. ArcGIS returns the adjusted extent in its JSON response.
EXTENT = [-15600000, 5750000, -10000000, 9100000]
ROAD_CLASSES = {"motorway", "trunk", "primary", "secondary", "tertiary"}


def save(path, item):
    path.write_text(json.dumps(item, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n")


def sha(path, kind="sha256"):
    h = hashlib.new(kind)
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1048576), b""):
            h.update(block)
    return h.hexdigest()


def asset(path):
    return {"file": path.name, "bytes": path.stat().st_size, "sha256": sha(path)}


def relief(dest):
    params = {"bbox": ",".join(map(str, EXTENT)), "bboxSR": 3857, "imageSR": 3857,
              "layers": "show:1,3", "format": "jpg", "size": "1520,910", "dpi": 96, "f": "json"}
    url = RELIEF + "/export?" + urlencode(params)
    fetch = ["curl", "-fsSL", "--retry", "1", "--max-time", "60"]
    response = json.loads(subprocess.check_output([*fetch, url]))
    path = dest / "terrain.jpg"
    subprocess.run([*fetch, response["href"], "-o", str(path)], check=True)
    if path.read_bytes()[:2] != b"\xff\xd8":
        raise ValueError("Expected NRCan JPEG relief export")
    extent = response["extent"]
    def lat_lng(x, y):
        return [math.degrees(math.atan(math.sinh(y / 6378137))), math.degrees(x / 6378137)]
    bounds = [lat_lng(extent["xmin"], extent["ymin"]), lat_lng(extent["xmax"], extent["ymax"])]
    return {**asset(path), "bounds": bounds, "source": RELIEF, "export": url, "license": "Open Government Licence – Canada",
            "sourceOrganization": "Natural Resources Canada", "retrievedOn": "2026-11-28",
            "licenceUrl": "https://open.canada.ca/en/open-government-licence-canada"}


class Roads(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.parts = collections.defaultdict(lambda: collections.defaultdict(list))

    def way(self, way):
        cls = way.tags.get("highway", "")
        if cls not in ROAD_CLASSES or way.tags.get("area") == "yes" or way.tags.get("access") in {"no","private"}:
            return
        coords = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
        if len(coords) != len(way.nodes) or len(coords) < 2:
            return
        line = LineString(coords).simplify(0.00017)
        if line.is_empty or line.length == 0:
            return
        coords = [[round(x, 5),round(y, 5)] for x,y in line.coords]
        if len(set(map(tuple,coords))) < 2:
            return
        # Index full geometry bounds so a long road belongs to all intersecting views.
        x,y = coords[len(coords)//2]
        self.parts[(math.floor(x),math.floor(y))][cls].append(coords)


def roads(source, dest):
    expected = Path(str(source) + ".md5").read_text().split()[0]
    if sha(source, "md5") != expected:
        raise ValueError("OSM extract checksum mismatch")
    handler = Roads()
    handler.apply_file(str(source), locations=True, idx="flex_mem")
    entries = []
    for (x,y), groups in sorted(handler.parts.items()):
        features, bounds, count = [], [180,90,-180,-90], 0
        for cls, segments in sorted(groups.items()):
            features.append({"type":"Feature","id":f"osm-road-{x}-{y}-{cls}","properties":{"name":cls.capitalize()+" roads","roadClass":cls},
                             "geometry":{"type":"MultiLineString","coordinates":segments}})
            count += len(segments)
            for line in segments:
                for lon,lat in line:
                    bounds=[min(bounds[0],lon),min(bounds[1],lat),max(bounds[2],lon),max(bounds[3],lat)]
        path=dest / f"roads-{abs(x)}w-{y}n.geojson"
        save(path,{"type":"FeatureCollection","features":features})
        entries.append({**asset(path),"bounds":bounds,"ways":count})
    return entries


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf",type=Path)
    parser.add_argument("--output",type=Path,default=DATA)
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as tmp:
        stage=Path(tmp)
        terrain=relief(stage)
        tiles=roads(args.pbf,stage)
        with osmium.io.Reader(str(args.pbf), osmium.osm.NOTHING) as reader:
            snapshot = reader.header().get("osmosis_replication_timestamp") or None
        info={"version":"2026-11-28.1", "terrain":terrain, "roads":tiles, "roadsMetadata":{
            "publisher":"© OpenStreetMap contributors", "distributor":"Geofabrik GmbH",
            "source":"https://download.geofabrik.de/north-america/canada/alberta/" + args.pbf.name,
            "sourceFile":args.pbf.name, "sourceMd5":sha(args.pbf,"md5"), "sourceSnapshot":snapshot, "retrievedOn":"2026-11-28",
            "licence":"Open Database Licence v1.0 (ODbL)", "licenceUrl":"https://opendatacommons.org/licenses/odbl/1-0/",
            "attributionUrl":"https://www.openstreetmap.org/copyright",
            "processing":"Longitude and latitude (WGS84). Public motorway, trunk, primary, secondary and tertiary ways. Private/no-access roads and area features excluded. Lines simplified at 0.00017 degrees, rounded to five decimals and grouped by one-degree cells. Each cell has the combined geographic bounds of its complete ways. No road status or routing."}}
        save(stage/"manifest.json",info)
        for p in sorted(stage.iterdir(),key=lambda p:p.name=="manifest.json"):
            p.replace(args.output/p.name)


if __name__=="__main__":
    main()
