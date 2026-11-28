# MAP-02.2 and MAP-02.3 visual review

Open the [production map](http://localhost:3001/map/), [development map](http://localhost:5174/map/) or [historical explorer](http://localhost:3001/map/?view=history). Both origins run under the local `louis-map` Compose project. The backend listens on its internal network.

## What changed for an evacuee

The default map opens with provincial counts for active fire points, perimeters, alert bulletins and evacuation-order boundaries. Each source exposes its own retrieval time and availability. A fire pin opens its official identifier, classification, reported hectares, available coordinates and source times. Known classifications use a flame and a letter badge. Clusters preserve incident counts. CAP coverage, text-only bulletins and municipal evacuation order boundaries have separate representations.

The previous map already enabled wildfire points at provincial zoom. The actual point and perimeter services returned empty active inventories. Where records did exist, small generic symbols competed with a labelled topographic raster and hundreds of roads and water features. The emergency map now omits municipal polygons and administrative office points, uses unlabelled relief and a subtle border, labels recognizable communities and progressively reveals smaller places and local arterial roads.

Choose a location to search around a community or a permission-granted device position. Distance filters use straight-line distance. Resource categories control both listings and markers. Selecting a listing focuses its marker. Details retain the public source, dates, documented services and available contact actions. External navigation opens directions to the listed location. The directory also works if the map renderer fails.

## Official information checked on November 28, 2026

| Production source | HTTP | Published | Last successful retrieval, UTC |
| --- | ---: | ---: | --- |
| Alberta Wildfire active point layers | 200 | 0 | 17:25:56 |
| Alberta Wildfire active perimeter layers | 200 | 0 | 17:25:56 |
| Alberta Emergency Alert CAP bulletins | 200 | 0 | 17:25:55 |
| Alberta Emergency Management Agency municipal order boundaries | 200 | 0 | 17:25:57 |

The CAP index carried a publisher update time of 17:06:02 UTC. Independent upstream queries also found inactive and extinguished records, which stay outside the response view. A fresh or cached successful zero describes the publisher’s inventory at its stated time. An unsuccessful first retrieval displays an unavailable state. A retained older successful response is labelled stale. Snapshot age and bulletin expiry are enforced independently. [Feed investigation, source links and reuse terms](feeds.md)

## Public resource directory

| Category | Listings | Scope |
| --- | ---: | --- |
| Shelter and accommodation | 988 | Hotels, motels and hostels |
| Food and water | 1,994 | Includes 22 food banks and 184 drinking-water points |
| Fuel and charging | 1,798 | 1,740 fuel stations and 58 public or customer-access EV charging sites |
| Medical | 1,899 | Includes 1,016 pharmacies, 167 hospitals and 21 health centres |
| Transportation | 222 | Passenger rail, bus and ferry sites |
| Pets | 232 | 218 veterinary clinics and 14 animal shelters |
| Other public facilities | 1,633 | 183 libraries and 1,450 washroom sites |

All **8,766** are physical public listings. **Zero** carry a verified current emergency designation. The 352,876,054-byte November 27 Geofabrik Alberta extract supplied public nodes, ways and relations. Selected medical sites also use Statistics Canada's September 24 ODHF v2.0 release. The build retained the original 904-site healthcare reference, used 568 clinically relevant source records, reconciled 95 OSM records with those sites and collapsed 32 duplicate OSM representations. The category assets total 5,220,629 bytes. Their individually gzipped sizes sum to 445,395 bytes. The raw extract stays in ignored worktree storage. [Source dates, licences, field coverage, counts and reproducible extraction](essential-resources.md)

OpenStreetMap-derived databases carry ODbL 1.0 and contributor attribution. Statistics Canada and the Canadian and Alberta geographic layers retain their respective open-government and provider attributions. The reference sources include the November 25 community extract, the 2019 CanVec road and hydrography archives, Alberta's provincial outline and NRCan relief. Close-scale arterials are extracted from the dated OSM file. The supplied 2021–2025 research remains available with its original archive, aggregate-sharing and attribution conditions. [Reference provenance](reference.md) · [Basemap source manifest](../../frontend/public/map-data/alberta/emergency-base/manifest.json) · [Research catalogue and limitations](research.md)

## Packs and future public feeds

| Static bundle | Source asset bytes | Verified ZIP bytes |
| --- | ---: | ---: |
| Alberta Essentials | 7,904,778 | 1,797,053 |
| Full Alberta | 20,096,614 | 4,637,521 |

The manifest indexes all 143 static assets by SHA-256. The seven resource categories load independently. The Full pack adds 107 geographic road partitions and historical data. The historical screen retains 6,257 fire locations, 542 selected perimeter geometries, seasons, community exposure, event-level mutual aid, Jasper search interest and the separate Fort McMurray demonstration. Emergency snapshots remain dynamic. [Pack inventory and verified exports](packs.md)

The future community-support adapter accepts already published approximate points, contribution type, category, availability, verification status, update time and expiry. It allowlists fields and excludes simulated, expired and unsupported records. Dashboard publication and location privacy remain producer responsibilities. The adapter has no live consumer in this batch. [Adapter and resource search](../../frontend/src/map/emergency/directory.js)

## Verification and screenshots

| Check | Observed outcome |
| --- | --- |
| Focused map frontend suites | 24 tests passed |
| Full frontend suite | 51 tests passed across 15 files |
| Django mapping and full backend suites | 28 focused and 45 total passed. Django system check found zero issues. |
| Production build | Both HTML entries built. The map entry JS measured 63.92 kB gzip. |
| Asset integrity | All 143 HTTP assets on each preview origin matched the manifest hashes. Nginx serves compressed GeoJSON. |
| Chrome on both origins | 21 interaction checks per run. Zero uncaught browser exceptions. Included pan and zoom, two-category filtering, map/list selection, grant and denial, historical years, unavailable sources and mobile layout. |
| Nonempty hazards | Browser-only replay of archived geometry verified province and regional fire pins, order boundaries and a bulletin without map geometry. Live screenshots use the actual publisher results. |
| Active evacuation notice | A temporary notice in the isolated Django database appeared next to the working production map and directory. The test deleted its own record. |
| Local performance | Production map, labels and directory observed ready at 686 ms at 1440×960 and 150 ms at emulated 390×844. The initial resource timing entries totalled 1,233,289 transferred bytes. Two newly selected categories produced 44 listings within 50 km of Fort McMurray in 129 ms. |

These are individual localhost Chrome observations with browser caching disabled on desktop hardware. The development observations were 1,272 ms and 1,050 ms respectively. Geo feed network fetches have separate timing, and the initial usable-view check does not wait for all upstream reports. Mobile timings do not estimate a physical phone on a cellular network.

Browser qualification screenshots were generated locally under `artifacts/`.

## Worktree and review boundary

The MAP-02.3 worktree was based on `4ac80eca1cb2e676794774e0b0d9225dcfff756d`. The existing uncommitted mapping work was checkpointed locally before this batch in `.venv/map-checkpoints/pre-02.2.tgz`. The earlier verified static pack archives also remain available in worktree scratch storage.

Relative to the checkpoint, this batch added 143 files and changed 15. The additions include 109 files of partitioned emergency base geography, eight resource directory assets, the emergency UI and tests, backend order processing, reproducible builders, documentation and six screenshots. Changes include the map entry and historical views, data-loading hooks, feed validation, Nginx map-data compression and the pack and browser tools. The cumulative tracked Git diff against HEAD spans seven files with 33 insertions and four deletions. The cumulative worktree has 212 untracked files. Shared navigation has no diff. [Map interface](../../frontend/src/map/emergency/) · [Django feeds](../../backend/apps/mapping/) · [Processing and smoke tools](../../tools/map/)

The official 511 API requires a developer key. The map links to the provincial service for road restrictions. No current, geolocated reception centre or emergency animal accommodation was verified from the provincial sources checked. Ordinary hotels, hospitals, pharmacies and fuel stations have unknown availability. Rural listings, accessibility and EV coverage are incomplete. Offline installation, stored emergency snapshots and reconnect synchronization await visual approval for MAP-03 and MAP-04.
