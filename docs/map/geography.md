# Alberta base geography

The map uses local files for the province-wide overview and searchable geographic features. The release was retrieved on November 28, 2026. Source observation dates vary within each layer. The transport and water archives were posted on July 24, 2019. Users can check current travel information through [511 Alberta](https://511.alberta.ca/).

| Source and selection | Output | Input measurement |
|---|---:|---|
| Alberta ATS v4.1 provincial boundary | 1 polygon | Public ArcGIS query, generalized by the publisher to 0.002 degrees |
| Alberta Municipal Boundary Public, four published classes | 79 boundaries | Retrieved complete object-ID inventories and verified every page. Special areas, specialized municipalities, improvement districts, municipal districts and counties |
| NRCan CanVec transport, Alberta, 1:250,000 | 389 numbered routes and seven road ferries | 22,585,060-byte ZIP. Selected all road segments with a primary route number from 119,991 source segments, including secondary numbered routes |
| NRCan CanVec hydrography, Canada, 1:5 million | 206 watercourse or waterbody features | 5,945,417-byte ZIP. Selected line or polygon intersections with the provincial boundary |
| NRCan Canada Base Map – Transportation, geometry-only export | 1 georeferenced 2,700 × 2,200 JPEG, 790,126 bytes | Single province-scale Web Mercator overview including neighbouring areas |

The shapefile reader uses the source projection definitions and explicitly requests longitude–latitude axis order when transforming to WGS84. Road segments are merged by primary route number and generalized at 0.0009 degrees. Hydrography is generalized at 0.001 degrees. These display tolerances and the native scale limit street-level detail. The overview raster uses the exact Web Mercator extent returned by the service. Some water features have only a generic source classification. Date and facility status cannot be inferred from map symbols.

The base catalogue records source URLs, file sizes, SHA-256 hashes, processing methods and raster bounds. Government of Alberta boundaries are distributed under the Open Government Licence – Alberta. Federal transport, hydrography and basemap products carry the Open Government Licence – Canada. [Base catalogue](../../frontend/public/map-data/alberta/base/catalog.json) · [Alberta licence](https://open.alberta.ca/licence) · [Canada licence](https://open.canada.ca/en/open-government-licence-canada) · [CanVec transport](https://open.canada.ca/data/dataset/2dac78ba-8543-48a6-8f07-faeef56f9895)

Rebuild from the repository root with Python, curl, pyshp 2.3.1, pyproj 3.6.1, Shapely 2.0.7 and NumPy 1.x. The verified local build used Python 3.9.6. Supply an ignored cache directory for source archives. Publishing updated inputs also requires regenerating the pack manifest and reviewing source dates.

~~~sh
python tools/map/build_base.py --cache .venv/map-base-cache
~~~
