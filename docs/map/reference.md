# Alberta community and healthcare reference

The reference release contains 1,653 community and administrative points and 904 healthcare facilities. The data were retrieved on November 28, 2026. The two uncompressed GeoJSON files total 761,624 bytes. Their combined measured gzip size is 84,518 bytes. The browser can serve both from the local application origin.

| Source | Input | Included | Dates and scope |
| --- | ---: | ---: | --- |
| NRCan Canadian Geographical Names Database, Alberta | 9,014 rows in a 392,766-byte ZIP | 1,605 | Weekly extract posted November 25, 2026. Individual naming decisions are dated in the records. |
| Indigenous Services Canada, First Nations Location | 638 points nationwide in an 18,835-byte ZIP | 48 | National archive member dated November 28, 2026. Points fall within the Alberta outline, including groups and subgroups. |
| Government of Alberta, Metis Settlement | 10 polygon attribute records in 970 bytes, plus a 12-byte authoritative count response | 8 distinct settlement codes | Provincial dataset first published January 16, 2014. Eight names verified against the CGNDB points. No individual polygon observation date supplied. |
| Statistics Canada, Open Database of Healthcare Facilities v2.0 | 22,154 records nationwide in a 2,292,416-byte ZIP | 904 | Published September 24, 2026. The eleven component datasets from nine providers represented in Alberta were obtained between December 4, 2025 and August 7, 2026. |

## Community and administrative locations

The map includes all records classified as City (19), Town (105), Village (84), Summer Village (50), Hamlet (421), Locality (902), Urban Community (10), Settlement (4), Townsite (2), and Metis Settlement (8). CGNDB uses the same broad populated-place category for railway points (71), former localities (19), former post offices (17), post offices (6), and a customs point (1). The community extract excludes these 114 features and the 7,295 names outside the populated-place category. A current official locality name can refer to a sparsely populated or unoccupied place. NRCan places the usual positional accuracy at about 30 metres and supplies the last official naming decision date for each name. Municipality is null where the source provides only a legal land description. [NRCan download](https://natural-resources.canada.ca/maps-tools-publications/maps/geographical-names-canada/download-geographical-names-data) · [Product specifications](https://www.download-telecharger.services.geo.ca/pub/nrcan_rncan/vector/geobase_cgn_toponyme/doc/GeoBase_cgn_en_Specifications.pdf)

The Métis Settlement names and point locations come from CGNDB. The Alberta Metis Settlement boundary service supplies a four-character code for each of the eight settlements. The service has multiple polygon features for Gift Lake and Kikino. The build checks the feature count and joins the distinct names to the CGNDB records. [Alberta open dataset](https://open.alberta.ca/opendata/0a469551-8e68-41b8-8a00-20d708d5d3a2) · [Provincial directory](https://www.alberta.ca/metis-settlements-locations)

The 48 ISC locations use the registered administrative office as their reference. ISC can adjust the point to an associated reserve, city or other known location. An organization and a nearby named locality receive distinct IDs. The Alberta boundary filter selects point locations geographically. A Nation may have lands or members on both sides of a provincial boundary. Several organizations share office locations. [ISC First Nations Location](https://open.canada.ca/data/en/dataset/b6567c5c-8339-4055-99fa-63f92114d9e4)

## Healthcare

The Alberta inventory contains 488 pharmacies, 309 nursing and residential care facilities, 35 clinics, 27 ambulatory health care services, 21 hospitals, 21 health centres, two mental health facilities and one miscellaneous facility. The provider labels and StatCan classifications remain available on every feature where supplied. The provider's geographic coverage varies substantially. Calgary and Edmonton contribute most records, and large areas of rural or northern Alberta have little coverage. A directory entry alone provides no evidence of service availability, clinical capacity or reception-centre designation. [Statistics Canada release](https://www150.statcan.gc.ca/n1/pub/13-26-0001/132600012020001-eng.htm) · [Methodology](https://www150.statcan.gc.ca/n1/pub/13-26-0001/2020001/meta-eng.htm)

The selection criterion is ODHF’s province field equal to AB. Of 169 nationwide records lacking a province, zero supplied a geometry with a representative point inside the Alberta boundary. All 904 Alberta records had usable geometry and unique IDs. The build transforms 901 source points from Statistics Canada Lambert (EPSG 3347). The three Airdrie building polygons receive a point on their interior in the source projection before transformation. Facility street addresses and personal contact fields are omitted.

## Files and licences

| Asset | WGS84 southwest and northeast coordinates (longitude, latitude) | Bytes | Gzip bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| communities.geojson | (−119.954167, 49.000000) to (−110.005833, 59.988638) | 436,569 | 40,236 | c6ff67622f7ce9fda89ad2c3bc7469869602653ca009fe99b99862af253d2911 |
| healthcare.geojson | (−119.119011, 49.200973) to (−110.005912, 56.732268) | 325,055 | 44,282 | c454cce59c7690b48a7eb97d8b6d45b6d88fcf9ee03f12d5ae1bf9f402df0fd1 |

The accompanying manifest records full download URLs, source and asset hashes, UTC retrieval times, class counts, provider attributions, original provider dataset dates and licence URLs. It also records the checksum of the Alberta outline used for the ISC spatial filter. Canadian and Alberta open government licences permit reuse, adaptation and redistribution with attribution. Contains information licensed under the Open Government Licence – Canada and the Open Government Licence – Alberta. [Canada licence](https://open.canada.ca/en/open-government-licence-canada) · [Alberta licence](https://open.alberta.ca/licence)

## Rebuilding

Run from the repository root with a Python 3.9 or later environment containing pyproj and Shapely, with curl on the path. The published run used pyproj 3.6.1 and Shapely 2.0.7. Build the province boundary first. The script stores downloads and retrieval receipts in the ignored local directory `.venv/map-reference`. Reusing that cache preserves input bytes and retrieval times.

```sh
python tools/map/build_reference.py
```

Add `--refresh` when preparing a new source snapshot. Upstream archive URLs can change in place. Keep the original, checksummed archives in an authorized release cache to reproduce an older edition. The script rejects invalid geometries, duplicate IDs, unexpected coordinate systems, incomplete provincial code results, and incompatible schema changes before publishing files. Features are WGS84 longitude first, rounded to six decimal places. The builder transforms CGNDB from NAD83 (EPSG 4269), ISC from NAD83(CSRS) (EPSG 4617), and ODHF from Statistics Canada Lambert (EPSG 3347). The whole province fits in the essentials pack without partitioning these two small assets.

## Optional hospital reference in MAP-02.4

The emergency map can explicitly load `reference/infrastructure.geojson`. It contains the 10 ODHF records whose standardized classification **and** original provider classification both equal Hospital, ignoring capitalization in the provider label. This narrow selection omits facilities classified under other programs, including continuing care and naloxone distribution. It is an incomplete geographic reference. Emergency designation, capacity and current availability are unknown. The original provider attribution and ID travel with each point.
