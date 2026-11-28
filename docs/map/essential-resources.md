# Archived Alberta resource directory

The MAP-03 checkpoint excludes this retired directory from the deployment and offline packs. The builder now writes its output under ignored worktree scratch storage. Measurements below describe the MAP-02.3 study.

Release `resources-v1-02f817c96e60` contains 8,766 public listings. The underlying directories describe physical destinations and convey no emergency designation or current availability. Alberta’s active emergency updates and alerts provided no current public designation for a specific reception centre or emergency animal accommodation during this review. Future confirmations require a dated authority or provider announcement with a location and an expiry or review condition. [Alberta emergency updates](https://www.alberta.ca/emergency) · [Alberta Emergency Alert](https://www.alberta.ca/alberta-emergency-alert)

| Category | Listings | Contents | GeoJSON bytes | Gzip bytes |
| --- | ---: | --- | ---: | ---: |
| Shelter | 988 | 697 hotels, 250 motels, 41 hostels | 578,506 | 56,555 |
| Food and water | 1,994 | 1,055 convenience stores, 688 supermarkets, 184 drinking water points, 30 groceries, 22 food banks, 15 produce markets | 1,162,222 | 102,842 |
| Fuel and charging | 1,798 | 1,740 road fuel stations and 58 charging sites with explicit public or customer access | 1,066,178 | 94,338 |
| Medical | 1,899 | 1,016 pharmacies, 520 clinics, 173 medical practices, 167 hospitals, 21 health centres and two mental health sites | 1,212,589 | 111,534 |
| Transportation | 222 | 105 rail stations, 100 bus stations, 15 ferry terminals and two rail halts | 127,284 | 9,946 |
| Pets | 232 | 218 veterinary clinics and 14 animal shelters | 139,369 | 14,378 |
| Other | 1,633 | 1,450 public washroom sites and 183 libraries | 934,481 | 55,802 |
| **Total** | **8,766** | **Seven independently loadable categories** | **5,220,629** | **445,395** |

The companion `resources/catalog.json` occupies 14,947 uncompressed bytes. It records the SHA-256 digest, bounds, measured byte sizes, type counts and field completeness of each category. The application serves all category data from its own origin.

## Sources and redistribution

**OpenStreetMap.** The input is the complete 352,876,054-byte Geofabrik Alberta PBF. Its replication header gives November 27, 2026 at 21:21:21 UTC. The dated archive was downloaded November 28 at 17:17:37 UTC. The publisher's MD5, `73ff2b57d869f53456dce10522d6d62c`, matched the local file. Its SHA-256 is `030734eab9d7d51f6b107d87307388e4672487e2721b6af606c1d00228d40b08`. The download service excludes mapper usernames and IDs. Public directory assets contain no contributor identities, household addresses collected from adjacent buildings, or raw OSM tag collections. [Geofabrik Alberta](https://download.geofabrik.de/north-america/canada/alberta/) · [Dated extract](https://download.geofabrik.de/north-america/canada/alberta/alberta-261127.osm.pbf)

**Statistics Canada.** ODHF v2.0 was released September 24, 2026. The verified national archive has 22,154 records and occupies 2,292,416 bytes. The existing reference release retains all 904 Alberta records. The emergency directory uses 568 records with a relevant clinical purpose, consisting of 488 pharmacies, 35 clinics, 21 hospitals, 21 health centres, two mental health locations and one explicitly classified walk-in naloxone clinic. Ambulance/EMS bases (26), residential-care facilities (309) and an unspecified care site (one) remain in the reference inventory. Providers restrict the geographic coverage of ODHF, particularly in the north. [ODHF v2.0](https://www150.statcan.gc.ca/n1/pub/13-26-0001/132600012020001-eng.htm) · [ODHF methodology](https://www150.statcan.gc.ca/n1/pub/13-26-0001/2020001/meta-eng.htm)

**Release terms.** © OpenStreetMap contributors. The adapted downloadable resource database and its seven GeoJSON partitions are available under ODbL 1.0. Display OpenStreetMap attribution linked to its copyright page on maps that use this database. Redistributed downloads must carry the licence and attribution, retain the direct database offer and make publicly distributed adaptations available under the same licence. The original Statistics Canada reference remains under the Open Government Licence – Canada. Contains information licensed under the Open Government Licence – Canada. The resource catalog and existing reference manifest preserve the eleven applicable provider notices from the ODHF distribution. [OSM copyright](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [OSMF attribution guidance](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) · [OGL Canada](https://open.canada.ca/en/open-government-licence-canada)

## Selection and geometry

Pyosmium scanned the complete regional extract for allowlisted OSM tags covering the seven categories. It selected 4,557 nodes, 4,016 ways and 52 relations before eligibility checks. A second pass retains referenced geometry without importing tags from unrelated buildings. Points are transformed only as required by their source. Closed ways and assembled multipolygons use an interior point. Open ways use a point halfway along their line. Alberta’s local province polygon excludes features on the other side of the provincial boundary. Published coordinates use WGS84 longitude and latitude rounded to six decimal places.

Of the 8,625 OSM candidates, 8,325 passed eligibility. The 300 exclusions comprised 128 EV sites without explicit eligible access or passenger-car access, 89 fleet/cardlock or non-road fuel facilities lacking an explicit public access tag, 40 restricted-access places, 19 points outside the boundary, 17 residential or military sites, four facilities mapped out of service, two non-area relations and one additional facility excluding road vehicles. OSM category tags alone can describe uncatalogued facilities. Public access, weather closures, operating hours, potable water conditions, charging availability and medical capacity can change independently of an OSM edit.

Deduplication requires a matching subtype and normalized name as well as geographic proximity. For a single unambiguous ODHF candidate within 90 m, the original ODHF identifier and location take precedence. A second OSM representation of the same named facility may match a different OSM geometry type within 35 m. This linked 95 supplementary records to ODHF sites and removed 32 duplicate OSM representations. The medical directory retains matched OSM element IDs and marks each field supplemented by OSM. The strict match can leave duplicates where the mapped names differ. Distinct branches, unnamed objects and ambiguous candidates stay separate. The resulting directory has 8,198 OSM-primary sites and 568 ODHF-primary sites.

## Data fields and operational limits

Each public feature has a stable source identifier, category, subtype, WGS84 point, source, source URL, `public-listing` designation and `unknown` availability. Of the 8,766 sites, 6,795 carry a source name and 14 carry a brand. The other 1,957 display the documented facility type, identified by `nameKind=type-label`. Public geometric features without business names include drinking fountains and washrooms.

There are 4,037 source-provided public addresses, 3,474 community labels, 2,224 telephone numbers, 2,020 listed websites, 692 accessibility descriptions and 528 records with service attributes. Phone and website fields come from named public POIs' own tags. The builder restricts telephone numbers to validly formatted North American numbers and websites to public HTTP(S) destinations, dropping embedded credentials, compound URLs and tracking parameters. Clinical addresses come from the corresponding ODHF row or a linked public POI. Unknown values remain null or empty. Accessibility is the provider’s published description and does not describe evacuation suitability.

OSM `sourceUpdatedAt` is the map-element edit time. ODHF `sourceUpdatedAt` is its release date. Only the 734 records with a complete, valid OSM survey or check date receive `observedAt`. None of these timestamps verifies operations. All static records carry null `verifiedAt` and `expiresAt`. Asset retrieval and source-edit dates remain independent from emergency verification. A rail station entry describes the location of passenger infrastructure. Its listing supplies neither a departure time nor transportation assistance.

The OSM EV subset intentionally requires an explicit public, permissive, designated or customer-access tag. This leaves gaps at known chargers. The Alternative Fueling Station Locator is a possible source for additional coverage. Its download form requests personal contact details and agreement to separate terms, including an indemnity. This batch uses the open extract and does not submit a registration on the user's behalf. [Station data download and terms](https://afdc.energy.gov/data_download/new)

## Reproduction

Use Python 3.9 or later, `osmium==4.3.2`, Shapely 2, pyproj and curl. Build the existing province boundary and official reference inventory first. Run the following command from the worktree root.

```sh
python tools/map/build_resources.py
```

The builder stores its pinned regional extract and intermediate PBF under the worktree’s ignored `.venv/map-resources/`. The prefilter cache key includes the OSM tag allowlist. Staged output replaces the resource files after validation. New source snapshots require updating the pinned regional filename, publisher checksum and extraction-date cap. Category partitions support lazy loading. Dynamic emergency availability will require a separate source and synchronization policy.
